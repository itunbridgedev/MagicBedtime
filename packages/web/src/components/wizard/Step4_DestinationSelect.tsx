import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useWizardStore } from '@/store/wizardStore';
import { getDestinations } from '@/api/destinations';
import { createSession, getSession } from '@/api/sessions';
import Button from '@/components/ui/Button';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import DestinationCard from './DestinationCard';

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 60; // 90 seconds

const LOADING_MESSAGES = [
  'Weaving your story…',
  'Sprinkling magic dust…',
  'Painting enchanted landscapes…',
  'Waking the storybook fairies…',
  'Stitching words with moonlight…',
  'Almost ready for your adventure…',
];

export default function Step4_DestinationSelect() {
  const navigate = useNavigate();

  const {
    selectedDestinationId,
    setSelectedDestinationId,
    setSessionId,
    childName,
    gender,
    selectedCharacterId,
    uploadId,
    manualOffset,
    prevStep,
  } = useWizardStore();

  const [isCreating,   setIsCreating]   = useState(false);
  const [sessionIdLocal, setSessionIdLocal] = useState<string | null>(null);
  const [pollAttempts, setPollAttempts] = useState(0);
  const [createError,  setCreateError]  = useState<string | null>(null);
  const [messageIndex, setMessageIndex] = useState(0);

  // ── Fetch destinations ────────────────────────────────────────────────────
  const { data: destinations, isLoading, isError, error } = useQuery({
    queryKey: ['destinations'],
    queryFn:  getDestinations,
  });

  // ── Rotate loading messages ───────────────────────────────────────────────
  useEffect(() => {
    if (!isCreating) return;
    const id = setInterval(() => {
      setMessageIndex((i) => (i + 1) % LOADING_MESSAGES.length);
    }, 2500);
    return () => clearInterval(id);
  }, [isCreating]);

  // ── Polling loop ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!sessionIdLocal) return;

    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout>;

    async function poll(attempt: number) {
      if (cancelled) return;
      if (attempt > MAX_POLL_ATTEMPTS) {
        setCreateError('Story generation is taking too long. Please try again.');
        setIsCreating(false);
        return;
      }

      try {
        const session = await getSession(sessionIdLocal!);

        if (session.status === 'ready') {
          if (!cancelled) {
            navigate(`/storybook/${sessionIdLocal}`);
          }
          return;
        }

        if (session.status === 'error') {
          if (!cancelled) {
            setCreateError('Story generation failed. Please try again.');
            setIsCreating(false);
          }
          return;
        }

        // Still pending/processing — schedule next poll
        timeoutId = setTimeout(() => {
          if (!cancelled) poll(attempt + 1);
        }, POLL_INTERVAL_MS);

        setPollAttempts(attempt);
      } catch (err) {
        if (!cancelled) {
          setCreateError((err as Error)?.message ?? 'Failed to check story status.');
          setIsCreating(false);
        }
      }
    }

    void poll(1);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [sessionIdLocal, navigate]);

  // ── Create session ────────────────────────────────────────────────────────
  async function handleBeginAdventure() {
    if (!selectedDestinationId || !selectedCharacterId || !gender || !childName) return;

    setCreateError(null);
    setIsCreating(true);

    try {
      const result = await createSession({
        child_name:     childName,
        gender,
        character_id:   selectedCharacterId,
        destination_id: selectedDestinationId,
        upload_id:      uploadId,
        manual_offset:  uploadId ? manualOffset : null,
      });

      setSessionId(result.sessionId);
      setSessionIdLocal(result.sessionId);

      // If already ready, navigate immediately
      if (result.status === 'ready') {
        navigate(`/storybook/${result.sessionId}`);
      }
    } catch (err) {
      setCreateError((err as Error)?.message ?? 'Could not start your adventure. Please try again.');
      setIsCreating(false);
    }
  }

  // ── Loading/generating overlay ────────────────────────────────────────────
  if (isCreating) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 gap-8">
        {/* Magical animation */}
        <div className="relative w-40 h-40">
          {/* Outer ring */}
          <div className="absolute inset-0 rounded-full border-4 border-primary-200 animate-spin-slow" />
          {/* Inner ring (opposite direction) */}
          <div
            className="absolute inset-4 rounded-full border-4 border-secondary-300"
            style={{ animation: 'spin 2s linear infinite reverse' }}
          />
          {/* Center */}
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-5xl animate-sparkle">✨</span>
          </div>

          {/* Orbiting stars */}
          {['⭐', '🌟', '💫'].map((star, i) => (
            <div
              key={i}
              className="absolute text-xl"
              style={{
                top:    '50%',
                left:   '50%',
                transformOrigin: '0 -60px',
                animation: `spin ${2 + i * 0.7}s linear infinite`,
                animationDelay: `${i * 0.4}s`,
                marginTop:  '-0.5em',
                marginLeft: '-0.5em',
              }}
            >
              {star}
            </div>
          ))}
        </div>

        <div className="text-center">
          <h2 className="font-display text-3xl text-primary-600 mb-2">
            {LOADING_MESSAGES[messageIndex]}
          </h2>
          <p className="text-gray-400 font-body text-base">
            Creating a magical story just for {childName}…
          </p>
        </div>

        <div className="flex items-center gap-2 text-gray-400 text-sm">
          <LoadingSpinner size="sm" />
          <span className="font-body">
            {pollAttempts > 0 ? `Checking progress… (${pollAttempts})` : 'Starting up…'}
          </span>
        </div>

        {createError && (
          <div className="bg-red-50 rounded-2xl p-4 text-center max-w-xs">
            <p className="text-red-600 font-body text-sm mb-3">{createError}</p>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setIsCreating(false);
                setSessionIdLocal(null);
                setCreateError(null);
              }}
            >
              Try Again
            </Button>
          </div>
        )}
      </div>
    );
  }

  // ── Main select UI ────────────────────────────────────────────────────────
  return (
    <div className="flex-1 flex flex-col px-4 py-6 gap-6 max-w-2xl mx-auto w-full">
      {/* Heading */}
      <div className="text-center">
        <h2 className="font-display text-4xl text-primary-700 leading-tight mb-1">
          Where do you want to go?
        </h2>
        <p className="text-gray-500 font-body text-lg">
          Pick your adventure destination!
        </p>
      </div>

      {/* Content */}
      {isLoading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <LoadingSpinner size="lg" color="secondary" />
          <p className="font-body text-secondary-500 text-lg font-semibold animate-pulse">
            Discovering magical lands…
          </p>
        </div>
      )}

      {isError && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-4">
          <div className="text-5xl">🗺️</div>
          <p className="font-body text-red-500 text-center text-lg">
            {(error as Error)?.message ?? 'Could not load destinations. Please try again.'}
          </p>
          <button
            onClick={() => window.location.reload()}
            className="text-primary-600 underline font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {!isLoading && !isError && destinations && destinations.length === 0 && (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-gray-400 font-body text-lg">No destinations available yet.</p>
        </div>
      )}

      {!isLoading && !isError && destinations && destinations.length > 0 && (
        <div className="flex-1 overflow-y-auto pb-2">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {destinations.map((dest) => (
              <DestinationCard
                key={dest.id}
                destination={dest}
                isSelected={selectedDestinationId === dest.id}
                onClick={() => setSelectedDestinationId(dest.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* Error from creation */}
      {createError && (
        <p className="text-red-500 text-sm text-center font-body">{createError}</p>
      )}

      {/* Begin Adventure button */}
      <Button
        size="lg"
        className="w-full text-xl btn-shimmer"
        disabled={!selectedDestinationId || isLoading}
        loading={isCreating}
        onClick={handleBeginAdventure}
      >
        🚀 Begin Adventure!
      </Button>

      {/* Back button */}
      <button
        onClick={prevStep}
        className="self-start text-primary-400 hover:text-primary-600 font-semibold flex items-center gap-1 transition-colors"
      >
        ← Back
      </button>
    </div>
  );
}
