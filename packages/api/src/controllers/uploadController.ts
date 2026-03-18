import type { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { detectFace } from '../services/faceDetectionService';
import { processFaceImage } from '../services/imageProcessingService';
import { getPublicUrl, filenameFromPath } from '../services/storageService';
import db from '../config/database';
import type { AdjustFaceInput, FaceVoid } from '@magic-bedtime/shared';

interface UploadRecord {
  upload_id: string;
  original_url: string;
  local_path: string;
  processed_url: string;
  face_detected: boolean;
  face_bounds_pixels: { x: number; y: number; width: number; height: number } | null;
  face_void: FaceVoid | null;
  landmarks: unknown;
  manual_offset: unknown;
}

const uploadStore = new Map<string, UploadRecord>();

// Default face_void used when no character is provided or character lookup fails
const DEFAULT_FACE_VOID: FaceVoid = {
  x: 112, y: 52, width: 176, height: 176, shape: 'ellipse', rotation: 0,
};

export async function uploadFace(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.file) {
      res.status(400).json({
        data: null,
        error: { message: 'No photo file provided', code: 'NO_FILE' },
      });
      return;
    }

    // ── Resolve face_void from character_id if provided ───────────────────
    const characterId = req.body?.character_id as string | undefined;
    let faceVoid: FaceVoid = DEFAULT_FACE_VOID;

    if (characterId) {
      const character = await db('characters').where({ id: characterId }).first();
      if (character?.face_void) {
        faceVoid = character.face_void as FaceVoid;
      }
    }

    // ── Detect face ───────────────────────────────────────────────────────
    const detection = await detectFace(req.file.path);

    const faceBoundsPixels = detection.face_bounds ?? {
      x: 0, y: 0,
      width: req.file.size > 0 ? 640 : 320,
      height: req.file.size > 0 ? 640 : 320,
    };

    // ── Composite the processed face PNG ──────────────────────────────────
    const processed = await processFaceImage({
      sourceImagePath: req.file.path,
      faceBoundsPixels,
      faceVoid,
    });

    const upload_id = uuidv4();
    const originalUrl = getPublicUrl(filenameFromPath(req.file.path));

    const record: UploadRecord = {
      upload_id,
      original_url: originalUrl,
      local_path: req.file.path,
      processed_url: processed.processedUrl,
      face_detected: detection.detected,
      face_bounds_pixels: faceBoundsPixels,
      face_void: faceVoid,
      landmarks: detection.landmarks,
      manual_offset: null,
    };

    uploadStore.set(upload_id, record);

    res.status(201).json({
      data: {
        upload_id,
        file_url: processed.processedUrl,
        face_detected: detection.detected,
        face_bounds: detection.detected ? {
          x: faceVoid.x,
          y: faceVoid.y,
          width: faceVoid.width,
          height: faceVoid.height,
          shape: faceVoid.shape,
          rotation: faceVoid.rotation,
        } : null,
      },
      error: null,
    });
  } catch (err) {
    next(err);
  }
}

export async function adjustFace(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { uploadId } = req.params;
    const { manual_offset } = req.body as AdjustFaceInput;

    const record = uploadStore.get(uploadId);
    if (!record) {
      res.status(404).json({
        data: null,
        error: { message: 'Upload not found', code: 'NOT_FOUND' },
      });
      return;
    }

    if (!record.face_bounds_pixels || !record.face_void) {
      res.status(422).json({
        data: null,
        error: { message: 'Cannot adjust — face bounds not available', code: 'NO_FACE_BOUNDS' },
      });
      return;
    }

    // Re-composite with the new manual offset
    const processed = await processFaceImage({
      sourceImagePath: record.local_path,
      faceBoundsPixels: record.face_bounds_pixels,
      faceVoid: record.face_void,
      manualOffset: manual_offset,
    });

    record.processed_url = processed.processedUrl;
    record.manual_offset = manual_offset;
    uploadStore.set(uploadId, record);

    res.json({
      data: {
        upload_id: uploadId,
        adjusted_face_url: processed.processedUrl,
        manual_offset,
      },
      error: null,
    });
  } catch (err) {
    next(err);
  }
}

export function getUploadRecord(uploadId: string): UploadRecord | undefined {
  return uploadStore.get(uploadId);
}
