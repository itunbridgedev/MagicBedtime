import { useState, useEffect } from 'react';

interface AnimatedOverlayProps {
  url: string;
}

/**
 * Fetches an SVG file and injects it inline so SMIL animations auto-play.
 * NOTE: This component is intentionally web-only (uses fetch + dangerouslySetInnerHTML).
 * In Phase 7 (React Native), replace with react-native-svg rendering.
 */
export default function AnimatedOverlay({ url }: AnimatedOverlayProps) {
  const [svgContent, setSvgContent] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) => r.text())
      .then((text) => { if (!cancelled) setSvgContent(text); })
      .catch(() => { /* decorative content — silently ignore failures */ });
    return () => { cancelled = true; };
  }, [url]);

  if (!svgContent) return null;

  return (
    <div
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
      dangerouslySetInnerHTML={{ __html: svgContent }}
    />
  );
}
