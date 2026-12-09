import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { auth, googleProvider } from '../firebase';
import {
  deleteAllUserData,
  ensureUserProfile,
} from '../services/expenseService';
import type { UserPreferences } from '../types/expense';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  profileReady: boolean;
  userPreferences: UserPreferences | null;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [userPreferences, setUserPreferences] =
    useState<UserPreferences | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setProfileReady(false);

      if (nextUser) {
        try {
          const prefs = await ensureUserProfile(nextUser);
          if (active) {
            setUserPreferences(prefs);
            setProfileReady(true);
          }
        } catch (err) {
          if (active) {
            setAuthError(
              err instanceof Error
                ? err.message
                : 'Unable to initialize your profile.',
            );
          }
        }
      } else {
        setUserPreferences(null);
      }

      if (active) {
        setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        return;
      }
      if (code === 'auth/popup-blocked') {
        setAuthError(
          'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.',
        );
        return;
      }
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In failed. Please try again.',
      );
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await firebaseSignOut(auth);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Unable to sign out right now.',
      );
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('No signed-in account found.');
    }

    setAuthError(null);

    const lastSignInMs = currentUser.metadata?.lastSignInTime
      ? new Date(currentUser.metadata.lastSignInTime).getTime()
      : 0;
    const needsFreshSignIn =
      !Number.isFinite(lastSignInMs) ||
      Date.now() - lastSignInMs > 4 * 60 * 1000;

    const reauthenticate = async () => {
      try {
        await reauthenticateWithPopup(currentUser, googleProvider);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'auth/popup-closed-by-user') {
          throw new Error(
            'Verification popup was closed. Account deletion was cancelled.',
          );
        }
        if (code === 'auth/popup-blocked') {
          throw new Error(
            'Pop-up was blocked by your browser. Allow pop-ups and try again to verify account deletion.',
          );
        }
        if (code === 'auth/user-mismatch') {
          throw new Error(
            `Please verify with the same Google account (${currentUser.email ?? 'signed-in account'}) to delete it.`,
          );
        }
        throw err instanceof Error
          ? err
          : new Error('Unable to re-verify your Google session.');
      }
    };

    if (needsFreshSignIn) {
      await reauthenticate();
    }

    // Pause active Firestore listeners before deleting subcollections and /users/{uid}
    setProfileReady(false);
    let dataDeleted = false;
    try {
      await deleteAllUserData(currentUser.uid);
      dataDeleted = true;

      try {
        window.localStorage.removeItem('personal_ledger_device_alerts');
      } catch {
        // Ignore storage errors
      }

      try {
        await deleteUser(currentUser);
      } catch (err) {
        const code = (err as { code?: string })?.code;
        if (code === 'auth/requires-recent-login') {
          await reauthenticate();
          await deleteUser(currentUser);
        } else {
          throw err;
        }
      }
    } catch (err) {
      if (auth.currentUser) {
        if (dataDeleted) {
          try {
            const prefs = await ensureUserProfile(auth.currentUser);
            setUserPreferences(prefs);
          } catch {
            // Non-blocking fallback
          }
        }
        setProfileReady(true);
      }
      throw err instanceof Error
        ? err
        : new Error('Unable to delete account right now.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        profileReady,
        userPreferences,
        authError,
        signInWithGoogle,
        signOut,
        deleteAccount,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
