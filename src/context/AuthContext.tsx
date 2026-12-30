import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { APP_CONFIG } from '../config/appConfig';
import { auth, db, googleProvider, handleFirestoreError } from '../lib/firebase';
import {
  ensureAdminMarker,
  ensureEcdhKeys,
  logAdminActivity,
  updatePresenceOnline,
} from '../lib/dataService';
import { OperationType, type PublicProfile, type UserPrivate } from '../types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profileReady: boolean;
  profile: PublicProfile | null;
  userPrivate: UserPrivate | null;
  isAdmin: boolean;
  isBootstrapAdmin: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [userPrivate, setUserPrivate] = useState<UserPrivate | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);

  const isBootstrapAdmin = Boolean(
    user?.emailVerified && user.email === APP_CONFIG.adminEmail
  );
  const isAdmin = Boolean(
    isBootstrapAdmin || (hasAdminDoc && profile?.usernameLower === APP_CONFIG.adminUsername)
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setUserPrivate(null);
        setHasAdminDoc(false);
        setProfileReady(true);
      } else {
        setProfileReady(false);
      }
    });
    return unsub;
  }, []);

  // Subscribe to own publicProfile & userPrivate once authenticated
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    const uid = user.uid;

    let pubLoaded = false;
    let privLoaded = false;

    const markReady = () => {
      if (pubLoaded && privLoaded) setProfileReady(true);
    };

    const unsubPub = onSnapshot(
      doc(db, 'publicProfiles', uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as PublicProfile) : null);
        pubLoaded = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `publicProfiles/${uid}`);
      }
    );

    const unsubPriv = onSnapshot(
      doc(db, 'userPrivate', uid),
      (snap) => {
        setUserPrivate(snap.exists() ? (snap.data() as UserPrivate) : null);
        privLoaded = true;
        markReady();
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `userPrivate/${uid}`);
      }
    );

    const unsubAdmin = onSnapshot(
      doc(db, 'admins', uid),
      (snap) => {
        setHasAdminDoc(snap.exists());
      },
      () => {
        setHasAdminDoc(false);
      }
    );

    return () => {
      unsubPub();
      unsubPriv();
      unsubAdmin();
    };
  }, [authReady, user?.uid]);

  // Bootstrap admin doc, online presence & ECDH keypair once profile exists
  useEffect(() => {
    if (!user?.uid || !profile) return;
    if (isBootstrapAdmin && user.email) {
      void ensureAdminMarker(user.uid, user.email);
    }
    void updatePresenceOnline(user.uid, true);
    void logAdminActivity({
      actorUid: user.uid,
      actorUsername: profile.username,
      eventType: 'login',
      summary: `@${profile.username} signed in.`,
    });

    if (!profile.publicKeyJwk || (userPrivate && !userPrivate.privateKeyJwk)) {
      void ensureEcdhKeys({
        uid: user.uid,
        existingPublic: profile.publicKeyJwk,
        existingPrivate: userPrivate?.privateKeyJwk,
      });
    }

    const handleBeforeUnload = () => {
      void updatePresenceOnline(user.uid, false);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
    // Intentionally run once per signed-in profile session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, Boolean(profile)]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to complete Google sign-in.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError('Sign-in could not be completed. Please try again.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  const signOut = async () => {
    if (user?.uid && profile) {
      await updatePresenceOnline(user.uid, false);
    }
    await firebaseSignOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profileReady,
        profile,
        userPrivate,
        isAdmin,
        isBootstrapAdmin,
        signingIn,
        authError,
        signInWithGoogle,
        signOut,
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
