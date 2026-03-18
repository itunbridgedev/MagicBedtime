import type { Character } from '@magic-bedtime/shared';
import apiClient from './client';

/**
 * GET /characters
 * Returns all active characters including their pose frames.
 */
export async function getCharacters(): Promise<Character[]> {
  const response = await apiClient.get<Character[]>('/characters');
  return response.data;
}
