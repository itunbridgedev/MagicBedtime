/**
 * StoryPageArtboard — 1024×768 visual page editor.
 *
 * Text boxes:
 *   - Draw mode: drag on artboard to create
 *   - Single click: select + show move/resize handles
 *   - Double click: enter WYSIWYG inline edit mode; toolbar appears above (or below) the box
 *
 * Animation paths:
 *   - "Draw Path" enters path-drawing mode; a transparent Fabric.js canvas overlays the artboard
 *     so the real background, characters, and text boxes are visible while drawing
 *   - Click to place anchor points; cubic-bezier path is built automatically
 *   - Path controls appear in the sidebar (Undo, Clear, Duration, Timing, Preview, Save, Cancel)
 */
import { useEffect, useRef, useState } from 'react';
import type {
  DestinationPage,
  PageCharacterPlacement,
  PageTextBox,
  PageAnimationPath,
  PathAnchor,
  Character,
} from '@magic-bedtime/shared';
import { POSE_TYPES } from '@magic-bedtime/shared';
import AdminButton from './shared/AdminButton';
import { AdminSelect } from './shared/AdminInput';
import ImageUploadField from './shared/ImageUploadField';

const AW = 1024;
const AH = 768;
const HANDLE_SIZE  = 10;
const TOOLBAR_H    = 44;
const TOOLBAR_GAP  = 6;
const TIMING_OPTIONS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'];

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

interface Point { x: number; y: number }

function uid(): string { return Math.random().toString(36).slice(2, 10); }
function stripHtml(html: string): string { return html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim(); }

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

const COLOR_PALETTE = [
  '#000000', '#ffffff', '#EF4444', '#F97316', '#EAB308', '#22C55E',
  '#14B8A6', '#3B82F6', '#6366F1', '#A855F7', '#EC4899', '#F43F5E',
];

// ── Path drawing helpers ──────────────────────────────────────────────────────

function buildPathD(anchors: Point[]): string {
  if (anchors.length === 0) return '';
  if (anchors.length === 1) return `M ${anchors[0].x},${anchors[0].y}`;
  let d = `M ${anchors[0].x},${anchors[0].y}`;
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1];
    const curr = anchors[i];
    const cp1x = prev.x + (curr.x - prev.x) / 3;
    const cp1y = prev.y + (curr.y - prev.y) / 3;
    const cp2x = prev.x + (2 * (curr.x - prev.x)) / 3;
    const cp2y = prev.y + (2 * (curr.y - prev.y)) / 3;
    d += ` C ${Math.round(cp1x)},${Math.round(cp1y)} ${Math.round(cp2x)},${Math.round(cp2y)} ${Math.round(curr.x)},${Math.round(curr.y)}`;
  }
  return d;
}

function parseAnchorsFromD(d: string): Point[] {
  if (!d) return [];
  return [...d.matchAll(/[MC]\s*([\d.]+),([\d.]+)/g)].map((m) => ({ x: parseFloat(m[1]), y: parseFloat(m[2]) }));
}

// ─────────────────────────────────────────────────────────────────────────────

