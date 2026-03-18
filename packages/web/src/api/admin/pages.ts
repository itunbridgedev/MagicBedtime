import type { StoryPage } from '@magic-bedtime/shared';
import type { CreateStoryPageInput, UpdateStoryPageInput, ReorderPagesInput } from '@magic-bedtime/shared';
import apiClient from '../client';

function base(templateId: string) {
  return `/admin/story-templates/${templateId}/pages`;
}

export async function listAdminPages(templateId: string): Promise<StoryPage[]> {
  const res = await apiClient.get<StoryPage[]>(base(templateId));
  return res.data;
}

export async function createAdminPage(templateId: string, data: CreateStoryPageInput): Promise<StoryPage> {
  const res = await apiClient.post<StoryPage>(base(templateId), data);
  return res.data;
}

export async function updateAdminPage(
  templateId: string,
  pageId: string,
  data: UpdateStoryPageInput,
): Promise<StoryPage> {
  const res = await apiClient.put<StoryPage>(`${base(templateId)}/${pageId}`, data);
  return res.data;
}

export async function deleteAdminPage(templateId: string, pageId: string): Promise<void> {
  await apiClient.delete(`${base(templateId)}/${pageId}`);
}

export async function reorderAdminPages(
  templateId: string,
  order: ReorderPagesInput['order'],
): Promise<StoryPage[]> {
  const res = await apiClient.patch<StoryPage[]>(`${base(templateId)}/reorder`, { order });
  return res.data;
}
