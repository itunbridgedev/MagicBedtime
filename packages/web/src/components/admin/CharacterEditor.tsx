import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Character } from '@magic-bedtime/shared';
import {
  listAdminCharacters, createAdminCharacter,
  updateAdminCharacter, deleteAdminCharacter,
} from '@/api/admin/characters';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import ConfirmDialog from './shared/ConfirmDialog';
import PoseTabEditor from './PoseTabEditor';

const QK = ['admin', 'characters'] as const;

interface FormState {
  name: string;
  is_active: boolean;
  sort_order: number;
}

export default function CharacterEditor() {
  const qc = useQueryClient();
  const { data: characters = [], isLoading } = useQuery({ queryKey: QK, queryFn: listAdminCharacters });

  const [selected, setSelected] = useState<Character | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<FormState>({ name: '', is_active: true, sort_order: 0 });
  const [deleteTarget, setDeleteTarget] = useState<Character | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Keep `selected` in sync with fresh query data so PoseTabEditor always sees current poses
  useEffect(() => {
    if (selected) {
      const fresh = characters.find(c => c.id === selected.id);
      if (fresh && fresh !== selected) setSelected(fresh);
    }
  }, [characters]);

  function openNew() {
    setForm({ name: '', is_active: true, sort_order: characters.length });
    setIsNew(true);
    setSelected(null);
    setSaveError(null);
  }

  function openEdit(c: Character) {
    setForm({ name: c.name, is_active: c.is_active, sort_order: c.sort_order });
    setSelected(c);
    setIsNew(false);
    setSaveError(null);
  }

  const DEFAULT_FACE_VOID = { x: 112, y: 52, width: 176, height: 176, shape: 'ellipse' as const, rotation: 0 };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (isNew) return createAdminCharacter({ ...form, face_void: DEFAULT_FACE_VOID });
      return updateAdminCharacter(selected!.id, form);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: QK });
      setIsNew(false);
      setSelected(saved);
    },
    onError: (err) => setSaveError((err as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAdminCharacter(deleteTarget!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      setDeleteTarget(null);
      if (selected?.id === deleteTarget?.id) { setSelected(null); setIsNew(false); }
    },
  });

  return (
    <div className="flex gap-6">
      {/* ── Character list ── */}
      <div className="w-64 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-semibold text-gray-800">Characters</h1>
          <AdminButton size="sm" onClick={openNew}>+ New</AdminButton>
        </div>
        {isLoading ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : (
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {characters.map((c) => (
              <div
                key={c.id}
                className={`flex items-center justify-between px-3 py-2.5 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors
                  ${selected?.id === c.id ? 'bg-primary-50' : ''}`}
                onClick={() => openEdit(c)}
              >
                <div>
                  <p className="text-sm font-medium text-gray-800">{c.name}</p>
                  <p className="text-xs text-gray-400">{c.poses?.length ?? 0} poses</p>
                </div>
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                  {c.is_active ? '●' : '○'}
                </span>
              </div>
            ))}
            {characters.length === 0 && <p className="text-sm text-gray-400 p-3">No characters yet.</p>}
          </div>
        )}
      </div>

      {/* ── Detail panel ── */}
      {(selected || isNew) && (
        <div className="flex-1 bg-white rounded-lg border border-gray-200 p-6 flex flex-col gap-6 overflow-auto">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">{isNew ? 'New Character' : selected!.name}</h2>
            {!isNew && (
              <AdminButton size="sm" variant="danger" onClick={() => setDeleteTarget(selected!)}>Delete</AdminButton>
            )}
          </div>

          {/* Basic fields */}
          <div className="grid grid-cols-2 gap-4">
            <AdminInput label="Name" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} />
            <AdminInput label="Sort Order" type="number" value={form.sort_order} onChange={(e) => setForm(f => ({ ...f, sort_order: +e.target.value }))} />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm(f => ({ ...f, is_active: e.target.checked }))} />
            Active
          </label>

          {saveError && <p className="text-sm text-red-500">{saveError}</p>}

          <div className="flex gap-3">
            <AdminButton loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {isNew ? 'Create Character' : 'Save Changes'}
            </AdminButton>
          </div>

          {!isNew && selected && (
            <>
              <hr className="border-gray-200" />
              <PoseTabEditor key={selected.id} character={selected} />
            </>
          )}

        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Character"
          message={`Delete "${deleteTarget.name}" and all its poses?`}
          onConfirm={() => deleteMutation.mutate()}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteMutation.isPending}
        />
      )}
    </div>
  );
}
