import { renderHook, act, waitFor } from '@testing-library/react-native';
import { useAuth } from './useAuth';
import { authApi } from '../services/authApi';
import * as tokenStorage from '../utils/tokenStorage';
import * as httpClient from '../services/httpClient';
import { __resetAuthBootstrapForTests } from '../utils/authBootstrap';

import { resetToLogin } from '../navigation/navigationRef';
import { queryClient } from '../services/queryClient';

jest.mock('../services/authApi');
jest.mock('../utils/tokenStorage');
jest.mock('../navigation/navigationRef', () => ({ resetToLogin: jest.fn() }));

const mockedAuthApi = authApi as jest.Mocked<typeof authApi>;
const mockedTokenStorage = tokenStorage as jest.Mocked<typeof tokenStorage>;

const mockUser = { id: 1, email: 'alice@example.com', name: 'Alice', profile: null };

describe('useAuth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __resetAuthBootstrapForTests();
    mockedTokenStorage.getRefreshToken.mockResolvedValue(null);
    mockedAuthApi.logout.mockResolvedValue(undefined);
    mockedTokenStorage.getUser.mockResolvedValue(null);
  });

  it('starts loading, then resolves unauthenticated when no stored session', async () => {
    const { result } = renderHook(() => useAuth());

    expect(result.current.loading).toBe(true);

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
  });

  it('restores an existing session from storage', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(mockUser);
  });

  it('treats a stored user without a refresh token as signed out and clears the leftovers', async () => {
    // What a build that only stored the access JWT (<= 1.0.6) leaves behind.
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.isAuthenticated).toBe(false);
    expect(mockedTokenStorage.clearRefreshToken).toHaveBeenCalled();
    expect(mockedTokenStorage.clearUser).toHaveBeenCalled();
  });

  it('login persists the refresh token and user (never the access token) and updates state', async () => {
    mockedAuthApi.login.mockResolvedValue({
      access_token: 'jwt-new',
      token_type: 'bearer',
      expires_in: 900,
      refresh_token: 'refresh-new',
      user: mockUser,
    });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.login('google', 'id-token');
    });

    expect(mockedTokenStorage.setRefreshToken).toHaveBeenCalledWith('refresh-new');
    expect(mockedTokenStorage.setRefreshToken).not.toHaveBeenCalledWith('jwt-new');
    expect(mockedTokenStorage.setUser).toHaveBeenCalledWith(mockUser);
    expect(result.current.user).toEqual(mockUser);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('loginAsGuest signs up with the name and starts a session like login', async () => {
    const guest = { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' as const };
    mockedAuthApi.guestSignup.mockResolvedValue({
      access_token: 'jwt-guest',
      token_type: 'bearer',
      expires_in: 900,
      refresh_token: 'refresh-guest',
      user: guest,
    });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.loginAsGuest('Ravi');
    });

    expect(mockedAuthApi.guestSignup).toHaveBeenCalledWith('Ravi');
    expect(mockedTokenStorage.setRefreshToken).toHaveBeenCalledWith('refresh-guest');
    expect(mockedTokenStorage.setUser).toHaveBeenCalledWith(guest);
    expect(result.current.user).toEqual(guest);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it('loginAsGuest rethrows a rate-limit error and stays signed out', async () => {
    mockedAuthApi.guestSignup.mockRejectedValue(
      new httpClient.ApiError(429, 'Too many sign-up attempts. Try again later.'),
    );

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.loginAsGuest('Ravi')).rejects.toMatchObject({ status: 429 });
    });

    expect(mockedTokenStorage.setRefreshToken).not.toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('linkGuest swaps the guest session for the linked account\'s', async () => {
    const guest = { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' as const };
    const linked = { id: 7, email: 'ravi@example.com', name: 'Ravi K', profile: null, type: 'registered' as const };
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-guest');
    mockedTokenStorage.getUser.mockResolvedValue(guest);
    mockedAuthApi.link.mockResolvedValue({
      access_token: 'jwt-linked',
      token_type: 'bearer',
      expires_in: 900,
      refresh_token: 'refresh-linked',
      user: linked,
      outcome: 'merged',
    });

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.user).toEqual(guest));

    await act(async () => {
      await result.current.linkGuest('google', 'id-token');
    });

    expect(mockedAuthApi.link).toHaveBeenCalledWith('google', 'id-token');
    expect(mockedAuthApi.login).not.toHaveBeenCalled();
    expect(mockedTokenStorage.setRefreshToken).toHaveBeenCalledWith('refresh-linked');
    expect(mockedTokenStorage.setUser).toHaveBeenCalledWith(linked);
    expect(result.current.user).toEqual(linked);
  });

  it('linkGuest rethrows a conflict and keeps the guest signed in', async () => {
    const guest = { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' as const };
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-guest');
    mockedTokenStorage.getUser.mockResolvedValue(guest);
    mockedAuthApi.link.mockRejectedValue(new httpClient.ApiError(409, 'Both accounts are in room Flat 4B'));

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.user).toEqual(guest));

    await act(async () => {
      await expect(result.current.linkGuest('google', 'id-token')).rejects.toMatchObject({ status: 409 });
    });

    expect(mockedTokenStorage.setRefreshToken).not.toHaveBeenCalled();
    expect(result.current.user).toEqual(guest);
  });

  it('logout clears storage and state', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await result.current.logout();
    });

    expect(mockedAuthApi.logout).toHaveBeenCalledWith('refresh-abc');
    expect(mockedTokenStorage.clearRefreshToken).toHaveBeenCalled();
    expect(mockedTokenStorage.clearUser).toHaveBeenCalled();
    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('logout still signs out locally when revoking the session on the backend fails', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);
    mockedAuthApi.logout.mockRejectedValue(new Error('Failed to reach backend'));

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await result.current.logout();
    });

    expect(mockedTokenStorage.clearRefreshToken).toHaveBeenCalled();
    expect(resetToLogin).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('logout navigates to Login and leaves clearing the query cache to LoginScreen', async () => {
    const clearSpy = jest.spyOn(queryClient, 'clear');
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await result.current.logout();
    });

    expect(resetToLogin).toHaveBeenCalledTimes(1);
    expect(clearSpy).not.toHaveBeenCalled();
    clearSpy.mockRestore();
  });

  it('clears the user when a request receives a 401', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);
    global.fetch = jest.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    } as Response);

    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await httpClient.request('/rooms', 'GET').catch(() => undefined);
    });

    expect(result.current.user).toBeNull();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('a screen mounted after a 401 (e.g. Login) sees the user as signed out', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);
    global.fetch = jest.fn().mockResolvedValue({
      status: 401,
      ok: false,
      json: () => Promise.resolve({}),
    } as Response);

    const first = renderHook(() => useAuth());
    await waitFor(() => expect(first.result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await httpClient.request('/rooms', 'GET').catch(() => undefined);
    });

    const next = renderHook(() => useAuth());
    await waitFor(() => expect(next.result.current.loading).toBe(false));

    expect(next.result.current.user).toBeNull();
    expect(next.result.current.isAuthenticated).toBe(false);
  });
  it('updateUser saves the change and shows it in every mounted useAuth', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);

    // e.g. the header avatar and the Profile screen.
    const header = renderHook(() => useAuth());
    const profile = renderHook(() => useAuth());
    await waitFor(() => expect(header.result.current.isAuthenticated).toBe(true));
    await waitFor(() => expect(profile.result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await profile.result.current.updateUser({ name: 'Alice B' });
    });

    const updated = { ...mockUser, name: 'Alice B' };
    expect(mockedTokenStorage.setUser).toHaveBeenCalledWith(updated);
    expect(profile.result.current.user).toEqual(updated);
    expect(header.result.current.user).toEqual(updated);

    // A screen mounted later starts from the updated user too.
    const later = renderHook(() => useAuth());
    await waitFor(() => expect(later.result.current.loading).toBe(false));
    expect(later.result.current.user).toEqual(updated);
  });

  it('updateUser does nothing when signed out', async () => {
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.updateUser({ name: 'Alice B' });
    });

    expect(mockedTokenStorage.setUser).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();
  });

  it('a login shows the new user in every mounted useAuth', async () => {
    // AppNavigator's useAuth stays mounted across sign-out and the next sign-in.
    mockedAuthApi.login.mockResolvedValue({
      access_token: 'jwt-new',
      token_type: 'bearer',
      expires_in: 900,
      refresh_token: 'refresh-new',
      user: mockUser,
    });
    const navigator = renderHook(() => useAuth());
    const login = renderHook(() => useAuth());
    await waitFor(() => expect(navigator.result.current.loading).toBe(false));
    await waitFor(() => expect(login.result.current.loading).toBe(false));

    await act(async () => {
      await login.result.current.login('google', 'id-token');
    });

    expect(navigator.result.current.user).toEqual(mockUser);
  });

  it('stops updating a useAuth after it unmounts', async () => {
    mockedTokenStorage.getRefreshToken.mockResolvedValue('refresh-abc');
    mockedTokenStorage.getUser.mockResolvedValue(mockUser);
    const gone = renderHook(() => useAuth());
    const kept = renderHook(() => useAuth());
    await waitFor(() => expect(kept.result.current.isAuthenticated).toBe(true));
    await waitFor(() => expect(gone.result.current.isAuthenticated).toBe(true));
    gone.unmount();

    await act(async () => {
      await kept.result.current.updateUser({ name: 'Alice B' });
    });

    expect(kept.result.current.user?.name).toBe('Alice B');
    expect(gone.result.current.user?.name).toBe('Alice');
  });
});
