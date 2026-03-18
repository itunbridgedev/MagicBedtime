import type { Session, GeneratedStoryPage, GenderType, ManualOffset } from '@magic-bedtime/shared';
import apiClient from './client';

export interface CreateSessionInput {
  child_name: string;
  gender: GenderType;
  character_id: string;
  destination_id: string;
  upload_id: string | null;
  manual_offset?: ManualOffset | null;
}

export interface CreateSessionResponse {
  sessionId: string;
  status: string;
}

/**
 * POST /sessions
 * Creates a new story session and kicks off background generation.
 */
export async function createSession(
  data: CreateSessionInput,
): Promise<CreateSessionResponse> {
  const response = await apiClient.post<{ session: { id: string; status: string } }>(
    '/sessions',
    data,
  );
  return {
    sessionId: response.data.session.id,
    status: response.data.session.status,
  };
}

/**
 * GET /sessions/:sessionId
 * Returns the current session record including status.
 */
export async function getSession(sessionId: string): Promise<Session> {
  const response = await apiClient.get<Session>(`/sessions/${sessionId}`);
  return response.data;
}

export interface SessionPagesResponse {
  status: string;
  pages: GeneratedStoryPage[] | null;
}

/**
 * GET /sessions/:sessionId/pages
 * Returns the session status and generated story pages.
 */
export async function getSessionPages(sessionId: string): Promise<SessionPagesResponse> {
  const response = await apiClient.get<SessionPagesResponse>(
    `/sessions/${sessionId}/pages`,
  );
  return response.data;
}
