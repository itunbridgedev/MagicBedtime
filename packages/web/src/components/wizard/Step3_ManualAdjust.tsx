import { useRef, useState, useCallback } from 'react';
import { useDrag, usePinch } from '@use-gesture/react';
import { useWizardStore } from '@/store/wizardStore';
import { adjustFacePhoto } from '@/api/uploads';
import Button from '@/components/ui/Button';
import type { Character } from '@magic-bedtime/shared';

interface ManualAdjustProps {
  character:     Character | null;
  photoUrl:      string;
  onClose:       () => void;
}

export default function Step3_ManualAdjust({
  character,
  photoUrl,
  onClose,
}: ManualAdjustProps) {
  const { manualOffset, setManualOffset, uploadId } = useWizardStore();

  // Local offset state so we don't mutate store until "Done"
  const [offset, setOffset] = useState({
    dx:    manualOffset.dx,
    dy:    manualOffset.dy,
    scale: manualOffset.scale,
  });

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Container ref for gesture binding
  const containerRef = useRef<HTMLDivElement>(null);

  // ── Drag gesture ────────────────────────────────────────────────────────
  const bindDrag = useDrag(
    ({ offset: [ox, oy] }) => {
      setOffset((prev) => ({ ...prev, dx: ox, dy: oy }));
    },
    {
      from: () => [offset.dx, offset.dy],
    },
  );

  // ── Pinch gesture ───────────────────────────────────────────────────────
  const bindPinch = usePinch(
    ({ offset: [scale] }) => {
      // Clamp scale between 0.5× and 3×
      const clamped = Math.min(3, Math.max(0.5, scale));
      setOffset((prev) => ({ ...prev, scale: clamped }));
    },
    {
      scaleBounds: { min: 0.5, max: 3 },
      rubberband:  true,
    },
  );

  // ── Get character overlay SVG ───────────────────────────────────────────
  const standingPose = character?.poses?.find((p) => p.pose === 'standing') ?? character?.poses?.[0];
  const overlayUrl   = standingPose?.frame1_svg_url;
  const hasOverlay   = overlayUrl && !overlayUrl.startsWith('placeholder');

  // ── Save handler ────────────────────────────────────────────────────────
  const handleDone = useCallback(async () => {
    setManualOffset(offset);

    if (uploadId) {
      setSaving(true);
      setSaveError(null);
      try {
        await adjustFacePhoto(uploadId, offset);
      } catch (err) {
        setSaveError((err as Error)?.message ?? 'Failed to save adjustment.');
        setSaving(false);
        return;
      }
      setSaving(false);
    }

    onClose();
  }, [offset, setManualOffset, uploadId, onClose]);

  const handleCancel = useCallback(() => {
    onClose();
  }, [onClose]);

  return (
    /* Full-screen modal overlay */
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal
      aria-label="Adjust face position"
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between px-4 pt-safe-top py-4 text-white">
        <button
          onClick={handleCancel}
          className="text-white/70 hover:text-white transition-colors font-semibold"
        >
          Cancel
        </button>
        <h2 className="font-display text-2xl text-white">Adjust Face</h2>
        <Button size="sm" onClick={handleDone} loading={saving}>
          Done
        </Button>
      </div>

      {/* Instruction */}
      <p className="text-center text-white/60 text-sm pb-2 px-4">
        Drag to move · Pinch to zoom
      </p>

      {/* Canvas area */}
      <div
        ref={containerRef}
        className="flex-1 relative overflow-hidden flex items-center justify-center touch-pan-none"
        style={{ touchAction: 'none' }}
        {...bindDrag()}
        {...bindPinch()}
      >
        {/* ── Photo (movable) ── */}
        <img
          src={photoUrl}
          alt="Your photo"
          draggable={false}
          style={{
            position:  'absolute',
            inset:     0,
            width:     '100%',
            height:    '100%',
            objectFit: 'cover',
            transform: `translate(${offset.dx}px, ${offset.dy}px) scale(${offset.scale})`,
            transformOrigin: 'center center',
            userSelect: 'none',
          }}
        />

        {/* ── Character overlay (fixed, 50% opacity) ── */}
        {hasOverlay ? (
          <img
            src={overlayUrl}
            alt="Character overlay"
            draggable={false}
            style={{
              position:  'absolute',
              inset:     0,
              width:     '100%',
              height:    '100%',
              objectFit: 'contain',
              opacity:   0.7,
              pointerEvents: 'none',
              userSelect: 'none',
            }}
          />
        ) : (
          /* Placeholder face-void guide circle */
          <div
            style={{
              position:     'absolute',
              left:         '50%',
              top:          '25%',
              transform:    'translateX(-50%)',
              width:        '45%',
              paddingBottom:'45%',
              border:       '3px dashed rgba(255,255,255,0.7)',
              borderRadius: '50%',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Crosshair guide */}
        <div
          aria-hidden
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `
              linear-gradient(to right, transparent calc(50% - 0.5px), rgba(255,255,255,0.2) calc(50% - 0.5px), rgba(255,255,255,0.2) calc(50% + 0.5px), transparent calc(50% + 0.5px)),
              linear-gradient(to bottom, transparent calc(50% - 0.5px), rgba(255,255,255,0.2) calc(50% - 0.5px), rgba(255,255,255,0.2) calc(50% + 0.5px), transparent calc(50% + 0.5px))
            `,
          }}
        />
      </div>

      {/* Error */}
      {saveError && (
        <p className="text-red-400 text-center text-sm py-2 px-4">{saveError}</p>
      )}

      {/* Scale indicator */}
      <div className="shrink-0 flex justify-center py-3 text-white/50 text-sm">
        Scale: {(offset.scale * 100).toFixed(0)}%
      </div>
    </div>
  );
}
