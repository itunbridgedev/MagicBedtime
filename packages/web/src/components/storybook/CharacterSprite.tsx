import { useState, useEffect, useRef, useMemo } from 'react';
import type { Character, AnimationPath, FaceVoid } from '@magic-bedtime/shared';
import type { PoseType } from '@magic-bedtime/shared';
import { fetchSvgForCanvas, buildClipPath } from '@/utils/svgFaceVoid';

interface CharacterSpriteProps {
  character: Character;
  pose: PoseType;
  animationPath: AnimationPath | null;
  /**
   * URL of the child's captured face photo (session.processed_face_url).
   * Already sized to faceVoid.width × faceVoid.height.
   * Drawn onto the canvas clipped to the face void shape, with the cleaned
   * character SVG (lime-green removed → transparent hole) composited on top.
   */
  captureUrl: string | null;
  /**
   * Whether this page is currently visible. Defaults to true.
   * When false, the WAAPI path animation is deferred until the page becomes active,
   * preventing animations from completing before the user sees the page.
   */
  isActive?: boolean;
}

const SPRITE_SIZE = 180; // px, in 1024×768 artboard coordinate space

interface FrameData {
  cleanedImg: HTMLImageElement;
  clipPath: Path2D | null;
  faceVoid: FaceVoid | null;
  vw: number;
  vh: number;
}

const DPR = Math.min(window.devicePixelRatio || 1, 3);

