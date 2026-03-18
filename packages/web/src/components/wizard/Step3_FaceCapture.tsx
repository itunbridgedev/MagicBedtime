import { useState, useRef, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWizardStore } from '@/store/wizardStore';
import { getCharacters } from '@/api/characters';
import { uploadFacePhoto } from '@/api/uploads';
import { loadFaceModels, detectFaceFeatures } from '@/hooks/useFaceDetection';
import Button from '@/components/ui/Button';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import type { Character, FaceVoid } from '@magic-bedtime/shared';

type CaptureState = 'idle' | 'camera' | 'uploading' | 'done';
type CameraView   = 'camera' | 'result' | 'adjust';

const NORM      = 400;   // face-void coords are normalised to this space by FaceVoidEditor
const LERP      = 0.07;
const DETECT_MS = 300;

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

// ── Face-void path extraction (mirrors ClippingMask's createFaceVoidOverlay) ──
// Returns SVG-space path strings + ancestor transforms extracted directly from
// live DOM elements — no stored attrs, no scaling.  The canvas is sized to match
// the SVG viewBox so path coordinates map 1:1 to canvas pixels.

function collectAncestorTransforms(el: Element, svgRoot: Element): string {
  const transforms: string[] = [];
  let node = el.parentElement;
  while (node && node !== svgRoot) {
    const t = node.getAttribute('transform');
    if (t) transforms.unshift(t); // outermost first → CSS left-to-right order
    node = node.parentElement;
  }
  return transforms.join(' ').trim();
}

function elementToPathD(el: Element): string {
  const tag  = el.tagName.toLowerCase();
  const get  = (a: string) => el.getAttribute(a) ?? '';
  const gf   = (a: string, fb = '0') => parseFloat(get(a) || fb);

  if (tag === 'path') return get('d');

  if (tag === 'polygon' || tag === 'polyline') {
    const raw  = get('points').trim();
    if (!raw) return '';
    const nums = raw.split(/[\s,]+/).map(Number).filter((n) => !isNaN(n));
    if (nums.length < 2) return '';
    let d = `M ${nums[0]},${nums[1]}`;
    for (let i = 2; i + 1 < nums.length; i += 2) d += ` L ${nums[i]},${nums[i + 1]}`;
    return tag === 'polygon' ? d + ' Z' : d;
  }

  if (tag === 'rect') {
    const x = gf('x'), y = gf('y'), w = gf('width'), h = gf('height');
    const rx = gf('rx'), ry = gf('ry', String(rx));
    if (!rx && !ry) return `M ${x},${y} h ${w} v ${h} h ${-w} Z`;
    return (
      `M ${x + rx},${y} h ${w - 2 * rx}` +
      ` a ${rx},${ry} 0 0 1 ${rx},${ry}` +
      ` v ${h - 2 * ry}` +
      ` a ${rx},${ry} 0 0 1 ${-rx},${ry}` +
      ` h ${-(w - 2 * rx)}` +
      ` a ${rx},${ry} 0 0 1 ${-rx},${-ry}` +
      ` v ${-(h - 2 * ry)}` +
      ` a ${rx},${ry} 0 0 1 ${rx},${-ry} Z`
    );
  }

  if (tag === 'circle') {
    const cx = gf('cx'), cy = gf('cy'), r = gf('r');
    return `M ${cx + r},${cy} a ${r},${r} 0 1,0 ${-2 * r},0 a ${r},${r} 0 1,0 ${2 * r},0 Z`;
  }

  if (tag === 'ellipse') {
    const cx = gf('cx'), cy = gf('cy'), rx = gf('rx'), ry = gf('ry');
    return `M ${cx + rx},${cy} a ${rx},${ry} 0 1,0 ${-2 * rx},0 a ${rx},${ry} 0 1,0 ${2 * rx},0 Z`;
  }

  return '';
}

export interface FaceVoidPath { d: string; transform: string; }

