import type { Destination } from '@magic-bedtime/shared';
import apiClient from './client';

/**
 * GET /destinations
 * Returns all active destinations.
 */
export async function getDestinations(): Promise<Destination[]> {
  const response = await apiClient.get<Destination[]>('/destinations');
  return response.data;
}
