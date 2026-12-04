import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { authApi, LoginResponse } from '../services/authApi';
import { clearSession, setSession, setUnauthorizedHandler } from '../services/httpClient';
import * as tokenStorage from '../utils/tokenStorage';
import { StoredUser } from '../utils/tokenStorage';
import { getAuthBootstrap, setAuthBootstrap, subscribeToUser } from '../utils/authBootstrap';
import { resetToLogin } from '../navigation/navigationRef';
import { syncPushToken, unregisterPushToken } from '../services/pushNotifications';

// Google sign-in, guest sign-up and guest linking return the same body, so they start a session the same way.
async function startSession(result: LoginResponse) {
  await setSession(result);
  await tokenStorage.setUser(result.user);
  setAuthBootstrap({ user: result.user });
  syncPushToken();
  return result.user;
}

export function useAuth() {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    getAuthBootstrap().then(({ user: storedUser }) => {
      if (!mounted) return;
      setUser(storedUser);
      setLoading(false);
    });

    // Login, sign-out or a profile edit from any screen.
    const unsubscribe = subscribeToUser((nextUser) => {
      if (mounted) setUser(nextUser);
    });

    setUnauthorizedHandler(() => {
      if (mounted) setUser(null);
      resetToLogin();
    });

    return () => {
      mounted = false;
      unsubscribe();
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (provider: 'google' | 'facebook', providerToken: string) => {
    const signedIn = await startSession(await authApi.login(provider, providerToken));
    setUser(signedIn);
    return signedIn;
  }, []);

  // Throws the ApiError as-is (e.g. 429 when sign-ups are rate-limited) for the caller to show.
  const loginAsGuest = useCallback(async (name: string) => {
    const signedIn = await startSession(await authApi.guestSignup(name));
    setUser(signedIn);
    return signedIn;
  }, []);

  // A guest signs in with a real account and keeps its data. Replaces the guest's
  // tokens with the returned pair: the backend has ended the guest's sessions.
  // Throws the ApiError as-is (e.g. 409 when both accounts share a room).
  const linkGuest = useCallback(async (provider: 'google' | 'facebook', providerToken: string) => {
    const signedIn = await startSession(await authApi.link(provider, providerToken));
    setUser(signedIn);
    return signedIn;
  }, []);

  // Saves profile changes and shows them on every screen at once.
  const updateUser = useCallback(async (changes: Partial<Pick<StoredUser, 'name' | 'profile'>>) => {
    const { user: current } = await getAuthBootstrap();
    if (!current) return;
    const next = { ...current, ...changes };
    await tokenStorage.setUser(next);
    setAuthBootstrap({ user: next });
  }, []);

  const logout = useCallback(async () => {
    // Authenticated, so it must run before the session is cleared.
    await unregisterPushToken();
    if (Platform.OS !== 'web') {
      try {
        const { GoogleSignin } = require('@react-native-google-signin/google-signin');
        await GoogleSignin.signOut();
      } catch {
        // best-effort — don't block local logout if the native SDK isn't signed in
      }
    }
    // Revoke this device's session on the backend; local sign-out doesn't wait for it.
    const refreshToken = await tokenStorage.getRefreshToken().catch(() => null);
    if (refreshToken) authApi.logout(refreshToken).catch(() => {});
    await clearSession();
    // LoginScreen clears the query cache once it mounts, after the signed-in
    // screens (and their queries) have unmounted.
    resetToLogin();
    setUser(null);
  }, []);

  return {
    user,
    loading,
    isAuthenticated: Boolean(user),
    login,
    loginAsGuest,
    linkGuest,
    logout,
    updateUser,
  };
}
