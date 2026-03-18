/**
 * ColorChangeEditor
 *
 * Lets the admin mark which SVG shape classes should be LOCKED (excluded)
 * from hue-rotation when the child picks a favourite colour.
 *
 * Slider behaviour
 * ────────────────
 * The slider represents the TARGET colour the child picks.  We auto-detect
 * the dominant (most-saturated) hue of the unlocked fills and compute:
 *
 *   rotation = (targetHue − dominantHue + 360) % 360
 *
 * This means when the slider sits on the character's own base colour the
 * rotation is 0 and nothing changes; dragging to blue makes the character
 * actually look blue regardless of its original colour.
 */
import { useState, useEffect, useRef, useCallback, useId, useMemo } from 'react';
import { scopeSvg } from '@/utils/scopeSvg';

interface ColorChangeEditorProps {
  /** Original (un-scoped) CSS class names locked from colour shift */
  value: string[] | null;
  svgUrl: string | null;
  onChange: (excluded: string[]) => void;
}

// ── Colour helpers ────────────────────────────────────────────────────────────

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const short = /^#?([a-f\d])([a-f\d])([a-f\d])$/i.exec(hex);
  const full   = short
    ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
    : hex;
  const r6 = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(full);
  if (!r6) return null;

  const r = parseInt(r6[1], 16) / 255;
  const g = parseInt(r6[2], 16) / 255;
  const b = parseInt(r6[3], 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l   = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if      (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else                h = ((r - g) / d + 4) / 6;

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/**
 * Return the hue of the most-saturated non-neutral fill colour in the SVG's
 * <style> block, excluding any locked classes.
 */
function getDominantHue(rawSvg: string, excluded: string[]): number {
  const styleM = /<style[\s\S]*?>([\s\S]*?)<\/style>/i.exec(rawSvg);
  if (!styleM) return 0;

  let bestSat = -1;
  let result  = 0;

  const ruleRe = /\.([a-zA-Z_][a-zA-Z0-9_-]*)\s*\{[^}]*fill:\s*(#[0-9a-fA-F]{3,6})\b/g;
  let m: RegExpExecArray | null;
  while ((m = ruleRe.exec(styleM[1])) !== null) {
    if (excluded.includes(m[1])) continue;
    const hsl = hexToHsl(m[2]);
    if (!hsl) continue;
    if (hsl.s < 20 || hsl.l < 10 || hsl.l > 90) continue; // skip near-neutrals
    if (hsl.s > bestSat) { bestSat = hsl.s; result = hsl.h; }
  }
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────

export default function ColorChangeEditor({ value, svgUrl, onChange }: ColorChangeEditorProps) {
  const rawId    = useId();
  const idPrefix = rawId.replace(/[^a-z0-9]/gi, '');

  const svgWrapRef = useRef<HTMLDivElement>(null);

  const [rawSvgText, setRawSvgText] = useState<string | null>(null); // original, for colour parsing
  const [svgText,    setSvgText]    = useState<string | null>(null); // scoped, for display
  const [targetHue,  setTargetHue]  = useState(0);
  const [excluded,   setExcluded]   = useState<string[]>(value ?? []);

  // ── Re-sync when pose tab changes ─────────────────────────────────────────
  const prevSvgUrl = useRef(svgUrl);
  useEffect(() => {
    if (svgUrl !== prevSvgUrl.current) {
      prevSvgUrl.current = svgUrl;
      setExcluded(value ?? []);
      setTargetHue(0);
    }
  });

  // ── Fetch SVG ─────────────────────────────────────────────────────────────
  useEffect(() => {
    setSvgText(null);
    setRawSvgText(null);
    if (!svgUrl || svgUrl.includes('placeholder')) return;
    let cancelled = false;
    fetch(svgUrl)
      .then(r => r.text())
      .then(text => {
        if (cancelled) return;
        setRawSvgText(text);
        setSvgText(scopeSvg(text, idPrefix));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [svgUrl, idPrefix]);

  // ── Dominant hue (recalculates when exclusions change) ────────────────────
  const dominantHue = useMemo(
    () => rawSvgText ? getDominantHue(rawSvgText, excluded) : 0,
    [rawSvgText, excluded],
  );

  // rotation to apply: how far to shift from the character's own base colour
  const rotation = ((targetHue - dominantHue) + 720) % 360;

  // ── Apply rotation + locked-element styles to live DOM ────────────────────
  useEffect(() => {
    const wrap = svgWrapRef.current;
    if (!wrap || !svgText) return;

    wrap.style.filter = rotation !== 0 ? `hue-rotate(${rotation}deg)` : '';

    wrap.querySelectorAll<SVGElement>('path, circle, ellipse, rect, polygon, polyline, line').forEach(el => {
      const scopedCls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
      const origCls   = scopedCls.map(c =>
        c.startsWith(idPrefix + '-') ? c.slice(idPrefix.length + 1) : c
      );
      const isLocked = origCls.some(c => excluded.includes(c));

      if (isLocked) {
        // Counter-rotate so locked shapes keep their original colour
        el.style.filter  = rotation !== 0 ? `hue-rotate(${-rotation}deg)` : '';
        el.style.opacity = '0.45';
      } else {
        el.style.filter  = '';
        el.style.opacity = '';
      }
    });
  }, [rotation, excluded, svgText, idPrefix]);

  // ── Click: toggle locked set ─────────────────────────────────────────────
  const handleClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as SVGElement;
    if (!(target instanceof SVGGraphicsElement)) return;
    if (['svg', 'defs', 'style', 'g'].includes(target.tagName)) return;

    const scopedCls = (target.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    const origCls   = scopedCls
      .map(c => c.startsWith(idPrefix + '-') ? c.slice(idPrefix.length + 1) : c)
      .filter(Boolean);
    if (origCls.length === 0) return;

    const next = new Set(excluded);
    for (const cls of origCls) {
      if (next.has(cls)) next.delete(cls);
      else               next.add(cls);
    }
    const updated = [...next];
    setExcluded(updated);
    onChange(updated);
  }, [excluded, idPrefix, onChange]);

  const isPlaceholder = !svgUrl || svgUrl.includes('placeholder');

  return (
    <div className="flex flex-col gap-3">
      <span className="text-xs font-medium text-gray-600 uppercase tracking-wide">Color Change</span>

      {isPlaceholder && (
        <p className="text-sm text-gray-400 bg-gray-50 rounded p-3">
          Upload an SVG to configure colour change.
        </p>
      )}

      {!isPlaceholder && (
        <>
          <p className="text-xs text-gray-500 bg-gray-50 rounded px-3 py-2">
            Click shapes to <strong>lock</strong> them from colour shifting (e.g. flesh tones).
            Locked shapes are faded. Drag the slider to preview the colour shift.
          </p>

          {/* Spectrum slider — represents the child's chosen TARGET colour */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <label className="text-xs text-gray-500">
                Favourite colour preview
                {rawSvgText && (
                  <span className="ml-2 text-gray-400">
                    (base&nbsp;
                    <span
                      className="inline-block w-3 h-3 rounded-full align-middle border border-gray-300"
                      style={{ background: `hsl(${dominantHue},80%,50%)` }}
                    />
                    &nbsp;{dominantHue}°)
                  </span>
                )}
              </label>
              <span
                className="text-xs font-mono px-1.5 py-0.5 rounded"
                style={{ background: `hsl(${targetHue},80%,50%)`, color: '#fff', textShadow: '0 1px 2px #0004' }}
              >
                {targetHue}°
              </span>
            </div>
            <div className="relative h-5 flex items-center">
              <div
                className="absolute inset-0 rounded-full"
                style={{
                  background:
                    'linear-gradient(to right,' +
                    'hsl(0,100%,50%),hsl(30,100%,50%),hsl(60,100%,50%),' +
                    'hsl(90,100%,50%),hsl(120,100%,50%),hsl(150,100%,50%),' +
                    'hsl(180,100%,50%),hsl(210,100%,50%),hsl(240,100%,50%),' +
                    'hsl(270,100%,50%),hsl(300,100%,50%),hsl(330,100%,50%),' +
                    'hsl(360,100%,50%))',
                }}
              />
              <input
                type="range" min={0} max={360} step={1} value={targetHue}
                onChange={e => setTargetHue(+e.target.value)}
                className="relative w-full h-2 appearance-none bg-transparent cursor-pointer
                  [&::-webkit-slider-thumb]:appearance-none
                  [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4
                  [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white
                  [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-gray-400
                  [&::-webkit-slider-thumb]:shadow"
              />
            </div>
          </div>

          {excluded.length > 0 && (
            <p className="text-xs text-gray-500">
              <span className="font-medium">{excluded.length}</span> locked:&nbsp;
              <span className="font-mono">{excluded.join(', ')}</span>
              <button
                className="ml-2 text-red-400 hover:text-red-600 underline"
                onClick={() => { setExcluded([]); onChange([]); }}
              >
                clear all
              </button>
            </p>
          )}

          {/* Artwork */}
          <div
            className="relative border border-gray-200 rounded overflow-hidden bg-white"
            style={{ width: '100%', aspectRatio: '1 / 1', maxWidth: 400, cursor: 'pointer' }}
            onClick={handleClick}
          >
            {svgText ? (
              <div
                ref={svgWrapRef}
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
        </>
      )}
    </div>
  );
}
