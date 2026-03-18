import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { StoryTemplate, StoryPage } from '@magic-bedtime/shared';
import {
  listAdminTemplates, createAdminTemplate,
  updateAdminTemplate, deleteAdminTemplate, getAdminTemplate,
} from '@/api/admin/storyTemplates';
import { deleteAdminPage, reorderAdminPages } from '@/api/admin/pages';
import { listAdminCharacters } from '@/api/admin/characters';
import { listAdminDestinations } from '@/api/admin/destinations';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import ConfirmDialog from './shared/ConfirmDialog';
import PageEditor from './PageEditor';

const QK = ['admin', 'templates'] as const;

export default function StoryTemplateEditor() {
  const qc = useQueryClient();
  const { data: templates = [], isLoading } = useQuery({ queryKey: QK, queryFn: listAdminTemplates });

  const [selected, setSelected] = useState<StoryTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [deleteTemplate, setDeleteTemplate] = useState<StoryTemplate | null>(null);
  const [editPage, setEditPage] = useState<StoryPage | 'new' | null>(null);
  const [deletePage, setDeletePageTarget] = useState<StoryPage | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Full template with pages
  const { data: fullTemplate } = useQuery({
    queryKey: ['admin', 'template', selected?.id],
    queryFn: () => getAdminTemplate(selected!.id),
    enabled: !!selected?.id && !isNew,
  });

  const { data: characters = [] } = useQuery({ queryKey: ['admin', 'characters'], queryFn: listAdminCharacters });
  const { data: destinations = [] } = useQuery({ queryKey: ['admin', 'destinations'], queryFn: listAdminDestinations });

  const pages = (fullTemplate?.pages ?? []).slice().sort((a, b) => a.page_number - b.page_number);

  function openNew() {
    setFormTitle(''); setFormActive(true);
    setIsNew(true); setSelected(null); setSaveError(null);
  }

  function openEdit(t: StoryTemplate) {
    setFormTitle(t.title); setFormActive(t.is_active);
    setIsNew(false); setSelected(t); setSaveError(null);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!formTitle) throw new Error('Title is required');
      if (isNew) return createAdminTemplate({ title: formTitle, is_active: formActive });
      return updateAdminTemplate(selected!.id, { title: formTitle, is_active: formActive });
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: QK });
      setIsNew(false); setSelected(saved as StoryTemplate);
    },
    onError: (err) => setSaveError((err as Error).message),
  });

  const deleteTemplateMutation = useMutation({
    mutationFn: () => deleteAdminTemplate(deleteTemplate!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: QK });
      setDeleteTemplate(null);
      if (selected?.id === deleteTemplate?.id) setSelected(null);
    },
  });

  const deletePageMutation = useMutation({
    mutationFn: () => deleteAdminPage(selected!.id, deletePage!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'template', selected!.id] });
      setDeletePageTarget(null);
    },
  });

  // Drag-to-reorder pages
  function onDragStart(pageId: string) { setDraggingId(pageId); }
  function onDragOver(e: React.DragEvent, targetId: string) {
    e.preventDefault();
    if (!draggingId || draggingId === targetId) return;
    const fromIdx = pages.findIndex((p) => p.id === draggingId);
    const toIdx   = pages.findIndex((p) => p.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const reordered = [...pages];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    const order = reordered.map((p, i) => ({ id: p.id, page_number: i + 1 }));
    reorderAdminPages(selected!.id, order).then(() => {
      qc.invalidateQueries({ queryKey: ['admin', 'template', selected!.id] });
    });
  }

  return (
    <div className="flex gap-6">
      {/* Template list */}
      <div className="w-64 shrink-0">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-semibold text-gray-800">Templates</h1>
          <AdminButton size="sm" onClick={openNew}>+ New</AdminButton>
        </div>
        {isLoading ? <p className="text-sm text-gray-400">Loading…</p> : (
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
            {templates.map((t) => (
              <div
                key={t.id}
                onClick={() => openEdit(t)}
                className={`flex items-center justify-between px-3 py-2.5 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50
                  ${selected?.id === t.id ? 'bg-primary-50' : ''}`}
              >
                <div>
                  <p className="text-sm font-medium text-gray-800">{t.title}</p>
                  <p className="text-xs text-gray-400">{t.pages?.length ?? 0} pages</p>
                </div>
                <span className={`text-xs px-1.5 py-0.5 rounded-full ${t.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                  {t.is_active ? '●' : '○'}
                </span>
              </div>
            ))}
            {templates.length === 0 && <p className="text-sm text-gray-400 p-3">No templates yet.</p>}
          </div>
        )}
      </div>

      {/* Detail */}
      {(selected || isNew) && (
        <div className="flex-1 bg-white rounded-lg border border-gray-200 p-6 flex flex-col gap-5 overflow-auto">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-gray-800">{isNew ? 'New Template' : 'Edit Template'}</h2>
            {!isNew && <AdminButton size="sm" variant="danger" onClick={() => setDeleteTemplate(selected!)}>Delete</AdminButton>}
          </div>

          <div className="flex gap-4 items-end">
            <AdminInput label="Title" value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className="flex-1" />
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer pb-2">
              <input type="checkbox" checked={formActive} onChange={(e) => setFormActive(e.target.checked)} />
              Active
            </label>
          </div>
          {saveError && <p className="text-sm text-red-500">{saveError}</p>}
          <AdminButton loading={saveMutation.isPending} className="self-start" onClick={() => saveMutation.mutate()}>
            {isNew ? 'Create Template' : 'Save Changes'}
          </AdminButton>

          {!isNew && selected && (
            <>
              <hr className="border-gray-200" />
              <div className="flex items-center justify-between">
                <span className="font-medium text-gray-700 text-sm">Pages</span>
                <AdminButton size="sm" onClick={() => setEditPage('new')}>+ New Page</AdminButton>
              </div>
              <div className="border border-gray-200 rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      {['#','Narrative','Pose','Specificity','Actions'].map((h) => (
                        <th key={h} className="text-left px-3 py-2 text-xs font-medium text-gray-500 uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {pages.map((p) => (
                      <tr
                        key={p.id}
                        draggable
                        onDragStart={() => onDragStart(p.id)}
                        onDragOver={(e) => onDragOver(e, p.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className={`hover:bg-gray-50 cursor-grab ${draggingId === p.id ? 'opacity-50' : ''}`}
                      >
                        <td className="px-3 py-2 text-gray-500">{p.page_number}</td>
                        <td className="px-3 py-2 text-gray-700 max-w-[200px] truncate">{p.narrative_template.slice(0, 60)}…</td>
                        <td className="px-3 py-2 text-gray-500 capitalize">{p.character_pose}</td>
                        <td className="px-3 py-2 text-gray-400 text-xs">
                          {[p.applies_to_gender, p.applies_to_character_id && 'char', p.applies_to_destination_id && 'dest'].filter(Boolean).join(', ') || 'Any'}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex gap-2">
                            <AdminButton size="sm" variant="ghost" onClick={() => setEditPage(p)}>Edit</AdminButton>
                            <AdminButton size="sm" variant="danger" onClick={() => setDeletePageTarget(p)}>Del</AdminButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {pages.length === 0 && <p className="text-sm text-gray-400 p-4">No pages yet.</p>}
              </div>
            </>
          )}
        </div>
      )}

      {deleteTemplate && (
        <ConfirmDialog
          title="Delete Template"
          message={`Delete "${deleteTemplate.title}" and all its pages?`}
          onConfirm={() => deleteTemplateMutation.mutate()}
          onCancel={() => setDeleteTemplate(null)}
          loading={deleteTemplateMutation.isPending}
        />
      )}

      {deletePage && (
        <ConfirmDialog
          title="Delete Page"
          message={`Delete page ${deletePage.page_number}?`}
          onConfirm={() => deletePageMutation.mutate()}
          onCancel={() => setDeletePageTarget(null)}
          loading={deletePageMutation.isPending}
        />
      )}

      {editPage && selected && (
        <PageEditor
          template={selected}
          page={editPage === 'new' ? null : editPage}
          characters={characters}
          destinations={destinations}
          onClose={() => setEditPage(null)}
        />
      )}
    </div>
  );
}
