import apiClient from '../client';

export async function uploadImage(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiClient.post<{ url: string }>('/admin/uploads/image', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.url;
}
