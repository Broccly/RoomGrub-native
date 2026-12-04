import { useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';

WebBrowser.maybeCompleteAuthSession();

let NativeGoogleSignin: typeof import('@react-native-google-signin/google-signin') | null = null;
if (Platform.OS !== 'web') {
  NativeGoogleSignin = require('@react-native-google-signin/google-signin');
  NativeGoogleSignin!.GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });
}

// Gets a Google ID token (native SDK, or the web popup) and hands it to onIdToken.
// Cancelling does nothing; any other failure, onIdToken's included, is shown under failureTitle.
export function useGoogleSignIn(onIdToken: (idToken: string) => Promise<unknown>, failureTitle: string) {
  // Web only: the popup resolves via `response`, outside signIn's own promise.
  const [webSigningIn, setWebSigningIn] = useState(false);
  const [, response, promptAsync] = useIdTokenAuthRequest({
    clientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });

  // Read at call time, so callers needn't memoize and the web effect runs once per response.
  const latest = useRef({ onIdToken, failureTitle });
  latest.current = { onIdToken, failureTitle };

  const fail = (error: unknown) =>
    Alert.alert(latest.current.failureTitle, error instanceof Error ? error.message : 'Please try again.');

  useEffect(() => {
    if (Platform.OS !== 'web' || !response) return;

    if (response.type === 'success') {
      const idToken = response.params.id_token;
      if (!idToken) {
        Alert.alert(latest.current.failureTitle, 'Google did not return an ID token.');
        return;
      }
      setWebSigningIn(true);
      latest.current
        .onIdToken(idToken)
        .catch(fail)
        .finally(() => setWebSigningIn(false));
    } else if (response.type === 'error') {
      Alert.alert(latest.current.failureTitle, 'Please try again.');
    }
  }, [response]);

  const signIn = async () => {
    if (Platform.OS === 'web') {
      await promptAsync();
      return;
    }

    try {
      const { GoogleSignin, isSuccessResponse } = NativeGoogleSignin!;
      await GoogleSignin.hasPlayServices();
      const result = await GoogleSignin.signIn();

      if (!isSuccessResponse(result)) {
        return;
      }

      const idToken = result.data.idToken;
      if (!idToken) {
        Alert.alert(latest.current.failureTitle, 'Google did not return an ID token.');
        return;
      }

      await latest.current.onIdToken(idToken);
    } catch (error) {
      const { isErrorWithCode, statusCodes } = NativeGoogleSignin!;
      if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) {
        return;
      }
      fail(error);
    }
  };

  return { signIn, webSigningIn };
}
