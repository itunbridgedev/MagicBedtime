import apiClient from '../client';

export async function uploadSvg(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiClient.post<{ url: string }>('/admin/uploads/svg', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.url;
}
