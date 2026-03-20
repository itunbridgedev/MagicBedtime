import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { StoryPage, StoryTemplate, Character, Destination, AnimationPath } from '@magic-bedtime/shared';
import type { CreateStoryPageInput } from '@magic-bedtime/shared';
import { createAdminPage, updateAdminPage } from '@/api/admin/pages';
import AdminButton from './shared/AdminButton';
import { AdminInput, AdminTextarea, AdminSelect } from './shared/AdminInput';
import SvgUploadField from './shared/SvgUploadField';
import PathDrawingCanvas from './PathDrawingCanvas';

const POSES = ['standing', 'walking', 'flying', 'swimming', 'dancing'] as const;

interface PageEditorProps {
  template: StoryTemplate;
  page: StoryPage | null; // null = new
  characters: Character[];
  destinations: Destination[];
  onClose: () => void;
}

type FormState = Omit<CreateStoryPageInput, 'animation_path'> & { animation_path: AnimationPath | null };

function defaultForm(page: StoryPage | null, pageCount: number): FormState {
  return {
    page_number:              page?.page_number           ?? pageCount + 1,
    name:                     page?.name                  ?? null,
    background_svg_url:       page?.background_svg_url    ?? '',
    overlay_svg_url:          page?.overlay_svg_url       ?? null,
    narrative_template:       page?.narrative_template    ?? '',
    character_pose:           page?.character_pose        ?? 'walking',
    animation_path:           page?.animation_path        ?? null,
    applies_to_gender:        page?.applies_to_gender     ?? null,
    applies_to_character_id:  page?.applies_to_character_id ?? null,
    applies_to_destination_id:page?.applies_to_destination_id ?? null,
  };
}

export default function PageEditor({ template, page, characters, destinations, onClose }: PageEditorProps) {
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>(() => defaultForm(page, template.pages?.length ?? 0));
  const [error, setError] = useState<string | null>(null);
  const [showPathCanvas, setShowPathCanvas] = useState(false);

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!form.background_svg_url) throw new Error('Background SVG is required');
      if (!form.narrative_template) throw new Error('Narrative template is required');
      const payload = { ...form, overlay_svg_url: form.overlay_svg_url || null };
      if (page) return updateAdminPage(template.id, page.id, payload);
      return createAdminPage(template.id, payload as CreateStoryPageInput);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'template', template.id] });
      qc.invalidateQueries({ queryKey: ['admin', 'pages', template.id] });
      onClose();
    },
    onError: (err) => setError((err as Error).message),
  });

  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="fixed inset-0 bg-black/30" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-xl bg-white h-full shadow-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between shrink-0">
          <h2 className="font-semibold text-gray-800">{page ? `Edit Page ${page.page_number}` : 'New Page'}</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl min-h-0">×</button>
        </div>

        <div className="flex-1 overflow-auto px-6 py-5 flex flex-col gap-5">
          <AdminInput label="Page Name (optional)" value={form.name ?? ''}
            onChange={(e) => set('name', e.target.value || null)}
            placeholder="e.g. Intro, Forest scene…" />

          <div className="grid grid-cols-2 gap-4">
            <AdminInput label="Page Number" type="number" value={form.page_number}
              onChange={(e) => set('page_number', +e.target.value)} />
            <AdminSelect label="Character Pose" value={form.character_pose}
              onChange={(e) => set('character_pose', e.target.value as typeof form.character_pose)}>
              {POSES.map((p) => <option key={p} value={p}>{p}</option>)}
            </AdminSelect>
          </div>

          <SvgUploadField label="Background SVG" value={form.background_svg_url}
            onChange={(url) => set('background_svg_url', url)} />
          <SvgUploadField label="Overlay SVG (optional)" value={form.overlay_svg_url ?? ''}
            onChange={(url) => set('overlay_svg_url', url || null)} />

          <AdminTextarea
            label="Narrative Template"
            value={form.narrative_template}
            onChange={(e) => set('narrative_template', e.target.value)}
            rows={4}
          />
          <p className="text-xs text-gray-400 -mt-3">
            Variables: <code>{'{{childName}}'}</code> <code>{'{{characterName}}'}</code> <code>{'{{destinationName}}'}</code> <code>{'{{pronoun}}'}</code> <code>{'{{possessivePronoun}}'}</code>
          </p>

          {/* Animation path */}
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium text-gray-600 uppercase tracking-wide">Animation Path</span>
            {form.animation_path ? (
              <div className="flex items-center gap-3 bg-gray-50 rounded-md p-3">
                <p className="text-xs font-mono text-gray-500 flex-1 truncate">{form.animation_path.d}</p>
                <AdminButton size="sm" variant="secondary" onClick={() => setShowPathCanvas(true)}>Edit</AdminButton>
                <AdminButton size="sm" variant="danger" onClick={() => set('animation_path', null)}>Clear</AdminButton>
              </div>
            ) : (
              <AdminButton variant="secondary" size="sm" className="self-start" onClick={() => setShowPathCanvas(true)}>
                + Draw Path
              </AdminButton>
            )}
          </div>

          {/* Specificity */}
          <div className="border-t border-gray-100 pt-4 flex flex-col gap-3">
            <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">Specificity (optional)</span>
            <AdminSelect label="Gender" value={form.applies_to_gender ?? ''}
              onChange={(e) => set('applies_to_gender', e.target.value as 'boy' | 'girl' | null || null)}>
              <option value="">Any</option>
              <option value="boy">Boy</option>
              <option value="girl">Girl</option>
            </AdminSelect>
            <AdminSelect label="Character" value={form.applies_to_character_id ?? ''}
              onChange={(e) => set('applies_to_character_id', e.target.value || null)}>
              <option value="">Any</option>
              {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </AdminSelect>
            <AdminSelect label="Destination" value={form.applies_to_destination_id ?? ''}
              onChange={(e) => set('applies_to_destination_id', e.target.value || null)}>
              <option value="">Any</option>
              {destinations.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </AdminSelect>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3 shrink-0">
          <AdminButton variant="secondary" onClick={onClose}>Cancel</AdminButton>
          <AdminButton loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>Save Page</AdminButton>
        </div>
      </div>

      {showPathCanvas && (
        <PathDrawingCanvas
          backgroundUrl={form.background_svg_url || null}
          initialPath={form.animation_path}
          onSave={(ap) => { set('animation_path', ap); setShowPathCanvas(false); }}
          onClose={() => setShowPathCanvas(false)}
        />
      )}
    </div>
  );
}
