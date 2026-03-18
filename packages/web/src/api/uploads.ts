import type { ManualOffset, UploadResult } from '@magic-bedtime/shared';
import apiClient from './client';

export type UploadFaceResponse = UploadResult;

export interface AdjustFaceResponse {
  upload_id: string;
  manual_offset: ManualOffset;
  adjusted_face_url: string;
}

/**
 * POST /uploads/face
 * Uploads a face photo as multipart form data.
 * Pass characterId so the server can use the correct face_void for compositing.
 */
export async function uploadFacePhoto(
  file: File,
  characterId?: string | null,
): Promise<UploadFaceResponse> {
  const form = new FormData();
  form.append('photo', file);
  if (characterId) form.append('character_id', characterId);

  const response = await apiClient.post<UploadFaceResponse>('/uploads/face', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
}

/**
 * POST /uploads/face/:uploadId/adjust
 * Saves the manual pan/zoom offset for the uploaded photo.
 */
export async function adjustFacePhoto(
  uploadId: string,
  manualOffset: ManualOffset,
): Promise<AdjustFaceResponse> {
  const response = await apiClient.post<AdjustFaceResponse>(
    `/uploads/face/${uploadId}/adjust`,
    { manual_offset: manualOffset },
  );
  return response.data;
}
