/**
 * PathDrawingCanvas — Fabric.js bezier path tool
 * Click to place anchor points; the path exports as an SVG `d` string
 * suitable for CSS offset-path / WAAPI animation.
 */
import { useEffect, useRef, useState } from 'react';
import type { AnimationPath } from '@magic-bedtime/shared';
import AdminButton from './shared/AdminButton';
import { AdminInput, AdminSelect } from './shared/AdminInput';

interface Point { x: number; y: number }

interface PathDrawingCanvasProps {
  backgroundUrl: string | null;
  initialPath: AnimationPath | null;
  onSave: (path: AnimationPath) => void;
  onClose: () => void;
}

const W = 1024;
const H = 768;
const TIMING_OPTIONS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'];

function buildPathD(anchors: Point[]): string {
  if (anchors.length === 0) return '';
  if (anchors.length === 1) return `M ${anchors[0].x},${anchors[0].y}`;
  let d = `M ${anchors[0].x},${anchors[0].y}`;
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    // Auto-smooth cubic bezier: control points at 1/3 and 2/3 of the segment
    const cp1x = prev.x + (curr.x - prev.x) / 3;
    const cp1y = prev.y + (curr.y - prev.y) / 3;
    const cp2x = prev.x + (2 * (curr.x - prev.x)) / 3;
    const cp2y = prev.y + (2 * (curr.y - prev.y)) / 3;
    d += ` C ${Math.round(cp1x)},${Math.round(cp1y)} ${Math.round(cp2x)},${Math.round(cp2y)} ${Math.round(curr.x)},${Math.round(curr.y)}`;
  }
  return d;
}

