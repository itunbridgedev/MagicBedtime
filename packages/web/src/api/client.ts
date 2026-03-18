import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import type { ApiResponse } from '@magic-bedtime/shared';

export const apiClient = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request interceptor: attach admin JWT if present ───────────────────────
apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('mb_admin_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ─── Response interceptor: unwrap { data, error } envelope ─────────────────
apiClient.interceptors.response.use(
  (response: AxiosResponse<ApiResponse<unknown>>) => {
    const envelope = response.data;

    if (envelope && envelope.error !== null && envelope.error !== undefined) {
      const err = new Error(envelope.error.message ?? 'API error');
      (err as Error & { code?: string }).code = envelope.error.code;
      return Promise.reject(err);
    }

    // Return a synthetic response whose .data is the unwrapped payload
    return { ...response, data: (envelope as { data: unknown }).data };
  },
  (error) => {
    // Handle network errors / non-2xx that Axios catches before interceptor
    if (error.response?.data?.error) {
      const apiErr = new Error(
        error.response.data.error.message ?? 'Request failed',
      );
      return Promise.reject(apiErr);
    }
    return Promise.reject(error);
  },
);

export default apiClient;
