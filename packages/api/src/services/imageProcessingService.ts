/**
 * Image Processing Service — Phase 4
 *
 * Uses sharp to:
 *  1. Crop the detected face region from the source photo
 *  2. Apply manual offset / scale adjustments
 *  3. Resize to fit the character's face_void dimensions (400×400 SVG space)
 *  4. Apply an elliptical alpha mask for face_void.shape === 'ellipse'
 *  5. Save a PNG and return the public URL
 */
import path from 'path';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import type { FaceVoid, ManualOffset } from '@magic-bedtime/shared';
import storageConfig from '../config/storage';
import { getPublicUrl } from './storageService';

export interface ProcessFaceOptions {
  sourceImagePath: string;
  /** Bounding box in image pixel coordinates from faceDetectionService */
  faceBoundsPixels: { x: number; y: number; width: number; height: number };
  /** Character's face_void — defines target dimensions and mask shape */
  faceVoid: FaceVoid;
  manualOffset?: ManualOffset | null;
}

export interface ProcessFaceResult {
  processedUrl: string;
  localPath: string;
}

export async function processFaceImage(
  options: ProcessFaceOptions,
): Promise<ProcessFaceResult> {
  const { sourceImagePath, faceBoundsPixels, faceVoid, manualOffset } = options;

  // ── Step 1: Get source image dimensions ──────────────────────────────────
  const meta = await sharp(sourceImagePath).metadata();
  const imgW = meta.width ?? 640;
  const imgH = meta.height ?? 640;

  // ── Step 2: Apply manual offset to the crop region ───────────────────────
  const dx    = manualOffset?.dx    ?? 0;
  const dy    = manualOffset?.dy    ?? 0;
  const scale = manualOffset?.scale ?? 1;

  const rawW = Math.round(faceBoundsPixels.width  * scale);
  const rawH = Math.round(faceBoundsPixels.height * scale);
  const rawX = Math.round(faceBoundsPixels.x + dx - (rawW - faceBoundsPixels.width)  / 2);
  const rawY = Math.round(faceBoundsPixels.y + dy - (rawH - faceBoundsPixels.height) / 2);

  // Clamp to image bounds
  const cropX = Math.max(0, Math.min(rawX, imgW - 1));
  const cropY = Math.max(0, Math.min(rawY, imgH - 1));
  const cropW = Math.max(1, Math.min(rawW, imgW - cropX));
  const cropH = Math.max(1, Math.min(rawH, imgH - cropY));

  // ── Step 3: Crop ──────────────────────────────────────────────────────────
  const cropped = await sharp(sourceImagePath)
    .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
    .toBuffer();

  // ── Step 4: Resize to face_void target dimensions ─────────────────────────
  const targetW = Math.round(faceVoid.width);
  const targetH = Math.round(faceVoid.height);

  const resized = await sharp(cropped)
    .resize(targetW, targetH, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .toBuffer();

  // ── Step 5: Apply mask ────────────────────────────────────────────────────
  let masked: Buffer;

  if (faceVoid.shape === 'ellipse') {
    const maskSvg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${targetW}" height="${targetH}">` +
      `<ellipse cx="${targetW / 2}" cy="${targetH / 2}" rx="${targetW / 2}" ry="${targetH / 2}" fill="white"/>` +
      `</svg>`,
    );
    masked = await sharp(resized)
      .composite([{ input: maskSvg, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } else {
    masked = await sharp(resized).png().toBuffer();
  }

  // ── Step 6: Rotate if face_void has rotation ──────────────────────────────
  if (faceVoid.rotation && faceVoid.rotation !== 0) {
    masked = await sharp(masked)
      .rotate(-faceVoid.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  // ── Step 7: Save ──────────────────────────────────────────────────────────
  const filename = `processed-${uuidv4()}.png`;
  const outputPath = path.join(storageConfig.localPath, filename);
  await sharp(masked).png().toFile(outputPath);

  return {
    processedUrl: getPublicUrl(filename),
    localPath: outputPath,
  };
}
