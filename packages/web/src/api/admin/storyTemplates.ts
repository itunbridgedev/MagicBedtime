import type { StoryTemplate } from '@magic-bedtime/shared';
import type { CreateStoryTemplateInput, UpdateStoryTemplateInput } from '@magic-bedtime/shared';
import apiClient from '../client';

const BASE = '/admin/story-templates';

export async function listAdminTemplates(): Promise<StoryTemplate[]> {
  const res = await apiClient.get<StoryTemplate[]>(BASE);
  return res.data;
}

export async function getAdminTemplate(id: string): Promise<StoryTemplate> {
  const res = await apiClient.get<StoryTemplate>(`${BASE}/${id}`);
  return res.data;
}

export async function createAdminTemplate(data: CreateStoryTemplateInput): Promise<StoryTemplate> {
  const res = await apiClient.post<StoryTemplate>(BASE, data);
  return res.data;
}

export async function updateAdminTemplate(id: string, data: UpdateStoryTemplateInput): Promise<StoryTemplate> {
  const res = await apiClient.put<StoryTemplate>(`${BASE}/${id}`, data);
  return res.data;
}

export async function deleteAdminTemplate(id: string): Promise<void> {
  await apiClient.delete(`${BASE}/${id}`);
}
