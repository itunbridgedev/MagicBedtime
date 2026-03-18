/**
 * PlayerCharacterEditor — manage the 4 fixed player character rows:
 * boy-human, boy-creature, girl-human, girl-creature.
 * Reuses the same CharacterEditor layout (poses, face voids, color management).
 */
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Character } from '@magic-bedtime/shared';
import { listAdminCharacters, updateAdminCharacter } from '@/api/admin/characters';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import PoseTabEditor from './PoseTabEditor';

const QK = ['admin', 'characters'] as const;

const PLAYER_LABELS: Record<string, string> = {
  boy: 'Boy',
  girl: 'Girl',
};

interface FormState {
  name: string;
  is_active: boolean;
  sort_order: number;
}

export default function PlayerCharacterEditor() {
  const qc = useQueryClient();
  const { data: allCharacters = [], isLoading } = useQuery({ queryKey: QK, queryFn: listAdminCharacters });

  // Filter to only player characters (those with player_gender set), one per gender
  const playerCharacters = (['boy', 'girl'] as const)
    .map((gender) =>
      allCharacters
        .filter((c) => c.player_gender === gender)
        .sort((a, b) => a.sort_order - b.sort_order)[0]
    )
    .filter((c): c is typeof c & object => c != null);

  const [selected, setSelected] = useState<Character | null>(null);
  const [form, setForm] = useState<FormState>({ name: '', is_active: true, sort_order: 0 });
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Keep selected in sync with fresh data
  useEffect(() => {
    if (selected) {
      const fresh = playerCharacters.find((c) => c.id === selected.id);
      if (fresh && fresh !== selected) setSelected(fresh);
    }
  }, [allCharacters]);

  function openEdit(c: Character) {
    setForm({ name: c.name, is_active: c.is_active, sort_order: c.sort_order });
    setSelected(c);
    setSaveError(null);
    setSaveSuccess(false);
  }

  const saveMutation = useMutation({
    mutationFn: () => updateAdminCharacter(selected!.id, form),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: QK });
      setSelected(saved);
      setSaveSuccess(true);
      setSaveError(null);
      setTimeout(() => setSaveSuccess(false), 2000);
    },
    onError: (err) => setSaveError((err as Error).message),
  });

  function playerLabel(c: Character): string {
    return PLAYER_LABELS[c.player_gender ?? ''] ?? c.name;
  }

  return (
    <div className="flex gap-6">
      {/* ── Player character list ── */}
      <div className="w-64 shrink-0">
        <div className="mb-3">
          <h1 className="text-lg font-semibold text-gray-800">Player Characters</h1>
          <p className="text-xs text-gray-400 mt-1">
            The 4 built-in player characters (Boy/Girl × Human/Creature).
            Edit poses and face voids here.
          </p>
        </div>

        {isLoading ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : (
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {playerCharacters.map((c) => (
              <div
                key={c.id}
                className={`flex items-center justify-between px-3 py-2.5 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors
                  ${selected?.id === c.id ? 'bg-primary-50' : ''}`}
                onClick={() => openEdit(c)}
              >
                <div>
                  <p className="text-sm font-medium text-gray-800">{playerLabel(c)}</p>
                  <p className="text-xs text-gray-400">{c.poses?.length ?? 0} poses</p>
                </div>
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${c.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                  {c.is_active ? '●' : '○'}
                </span>
              </div>
            ))}
            {playerCharacters.length === 0 && (
              <p className="text-sm text-gray-400 p-3">
                No player characters found. Run <code>npm run db:migrate</code> to create them.
              </p>
            )}
          </div>
        )}
      </div>

      {/* ── Detail panel ── */}
      {selected && (
        <div className="flex-1 bg-white rounded-lg border border-gray-200 p-6 flex flex-col gap-6 overflow-auto">
          <div>
            <h2 className="font-semibold text-gray-800">{playerLabel(selected)}</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Gender: <strong>{selected.player_gender}</strong>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <AdminInput
              label="Internal Name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
            <AdminInput
              label="Sort Order"
              type="number"
              value={form.sort_order}
              onChange={(e) => setForm((f) => ({ ...f, sort_order: +e.target.value }))}
            />
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
            />
            Active
          </label>

          {saveError && <p className="text-sm text-red-500">{saveError}</p>}
          {saveSuccess && <p className="text-sm text-green-600">Saved.</p>}

          <div className="flex gap-3">
            <AdminButton loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              Save Changes
            </AdminButton>
          </div>

          <hr className="border-gray-200" />
          <PoseTabEditor key={selected.id} character={selected} />
        </div>
      )}
    </div>
  );
}
