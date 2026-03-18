/**
 * Face Detection Service — Phase 4
 *
 * Attempts to load face-api.js with @tensorflow/tfjs-node for real detection.
 * Falls back to a smart center-crop heuristic if TF native bindings are
 * unavailable (e.g., Node v24 on Windows where prebuilts don't exist yet).
 */
import path from 'path';
import sharp from 'sharp';

export interface FaceDetectionResult {
  detected: boolean;
  /** Bounding box in IMAGE PIXEL coordinates (not SVG space) */
  face_bounds: { x: number; y: number; width: number; height: number } | null;
  landmarks: Record<string, unknown> | null;
}

const MODELS_PATH = path.join(__dirname, '../../models/face-api');

// Module-level state for lazy init
let faceapiModule: typeof import('face-api.js') | null = null;
let modelsLoadPromise: Promise<void> | null = null;
let tfAvailable = false;

async function tryLoadFaceApi(): Promise<void> {
  try {
    const faceapi = await import('face-api.js');

    // Monkey-patch the Node.js environment using the `canvas` package
    const canvasLib = await import('canvas');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    faceapi.env.monkeyPatch(canvasLib as any);

    await faceapi.nets.tinyFaceDetector.loadFromDisk(MODELS_PATH);
    await faceapi.nets.faceLandmark68TinyNet.loadFromDisk(MODELS_PATH);

    faceapiModule = faceapi;
    tfAvailable = true;
    console.log('[FaceDetectionService] face-api.js loaded successfully');
  } catch (err) {
    console.warn('[FaceDetectionService] Could not load face-api.js — using heuristic fallback:', (err as Error).message);
    tfAvailable = false;
  }
}

function ensureModelsLoaded(): Promise<void> {
  if (!modelsLoadPromise) {
    modelsLoadPromise = tryLoadFaceApi();
  }
  return modelsLoadPromise;
}

// Pre-warm on module load (fire and forget — detection calls await this)
void ensureModelsLoaded();

// ── Heuristic fallback ────────────────────────────────────────────────────────

async function heuristicFaceBounds(
  imagePath: string,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const { width = 640, height = 640 } = await sharp(imagePath).metadata();
  // Portrait selfies typically have the face in the upper-center ~35% of the frame
  const faceW = Math.round(width * 0.45);
  const faceH = Math.round(height * 0.45);
  const faceX = Math.round((width - faceW) / 2);
  const faceY = Math.round(height * 0.08);
  return { x: faceX, y: faceY, width: faceW, height: faceH };
}

// ── Main export ───────────────────────────────────────────────────────────────

export async function detectFace(imagePath: string): Promise<FaceDetectionResult> {
  await ensureModelsLoaded();

  if (tfAvailable && faceapiModule) {
    try {
      const faceapi = faceapiModule;
      const { createCanvas, loadImage } = await import('canvas');

      const img = await loadImage(imagePath);
      const canvas = createCanvas(img.width, img.height);
      const ctx = canvas.getContext('2d');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ctx.drawImage(img as any, 0, 0);

      const detection = await faceapi
        .detectSingleFace(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          canvas as any,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }),
        )
        .withFaceLandmarks(true);

      if (!detection) {
        console.log('[FaceDetectionService] No face detected — using heuristic bounds');
        const bounds = await heuristicFaceBounds(imagePath);
        return { detected: false, face_bounds: bounds, landmarks: null };
      }

      const box = detection.detection.box;
      const lm = detection.landmarks;
      const positions = lm.positions;

      return {
        detected: true,
        face_bounds: {
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.round(box.width),
          height: Math.round(box.height),
        },
        landmarks: {
          leftEye:  { x: positions[36].x, y: positions[36].y },
          rightEye: { x: positions[45].x, y: positions[45].y },
          nose:     { x: positions[30].x, y: positions[30].y },
          mouth:    { x: positions[48].x, y: positions[48].y },
        },
      };
    } catch (err) {
      console.error('[FaceDetectionService] Detection error — falling back to heuristic:', err);
    }
  }

  // Heuristic fallback
  const bounds = await heuristicFaceBounds(imagePath);
  return { detected: false, face_bounds: bounds, landmarks: null };
}