export default function StoryPageArtboard({ page, characters, onChange }: Props) {
  const containerRef   = useRef<HTMLDivElement>(null);
  const artboardRef    = useRef<HTMLDivElement>(null);
  const editRef        = useRef<HTMLDivElement>(null);
  const toolbarRef     = useRef<HTMLDivElement>(null);
  const colorBtnRef    = useRef<HTMLButtonElement>(null);
  const colorPickerRef = useRef<HTMLDivElement>(null);

  // Path drawing refs
  const pathCanvasRef    = useRef<HTMLCanvasElement>(null);
  const pathFabricRef    = useRef<import('fabric').Canvas | null>(null);
  const pathSvgRef       = useRef<import('fabric').Path | null>(null);
  const pathPreviewRef   = useRef<HTMLDivElement>(null);
  // Mirror of pathAnchors state accessible inside Fabric.js closures without stale capture
  const pathAnchorsRef   = useRef<PathAnchor[]>([]);
  // Fabric.js Circle objects — indexed by anchor order; updated in React handlers
  const fabricCirclesRef = useRef<any[]>([]);
  // Manual drag state (refs to avoid re-renders during drag)
  const draggingNodeRef      = useRef<number | null>(null);
  const hoveredNodeRef       = useRef<number | null>(null);
  const selectedPathNodeRef  = useRef<number | null>(null);
  // Undo history — stack of PathAnchor[] snapshots taken before each mutating operation
  const pathHistoryRef       = useRef<PathAnchor[][]>([]);
  // Stable ref so the keydown effect can always call the latest handleUndo without stale closure
  const handleUndoRef        = useRef<() => void>(() => {});

  const [scale, setScale] = useState(1);
  const [tool,  setTool]  = useState<Tool>('select');

  const [draggingChar,   setDraggingChar]   = useState<string | null>(null);
  const [charDragOffset, setCharDragOffset] = useState({ dx: 0, dy: 0 });

  const [selectedTbId, setSelectedTbId] = useState<string | null>(null);
  const [editingTbId,  setEditingTbId]  = useState<string | null>(null);
  const [tbAction,     setTbAction]     = useState<TbAction | null>(null);
  const [drawStart,    setDrawStart]    = useState<{ x: number; y: number } | null>(null);
  const [drawRect,     setDrawRect]     = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // Color picker
  const [selectedColor,   setSelectedColor]   = useState('#ffffff');
  const [colorPickerOpen, setColorPickerOpen] = useState(false);

  // Path drawing
  const [pathTarget,     setPathTarget]    = useState<string | null>(null);
  const [pathAnchors,    setPathAnchors]   = useState<PathAnchor[]>([]);
  const [pathPreviewing, setPathPreviewing] = useState(false);
  const [canUndo,        setCanUndo]       = useState(false);
  const [hoveredPathNode,   setHoveredPathNode]   = useState<number | null>(null);
  const [selectedPathNode,  setSelectedPathNode]  = useState<number | null>(null);

  const pathD = buildPathD(pathAnchors);

  // ── Scale artboard ──────────────────────────────────────────────────────────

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

  // ── WYSIWYG: load HTML into contenteditable on edit mode entry ──────────────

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

  // Keep pathAnchorsRef in sync so Fabric.js closures always see current anchors
  useEffect(() => { pathAnchorsRef.current = pathAnchors; }, [pathAnchors]);

  // ── Color picker: close on outside click ───────────────────────────────────

  useEffect(() => {
    if (!colorPickerOpen) return;
    const close = (e: MouseEvent) => {
      if (!colorBtnRef.current?.contains(e.target as Node) && !colorPickerRef.current?.contains(e.target as Node)) {
        setColorPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [colorPickerOpen]);

  // ── Text box keyboard shortcut: Delete / Backspace removes selected box ──────

  useEffect(() => {
    if (!selectedTbId || editingTbId) return;
    const idToDelete = selectedTbId;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      e.preventDefault();
      removeTextBox(idToDelete);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTbId, editingTbId]);

  // ── Path keyboard shortcuts: Ctrl+Z undo, Delete/Backspace node removal ─────

  useEffect(() => {
    if (!pathTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement).isContentEditable;

      // Ctrl+Z / Cmd+Z — undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        if (isTyping) return;
        e.preventDefault();
        handleUndoRef.current();
        return;
      }

      // Delete / Backspace — remove selected node
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      if (isTyping) return;
      const idx = selectedPathNodeRef.current;
      if (idx === null) return;
      e.preventDefault();
      // Snapshot before mutating
      pathHistoryRef.current = [...pathHistoryRef.current, [...pathAnchorsRef.current]];
      setCanUndo(true);
      setPathAnchors((prev) => {
        const next = prev.filter((_, i) => i !== idx);
        pathAnchorsRef.current = next;
        const canvas = pathFabricRef.current;
        if (canvas) (canvas as any).__redrawAll?.(next);
        return next;
      });
      selectedPathNodeRef.current = null;
      hoveredNodeRef.current = null;
      setSelectedPathNode(null);
      setHoveredPathNode(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [pathTarget]);

  // ── Path drawing: Fabric.js init/teardown ──────────────────────────────────

  useEffect(() => {
    if (!pathTarget) {
      pathFabricRef.current?.dispose();
      pathFabricRef.current = null;
      pathSvgRef.current = null;
      return;
    }

    // Fresh history every time we enter path mode
    pathHistoryRef.current = [];
    setCanUndo(false);

    const existing  = page.animationPaths.find((ap) => ap.characterId === pathTarget);
    const placement = page.pageCharacters.find((pc) => pc.characterId === pathTarget);
    const defaultCharType = (placement?.playerMode ?? 'creature') as 'human' | 'creature';
    const defaultPose     = placement?.pose  ?? 'standing';
    const defaultScale    = placement?.scale ?? 1.0;

    let initAnchors: PathAnchor[];
    if (existing?.anchors?.length) {
      initAnchors = existing.anchors;
    } else if (existing) {
      // Legacy path — parse x/y from d-string, fill metadata defaults.
      // Distribute any stored top-level duration evenly across segments.
      const pts = parseAnchorsFromD(existing.d);
      const legacySegMs = existing.duration_ms
        ? Math.round(existing.duration_ms / Math.max(pts.length - 1, 1))
        : 1500;
      const legacyTiming = existing.timing ?? 'ease-in-out';
      initAnchors = pts.map((pt) => ({
        ...pt, pose: defaultPose, scale: defaultScale, characterType: defaultCharType,
        duration_ms: legacySegMs, timing: legacyTiming,
      }));
    } else {
      initAnchors = [];
    }
    setPathAnchors(initAnchors);
    pathAnchorsRef.current = initAnchors;
    setPathPreviewing(false);

    import('fabric').then(({ Canvas, Path, Circle }) => {
      if (!pathCanvasRef.current || !pathTarget) return;

      const canvas = new Canvas(pathCanvasRef.current, {
        width: AW, height: AH, selection: false, backgroundColor: 'transparent',
      });
      pathFabricRef.current = canvas;

      // ── Helpers ────────────────────────────────────────────────────────────

      // Circles are rendering-only; React mouse handlers own all interaction.
      const makeCircle = (pt: Point) =>
        new Circle({
          left: pt.x - 6, top: pt.y - 6, radius: 6,
          fill: '#7C3AED', stroke: 'white', strokeWidth: 2,
          selectable: false, evented: false,
          hasControls: false, hasBorders: false,
        });

      const redrawLine = (pts: Point[]) => {
        if (pathSvgRef.current) { canvas.remove(pathSvgRef.current); pathSvgRef.current = null; }
        const d = buildPathD(pts);
        if (d) {
          const p = new Path(d, { stroke: '#7C3AED', strokeWidth: 2.5, fill: '', selectable: false, evented: false, strokeDashArray: [6, 3] });
          canvas.add(p);
          canvas.sendObjectToBack(p);
          pathSvgRef.current = p;
        }
      };

      const redrawAll = (pts: Point[]) => {
        canvas.getObjects().forEach((o) => canvas.remove(o));
        pathSvgRef.current = null;
        fabricCirclesRef.current = pts.map((pt) => {
          const c = makeCircle(pt);
          canvas.add(c);
          return c;
        });
        redrawLine(pts);
        canvas.requestRenderAll();
      };

      redrawAll(initAnchors);

      // Expose helpers so React mouse handlers can call them
      (canvas as any).__redrawAll  = redrawAll;
      (canvas as any).__makeCircle = makeCircle;
      (canvas as any).__redrawLine = redrawLine;
    });

    return () => {
      pathFabricRef.current?.dispose();
      pathFabricRef.current = null;
      pathSvgRef.current = null;
      fabricCirclesRef.current = [];
      draggingNodeRef.current = null;
      hoveredNodeRef.current = null;
      selectedPathNodeRef.current = null;
      pathHistoryRef.current = [];
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathTarget]);

  // ── Path preview animation ──────────────────────────────────────────────────

  useEffect(() => {
    const el = pathPreviewRef.current;
    if (!el || !pathPreviewing || !pathD || pathAnchors.length < 2) return;
    if (!CSS.supports('offset-path', 'path("M0,0")')) return;

    // Total duration = sum of per-segment durations (all anchors except the last)
    const totalMs = pathAnchors.slice(0, -1).reduce((s, a) => s + a.duration_ms, 0);
    if (totalMs <= 0) return;

    // Build WAAPI keyframes: offset (time fraction) + offsetDistance (path fraction) +
    // per-segment easing + scale.  WAAPI interpolates all properties together using the
    // same per-keyframe easing, so position, easing, and scale all vary in lock-step.
    let cumMs = 0;
    const keyframes: Keyframe[] = pathAnchors.map((a, i) => {
      const kf: Keyframe = {
        offsetDistance: `${(i / (pathAnchors.length - 1)) * 100}%`,
        offset: cumMs / totalMs,
        easing: a.timing,
        transform: `scale(${a.scale})`,
      };
      if (i < pathAnchors.length - 1) cumMs += a.duration_ms;
      return kf;
    });

    el.style.offsetPath = `path("${pathD}")`;
    el.style.setProperty('offset-rotate', '0deg'); // keep character upright
    const anim = el.animate(keyframes, { duration: totalMs, iterations: 1, fill: 'forwards' });
    return () => {
      anim.cancel();
      if (el) { el.style.offsetPath = ''; el.style.removeProperty('offset-rotate'); }
    };
  }, [pathPreviewing, pathD, pathAnchors]);

  // ── Coordinate helpers ──────────────────────────────────────────────────────

  function artboardCoords(e: React.MouseEvent): { x: number; y: number } {
    const rect = artboardRef.current!.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / scale / AW,
      y: (e.clientY - rect.top)  / scale / AH,
    };
  }

  /** Returns canvas-pixel coords (0..AW, 0..AH) for a mouse event over the overlay. */
  function artboardPxCoords(e: React.MouseEvent): { px: number; py: number } {
    const rect = artboardRef.current!.getBoundingClientRect();
    return { px: (e.clientX - rect.left) / scale, py: (e.clientY - rect.top) / scale };
  }

  const HIT_RADIUS = 12; // canvas pixels

  function pathCircleFill(idx: number, hovered: number | null): string {
    if (idx === selectedPathNodeRef.current) return '#EF4444'; // selected — red
    if (idx === hovered) return '#c084fc';                      // hovered — light purple
    return '#7C3AED';                                           // normal — purple
  }

  function findPathNodeAt(px: number, py: number): number | null {
    const anchors = pathAnchorsRef.current;
    for (let i = 0; i < anchors.length; i++) {
      if (Math.hypot(anchors[i].x - px, anchors[i].y - py) <= HIT_RADIUS) return i;
    }
    return null;
  }

  // ── Path overlay mouse handlers (React-driven, bypasses Fabric.js drag) ────

  function onPathMouseDown(e: React.MouseEvent) {
    e.stopPropagation();
    const { px, py } = artboardPxCoords(e);
    const nodeIdx = findPathNodeAt(px, py);
    if (nodeIdx !== null) {
      // Snapshot before drag so the move is undoable
      pushPathHistory();
      // Select this node and begin drag
      draggingNodeRef.current = nodeIdx;
      selectedPathNodeRef.current = nodeIdx;
      setSelectedPathNode(nodeIdx);
      // Update all circle fills to reflect new selection
      const canvas = pathFabricRef.current;
      fabricCirclesRef.current.forEach((c, i) => c.set({ fill: pathCircleFill(i, hoveredNodeRef.current) }));
      canvas?.requestRenderAll();
      return;
    }
    // Click on empty space — deselect, then add a new anchor
    selectedPathNodeRef.current = null;
    setSelectedPathNode(null);
    pushPathHistory();
    // Inherit metadata from the last anchor; for the very first node use placement defaults
    const lastAnchor = pathAnchorsRef.current[pathAnchorsRef.current.length - 1];
    const placement  = page.pageCharacters.find((pc) => pc.characterId === pathTarget);
    const newAnchor: PathAnchor = {
      x: Math.round(px), y: Math.round(py),
      pose:          lastAnchor?.pose          ?? placement?.pose          ?? 'standing',
      scale:         lastAnchor?.scale         ?? placement?.scale         ?? 1.0,
      characterType: lastAnchor?.characterType ?? (placement?.playerMode   ?? 'creature') as 'human' | 'creature',
      duration_ms:   lastAnchor?.duration_ms   ?? 1500,
      timing:        lastAnchor?.timing        ?? 'ease-in-out',
    };
    setPathAnchors((prev) => {
      const next = [...prev, newAnchor];
      pathAnchorsRef.current = next;
      const canvas = pathFabricRef.current;
      if (canvas) {
        const circle = (canvas as any).__makeCircle?.(newAnchor);
        if (circle) {
          canvas.add(circle);
          fabricCirclesRef.current = [...fabricCirclesRef.current, circle];
        }
        (canvas as any).__redrawLine?.(next);
        canvas.requestRenderAll();
      }
      return next;
    });
  }

  function onPathMouseMove(e: React.MouseEvent) {
    e.stopPropagation();
    const { px, py } = artboardPxCoords(e);
    const canvas = pathFabricRef.current;

    if (draggingNodeRef.current !== null) {
      const idx = draggingNodeRef.current;
      const next = [...pathAnchorsRef.current];
      next[idx] = { ...next[idx], x: Math.round(px), y: Math.round(py) };
      pathAnchorsRef.current = next;
      // Move the Fabric.js circle without going through React state (no re-render during drag)
      const circle = fabricCirclesRef.current[idx];
      if (circle && canvas) {
        circle.set({ left: px - 6, top: py - 6 });
        (canvas as any).__redrawLine?.(next);
        canvas.requestRenderAll();
      }
      return;
    }

    // Hover detection — update circle fills without re-rendering on every move
    const nodeIdx = findPathNodeAt(px, py);
    if (nodeIdx !== hoveredNodeRef.current) {
      hoveredNodeRef.current = nodeIdx;
      fabricCirclesRef.current.forEach((c, i) => c.set({ fill: pathCircleFill(i, nodeIdx) }));
      canvas?.requestRenderAll();
      setHoveredPathNode(nodeIdx); // triggers cursor re-render only
    }
  }

  function onPathMouseUp(e: React.MouseEvent) {
    e.stopPropagation();
    if (draggingNodeRef.current !== null) {
      setPathAnchors([...pathAnchorsRef.current]);
      draggingNodeRef.current = null;
    }
  }

  function onPathMouseLeave(e: React.MouseEvent) {
    e.stopPropagation();
    if (draggingNodeRef.current !== null) {
      setPathAnchors([...pathAnchorsRef.current]);
      draggingNodeRef.current = null;
    }
    // Clear hover but keep selection highlighted
    hoveredNodeRef.current = null;
    fabricCirclesRef.current.forEach((c, i) => c.set({ fill: pathCircleFill(i, null) }));
    pathFabricRef.current?.requestRenderAll();
    setHoveredPathNode(null);
  }

  // ── Artboard mouse handlers ─────────────────────────────────────────────────

  function onArtboardMouseDown(e: React.MouseEvent) {
    if (pathTarget) return; // Fabric.js canvas handles clicks in path mode
    if (tool !== 'textbox') return;
    e.preventDefault();
    const pt = artboardCoords(e);
    setDrawStart(pt);
    setDrawRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function onArtboardMouseMove(e: React.MouseEvent) {
    if (pathTarget) return;
    const pt = artboardCoords(e);

    if (tool === 'textbox' && drawStart) {
      setDrawRect({ x: Math.min(drawStart.x, pt.x), y: Math.min(drawStart.y, pt.y), w: Math.abs(pt.x - drawStart.x), h: Math.abs(pt.y - drawStart.y) });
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
      onChange({ pageCharacters: page.pageCharacters.map((pc) => pc.characterId === draggingChar ? { ...pc, x: Math.max(0, Math.min(1, pt.x - charDragOffset.dx)), y: Math.max(0, Math.min(1, pt.y - charDragOffset.dy)) } : pc) });
    }
  }

  function onArtboardMouseUp(e: React.MouseEvent) {
    if (pathTarget) return;
    if (tool === 'textbox' && drawRect && drawRect.w > 0.02 && drawRect.h > 0.01) {
      const newBox: PageTextBox = { id: uid(), x: drawRect.x, y: drawRect.y, width: drawRect.w, height: drawRect.h, text: '' };
      onChange({ textBoxes: [...page.textBoxes, newBox] });
      setSelectedTbId(newBox.id);
      setEditingTbId(newBox.id);
      setTool('select');
    }
    setDrawStart(null); setDrawRect(null); setTbAction(null); setDraggingChar(null);
    if (e.type === 'mouseup' && tool === 'select' && !tbAction && !draggingChar && (e.target as HTMLElement) === artboardRef.current) {
      setSelectedTbId(null); setEditingTbId(null);
    }
  }

  function onArtboardMouseLeave() {
    if (pathTarget) return;
    setTbAction(null); setDraggingChar(null); setDrawStart(null); setDrawRect(null);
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
    if (pathTarget === characterId) setPathTarget(null);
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

  function enterEditMode(id: string) { setSelectedTbId(id); setEditingTbId(id); }

  function exitEditMode() {
    if (editRef.current && editingTbId) updateTextBox(editingTbId, editRef.current.innerHTML);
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

  function exec(cmd: string, value?: string) { editRef.current?.focus(); document.execCommand(cmd, false, value); }

  function toolbarTop(tb: PageTextBox): number {
    const boxTopPx = tb.y * AH;
    return boxTopPx > TOOLBAR_H + TOOLBAR_GAP ? boxTopPx - TOOLBAR_H - TOOLBAR_GAP : (tb.y + tb.height) * AH + TOOLBAR_GAP;
  }

  // ── Path drawing helpers ────────────────────────────────────────────────────

  function handleUndo() {
    const history = pathHistoryRef.current;
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    pathHistoryRef.current = history.slice(0, -1);
    setCanUndo(pathHistoryRef.current.length > 0);
    pathAnchorsRef.current = prev;
    setPathAnchors(prev);
    const canvas = pathFabricRef.current;
    if (canvas) (canvas as any).__redrawAll?.(prev);
    // Deselect if the restored state has fewer nodes than the current selection
    if (selectedPathNodeRef.current !== null && selectedPathNodeRef.current >= prev.length) {
      selectedPathNodeRef.current = null;
      setSelectedPathNode(null);
    }
  }
  handleUndoRef.current = handleUndo;

  /** Snapshot current anchors onto the history stack before a mutating operation. */
  function pushPathHistory() {
    pathHistoryRef.current = [...pathHistoryRef.current, [...pathAnchorsRef.current]];
    setCanUndo(true);
  }

  function handlePathClear() {
    if (pathAnchorsRef.current.length === 0) return;
    pushPathHistory();
    const canvas = pathFabricRef.current;
    if (canvas) (canvas as any).__redrawAll?.([]);
    pathAnchorsRef.current = [];
    setPathAnchors([]);
    selectedPathNodeRef.current = null;
    setSelectedPathNode(null);
  }

  function handlePathSave() {
    if (!pathD || !pathTarget) return;
    const existing = page.animationPaths.find((ap) => ap.characterId === pathTarget);
    // Use the ref (not state) so the latest anchors are always captured regardless
    // of whether React has flushed the most recent setPathAnchors batch.
    const newPath: PageAnimationPath = { characterId: pathTarget, d: pathD, anchors: pathAnchorsRef.current };
    onChange({ animationPaths: existing ? page.animationPaths.map((ap) => ap.characterId === pathTarget ? newPath : ap) : [...page.animationPaths, newPath] });
    setPathTarget(null);
  }

  function handlePathCancel() { setPathTarget(null); }

  function updateAnchorProp(idx: number, updates: Partial<Pick<PathAnchor, 'pose' | 'scale' | 'characterType' | 'duration_ms' | 'timing' | 'flipH'>>) {
    if (idx < 0 || idx >= pathAnchorsRef.current.length) return;
    pushPathHistory();
    setPathAnchors((prev) => {
      const next = prev.map((a, i) => i === idx ? { ...a, ...updates } : a);
      pathAnchorsRef.current = next;
      return next;
    });
  }

  // ─────────────────────────────────────────────────────────────────────────────

  const editingTb = editingTbId ? page.textBoxes.find((tb) => tb.id === editingTbId) ?? null : null;

  return (
    <div className="flex gap-4 h-full">
      {/* ── Sidebar ── */}
      <div className="w-64 shrink-0 flex flex-col gap-4 overflow-auto">

        {/* Background */}
        <section className="bg-white border border-gray-200 rounded-lg p-4">
          <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Background</h3>
          <ImageUploadField
            label="Background Image"
            value={page.backgroundImageUrl ?? ''}
            onChange={(url) => onChange({ backgroundImageUrl: url })}
          />
        </section>

        {/* Characters */}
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

          {page.pageCharacters.map((pc) => {
            const hasPath = page.animationPaths.some((ap) => ap.characterId === pc.characterId);
            return (
            <div key={pc.characterId} className="border border-gray-100 rounded p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-700">{slotLabel(pc)}</span>
                <button onClick={() => removeCharacter(pc.characterId)} className="text-gray-400 hover:text-red-500 text-sm leading-none">×</button>
              </div>
              {!hasPath ? (
                <>
                  <AdminSelect label="Pose" value={pc.pose} onChange={(e) => updateCharPlacement(pc.characterId, { pose: e.target.value as PageCharacterPlacement['pose'] })}>
                    {POSE_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </AdminSelect>
                  <label className="text-xs text-gray-500">
                    Scale
                    <input type="range" min="0.3" max="2" step="0.05" value={pc.scale}
                      onChange={(e) => updateCharPlacement(pc.characterId, { scale: +e.target.value })} className="w-full mt-1" />
                  </label>
                </>
              ) : (
                <p className="text-xs text-gray-400 italic">Pose & scale set per path node</p>
              )}
              <AdminButton
                size="sm"
                variant={pathTarget === pc.characterId ? 'primary' : 'secondary'}
                onClick={() => setPathTarget(pathTarget === pc.characterId ? null : pc.characterId)}
              >
                {pathTarget === pc.characterId ? 'Finish Drawing' : page.animationPaths.find((ap) => ap.characterId === pc.characterId) ? 'Edit Path' : 'Draw Path'}
              </AdminButton>
            </div>
          );
          })}
        </section>

        {/* Text Boxes */}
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

      {/* ── Artboard + path toolbar ── */}
      <div className="flex-1 flex flex-col gap-2 min-h-0">
      <div ref={containerRef} className="flex-1 overflow-hidden flex items-start justify-center bg-gray-200 rounded-lg p-4">
        <div
          ref={artboardRef}
          style={{ width: AW, height: AH, transform: `scale(${scale})`, transformOrigin: 'top left',
            position: 'relative', cursor: pathTarget ? 'crosshair' : tool === 'textbox' ? 'crosshair' : 'default',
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
                transform: `translate(-50%, -50%) scale(${pc.scale})`, cursor: pathTarget ? 'default' : 'grab', userSelect: 'none', zIndex: 10 }}
                onMouseDown={(e) => { if (!pathTarget && tool === 'select') startCharDrag(e, pc); }}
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
                <div
                  style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', borderRadius: 10,
                    backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
                    border: isEditing ? '2px solid #7C3AED' : isSelected ? '2px solid rgba(124,58,237,0.7)' : '1px dashed rgba(124,58,237,0.4)',
                    overflow: 'hidden', pointerEvents: pathTarget || isEditing ? 'none' : 'auto',
                    cursor: isSelected && !isEditing ? 'move' : 'pointer' }}
                  onMouseDown={(e) => {
                    if (tool !== 'select' || isEditing) return;
                    e.stopPropagation();
                    if (isSelected) startTbMove(e, tb); else setSelectedTbId(tb.id);
                  }}
                  onDoubleClick={(e) => { e.stopPropagation(); if (tool === 'select') enterEditMode(tb.id); }}
                />
                {isEditing ? (
                  <div
                    ref={editRef}
                    contentEditable suppressContentEditableWarning
                    onInput={() => { if (editRef.current && editingTbId) updateTextBox(editingTbId, editRef.current.innerHTML); }}
                    onBlur={() => {
                      setTimeout(() => {
                        const active = document.activeElement;
                        if (active !== editRef.current && !toolbarRef.current?.contains(active)) exitEditMode();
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
                {isSelected && !isEditing && HANDLE_POSITIONS.map(({ handle, cx, cy, cursor }) => (
                  <div key={handle}
                    style={{ position: 'absolute', width: HANDLE_SIZE, height: HANDLE_SIZE,
                      left: cx * tb.width * AW - HANDLE_SIZE / 2, top: cy * tb.height * AH - HANDLE_SIZE / 2,
                      background: 'white', border: '2px solid #7C3AED', borderRadius: '50%', cursor, zIndex: 30 }}
                    onMouseDown={(e) => { e.stopPropagation(); startTbResize(e, tb, handle); }}
                  />
                ))}
              </div>
            );
          })}

          {/* Fabric.js path drawing overlay — always mounted so ref is ready; only interactive when pathTarget is set */}
          <div
            style={{ position: 'absolute', inset: 0, zIndex: 40,
              pointerEvents: pathTarget ? 'auto' : 'none',
              cursor: hoveredPathNode !== null ? 'grab' : 'crosshair' }}
            onMouseDown={onPathMouseDown}
            onMouseMove={onPathMouseMove}
            onMouseUp={onPathMouseUp}
            onMouseLeave={onPathMouseLeave}
          >
            <canvas
              ref={pathCanvasRef}
              style={{ position: 'absolute', inset: 0, background: 'transparent' }}
            />
            {/* Preview character animates along path */}
            {pathPreviewing && pathTarget && (() => {
              // Determine which character to render: human slot → boy player char; else pathTarget char
              const firstAnchorType = pathAnchors[0]?.characterType ?? 'creature';
              const previewChar = firstAnchorType === 'human'
                ? characters.find((c) => c.player_gender === 'boy')
                : characters.find((c) => c.id === pathTarget);
              const previewSrc = previewChar?.poses?.[0]?.frame1_svg_url ?? null;

              return (
                <div
                  ref={pathPreviewRef}
                  style={{ position: 'absolute', top: 0, left: 0,
                    width: 120, height: 120,
                    transformOrigin: 'center center',
                    pointerEvents: 'none' }}
                >
                  {previewSrc ? (
                    <img src={previewSrc} alt=""
                      style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
                  ) : (
                    /* Fallback dot when no SVG available */
                    <div style={{ width: '100%', height: '100%', background: '#7C3AED', borderRadius: '50%',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      color: 'white', fontSize: 20 }}>★</div>
                  )}
                </div>
              );
            })()}

            {/* Duration labels between nodes — shown during preview */}
            {pathPreviewing && pathAnchors.slice(0, -1).map((a, i) => {
              const next = pathAnchors[i + 1];
              const mx = (a.x + next.x) / 2;
              const my = (a.y + next.y) / 2;
              return (
                <div key={i}
                  style={{ position: 'absolute', left: mx, top: my,
                    transform: 'translate(-50%, -50%)',
                    background: 'rgba(0,0,0,0.65)', color: 'white',
                    fontSize: 11, fontFamily: 'monospace',
                    padding: '2px 6px', borderRadius: 4,
                    pointerEvents: 'none', whiteSpace: 'nowrap', zIndex: 50 }}>
                  {a.duration_ms < 1000 ? `${a.duration_ms}ms` : `${(a.duration_ms / 1000).toFixed(1)}s`}
                </div>
              );
            })}
          </div>

          {/* WYSIWYG toolbar */}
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
              <button title="Bold"      style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('bold'); }}><b>B</b></button>
              <button title="Italic"    style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('italic'); }}><i>I</i></button>
              <button title="Underline" style={tbtn} onMouseDown={(e) => { e.preventDefault(); exec('underline'); }}><u>U</u></button>
              <div style={{ width: 1, height: 20, background: '#e5e7eb', margin: '0 2px' }} />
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
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button ref={colorBtnRef} title="Text color" style={{ ...tbtn, flexDirection: 'column', gap: 1, height: 30, width: 26 }}
                  onMouseDown={(e) => { e.preventDefault(); setColorPickerOpen((o) => !o); }}>
                  <span style={{ fontWeight: 700, fontSize: 14, lineHeight: 1 }}>A</span>
                  <div style={{ width: 16, height: 3, background: selectedColor, borderRadius: 1 }} />
                </button>
                {colorPickerOpen && (
                  <div ref={colorPickerRef}
                    style={{ position: 'absolute', top: '110%', left: '50%', transform: 'translateX(-50%)',
                      background: 'white', border: '1px solid #e5e7eb', borderRadius: 8,
                      boxShadow: '0 4px 16px rgba(0,0,0,0.18)', padding: 8, zIndex: 300,
                      display: 'grid', gridTemplateColumns: 'repeat(6, 22px)', gap: 4 }}>
                    {COLOR_PALETTE.map((color) => (
                      <button key={color}
                        style={{ width: 22, height: 22, borderRadius: 4, cursor: 'pointer', background: color,
                          border: color === selectedColor ? '2px solid #7C3AED' : '1.5px solid #d1d5db', boxSizing: 'border-box' }}
                        onMouseDown={(e) => { e.preventDefault(); exec('foreColor', color); setSelectedColor(color); setColorPickerOpen(false); }}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div style={{ width: 1, height: 20, background: '#e5e7eb', margin: '0 2px' }} />
              <button style={{ ...tbtn, fontSize: 11, color: '#6b7280', padding: '2px 6px', whiteSpace: 'nowrap' }}
                onMouseDown={(e) => { e.preventDefault(); exitEditMode(); }}>Done</button>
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

      {/* Path drawing toolbar — horizontal bar below the artboard */}
      {pathTarget && (
        <div className="shrink-0 bg-white border border-gray-200 rounded-lg px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-xs font-semibold text-primary-700 uppercase tracking-wide whitespace-nowrap">
            Drawing Path
          </span>

          {selectedPathNode !== null && pathAnchors[selectedPathNode] && (
            <>
              <div className="w-px h-5 bg-gray-200" />
              {/* Per-node character controls */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-xs font-semibold text-red-500 whitespace-nowrap">
                  Node {selectedPathNode + 1}
                </span>

                {/* Character type */}
                <div className="flex items-center gap-3">
                  <span className="text-xs text-gray-500 whitespace-nowrap">Type</span>
                  {(['human', 'creature'] as const).map((ct) => (
                    <label key={ct} className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer whitespace-nowrap">
                      <input
                        type="radio"
                        name={`node-chartype-${selectedPathNode}`}
                        value={ct}
                        checked={pathAnchors[selectedPathNode].characterType === ct}
                        onChange={() => updateAnchorProp(selectedPathNode, { characterType: ct })}
                        className="accent-primary-600"
                      />
                      {ct.charAt(0).toUpperCase() + ct.slice(1)}
                    </label>
                  ))}
                </div>

                {/* Pose */}
                <label className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap">
                  Pose
                  <select
                    value={pathAnchors[selectedPathNode].pose}
                    onChange={(e) => updateAnchorProp(selectedPathNode, { pose: e.target.value as PathAnchor['pose'] })}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="border border-gray-200 rounded px-2 py-1 text-xs"
                  >
                    {POSE_TYPES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </label>

                {/* Flip */}
                <label className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pathAnchors[selectedPathNode].flipH ?? false}
                    onChange={() => updateAnchorProp(selectedPathNode, { flipH: !pathAnchors[selectedPathNode].flipH })}
                    className="accent-primary-600"
                  />
                  Flip
                </label>

                {/* Scale */}
                <label className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap">
                  Scale
                  <input
                    type="number"
                    min={10} max={300} step={5}
                    value={Math.round(pathAnchors[selectedPathNode].scale * 100)}
                    onChange={(e) => { const v = parseFloat(e.target.value); if (isFinite(v) && v >= 10) updateAnchorProp(selectedPathNode, { scale: v / 100 }); }}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="w-16 border border-gray-200 rounded px-2 py-1 text-xs"
                  />
                  <span>%</span>
                </label>

                {/* Duration to next node */}
                {selectedPathNode < pathAnchors.length - 1 && (
                  <label className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap">
                    → Duration
                    <input
                      type="number"
                      min={100} max={30000} step={100}
                      value={pathAnchors[selectedPathNode].duration_ms}
                      onChange={(e) => { const v = parseInt(e.target.value, 10); if (isFinite(v) && v >= 100) updateAnchorProp(selectedPathNode, { duration_ms: v }); }}
                      onKeyDown={(e) => e.stopPropagation()}
                      className="w-20 border border-gray-200 rounded px-2 py-1 text-xs"
                    />
                    <span>ms</span>
                  </label>
                )}

                {/* Easing to next node */}
                {selectedPathNode < pathAnchors.length - 1 && (
                  <label className="flex items-center gap-2 text-xs text-gray-600 whitespace-nowrap">
                    → Easing
                    <select
                      value={pathAnchors[selectedPathNode].timing}
                      onChange={(e) => updateAnchorProp(selectedPathNode, { timing: e.target.value })}
                      className="border border-gray-200 rounded px-2 py-1 text-xs"
                    >
                      {TIMING_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </label>
                )}
              </div>
            </>
          )}

          <div className="w-px h-5 bg-gray-200" />

          <div className="flex gap-2">
            <AdminButton size="sm" variant="secondary" onClick={handleUndo} disabled={!canUndo}>Undo</AdminButton>
            <AdminButton size="sm" variant="secondary" onClick={handlePathClear} disabled={pathAnchors.length === 0}>Clear</AdminButton>
          </div>

          <div className="w-px h-5 bg-gray-200" />

          <div className="flex gap-2">
            <AdminButton size="sm" variant="secondary" disabled={!pathD} onClick={() => setPathPreviewing((p) => !p)}>
              {pathPreviewing ? 'Stop Preview' : 'Preview'}
            </AdminButton>
            <AdminButton size="sm" disabled={!pathD} onClick={handlePathSave}>Save Path</AdminButton>
            <AdminButton size="sm" variant="secondary" onClick={handlePathCancel}>Cancel</AdminButton>
          </div>

          {pathD && (
            <p className="text-xs text-gray-400 font-mono truncate ml-auto" title={pathD}>
              {pathD.slice(0, 60)}{pathD.length > 60 ? '…' : ''}
            </p>
          )}
        </div>
      )}

      </div>
    </div>
  );
}

const tbtn: React.CSSProperties = {
  width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 4, border: '1px solid transparent', background: 'transparent',
  cursor: 'pointer', fontSize: 13, flexShrink: 0,
};
