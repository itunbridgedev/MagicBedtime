import React from 'react';
import type { GeneratedStoryPage, Character } from '@magic-bedtime/shared';
import AnimatedOverlay from './AnimatedOverlay';
import CharacterSprite from './CharacterSprite';
import NarrativeText from './NarrativeText';

/**
 * Native artboard dimensions — every coordinate (character positions,
 * animation paths, text layout) is authored in this space.
 */
const ARTBOARD_W = 1024;
const ARTBOARD_H = 768;

interface BookPageProps {
  page: GeneratedStoryPage;
  character: Character | null;
  /** All available characters — used to resolve the per-page active character. */
  characters?: Character[];
  /** Face photo cropped to the character's face void — overlaid on the character sprite. */
  captureUrl: string | null;
  /**
   * CSS scale factor = renderedPageWidth / ARTBOARD_W.
   * Passed from StorybookPlayer so the inner 1024×768 content
   * scales proportionally to whatever size the page is displayed at.
   * Characters (authored in 1024px space) and animation paths
   * (authored in 1024×768 coords) scale for free via the CSS transform.
   */
  pageScale?: number;
  /** Whether this page is currently visible — gates CharacterSprite animation start. */
  isActive?: boolean;
}

// react-pageflip requires direct children to forward a ref to their root DOM node
const BookPage = React.forwardRef<HTMLDivElement, BookPageProps>(
  ({ page, character, characters = [], captureUrl, pageScale = 1, isActive = true }, ref) => {
    // Resolve the active character for this page:
    // destination pages carry a character_id that may differ from the session's default creature.
    const activeCharacter =
      (page.character_id ? characters.find((c) => c.id === page.character_id) : null) ??
      character;

    return (
      /*
       * Outer div: react-pageflip owns this; its pixel size = pageDims.w × pageDims.h.
       * overflow:hidden clips anything that bleeds outside the scaled inner content.
       */
      <div
        ref={ref}
        style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}
      >
        {/*
         * Inner div: always exactly 1024×768 (the artboard resolution).
         * CSS scale brings it down to the actual rendered page size.
         * Everything inside — background, sprites, paths — stays in 1024×768
         * coordinate space and scales automatically.
         */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: ARTBOARD_W,
            height: ARTBOARD_H,
            overflow: 'hidden',
            transform: `scale(${pageScale})`,
            transformOrigin: 'top left',
          }}
        >
          {/* Background image */}
          {page.background_svg_url && (
            <img
              src={page.background_svg_url}
              alt=""
              aria-hidden
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
          )}

          {/* Animated SVG overlay (SMIL) */}
          {page.overlay_svg_url && <AnimatedOverlay url={page.overlay_svg_url} />}

          {/* Character sprite — only when this page has a character placement */}
          {activeCharacter && page.character_pose && (
            <CharacterSprite
              character={activeCharacter}
              pose={page.character_pose}
              animationPath={page.animation_path}
              captureUrl={captureUrl}
              isActive={isActive}
            />
          )}

          {/* Positioned text boxes — destination pages */}
          {page.textBoxes && page.textBoxes.length > 0
            ? page.textBoxes.map((tb, i) => (
                <div
                  key={i}
                  style={{
                    position: 'absolute',
                    left: tb.x * ARTBOARD_W,
                    top: tb.y * ARTBOARD_H,
                    width: tb.width * ARTBOARD_W,
                    height: tb.height * ARTBOARD_H,
                    background: 'rgba(0,0,0,0.45)',
                    backdropFilter: 'blur(8px)',
                    WebkitBackdropFilter: 'blur(8px)',
                    borderRadius: 12,
                    padding: '8px 12px',
                    color: 'white',
                    fontFamily: 'Nunito, sans-serif',
                    fontSize: 18,
                    lineHeight: 1.4,
                    boxSizing: 'border-box',
                    overflow: 'hidden',
                  }}
                  dangerouslySetInnerHTML={{ __html: tb.text }}
                />
              ))
            : page.narrative
              ? <NarrativeText text={page.narrative} />
              : null}
        </div>
      </div>
    );
  },
);

BookPage.displayName = 'BookPage';

export default BookPage;
