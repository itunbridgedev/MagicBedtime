import { useState, useEffect, useRef } from 'react';
import type { Character, AnimationPath, FaceVoid } from '@magic-bedtime/shared';
import type { PoseType } from '@magic-bedtime/shared';
import FaceCutout from './FaceCutout';

interface CharacterSpriteProps {
  character: Character;
  pose: PoseType;
  animationPath: AnimationPath | null;
  /**
   * Server-processed face PNG: cropped to the face, ellipse-masked, sized to the
   * character's face_void dimensions.  When provided, each SVG frame is rendered
   * with its face-void placeholder element removed so the face photo shows through.
   */
  processedFaceUrl: string | null;
}

const SPRITE_SIZE = 180; // px, in 1024×768 artboard coordinate space

// ── Face-void detection helpers (mirrors Step3_FaceCapture logic) ─────────────

function isLimeGreenFill(fill: string): boolean {
  const f = fill.toLowerCase().trim();
  if (f === 'lime' || f === '#0f0' || f === '#00ff00') return true;
  const m = f.match(/^#([0-9a-f]{6})$/);
  if (!m) return false;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  return g > 200 && r < 100 && b < 20;
}

function extractLimeGreenClasses(svgEl: Element): Set<string> {
  const result = new Set<string>();
  svgEl.querySelectorAll('style').forEach((styleEl) => {
    const content = styleEl.textContent ?? '';
    const ruleRegex = /\.([a-zA-Z0-9_-]+)\s*\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = ruleRegex.exec(content)) !== null) {
      const fillMatch = m[2].match(/fill\s*:\s*([^;}\s]+)/i);
      if (fillMatch && isLimeGreenFill(fillMatch[1])) result.add(m[1]);
    }
  });
  return result;
}

/**
 * Fetch an SVG URL, remove the face-void placeholder element(s), return a blob URL.
 *
 * Detection priority:
 *   1. CSS class stored by FaceVoidEditor (face_void.cls)
 *   2. Inline fill attribute matching lime-green
 *   3. CSS class name whose fill rule in a <style> block matches lime-green
 *
 * Removing the element entirely leaves a transparent hole in the SVG so the
 * face photo overlaid by FaceCutout is visible with no green bleeding through.
 */
async function loadSvgWithoutFaceVoid(url: string, cls: string | null | undefined): Promise<string> {
  const text = await fetch(url).then((r) => r.text());
  const parser = new DOMParser();
  const doc = parser.parseFromString(text, 'image/svg+xml');
  const svgEl = doc.documentElement;
  const SHAPES = 'path,polygon,polyline,circle,ellipse,rect';

  let els: Element[] = [];

  if (cls) {
    try { els = Array.from(doc.querySelectorAll(`.${CSS.escape(cls)}`)); } catch { /* ignore */ }
  }

  if (els.length === 0) {
    const limeClasses = extractLimeGreenClasses(svgEl);
    els = Array.from(doc.querySelectorAll(SHAPES)).filter((el) => {
      const fill = el.getAttribute('fill');
      if (fill && isLimeGreenFill(fill)) return true;
      return (el.getAttribute('class') || '').split(/\s+/).some((c) => limeClasses.has(c));
    });
  }

  els.forEach((el) => el.remove());

  const blob = new Blob([new XMLSerializer().serializeToString(doc)], {
    type: 'image/svg+xml;charset=utf-8',
  });
  return URL.createObjectURL(blob);
}

/** Module-level cache: SVG URL + cls → blob URL. Avoids re-fetching on every frame flip. */
const blobCache = new Map<string, string>();

async function getCachedSvgBlobUrl(url: string, cls: string | null | undefined): Promise<string | null> {
  if (!url || url.includes('placeholder')) return null;
  const key = url + '|' + (cls ?? '');
  if (blobCache.has(key)) return blobCache.get(key)!;
  const blobUrl = await loadSvgWithoutFaceVoid(url, cls);
  blobCache.set(key, blobUrl);
  return blobUrl;
}

// ─────────────────────────────────────────────────────────────────────────────

