import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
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

jest.mock('../hooks/useAuth');
jest.mock('../services/api');

const mockedUseAuth = useAuth as jest.Mock;
const mockedApi = api as jest.Mocked<typeof api>;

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
