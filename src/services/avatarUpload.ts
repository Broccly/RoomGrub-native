import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { FileSystemUploadType, getInfoAsync, uploadAsync } from 'expo-file-system/legacy';
import { api } from './api';
import { Me } from '../types/api';

// Avatars are drawn at most ~112px; 512px stays sharp on dense screens and is ~50–150 KB as
// JPEG, far under the backend's 2 MB limit.
const AVATAR_SIZE = 512;
const JPEG_QUALITY = 0.8;

export class AvatarUploadError extends Error {}

/**
 * Lets the user pick a photo and makes it their avatar:
 * pick (square crop) → square, 512px JPEG → presigned URL for its exact size → PUT to R2 → confirm.
 * Resolves to the updated user, or null if the picker was cancelled.
 */
export async function pickAndUploadAvatar(): Promise<Me | null> {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    // The system crop UI on Android/iOS; web has none, so the center crop below covers it.
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (picked.canceled || !picked.assets?.length) return null;
  const asset = picked.assets[0];

  // Center-crop to a square, then shrink: resizing a non-square photo to a square would stretch it.
  const side = Math.min(asset.width, asset.height);
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width !== asset.height) {
    context.crop({
      originX: Math.floor((asset.width - side) / 2),
      originY: Math.floor((asset.height - side) / 2),
      width: side,
      height: side,
    });
  }
  if (side > AVATAR_SIZE) context.resize({ width: AVATAR_SIZE, height: AVATAR_SIZE });
  const rendered = await context.renderAsync();
  const image = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });

  // The upload URL is signed for this exact byte count, so measure the file we will send.
  if (Platform.OS === 'web') {
    const blob = await (await fetch(image.uri)).blob();
    const upload = await api.createAvatarUpload('image/jpeg', blob.size);
    const response = await fetch(upload.upload_url, { method: 'PUT', headers: upload.headers, body: blob });
    assertUploaded(response.status);
    return api.confirmAvatar(upload.upload_key);
  }

  const info = await getInfoAsync(image.uri);
  if (!info.exists || !info.size) throw new AvatarUploadError("Couldn't read the photo. Please try another one.");
  const upload = await api.createAvatarUpload('image/jpeg', info.size);
  // Sends the file's raw bytes; okhttp/NSURLSession set Content-Length from the file.
  const response = await uploadAsync(upload.upload_url, image.uri, {
    httpMethod: 'PUT',
    uploadType: FileSystemUploadType.BINARY_CONTENT,
    headers: upload.headers,
  });
  assertUploaded(response.status);
  return api.confirmAvatar(upload.upload_key);
}

function assertUploaded(status: number) {
  if (status < 200 || status >= 300) {
    throw new AvatarUploadError("Couldn't upload the photo. Please try again.");
  }
}
