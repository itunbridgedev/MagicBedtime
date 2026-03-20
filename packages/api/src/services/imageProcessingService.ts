/**
 * Image Processing Service — Phase 4
 *
 * processFaceImage         — crop + ellipse-mask the face photo → PNG (wizard step-3 preview)
 * compositeAllCharacterFrames — for each pose/frame, build a self-contained "Clipped Photo"
 *                               SVG: the original face photo scaled/positioned so the detected
 *                               face aligns with the face void, clipped to the face void shape.
 *                               Stored in composited_frames; rendered as an overlay on top of
 *                               the raw character frame SVG in the storybook player.
 */
import { readFile, writeFile } from 'fs/promises';
import path from 'path';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import type { FaceVoid, ManualOffset } from '@magic-bedtime/shared';
import storageConfig from '../config/storage';
import { getPublicUrl } from './storageService';

// ─── Face-only processing (wizard step-3 preview PNG) ─────────────────────────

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

/**
 * Crop, resize, and ellipse-mask the child's face photo.
 * Returns a PNG Buffer sized to faceVoid.width × faceVoid.height.
 * Used for the wizard step-3 preview only.
 */
async function processFaceToBuffer(options: ProcessFaceOptions): Promise<Buffer> {
  const { sourceImagePath, faceBoundsPixels, faceVoid, manualOffset } = options;

  const meta = await sharp(sourceImagePath).metadata();
  const imgW = meta.width ?? 640;
  const imgH = meta.height ?? 640;

  const dx    = manualOffset?.dx    ?? 0;
  const dy    = manualOffset?.dy    ?? 0;
  const scale = manualOffset?.scale ?? 1;

  const rawW = Math.round(faceBoundsPixels.width  * scale);
  const rawH = Math.round(faceBoundsPixels.height * scale);
  const rawX = Math.round(faceBoundsPixels.x + dx - (rawW - faceBoundsPixels.width)  / 2);
  const rawY = Math.round(faceBoundsPixels.y + dy - (rawH - faceBoundsPixels.height) / 2);

  const cropX = Math.max(0, Math.min(rawX, imgW - 1));
  const cropY = Math.max(0, Math.min(rawY, imgH - 1));
  const cropW = Math.max(1, Math.min(rawW, imgW - cropX));
  const cropH = Math.max(1, Math.min(rawH, imgH - cropY));

  // Convert normalised face-void dimensions (stored in 400×400 NORM space by
  // FaceVoidEditor) back to actual SVG coordinate units using the viewBox
  // dimensions recorded at save time.  This ensures the photo's pixel
  // proportions match the face void's visual proportions in the SVG, avoiding
  // stretching when vw ≠ vh (i.e. the SVG viewBox is non-square).
  const NORM  = 400;
  const svgVw = faceVoid.svgShape?.vw ?? NORM;
  const svgVh = faceVoid.svgShape?.vh ?? NORM;
  const targetW = Math.max(1, Math.round(faceVoid.width  * svgVw / NORM));
  const targetH = Math.max(1, Math.round(faceVoid.height * svgVh / NORM));

  const resized = await sharp(sourceImagePath)
    .extract({ left: cropX, top: cropY, width: cropW, height: cropH })
    .resize(targetW, targetH, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .toBuffer();

  let masked: Buffer;

  if (faceVoid.shape === 'ellipse') {
    // Build ellipse mask as raw RGBA pixels — avoids sharp SVG-rendering transparency issues.
    const maskPixels = Buffer.alloc(targetW * targetH * 4);
    const cx = targetW / 2, cy = targetH / 2;
    const rx = targetW / 2, ry = targetH / 2;
    for (let py = 0; py < targetH; py++) {
      for (let px = 0; px < targetW; px++) {
        const ddx = (px - cx) / rx;
        const ddy = (py - cy) / ry;
        const inside = ddx * ddx + ddy * ddy <= 1;
        const i = (py * targetW + px) * 4;
        maskPixels[i] = maskPixels[i + 1] = maskPixels[i + 2] = inside ? 255 : 0;
        maskPixels[i + 3] = inside ? 255 : 0;
      }
    }
    const maskBuf = await sharp(maskPixels, {
      raw: { width: targetW, height: targetH, channels: 4 },
    }).png().toBuffer();
    masked = await sharp(resized)
      .composite([{ input: maskBuf, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } else {
    masked = await sharp(resized).png().toBuffer();
  }

  if (faceVoid.rotation && faceVoid.rotation !== 0) {
    masked = await sharp(masked)
      .rotate(-faceVoid.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
  }

  return masked;
}

export async function processFaceImage(options: ProcessFaceOptions): Promise<ProcessFaceResult> {
  const buffer = await processFaceToBuffer(options);
  const filename = `processed-${uuidv4()}.png`;
  const outputPath = path.join(storageConfig.localPath, filename);
  await sharp(buffer).png().toFile(outputPath);
  return {
    processedUrl: getPublicUrl(filename),
    localPath: outputPath,
  };
}

// ─── Clipped Photo builder ────────────────────────────────────────────────────

/**
 * Build a self-contained "Clipped Photo" SVG for a single character frame.
 *
 * The SVG has a viewBox of "0 0 {faceVoid.width} {faceVoid.height}" and contains:
 *   - A <clipPath> matching the original face void shape (translated to local coordinates).
 *   - The original face photo as a base64 <image>, scaled and positioned so the detected
 *     face center aligns with the center of the local viewBox.
 *
 * This SVG is stored in composited_frames and rendered as an overlay on top of the
 * unmodified character frame SVG in the storybook player. The frame SVG still contains
 * the lime-green face void placeholder, which is covered by this overlay.
 */
async function buildClippedPhoto(
  faceVoid: FaceVoid,
  sourceImagePath: string,
  faceBoundsPixels: { x: number; y: number; width: number; height: number },
  manualOffset?: ManualOffset | null,
): Promise<string> {
  const w = faceVoid.width;
  const h = faceVoid.height;
  const clipId = `fcp-${uuidv4().slice(0, 8)}`;

  // ── Clip path shape in local coordinate space (origin = face void top-left) ──
  // The original shape lives at (faceVoid.x, faceVoid.y) in SVG space.
  // Wrapping in translate(-faceVoid.x, -faceVoid.y) maps it to local (0, 0).
  let clipShapeXml: string;
  if (faceVoid.svgShape) {
    const { tag, attrs, elemTransform } = faceVoid.svgShape;
    const attrStr = [
      ...Object.entries(attrs).map(([k, v]) => `${k}="${v}"`),
      'fill="white"',
      ...(elemTransform ? [`transform="${elemTransform}"`] : []),
    ].join(' ');
    clipShapeXml =
      `<g transform="translate(${-faceVoid.x}, ${-faceVoid.y})">` +
      `<${tag} ${attrStr}/>` +
      `</g>`;
  } else if (faceVoid.shape === 'ellipse') {
    clipShapeXml = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="white"/>`;
  } else {
    clipShapeXml = `<rect x="0" y="0" width="${w}" height="${h}" fill="white"/>`;
  }

  // ── Image placement in local coordinate space ────────────────────────────
  // Scale the original photo so the effective face width == face void width,
  // then position it so the detected face center sits at (w/2, h/2) in local space.
  const photoMeta = await sharp(sourceImagePath).metadata();
  const photoW = photoMeta.width ?? 640;
  const photoH = photoMeta.height ?? 640;

  const dx      = manualOffset?.dx    ?? 0;
  const dy      = manualOffset?.dy    ?? 0;
  const moScale = manualOffset?.scale ?? 1;

  const effectiveFaceW = faceBoundsPixels.width * moScale;
  const faceCenterX    = faceBoundsPixels.x + faceBoundsPixels.width  / 2 + dx;
  const faceCenterY    = faceBoundsPixels.y + faceBoundsPixels.height / 2 + dy;

  const photoToLocal = w / effectiveFaceW;
  const imgW = photoW * photoToLocal;
  const imgH = photoH * photoToLocal;
  const imgX = w / 2 - faceCenterX * photoToLocal;
  const imgY = h / 2 - faceCenterY * photoToLocal;

  // Optional rotation around the local center (matches face void rotation)
  const rot = faceVoid.rotation ?? 0;
  const transformAttr = rot !== 0 ? ` transform="rotate(${rot}, ${w / 2}, ${h / 2})"` : '';

  // ── Embed original photo as base64 ────────────────────────────────────────
  const photoBuffer = await readFile(sourceImagePath);
  const fmt  = photoMeta.format ?? 'jpeg';
  const mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
  const dataUri = `data:${mime};base64,${photoBuffer.toString('base64')}`;

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" ` +
    `width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><clipPath id="${clipId}">${clipShapeXml}</clipPath></defs>` +
    `<image x="${imgX.toFixed(2)}" y="${imgY.toFixed(2)}" ` +
    `width="${imgW.toFixed(2)}" height="${imgH.toFixed(2)}" ` +
    `href="${dataUri}" clip-path="url(#${clipId})"${transformAttr}/>` +
    `</svg>`
  );
}

// ─── All-frames clipped photo builder (public API) ────────────────────────────

export interface PoseFrameInfo {
  pose: string;
  frame1_svg_url: string;
  frame2_svg_url: string;
  frame1_face_void: FaceVoid | null;
  frame2_face_void: FaceVoid | null;
}

export interface CompositeFramesOptions {
  sourceImagePath: string;
  faceBoundsPixels: { x: number; y: number; width: number; height: number };
  manualOffset?: ManualOffset | null;
  /** Character-level face_void used as fallback when a pose has no per-frame face_void */
  characterFaceVoid: FaceVoid;
  poses: PoseFrameInfo[];
}

/**
 * Build a Clipped Photo SVG for every pose/frame.
 * Returns a Record keyed by "${pose}_1" / "${pose}_2" → public URL of each saved SVG.
 *
 * These SVGs contain only the clipped face photo (no costume). The storybook player
 * renders them as an overlay on top of the unmodified character frame SVG.
 */
export async function compositeAllCharacterFrames(
  options: CompositeFramesOptions,
): Promise<Record<string, string>> {
  const { sourceImagePath, faceBoundsPixels, manualOffset, characterFaceVoid, poses } = options;
  const result: Record<string, string> = {};

  for (const pose of poses) {
    const fv1 = pose.frame1_face_void ?? characterFaceVoid;
    const fv2 = pose.frame2_face_void ?? characterFaceVoid;

    const [svg1, svg2] = await Promise.all([
      buildClippedPhoto(fv1, sourceImagePath, faceBoundsPixels, manualOffset),
      buildClippedPhoto(fv2, sourceImagePath, faceBoundsPixels, manualOffset),
    ]);

    const fn1 = `clipped-${uuidv4()}.svg`;
    await writeFile(path.join(storageConfig.localPath, fn1), svg1, 'utf-8');
    result[`${pose.pose}_1`] = getPublicUrl(fn1);

    const fn2 = `clipped-${uuidv4()}.svg`;
    await writeFile(path.join(storageConfig.localPath, fn2), svg2, 'utf-8');
    result[`${pose.pose}_2`] = getPublicUrl(fn2);
  }

  return result;
}
