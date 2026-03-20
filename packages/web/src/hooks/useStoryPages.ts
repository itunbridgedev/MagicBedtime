import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Character, GeneratedStoryPage, Session } from '@magic-bedtime/shared';
import { getSession, getSessionPages } from '@/api/sessions';
import { getCharacters } from '@/api/characters';

interface UseStoryPagesResult {
  session: Session | null;
  pages: GeneratedStoryPage[] | null;
  character: Character | null;
  characters: Character[];
  /** URL of the child's face photo, cropped and sized to the character's face void. */
  captureUrl: string | null;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
}

export function useStoryPages(sessionId: string): UseStoryPagesResult {
  const sessionQuery = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => getSession(sessionId),
    enabled: !!sessionId,
  });

  const pagesQuery = useQuery({
    queryKey: ['sessionPages', sessionId],
    queryFn: () => getSessionPages(sessionId),
    enabled: sessionQuery.data?.status === 'ready',
  });

  const charactersQuery = useQuery({
    queryKey: ['characters'],
    queryFn: getCharacters,
    staleTime: Infinity,
  });

  const character = useMemo(
    () => charactersQuery.data?.find((c) => c.id === sessionQuery.data?.character_id) ?? null,
    [charactersQuery.data, sessionQuery.data?.character_id],
  );

  return {
    session: sessionQuery.data ?? null,
    pages: pagesQuery.data?.pages ?? null,
    character,
    characters: charactersQuery.data ?? [],
    captureUrl: sessionQuery.data?.processed_face_url ?? null,
    isLoading: sessionQuery.isLoading || pagesQuery.isLoading || charactersQuery.isLoading,
    isError: sessionQuery.isError || pagesQuery.isError,
    error: (sessionQuery.error ?? pagesQuery.error) as Error | null,
  };
}
