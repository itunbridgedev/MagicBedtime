import type { Destination } from '@magic-bedtime/shared';
import type { CreateDestinationInput, UpdateDestinationInput } from '@magic-bedtime/shared';
import apiClient from '../client';

const BASE = '/admin/destinations';

export async function listAdminDestinations(): Promise<Destination[]> {
  const res = await apiClient.get<Destination[]>(BASE);
  return res.data;
}

export async function createAdminDestination(data: CreateDestinationInput): Promise<Destination> {
  const res = await apiClient.post<Destination>(BASE, data);
  return res.data;
}

export async function updateAdminDestination(id: string, data: UpdateDestinationInput): Promise<Destination> {
  const res = await apiClient.put<Destination>(`${BASE}/${id}`, data);
  return res.data;
}

export async function deleteAdminDestination(id: string): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}
