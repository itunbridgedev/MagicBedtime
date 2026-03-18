import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Destination } from '@magic-bedtime/shared';
import {
  listAdminDestinations, createAdminDestination,
  updateAdminDestination, deleteAdminDestination,
} from '@/api/admin/destinations';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import ImageUploadField from './shared/ImageUploadField';
import ConfirmDialog from './shared/ConfirmDialog';

const QK = ['admin', 'destinations'] as const;

interface FormState {
  name: string;
  is_active: boolean;
  sort_order: number;
  preview_svg_url: string;
}

const EMPTY: FormState = { name: '', is_active: true, sort_order: 0, preview_svg_url: '' };

export default function DestinationEditor() {
  const qc = useQueryClient();
  const { data: destinations = [], isLoading } = useQuery({ queryKey: QK, queryFn: listAdminDestinations });

  const [editing, setEditing] = useState<Destination | 'new' | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [deleteTarget, setDeleteTarget] = useState<Destination | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  function openNew() { setForm(EMPTY); setEditing('new'); setSaveError(null); }
  function openEdit(d: Destination) {
    setForm({ name: d.name, is_active: d.is_active, sort_order: d.sort_order, preview_svg_url: d.preview_svg_url ?? '' });
    setEditing(d);
    setSaveError(null);
  }
  function closeForm() { setEditing(null); }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = { ...form, preview_svg_url: form.preview_svg_url || null };
      if (editing === 'new') return createAdminDestination(payload);
      return updateAdminDestination((editing as Destination).id, payload);
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: QK }); closeForm(); },
    onError: (err) => setSaveError((err as Error).message),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteAdminDestination(deleteTarget!.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: QK }); setDeleteTarget(null); },
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-lg font-semibold text-gray-800">Destinations</h1>
        <AdminButton onClick={openNew}>+ New Destination</AdminButton>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                {['Name','Active','Sort','Preview','Actions'].map(h => (
                  <th key={h} className="text-left px-4 py-2.5 text-xs font-medium text-gray-500 uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {destinations.map((d) => (
                <tr key={d.id} className="hover:bg-gray-50">
                  <td className="px-4 py-2.5 font-medium text-gray-800">{d.name}</td>
                  <td className="px-4 py-2.5">
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${d.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {d.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-gray-500">{d.sort_order}</td>
                  <td className="px-4 py-2.5">
                    {d.preview_svg_url && !d.preview_svg_url.includes('placeholder') ? (
                      <img src={d.preview_svg_url} className="w-8 h-8 object-contain" alt="" />
                    ) : <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-2">
                      <AdminButton size="sm" variant="ghost" onClick={() => openEdit(d)}>Edit</AdminButton>
                      <AdminButton size="sm" variant="danger" onClick={() => setDeleteTarget(d)}>Delete</AdminButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {destinations.length === 0 && <p className="text-sm text-gray-400 px-4 py-6">No destinations yet.</p>}
        </div>
      )}

      {/* Edit / Create drawer */}
      {editing && (
        <div className="fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/30" onClick={closeForm} />
          <div className="relative ml-auto w-full max-w-md bg-white h-full shadow-xl flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="font-semibold text-gray-800">{editing === 'new' ? 'New Destination' : 'Edit Destination'}</h2>
              <button onClick={closeForm} className="text-gray-400 hover:text-gray-600 min-h-0 text-lg">×</button>
            </div>
            <div className="flex-1 overflow-auto px-6 py-5 flex flex-col gap-4">
              <AdminInput label="Name" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} />
              <AdminInput label="Sort Order" type="number" value={form.sort_order} onChange={(e) => setForm(f => ({ ...f, sort_order: +e.target.value }))} />
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                Active
              </label>
              <ImageUploadField label="Preview Image" value={form.preview_svg_url} onChange={(url) => setForm(f => ({ ...f, preview_svg_url: url }))} />
              {saveError && <p className="text-sm text-red-500">{saveError}</p>}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3">
              <AdminButton variant="secondary" onClick={closeForm}>Cancel</AdminButton>
              <AdminButton loading={saveMutation.isPending} onClick={() => saveMutation.mutate()}>Save</AdminButton>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete Destination"
          message={`Delete "${deleteTarget.name}"? This cannot be undone.`}
          onConfirm={() => deleteMutation.mutate()}
          onCancel={() => setDeleteTarget(null)}
          loading={deleteMutation.isPending}
        />
      )}
    </div>
  );
}