export default function CharacterSprite({
  character,
  pose,
  animationPath,
  processedFaceUrl,
}: CharacterSpriteProps) {
  const spriteRef = useRef<HTMLDivElement>(null);
  const [frameIndex, setFrameIndex] = useState(0);

  // When face photo is present: blob URLs for the SVGs with face-void element removed.
  // Keyed by frame index so flipping works correctly.
  const [cleanBlobUrls, setCleanBlobUrls] = useState<[string | null, string | null]>([null, null]);

  const poseData = character.poses?.find((p) => p.pose === pose) ?? character.poses?.[0] ?? null;

  // Per-frame face voids — used by FaceCutout for positioning AND by SVG loader for cls lookup.
  // Falls back to character-level face_void if the pose doesn't define a per-frame one.
  const fv1: FaceVoid | null = poseData?.frame1_face_void ?? character.face_void ?? null;
  const fv2: FaceVoid | null = poseData?.frame2_face_void ?? character.face_void ?? null;

  // 2-frame pose flip via setInterval (RN-portable)
  useEffect(() => {
    if (!poseData) return;
    const id = setInterval(() => setFrameIndex((i) => (i + 1) % 2), poseData.frame_duration_ms);
    return () => clearInterval(id);
  }, [poseData]);

  // WAAPI CSS Motion Path
  useEffect(() => {
    const el = spriteRef.current;
    if (!el || !animationPath) return;
    if (!CSS.supports('offset-path', 'path("M0,0")')) return;

    el.style.offsetPath = `path("${animationPath.d}")`;
    const anim = el.animate(
      [{ offsetDistance: '0%' }, { offsetDistance: '100%' }],
      { duration: animationPath.duration_ms, easing: animationPath.timing, iterations: Infinity, fill: 'auto' },
    );
    return () => { anim.cancel(); el.style.offsetPath = ''; };
  }, [animationPath]);

  // When face photo is provided, fetch both SVG frames and strip the face-void element.
  // cls comes from the per-frame face void (where FaceVoidEditor saves it), falling back
  // to the character-level face_void.
  useEffect(() => {
    if (!processedFaceUrl || !poseData) {
      setCleanBlobUrls([null, null]);
      return;
    }

    let cancelled = false;

    Promise.all([
      getCachedSvgBlobUrl(poseData.frame1_svg_url, fv1?.cls ?? null),
      getCachedSvgBlobUrl(poseData.frame2_svg_url, fv2?.cls ?? null),
    ]).then(([b1, b2]) => {
      if (!cancelled) setCleanBlobUrls([b1, b2]);
    }).catch(() => {
      if (!cancelled) setCleanBlobUrls([null, null]);
    });

    return () => { cancelled = true; };
    // fv1 / fv2 are derived from poseData + character.face_void; depend on those
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processedFaceUrl, poseData, character.face_void]);

  // Determine what to render for the current frame
  const rawUrl    = frameIndex === 0 ? poseData?.frame1_svg_url : poseData?.frame2_svg_url;
  const cleanUrl  = cleanBlobUrls[frameIndex];
  const displaySrc = (processedFaceUrl && cleanUrl) ? cleanUrl : rawUrl;
  const currentFv  = frameIndex === 0 ? fv1 : fv2;

  const staticStyle: React.CSSProperties = animationPath
    ? {}
    : { position: 'absolute', bottom: '15%', left: '50%', transform: 'translateX(-50%)' };

  return (
    <div
      ref={spriteRef}
      style={{ position: 'absolute', width: SPRITE_SIZE, height: SPRITE_SIZE, ...staticStyle }}
    >
      {/* Character SVG frame — face-void element removed when face photo is present */}
      {displaySrc && (
        <img
          src={displaySrc}
          alt={character.name}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      )}

      {/* Face photo overlaid in the transparent hole left by the removed face-void element */}
      {processedFaceUrl && currentFv && (
        <FaceCutout
          faceVoid={currentFv}
          photoUrl={processedFaceUrl}
          spriteSize={SPRITE_SIZE}
        />
      )}
    </div>
  );
}
