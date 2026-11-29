import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import ProfileScreen from './ProfileScreen';
import {
  createTestQueryClient,
  makeNavigationMock,
  renderWithProviders,
} from '../test-utils/renderWithProviders';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { queryKeys } from '../services/queryClient';
import { mockUser } from '../test-utils/fixtures';
import { Me } from '../types/api';
import { AvatarUploadError, pickAndUploadAvatar } from '../services/avatarUpload';
import { ApiError } from '../services/httpClient';

jest.mock('../hooks/useAuth');
jest.mock('../services/api');
jest.mock('../services/avatarUpload', () => ({
  ...jest.requireActual('../services/avatarUpload'),
  pickAndUploadAvatar: jest.fn(),
}));

const mockedUseAuth = useAuth as jest.Mock;
const mockedApi = api as jest.Mocked<typeof api>;
const mockedPickAndUpload = pickAndUploadAvatar as jest.Mock;

const me: Me = { ...mockUser, type: 'registered' };

// Waits for the GET /users/me the screen makes on opening, so it can't land after the test ends.
async function renderScreen(navigation = makeNavigationMock(), queryClient = createTestQueryClient()) {
  renderWithProviders(<ProfileScreen navigation={navigation} />, { queryClient });
  await waitFor(() => expect(queryClient.getQueryState(queryKeys.me)?.status).toBe('success'));
  return { navigation, queryClient };
}

describe('ProfileScreen', () => {
  let updateUser: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    updateUser = jest.fn().mockResolvedValue(undefined);
    mockedUseAuth.mockReturnValue({ user: mockUser, updateUser });
    mockedApi.getMe.mockResolvedValue(me);
  });

  it('shows the current name and email', async () => {
    await renderScreen();

    expect(screen.getByLabelText('Name').props.value).toBe('Alice');
    expect(screen.getByText('alice@example.com')).toBeTruthy();
  });

  it('shows a guest their account type and that only this device can open it', async () => {
    const guest = { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' as const };
    mockedUseAuth.mockReturnValue({ user: guest, updateUser });
    mockedApi.getMe.mockResolvedValue(guest);
    await renderScreen();

    expect(screen.queryByText('Email')).toBeNull();
    expect(screen.getByText('Guest')).toBeTruthy();
    expect(screen.getByText(/Signing out or uninstalling the app loses this account/)).toBeTruthy();
  });

  it('saves a trimmed name, updates the signed-in user and goes back', async () => {
    mockedApi.updateMe.mockResolvedValue({ ...me, name: 'Alice B' });
    const { navigation, queryClient } = await renderScreen();
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    fireEvent.changeText(screen.getByLabelText('Name'), '  Alice B  ');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(mockedApi.updateMe).toHaveBeenCalledWith('Alice B');
    expect(updateUser).toHaveBeenCalledWith({ name: 'Alice B', profile: null });
    // Member lists and room cards show the name too.
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['room'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['rooms'] });
  });

  it('does not save a blank or unchanged name', async () => {
    await renderScreen();

    fireEvent.press(screen.getByText('Save'));
    fireEvent.changeText(screen.getByLabelText('Name'), '   ');
    fireEvent.press(screen.getByText('Save'));
    fireEvent.changeText(screen.getByLabelText('Name'), ' Alice ');
    fireEvent.press(screen.getByText('Save'));

    expect(mockedApi.updateMe).not.toHaveBeenCalled();
  });

  it('alerts and stays on the screen when saving fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockedApi.updateMe.mockRejectedValue(new Error('Server down'));
    const { navigation } = await renderScreen();

    fireEvent.changeText(screen.getByLabelText('Name'), 'Alice B');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Server down', undefined));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(updateUser).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('picks up a name changed on another device', async () => {
    mockedApi.getMe.mockResolvedValue({ ...me, name: 'Alice (web)' });

    await renderScreen();

    await waitFor(() =>
      expect(updateUser).toHaveBeenCalledWith({ name: 'Alice (web)', profile: null }),
    );
  });

  it('leaves the stored user alone when it already matches the server', async () => {
    await renderScreen();

    expect(updateUser).not.toHaveBeenCalled();
  });
});

describe('ProfileScreen photo', () => {
  const PHOTO = 'https://avatars.example/avatars/1/abc.jpg';
  let updateUser: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    updateUser = jest.fn().mockResolvedValue(undefined);
    mockedUseAuth.mockReturnValue({ user: mockUser, updateUser });
    mockedApi.getMe.mockResolvedValue(me);
  });

  it('uploads a picked photo and shows it everywhere', async () => {
    mockedPickAndUpload.mockResolvedValue({ ...me, profile: PHOTO });
    const { queryClient } = await renderScreen();
    const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

    fireEvent.press(screen.getByLabelText('Change photo'));

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ name: 'Alice', profile: PHOTO }));
    // Room member lists and room cards draw this photo too.
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['room'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['rooms'] });
  });

  it('changes nothing when the picker is cancelled', async () => {
    mockedPickAndUpload.mockResolvedValue(null);
    await renderScreen();

    fireEvent.press(screen.getByLabelText('Change photo'));

    await waitFor(() => expect(mockedPickAndUpload).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByLabelText('Change photo').props.accessibilityState.busy).toBe(false),
    );
    expect(updateUser).not.toHaveBeenCalled();
  });

  it('shows the photo as busy while it uploads', async () => {
    let finish!: (value: Me | null) => void;
    mockedPickAndUpload.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderScreen();

    fireEvent.press(screen.getByLabelText('Change photo'));

    await waitFor(() =>
      expect(screen.getByLabelText('Change photo').props.accessibilityState.busy).toBe(true),
    );
    await act(async () => {
      finish(null);
    });
  });

  it("says photos aren't available yet when the backend has no storage (503)", async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockedPickAndUpload.mockRejectedValue(new ApiError(503, 'Avatar uploads are not configured'));
    await renderScreen();

    fireEvent.press(screen.getByLabelText('Change photo'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Photo not updated',
        "Profile photos aren't available yet. Please try again later.",
        undefined,
      ),
    );
    expect(updateUser).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('shows the upload error when R2 rejects the photo', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockedPickAndUpload.mockRejectedValue(new AvatarUploadError("Couldn't upload the photo. Please try again."));
    await renderScreen();

    fireEvent.press(screen.getByLabelText('Change photo'));

    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Photo not updated',
        "Couldn't upload the photo. Please try again.",
        undefined,
      ),
    );
    alertSpy.mockRestore();
  });

  it('offers Remove photo only when there is a photo', async () => {
    await renderScreen();
    expect(screen.queryByText('Remove photo')).toBeNull();
  });

  it('removes the photo after confirming', async () => {
    const withPhoto = { ...mockUser, profile: PHOTO };
    mockedUseAuth.mockReturnValue({ user: withPhoto, updateUser });
    mockedApi.getMe.mockResolvedValue({ ...me, profile: PHOTO });
    mockedApi.removeAvatar.mockResolvedValue({ ...me, profile: null });
    // Presses Remove in the confirmation (earlier tests' mockRestore undoes jest.setup's auto-confirm).
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((b) => b.style === 'destructive')?.onPress?.();
    });
    await renderScreen();

    fireEvent.press(screen.getByText('Remove photo'));

    await waitFor(() => expect(updateUser).toHaveBeenCalledWith({ name: 'Alice', profile: null }));
    expect(alertSpy).toHaveBeenCalledWith('Remove photo', expect.any(String), expect.any(Array));
    expect(mockedApi.removeAvatar).toHaveBeenCalledTimes(1);
    alertSpy.mockRestore();
  });
});
