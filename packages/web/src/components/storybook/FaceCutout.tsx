import type { FaceVoid } from '@magic-bedtime/shared';

interface FaceCutoutProps {
  faceVoid: FaceVoid;
  photoUrl: string;
  /** Rendered pixel size of the character sprite container (width = height = this value) */
  spriteSize: number;
}

export default function FaceCutout({ faceVoid, photoUrl, spriteSize }: FaceCutoutProps) {
  // The SVG viewBox dimensions at the time the face void was captured.
  // FaceVoidEditor normalises face_void.x/y/width/height to 400×400 space
  // using these vw/vh values. We need them back to correctly account for
  // the letterbox offsets that objectFit:'contain' introduces when the SVG
  // is not square.
  const svgVw = faceVoid.svgShape?.vw ?? 400;
  const svgVh = faceVoid.svgShape?.vh ?? 400;

  // The scale applied by objectFit:'contain' in a (spriteSize × spriteSize) box
  const contentScale = Math.min(spriteSize / svgVw, spriteSize / svgVh);

  // Letterbox offsets (one of these is 0 for non-square SVGs)
  const letterboxLeft = (spriteSize - svgVw * contentScale) / 2;
  const letterboxTop  = (spriteSize - svgVh * contentScale) / 2;

  // Convert normalised face-void coords (400-space) → SVG-space → rendered pixels
  const left   = (faceVoid.x      * svgVw / 400) * contentScale + letterboxLeft;
  const top    = (faceVoid.y      * svgVh / 400) * contentScale + letterboxTop;
  const width  = (faceVoid.width  * svgVw / 400) * contentScale;
  const height = (faceVoid.height * svgVh / 400) * contentScale;

  return (
    /*
     * Wrapper div carries the clip shape and hard CSS overflow clip.
     * Using overflow:hidden on a div guarantees a pixel-sharp ellipse clip
     * regardless of the PNG's own alpha channel (which may have dark fringe
     * pixels from the canvas background at anti-aliased edges).
     */
    <div
      aria-hidden
      style={{
        position:     'absolute',
        left,
        top,
        width,
        height,
        borderRadius: faceVoid.shape === 'ellipse' ? '50%' : 0,
        overflow:     'hidden',
        transform:    `rotate(${faceVoid.rotation}deg)`,
        transformOrigin: 'center center',
        pointerEvents: 'none',
      }}
    >
      <img
        src={photoUrl}
        alt=""
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    </div>
  );
}