export default function PathDrawingCanvas({ backgroundUrl, initialPath, onSave, onClose }: PathDrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fabricRef = useRef<import('fabric').Canvas | null>(null);
  const svgPathRef = useRef<import('fabric').Path | null>(null);
  const bgRef = useRef<import('fabric').FabricImage | null>(null);

  const [anchors, setAnchors] = useState<Point[]>(() => {
    // Parse initial path anchors from the d string if provided
    if (!initialPath?.d) return [];
    const matches = [...initialPath.d.matchAll(/[MC]\s*([\d.]+),([\d.]+)/g)];
    return matches.map((m) => ({ x: parseFloat(m[1]), y: parseFloat(m[2]) }));
  });

  const [duration, setDuration] = useState(initialPath?.duration_ms ?? 3000);
  const [timing, setTiming] = useState(initialPath?.timing ?? 'ease-in-out');
  const [previewing, setPreviewing] = useState(false);

  const pathD = buildPathD(anchors);

  // ── Init Fabric ────────────────────────────────────────────────────────────
  useEffect(() => {
    let canvas: import('fabric').Canvas;

    import('fabric').then(({ Canvas, FabricImage, Path, Circle }) => {
      if (!canvasRef.current) return;
      canvas = new Canvas(canvasRef.current, { width: W, height: H, selection: false });
      fabricRef.current = canvas;

      // Load background
      if (backgroundUrl && !backgroundUrl.includes('placeholder')) {
        FabricImage.fromURL(backgroundUrl, { crossOrigin: 'anonymous' }).then((img) => {
          img.scaleToWidth(W);
          img.scaleToHeight(H);
          img.set({ selectable: false, evented: false });
          canvas.backgroundImage = img;
          bgRef.current = img;
          canvas.requestRenderAll();
        }).catch(() => {});
      }

      // Click to place anchor
      canvas.on('mouse:down', (opt) => {
        const pt = canvas.getScenePoint(opt.e);
        const newAnchor: Point = { x: Math.round(pt.x), y: Math.round(pt.y) };

        setAnchors((prev) => {
          const next = [...prev, newAnchor];

          // Re-draw path on canvas
          if (svgPathRef.current) canvas.remove(svgPathRef.current);
          const d = buildPathD(next);
          if (d) {
            const path = new Path(d, {
              stroke: '#7C3AED',
              strokeWidth: 2.5,
              fill: '',
              selectable: false,
              evented: false,
              strokeDashArray: [6, 3],
            });
            canvas.add(path);
            svgPathRef.current = path;
          }

          // Draw anchor dot
          const dot = new Circle({
            left: newAnchor.x - 6,
            top: newAnchor.y - 6,
            radius: 6,
            fill: '#7C3AED',
            stroke: 'white',
            strokeWidth: 2,
            selectable: false,
            evented: false,
          });
          canvas.add(dot);
          canvas.requestRenderAll();
          return next;
        });
      });
    });

    return () => {
      fabricRef.current?.dispose();
      fabricRef.current = null;
      svgPathRef.current = null;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleClear() {
    const canvas = fabricRef.current;
    if (!canvas) return;
    canvas.getObjects().forEach((o) => canvas.remove(o));
    svgPathRef.current = null;
    if (bgRef.current) {
      canvas.backgroundImage = bgRef.current;
    }
    canvas.requestRenderAll();
    setAnchors([]);
  }

  function handleUndo() {
    if (anchors.length === 0) return;
    import('fabric').then(({ Path, Circle }) => {
      const canvas = fabricRef.current;
      if (!canvas) return;
      canvas.getObjects().forEach((o) => canvas.remove(o));
      svgPathRef.current = null;

      const next = anchors.slice(0, -1);
      // Redraw
      for (const pt of next) {
        const dot = new Circle({ left: pt.x - 6, top: pt.y - 6, radius: 6, fill: '#7C3AED', stroke: 'white', strokeWidth: 2, selectable: false, evented: false });
        canvas.add(dot);
      }
      const d = buildPathD(next);
      if (d) {
        const path = new Path(d, { stroke: '#7C3AED', strokeWidth: 2.5, fill: '', selectable: false, evented: false, strokeDashArray: [6, 3] });
        canvas.add(path);
        svgPathRef.current = path;
      }
      canvas.requestRenderAll();
      setAnchors(next);
    });
  }

  // ── Preview animation ──────────────────────────────────────────────────────
  const previewRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = previewRef.current;
    if (!el || !previewing || !pathD) return;
    if (!CSS.supports('offset-path', 'path("M0,0")')) return;
    el.style.offsetPath = `path("${pathD}")`;
    const anim = el.animate([{ offsetDistance: '0%' }, { offsetDistance: '100%' }], {
      duration, easing: timing, iterations: 3, fill: 'auto',
    });
    return () => { anim.cancel(); if (el) el.style.offsetPath = ''; };
  }, [previewing, pathD, duration, timing]);

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl flex flex-col max-w-5xl w-full max-h-[95vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="font-semibold text-gray-800">Draw Animation Path</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl min-h-0">×</button>
        </div>

        {/* Canvas */}
        <div className="overflow-auto bg-gray-100 flex justify-center p-4">
          <div className="relative cursor-crosshair">
            <canvas ref={canvasRef} />
            {/* Preview sprite */}
            {previewing && (
              <div
                ref={previewRef}
                className="absolute top-0 left-0 w-10 h-10 bg-primary-500 rounded-full flex items-center justify-center text-white text-lg pointer-events-none"
                style={{ position: 'absolute' }}
              >
                ★
              </div>
            )}
          </div>
        </div>

        {/* Controls */}
        <div className="px-6 py-4 border-t border-gray-200 flex flex-wrap items-end gap-4">
          <div className="flex gap-2">
            <AdminButton variant="secondary" size="sm" onClick={handleUndo} disabled={anchors.length === 0}>Undo</AdminButton>
            <AdminButton variant="secondary" size="sm" onClick={handleClear} disabled={anchors.length === 0}>Clear</AdminButton>
          </div>

          <AdminInput
            label="Duration (ms)"
            type="number"
            value={duration}
            onChange={(e) => setDuration(+e.target.value)}
            className="w-28"
          />

          <AdminSelect
            label="Timing"
            value={timing}
            onChange={(e) => setTiming(e.target.value)}
            className="w-40"
          >
            {TIMING_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
          </AdminSelect>

          <div className="flex gap-2 ml-auto">
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={!pathD}
              onClick={() => setPreviewing((p) => !p)}
            >
              {previewing ? 'Stop Preview' : 'Preview Animation'}
            </AdminButton>
            <AdminButton
              disabled={!pathD}
              onClick={() => onSave({ d: pathD, duration_ms: duration, timing })}
            >
              Save Path
            </AdminButton>
          </div>
        </div>

        {/* d string preview */}
        {pathD && (
          <div className="px-6 pb-4">
            <p className="text-xs text-gray-400 font-mono truncate" title={pathD}>d: {pathD}</p>
          </div>
        )}
      </div>
    </div>
  );
}
