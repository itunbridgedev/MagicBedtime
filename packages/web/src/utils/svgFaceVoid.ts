/**
 * SVG face-void utilities shared between Step3_FaceCapture and CharacterSprite.
 *
 * fetchSvgForCanvas  — fetches an SVG, removes the lime-green face-void
 *                      element(s) so that area becomes transparent, and
 *                      returns a same-origin blob URL together with Path2D
 *                      clip paths extracted from the live DOM.
 *
 * buildClipPath      — assembles a single Path2D from the extracted paths,
 *                      respecting any ancestor group transforms.
 */

import type { FaceVoid } from '@magic-bedtime/shared';

export interface FaceVoidPath {
  d: string;
  transform: string;
}


// ── Private helpers ────────────────────────────────────────────────────────────

function elementToPathD(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const get = (a: string) => el.getAttribute(a) ?? '';
  const gf  = (a: string, fb = '0') => parseFloat(get(a) || fb);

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

// ── Public API ─────────────────────────────────────────────────────────────────

const NORM = 400;

/**
 * Fetches the SVG, removes the face-void element so that area becomes
 * transparent, and returns:
 *   blobUrl       — same-origin blob URL of the cleaned SVG (revoke after use)
 *   vw / vh       — SVG viewBox dimensions
 *   faceVoidPaths — Path2D-ready path data built from the admin-saved svgShape
 *
 * Clip path geometry comes exclusively from faceVoid.svgShape (what the admin
 * clicked in FaceVoidEditor). Element removal uses faceVoid.cls first, then
 * lime-green colour detection as a fallback for legacy SVGs.
 */
export async function fetchSvgForCanvas(
  svgUrl: string,
  faceVoid: FaceVoid | null,
): Promise<{ blobUrl: string; vw: number; vh: number; faceVoidPaths: FaceVoidPath[] }> {
  const text   = await fetch(svgUrl).then((r) => r.text());
  const parser = new DOMParser();
  const doc    = parser.parseFromString(text, 'image/svg+xml');
  const svgEl  = doc.documentElement;

  const vbParts = (svgEl.getAttribute('viewBox') || `0 0 ${NORM} ${NORM}`)
    .trim().split(/[\s,]+/).map(Number);
  const vw = vbParts[2] || NORM;
  const vh = vbParts[3] || NORM;

  // ── Clip path: always from admin-saved svgShape data ─────────────────────────
  const faceVoidPaths: FaceVoidPath[] = [];
  if (faceVoid?.svgShape) {
    const { tag, attrs, elemTransform, ancestorTransform } = faceVoid.svgShape;
    const fakeEl = { getAttribute: (a: string) => attrs[a] ?? null, tagName: tag.toLowerCase() } as unknown as Element;
    const d = elementToPathD(fakeEl);
    if (d) {
      const transform = [ancestorTransform, elemTransform].filter(Boolean).join(' ').trim();
      faceVoidPaths.push({ d, transform });
    }
  }

  // ── Element removal: find and remove the face-void placeholder ───────────────
  // This creates the transparent hole so the face photo shows through.
  // Priority: cls match → svgShape attrs match → lime-green colour fallback.
  const SHAPE_TAGS = 'path,polygon,polyline,circle,ellipse,rect';
  let faceVoidEls: Element[] = [];

  if (faceVoid?.cls) {
    try {
      faceVoidEls = Array.from(doc.querySelectorAll(`.${CSS.escape(faceVoid.cls)}`));
    } catch { /* CSS.escape unavailable */ }
  }

  // Match by stored shape geometry — reliable regardless of fill colour or CSS structure.
  if (faceVoidEls.length === 0 && faceVoid?.svgShape) {
    const { tag, attrs } = faceVoid.svgShape;
    const GEOM_ATTRS = ['d', 'points', 'cx', 'cy', 'rx', 'ry', 'r', 'x', 'y', 'width', 'height'];
    const geomEntries = Object.entries(attrs).filter(([k]) => GEOM_ATTRS.includes(k));
    if (geomEntries.length > 0) {
      faceVoidEls = Array.from(doc.querySelectorAll(tag)).filter((el) =>
        geomEntries.every(([k, v]) => el.getAttribute(k) === v)
      );
    }
  }

  // Legacy fallback: lime-green fill detection for SVGs predating svgShape storage.
  if (faceVoidEls.length === 0) {
    const limeClasses = extractLimeGreenClassNames(svgEl);
    faceVoidEls = Array.from(doc.querySelectorAll(SHAPE_TAGS)).filter((el) => {
      const fill = el.getAttribute('fill');
      if (fill && isLimeGreenFill(fill)) return true;
      const classes = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
      return classes.some((c) => limeClasses.has(c));
    });
  }

  faceVoidEls.forEach((el) => el.remove());

  const cleaned = new XMLSerializer().serializeToString(doc);
  const blob    = new Blob([cleaned], { type: 'image/svg+xml;charset=utf-8' });
  return { blobUrl: URL.createObjectURL(blob), vw, vh, faceVoidPaths };
}

/**
 * Assembles a single Path2D from the extracted face-void paths,
 * applying any ancestor group transforms.
 */
export function buildClipPath(paths: FaceVoidPath[]): Path2D | null {
  if (!paths.length) return null;
  const combined = new Path2D();
  let added = false;
  for (const { d, transform } of paths) {
    if (!d) continue;
    const part = new Path2D(d);
    if (transform) {
      try { combined.addPath(part, new DOMMatrix(transform)); }
      catch { combined.addPath(part); }
    } else {
      combined.addPath(part);
    }
    added = true;
  }
  return added ? combined : null;
}
