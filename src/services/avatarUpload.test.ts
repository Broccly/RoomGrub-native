import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { FileSystemUploadType, getInfoAsync, uploadAsync } from 'expo-file-system/legacy';
import { AvatarUploadError, pickAndUploadAvatar } from './avatarUpload';
import { api } from './api';
import { ApiError } from './httpClient';
import { mockUser } from '../test-utils/fixtures';

jest.mock('./api');
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('expo-file-system/legacy', () => ({
  getInfoAsync: jest.fn(),
  uploadAsync: jest.fn(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
}));

const mockedApi = api as jest.Mocked<typeof api>;
const pick = ImagePicker.launchImageLibraryAsync as jest.Mock;
const manipulate = ImageManipulator.manipulate as jest.Mock;
const mockedGetInfo = getInfoAsync as jest.Mock;
const mockedUpload = uploadAsync as jest.Mock;

const SAVED_URI = 'file:///cache/avatar.jpg';
const upload = {
  upload_url: 'https://r2.example/tmp/avatars/1/abc.jpg?X-Amz-Signature=sig',
  upload_key: 'tmp/avatars/1/abc.jpg',
  headers: { 'Content-Type': 'image/jpeg' },
  expires_in: 300,
};
const confirmed = { ...mockUser, profile: 'https://avatars.example/avatars/1/abc.jpg', type: 'registered' as const };

let context: { crop: jest.Mock; resize: jest.Mock; renderAsync: jest.Mock };
let saveAsync: jest.Mock;

function pickPhoto(width: number, height: number) {
  pick.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///picked.jpg', width, height }] });
}

describe('pickAndUploadAvatar', () => {
  const originalOS = Platform.OS;
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    saveAsync = jest.fn().mockResolvedValue({ uri: SAVED_URI, width: 512, height: 512 });
    context = {
      crop: jest.fn(() => context),
      resize: jest.fn(() => context),
      renderAsync: jest.fn().mockResolvedValue({ saveAsync }),
    };
    manipulate.mockReturnValue(context);
    mockedGetInfo.mockResolvedValue({ exists: true, size: 48213, uri: SAVED_URI });
    mockedUpload.mockResolvedValue({ status: 200, body: '', headers: {} });
    mockedApi.createAvatarUpload.mockResolvedValue(upload);
    mockedApi.confirmAvatar.mockResolvedValue(confirmed);
  });

  afterEach(() => {
    Platform.OS = originalOS;
    global.fetch = originalFetch;
  });

  it('does nothing when the picker is cancelled', async () => {
    pick.mockResolvedValue({ canceled: true, assets: null });

    await expect(pickAndUploadAvatar()).resolves.toBeNull();
    expect(manipulate).not.toHaveBeenCalled();
    expect(mockedApi.createAvatarUpload).not.toHaveBeenCalled();
  });

  it('asks for a square crop of an image only', async () => {
    pickPhoto(1024, 1024);
    await pickAndUploadAvatar();

    expect(pick).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: 'images', allowsEditing: true, aspect: [1, 1] }),
    );
  });

  it('shrinks the photo to a 512px JPEG and uploads exactly its bytes, then confirms', async () => {
    pickPhoto(1024, 1024);

    await expect(pickAndUploadAvatar()).resolves.toEqual(confirmed);

    expect(context.crop).not.toHaveBeenCalled();
    expect(context.resize).toHaveBeenCalledWith({ width: 512, height: 512 });
    expect(saveAsync).toHaveBeenCalledWith({ format: SaveFormat.JPEG, compress: 0.8 });
    // The URL is signed for this size, read from the file that is then sent.
    expect(mockedGetInfo).toHaveBeenCalledWith(SAVED_URI);
    expect(mockedApi.createAvatarUpload).toHaveBeenCalledWith('image/jpeg', 48213);
    expect(mockedUpload).toHaveBeenCalledWith(upload.upload_url, SAVED_URI, {
      httpMethod: 'PUT',
      uploadType: FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': 'image/jpeg' },
    });
    expect(mockedApi.confirmAvatar).toHaveBeenCalledWith('tmp/avatars/1/abc.jpg');
  });

  it('center-crops a non-square photo before resizing, so it is not stretched', async () => {
    pickPhoto(1200, 800);

    await pickAndUploadAvatar();

    expect(context.crop).toHaveBeenCalledWith({ originX: 200, originY: 0, width: 800, height: 800 });
    expect(context.crop.mock.invocationCallOrder[0]).toBeLessThan(context.resize.mock.invocationCallOrder[0]);
  });

  it('does not enlarge a photo smaller than 512px', async () => {
    pickPhoto(300, 300);

    await pickAndUploadAvatar();

    expect(context.resize).not.toHaveBeenCalled();
  });

  it('does not confirm when R2 rejects the upload', async () => {
    pickPhoto(1024, 1024);
    mockedUpload.mockResolvedValue({ status: 403, body: 'SignatureDoesNotMatch', headers: {} });

    await expect(pickAndUploadAvatar()).rejects.toBeInstanceOf(AvatarUploadError);
    expect(mockedApi.confirmAvatar).not.toHaveBeenCalled();
  });

  it('stops before uploading when the backend refuses an upload URL (e.g. 503, R2 not set up)', async () => {
    pickPhoto(1024, 1024);
    mockedApi.createAvatarUpload.mockRejectedValue(new ApiError(503, 'Avatar uploads are not configured'));

    await expect(pickAndUploadAvatar()).rejects.toMatchObject({ status: 503 });
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it("fails clearly when the saved photo can't be read", async () => {
    pickPhoto(1024, 1024);
    mockedGetInfo.mockResolvedValue({ exists: false, uri: SAVED_URI, isDirectory: false });

    await expect(pickAndUploadAvatar()).rejects.toBeInstanceOf(AvatarUploadError);
    expect(mockedApi.createAvatarUpload).not.toHaveBeenCalled();
  });

  it('on web, PUTs the blob with fetch and signs for its size', async () => {
    Platform.OS = 'web';
    pickPhoto(1024, 1024);
    const blob = { size: 51200 };
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({ blob: () => Promise.resolve(blob) })
      .mockResolvedValueOnce({ status: 200 });
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(pickAndUploadAvatar()).resolves.toEqual(confirmed);

    expect(mockedApi.createAvatarUpload).toHaveBeenCalledWith('image/jpeg', 51200);
    expect(fetchMock).toHaveBeenLastCalledWith(upload.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
    });
    expect(mockedUpload).not.toHaveBeenCalled();
    expect(mockedApi.confirmAvatar).toHaveBeenCalledWith('tmp/avatars/1/abc.jpg');
  });
});
