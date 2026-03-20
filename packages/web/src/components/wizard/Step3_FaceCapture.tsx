import { useState, useRef, useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWizardStore } from '@/store/wizardStore';
import { getCharacters } from '@/api/characters';
import { uploadFacePhoto, adjustFacePhoto } from '@/api/uploads';
import { loadFaceModels, detectFaceFeatures } from '@/hooks/useFaceDetection';
import Button from '@/components/ui/Button';
import LoadingSpinner from '@/components/ui/LoadingSpinner';
import type { Character, FaceVoid, ManualOffset } from '@magic-bedtime/shared';
import { fetchSvgForCanvas, buildClipPath } from '@/utils/svgFaceVoid';
import type { FaceVoidPath } from '@/utils/svgFaceVoid';

type CaptureState = 'idle' | 'camera' | 'uploading' | 'done';
type CameraView   = 'camera' | 'result' | 'adjust';

const NORM      = 400;   // face-void coords are normalised to this space by FaceVoidEditor
const LERP      = 0.07;
const DETECT_MS = 300;

function lerp(a: number, b: number, t: number) { return a + (b - a) * t; }

// ── CameraView ────────────────────────────────────────────────────────────────
// Canvas-based live preview: character SVG underneath + camera feed clipped to
// the face-void region via Path2D.  Mirrors the ClippingMask StepCamera.jsx
// approach with face-detection auto-zoom and inline drag/scroll adjust.

interface CameraViewProps {
  character:   Character | null;
  faceVoid:    FaceVoid  | null;
  onCapture:   (file: File, manualOffset?: ManualOffset) => void;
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
  const rawFrameUrlRef   = useRef<string | null>(null);  // raw video frame data URL (no SVG overlay) — used for upload
  const viewRef          = useRef<CameraView>('camera');
  /** Canvas state saved at capture time — used to compute manualOffset delta */
  const captureStateRef  = useRef<{ offX: number; offY: number; scale: number } | null>(null);
  /** ManualOffset computed from adjust-mode drag, relative to initial capture state */
  const adjustedManualOffsetRef = useRef<ManualOffset | null>(null);
  /** Mirrors the faceVoid prop so useCallback closures (empty deps) can read it */
  const faceVoidRef      = useRef<FaceVoid | null>(faceVoid);
  /** Device pixel ratio — makes the canvas buffer crisp on HiDPI displays */
  const dpr              = useRef(Math.min(window.devicePixelRatio || 1, 3));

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

  // Keep refs in sync with state / props
  useEffect(() => { mirroredRef.current  = mirrored;  }, [mirrored]);
  useEffect(() => { autoZoomRef.current  = autoZoom;  }, [autoZoom]);
  useEffect(() => { viewRef.current      = view;      }, [view]);
  useEffect(() => { faceVoidRef.current  = faceVoid;  }, [faceVoid]);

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
      const d = dpr.current;

      // Scale up to the physical pixel buffer so drawing stays crisp on HiDPI displays.
      // All logical coordinates below are in SVG viewBox units (cW × cH).
      ctx!.setTransform(d, 0, 0, d, 0, 0);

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

      // Save a raw video frame (no SVG overlay, no mirroring) for two purposes:
      //   1. Upload — server receives the clean face photo, not the composite
      //   2. Adjust mode — lets the user reposition it on the canvas
      const fc = document.createElement('canvas');
      fc.width  = vid.videoWidth;
      fc.height = vid.videoHeight;
      fc.getContext('2d')!.drawImage(vid, 0, 0);
      const rawDataUrl = fc.toDataURL('image/jpeg', 0.92);
      rawFrameUrlRef.current = rawDataUrl;
      const rawImg   = new Image();
      rawImg.onload  = () => { capturedImgRef.current = rawImg; };
      rawImg.src     = rawDataUrl;

      // Save canvas state at the moment of capture — used later to compute
      // the manualOffset delta if the user adjusts in adjust mode.
      captureStateRef.current = { offX: tgt.current.offX, offY: tgt.current.offY, scale: tgt.current.scale };
      adjustedManualOffsetRef.current = null;

