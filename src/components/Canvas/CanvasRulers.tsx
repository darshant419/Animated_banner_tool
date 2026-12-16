import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type Konva from 'konva';
import { getSelectedIds, useDesignStore, type Artboard, type Guide } from '../../store/designStore';
import { useCanvasView } from '../../store/canvasViewStore';
import {
  RULER_SIZE,
  SNAP_SCREEN_PX,
  addGuides,
  boxStops,
  formatRulerValue,
  moveGuide,
  newGuideId,
  pickRulerStep,
  removeGuide,
  rulerTicks,
  snapGuidePosition,
} from '../../utils/rulerGuides';

/**
 * Rulers along the canvas's top and left edges, and the ruler guides of the
 * size being edited (Figma / Photoshop style):
 *
 * - The rulers count banner pixels from the artboard's top-left corner, follow
 *   zoom and scrolling, shade the artboard's extent and mark the selection.
 * - Drag down from the top ruler for a horizontal guide, right from the left
 *   ruler for a vertical one. Guides snap to the artboard's edges and centre
 *   and to layer edges, and layers snap to guides.
 * - Drag a guide to move it, back onto its ruler (or off the canvas) to
 *   remove it; double-click to type an exact position; right-click removes it.
 *
 * Everything is positioned imperatively from the board's on-screen box in the
 * same frame the board moves (scroll, zoom, a side panel sliding, the timeline
 * resizing), so the lines never trail the artboard.
 */

const R = RULER_SIZE;
const GUIDE_COLOR = '#f43f5e';
const SELECTION_COLOR = '14, 165, 233';
/** Half the grab width of a guide line, screen px. */
const GUIDE_GRAB = 3;
const FAR = 50000;

type Axis = Guide['axis'];

interface CanvasRulersProps {
  board: Artboard;
  zoom: number;
  workspaceRef: React.RefObject<HTMLDivElement | null>;
  getStage: () => Konva.Stage | undefined;
}

interface Drag {
  id: string;
  axis: Axis;
  isNew: boolean;
  moved: boolean;
  startX: number;
  startY: number;
  stops: number[];
  /** The latest draft (the pointer-up handler may run before a re-render). */
  last: Draft | null;
}

interface Draft {
  id: string;
  axis: Axis;
  pos: number;
  isNew: boolean;
  remove: boolean;
  snapped: boolean;
  /** Pointer, relative to the overlay. */
  px: number;
  py: number;
}

interface Editor {
  id: string;
  axis: Axis;
  value: string;
  left: number;
  top: number;
}

type Rect = { x: number; y: number; width: number; height: number };

/** The artboard on screen inside the workspace (the single-size view has one). */
const boardIn = (workspace: HTMLElement | null): HTMLElement | null =>
  workspace?.querySelector<HTMLElement>('[data-canvas-board]') ?? null;

const findNode = (stage: Konva.Stage, id: string): Konva.Node | undefined =>
  stage.findOne((n: Konva.Node) => n.id() === id && n.getClassName() !== 'Transformer');

/** A node's box in banner pixels (the layer's space), as drawn right now. */
const nodeRect = (node: Konva.Node): Rect | null => {
  const layer = node.getLayer();
  const r = layer ? node.getClientRect({ relativeTo: layer }) : node.getClientRect();
  return Number.isFinite(r.x) && Number.isFinite(r.width) ? r : null;
};

