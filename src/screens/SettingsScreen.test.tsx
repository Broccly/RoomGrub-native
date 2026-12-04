import React from 'react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import SettingsScreen from './SettingsScreen';
import { createTestQueryClient, renderWithProviders, makeNavigationMock } from '../test-utils/renderWithProviders';
import { useAuth } from '../hooks/useAuth';
import useUserRole from '../hooks/useUserRole';
import { api } from '../services/api';
import { queryKeys } from '../services/queryClient';
import { mockRoom, mockUser } from '../test-utils/fixtures';
import { RoomListItem } from '../types/api';
import { Alert } from 'react-native';
import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';
import { ApiError } from '../services/httpClient';

jest.mock('../hooks/useAuth');
jest.mock('../hooks/useUserRole');
jest.mock('../services/api');

const mockedUseAuth = useAuth as jest.Mock;
const mockedUseUserRole = useUserRole as jest.Mock;
const mockedApi = api as jest.Mocked<typeof api>;
const mockedGoogleSignin = GoogleSignin as jest.Mocked<typeof GoogleSignin>;
const mockedIsSuccessResponse = isSuccessResponse as unknown as jest.Mock;

const route = { params: { room_id: 10 } };

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAuth.mockReturnValue({ logout: jest.fn().mockResolvedValue(undefined) });
  });

  it('shows Rename room and Delete room only for admins', () => {
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);
    expect(screen.getByText('Rename room')).toBeTruthy();
    expect(screen.getByText('Delete room')).toBeTruthy();
    expect(screen.queryByText('Exit room')).toBeNull();
  });

  it('shows Exit room instead for non-admin members', () => {
    mockedUseUserRole.mockReturnValue({ role: 'Member' });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);
    expect(screen.getByText('Exit room')).toBeTruthy();
    expect(screen.queryByText('Rename room')).toBeNull();
    expect(screen.queryByText('Delete room')).toBeNull();
  });

  it('signs out via useAuth, which owns the navigation to Login', async () => {
    mockedUseUserRole.mockReturnValue({ role: 'Member' });
    const logout = jest.fn().mockResolvedValue(undefined);
    mockedUseAuth.mockReturnValue({ logout });
    const navigation = makeNavigationMock();

    renderWithProviders(<SettingsScreen navigation={navigation} route={route} />);
    fireEvent.press(screen.getByText('Sign out'));

    await waitFor(() => expect(logout).toHaveBeenCalled());
    expect(navigation.reset).not.toHaveBeenCalled();
  });

  describe('guest account', () => {
    const guest = { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' };
    const linked = { id: 7, email: 'ravi@example.com', name: 'Ravi', profile: null, type: 'registered' };

    beforeEach(() => {
      mockedUseUserRole.mockReturnValue({ role: 'Member' });
      mockedIsSuccessResponse.mockReturnValue(true);
      (mockedGoogleSignin.signIn as jest.Mock).mockResolvedValue({ data: { idToken: 'id-token-123' } });
    });

    it('offers Sign in with Google and no way to sign out', () => {
      mockedUseAuth.mockReturnValue({ user: guest, logout: jest.fn(), linkGuest: jest.fn() });
      renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);

      expect(screen.getByText('Sign in with Google')).toBeTruthy();
      expect(screen.queryByText('Sign out')).toBeNull();
    });

    it('links the guest to the Google account and refetches what is on screen', async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementationOnce(() => {});
      const linkGuest = jest.fn().mockResolvedValue(linked);
      const logout = jest.fn();
      mockedUseAuth.mockReturnValue({ user: guest, logout, linkGuest });
      const queryClient = createTestQueryClient();
      const invalidateSpy = jest.spyOn(queryClient, 'invalidateQueries');

      renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />, { queryClient });
      fireEvent.press(screen.getByText('Sign in with Google'));

      await waitFor(() => expect(linkGuest).toHaveBeenCalledWith('google', 'id-token-123'));
      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith(
          'Signed in',
          'Your rooms and expenses are now on ravi@example.com.',
          undefined,
        ),
      );
      expect(invalidateSpy).toHaveBeenCalled();
      expect(logout).not.toHaveBeenCalled();
    });

    it("shows the backend's message when the accounts share a room", async () => {
      const alertSpy = jest.spyOn(Alert, 'alert').mockImplementationOnce(() => {});
      const linkGuest = jest
        .fn()
        .mockRejectedValue(new ApiError(409, 'Both accounts are members of Flat 4B'));
      mockedUseAuth.mockReturnValue({ user: guest, logout: jest.fn(), linkGuest });

      renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);
      fireEvent.press(screen.getByText('Sign in with Google'));

      await waitFor(() =>
        expect(alertSpy).toHaveBeenCalledWith("Couldn't sign in", 'Both accounts are members of Flat 4B'),
      );
    });

    it('does nothing when the guest cancels the Google prompt', async () => {
      mockedIsSuccessResponse.mockReturnValue(false);
      (mockedGoogleSignin.signIn as jest.Mock).mockResolvedValue({});
      const linkGuest = jest.fn();
      mockedUseAuth.mockReturnValue({ user: guest, logout: jest.fn(), linkGuest });

      renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);
      fireEvent.press(screen.getByText('Sign in with Google'));

      await waitFor(() => expect(mockedGoogleSignin.signIn).toHaveBeenCalled());
      expect(linkGuest).not.toHaveBeenCalled();
    });
  });

  it('deletes the room after confirmation and resets to RoomsList', async () => {
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
    mockedApi.deleteRoom.mockResolvedValue(undefined);
    const navigation = makeNavigationMock();

    renderWithProviders(<SettingsScreen navigation={navigation} route={route} />);
    fireEvent.press(screen.getByText('Delete room'));

    await waitFor(() => expect(mockedApi.deleteRoom).toHaveBeenCalledWith(10));
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'RoomsList' }] });
  });
});

