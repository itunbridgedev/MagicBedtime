/**
 * useFaceDetection — Browser-only hook
 * Runs face-api.js TinyFaceDetector on each video frame via requestAnimationFrame.
 *
 * NOTE: This hook is intentionally web-only. In Phase 7 (React Native),
 * replace with expo-face-detector.
 */
import { useState, useEffect, useRef } from 'react';

export interface FaceBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface UseFaceDetectionReturn {
  faceBox: FaceBox | null;
  isModelLoaded: boolean;
  modelError: string | null;
}

const MODEL_URI = '/models/face-api';

// Module-level singleton so models only load once across strict-mode double invocations
let modelLoadPromise: Promise<void> | null = null;
let modelsReady = false;

function loadModels(): Promise<void> {
  if (!modelLoadPromise) {
    modelLoadPromise = (async () => {
      const faceapi = await import('face-api.js');
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URI),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URI),
      ]);
      modelsReady = true;
    })();
  }
  return modelLoadPromise;
}

// ── Standalone helpers used by the canvas CameraView ─────────────────────────

/**
 * Loads face detection + landmark models. Safe to call multiple times —
 * subsequent calls are no-ops once models are loaded.
 */
export function loadFaceModels(): Promise<void> {
  return loadModels();
}

/**
 * Detects the eye + nose + mouth region in a video frame.
 * Returns { x, y, w, h } in VIDEO pixel coords, or null if no face found.
 * padFactor adds proportional padding around the feature bbox.
 */
export async function detectFaceFeatures(
  videoEl: HTMLVideoElement,
  padFactor = 0.3,
): Promise<{ x: number; y: number; w: number; h: number } | null> {
  if (!modelsReady) return null;
  if (!videoEl || videoEl.readyState < 2) return null;

  const faceapi = await import('face-api.js');
  const opts    = new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.4 });
  // withFaceLandmarks(true) = use the tiny 68-point landmark model
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await (faceapi.detectSingleFace(videoEl, opts) as any).withFaceLandmarks(true);
  if (!result) return null;

  const lm  = result.landmarks;
  const pts = [...lm.getLeftEye(), ...lm.getRightEye(), ...lm.getNose(), ...lm.getMouth()];

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const rw = maxX - minX, rh = maxY - minY;
  const padX = rw * padFactor, padY = rh * padFactor;
  return { x: minX - padX, y: minY - padY, w: rw + padX * 2, h: rh + padY * 2 };
}

export function useFaceDetection(
  videoRef: React.RefObject<HTMLVideoElement>,
  enabled: boolean,
): UseFaceDetectionReturn {
  const [faceBox, setFaceBox] = useState<FaceBox | null>(null);
  const [isModelLoaded, setIsModelLoaded] = useState(modelsReady);
  const [modelError, setModelError] = useState<string | null>(null);
  const rafRef = useRef<number>(0);

  // Load models once
  useEffect(() => {
    if (modelsReady) {
      setIsModelLoaded(true);
      return;
    }
    loadModels()
      .then(() => setIsModelLoaded(true))
      .catch((err: Error) => setModelError(err.message ?? 'Failed to load face detection model'));
  }, []);

  // Detection loop
  useEffect(() => {
    if (!enabled || !isModelLoaded) return;

    let cancelled = false;

    async function detect() {
      if (cancelled) return;

      const video = videoRef.current;
      if (video && video.readyState >= 2) {
        try {
          const faceapi = await import('face-api.js');
          const result = await faceapi.detectSingleFace(
            video,
            new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 }),
          );
          if (!cancelled) {
            setFaceBox(
              result
                ? { x: result.box.x, y: result.box.y, width: result.box.width, height: result.box.height }
                : null,
            );
          }
        } catch {
          // Suppress per-frame errors silently
        }
      }

      if (!cancelled) {
        rafRef.current = requestAnimationFrame(detect);
      }
    }

    rafRef.current = requestAnimationFrame(detect);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
    };
  }, [enabled, isModelLoaded, videoRef]);

  return { faceBox, isModelLoaded, modelError };
}
