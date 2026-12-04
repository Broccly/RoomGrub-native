import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import LoginScreen from './LoginScreen';
import { useAuth } from '../hooks/useAuth';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { testSafeAreaMetrics } from '../test-utils/renderWithProviders';
import { queryClient } from '../services/queryClient';
import { ApiError } from '../services/httpClient';

jest.mock('../hooks/useAuth');

const mockedUseAuth = useAuth as jest.Mock;
const mockedGoogleSignin = GoogleSignin as jest.Mocked<typeof GoogleSignin>;
const mockedIsSuccessResponse = isSuccessResponse as unknown as jest.Mock;

function renderLogin(navigation = { replace: jest.fn(), navigate: jest.fn() }) {
  render(
    <SafeAreaProvider initialMetrics={testSafeAreaMetrics}>
      <NavigationContainer>
        <LoginScreen navigation={navigation} />
      </NavigationContainer>
    </SafeAreaProvider>,
  );
  return navigation;
}

describe('LoginScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAuth.mockReturnValue({ login: jest.fn(), isAuthenticated: false });
  });

  it('clears the previous session\'s query cache on mount', () => {
    const clearSpy = jest.spyOn(queryClient, 'clear');
    renderLogin();
    expect(clearSpy).toHaveBeenCalledTimes(1);
    clearSpy.mockRestore();
  });

  it('renders the Google sign-in button', () => {
    renderLogin();
    expect(screen.getByText('Continue with Google')).toBeTruthy();
  });

  it('redirects to AuthCallback once already authenticated', () => {
    const navigation = { replace: jest.fn(), navigate: jest.fn() };
    mockedUseAuth.mockReturnValue({ login: jest.fn(), isAuthenticated: true });

    renderLogin(navigation);

    expect(navigation.replace).toHaveBeenCalledWith('AuthCallback');
  });

  it('logs in via native Google Sign-In and navigates to AuthCallback', async () => {
    const login = jest.fn().mockResolvedValue({ id: 1, email: 'alice@example.com' });
    mockedUseAuth.mockReturnValue({ login, isAuthenticated: false });
    mockedIsSuccessResponse.mockReturnValue(true);
    (mockedGoogleSignin.signIn as jest.Mock).mockResolvedValue({ data: { idToken: 'id-token-123' } });

    const navigation = renderLogin();
    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() => expect(login).toHaveBeenCalledWith('google', 'id-token-123'));
    expect(navigation.replace).toHaveBeenCalledWith('AuthCallback');
  });

  it('shows the button as busy as soon as it is tapped, while Google sign-in is pending', async () => {
    let finishSignIn!: (value: unknown) => void;
    (mockedGoogleSignin.signIn as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        finishSignIn = resolve;
      }),
    );
    mockedIsSuccessResponse.mockReturnValue(false);

    renderLogin();
    fireEvent.press(screen.getByText('Continue with Google'));

    const button = screen.getByRole('button', { name: /Continue with Google/ });
    expect(button.props.accessibilityState.busy).toBe(true);

    finishSignIn({});
    await waitFor(() => expect(button.props.accessibilityState.busy).toBe(false));
  });

  it('does nothing when the user cancels the native sign-in prompt', async () => {
    const login = jest.fn();
    mockedUseAuth.mockReturnValue({ login, isAuthenticated: false });
    mockedIsSuccessResponse.mockReturnValue(false);
    (mockedGoogleSignin.signIn as jest.Mock).mockResolvedValue({});

    renderLogin();
    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() => expect(mockedGoogleSignin.signIn).toHaveBeenCalled());
    expect(login).not.toHaveBeenCalled();
  });

  it('shows the backend\'s message and stays on Login when Google login fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    const login = jest.fn().mockRejectedValue(new Error('Invalid Google token'));
    mockedUseAuth.mockReturnValue({ login, isAuthenticated: false });
    mockedIsSuccessResponse.mockReturnValue(true);
    (mockedGoogleSignin.signIn as jest.Mock).mockResolvedValue({ data: { idToken: 'id-token-123' } });

    const navigation = renderLogin();
    fireEvent.press(screen.getByText('Continue with Google'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Login failed', 'Invalid Google token'));
    expect(navigation.replace).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  describe('guest sign-in', () => {
    function openGuestSheet() {
      fireEvent.press(screen.getByText('Continue as guest'));
      expect(screen.getByText('What should we call you?')).toBeTruthy();
    }

    it('signs up with the trimmed name and navigates to AuthCallback', async () => {
      const loginAsGuest = jest.fn().mockResolvedValue({ id: 43, email: null, name: 'Ravi', type: 'guest' });
      mockedUseAuth.mockReturnValue({ login: jest.fn(), loginAsGuest, isAuthenticated: false });

      const navigation = renderLogin();
      openGuestSheet();
      fireEvent.changeText(screen.getByLabelText('Your name'), '  Ravi  ');
      fireEvent.press(screen.getByText('Continue'));

      await waitFor(() => expect(loginAsGuest).toHaveBeenCalledWith('Ravi'));
      await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith('AuthCallback'));
    });

    it('does not submit a blank name', () => {
      const loginAsGuest = jest.fn();
      mockedUseAuth.mockReturnValue({ login: jest.fn(), loginAsGuest, isAuthenticated: false });

      renderLogin();
      openGuestSheet();
      fireEvent.changeText(screen.getByLabelText('Your name'), '   ');
      fireEvent.press(screen.getByText('Continue'));

      expect(loginAsGuest).not.toHaveBeenCalled();
    });

    it("shows the backend's message when sign-ups are rate-limited", async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const loginAsGuest = jest
        .fn()
        .mockRejectedValue(new ApiError(429, 'Too many sign-up attempts. Try again later.'));
      mockedUseAuth.mockReturnValue({ login: jest.fn(), loginAsGuest, isAuthenticated: false });

      const navigation = renderLogin();
      openGuestSheet();
      fireEvent.changeText(screen.getByLabelText('Your name'), 'Ravi');
      fireEvent.press(screen.getByText('Continue'));

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith('Too many attempts', 'Too many sign-up attempts. Try again later.'),
      );
      expect(navigation.replace).not.toHaveBeenCalled();
      alertSpy.mockRestore();
    });

    it('shows a generic login failure for other errors', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const loginAsGuest = jest.fn().mockRejectedValue(new Error('Failed to reach backend'));
      mockedUseAuth.mockReturnValue({ login: jest.fn(), loginAsGuest, isAuthenticated: false });

      renderLogin();
      openGuestSheet();
      fireEvent.changeText(screen.getByLabelText('Your name'), 'Ravi');
      fireEvent.press(screen.getByText('Continue'));

      await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Login failed', 'Failed to reach backend'));
      alertSpy.mockRestore();
    });
  });
});