export const CanvasRulers: React.FC<CanvasRulersProps> = ({ board, zoom, workspaceRef, getStage }) => {
  const showRulers = useCanvasView((s) => s.showRulers);
  const showGuides = useCanvasView((s) => s.showGuides);
  const lockGuides = useCanvasView((s) => s.lockGuides);
  const setPref = useCanvasView((s) => s.setPref);
  const setArtboardGuides = useDesignStore((s) => s.setArtboardGuides);

  const hostRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLCanvasElement>(null);
  const leftRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  // What the imperative drawing reads: refreshed after every render.
  const live = useRef({ board, zoom, showRulers, draft: null as Draft | null, getStage });
  const geo = useRef({ ox: 0, oy: 0, w: 0, h: 0 });
  const rafRef = useRef(0);
  // The drawing routines, refreshed after every render so the listeners
  // (attached once) always call the current ones.
  const fns = useRef({ measure: () => {}, draw: () => {} });

  const guides = board.guides ?? [];

  const boardElement = () => boardIn(workspaceRef.current);

  /** Union of the selected layers' boxes, banner px. */
  const selectionRect = (): Rect | null => {
    const stage = live.current.getStage();
    if (!stage) return null;
    let box: { x1: number; y1: number; x2: number; y2: number } | null = null;
    for (const id of getSelectedIds(useDesignStore.getState())) {
      const node = findNode(stage, id);
      const r = node && nodeRect(node);
      if (!r) continue;
      box = box
        ? { x1: Math.min(box.x1, r.x), y1: Math.min(box.y1, r.y), x2: Math.max(box.x2, r.x + r.width), y2: Math.max(box.y2, r.y + r.height) }
        : { x1: r.x, y1: r.y, x2: r.x + r.width, y2: r.y + r.height };
    }
    return box ? { x: box.x1, y: box.y1, width: box.x2 - box.x1, height: box.y2 - box.y1 } : null;
  };

  const drawRuler = (canvas: HTMLCanvasElement | null, axis: Axis, selection: Rect | null) => {
    if (!canvas) return;
    const { zoom: z, board: b, draft: d } = live.current;
    const g = geo.current;
    const length = Math.max(0, Math.round((axis === 'x' ? g.w : g.h) - R));
    const dpr = window.devicePixelRatio || 1;
    const cssW = axis === 'x' ? length : R;
    const cssH = axis === 'x' ? R : length;
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx || length === 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    const ink = getComputedStyle(canvas).color || '#94a3b8';
    // Banner position → px along this ruler.
    const origin = (axis === 'x' ? g.ox : g.oy) - R;
    const at = (v: number) => origin + v * z;
    const band = (from: number, to: number) => {
      const a = Math.max(0, at(from));
      const e = Math.min(length, at(to));
      if (e <= a) return;
      if (axis === 'x') ctx.fillRect(a, 0, e - a, R);
      else ctx.fillRect(0, a, R, e - a);
    };

    // The artboard's extent.
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.09;
    band(0, axis === 'x' ? b.width : b.height);
    ctx.globalAlpha = 1;

    // The selection's extent, with its edges marked.
    if (selection) {
      const s0 = axis === 'x' ? selection.x : selection.y;
      const s1 = s0 + (axis === 'x' ? selection.width : selection.height);
      ctx.fillStyle = `rgba(${SELECTION_COLOR}, 0.22)`;
      band(s0, s1);
      ctx.fillStyle = `rgb(${SELECTION_COLOR})`;
      for (const v of [s0, s1]) {
        const p = Math.round(at(v));
        if (p < 0 || p > length) continue;
        if (axis === 'x') ctx.fillRect(p, 0, 1, R);
        else ctx.fillRect(0, p, R, 1);
      }
    }

    // Ticks and labels.
    const step = pickRulerStep(z);
    const ticks = rulerTicks(-origin / z, (length - origin) / z, step);
    ctx.fillStyle = ink;
    ctx.font = '9px ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textBaseline = 'top';
    for (const t of ticks) {
      const p = Math.round(at(t.value));
      const size = t.kind === 'major' ? R : t.kind === 'mid' ? 7 : 4;
      ctx.globalAlpha = t.kind === 'major' ? 0.75 : 0.5;
      if (axis === 'x') ctx.fillRect(p, R - size, 1, size);
      else ctx.fillRect(R - size, p, size, 1);
      if (t.kind !== 'major') continue;
      ctx.globalAlpha = 0.95;
      const label = formatRulerValue(t.value);
      if (axis === 'x') {
        ctx.textAlign = 'left';
        ctx.fillText(label, p + 3, 2);
      } else {
        // Reads bottom-to-top, just below its tick.
        ctx.save();
        ctx.translate(2, p + 3);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'right';
        ctx.fillText(label, 0, 0);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;

    // Where a guide being dragged will land.
    if (d && !d.remove && d.axis === (axis === 'x' ? 'x' : 'y')) {
      const p = Math.round(at(d.pos));
      ctx.fillStyle = GUIDE_COLOR;
      if (axis === 'x') ctx.fillRect(p - 1, 0, 2, R);
      else ctx.fillRect(0, p - 1, R, 2);
    }
  };

  // Fresh closures for the listeners, every render.
  useLayoutEffect(() => {
    live.current = { board, zoom, showRulers, draft, getStage };
    fns.current.draw = () => {
      rafRef.current = 0;
      if (!live.current.showRulers) return;
      const selection = selectionRect();
      drawRuler(topRef.current, 'x', selection);
      drawRuler(leftRef.current, 'y', selection);
    };
    fns.current.measure = () => {
      const host = hostRef.current;
      const ws = workspaceRef.current;
      const boardEl = boardElement();
      if (!host || !ws || !boardEl) return;
      const h = host.getBoundingClientRect();
      const b = boardEl.getBoundingClientRect();
      geo.current = { ox: b.left - h.left, oy: b.top - h.top, w: h.width, h: h.height };
      const inset = live.current.showRulers ? R : 0;
      if (originRef.current) originRef.current.style.transform = `translate(${b.left - h.left - inset}px, ${b.top - h.top - inset}px)`;
      if (clipRef.current) {
        // Keep the guides off the workspace's scrollbars.
        clipRef.current.style.right = `${Math.max(0, ws.offsetWidth - ws.clientWidth)}px`;
        clipRef.current.style.bottom = `${Math.max(0, ws.offsetHeight - ws.clientHeight)}px`;
      }
      fns.current.draw();
    };
    fns.current.measure();
  });

  // Follow the board: scrolling, resizing, zoom, panels sliding, the timeline
  // being dragged taller, and the selection being moved or resized.
  useEffect(() => {
    const ws = workspaceRef.current;
    const host = hostRef.current;
    if (!ws || !host) return;
    const measure = () => fns.current.measure();
    const schedule = () => {
      if (!rafRef.current) rafRef.current = requestAnimationFrame(() => fns.current.draw());
    };
    const ro = new ResizeObserver(measure);
    ro.observe(ws);
    ro.observe(host);
    const boardEl = boardIn(ws);
    if (boardEl) ro.observe(boardEl);
    ws.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const unsubscribe = useDesignStore.subscribe((s, p) => {
      if (s.selectedIds !== p.selectedIds || s.selectedId !== p.selectedId || s.elements !== p.elements || s.playheadTime !== p.playheadTime) schedule();
    });
    // Konva's drag / transform events don't reach the stage, so follow the
    // pointer over the stage while a button is held.
    const container = getStage()?.container();
    const onMove = (e: PointerEvent) => { if (e.buttons) schedule(); };
    container?.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', schedule);
    return () => {
      ro.disconnect();
      ws.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      unsubscribe();
      container?.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', schedule);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
    // The board element and stage are replaced when another size is opened.
  }, [board.id, workspaceRef, getStage]);

  // Close the position editor on a click elsewhere.
  useEffect(() => {
    if (!editor) return;
    const onDown = (e: PointerEvent) => {
      if (editorRef.current && !editorRef.current.contains(e.target as Node)) setEditor(null);
    };
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, [editor]);

  /** Banner position under the pointer on an axis. */
  const posAt = (axis: Axis, clientX: number, clientY: number) => {
    const b = boardElement()?.getBoundingClientRect();
    if (!b) return 0;
    return axis === 'x' ? (clientX - b.left) / zoom : (clientY - b.top) / zoom;
  };

  /** Artboard edges and centre, and every visible layer's edges and centre. */
  const snapStops = (axis: Axis): number[] => {
    const size = axis === 'x' ? board.width : board.height;
    const stops = boxStops(0, size);
    const stage = getStage();
    if (stage) {
      for (const el of useDesignStore.getState().elements) {
        if (el.visible === false) continue;
        const node = findNode(stage, el.id);
        const r = node && nodeRect(node);
        if (r) stops.push(...(axis === 'x' ? boxStops(r.x, r.width) : boxStops(r.y, r.height)));
      }
    }
    return stops;
  };

  const startDrag = (e: React.PointerEvent, axis: Axis, guide: Guide | null) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setEditor(null);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    dragRef.current = {
      id: guide?.id ?? newGuideId(),
      axis,
      isNew: !guide,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      stops: snapStops(axis),
      last: null,
    };
    if (!guide && !showGuides) setPref('showGuides', true);
    updateDrag(e);
  };

  const updateDrag = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const host = hostRef.current?.getBoundingClientRect();
    if (!drag || !host) return;
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 2) drag.moved = true;
    const px = e.clientX - host.left;
    const py = e.clientY - host.top;
    const outside = px < 0 || py < 0 || px > host.width || py > host.height;
    // Back on (or still on) the guide's own ruler, or off the canvas: remove.
    const onRuler = showRulers && (drag.axis === 'x' ? px < R : py < R);
    const { pos, snapped } = snapGuidePosition(posAt(drag.axis, e.clientX, e.clientY), drag.stops, SNAP_SCREEN_PX / zoom);
    drag.last = { id: drag.id, axis: drag.axis, pos, isNew: drag.isNew, remove: outside || onRuler, snapped, px, py };
    setDraft(drag.last);
  };

  const endDrag = (e: React.PointerEvent, cancel = false) => {
    const drag = dragRef.current;
    dragRef.current = null;
    const d = drag?.last ?? null;
    setDraft(null);
    try { (e.currentTarget as Element).releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (!drag || !d || cancel || !drag.moved) return;
    if (d.remove) {
      if (!drag.isNew) setArtboardGuides(board.id, removeGuide(guides, drag.id));
    } else if (drag.isNew) {
      setArtboardGuides(board.id, addGuides(guides, [{ axis: drag.axis, pos: d.pos }]));
    } else {
      setArtboardGuides(board.id, moveGuide(guides, drag.id, d.pos));
    }
  };

  const openEditor = (e: React.MouseEvent, guide: Guide) => {
    e.preventDefault();
    e.stopPropagation();
    const host = hostRef.current?.getBoundingClientRect();
    if (!host) return;
    setEditor({
      id: guide.id,
      axis: guide.axis,
      value: formatRulerValue(guide.pos),
      left: Math.min(e.clientX - host.left + 10, host.width - 220),
      top: Math.min(e.clientY - host.top + 10, host.height - 110),
    });
  };

  const commitEditor = () => {
    if (!editor) return;
    const value = Number(editor.value);
    if (editor.value.trim() !== '' && Number.isFinite(value)) setArtboardGuides(board.id, moveGuide(guides, editor.id, value));
    setEditor(null);
  };

  const wheel = (e: React.WheelEvent) => workspaceRef.current?.scrollBy(e.deltaX, e.deltaY);

  // The guides on screen, with the one being dragged at its new spot.
  const shown: Array<Guide & { faded?: boolean; active?: boolean }> = guides.map((g) =>
    draft && draft.id === g.id ? { ...g, pos: draft.pos, faded: draft.remove, active: true } : g);
  if (draft?.isNew && !draft.remove) shown.push({ id: draft.id, axis: draft.axis, pos: draft.pos, active: true });
  const inset = showRulers ? R : 0;
  const rulerClass = 'absolute pointer-events-auto bg-ui-850 text-gray-400 border-ui-600 select-none touch-none';

  return (
    <div ref={hostRef} className="absolute inset-0 z-40 pointer-events-none" data-canvas-rulers>
      {/* Guides, clipped to the workspace (under the rulers, off the scrollbars). */}
      <div ref={clipRef} className="absolute overflow-hidden pointer-events-none" style={{ left: inset, top: inset, right: 0, bottom: 0 }}>
        <div ref={originRef} className="absolute left-0 top-0" style={{ width: 0, height: 0 }}>
          {(showGuides || draft) && shown.map((g) => {
            const p = g.pos * zoom;
            const vertical = g.axis === 'x';
            const interactive = !lockGuides || g.active;
            return (
              <div
                key={g.id}
                data-guide={g.axis}
                data-guide-pos={g.pos}
                className={`absolute group/guide ${interactive ? 'pointer-events-auto' : 'pointer-events-none'} ${vertical ? 'cursor-col-resize' : 'cursor-row-resize'} touch-none`}
                style={vertical
                  ? { left: p - GUIDE_GRAB, top: -FAR, width: GUIDE_GRAB * 2 + 1, height: FAR * 2 }
                  : { top: p - GUIDE_GRAB, left: -FAR, height: GUIDE_GRAB * 2 + 1, width: FAR * 2 }}
                title={lockGuides ? undefined : `${vertical ? 'Vertical' : 'Horizontal'} guide at ${vertical ? 'X' : 'Y'} ${formatRulerValue(g.pos)}. Drag to move, drag onto the ruler to remove, double-click to type a position, right-click to remove.`}
                onPointerDown={(e) => { if (!lockGuides) startDrag(e, g.axis, guides.find((x) => x.id === g.id) ?? null); }}
                onPointerMove={updateDrag}
                onPointerUp={(e) => endDrag(e)}
                onPointerCancel={(e) => endDrag(e, true)}
                onDoubleClick={(e) => { if (!lockGuides) openEditor(e, g); }}
                onContextMenu={(e) => {
                  if (lockGuides) return;
                  e.preventDefault();
                  setArtboardGuides(board.id, removeGuide(guides, g.id));
                }}
              >
                <div
                  className={`absolute ${g.active ? '' : 'group-hover/guide:opacity-100'}`}
                  style={{
                    background: GUIDE_COLOR,
                    opacity: g.faded ? 0.3 : g.active ? 1 : 0.85,
                    ...(vertical
                      ? { left: GUIDE_GRAB, top: 0, width: 1, height: '100%' }
                      : { top: GUIDE_GRAB, left: 0, height: 1, width: '100%' }),
                    boxShadow: g.active ? `0 0 0 0.5px ${GUIDE_COLOR}` : undefined,
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {showRulers && (
        <>
          <div
            className={`${rulerClass} border-b cursor-row-resize`}
            style={{ left: R, top: 0, right: 0, height: R }}
            title="Drag down to add a horizontal guide"
            onPointerDown={(e) => startDrag(e, 'y', null)}
            onPointerMove={updateDrag}
            onPointerUp={(e) => endDrag(e)}
            onPointerCancel={(e) => endDrag(e, true)}
            onWheel={wheel}
            data-ruler="top"
          >
            <canvas ref={topRef} className="block" />
          </div>
          <div
            className={`${rulerClass} border-r cursor-col-resize`}
            style={{ left: 0, top: R, bottom: 0, width: R }}
            title="Drag right to add a vertical guide"
            onPointerDown={(e) => startDrag(e, 'x', null)}
            onPointerMove={updateDrag}
            onPointerUp={(e) => endDrag(e)}
            onPointerCancel={(e) => endDrag(e, true)}
            onWheel={wheel}
            data-ruler="left"
          >
            <canvas ref={leftRef} className="block" />
          </div>
          <div
            className={`${rulerClass} border-r border-b flex items-center justify-center text-[8px] leading-none`}
            style={{ left: 0, top: 0, width: R, height: R }}
            title="Rulers in banner pixels, from the artboard's top-left corner"
          >
            px
          </div>
        </>
      )}

      {draft && (
        <div
          className="absolute pointer-events-none px-1.5 py-0.5 rounded text-[10px] font-mono font-medium text-white shadow whitespace-nowrap"
          style={{ left: draft.px + 12, top: draft.py + 12, background: draft.remove ? 'rgb(71, 85, 105)' : GUIDE_COLOR }}
          data-guide-label
        >
          {draft.remove
            ? draft.isNew ? 'Drag onto the canvas' : 'Release to remove'
            : `${draft.axis === 'x' ? 'X' : 'Y'} ${formatRulerValue(draft.pos)}${draft.snapped ? ' · snapped' : ''}`}
        </div>
      )}

      {editor && (
        <div
          ref={editorRef}
          className="absolute pointer-events-auto w-[210px] rounded-lg border border-ui-600 bg-ui-850 p-2.5 shadow-xl"
          style={{ left: editor.left, top: editor.top }}
          data-guide-editor
        >
          <label className="block text-[11px] font-medium text-gray-300 mb-1.5">
            {editor.axis === 'x' ? 'Vertical guide · X' : 'Horizontal guide · Y'} (px)
          </label>
          <input
            autoFocus
            type="number"
            step="1"
            value={editor.value}
            onChange={(e) => setEditor({ ...editor, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitEditor();
              else if (e.key === 'Escape') setEditor(null);
              e.stopPropagation();
            }}
            className="w-full rounded-md border border-ui-600 bg-ui-900 px-2 py-1 text-xs font-mono text-gray-100 outline-none focus:border-red-500"
          />
          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setArtboardGuides(board.id, removeGuide(guides, editor.id));
                setEditor(null);
              }}
              className="rounded-md px-2 py-1 text-[11px] text-red-400 hover:bg-red-500/10"
            >
              Remove
            </button>
            <button type="button" onClick={commitEditor} className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-700">
              Set
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
