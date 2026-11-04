import { api } from './api';
import { request } from './httpClient';

jest.mock('./httpClient', () => ({ request: jest.fn(() => Promise.resolve(undefined)) }));

const mockedRequest = request as jest.Mock;

describe('api', () => {
  beforeEach(() => jest.clearAllMocks());

  it('listRooms calls GET /rooms', () => {
    api.listRooms();
    expect(mockedRequest).toHaveBeenCalledWith('/rooms', 'GET');
  });

  it('createRoom without a name sends no body', () => {
    api.createRoom();
    expect(mockedRequest).toHaveBeenCalledWith('/rooms', 'POST', undefined);
  });

  it('createRoom with a name posts it', () => {
    api.createRoom('Flat 302');
    expect(mockedRequest).toHaveBeenCalledWith('/rooms', 'POST', { payload: { name: 'Flat 302' } });
  });

  it('renameRoom patches /rooms/:id with the name', () => {
    api.renameRoom(10, 'Flat 302');
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10', 'PATCH', { payload: { name: 'Flat 302' } });
  });

  it('getMe calls GET /users/me', () => {
    api.getMe();
    expect(mockedRequest).toHaveBeenCalledWith('/users/me', 'GET');
  });

  it('updateMe patches /users/me with the name', () => {
    api.updateMe('Alice B');
    expect(mockedRequest).toHaveBeenCalledWith('/users/me', 'PATCH', { payload: { name: 'Alice B' } });
  });

  it('createAvatarUpload posts the mime type and exact size', () => {
    api.createAvatarUpload('image/jpeg', 12345);
    expect(mockedRequest).toHaveBeenCalledWith('/users/me/avatar/upload-url', 'POST', {
      payload: { mime_type: 'image/jpeg', size: 12345 },
    });
  });

  it('confirmAvatar posts the upload key', () => {
    api.confirmAvatar('tmp/avatars/1/abc.jpg');
    expect(mockedRequest).toHaveBeenCalledWith('/users/me/avatar/confirm', 'POST', {
      payload: { upload_key: 'tmp/avatars/1/abc.jpg' },
    });
  });

  it('removeAvatar issues DELETE /users/me/avatar', () => {
    api.removeAvatar();
    expect(mockedRequest).toHaveBeenCalledWith('/users/me/avatar', 'DELETE');
  });

  it('createExpense posts material/money/participants payload', () => {
    api.createExpense(10, { material: 'Milk', money: 50, participant_user_ids: [1, 2] });
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10/expenses', 'POST', {
      payload: { material: 'Milk', money: 50, participant_user_ids: [1, 2] },
    });
  });

  it('listExpenses forwards query params', () => {
    api.listExpenses(10, { cursor: 5, limit: 20 });
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10/expenses', 'GET', {
      query: { cursor: 5, limit: 20 },
    });
  });

  it('updateMemberRole patches the role', () => {
    api.updateMemberRole(10, 2, 'Admin');
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10/members/2/role', 'PATCH', {
      payload: { role: 'Admin' },
    });
  });

  it('settleAll includes filters, defaulting to null', () => {
    api.settleAll(10, [{ user_email: 'a@x.com', pending_amount: 5 }]);
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10/splits/settle-all', 'POST', {
      payload: {
        members: [{ user_email: 'a@x.com', pending_amount: 5 }],
        date_from: null,
        date_to: null,
        member_emails: null,
      },
    });
  });

  it('createInvite posts to /rooms/:id/invites', () => {
    api.createInvite(10);
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10/invites', 'POST');
  });

  it('acceptInvite posts to /invites/:token/accept', () => {
    api.acceptInvite('tok123');
    expect(mockedRequest).toHaveBeenCalledWith('/invites/tok123/accept', 'POST');
  });

  it('deleteRoom issues a DELETE request', () => {
    api.deleteRoom(10);
    expect(mockedRequest).toHaveBeenCalledWith('/rooms/10', 'DELETE');
  });
});