describe('SettingsScreen delete room loading state', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAuth.mockReturnValue({ logout: jest.fn().mockResolvedValue(undefined) });
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
  });

  it('shows Delete room as busy while the delete request is in flight', async () => {
    let finish!: () => void;
    mockedApi.deleteRoom.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);
    fireEvent.press(screen.getByText('Delete room'));

    const button = () => screen.getByRole('button', { name: 'Delete room' });
    await waitFor(() => expect(button().props.accessibilityState.busy).toBe(true));
    expect(mockedApi.deleteRoom).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish();
    });
  });
});

describe('SettingsScreen room name', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseAuth.mockReturnValue({ logout: jest.fn().mockResolvedValue(undefined) });
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
  });

  function renderWithRooms(rooms: RoomListItem[]) {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(queryKeys.rooms, rooms);
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />, { queryClient });
    return queryClient;
  }

  it('shows the rename row only to admins', () => {
    mockedUseUserRole.mockReturnValue({ role: 'Member' });
    renderWithRooms([{ ...mockRoom, name: 'Flat 302' }]);
    expect(screen.queryByText('Rename room')).toBeNull();
  });

  it('shows the current name under Rename room, or that it has none', () => {
    renderWithRooms([{ ...mockRoom, name: null }]);
    expect(screen.getByText('Not named yet')).toBeTruthy();
  });

  it('renames the room and updates the cached rooms list', async () => {
    mockedApi.renameRoom.mockResolvedValue({ ...mockRoom, name: 'Flat 404' });
    mockedApi.listRooms.mockReturnValue(new Promise(() => {}));
    const queryClient = renderWithRooms([{ ...mockRoom, name: 'Flat 302' }]);

    fireEvent.press(screen.getByText('Rename room'));
    // Opens with the current name filled in.
    expect(screen.getByLabelText('Room name').props.value).toBe('Flat 302');
    fireEvent.changeText(screen.getByLabelText('Room name'), ' Flat 404 ');
    fireEvent.press(screen.getByText('Save'));

    // The row reads the cached rooms list, so it shows the new name once the cache is updated.
    await waitFor(() => expect(screen.getByText('Flat 404')).toBeTruthy());
    expect(mockedApi.renameRoom).toHaveBeenCalledWith(10, 'Flat 404');
    expect(queryClient.getQueryData<RoomListItem[]>(queryKeys.rooms)?.[0].name).toBe('Flat 404');
    expect(screen.queryByLabelText('Room name')).toBeNull();
  });

  it('does not save a blank name', () => {
    renderWithRooms([{ ...mockRoom, name: 'Flat 302' }]);

    fireEvent.press(screen.getByText('Rename room'));
    fireEvent.changeText(screen.getByLabelText('Room name'), '   ');
    fireEvent.press(screen.getByText('Save'));

    expect(mockedApi.renameRoom).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Room name')).toBeTruthy();
  });

  it('keeps the sheet open and alerts when renaming fails', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockedApi.renameRoom.mockRejectedValue(new Error('Only admins can rename'));
    renderWithRooms([{ ...mockRoom, name: 'Flat 302' }]);

    fireEvent.press(screen.getByText('Rename room'));
    fireEvent.changeText(screen.getByLabelText('Room name'), 'Flat 404');
    fireEvent.press(screen.getByText('Save'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Only admins can rename', undefined));
    expect(screen.getByLabelText('Room name')).toBeTruthy();
    alertSpy.mockRestore();
  });
});

