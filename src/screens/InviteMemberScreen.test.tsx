import React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import InviteMemberScreen from './InviteMemberScreen';
import { renderWithProviders } from '../test-utils/renderWithProviders';
import { api } from '../services/api';

jest.mock('../services/api');

const mockedApi = api as jest.Mocked<typeof api>;

describe('InviteMemberScreen', () => {
  beforeEach(() => jest.clearAllMocks());

  it('creates an invite and opens the share sheet with its link in one tap', async () => {
    mockedApi.createInvite.mockResolvedValue({
      token: 'tok123',
      room_id: 10,
      room_name: null,
      invited_by_email: 'alice@example.com',
      days_left: 7,
    });
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });

    renderWithProviders(<InviteMemberScreen />);
    fireEvent.press(screen.getByText('Invite Friend'));

    await waitFor(() =>
      expect(shareSpy).toHaveBeenCalledWith({
        message: 'Join my room on RoomGrub: https://roomgrub.broccly.in/invite/tok123',
        url: 'https://roomgrub.broccly.in/invite/tok123',
      }),
    );
    expect(mockedApi.createInvite).toHaveBeenCalledTimes(1);
  });

  it('shows an error alert when invite creation fails', async () => {
    mockedApi.createInvite.mockRejectedValue(new Error('Room not found'));
    const alertSpy = jest.spyOn(require('react-native').Alert, 'alert');
    const shareSpy = jest.spyOn(Share, 'share');

    renderWithProviders(<InviteMemberScreen />);
    fireEvent.press(screen.getByText('Invite Friend'));

    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Error', 'Room not found'));
    expect(shareSpy).not.toHaveBeenCalled();
  });
});
