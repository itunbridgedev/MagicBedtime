/**
 * StoryEditor — unified Destination + Story Pages editor.
 *
 * Layout:
 *   Left panel: destination metadata (name, cover image) + page list
 *   Right panel: StoryPageArtboard for the selected page
 *
 * Auto-saves page changes 400 ms after the last edit.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Destination, DestinationPage } from '@magic-bedtime/shared';
import {
  listAdminDestinations,
  createAdminDestination,
  updateAdminDestination,
  deleteAdminDestination,
} from '@/api/admin/destinations';
import {
  listDestinationPages,
  createDestinationPage,
  updateDestinationPage,
  deleteDestinationPage,
  reorderDestinationPages,
} from '@/api/admin/destinationPages';
import { listAdminCharacters } from '@/api/admin/characters';
import AdminButton from './shared/AdminButton';
import { AdminInput } from './shared/AdminInput';
import ImageUploadField from './shared/ImageUploadField';
import ConfirmDialog from './shared/ConfirmDialog';
import StoryPageArtboard from './StoryPageArtboard';

const DEST_QK = ['admin', 'destinations'] as const;
const CHARS_QK = ['admin', 'characters'] as const;

// ─── Component ────────────────────────────────────────────────────────────────

export default function StoryEditor() {
  const qc = useQueryClient();

  const { data: destinations = [], isLoading: loadingDest } = useQuery({
    queryKey: DEST_QK,
    queryFn: listAdminDestinations,
  });

  const { data: allCharacters = [] } = useQuery({
    queryKey: CHARS_QK,
    queryFn: listAdminCharacters,
  });

  const [selectedDest, setSelectedDest] = useState<Destination | null>(null);
  const [editingDestForm, setEditingDestForm] = useState<{
    name: string;
    is_active: boolean;
    sort_order: number;
    cover_image_url: string;
    preview_svg_url: string;
  } | null>(null);
  const [destFormOpen, setDestFormOpen] = useState(false);
  const [isNewDest, setIsNewDest] = useState(false);
  const [destSaveError, setDestSaveError] = useState<string | null>(null);
  const [deleteDest, setDeleteDest] = useState<Destination | null>(null);

  // Pages for the selected destination
  const pagesQK = ['admin', 'destinations', selectedDest?.id ?? '', 'pages'] as const;
  const { data: pages = [], isLoading: loadingPages } = useQuery({
    queryKey: pagesQK,
    queryFn: () => listDestinationPages(selectedDest!.id),
    enabled: !!selectedDest,
  });

  const [selectedPage, setSelectedPage] = useState<DestinationPage | null>(null);
  const [localPage, setLocalPage] = useState<DestinationPage | null>(null);
  const [deletePage, setDeletePageTarget] = useState<DestinationPage | null>(null);

  // Keep localPage in sync when selectedPage changes or pages refresh
  useEffect(() => {
    if (!selectedPage) { setLocalPage(null); return; }
    const fresh = pages.find((p) => p.id === selectedPage.id);
    if (fresh) {
      setSelectedPage(fresh);
      setLocalPage(fresh);
    }
  }, [pages]);

  function openPage(p: DestinationPage) {
    setSelectedPage(p);
    setLocalPage(p);
  }

  // ── Auto-save pages ─────────────────────────────────────────────────────────

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [pageSaveError, setPageSaveError] = useState<string | null>(null);

  const pageSaveMutation = useMutation({
    mutationFn: (p: DestinationPage) =>
      updateDestinationPage(selectedDest!.id, p.id, {
        narration_html: p.narrationHtml,
        background_image_url: p.backgroundImageUrl,
        page_characters: p.pageCharacters,
        animation_paths: p.animationPaths,
        text_boxes: p.textBoxes,
      }),
    onSuccess: () => {
      setPageSaveError(null);
      qc.invalidateQueries({ queryKey: pagesQK });
    },
    onError: (err) => setPageSaveError((err as Error).message ?? 'Save failed'),
  });

  const handlePageChange = useCallback(
    (updates: Partial<DestinationPage>) => {
      setLocalPage((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...updates };
        // Schedule auto-save
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
          pageSaveMutation.mutate(next);
        }, 400);
        return next;
      });
    },
    [selectedDest, pageSaveMutation]
  );

  // Flush save on unmount
  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  // ── Destination CRUD ────────────────────────────────────────────────────────

  function openNewDest() {
    setEditingDestForm({ name: '', is_active: true, sort_order: destinations.length, cover_image_url: '', preview_svg_url: '' });
    setIsNewDest(true);
    setDestFormOpen(true);
    setDestSaveError(null);
  }

  function openEditDest(d: Destination) {
    setEditingDestForm({
      name: d.name,
      is_active: d.is_active,
      sort_order: d.sort_order,
      cover_image_url: d.cover_image_url ?? '',
      preview_svg_url: d.preview_svg_url ?? '',
    });
    setIsNewDest(false);
    setDestFormOpen(true);
    setDestSaveError(null);
  }

  const destSaveMutation = useMutation({
    mutationFn: () => {
      const f = editingDestForm!;
      const payload = {
        name: f.name,
        is_active: f.is_active,
        sort_order: f.sort_order,
        preview_svg_url: f.preview_svg_url || null,
        cover_image_url: f.cover_image_url || null,
      };
      if (isNewDest) return createAdminDestination(payload);
      return updateAdminDestination(selectedDest!.id, payload);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: DEST_QK });
      setDestFormOpen(false);
      if (!isNewDest) setSelectedDest(saved);
    },
    onError: (err) => setDestSaveError((err as Error).message),
  });

  const destDeleteMutation = useMutation({
    mutationFn: () => deleteAdminDestination(deleteDest!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DEST_QK });
      setDeleteDest(null);
      if (selectedDest?.id === deleteDest?.id) { setSelectedDest(null); setSelectedPage(null); }
    },
  });

  // ── Page CRUD ───────────────────────────────────────────────────────────────

  const addPageMutation = useMutation({
    mutationFn: () =>
      createDestinationPage(selectedDest!.id, {
        page_order: pages.length + 1,
        narration_html: '',
        page_characters: [],
        animation_paths: [],
        text_boxes: [],
      }),
    onSuccess: (newPage) => {
      qc.invalidateQueries({ queryKey: pagesQK });
      openPage(newPage);
    },
  });

  const deletePageMutation = useMutation({
    mutationFn: () => deleteDestinationPage(selectedDest!.id, deletePage!.id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: pagesQK });
      setDeletePageTarget(null);
      if (selectedPage?.id === deletePage?.id) { setSelectedPage(null); setLocalPage(null); }
    },
  });

  async function movePage(pageId: string, direction: 'up' | 'down') {
    const sorted = [...pages].sort((a, b) => a.pageOrder - b.pageOrder);
    const idx = sorted.findIndex((p) => p.id === pageId);
    if (direction === 'up' && idx === 0) return;
    if (direction === 'down' && idx === sorted.length - 1) return;
    const swap = direction === 'up' ? idx - 1 : idx + 1;
    const order = sorted.map((p, i) => {
      if (i === idx) return { id: p.id, page_order: sorted[swap].pageOrder };
      if (i === swap) return { id: p.id, page_order: sorted[idx].pageOrder };
      return { id: p.id, page_order: p.pageOrder };
    });
    await reorderDestinationPages(selectedDest!.id, order);
    qc.invalidateQueries({ queryKey: pagesQK });
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const sortedPages = [...pages].sort((a, b) => a.pageOrder - b.pageOrder);

  return (
    <div className="flex gap-4 h-full overflow-hidden">
      {/* ── Left panel ── */}
      <div className="w-60 shrink-0 flex flex-col gap-4 overflow-auto">
        {/* Destinations list */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h1 className="text-base font-semibold text-gray-800">Stories</h1>
            <AdminButton size="sm" onClick={openNewDest}>+ New</AdminButton>
          </div>
          {loadingDest ? (
            <p className="text-sm text-gray-400">Loading…</p>
          ) : (
            <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
              {destinations.map((d) => (
                <div
                  key={d.id}
                  className={`flex items-center justify-between px-3 py-2 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors ${selectedDest?.id === d.id ? 'bg-primary-50' : ''}`}
                  onClick={() => { setSelectedDest(d); setSelectedPage(null); setLocalPage(null); }}
                >
                  <span className="text-sm font-medium text-gray-800 truncate">{d.name}</span>
                  <button
                    className="text-gray-400 hover:text-gray-600 text-xs ml-1 shrink-0"
                    onClick={(e) => { e.stopPropagation(); openEditDest(d); setSelectedDest(d); }}
                  >
                    Edit
                  </button>
                </div>
              ))}
              {destinations.length === 0 && <p className="text-sm text-gray-400 p-3">No destinations.</p>}
            </div>
          )}
        </div>

        {/* Pages list */}
        {selectedDest && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-sm font-semibold text-gray-700">Pages</h2>
              <AdminButton size="sm" loading={addPageMutation.isPending} onClick={() => addPageMutation.mutate()}>
                + Add Page
              </AdminButton>
            </div>
            {loadingPages ? (
              <p className="text-xs text-gray-400">Loading…</p>
            ) : (
              <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
                {sortedPages.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1 px-2 py-2 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 transition-colors ${localPage?.id === p.id ? 'bg-primary-50' : ''}`}
                    onClick={() => openPage(p)}
                  >
                    <span className="text-xs text-gray-400 w-5 shrink-0">{p.pageOrder}</span>
                    <span className="text-xs text-gray-700 flex-1 truncate">
                      {p.backgroundImageUrl ? 'Page' : 'Blank page'}
                    </span>
                    <div className="flex gap-0.5 shrink-0">
                      <button
                        className="text-gray-400 hover:text-gray-600 text-xs px-1"
                        onClick={(e) => { e.stopPropagation(); movePage(p.id, 'up'); }}
                        disabled={idx === 0}
                      >↑</button>
                      <button
                        className="text-gray-400 hover:text-gray-600 text-xs px-1"
                        onClick={(e) => { e.stopPropagation(); movePage(p.id, 'down'); }}
                        disabled={idx === sortedPages.length - 1}
                      >↓</button>
                      <button
                        className="text-gray-400 hover:text-red-500 text-xs px-1"
                        onClick={(e) => { e.stopPropagation(); setDeletePageTarget(p); }}
                      >×</button>
                    </div>
                  </div>
                ))}
                {sortedPages.length === 0 && <p className="text-xs text-gray-400 p-3">No pages yet.</p>}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Right panel ── */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {pageSaveError && (
          <div className="shrink-0 bg-red-50 border-b border-red-200 px-4 py-2 text-xs text-red-700 flex items-center justify-between">
            <span>⚠ Auto-save failed: {pageSaveError}</span>
            <button onClick={() => setPageSaveError(null)} className="ml-4 text-red-500 hover:text-red-700">✕</button>
          </div>
        )}
        {pageSaveMutation.isPending && (
          <div className="shrink-0 bg-blue-50 border-b border-blue-100 px-4 py-1 text-xs text-blue-600">Saving…</div>
        )}
        {localPage ? (
          <StoryPageArtboard
            key={localPage.id}
            page={localPage}
            characters={allCharacters}
            onChange={handlePageChange}
          />
        ) : selectedDest ? (
          <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
            Select a page or click "+ Add Page" to start editing.
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
            Select a destination from the left panel.
          </div>
        )}
      </div>

      {/* ── Destination form drawer ── */}
      {destFormOpen && editingDestForm && (
        <div className="fixed inset-0 z-40 flex">
          <div className="fixed inset-0 bg-black/30" onClick={() => setDestFormOpen(false)} />
          <div className="relative ml-auto w-full max-w-md bg-white h-full shadow-xl flex flex-col">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h2 className="font-semibold text-gray-800">
                {isNewDest ? 'New Destination' : 'Edit Destination'}
              </h2>
              <button onClick={() => setDestFormOpen(false)} className="text-gray-400 hover:text-gray-600 min-h-0 text-lg">×</button>
            </div>
            <div className="flex-1 overflow-auto px-6 py-5 flex flex-col gap-4">
              <AdminInput
                label="Name"
                value={editingDestForm.name}
                onChange={(e) => setEditingDestForm((f) => f && ({ ...f, name: e.target.value }))}
              />
              <AdminInput
                label="Sort Order"
                type="number"
                value={editingDestForm.sort_order}
                onChange={(e) => setEditingDestForm((f) => f && ({ ...f, sort_order: +e.target.value }))}
              />
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingDestForm.is_active}
                  onChange={(e) => setEditingDestForm((f) => f && ({ ...f, is_active: e.target.checked }))}
                />
                Active
              </label>
              <ImageUploadField
                label="Cover Image"
                value={editingDestForm.cover_image_url}
                onChange={(url) => setEditingDestForm((f) => f && ({ ...f, cover_image_url: url }))}
              />
              <ImageUploadField
                label="Preview Image (wizard grid)"
                value={editingDestForm.preview_svg_url}
                onChange={(url) => setEditingDestForm((f) => f && ({ ...f, preview_svg_url: url }))}
              />
              {destSaveError && <p className="text-sm text-red-500">{destSaveError}</p>}
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-between">
              {!isNewDest && (
                <AdminButton
                  variant="danger"
                  size="sm"
                  onClick={() => { setDeleteDest(selectedDest); setDestFormOpen(false); }}
                >
                  Delete
                </AdminButton>
              )}
              <div className="flex gap-3 ml-auto">
                <AdminButton variant="secondary" onClick={() => setDestFormOpen(false)}>Cancel</AdminButton>
                <AdminButton loading={destSaveMutation.isPending} onClick={() => destSaveMutation.mutate()}>
                  Save
                </AdminButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm dialogs */}
      {deleteDest && (
        <ConfirmDialog
          title="Delete Destination"
          message={`Delete "${deleteDest.name}" and all its pages? This cannot be undone.`}
          onConfirm={() => destDeleteMutation.mutate()}
          onCancel={() => setDeleteDest(null)}
          loading={destDeleteMutation.isPending}
        />
      )}

      {deletePage && (
        <ConfirmDialog
          title="Delete Page"
          message={`Delete page ${deletePage.pageOrder}? This cannot be undone.`}
          onConfirm={() => deletePageMutation.mutate()}
          onCancel={() => setDeletePageTarget(null)}
          loading={deletePageMutation.isPending}
        />
      )}
    </div>
  );
}
