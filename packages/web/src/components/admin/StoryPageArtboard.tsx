/**
 * StoryPageArtboard — 1024×768 visual page editor.
 *
 * Text boxes:
 *   - Draw mode: drag on artboard to create
 *   - Single click: select + show move/resize handles
 *   - Double click: enter WYSIWYG inline edit mode; toolbar appears above (or below) the box
 *   - Preview: black 50% opacity background, rounded corners, white text
 */
import { useEffect, useRef, useState } from 'react';
import type {
  DestinationPage,
  PageCharacterPlacement,
  PageTextBox,
  PageAnimationPath,
  Character,
} from '@magic-bedtime/shared';
import { POSE_TYPES } from '@magic-bedtime/shared';
import AdminButton from './shared/AdminButton';
import { AdminSelect } from './shared/AdminInput';
import ImageUploadField from './shared/ImageUploadField';
import PathDrawingCanvas from './PathDrawingCanvas';

const AW = 1024;
const AH = 768;
const HANDLE_SIZE  = 10;  // resize handle diameter, artboard px
const TOOLBAR_H    = 44;  // toolbar height, artboard px
const TOOLBAR_GAP  = 6;   // gap between toolbar and text box, artboard px

interface Props {
  page: DestinationPage;
  characters: Character[];
  onChange: (updates: Partial<DestinationPage>) => void;
}

type Tool = 'select' | 'textbox';
type Handle = 'nw' | 'n' | 'ne' | 'w' | 'e' | 'sw' | 's' | 'se';

