import { useMemo } from 'react';
import type { Character, FaceVoid } from '@magic-bedtime/shared';

interface OverlayPositioning {
  /** CSS left offset as a fraction of container width (0–1) */
  leftFraction: number;
  /** CSS top offset as a fraction of container height (0–1) */
  topFraction: number;
  /** Width of the face void as a fraction of container width */
  widthFraction: number;
  /** Height of the face void as a fraction of container height */
  heightFraction: number;
  /** The raw face_void from the character, or null */
  faceVoid: FaceVoid | null;
  /** Whether we have valid positioning data */
  hasPositioning: boolean;
}

/**
 * Returns positioning data for rendering a character SVG overlay aligned to
 * its face_void cutout. All values are expressed as fractions (0–1) of the
 * container dimensions so callers can apply them with inline styles.
 *
 * The character SVG coordinates are assumed to be in a 400×400 viewBox
 * (adjust SVG_VIEWBOX_* if your assets differ).
 */
export function useCharacterOverlay(
  character: Character | null,
  containerWidth  = 400,
  containerHeight = 400,
): OverlayPositioning {
  const SVG_VIEWBOX_W = 400;
  const SVG_VIEWBOX_H = 400;

  return useMemo(() => {
    if (!character?.face_void) {
      return {
        leftFraction:   0.25,
        topFraction:    0.1,
        widthFraction:  0.5,
        heightFraction: 0.35,
        faceVoid:       null,
        hasPositioning: false,
      };
    }

    const { x, y, width, height } = character.face_void;

    // Scale from SVG viewbox coordinates to container pixels, then to fractions
    const scaleX = containerWidth  / SVG_VIEWBOX_W;
    const scaleY = containerHeight / SVG_VIEWBOX_H;

    return {
      leftFraction:   (x * scaleX) / containerWidth,
      topFraction:    (y * scaleY) / containerHeight,
      widthFraction:  (width  * scaleX) / containerWidth,
      heightFraction: (height * scaleY) / containerHeight,
      faceVoid:       character.face_void,
      hasPositioning: true,
    };
  }, [character, containerWidth, containerHeight]);
}
