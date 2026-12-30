import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  authenticateTelegram,
  authenticateTelegramWidget,
  fetchPublicAuthConfig,
  loginWithPhone,
  logoutApi,
  registerWithPhone,
  restoreSessionApi,
} from '../lib/apiClient';
import { initTelegramMiniApp } from '../lib/telegram';
import type { MemberProfile } from '../types';

interface AuthContextValue {
  ready: boolean;
  me: MemberProfile | null;
  isAdmin: boolean;
  verifiedViaTelegram: boolean;
  botUsername: string;
  telegramBotReady: boolean;
  authError: string | null;
  setMe: React.Dispatch<React.SetStateAction<MemberProfile | null>>;
  signInWithWidget: (payload: Record<string, unknown>) => Promise<void>;
  signUpWithPhone: (params: {
    displayName: string;
    phone: string;
    password: string;
    confirmedAdult: boolean;
  }) => Promise<void>;
  signInWithPhone: (params: { phone: string; password: string }) => Promise<void>;
  signOut: () => Promise<void>;
  retryAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<MemberProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [verifiedViaTelegram, setVerifiedViaTelegram] = useState(false);
  const [botUsername, setBotUsername] = useState('');
  const [telegramBotReady, setTelegramBotReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const performAuth = useCallback(async () => {
    setAuthError(null);
    try {
      // Load public non-secret Telegram bot username for web widget login
      fetchPublicAuthConfig()
        .then((cfg) => {
          setBotUsername(cfg.botUsername || '');
          setTelegramBotReady(Boolean(cfg.telegramBotReady));
        })
        .catch(() => {});

      const tg = initTelegramMiniApp();

      // 1. Inside Telegram Mini App: auto-authenticate seamlessly every launch
      if (tg.isInsideTelegram && tg.initData) {
        const res = await authenticateTelegram({ initData: tg.initData });
        setMe(res.member);
        setIsAdmin(res.isAdmin);
        setVerifiedViaTelegram(res.verifiedViaTelegram);
        return;
      }

      // 2. Outside Telegram: restore persistent HttpOnly cookie session (no repeated logins!)
      const restored = await restoreSessionApi();
      if (restored.authenticated && restored.member) {
        setMe(restored.member);
        setIsAdmin(Boolean(restored.isAdmin));
        setVerifiedViaTelegram(Boolean(restored.verifiedViaTelegram));
        return;
      }

      // 3. Not yet signed in outside Telegram: show Telegram or Phone Sign-In screen
      setMe(null);
      setIsAdmin(false);
      setVerifiedViaTelegram(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to connect right now.');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void performAuth();
  }, [performAuth]);

  const signInWithWidget = useCallback(async (payload: Record<string, unknown>) => {
    setAuthError(null);
    const res = await authenticateTelegramWidget(payload);
    setMe(res.member);
    setIsAdmin(res.isAdmin);
    setVerifiedViaTelegram(res.verifiedViaTelegram);
  }, []);

  const signUpWithPhone = useCallback(
    async (params: {
      displayName: string;
      phone: string;
      password: string;
      confirmedAdult: boolean;
    }) => {
      setAuthError(null);
      const res = await registerWithPhone(params);
      setMe(res.member);
      setIsAdmin(false);
      setVerifiedViaTelegram(false);
    },
    []
  );

  const signInWithPhone = useCallback(async (params: { phone: string; password: string }) => {
    setAuthError(null);
    const res = await loginWithPhone(params);
    setMe(res.member);
    setIsAdmin(false);
    setVerifiedViaTelegram(false);
  }, []);

  const signOut = useCallback(async () => {
    await logoutApi();
    setMe(null);
    setIsAdmin(false);
    setVerifiedViaTelegram(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ready,
        me,
        isAdmin,
        verifiedViaTelegram,
        botUsername,
        telegramBotReady,
        authError,
        setMe,
        signInWithWidget,
        signUpWithPhone,
        signInWithPhone,
        signOut,
        retryAuth: performAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
