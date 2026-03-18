import type { DestinationPage } from '@magic-bedtime/shared';
import type { CreateDestinationPageInput, UpdateDestinationPageInput } from '@magic-bedtime/shared';
import apiClient from '../client';

function base(destinationId: string) {
  return `/admin/destinations/${destinationId}/pages`;
}

export async function listDestinationPages(destinationId: string): Promise<DestinationPage[]> {
  const res = await apiClient.get<DestinationPage[]>(base(destinationId));
  return res.data;
}

export async function createDestinationPage(
  destinationId: string,
  data: CreateDestinationPageInput
): Promise<DestinationPage> {
  const res = await apiClient.post<DestinationPage>(base(destinationId), data);
  return res.data;
}

export async function getDestinationPage(
  destinationId: string,
  pageId: string
): Promise<DestinationPage> {
  const res = await apiClient.get<DestinationPage>(`${base(destinationId)}/${pageId}`);
  return res.data;
}

export async function updateDestinationPage(
  destinationId: string,
  pageId: string,
  data: UpdateDestinationPageInput
): Promise<DestinationPage> {
  const res = await apiClient.put<DestinationPage>(`${base(destinationId)}/${pageId}`, data);
  return res.data;
}

export async function deleteDestinationPage(
  destinationId: string,
  pageId: string
): Promise<void> {
  await apiClient.delete(`${base(destinationId)}/${pageId}`);
}

export async function reorderDestinationPages(
  destinationId: string,
  order: { id: string; page_order: number }[]
): Promise<DestinationPage[]> {
  const res = await apiClient.patch<DestinationPage[]>(`${base(destinationId)}/reorder`, { order });
  return res.data;
}
