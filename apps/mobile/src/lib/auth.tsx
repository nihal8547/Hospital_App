import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setAccessToken, setOnUnauthorized } from './api';
import { useQueryClient } from '@tanstack/react-query';

const TOKEN_KEY = 'accessToken';

type Status = 'loading' | 'signedOut' | 'locked' | 'signedIn';

interface AuthContextValue {
  status: Status;
  signIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
  unlock: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function biometricsAvailable(): Promise<boolean> {
  return (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [storedToken, setStoredToken] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const signOut = useCallback(async () => {
    // Drop every cached record so nothing from this account stays in memory.
    queryClient.clear();
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setAccessToken(null);
    setStoredToken(null);
    setStatus('signedOut');
  }, [queryClient]);

  const unlock = useCallback(async () => {
    if (!storedToken) return;
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock / فتح' });
    if (result.success) {
      setAccessToken(storedToken);
      setStatus('signedIn');
    }
  }, [storedToken]);

  useEffect(() => {
    setOnUnauthorized(() => void signOut());
    void (async () => {
      const token = await SecureStore.getItemAsync(TOKEN_KEY);
      if (!token) return setStatus('signedOut');
      setStoredToken(token);
      if (await biometricsAvailable()) {
        setStatus('locked');
      } else {
        setAccessToken(token);
        setStatus('signedIn');
      }
    })();
  }, [signOut]);

  const signIn = useCallback(async (token: string) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    setAccessToken(token);
    setStoredToken(token);
    setStatus('signedIn');
  }, []);

  const value = useMemo(() => ({ status, signIn, signOut, unlock }), [status, signIn, signOut, unlock]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
