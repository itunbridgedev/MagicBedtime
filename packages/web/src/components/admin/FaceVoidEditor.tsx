/**
 * FaceVoidEditor
 *
 * Loads the character's frame SVG inline.  The admin clicks the shape the
 * artist painted as the face-void marker (e.g. a fluorescent lime-green
 * region).  On click we call getBBox() on that SVG element, normalise the
 * result to the 400×400 space that FaceCutout uses, and call onChange.
 *
 * A separate overlay SVG (pointer-events:none) draws the bounding box on top
 * of the artwork so the highlight is always visible regardless of z-order.
 */
import { useState, useEffect, useRef, useCallback, useId } from 'react';
import type { FaceVoid } from '@magic-bedtime/shared';
import { scopeSvg } from '@/utils/scopeSvg';

interface FaceVoidEditorProps {
  /** null = nothing saved yet; FaceVoid = previously saved selection */
  value: FaceVoid | null;
  /** Frame SVG URL */
  svgUrl: string | null;
  onChange: (v: FaceVoid) => void;
}

const NORM = 400;

export default function FaceVoidEditor({ value, svgUrl, onChange }: FaceVoidEditorProps) {
  const rawId    = useId();
  const idPrefix = rawId.replace(/[^a-z0-9]/gi, '');

  // Track the currently highlighted element so we can restore it on next click
  const selectedElem     = useRef<SVGGraphicsElement | null>(null);
  const savedFilter      = useRef('');
  const savedOpacity     = useRef('');

  const [svgText,  setSvgText]  = useState<string | null>(null);
  const [viewBox,  setViewBox]  = useState<[number,number,number,number]>([0,0,NORM,NORM]);

  // detected = user has clicked a shape (or a saved value was loaded)
  const [detected, setDetected] = useState(value !== null);
  const [info,     setInfo]     = useState<FaceVoid | null>(value);
  const [hintText, setHintText] = useState(() =>
    value
      ? `Selected · ${value.width}×${value.height} at (${value.x}, ${value.y})`
      : 'Click the face-void shape in the artwork'
  );

  // When the parent passes a new value (e.g. navigating between characters/poses),
  // sync local display state.
  const prevSvgUrl = useRef(svgUrl);
  useEffect(() => {
    if (svgUrl !== prevSvgUrl.current) {
      prevSvgUrl.current = svgUrl;
      // svgUrl changed → reset to whatever the parent's saved value is
      setDetected(value !== null);
      setInfo(value);
      setHintText(
        value
          ? `Selected · ${value.width}×${value.height} at (${value.x}, ${value.y})`
          : 'Click the face-void shape in the artwork'
      );
    }
  });

  // ── Fetch SVG ──────────────────────────────────────────────────────────────
  useEffect(() => {
    // Clear any in-DOM highlight from the previous SVG
    if (selectedElem.current) {
      selectedElem.current.style.filter  = savedFilter.current;
      selectedElem.current.style.opacity = savedOpacity.current;
      selectedElem.current = null;
    }
    setSvgText(null);
    if (!svgUrl || svgUrl.includes('placeholder')) return;

    let cancelled = false;
    fetch(svgUrl)
      .then(r => r.text())
      .then(text => { if (!cancelled) setSvgText(scopeSvg(text, idPrefix)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [svgUrl, idPrefix]);

  // ── Parse viewBox ──────────────────────────────────────────────────────────
  useEffect(() => {
    if (!svgText) return;
    const m = svgText.match(/viewBox=["']([^"']+)["']/);
    if (m) {
      const parts = m[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4) setViewBox(parts as [number,number,number,number]);
    }
  }, [svgText]);

  // ── Click: detect shape and extract bounding box ───────────────────────────
  const handleSvgClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as SVGElement;
    if (!target || !(target instanceof SVGGraphicsElement)) return;
    if (['svg', 'defs', 'style'].includes(target.tagName)) return;

    let bbox: SVGRect;
    try { bbox = target.getBBox(); } catch { return; }
    if (bbox.width === 0 && bbox.height === 0) return;

    // Restore previous element's style
    if (selectedElem.current && selectedElem.current !== target) {
      selectedElem.current.style.filter  = savedFilter.current;
      selectedElem.current.style.opacity = savedOpacity.current;
    }

    // Highlight the clicked element in-place
    savedFilter.current  = target.style.filter;
    savedOpacity.current = target.style.opacity;
    target.style.filter  = 'brightness(1.6) drop-shadow(0 0 4px #7C3AED)';
    target.style.opacity = '0.85';
    selectedElem.current = target as SVGGraphicsElement;

    // Recover the original (pre-scoped) class name.
    const scopedClasses = (target.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const origClass = scopedClasses
      .map(c => c.startsWith(idPrefix + '-') ? c.slice(idPrefix.length + 1) : c)
      .find(Boolean);

    // Capture the exact SVG shape geometry so renderers can build a pixel-perfect
    // clipping mask rather than relying on the bounding-box approximation.
    const SHAPE_ATTR_NAMES = ['d', 'points', 'cx', 'cy', 'rx', 'ry', 'r', 'x', 'y', 'width', 'height'];
    const shapeAttrs: Record<string, string> = {};
    for (const attr of SHAPE_ATTR_NAMES) {
      const val = target.getAttribute(attr);
      if (val != null) shapeAttrs[attr] = val;
    }

    // Walk ancestor <g> elements up to the SVG root to collect their transforms.
    const ancestorTransforms: string[] = [];
    let node = target.parentElement;
    while (node && !(node instanceof SVGSVGElement)) {
      const t = (node as Element).getAttribute('transform');
      if (t) ancestorTransforms.unshift(t); // prepend to preserve order (outermost first)
      node = node.parentElement;
    }

    const [, , vw, vh] = viewBox;
    const updated: FaceVoid = {
      x:         Math.round(bbox.x      * NORM / vw),
      y:         Math.round(bbox.y      * NORM / vh),
      width:     Math.round(bbox.width  * NORM / vw),
      height:    Math.round(bbox.height * NORM / vh),
      shape:     (target.tagName === 'circle' || target.tagName === 'ellipse') ? 'ellipse' : 'rect',
      rotation:  0,
      photoTilt: info?.photoTilt,   // preserve across re-clicks
      cls:       origClass,
      svgShape: {
        tag:               target.tagName,
        attrs:             shapeAttrs,
        elemTransform:     target.getAttribute('transform') ?? undefined,
        ancestorTransform: ancestorTransforms.join(' ') || undefined,
        vw,
        vh,
      },
    };

    setInfo(updated);
    onChange(updated);
    setDetected(true);
    setHintText(`Selected <${target.tagName}> · ${updated.width}×${updated.height} at (${updated.x}, ${updated.y})`);
  }, [viewBox, onChange]);

  const handleTiltChange = useCallback((deg: number) => {
    if (!info) return;
    const updated: FaceVoid = { ...info, photoTilt: deg || undefined };
    setInfo(updated);
    onChange(updated);
  }, [info, onChange]);

  const isPlaceholder = !svgUrl || svgUrl.includes('placeholder');

  return (
    <div className="flex flex-col gap-3">
      <span className="text-xs font-medium text-gray-600 uppercase tracking-wide">Face Void</span>

      {isPlaceholder && (
        <p className="text-sm text-gray-400 bg-gray-50 rounded p-3">
          Upload an SVG to enable face void detection.
        </p>
      )}

      {!isPlaceholder && (
        <>
          <p className={`text-xs rounded px-3 py-2 ${detected ? 'text-green-700 bg-green-50' : 'text-amber-600 bg-amber-50'}`}>
            {hintText}
          </p>

          <div
            className="relative border border-gray-200 rounded overflow-hidden bg-white"
            style={{ width: '100%', aspectRatio: '1 / 1', maxWidth: 400, cursor: 'crosshair' }}
            onClick={handleSvgClick}
          >
            {/* Inline artwork */}
            {svgText ? (
              <div
                className="absolute inset-0 w-full h-full [&_svg]:w-full [&_svg]:h-full"
                style={{ pointerEvents: 'all' }}
                dangerouslySetInnerHTML={{ __html: svgText }}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm">
                Loading…
              </div>
            )}

          </div>

          {info && (
            <>
              <p className="text-xs font-mono text-gray-400">
                x={info.x}  y={info.y}  w={info.width}  h={info.height}
              </p>

              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500">Photo tilt:</span>
                <input
                  type="number"
                  min={-90}
                  max={90}
                  step={1}
                  value={info.photoTilt ?? 0}
                  onChange={(e) => { const v = parseFloat(e.target.value); handleTiltChange(isNaN(v) ? 0 : v); }}
                  className="w-20 border border-gray-200 rounded px-2 py-1 text-xs"
                />
                <span className="text-xs text-gray-400">deg</span>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