export default function CharacterSprite({
  character,
  pose,
  animationPath,
  captureUrl,
  isActive = true,
}: CharacterSpriteProps) {
  const spriteRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef   = useRef<Animation | null>(null);

  const [frameIndex,  setFrameIndex]  = useState(0);
  const [activePose,  setActivePose]  = useState<PoseType>(pose);
  const [flipH,       setFlipH]       = useState(false);
  const [captureImg,  setCaptureImg]  = useState<HTMLImageElement | null>(null);
  const [canvasDims,  setCanvasDims]  = useState({ w: 400, h: 400 });

  // All unique poses that need frames preloaded (page default + every anchor's pose).
  const neededPoses = useMemo<PoseType[]>(() => {
    const set = new Set<PoseType>([pose]);
    animationPath?.anchors?.forEach((a) => set.add(a.pose));
    return [...set];
  }, [pose, animationPath]);

  // Map of pose → [FrameData | null, FrameData | null]
  const [framesMap, setFramesMap] = useState<Partial<Record<PoseType, [FrameData | null, FrameData | null]>>>({});

  // Load frames for every needed pose
  useEffect(() => {
    setFramesMap({});

    async function loadFrame(
      url: string | undefined | null,
      fv: FaceVoid | null,
    ): Promise<FrameData | null> {
      if (!url) return null;
      try {
        const { blobUrl, vw, vh, faceVoidPaths } = await fetchSvgForCanvas(url, fv);
        const clipPath = buildClipPath(faceVoidPaths);
        const img = new Image(vw, vh);
        await new Promise<void>((resolve, reject) => {
          img.onload = () => { URL.revokeObjectURL(blobUrl); resolve(); };
          img.onerror = () => { URL.revokeObjectURL(blobUrl); reject(); };
          img.src = blobUrl;
        });
        return { cleanedImg: img, clipPath, faceVoid: fv, vw, vh };
      } catch {
        return null;
      }
    }

    let cancelled = false;

    for (const p of neededPoses) {
      const pd = character.poses?.find((cp) => cp.pose === p) ?? character.poses?.[0] ?? null;
      if (!pd) continue;

      const fv1 = pd.frame1_face_void ?? character.face_void ?? null;
      const fv2 = pd.frame2_face_void ?? character.face_void ?? null;

      Promise.all([
        loadFrame(pd.frame1_svg_url, fv1),
        loadFrame(pd.frame2_svg_url, fv2),
      ]).then(([f1, f2]) => {
        if (cancelled) return;
        setFramesMap((prev) => ({ ...prev, [p]: [f1, f2] }));
        // Use the primary pose's dimensions for the canvas aspect ratio
        if (p === pose && f1) setCanvasDims({ w: f1.vw, h: f1.vh });
      });
    }

    return () => { cancelled = true; };
  }, [neededPoses, character, pose]);

  // Load capture image
  useEffect(() => {
    if (!captureUrl) { setCaptureImg(null); return; }
    const img = new Image();
    img.onload = () => setCaptureImg(img);
    img.onerror = () => setCaptureImg(null);
    img.crossOrigin = 'anonymous';
    img.src = captureUrl;
  }, [captureUrl]);

  // Keep canvas dimensions in sync with the active pose's SVG viewBox.
  // Without this, switching from walking → standing uses walking's vw/vh for all
  // coordinate calculations (clip path placement, face void scaling), which is
  // wrong when the two SVGs have different viewBox dimensions.
  useEffect(() => {
    const f0 = framesMap[activePose]?.[0];
    if (f0) setCanvasDims({ w: f0.vw, h: f0.vh });
  }, [activePose, framesMap]);

  // 2-frame pose flip via setInterval (RN-portable) — rate follows active pose
  const activePoseData = character.poses?.find((p) => p.pose === activePose) ?? character.poses?.[0] ?? null;
  useEffect(() => {
    if (!activePoseData) return;
    const id = setInterval(() => setFrameIndex((i) => (i + 1) % 2), activePoseData.frame_duration_ms);
    return () => clearInterval(id);
  }, [activePoseData]);

  // Redraw canvas whenever frame, capture image, dims, or flipH change
  const frames = framesMap[activePose] ?? [null, null];
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frameData = frames[frameIndex];
    const { w: vw, h: vh } = canvasDims;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    // When flipH, flip the entire drawing context so the SVG artwork appears
    // mirrored. The face photo is drawn with a counter-flip so it stays upright.
    if (flipH) {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
    }

    // Layer 1: capture photo clipped to the face void shape.
    //
    // FaceVoidEditor stores fv.x/y/width/height normalized to NORM=400 space,
    // derived from getBBox() which returns element-LOCAL coordinates (before
    // ancestor transforms).  To draw at the correct SVG canvas position we:
    //   1. Scale from normalized (400) → SVG canvas space (vw × vh)
    //   2. Apply fv.svgShape.ancestorTransform (the same transforms the clip
    //      path uses) so photo and clip path are in the same coordinate space.
    const NORM = 400;
    const fv = frameData?.faceVoid;
    if (captureImg && frameData?.clipPath && fv) {
      const svgX = fv.x * vw / NORM;
      const svgY = fv.y * vh / NORM;
      const svgW = fv.width  * vw / NORM;
      const svgH = fv.height * vh / NORM;

      let drawX = svgX, drawY = svgY, drawW = svgW, drawH = svgH;
      const ancestorTx = fv.svgShape?.ancestorTransform;
      if (ancestorTx) {
        try {
          const m  = new DOMMatrix(ancestorTx);
          const tl = m.transformPoint({ x: svgX,        y: svgY });
          const br = m.transformPoint({ x: svgX + svgW, y: svgY + svgH });
          drawX = tl.x;
          drawY = tl.y;
          drawW = br.x - tl.x;
          drawH = br.y - tl.y;
        } catch { /* use un-transformed coords */ }
      }

      // Cover semantics: scale the photo so it fills the face void without
      // stretching, centred on the void's bounding box.
      const natW = captureImg.naturalWidth;
      const natH = captureImg.naturalHeight;
      const coverScale = Math.max(drawW / natW, drawH / natH);
      const scaledW = natW * coverScale;
      const scaledH = natH * coverScale;
      const imgX = drawX - (scaledW - drawW) / 2;
      const imgY = drawY - (scaledH - drawH) / 2;

      ctx.save();
      ctx.clip(frameData.clipPath);

      // Counter-flip the face photo around the face void centre so it appears
      // upright even when the character artwork is flipped.
      if (flipH) {
        const cx = drawX + drawW / 2;
        const cy = drawY + drawH / 2;
        ctx.translate(cx, cy);
        ctx.scale(-1, 1);
        ctx.translate(-cx, -cy);
      }

      // Apply photoTilt: rotate the face photo around the face void centre.
      const tilt = fv.photoTilt ?? 0;
      if (tilt !== 0) {
        const cx = drawX + drawW / 2;
        const cy = drawY + drawH / 2;
        ctx.translate(cx, cy);
        ctx.rotate(tilt * Math.PI / 180);
        ctx.translate(-cx, -cy);
      }

      ctx.drawImage(captureImg, imgX, imgY, scaledW, scaledH);
      ctx.restore();
    }

    // Layer 2: cleaned character SVG (lime-green removed → transparent hole).
    // Drawn in the (possibly flipped) context so the artwork mirrors correctly.
    if (frameData?.cleanedImg) {
      ctx.drawImage(frameData.cleanedImg, 0, 0, vw, vh);
    }
  }, [frameIndex, frames, captureImg, canvasDims, flipH]);

  // WAAPI CSS Motion Path
  useEffect(() => {
    const el = spriteRef.current;
    if (!el || !animationPath || !isActive) return;
    if (!CSS.supports('offset-path', 'path("M0,0")')) return;

    const { d, anchors, duration_ms, timing } = animationPath;
    el.style.offsetPath = `path("${d}")`;
    el.style.setProperty('offset-rotate', '0deg');

    let anim: Animation;
    if (anchors && anchors.length >= 2) {
      const totalMs = anchors.slice(0, -1).reduce((s, a) => s + a.duration_ms, 0);
      let cumMs = 0;
      const keyframes: Keyframe[] = anchors.map((a, i) => {
        const kf: Keyframe = {
          offsetDistance: `${(i / (anchors.length - 1)) * 100}%`,
          offset: totalMs > 0 ? cumMs / totalMs : 0,
          easing: a.timing,
          transform: `scale(${a.scale})`,
        };
        if (i < anchors.length - 1) cumMs += a.duration_ms;
        return kf;
      });
      anim = el.animate(keyframes, { duration: totalMs, iterations: 1, fill: 'forwards' });
    } else {
      anim = el.animate(
        [{ offsetDistance: '0%' }, { offsetDistance: '100%' }],
        { duration: duration_ms, easing: timing, iterations: 1, fill: 'forwards' },
      );
    }

    animRef.current = anim;

    return () => {
      anim.cancel();
      animRef.current = null;
      el.style.offsetPath = '';
      el.style.removeProperty('offset-rotate');
    };
  }, [animationPath, isActive]);

  // Track animation progress via rAF and switch activePose per anchor segment.
  //
  // Anchor poses define which sprite frames to show per segment:
  //   anchors[i].pose applies while the animation is travelling from node i to node i+1.
  //   anchors[last].pose applies once the animation has reached the final node.
  useEffect(() => {
    if (!animationPath?.anchors || animationPath.anchors.length < 2 || !isActive) {
      setActivePose(pose);
      setFlipH(false);
      return;
    }

    const anchors = animationPath.anchors;

    // Cumulative start time for each anchor (in ms from animation start)
    const cumTimes: number[] = [0];
    for (let i = 0; i < anchors.length - 1; i++) {
      cumTimes.push(cumTimes[i] + anchors[i].duration_ms);
    }

    let rafId: number;
    let stopped = false;

    function tick() {
      const anim = animRef.current;
      if (!anim) {
        if (!stopped) rafId = requestAnimationFrame(tick);
        return;
      }

      const t = (anim.currentTime as number) ?? 0;

      // Find the last anchor whose cumulative start time ≤ current time.
      // That anchor's pose applies for the segment starting at that node.
      let segIdx = 0;
      for (let i = cumTimes.length - 1; i >= 0; i--) {
        if (t >= cumTimes[i]) { segIdx = i; break; }
      }

      setActivePose(anchors[segIdx].pose);
    setFlipH(anchors[segIdx].flipH ?? false);

      if (anim.playState !== 'finished' && !stopped) {
        rafId = requestAnimationFrame(tick);
      }
    }

    rafId = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
    };
  }, [animationPath, pose, isActive]);

  const staticStyle: React.CSSProperties = animationPath
    ? {}
    : { position: 'absolute', bottom: '15%', left: '50%', transform: 'translateX(-50%)' };

  return (
    <div
      ref={spriteRef}
      style={{
        position: 'absolute',
        width: SPRITE_SIZE,
        // Height follows the SVG's aspect ratio so the canvas isn't stretched.
        // aspectRatio drives the height; the canvas fills 100%×100% of the div.
        aspectRatio: `${canvasDims.w} / ${canvasDims.h}`,
        ...staticStyle,
      }}
    >
      {/*
        Canvas native resolution = SVG viewBox (e.g. 400×350).
        CSS width/height fill the div, which now has the correct aspect ratio.
        Drawing order mirrors Step3 CameraView:
          1. capture photo clipped to face void Path2D
          2. cleaned SVG on top (hole reveals the photo)
      */}
      <canvas
        ref={canvasRef}
        width={canvasDims.w * DPR}
        height={canvasDims.h * DPR}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  );
}