      setView('result');
    });
  }, []);

  // Apply the current canvas adjustment and return to result view.
  // Computes a manualOffset (image-pixel crop shift) from the canvas state delta
  // so the server can re-crop correctly — the upload still uses the original raw frame.
  const handleApplyAdjust = useCallback(() => {
    const cs = captureStateRef.current;
    if (cs && cs.scale > 0) {
      const { w: cW, h: cH } = canvasDimsRef.current;
      const fv = faceVoidRef.current;

      // Face void centre in canvas space (NORM-normalised, no ancestor transform).
      // This is the same coordinate used by auto-zoom for consistency.
      const fvcx = fv ? (fv.x + fv.width  / 2) / NORM * cW : cW / 2;
      const fvcy = fv ? (fv.y + fv.height / 2) / NORM * cH : cH / 2;

      const { offX: x0, offY: y0, scale: s0 } = cs;
      const { offX: x1, offY: y1, scale: s1 } = tgt.current;

      if (s1 > 0) {
        // Image pixel that maps to the face void centre:
        //   Non-mirrored: px = (canvasX - offX) / scale
        //   Mirrored:     px = (cW - canvasX - offX) / scale  (mirror flips x)
        const px0 = mirroredRef.current ? (cW - fvcx - x0) / s0 : (fvcx - x0) / s0;
        const px1 = mirroredRef.current ? (cW - fvcx - x1) / s1 : (fvcx - x1) / s1;
        const py0 = (fvcy - y0) / s0;
        const py1 = (fvcy - y1) / s1;

        // dx/dy = shift of the crop centre in image pixels.
        // moScale < 1 → smaller crop → face appears more zoomed-in in output.
        adjustedManualOffsetRef.current = {
          dx:    px1 - px0,
          dy:    py1 - py0,
          scale: s0 / s1,
        };
      }
    }

    const url = canvasRef.current?.toDataURL('image/png') ?? '';
    setPhotoUrl(url);
    setView('result');
  }, []);

  // Accept the result: upload the original raw video frame so the server receives a
  // clean face photo. If the user adjusted, pass the computed manualOffset so the
  // parent can call the adjust endpoint after upload.
  const handleAccept = useCallback(() => {
    const uploadUrl = rawFrameUrlRef.current ?? photoUrl;
    if (!uploadUrl) return;
    const manualOffset = adjustedManualOffsetRef.current ?? undefined;
    fetch(uploadUrl)
      .then((r) => r.blob())
      .then((blob) => {
        const isJpeg = uploadUrl.startsWith('data:image/jpeg');
        const file = new File(
          [blob],
          `face-${Date.now()}.${isJpeg ? 'jpg' : 'png'}`,
          { type: isJpeg ? 'image/jpeg' : 'image/png' },
        );
        onCapture(file, manualOffset);
      });
  }, [photoUrl, onCapture]);

  const handleRetake = useCallback(() => {
    capturedImgRef.current = null;
    rawFrameUrlRef.current = null;
    captureStateRef.current = null;
    adjustedManualOffsetRef.current = null;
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
          width={canvasDims.w * dpr.current}
          height={canvasDims.h * dpr.current}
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
    async (file: File, manualOffset?: ManualOffset) => {
      setCaptureState('uploading');
      setUploadError(null);
      setPreviewUrl(URL.createObjectURL(file));

      try {
        const result = await uploadFacePhoto(file, selectedCharacterId);
        setUploadResult(result.upload_id, null, result.face_bounds ?? null);

        // If the user adjusted manually, call the adjust endpoint so the server
        // re-crops with the correct offset before we record the processed URL.
        if (manualOffset && result.upload_id) {
          try {
            const adjusted = await adjustFacePhoto(result.upload_id, manualOffset);
            setProcessedFaceUrl(adjusted.adjusted_face_url);
            setPreviewUrl(adjusted.adjusted_face_url);
          } catch {
            // Non-fatal — fall back to the original processed URL
            setProcessedFaceUrl(result.file_url);
            setPreviewUrl(result.file_url);
          }
        } else {
          setProcessedFaceUrl(result.file_url);
          setPreviewUrl(result.file_url);
        }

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
