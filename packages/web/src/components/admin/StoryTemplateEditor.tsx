import { useState, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { StoryTemplate, StoryPage } from '@magic-bedtime/shared';
import {
  listAdminTemplates, createAdminTemplate,
  updateAdminTemplate, deleteAdminTemplate, getAdminTemplate,
} from '@/api/admin/storyTemplates';
import { deleteAdminPage, reorderAdminPages, updateAdminPage } from '@/api/admin/pages';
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
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);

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

  async function movePage(pageId: string, direction: 'up' | 'down') {
    const idx = pages.findIndex((p) => p.id === pageId);
    if (direction === 'up' && idx === 0) return;
    if (direction === 'down' && idx === pages.length - 1) return;
    const swap = direction === 'up' ? idx - 1 : idx + 1;
    const order = pages.map((p, i) => {
      if (i === idx)   return { id: p.id, page_number: pages[swap].page_number };
      if (i === swap)  return { id: p.id, page_number: pages[idx].page_number };
      return { id: p.id, page_number: p.page_number };
    });
    await reorderAdminPages(selected!.id, order);
    qc.invalidateQueries({ queryKey: ['admin', 'template', selected!.id] });
  }

  function startRename(p: StoryPage) {
    setRenamingId(p.id);
    setRenameValue(p.name ?? '');
    setTimeout(() => renameInputRef.current?.select(), 0);
  }

  async function commitRename(p: StoryPage) {
    setRenamingId(null);
    const newName = renameValue.trim() || null;
    if (newName === (p.name ?? null)) return;
    await updateAdminPage(selected!.id, p.id, { name: newName });
    qc.invalidateQueries({ queryKey: ['admin', 'template', selected!.id] });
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
                      {['#','Name / Narrative','Pose','Specificity','Actions'].map((h) => (
                        <th key={h} className="text-left px-3 py-2 text-xs font-medium text-gray-500 uppercase">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {pages.map((p, idx) => (
                      <tr key={p.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-500">
                          <div className="flex flex-col gap-0.5">
                            <button
                              disabled={idx === 0}
                              onClick={() => movePage(p.id, 'up')}
                              className="text-gray-400 hover:text-gray-600 disabled:opacity-20 leading-none text-xs"
                            >▲</button>
                            <span className="text-center">{p.page_number}</span>
                            <button
                              disabled={idx === pages.length - 1}
                              onClick={() => movePage(p.id, 'down')}
                              className="text-gray-400 hover:text-gray-600 disabled:opacity-20 leading-none text-xs"
                            >▼</button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-gray-700 max-w-[180px]">
                          {renamingId === p.id ? (
                            <input
                              ref={renameInputRef}
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onBlur={() => commitRename(p)}
                              onKeyDown={(e) => { if (e.key === 'Enter') commitRename(p); if (e.key === 'Escape') setRenamingId(null); }}
                              className="w-full border border-primary-300 rounded px-1.5 py-0.5 text-sm focus:outline-none"
                            />
                          ) : (
                            <span
                              onClick={() => startRename(p)}
                              className="cursor-pointer hover:text-primary-600 truncate block"
                              title="Click to rename"
                            >
                              {p.name ?? <span className="text-gray-400 italic">Page {p.page_number}</span>}
                            </span>
                          )}
                          <p className="text-xs text-gray-400 truncate mt-0.5">{p.narrative_template.slice(0, 50)}…</p>
                        </td>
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
