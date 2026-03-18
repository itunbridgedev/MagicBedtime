/**
 * Scope all IDs and CSS class names in an inline SVG so that multiple SVGs
 * rendered on the same page cannot collide via shared <defs> IDs or shared
 * <style> class names (e.g. Illustrator's .st0, .st1 …).
 */
export function scopeSvg(svgText: string, prefix: string): string {
  let result = svgText;

  // ── 1. Scope element IDs ──────────────────────────────────────────────────
  const ids: string[] = [];
  const idRe = /\bid="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = idRe.exec(svgText)) !== null) ids.push(m[1]);

  for (const id of ids) {
    const esc = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result
      .replace(new RegExp(`id="${esc}"`, 'g'),            `id="${prefix}-${id}"`)
      .replace(new RegExp(`url\\(#${esc}\\)`, 'g'),       `url(#${prefix}-${id})`)
      .replace(new RegExp(`href="#${esc}"`, 'g'),          `href="#${prefix}-${id}"`)
      .replace(new RegExp(`xlink:href="#${esc}"`, 'g'),   `xlink:href="#${prefix}-${id}"`);
  }

  // ── 2. Scope CSS class names from <style> blocks ──────────────────────────
  const classes: string[] = [];
  const styleBlockRe = /<style[\s\S]*?>([\s\S]*?)<\/style>/gi;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = styleBlockRe.exec(svgText)) !== null) {
    const classNameRe = /\.([a-zA-Z_][a-zA-Z0-9_-]*)[\s{,]/g;
    let cls: RegExpExecArray | null;
    while ((cls = classNameRe.exec(styleMatch[1])) !== null) {
      if (!classes.includes(cls[1])) classes.push(cls[1]);
    }
  }

  for (const cls of classes) {
    const esc = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(
      /(<style[\s\S]*?>)([\s\S]*?)(<\/style>)/gi,
      (_, open, body: string, close) =>
        open +
        body.replace(new RegExp(`\\.${esc}(?=[\\s{,])`, 'g'), `.${prefix}-${cls}`) +
        close
    );
    result = result.replace(/class="([^"]*)"/g, (_, val: string) => {
      const renamed = val
        .split(/\s+/)
        .map((c) => (c === cls ? `${prefix}-${cls}` : c))
        .join(' ');
      return `class="${renamed}"`;
    });
  }

  return result;
}