describe('SettingsScreen profile header', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseUserRole.mockReturnValue({ role: 'Member' });
  });

  it("shows the user's name and email under their avatar, and Edit profile opens Profile", () => {
    mockedUseAuth.mockReturnValue({ user: mockUser, logout: jest.fn() });
    const navigation = makeNavigationMock();
    renderWithProviders(<SettingsScreen navigation={navigation} route={route} />);

    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.getByText('alice@example.com')).toBeTruthy();

    fireEvent.press(screen.getByText('Edit profile'));
    expect(navigation.navigate).toHaveBeenCalledWith('Profile');
  });

  it('shows just the email, once, when the user has no name', () => {
    mockedUseAuth.mockReturnValue({ user: { ...mockUser, name: null }, logout: jest.fn() });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);

    expect(screen.getAllByText('alice@example.com')).toHaveLength(1);
  });

  it('labels a guest as a guest account where the email would be', () => {
    mockedUseAuth.mockReturnValue({
      user: { id: 43, email: null, name: 'Ravi', profile: null, type: 'guest' },
      logout: jest.fn(),
    });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);

    expect(screen.getByText('Ravi')).toBeTruthy();
    expect(screen.getByText('Guest account')).toBeTruthy();
  });

  it('lists the account options first and the room options last', () => {
    mockedUseAuth.mockReturnValue({ user: mockUser, logout: jest.fn() });
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={route} />);

    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Edit profile',
      'Contact support',
      'Privacy',
      'Sign out',
      'Rename room',
      'Delete room',
    ]);
  });

  it('shows only the account options when opened from the rooms list', () => {
    mockedUseAuth.mockReturnValue({ user: mockUser, logout: jest.fn() });
    // RoomContext still holds the last room here, and the user is its Admin.
    mockedUseUserRole.mockReturnValue({ role: 'Admin' });
    renderWithProviders(<SettingsScreen navigation={makeNavigationMock()} route={{ params: undefined }} />);

    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([
      'Edit profile',
      'Contact support',
      'Privacy',
      'Sign out',
    ]);
  });

  it('opens Contact support and Privacy', () => {
    mockedUseAuth.mockReturnValue({ user: mockUser, logout: jest.fn() });
    const navigation = makeNavigationMock();
    renderWithProviders(<SettingsScreen navigation={navigation} route={route} />);

    fireEvent.press(screen.getByText('Contact support'));
    fireEvent.press(screen.getByText('Privacy'));
    expect(navigation.navigate).toHaveBeenCalledWith('ContactSupport');
    expect(navigation.navigate).toHaveBeenCalledWith('PrivacyPolicy');
  });
});