interface TbAction {
  type: 'move' | 'resize';
  id: string;
  handle?: Handle;
  startX: number;
  startY: number;
  orig: PageTextBox;
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function applyResize(orig: PageTextBox, handle: Handle, dx: number, dy: number): PageTextBox {
  let { x, y, width, height } = orig;
  switch (handle) {
    case 'nw': x += dx; y += dy; width -= dx; height -= dy; break;
    case 'n':              y += dy;             height -= dy; break;
    case 'ne':             y += dy; width += dx; height -= dy; break;
    case 'w':  x += dx;            width -= dx;              break;
    case 'e':                       width += dx;              break;
    case 'sw': x += dx;            width -= dx; height += dy; break;
    case 's':                                    height += dy; break;
    case 'se':                      width += dx; height += dy; break;
  }
  width  = Math.max(0.04, width);
  height = Math.max(0.02, height);
  x = Math.max(0, Math.min(1 - width,  x));
  y = Math.max(0, Math.min(1 - height, y));
  return { ...orig, x, y, width, height };
}

const HANDLE_POSITIONS: { handle: Handle; cx: number; cy: number; cursor: string }[] = [
  { handle: 'nw', cx: 0,   cy: 0,   cursor: 'nw-resize' },
  { handle: 'n',  cx: 0.5, cy: 0,   cursor: 'n-resize'  },
  { handle: 'ne', cx: 1,   cy: 0,   cursor: 'ne-resize' },
  { handle: 'w',  cx: 0,   cy: 0.5, cursor: 'w-resize'  },
  { handle: 'e',  cx: 1,   cy: 0.5, cursor: 'e-resize'  },
  { handle: 'sw', cx: 0,   cy: 1,   cursor: 'sw-resize' },
  { handle: 's',  cx: 0.5, cy: 1,   cursor: 's-resize'  },
  { handle: 'se', cx: 1,   cy: 1,   cursor: 'se-resize' },
];

const FONT_SIZES = [
  { label: 'Small',   value: '2' },
  { label: 'Normal',  value: '3' },
  { label: 'Large',   value: '5' },
  { label: 'X-Large', value: '7' },
];

// 12-color palette: primary + secondary + black/white + extras, 6 per row
const COLOR_PALETTE = [
  '#000000', '#ffffff', '#EF4444', '#F97316', '#EAB308', '#22C55E',
  '#14B8A6', '#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#F43F5E',
];

export default function StoryPageArtboard({ page, characters, onChange }: Props) {
  const containerRef   = useRef<HTMLDivElement>(null);
  const artboardRef    = useRef<HTMLDivElement>(null);
  const editRef        = useRef<HTMLDivElement>(null);
  const toolbarRef     = useRef<HTMLDivElement>(null);
  const colorBtnRef    = useRef<HTMLButtonElement>(null);
  const colorPickerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [tool,  setTool]  = useState<Tool>('select');

  const [draggingChar,    setDraggingChar]    = useState<string | null>(null);
  const [charDragOffset,  setCharDragOffset]  = useState({ dx: 0, dy: 0 });

  const [selectedTbId, setSelectedTbId] = useState<string | null>(null);
  const [editingTbId,  setEditingTbId]  = useState<string | null>(null);
  const [tbAction,     setTbAction]     = useState<TbAction | null>(null);
  const [drawStart,    setDrawStart]    = useState<{ x: number; y: number } | null>(null);
  const [drawRect,     setDrawRect]     = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  const [pathTarget, setPathTarget] = useState<string | null>(null);

  // Color picker state
  const [selectedColor,   setSelectedColor]   = useState('#ffffff');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  // Close color picker on outside click
  useEffect(() => {
    if (!colorPickerOpen) return;
    const close = (e: MouseEvent) => {
      if (
        !colorBtnRef.current?.contains(e.target as Node) &&
        !colorPickerRef.current?.contains(e.target as Node)
      ) {
        setColorPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [colorPickerOpen]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = el;
      setScale(Math.min(clientWidth / AW, clientHeight / AH, 1));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Load HTML into contenteditable and focus when entering edit mode
  useEffect(() => {
    if (!editingTbId || !editRef.current) return;
    const tb = page.textBoxes.find((t) => t.id === editingTbId);
    editRef.current.innerHTML = tb?.text ?? '';
    editRef.current.focus();
    const range = document.createRange();
    range.selectNodeContents(editRef.current);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingTbId]);

  // ── Coordinate helpers ──────────────────────────────────────────────────────

  function artboardCoords(e: React.MouseEvent): { x: number; y: number } {
    const rect = artboardRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / scale / AW,
      y: (e.clientY - rect.top)  / scale / AH,
    };
  }

  // ── Artboard mouse handlers ─────────────────────────────────────────────────

  function onArtboardMouseDown(e: React.MouseEvent) {
    if (tool !== 'textbox') return;
    e.preventDefault();
    const pt = artboardCoords(e);
    setDrawStart(pt);
    setDrawRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function onArtboardMouseMove(e: React.MouseEvent) {
    const pt = artboardCoords(e);

    if (tool === 'textbox' && drawStart) {
      setDrawRect({
        x: Math.min(drawStart.x, pt.x),
        y: Math.min(drawStart.y, pt.y),
        w: Math.abs(pt.x - drawStart.x),
        h: Math.abs(pt.y - drawStart.y),
      });
      return;
    }

    if (tbAction) {
      const dx = pt.x - tbAction.startX;
      const dy = pt.y - tbAction.startY;
      const updated: PageTextBox = tbAction.type === 'move'
        ? { ...tbAction.orig, x: Math.max(0, Math.min(1 - tbAction.orig.width, tbAction.orig.x + dx)), y: Math.max(0, Math.min(1 - tbAction.orig.height, tbAction.orig.y + dy)) }
        : applyResize(tbAction.orig, tbAction.handle!, dx, dy);
      onChange({ textBoxes: page.textBoxes.map((tb) => tb.id === tbAction.id ? updated : tb) });
      return;
    }

    if (draggingChar) {
      onChange({
        pageCharacters: page.pageCharacters.map((pc) =>
          pc.characterId === draggingChar
            ? { ...pc, x: Math.max(0, Math.min(1, pt.x - charDragOffset.dx)), y: Math.max(0, Math.min(1, pt.y - charDragOffset.dy)) }
            : pc
        ),
      });
    }
  }

  function onArtboardMouseUp(e: React.MouseEvent) {
    if (tool === 'textbox' && drawRect && drawRect.w > 0.02 && drawRect.h > 0.01) {
      const newBox: PageTextBox = { id: uid(), x: drawRect.x, y: drawRect.y, width: drawRect.w, height: drawRect.h, text: '' };
      onChange({ textBoxes: [...page.textBoxes, newBox] });
      setSelectedTbId(newBox.id);
      setEditingTbId(newBox.id);
      setTool('select');
    }
    setDrawStart(null);
    setDrawRect(null);
    setTbAction(null);
    setDraggingChar(null);

    // Clicking bare artboard deselects (but NOT on mouseleave — checked via event type)
    if (e.type === 'mouseup' && tool === 'select' && !tbAction && !draggingChar && (e.target as HTMLElement) === artboardRef.current) {
      setSelectedTbId(null);
      setEditingTbId(null);
    }
  }

  // Mouse leave: only cancel in-progress drag/draw operations — never exit edit mode
  function onArtboardMouseLeave() {
    setTbAction(null);
    setDraggingChar(null);
    setDrawStart(null);
    setDrawRect(null);
  }

  // ── Character helpers ───────────────────────────────────────────────────────

  function startCharDrag(e: React.MouseEvent, pc: PageCharacterPlacement) {
    e.stopPropagation();
    const pt = artboardCoords(e);
    setCharDragOffset({ dx: pt.x - pc.x, dy: pt.y - pc.y });
    setDraggingChar(pc.characterId);
  }

  const previewHumanChar    = characters.find((c) => c.player_gender === 'boy') ?? null;
  const previewCreatureChar = [...characters].filter((c) => c.player_gender == null).sort((a, b) => a.sort_order - b.sort_order)[0] ?? null;
  const [addPose, setAddPose] = useState<string>('standing');

  function addSlot(slotType: 'human' | 'creature') {
    if (page.pageCharacters.some((pc) => pc.playerMode === slotType)) return;
    const previewChar = slotType === 'human' ? previewHumanChar : previewCreatureChar;
    if (!previewChar) return;
    onChange({ pageCharacters: [...page.pageCharacters, { characterId: previewChar.id, pose: addPose as PageCharacterPlacement['pose'], x: 0.5, y: 0.5, scale: 1.0, playerMode: slotType }] });
  }

  function removeCharacter(characterId: string) {
    onChange({ pageCharacters: page.pageCharacters.filter((pc) => pc.characterId !== characterId), animationPaths: page.animationPaths.filter((ap) => ap.characterId !== characterId) });
  }

  function updateCharPlacement(characterId: string, updates: Partial<PageCharacterPlacement>) {
    onChange({ pageCharacters: page.pageCharacters.map((pc) => pc.characterId === characterId ? { ...pc, ...updates } : pc) });
  }

  function slotLabel(pc: PageCharacterPlacement) {
    return pc.playerMode === 'human' ? "Human (child's avatar)" : 'Creature (story character)';
  }

  const hasHumanSlot    = page.pageCharacters.some((pc) => pc.playerMode === 'human');
  const hasCreatureSlot = page.pageCharacters.some((pc) => pc.playerMode === 'creature');

  // ── Text box helpers ────────────────────────────────────────────────────────

  function updateTextBox(id: string, text: string) {
    onChange({ textBoxes: page.textBoxes.map((tb) => tb.id === id ? { ...tb, text } : tb) });
  }

  function removeTextBox(id: string) {
    onChange({ textBoxes: page.textBoxes.filter((tb) => tb.id !== id) });
    if (selectedTbId === id) setSelectedTbId(null);
    if (editingTbId  === id) setEditingTbId(null);
  }

  function enterEditMode(id: string) {
    setSelectedTbId(id);
    setEditingTbId(id);
  }

  function exitEditMode() {
    if (editRef.current && editingTbId) {
      updateTextBox(editingTbId, editRef.current.innerHTML);
    }
    setEditingTbId(null);
  }

  function startTbMove(e: React.MouseEvent, tb: PageTextBox) {
    e.stopPropagation();
    if (tool !== 'select') return;
    setSelectedTbId(tb.id);
    const pt = artboardCoords(e);
    setTbAction({ type: 'move', id: tb.id, startX: pt.x, startY: pt.y, orig: { ...tb } });
  }

  function startTbResize(e: React.MouseEvent, tb: PageTextBox, handle: Handle) {
    e.stopPropagation();
    setSelectedTbId(tb.id);
    const pt = artboardCoords(e);
    setTbAction({ type: 'resize', id: tb.id, handle, startX: pt.x, startY: pt.y, orig: { ...tb } });
  }

  // ── WYSIWYG helpers ─────────────────────────────────────────────────────────

  function exec(cmd: string, value?: string) {
    editRef.current?.focus();
    document.execCommand(cmd, false, value);
  }

  // Toolbar position in artboard-pixel space: above the text box if room, else below
  function toolbarTop(tb: PageTextBox): number {
    const boxTopPx = tb.y * AH;
    return boxTopPx > TOOLBAR_H + TOOLBAR_GAP
      ? boxTopPx - TOOLBAR_H - TOOLBAR_GAP
      : (tb.y + tb.height) * AH + TOOLBAR_GAP;
  }

  // ── Animation path ──────────────────────────────────────────────────────────

  function saveAnimationPath(path: PageAnimationPath) {
    const existing = page.animationPaths.find((ap) => ap.characterId === path.characterId);
    onChange({ animationPaths: existing ? page.animationPaths.map((ap) => ap.characterId === path.characterId ? path : ap) : [...page.animationPaths, path] });
    setPathTarget(null);
  }

  const editingTb = editingTbId ? page.textBoxes.find((tb) => tb.id === editingTbId) ?? null : null;

  return (
    <div className="flex gap-4 h-full">
      {/* ── Sidebar ── */}
      <div className="w-64 shrink-0 flex flex-col gap-4 overflow-auto">

        <section className="bg-white border border-gray-200 rounded-lg p-4">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Background</h3>
          <ImageUploadField
            label="Background Image"
            value={page.backgroundImageUrl ?? ''}
            onChange={(url) => onChange({ backgroundImageUrl: url })}
          />
        </section>

        <section className="bg-white border border-gray-200 rounded-lg p-4 flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Characters</h3>
          <AdminSelect label="Default Pose" value={addPose} onChange={(e) => setAddPose(e.target.value)}>
            {POSE_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
          </AdminSelect>
          <div className="flex gap-2">
            <AdminButton size="sm" variant="secondary" onClick={() => addSlot('human')} disabled={hasHumanSlot}>+ Human</AdminButton>
            <AdminButton size="sm" variant="secondary" onClick={() => addSlot('creature')} disabled={hasCreatureSlot}>+ Creature</AdminButton>
          </div>
          <p className="text-xs text-gray-400 -mt-1">Human = child's avatar · Creature = story character</p>

          {page.pageCharacters.map((pc) => (
            <div key={pc.characterId} className="border border-gray-100 rounded p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-700">{slotLabel(pc)}</span>
                <button onClick={() => removeCharacter(pc.characterId)} className="text-gray-400 hover:text-red-500 text-sm leading-none">×</button>
              </div>
              <AdminSelect label="Pose" value={pc.pose} onChange={(e) => updateCharPlacement(pc.characterId, { pose: e.target.value as PageCharacterPlacement['pose'] })}>
                {POSE_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
              </AdminSelect>
              <label className="text-xs text-gray-500">
                Scale
                <input type="range" min="0.3" max="2" step="0.05" value={pc.scale}
                  onChange={(e) => updateCharPlacement(pc.characterId, { scale: +e.target.value })} className="w-full mt-1" />
              </label>
              <AdminButton size="sm" variant="secondary" onClick={() => setPathTarget(pc.characterId)}>
                {page.animationPaths.find((ap) => ap.characterId === pc.characterId) ? 'Edit Path' : 'Draw Path'}
              </AdminButton>
            </div>
          ))}
        </section>

        <section className="bg-white border border-gray-200 rounded-lg p-4 flex flex-col gap-3">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Text Boxes</h3>
          <AdminButton size="sm" variant={tool === 'textbox' ? 'primary' : 'secondary'}
            onClick={() => setTool(tool === 'textbox' ? 'select' : 'textbox')}>
            {tool === 'textbox' ? 'Cancel Drawing' : 'Draw Text Box'}
          </AdminButton>
          {tool === 'textbox' && <p className="text-xs text-gray-400">Drag on the artboard to create a text box.</p>}

          {page.textBoxes.map((tb) => (
            <div key={tb.id}
              className={`flex items-center justify-between border rounded px-2 py-1 cursor-pointer ${tb.id === selectedTbId ? 'border-primary-400 bg-primary-50' : 'border-gray-100'}`}
              onClick={() => setSelectedTbId(tb.id === selectedTbId ? null : tb.id)}
            >
              <span className="text-xs text-primary-600 truncate">
                {(() => { const p = stripHtml(tb.text); return p ? p.slice(0, 24) + (p.length > 24 ? '…' : '') : 'Empty text box'; })()}
              </span>
              <button onClick={(e) => { e.stopPropagation(); removeTextBox(tb.id); }} className="text-gray-400 hover:text-red-500 text-sm ml-1">×</button>
            </div>
          ))}

          <p className="text-xs text-gray-400 mt-1">
            Tokens: <code>{'{{childName}}'}</code> <code>{'{{characterName}}'}</code> <code>{'{{pronoun}}'}</code> <code>{'{{possessivePronoun}}'}</code>
          </p>
        </section>
      </div>

      {/* ── Artboard ── */}
      <div ref={containerRef} className="flex-1 overflow-hidden flex items-start justify-center bg-gray-200 rounded-lg p-4">
        {/*
         * overflow:visible so the WYSIWYG toolbar can float above the artboard boundary
         * when a text box is near the top edge. The outer container clips at the gray area.
         */}
        <div
          ref={artboardRef}
          style={{ width: AW, height: AH, transform: `scale(${scale})`, transformOrigin: 'top left',
            position: 'relative', cursor: tool === 'textbox' ? 'crosshair' : 'default',
            overflow: 'visible', background: '#f9f5eb', boxShadow: '0 4px 24px rgba(0,0,0,0.18)' }}
          onMouseDown={onArtboardMouseDown}
          onMouseMove={onArtboardMouseMove}
          onMouseUp={onArtboardMouseUp}
          onMouseLeave={onArtboardMouseLeave}
        >
          {/* Background */}
          {page.backgroundImageUrl && !page.backgroundImageUrl.includes('placeholder') && (
            <img src={page.backgroundImageUrl} alt=""
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', pointerEvents: 'none' }} />
          )}

          {/* Characters */}
          {page.pageCharacters.map((pc) => {
            const char = characters.find((c) => c.id === pc.characterId);
            return (
              <div key={pc.characterId} style={{ position: 'absolute', left: pc.x * AW, top: pc.y * AH,
                transform: `translate(-50%, -50%) scale(${pc.scale})`, cursor: 'grab', userSelect: 'none', zIndex: 10 }}
                onMouseDown={(e) => { if (tool === 'select') startCharDrag(e, pc); }}
              >
                {char?.poses?.[0]?.frame1_svg_url ? (
                  <img src={char.poses[0].frame1_svg_url} alt={char.name}
                    style={{ width: 80, height: 80, objectFit: 'contain', pointerEvents: 'none' }} draggable={false} />
                ) : (
                  <div style={{ width: 60, height: 60, background: '#7C3AED', borderRadius: 8, display: 'flex',
                    alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 10, textAlign: 'center', padding: 4 }}>
                    {char?.name ?? '?'}
                  </div>
                )}
              </div>
            );
          })}

          {/* Text boxes */}
          {page.textBoxes.map((tb) => {
            const isSelected = tb.id === selectedTbId;
            const isEditing  = tb.id === editingTbId;
            return (
              <div key={tb.id} style={{ position: 'absolute', left: tb.x * AW, top: tb.y * AH,
                width: tb.width * AW, height: tb.height * AH, zIndex: 20, boxSizing: 'border-box' }}>

                {/* Styled backdrop */}
                <div
                  style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', borderRadius: 10,
                    backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
                    border: isEditing ? '2px solid #7C3AED' : isSelected ? '2px solid rgba(124,58,237,0.7)' : '1px dashed rgba(124,58,237,0.4)',
                    overflow: 'hidden', pointerEvents: isEditing ? 'none' : 'auto',
                    cursor: isSelected && !isEditing ? 'move' : 'pointer' }}
                  onMouseDown={(e) => {
                    if (tool !== 'select' || isEditing) return;
                    e.stopPropagation();
                    if (isSelected) startTbMove(e, tb);
                    else setSelectedTbId(tb.id);
                  }}
                  onDoubleClick={(e) => { e.stopPropagation(); if (tool === 'select') enterEditMode(tb.id); }}
                />

                {/* Text layer */}
                {isEditing ? (
                  <div
                    ref={editRef}
                    contentEditable
                    suppressContentEditableWarning
                    onInput={() => { if (editRef.current && editingTbId) updateTextBox(editingTbId, editRef.current.innerHTML); }}
                    onBlur={() => {
                      // Defer so native dropdowns (e.g. font-size <select>) can settle focus
                      // before we decide whether to exit edit mode.
                      setTimeout(() => {
                        const active = document.activeElement;
                        if (active !== editRef.current && !toolbarRef.current?.contains(active)) {
                          exitEditMode();
                        }
                      }, 0);
                    }}
                    onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); exitEditMode(); } e.stopPropagation(); }}
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{ position: 'absolute', inset: 0, color: 'white', padding: '6px 10px',
                      fontSize: 14, lineHeight: 1.4, fontFamily: 'Nunito, sans-serif',
                      outline: 'none', overflow: 'hidden', boxSizing: 'border-box',
                      cursor: 'text', userSelect: 'text', borderRadius: 10 }}
                  />
                ) : (
                  <div
                    style={{ position: 'absolute', inset: 0, color: 'white', padding: '6px 10px',
                      fontSize: 14, lineHeight: 1.4, fontFamily: 'Nunito, sans-serif',
                      overflow: 'hidden', boxSizing: 'border-box', pointerEvents: 'none' }}
                    dangerouslySetInnerHTML={{ __html: tb.text || '<span style="opacity:0.5;font-size:12px">Single-click to move · double-click to edit</span>' }}
                  />
                )}

                {/* Resize handles — shown when selected but not editing */}
                {isSelected && !isEditing && HANDLE_POSITIONS.map(({ handle, cx, cy, cursor }) => (
                  <div key={handle}
                    style={{ position: 'absolute', width: HANDLE_SIZE, height: HANDLE_SIZE,
                      left: cx * tb.width * AW - HANDLE_SIZE / 2,
                      top:  cy * tb.height * AH - HANDLE_SIZE / 2,
                      background: 'white', border: '2px solid #7C3AED', borderRadius: '50%',
                      cursor, zIndex: 30 }}
                    onMouseDown={(e) => { e.stopPropagation(); startTbResize(e, tb, handle); }}
                  />
                ))}
              </div>
            );
          })}

          {/* WYSIWYG toolbar — floats above/below the active text box in artboard space */}
          {editingTb && (
            <div
              ref={toolbarRef}
              tabIndex={-1}
              style={{ position: 'absolute', zIndex: 200,
                left: Math.max(0, Math.min(AW - 360, editingTb.x * AW)),
                top: toolbarTop(editingTb),
                width: 360, height: TOOLBAR_H,
                background: 'white', border: '1px solid #e5e7eb', borderRadius: 8,
                boxShadow: '0 2px 12px rgba(0,0,0,0.18)',
                display: 'flex', alignItems: 'center', gap: 3, padding: '0 8px' }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {/* Format buttons */}
              <button title="Bold"      style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('bold'); }}><b>B</b></button>
              <button title="Italic"    style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('italic'); }}><i>I</i></button>
              <button title="Underline" style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('underline'); }}><u>U</u></button>

              <div style={{ width: 1, height: 20, background: '#e5e7eb', margin: '0 2px' }} />

              {/* Font size */}
              <select
                style={{ fontSize: 11, border: '1px solid #e5e7eb', borderRadius: 4, padding: '1px 2px', cursor: 'pointer' }}
                defaultValue=""
                onChange={(e) => { exec('fontSize', e.target.value); (e.target as HTMLSelectElement).value = ''; }}
                onMouseDown={(e) => e.stopPropagation()}
              >
                <option value="" disabled>Size</option>
                {FONT_SIZES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
              </select>

              <div style={{ width: 1, height: 20, background: '#e5e7eb', margin: '0 2px' }} />

              {/* Text color — A icon with color bar, opens swatch picker */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button
                  ref={colorBtnRef}
                  title="Text color"
                  style={{ ...tbtn, flexDirection: 'column', gap: 1, height: 30, width: 26 }}
                  onMouseDown={(e) => { e.preventDefault(); setColorPickerOpen((o) => !o); }}
                >
                  <span style={{ fontWeight: 700, fontSize: 14, lineHeight: 1 }}>A</span>
                  <div style={{ width: 16, height: 3, background: selectedColor, borderRadius: 1 }} />
                </button>

                {colorPickerOpen && (
                  <div
                    ref={colorPickerRef}
                    style={{ position: 'absolute', top: '110%', left: '50%', transform: 'translateX(-50%)',
                      background: 'white', border: '1px solid #e5e7eb', borderRadius: 8,
                      boxShadow: '0 4px 16px rgba(0,0,0,0.18)', padding: 8, zIndex: 300,
                      display: 'grid', gridTemplateColumns: 'repeat(6, 22px)', gap: 4 }}
                  >
                    {COLOR_PALETTE.map((color) => (
                      <button key={color}
                        style={{ width: 22, height: 22, borderRadius: 4, cursor: 'pointer',
                          background: color,
                          border: color === selectedColor ? '2px solid #7C3AED' : '1.5px solid #d1d5db',
                          boxSizing: 'border-box' }}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          exec('foreColor', color);
                          setSelectedColor(color);
                          setColorPickerOpen(false);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div style={{ width: 1, height: 20, background: '#e5e7eb', margin: '0 2px' }} />

              <button
                style={{ ...tbtn, fontSize: 11, color: '#6b7280', padding: '2px 6px', whiteSpace: 'nowrap' }}
                onMouseDown={(e) => { e.preventDefault(); exitEditMode(); }}
              >Done</button>
            </div>
          )}

          {/* Draw preview */}
          {drawRect && drawRect.w > 0 && (
            <div style={{ position: 'absolute', left: drawRect.x * AW, top: drawRect.y * AH,
              width: drawRect.w * AW, height: drawRect.h * AH,
              border: '2px dashed #7C3AED', background: 'rgba(124,58,237,0.08)', pointerEvents: 'none' }} />
          )}
        </div>
      </div>

      {/* Animation path modal */}
      {pathTarget && (
        <PathDrawingCanvas
          backgroundUrl={page.backgroundImageUrl}
          initialPath={(() => { const ap = page.animationPaths.find((a) => a.characterId === pathTarget); return ap ? { d: ap.d, duration_ms: ap.duration_ms, timing: ap.timing } : null; })()}
          onSave={(path) => saveAnimationPath({ characterId: pathTarget, ...path })}
          onClose={() => setPathTarget(null)}
        />
      )}
    </div>
  );
}

// Shared toolbar button style
const tbtn: React.CSSProperties = {
  width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 4, border: '1px solid transparent', background: 'transparent',
  cursor: 'pointer', fontSize: 13, flexShrink: 0,
};
