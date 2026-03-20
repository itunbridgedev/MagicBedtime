import { useState, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Character, CharacterPose, FaceVoid } from '@magic-bedtime/shared';
import type { PoseType } from '@magic-bedtime/shared';
import { createCharacterPose, updateCharacterPose, deleteCharacterPose } from '@/api/admin/characters';
import SvgUploadField from './shared/SvgUploadField';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import ConfirmDialog from './shared/ConfirmDialog';
import FaceVoidEditor from './FaceVoidEditor';
import ColorChangeEditor from './ColorChangeEditor';

const POSES: PoseType[] = ['standing', 'walking', 'flying', 'swimming', 'dancing'];

type FrameSubTab = 'face-void' | 'color-change';

interface PoseTabEditorProps {
  character: Character;
}

interface PoseFormState {
  frame1_svg_url: string;
  frame2_svg_url: string;
  frame_duration_ms: number;
  frame1_face_void: FaceVoid | null;
  frame2_face_void: FaceVoid | null;
  frame1_color_excluded_classes: string[];
  frame2_color_excluded_classes: string[];
}

export default function PoseTabEditor({ character }: PoseTabEditorProps) {
  const qc = useQueryClient();

  const [activeTab,    setActiveTab]    = useState<PoseType>('standing');
  const [frame1SubTab, setFrame1SubTab] = useState<FrameSubTab>('face-void');
  const [frame2SubTab, setFrame2SubTab] = useState<FrameSubTab>('face-void');

  const [formState, setFormState] = useState<Record<PoseType, PoseFormState>>(() => {
    const init = {} as Record<PoseType, PoseFormState>;
    for (const p of POSES) {
      const existing: CharacterPose | undefined = character.poses?.find((cp) => cp.pose === p);
      init[p] = {
        frame1_svg_url:                existing?.frame1_svg_url                ?? '',
        frame2_svg_url:                existing?.frame2_svg_url                ?? '',
        frame_duration_ms:             existing?.frame_duration_ms             ?? 400,
        frame1_face_void:              existing?.frame1_face_void              ?? null,
        frame2_face_void:              existing?.frame2_face_void              ?? null,
        frame1_color_excluded_classes: existing?.frame1_color_excluded_classes ?? [],
        frame2_color_excluded_classes: existing?.frame2_color_excluded_classes ?? [],
      };
    }
    return init;
  });

  const [deleteTarget, setDeleteTarget] = useState<PoseType | null>(null);
  const [errors,       setErrors]       = useState<Partial<Record<PoseType, string>>>({});

  const latestFormState   = useRef(formState);
  const autoSaveTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);

  function getPose(p: PoseType): CharacterPose | undefined {
    return character.poses?.find((cp) => cp.pose === p);
  }

  function setField<K extends keyof PoseFormState>(pose: PoseType, field: K, val: PoseFormState[K]) {
    // When an SVG URL changes, clear the corresponding face void — the old
    // coordinates refer to the old artwork and would produce wrong clipping.
    let poseState = { ...latestFormState.current[pose], [field]: val };
    if (field === 'frame1_svg_url') poseState = { ...poseState, frame1_face_void: null };
    if (field === 'frame2_svg_url') poseState = { ...poseState, frame2_face_void: null };

    const newFormState = { ...latestFormState.current, [pose]: poseState };
    latestFormState.current = newFormState;
    setFormState(newFormState);
    setErrors((e) => ({ ...e, [pose]: undefined }));

    const autoSaveFields = [
      'frame1_svg_url', 'frame2_svg_url',
      'frame1_face_void', 'frame2_face_void',
      'frame1_color_excluded_classes', 'frame2_color_excluded_classes',
    ] as const;

    if ((autoSaveFields as readonly string[]).includes(field)) {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => {
        const f = latestFormState.current[pose];
        if (!getPose(pose)) return; // pose must already exist in DB to patch
        updateCharacterPose(character.id, pose, {
          frame1_svg_url:                f.frame1_svg_url || undefined,
          frame2_svg_url:                f.frame2_svg_url || undefined,
          frame1_face_void:              f.frame1_face_void,
          frame2_face_void:              f.frame2_face_void,
          frame1_color_excluded_classes: f.frame1_color_excluded_classes,
          frame2_color_excluded_classes: f.frame2_color_excluded_classes,
        }).then(() => {
          qc.invalidateQueries({ queryKey: ['admin', 'characters'] });
          qc.invalidateQueries({ queryKey: ['admin', 'character', character.id] });
        }).catch(() => {});
      }, 400);
    }
  }

  const saveMutation = useMutation({
    mutationFn: async (pose: PoseType) => {
      const f = formState[pose];
      if (!f.frame1_svg_url || !f.frame2_svg_url) throw new Error('Both frame URLs are required');
      const existing = getPose(pose);
      if (existing) return updateCharacterPose(character.id, pose, f);
      return createCharacterPose(character.id, { pose, ...f });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'characters'] });
      qc.invalidateQueries({ queryKey: ['admin', 'character', character.id] });
    },
    onError: (err, pose) => setErrors((e) => ({ ...e, [pose]: (err as Error).message })),
  });

  const deleteMutation = useMutation({
    mutationFn: (pose: PoseType) => deleteCharacterPose(character.id, pose),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'characters'] });
      qc.invalidateQueries({ queryKey: ['admin', 'character', character.id] });
      setDeleteTarget(null);
    },
  });

  const f       = formState[activeTab];
  const hasPose = !!getPose(activeTab);

  function SubTabBar({ active, onChange }: { active: FrameSubTab; onChange: (t: FrameSubTab) => void }) {
    return (
      <div className="flex gap-0 border-b border-gray-200 -mx-4 px-4 mb-3">
        {(['face-void', 'color-change'] as FrameSubTab[]).map((t) => (
          <button
            key={t}
            onClick={() => onChange(t)}
            className={`px-3 py-1.5 text-xs font-medium capitalize transition-colors min-h-0
              ${active === t
                ? 'border-b-2 border-primary-600 text-primary-700'
                : 'text-gray-500 hover:text-gray-700'}`}
          >
            {t === 'face-void' ? 'Face Void' : 'Color Change'}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div>
      <span className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-3 block">Poses</span>

      {/* Pose tabs */}
      <div className="flex gap-0 border-b border-gray-200 mb-5">
        {POSES.map((p) => {
          const exists = !!getPose(p);
          return (
            <button
              key={p}
              onClick={() => setActiveTab(p)}
              className={`px-3 py-2 text-sm font-medium capitalize transition-colors min-h-0
                ${activeTab === p ? 'border-b-2 border-primary-600 text-primary-700' : 'text-gray-500 hover:text-gray-700'}
                ${exists ? '' : 'opacity-60'}`}
            >
              {p}
              {exists && <span className="ml-1 text-green-500 text-xs">●</span>}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-6">
        {/* Frame 1 */}
        <div className="flex flex-col gap-3 bg-gray-50 rounded-lg p-4">
          <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Frame 1</span>
          <SvgUploadField
            label="SVG"
            value={f.frame1_svg_url}
            onChange={(url) => setField(activeTab, 'frame1_svg_url', url)}
          />
          <SubTabBar active={frame1SubTab} onChange={setFrame1SubTab} />
          {frame1SubTab === 'face-void' ? (
            <FaceVoidEditor
              key={`f1-fv-${activeTab}`}
              value={f.frame1_face_void}
              svgUrl={f.frame1_svg_url || null}
              onChange={(fv) => setField(activeTab, 'frame1_face_void', fv)}
            />
          ) : (
            <ColorChangeEditor
              key={`f1-cc-${activeTab}`}
              value={f.frame1_color_excluded_classes}
              svgUrl={f.frame1_svg_url || null}
              onChange={(exc) => setField(activeTab, 'frame1_color_excluded_classes', exc)}
            />
          )}
        </div>

        {/* Frame 2 */}
        <div className="flex flex-col gap-3 bg-gray-50 rounded-lg p-4">
          <span className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Frame 2</span>
          <SvgUploadField
            label="SVG"
            value={f.frame2_svg_url}
            onChange={(url) => setField(activeTab, 'frame2_svg_url', url)}
          />
          <SubTabBar active={frame2SubTab} onChange={setFrame2SubTab} />
          {frame2SubTab === 'face-void' ? (
            <FaceVoidEditor
              key={`f2-fv-${activeTab}`}
              value={f.frame2_face_void}
              svgUrl={f.frame2_svg_url || null}
              onChange={(fv) => setField(activeTab, 'frame2_face_void', fv)}
            />
          ) : (
            <ColorChangeEditor
              key={`f2-cc-${activeTab}`}
              value={f.frame2_color_excluded_classes}
              svgUrl={f.frame2_svg_url || null}
              onChange={(exc) => setField(activeTab, 'frame2_color_excluded_classes', exc)}
            />
          )}
        </div>

        <AdminInput
          label="Frame Duration (ms)"
          type="number"
          value={f.frame_duration_ms}
          onChange={(e) => setField(activeTab, 'frame_duration_ms', +e.target.value)}
          className="max-w-[160px]"
        />

        {errors[activeTab] && <p className="text-xs text-red-500">{errors[activeTab]}</p>}

        <div className="flex gap-3">
          <AdminButton
            loading={saveMutation.isPending}
            onClick={() => {
              setErrors((e) => ({ ...e, [activeTab]: undefined }));
              saveMutation.mutate(activeTab);
            }}
          >
            {hasPose ? 'Update Pose' : 'Create Pose'}
          </AdminButton>
          {hasPose && (
            <AdminButton variant="danger" onClick={() => setDeleteTarget(activeTab)}>
              Delete Pose
            </AdminButton>
          )}
        </div>
      </div>

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Pose"
          message={`Delete the "${deleteTarget}" pose for ${character.name}?`}
          onConfirm={() => deleteMutation.mutate(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteMutation.isPending}
        />
      )}
    </div>
  );
}
