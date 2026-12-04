import { authApi } from './authApi';
import { request } from './httpClient';

jest.mock('./httpClient', () => ({ request: jest.fn(() => Promise.resolve(undefined)) }));

const mockedRequest = request as jest.Mock;

describe('authApi.login', () => {
  it('posts provider and token without auth header', () => {
    authApi.login('google', 'id-token-123');
    expect(mockedRequest).toHaveBeenCalledWith('/auth/login', 'POST', {
      payload: { provider: 'google', token: 'id-token-123' },
      auth: false,
    });
  });
});

describe('authApi.guestSignup', () => {
  it('posts the name without auth header', () => {
    authApi.guestSignup('Ravi');
    expect(mockedRequest).toHaveBeenCalledWith('/auth/guest', 'POST', {
      payload: { name: 'Ravi' },
      auth: false,
    });
  });
});

describe('authApi.link', () => {
  it('posts provider and token with the guest\'s auth header', () => {
    authApi.link('google', 'id-token-123');
    expect(mockedRequest).toHaveBeenCalledWith('/auth/link', 'POST', {
      payload: { provider: 'google', token: 'id-token-123' },
    });
  });
});

describe('authApi.logout', () => {
  it('posts the refresh token without auth header', () => {
    authApi.logout('refresh-abc');
    expect(mockedRequest).toHaveBeenCalledWith('/auth/logout', 'POST', {
      payload: { refresh_token: 'refresh-abc' },
      auth: false,
    });
  });
});