// ── SVG fetch + prep ──────────────────────────────────────────────────────────
// Fetches the SVG text, finds the face-void element via its CSS class (stored by
// FaceVoidEditor), extracts path data from the live DOM (same as ClippingMask),
// removes the element so that area is transparent, and returns a same-origin
// blob URL (avoids canvas taint) plus the face-void paths for Path2D clipping.
async function fetchSvgForCanvas(
  svgUrl:   string,
  faceVoid: FaceVoid | null,
): Promise<{ blobUrl: string; vw: number; vh: number; faceVoidPaths: FaceVoidPath[] }> {
  const text   = await fetch(svgUrl).then((r) => r.text());
  const parser = new DOMParser();
  const doc    = parser.parseFromString(text, 'image/svg+xml');
  const svgEl  = doc.documentElement;

  // Extract viewBox dimensions
  const vbParts = (svgEl.getAttribute('viewBox') || `0 0 ${NORM} ${NORM}`)
    .trim().split(/[\s,]+/).map(Number);
  const vw = vbParts[2] || NORM;
  const vh = vbParts[3] || NORM;

  // ── Find face-void elements ────────────────────────────────────────────────
  const SHAPE_TAGS = 'path,polygon,polyline,circle,ellipse,rect';
  let faceVoidEls: Element[] = [];

  // Strategy 1: use the CSS class stored by FaceVoidEditor
  if (faceVoid?.cls) {
    try {
      faceVoidEls = Array.from(doc.querySelectorAll(`.${CSS.escape(faceVoid.cls)}`));
    } catch { /* CSS.escape unavailable */ }
  }

  // Strategy 2: lime-green fill detection (inline attr OR CSS class in <style> block)
  if (faceVoidEls.length === 0) {
    const limeClasses = extractLimeGreenClassNames(svgEl);
    faceVoidEls = Array.from(doc.querySelectorAll(SHAPE_TAGS)).filter((el) => {
      // Check inline fill attribute first
      const fill = el.getAttribute('fill');
      if (fill && isLimeGreenFill(fill)) return true;
      // Check CSS class-based fill (e.g. Illustrator exports .st0 { fill: #19ff00; })
      const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
      return classes.some((c) => limeClasses.has(c));
    });
  }

  // ── Extract path data from live DOM (mirrors ClippingMask exactly) ─────────
  const faceVoidPaths: FaceVoidPath[] = faceVoidEls
    .map((el) => ({ d: elementToPathD(el), transform: collectAncestorTransforms(el, svgEl) }))
    .filter((p) => p.d.length > 0);

  // Remove face-void elements so the area is transparent in the overlay SVG
  faceVoidEls.forEach((el) => el.remove());

  const cleaned = new XMLSerializer().serializeToString(doc);
  const blob    = new Blob([cleaned], { type: 'image/svg+xml;charset=utf-8' });
  return { blobUrl: URL.createObjectURL(blob), vw, vh, faceVoidPaths };
}


// ── Helpers for lime-green fill detection ─────────────────────────────────────

function isLimeGreenFill(fill: string): boolean {
  const f = fill.toLowerCase().trim();
  if (f === 'lime' || f === '#0f0' || f === '#00ff00') return true;
  const m = f.match(/^#([0-9a-f]{6})$/);
  if (m) {
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    return g > 200 && r < 100 && b < 20;
  }
  return false;
}

/** Parse <style> blocks in the SVG to find class names that have a lime-green fill. */
function extractLimeGreenClassNames(svgEl: Element): Set<string> {
  const result = new Set<string>();
  const styles = Array.from(svgEl.querySelectorAll('style'));
  for (const style of styles) {
    const content = style.textContent ?? '';
    const ruleRegex = /\.([a-zA-Z0-9_-]+)\s*\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = ruleRegex.exec(content)) !== null) {
      const fillMatch = m[2].match(/fill\s*:\s*([^;}\s]+)/i);
      if (fillMatch && isLimeGreenFill(fillMatch[1])) {
        result.add(m[1]);
      }
    }
  }
  return result;
}

// ── Build Path2D clip region from extracted face-void paths ──────────────────
// Mirrors ClippingMask's buildClipPath exactly.  The canvas is sized to match
// the SVG viewBox so path coordinates are in the same space — no scale needed.
// Only the ancestor group transforms (if any) are applied.
function buildClipPath(paths: FaceVoidPath[]): Path2D | null {
  if (!paths.length) return null;
  const combined = new Path2D();
  let added = false;
  for (const { d, transform } of paths) {
    if (!d) continue;
    const part = new Path2D(d);
    if (transform) {
      try { combined.addPath(part, new DOMMatrix(transform)); }
      catch  { combined.addPath(part); }
    } else {
      combined.addPath(part);
    }
    added = true;
  }
  return added ? combined : null;
}

