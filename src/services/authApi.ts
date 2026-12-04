import { request } from './httpClient';
import { StoredUser } from '../utils/tokenStorage';

export type LoginResponse = {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  user: StoredUser;
};

// upgraded: the guest became a registered user in place (same id).
// merged: the email already had an account; the guest's data moved into it (new id).
export type LinkResponse = LoginResponse & { outcome: 'upgraded' | 'merged' };

export const authApi = {
  login: (provider: 'google' | 'facebook', providerToken: string) =>
    request<LoginResponse>('/auth/login', 'POST', {
      payload: { provider, token: providerToken },
      auth: false,
    }),

  // Rate-limited per IP: 429 with the backend's message when exceeded.
  guestSignup: (name: string) =>
    request<LoginResponse>('/auth/guest', 'POST', {
      payload: { name },
      auth: false,
    }),

  // Guests only, with the guest's own access token. 409 when the guest and the
  // account share a room; the message names the room.
  link: (provider: 'google' | 'facebook', providerToken: string) =>
    request<LinkResponse>('/auth/link', 'POST', {
      payload: { provider, token: providerToken },
    }),

  logout: (refreshToken: string) =>
    request<void>('/auth/logout', 'POST', {
      payload: { refresh_token: refreshToken },
      auth: false,
    }),
};
