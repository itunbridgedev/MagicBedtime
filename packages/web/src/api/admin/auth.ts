import type { LoginResponse, AdminUser } from '@magic-bedtime/shared';
import apiClient from '../client';

export async function adminLogin(email: string, password: string): Promise<LoginResponse> {
  const res = await apiClient.post<LoginResponse>('/admin/auth/login', { email, password });
  return res.data;
}

export async function getAdminMe(): Promise<AdminUser> {
  const res = await apiClient.get<AdminUser>('/admin/auth/me');
  return res.data;
}