// ── CameraView ────────────────────────────────────────────────────────────────
// Canvas-based live preview: character SVG underneath + camera feed clipped to
// the face-void region via Path2D.  Mirrors the ClippingMask StepCamera.jsx
// approach with face-detection auto-zoom and inline drag/scroll adjust.

interface CameraViewProps {
  character:   Character | null;
  faceVoid:    FaceVoid  | null;
  onCapture:   (file: File) => void;
  onCancel:    () => void;
  uploadError: string | null;
}

function CameraView({ character, faceVoid, onCapture, onCancel, uploadError }: CameraViewProps) {
  const canvasRef        = useRef<HTMLCanvasElement>(null);
  const videoRef         = useRef<HTMLVideoElement>(null);
  const streamRef        = useRef<MediaStream | null>(null);
  const svgImgRef        = useRef<HTMLImageElement | null>(null);
  const imgReady         = useRef(false);
  const clipPathRef      = useRef<Path2D | null>(null);
  const faceVoidPathsRef = useRef<FaceVoidPath[]>([]);
  const rafRef           = useRef<number>(0);
  const detectTimer      = useRef<ReturnType<typeof setInterval> | null>(null);
  const capturedImgRef   = useRef<HTMLImageElement | null>(null);
  const viewRef          = useRef<CameraView>('camera');

  // Lerp targets for camera-feed positioning on canvas
  const cur = useRef({ scale: 0, offX: 0, offY: 0 });
  const tgt = useRef({ scale: 0, offX: 0, offY: 0 });

  // Refs that mirror state (avoid stale closures in RAF/interval)
  const mirroredRef  = useRef(true);
  const autoZoomRef  = useRef(true);
  const dragRef      = useRef<{ startX: number; startY: number; startOffX: number; startOffY: number } | null>(null);

  // Canvas dimensions — driven by the SVG's natural viewBox so artwork isn't stretched
  const canvasDimsRef = useRef({ w: NORM, h: NORM });
  const [canvasDims,  setCanvasDims]  = useState({ w: NORM, h: NORM });

  const [view,        setView]        = useState<CameraView>('camera');
  const [camError,    setCamError]    = useState<string | null>(null);
  const [photoUrl,    setPhotoUrl]    = useState<string | null>(null);
  const [mirrored,    setMirrored]    = useState(true);
  const [autoZoom,    setAutoZoom]    = useState(true);
  const [modelsReady, setModelsReady] = useState(false);
  const [faceFound,   setFaceFound]   = useState(false);
  const [isDragging,  setIsDragging]  = useState(false);

  // Keep refs in sync with state
  useEffect(() => { mirroredRef.current = mirrored; }, [mirrored]);
  useEffect(() => { autoZoomRef.current = autoZoom; }, [autoZoom]);
  useEffect(() => { viewRef.current     = view;     }, [view]);

  // Face-void bounding box scaled to actual canvas coords
  // (faceVoid x/y/width/height are in NORM×NORM space)
  const faceVoidBBox = faceVoid ? {
    x: faceVoid.x     / NORM * canvasDims.w,
    y: faceVoid.y     / NORM * canvasDims.h,
    w: faceVoid.width / NORM * canvasDims.w,
    h: faceVoid.height/ NORM * canvasDims.h,
  } : null;

  // Fetch SVG → extract face-void paths from live DOM → blob URL (avoids taint)
  // Sets canvas dimensions to the SVG's natural viewBox (no stretch).
  useEffect(() => {
    imgReady.current       = false;
    svgImgRef.current      = null;
    faceVoidPathsRef.current = [];
    clipPathRef.current    = null;
    const standingPose = character?.poses?.find((p) => p.pose === 'standing') ?? character?.poses?.[0];
    const url          = standingPose?.frame1_svg_url;
    if (!url || url.includes('placeholder')) return;

    let cancelled = false;

    fetchSvgForCanvas(url, faceVoid)
      .then(({ blobUrl, vw, vh, faceVoidPaths }) => {
        if (cancelled) { URL.revokeObjectURL(blobUrl); return; }

        // Store paths and rebuild clip (canvas = SVG user units, no scale needed)
        faceVoidPathsRef.current = faceVoidPaths;
        clipPathRef.current      = buildClipPath(faceVoidPaths);

        // Update canvas dimensions to match SVG viewBox (prevents stretch)
        canvasDimsRef.current = { w: vw, h: vh };
        setCanvasDims({ w: vw, h: vh });

        const img   = new Image(vw, vh);
        img.onload  = () => {
          if (!cancelled) { svgImgRef.current = img; imgReady.current = true; }
          URL.revokeObjectURL(blobUrl);
        };
        img.onerror = () => URL.revokeObjectURL(blobUrl);
        img.src     = blobUrl;
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [character, faceVoid]);

  // Start webcam
  useEffect(() => {
    let active = true;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((stream) => {
        if (!active) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const vid = videoRef.current;
        if (vid) { vid.srcObject = stream; vid.play().catch(() => {}); }
      })
      .catch((err) => setCamError(`Camera error: ${(err as Error).message}`));
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Load face detection models
  useEffect(() => {
    loadFaceModels().then(() => setModelsReady(true)).catch(() => {});
  }, []);

  // Face detection loop (camera view only)
  useEffect(() => {
    if (!modelsReady) return;

    async function detect() {
      if (viewRef.current !== 'camera') return;
      const vid = videoRef.current;
      if (!vid || !vid.videoWidth) return;
      const vW = vid.videoWidth, vH = vid.videoHeight;
      const { w: cW, h: cH } = canvasDimsRef.current;

      function coverTarget() {
        const scale = Math.max(cW / vW, cH / vH);
        return { scale, offX: (cW - vW * scale) / 2, offY: (cH - vH * scale) / 2 };
      }

      if (!autoZoomRef.current || !faceVoidBBox) {
        tgt.current = coverTarget();
        setFaceFound(false);
        return;
      }

      const bbox = await detectFaceFeatures(vid);
      if (!bbox) { tgt.current = coverTarget(); setFaceFound(false); return; }

      setFaceFound(true);
      const scale  = Math.max(faceVoidBBox.w / bbox.w, faceVoidBBox.h / bbox.h) * 0.82;
      const featCX = bbox.x + bbox.w / 2;
      const featCY = bbox.y + bbox.h / 2;
      const voidCX = faceVoidBBox.x + faceVoidBBox.w / 2;
      const voidCY = faceVoidBBox.y + faceVoidBBox.h / 2;
      const offX   = mirroredRef.current ? cW - featCX * scale - voidCX : voidCX - featCX * scale;
      const offY   = voidCY - featCY * scale;
      tgt.current  = { scale, offX, offY };
    }

    detectTimer.current = setInterval(detect, DETECT_MS);
    return () => { if (detectTimer.current) clearInterval(detectTimer.current); };
  }, [modelsReady, faceVoidBBox]);

  // Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    function frame() {
      const currentView = viewRef.current;
      const vid = videoRef.current;

      // Lerp in camera mode; freeze immediately in adjust mode
      if (currentView !== 'adjust' && cur.current.scale > 0) {
        cur.current.scale = lerp(cur.current.scale, tgt.current.scale, LERP);
        cur.current.offX  = lerp(cur.current.offX,  tgt.current.offX,  LERP);
        cur.current.offY  = lerp(cur.current.offY,  tgt.current.offY,  LERP);
      }

      const { w: cW, h: cH } = canvasDimsRef.current;

      ctx!.fillStyle = '#111';
      ctx!.fillRect(0, 0, cW, cH);

      // Character SVG layer
      if (imgReady.current && svgImgRef.current) {
        ctx!.drawImage(svgImgRef.current, 0, 0, cW, cH);
      }

      // Choose source: live video (camera) or captured still (adjust)
      const src   = currentView === 'adjust' ? capturedImgRef.current : vid;
      const srcW  = (src as HTMLVideoElement)?.videoWidth   ?? (src as HTMLImageElement)?.naturalWidth  ?? 0;
      const srcH  = (src as HTMLVideoElement)?.videoHeight  ?? (src as HTMLImageElement)?.naturalHeight ?? 0;
      const ready = currentView === 'adjust'
        ? !!src
        : !!(vid && vid.readyState >= 1 && vid.videoWidth > 0);

      if (ready && srcW > 0 && src) {
        // Initialise scale once the first frame arrives
        if (cur.current.scale === 0) {
          const scale = Math.max(cW / srcW, cH / srcH);
          tgt.current = cur.current = {
            scale,
            offX: (cW - srcW * scale) / 2,
            offY: (cH - srcH * scale) / 2,
          };
        }

        const { scale, offX, offY } = cur.current;
        ctx!.save();
        if (clipPathRef.current) ctx!.clip(clipPathRef.current);
        try {
          if (mirroredRef.current) {
            ctx!.translate(cW, 0);
            ctx!.scale(-1, 1);
            ctx!.drawImage(src as CanvasImageSource, offX, offY, srcW * scale, srcH * scale);
          } else {
            ctx!.drawImage(src as CanvasImageSource, offX, offY, srcW * scale, srcH * scale);
          }
        } catch { /* ignore transient errors */ }
        ctx!.restore();
      }

      rafRef.current = requestAnimationFrame(frame);
    }

    rafRef.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafRef.current);
  }, []); // intentionally empty — all state accessed via refs

  // Manual pan (adjust mode)
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (viewRef.current !== 'adjust') return;
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, startOffX: tgt.current.offX, startOffY: tgt.current.offY };
    setIsDragging(true);
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const rect              = canvasRef.current!.getBoundingClientRect();
    const { w: cW, h: cH } = canvasDimsRef.current;
    const sx   = cW / rect.width;
    const sy   = cH / rect.height;
    const dx   = (e.clientX - dragRef.current.startX) * sx;
    const dy   = (e.clientY - dragRef.current.startY) * sy;
    const offX = dragRef.current.startOffX + (mirroredRef.current ? -dx : dx);
    const offY = dragRef.current.startOffY + dy;
    tgt.current.offX = offX; cur.current.offX = offX;
    tgt.current.offY = offY; cur.current.offY = offY;
  }, []);

  const handleMouseUp = useCallback(() => { dragRef.current = null; setIsDragging(false); }, []);

  // Touch pan (adjust mode — single-finger)
  const handleTouchStart = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (viewRef.current !== 'adjust') return;
    const t = e.touches[0];
    dragRef.current = { startX: t.clientX, startY: t.clientY, startOffX: tgt.current.offX, startOffY: tgt.current.offY };
    setIsDragging(true);
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const t    = e.touches[0];
    const rect = canvasRef.current!.getBoundingClientRect();
    const { w: cW, h: cH } = canvasDimsRef.current;
    const sx   = cW / rect.width;
    const sy   = cH / rect.height;
    const dx   = (t.clientX - dragRef.current.startX) * sx;
    const dy   = (t.clientY - dragRef.current.startY) * sy;
    const offX = dragRef.current.startOffX + (mirroredRef.current ? -dx : dx);
    const offY = dragRef.current.startOffY + dy;
    tgt.current.offX = offX; cur.current.offX = offX;
    tgt.current.offY = offY; cur.current.offY = offY;
  }, []);

  const handleTouchEnd = useCallback(() => { dragRef.current = null; setIsDragging(false); }, []);

  // Scroll-to-zoom (adjust mode)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    function onWheel(e: WheelEvent) {
      if (viewRef.current !== 'adjust') return;
      e.preventDefault();
      const rect     = canvas!.getBoundingClientRect();
      const { w: cW, h: cH } = canvasDimsRef.current;
      const mx       = (e.clientX - rect.left) * (cW / rect.width);
      const my       = (e.clientY - rect.top)  * (cH / rect.height);
      const factor   = e.deltaY < 0 ? 1.08 : 0.93;
      const oldScale = tgt.current.scale;
      const newScale = Math.max(oldScale * factor, 0.05);
      let newOffX: number;
      if (mirroredRef.current) {
        const vx = (cW - mx - tgt.current.offX) / oldScale;
        newOffX  = cW - mx - vx * newScale;
      } else {
        const vx = (mx - tgt.current.offX) / oldScale;
        newOffX  = mx - vx * newScale;
      }
      const vy = (my - tgt.current.offY) / oldScale;
      tgt.current = { scale: newScale, offX: newOffX, offY: my - vy * newScale };
      cur.current = { ...tgt.current };
    }
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  // Take photo
  const handleCapture = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return;

    requestAnimationFrame(() => {
      // Snapshot the canvas composite for the result preview
      const compositeUrl = canvasRef.current?.toDataURL('image/png') ?? '';
      setPhotoUrl(compositeUrl);

      // Save a raw video frame (no mirroring) so the user can re-adjust it on canvas
      const fc = document.createElement('canvas');
      fc.width  = vid.videoWidth;
      fc.height = vid.videoHeight;
      fc.getContext('2d')!.drawImage(vid, 0, 0);
      const rawImg   = new Image();
      rawImg.onload  = () => { capturedImgRef.current = rawImg; };
      rawImg.src     = fc.toDataURL('image/jpeg', 0.92);

      setView('result');
    });
  }, []);

  // Apply the current canvas adjustment and return to result view
  const handleApplyAdjust = useCallback(() => {
    const url = canvasRef.current?.toDataURL('image/png') ?? '';
    setPhotoUrl(url);
    setView('result');
  }, []);

  // Accept the result: convert canvas PNG to File and hand it to the parent
  const handleAccept = useCallback(() => {
    if (!photoUrl) return;
    fetch(photoUrl)
      .then((r) => r.blob())
      .then((blob) => {
        const file = new File([blob], `face-${Date.now()}.png`, { type: 'image/png' });
        onCapture(file);
      });
  }, [photoUrl, onCapture]);

  const handleRetake = useCallback(() => {
    capturedImgRef.current = null;
    cur.current = { scale: 0, offX: 0, offY: 0 };
    tgt.current = { scale: 0, offX: 0, offY: 0 };
    setAutoZoom(true);
    setPhotoUrl(null);
    setView('camera');
  }, []);

  const canvasCursor = view === 'adjust' ? (isDragging ? 'grabbing' : 'grab') : 'default';

  return (
    <div className="flex-1 flex flex-col items-center gap-4">

      {/* ── Stage header ── */}
      {view !== 'result' && (
        <div className="w-full max-w-sm flex items-center justify-between text-sm font-body">
          <span className="text-primary-700 font-semibold">
            {view === 'adjust' ? '✎ Adjust Position' : '📷 Align your face'}
          </span>
          {view === 'camera' && (
            <div className="flex gap-2">
              <button
                className={`px-2 py-1 rounded-full text-xs font-semibold border transition-colors ${mirrored ? 'bg-primary-100 border-primary-300 text-primary-700' : 'border-gray-200 text-gray-500'}`}
                onClick={() => setMirrored((m) => !m)}
              >
                Mirror {mirrored ? 'On' : 'Off'}
              </button>
              <button
                className={`px-2 py-1 rounded-full text-xs font-semibold border transition-colors ${autoZoom ? 'bg-primary-100 border-primary-300 text-primary-700' : 'border-gray-200 text-gray-500'}`}
                onClick={() => setAutoZoom((z) => !z)}
              >
                Auto-zoom {autoZoom ? 'On' : 'Off'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Canvas (hidden in result view) ── */}
      <div
        className="relative w-full max-w-sm rounded-3xl overflow-hidden bg-black shadow-xl mx-auto"
        style={{
          display:     view === 'result' ? 'none' : 'block',
          aspectRatio: `${canvasDims.w} / ${canvasDims.h}`,
        }}
      >
        {/* Hidden video element — feeds the canvas */}
        <video
          ref={videoRef}
          autoPlay playsInline muted
          style={{ position: 'absolute', width: 1, height: 1, top: 0, left: '-2px', opacity: 0, pointerEvents: 'none' }}
        />

        <canvas
          ref={canvasRef}
          width={canvasDims.w}
          height={canvasDims.h}
          className="w-full h-full"
          style={{ cursor: canvasCursor, display: 'block' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
        />

        {/* Status badge */}
        {view === 'camera' && (
          <div className={`absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-semibold shadow ${faceFound ? 'bg-green-500/90 text-white' : 'bg-black/60 text-white/80'}`}>
            {!modelsReady
              ? 'Loading face detection…'
              : autoZoom
                ? faceFound ? '✓ Face detected' : 'Searching for face…'
                : 'Auto-zoom off'}
          </div>
        )}
        {view === 'adjust' && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-semibold bg-black/60 text-white/80 shadow">
            Drag to pan · Scroll to zoom
          </div>
        )}

        {camError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900/95 z-10 px-6 text-center rounded-3xl">
            <div className="text-4xl">📵</div>
            <p className="text-red-400 text-sm font-body">{camError}</p>
            <button onClick={onCancel} className="text-white/70 underline text-sm mt-2">Go back</button>
          </div>
        )}
      </div>

      {/* ── Result view: static composite preview ── */}
      {view === 'result' && photoUrl && (
        <div className="relative w-full max-w-sm rounded-3xl overflow-hidden shadow-xl mx-auto border-4 border-primary-300" style={{ aspectRatio: '1 / 1' }}>
          <img src={photoUrl} alt="Captured composite" className="w-full h-full object-contain" />
          <div className="absolute top-3 right-3 bg-green-500 text-white rounded-full w-9 h-9 flex items-center justify-center shadow-md text-lg">
            ✓
          </div>
        </div>
      )}

      {uploadError && (
        <p className="text-red-500 text-sm text-center font-body px-4">{uploadError}</p>
      )}

      {/* ── Action buttons ── */}
      {view === 'camera' && (
        <div className="flex gap-3 w-full max-w-sm">
          <Button variant="secondary" size="md" className="flex-1" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="lg" className="flex-1" disabled={!!camError} onClick={handleCapture}>
            📸 Take Photo
          </Button>
        </div>
      )}

      {view === 'result' && (
        <div className="flex flex-col gap-3 w-full max-w-sm">
          <Button size="lg" className="w-full" onClick={handleAccept}>
            Looks Good! 👍
          </Button>
          <div className="flex gap-3">
            <Button variant="secondary" size="md" className="flex-1" onClick={handleRetake}>
              Retake
            </Button>
            <Button variant="secondary" size="md" className="flex-1" onClick={() => setView('adjust')}>
              ✎ Adjust
            </Button>
          </div>
        </div>
      )}

      {view === 'adjust' && (
        <div className="flex gap-3 w-full max-w-sm">
          <Button variant="secondary" size="md" className="flex-1" onClick={() => setView('result')}>
            Cancel
          </Button>
          <Button size="lg" className="flex-1" onClick={handleApplyAdjust}>
            ✓ Apply
          </Button>
        </div>
      )}
    </div>
  );
}

// ── Main Step3 component ──────────────────────────────────────────────────────

export default function Step3_FaceCapture() {
  const {
    selectedCharacterId,
    setUploadResult,
    setProcessedFaceUrl,
    nextStep,
    prevStep,
    uploadId,
    processedFaceUrl,
  } = useWizardStore();

  const [captureState, setCaptureState] = useState<CaptureState>(uploadId ? 'done' : 'idle');
  const [uploadError,  setUploadError]  = useState<string | null>(null);
  const [previewUrl,   setPreviewUrl]   = useState<string | null>(processedFaceUrl);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: characters } = useQuery({
    queryKey: ['characters'],
    queryFn:  getCharacters,
    staleTime: Infinity,
  });
  const character    = characters?.find((c) => c.id === selectedCharacterId) ?? null;
  const standingPose = character?.poses?.find((p) => p.pose === 'standing') ?? character?.poses?.[0];
  const faceVoid     = standingPose?.frame1_face_void ?? character?.face_void ?? null;

  // ── Shared upload handler ─────────────────────────────────────────────────
  const handleUpload = useCallback(
    async (file: File) => {
      setCaptureState('uploading');
      setUploadError(null);
      setPreviewUrl(URL.createObjectURL(file));

      try {
        const result = await uploadFacePhoto(file, selectedCharacterId);
        setUploadResult(result.upload_id, null, result.face_bounds ?? null);
        setProcessedFaceUrl(result.file_url);
        setPreviewUrl(result.file_url);
        setCaptureState('done');
      } catch (err) {
        setUploadError((err as Error)?.message ?? 'Upload failed.');
        setCaptureState('camera');
      }
    },
    [selectedCharacterId, setUploadResult, setProcessedFaceUrl],
  );

  // ── File input handler (upload from library) ──────────────────────────────
  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleUpload(file);
  }

  return (
    <div className="flex-1 flex flex-col px-4 py-6 gap-6 max-w-md mx-auto w-full">
      <div className="text-center">
        <h2 className="font-display text-4xl text-primary-700 leading-tight mb-1">
          Let's see your face!
        </h2>
        <p className="text-gray-500 font-body text-lg">
          We'll blend your photo with your character ✨
        </p>
      </div>

      {/* ── IDLE ── */}
      {captureState === 'idle' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <div className="w-full max-w-xs rounded-3xl bg-primary-50 border-2 border-primary-100 p-6 flex flex-col items-center gap-5">
            <div className="text-6xl animate-float">🤳</div>

            <Button size="lg" className="w-full" onClick={() => setCaptureState('camera')}>
              📷 Use Camera
            </Button>

            <div className="flex items-center gap-3 text-gray-400 font-body text-sm w-full">
              <div className="flex-1 h-px bg-gray-200" />
              <span>or</span>
              <div className="flex-1 h-px bg-gray-200" />
            </div>

            <button
              className="w-full py-4 px-6 rounded-3xl border-2 border-dashed border-primary-300 bg-white hover:bg-primary-50 active:bg-primary-100 transition-all font-body text-primary-600 font-semibold text-lg flex flex-col items-center gap-1"
              onClick={() => fileInputRef.current?.click()}
            >
              <span className="text-3xl">🖼️</span>
              Upload a Photo
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="user"
              className="sr-only"
              onChange={handleFileChange}
            />
          </div>
        </div>
      )}

      {/* ── CAMERA (canvas-based with inline result + adjust views) ── */}
      {captureState === 'camera' && (
        <CameraView
          character={character}
          faceVoid={faceVoid}
          onCapture={handleUpload}
          onCancel={() => setCaptureState('idle')}
          uploadError={uploadError}
        />
      )}

      {/* ── UPLOADING ── */}
      {captureState === 'uploading' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-5">
          {previewUrl && (
            <div className="w-40 h-40 rounded-full overflow-hidden border-4 border-primary-300 shadow-magic">
              <img src={previewUrl} alt="Uploading…" className="w-full h-full object-cover" />
            </div>
          )}
          <LoadingSpinner size="lg" color="primary" />
          <p className="font-display text-2xl text-primary-600 animate-pulse">
            Processing your photo…
          </p>
        </div>
      )}

      {/* ── DONE ── */}
      {captureState === 'done' && previewUrl && (
        <div className="flex-1 flex flex-col items-center gap-5">
          <div className="relative w-full max-w-xs rounded-3xl overflow-hidden shadow-xl mx-auto border-4 border-primary-300" style={{ aspectRatio: '1 / 1' }}>
            <img src={previewUrl} alt="Your character" className="w-full h-full object-contain" />
            <div className="absolute top-3 right-3 bg-green-500 text-white rounded-full w-9 h-9 flex items-center justify-center shadow-md text-lg">
              ✓
            </div>
          </div>

          <button
            className="text-primary-500 underline font-semibold font-body hover:text-primary-700 transition-colors"
            onClick={() => setCaptureState('camera')}
          >
            Retake photo
          </button>

          <Button size="lg" className="w-full max-w-xs" onClick={nextStep}>
            Looks Good! 👍
          </Button>
        </div>
      )}

      {uploadError && captureState === 'idle' && (
        <p className="text-red-500 text-sm text-center font-body">{uploadError}</p>
      )}

      <button
        onClick={prevStep}
        className="self-start text-primary-400 hover:text-primary-600 font-semibold flex items-center gap-1 transition-colors"
      >
        ← Back
      </button>
    </div>
  );
}
