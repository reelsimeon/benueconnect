import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authenticateTelegram } from '../lib/apiClient';
import { initTelegramMiniApp } from '../lib/telegram';
import type { MemberProfile } from '../types';

interface AuthContextValue {
  ready: boolean;
  me: MemberProfile | null;
  isAdmin: boolean;
  mode: 'telegram' | 'preview';
  authError: string | null;
  setMe: React.Dispatch<React.SetStateAction<MemberProfile | null>>;
  switchPreviewRole: (role: 'admin' | 'member') => Promise<void>;
  retryAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<MemberProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [mode, setMode] = useState<'telegram' | 'preview'>('preview');
  const [authError, setAuthError] = useState<string | null>(null);

  const performAuth = useCallback(async (previewRole?: 'admin' | 'member') => {
    setAuthError(null);
    try {
      const tg = initTelegramMiniApp();
      const res = await authenticateTelegram({
        initData: tg.initData,
        previewRole: tg.isInsideTelegram ? undefined : previewRole || 'admin',
      });
      setMe(res.member);
      setIsAdmin(res.isAdmin);
      setMode(res.mode);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to start session.');
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void performAuth();
  }, [performAuth]);

  const switchPreviewRole = useCallback(
    async (role: 'admin' | 'member') => {
      if (mode === 'telegram') return;
      setReady(false);
      await performAuth(role);
    },
    [mode, performAuth]
  );

  return (
    <AuthContext.Provider
      value={{
        ready,
        me,
        isAdmin,
        mode,
        authError,
        setMe,
        switchPreviewRole,
        retryAuth: () => performAuth(),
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
