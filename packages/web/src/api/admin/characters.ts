import type { Character, CharacterPose } from '@magic-bedtime/shared';
import type {
  CreateCharacterInput,
  UpdateCharacterInput,
  CreateCharacterPoseInput,
  UpdateCharacterPoseInput,
} from '@magic-bedtime/shared';
import type { PoseType } from '@magic-bedtime/shared';
import apiClient from '../client';

const BASE = '/admin/characters';

export async function listAdminCharacters(): Promise<Character[]> {
  const res = await apiClient.get<Character[]>(BASE);
  return res.data;
}

export async function getAdminCharacter(id: string): Promise<Character> {
  const res = await apiClient.get<Character>(`${BASE}/${id}`);
  return res.data;
}

export async function createAdminCharacter(data: CreateCharacterInput): Promise<Character> {
  const res = await apiClient.post<Character>(BASE, data);
  return res.data;
}

export async function updateAdminCharacter(id: string, data: UpdateCharacterInput): Promise<Character> {
  const res = await apiClient.put<Character>(`${BASE}/${id}`, data);
  return res.data;
}

export async function deleteAdminCharacter(id: string): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}

export async function createCharacterPose(
  characterId: string,
  data: CreateCharacterPoseInput,
): Promise<CharacterPose> {
  const res = await apiClient.post<CharacterPose>(`${BASE}/${characterId}/poses`, data);
  return res.data;
}

export async function updateCharacterPose(
  characterId: string,
  pose: PoseType,
  data: UpdateCharacterPoseInput,
): Promise<CharacterPose> {
  const res = await apiClient.put<CharacterPose>(`${BASE}/${characterId}/poses/${pose}`, data);
  return res.data;
}

export async function deleteCharacterPose(characterId: string, pose: PoseType): Promise<void> {
  await apiClient.delete(`${BASE}/${characterId}/poses/${pose}`);
}
