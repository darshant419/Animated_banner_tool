import React, { useRef, useEffect, useLayoutEffect, useState, useCallback, useMemo } from 'react';
import {
  Play, Pause, Eye, EyeOff, Lock, Unlock, Square, Circle,
  Image as ImageIcon, ScrollText, Shapes, Code2, Repeat, Trash2,
  Sparkles, Plus, Minus, SkipBack, Magnet, Maximize2, Sliders,
  LogIn, LogOut, Timer, Video, Type, PanelTop, ChevronDown, ChevronRight, Slash,
  Group as GroupIcon, Ungroup as UngroupIcon, ClipboardCopy, ClipboardPaste,
  ChevronsUp, ChevronsDown,
} from 'lucide-react';
import { useMediaQuery, BREAKPOINTS } from '../../hooks/useMediaQuery';
import { useDesignStore, getSelectedIds, planAutoKeyMotion, type DesignElement } from '../../store/designStore';
import {
  buildFrontFirstRows,
  moveFrontFirstRow,
  rowSpan,
  getShiftableStart,
  shiftElementTiming,
  type LayerRow,
} from '../../utils/layerGroups';
import { seekAllMasters } from '../Canvas/AnimationHelpers';
import {
  getElementBaseState,
  getElementPoseAt,
  type ElementAnimationSegment,
} from '../../utils/keyframes';
import { buildTrackModel, type TrackModel, type TrackSegment } from './trackModel';
import { MIN_ON_SCREEN, canSetStart, entranceMovePatch, layerEndPatch, layerStartPatch } from '../../utils/layerLifetime';
import {
  TIMELINE_KEY_STEP,
  TIMELINE_MIN_HEIGHT,
  LAYER_COLUMN_MIN_WIDTH,
  clampLayerColumnWidth,
  clampTimelineHeight,
  loadLayerColumnWidth,
  saveLayerColumnWidth,
  loadTimelineHeight,
  maxTimelineHeight,
  saveTimelineHeight,
} from '../../utils/timelineHeight';
import { PANEL_SLIDE_EVENT } from '../Layout/SidePanelSlot';

/** Tells the canvas its height is changing, so it holds the stage still meanwhile. */
const announceCanvasResize = (active: boolean) =>
  window.dispatchEvent(new CustomEvent(PANEL_SLIDE_EVENT, { detail: active }));
/** The panel's own height transition, plus a little. */
const HEIGHT_EASE_MS = 220;

/*
 * Timeline — TheBrief-style layout:
 *  - compact layer rows (type icon + name; eye / lock / delete on hover),
 *  - one "lifetime" pill per layer tinted by layer type, with a solid entrance
 *    block at its start and an exit block at its end,
 *  - loop / timed blocks striped inside the pill, the text effect as a thin
 *    strip along its bottom edge, manual keyframes as diamonds on top,
 *  - a ruler that runs past the banner end, with a draggable end marker and
 *    the time after it greyed out.
 */

const ROW_H = 32;
const RULER_H = 30;
const PILL_H = 22;
const DEFAULT_PPS = 100;
const MIN_PPS = 20;
const MAX_PPS = 240;

const ACCENT = '#f26b4b';
const PANEL_BG = 'rgb(var(--ui-925))';
const TRACK_BG = 'rgb(var(--ui-950))';
const LINE = 'rgb(var(--ui-750))';

const layerIcon = (type: DesignElement['type'], size = 13) => {
  switch (type) {
    case 'text': return <span className="font-bold leading-none" style={{ fontSize: 10, letterSpacing: '-0.02em' }}>Aa</span>;
    case 'rect': return <Square size={size} />;
    case 'circle': return <Circle size={size} />;
    case 'line': return <Slash size={size} />;
    case 'image': return <ImageIcon size={size} />;
    case 'video': return <Video size={size} />;
    case 'isiScroll': return <ScrollText size={size} />;
    case 'piStrip': return <PanelTop size={size} />;
    case 'shape': return <Shapes size={size} />;
    case 'html': return <Code2 size={size} />;
  }
};

const elementLabel = (el: DesignElement) =>
  el.name || `${el.type.charAt(0).toUpperCase() + el.type.slice(1)} ${el.id.slice(-4)}`;

/** Hex colour + alpha byte (e.g. '#8b7cf6', 0.2 → '#8b7cf633'). */
const alpha = (hex: string, a: number) =>
  hex + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

const GROUP_COLOR = '#a3a3c2';
/** Indent of a group member's row in the layer list. */
const GROUP_INDENT = 16;

/** Inline rename box for a group or layer row: Enter or click away saves, Esc cancels. */
const GroupNameInput = ({ value, onCommit, onCancel }: { value: string; onCommit: (v: string) => void; onCancel: () => void }) => {
  const [text, setText] = useState(value);
  // Finish once: Esc must not be followed by a save when the box unmounts and blurs.
  const done = useRef(false);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) onCommit(text);
    else onCancel();
  };
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => finish(true)}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
      }}
      className="flex-1 min-w-0 text-[11.5px] rounded px-1 py-0.5 focus:outline-none"
      style={{ background: 'rgb(var(--ui-800))', border: `1px solid ${ACCENT}`, color: 'rgb(var(--ui-50))' }}
    />
  );
};

const MIN_DURATION = 0.5;
const MAX_DURATION = 60;

/**
 * Banner duration in seconds. Typing is free (the box may be empty or hold
 * "0" for a moment); a valid duration applies as it is typed, and leaving the
 * field or Enter settles the rest (clamped, or the old value back).
 * ↑ / ↓ step by half a second.
 */
const DurationInput = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(MAX_DURATION, Math.max(MIN_DURATION, n));
  const finish = (raw: string) => {
    const n = Number(raw.trim().replace(',', '.'));
    if (raw.trim() !== '' && Number.isFinite(n) && clamp(n) !== value) onChange(clamp(n));
    setDraft(null);
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label="Banner duration (seconds)"
      data-duration-input
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = Number(raw.trim().replace(',', '.'));
        if (raw.trim() !== '' && Number.isFinite(n) && n === clamp(n) && n !== value) onChange(n);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(e.currentTarget.value);
        else if (e.key === 'Escape') setDraft(null);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          setDraft(null);
          onChange(clamp(Math.round((value + (e.key === 'ArrowUp' ? 0.5 : -0.5)) * 2) / 2));
        }
      }}
      className="w-10 bg-transparent text-[11px] font-semibold font-mono focus:outline-none"
      style={{ color: 'rgb(var(--ui-50))' }}
    />
  );
};

export const Timeline: React.FC = () => {
  const {
    elements,
    selectedId,
    selectedIds,
    selectedKeyframe,
    autoKeyframe,
    autoKeyFrom,
    toggleAutoKeyframe,
    recordCanvasKeyframe,
    playheadTime,
    isPlaying,
    totalDuration,
    loop,
    setPlayheadTime,
    setIsPlaying,
    setTotalDuration,
    setLoop,
    selectElement,
    setSelection,
    toggleSelection,
    selectKeyframe,
    addKeyframe,
    updateKeyframe,
    toggleVisibility,
    toggleLock,
    removeElement,
    updateElement,
    updateElements,
    setElementOrder,
    groupElements,
    ungroup,
    renameGroup,
    previewPaused,
    copyElements,
    pasteElements,
    clipboardLayers,
  } = useDesignStore();

  // ── Layer groups ──
  const selection = useMemo(() => getSelectedIds({ selectedId, selectedIds }), [selectedId, selectedIds]);
  const selectedSet = useMemo(() => new Set(selection), [selection]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null);
  const [renamingLayer, setRenamingLayer] = useState<string | null>(null);
  // Front-most layer at the top, like the Layers panel; new layers appear first.
  const rows = useMemo(() => buildFrontFirstRows(elements, collapsedGroups), [elements, collapsedGroups]);
  const selectedGroupIds = useMemo(
    () => [...new Set(elements.filter((el) => selectedSet.has(el.id) && el.groupId).map((el) => el.groupId as string))],
    [elements, selectedSet],
  );
  const toggleCollapsed = (groupId: string) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  const groupSelection = () => {
    if (selection.length === 0) return;
    groupElements(selection);
  };
  const ungroupSelection = () => selectedGroupIds.forEach((id) => ungroup(id));
  const membersOf = (row: Extract<LayerRow, { kind: 'group' }>) =>
    row.memberIds.map((id) => elements.find((el) => el.id === id)).filter((el): el is DesignElement => Boolean(el));
  const selectRow = (row: LayerRow, additive: boolean) => {
    // Picking a layer row drops a picked keyframe, so Delete removes the layer.
    selectKeyframe(null);
    if (row.kind === 'element') {
      if (additive) toggleSelection(row.el.id);
      else selectElement(row.el.id);
      return;
    }
    if (!additive) { setSelection(row.memberIds); return; }
    const allIn = row.memberIds.every((id) => selectedSet.has(id));
    setSelection(allIn ? selection.filter((id) => !row.memberIds.includes(id)) : [...selection, ...row.memberIds.filter((id) => !selectedSet.has(id))]);
  };
  const toggleGroupVisibility = (row: Extract<LayerRow, { kind: 'group' }>) => {
    const members = membersOf(row);
    const show = members.every((el) => el.visible === false);
    updateElements(Object.fromEntries(members.map((el) => [el.id, { visible: show }])));
  };
  const toggleGroupLock = (row: Extract<LayerRow, { kind: 'group' }>) => {
    const members = membersOf(row);
    const lock = !members.every((el) => el.locked);
    updateElements(Object.fromEntries(members.map((el) => [el.id, { locked: lock }])));
  };

  // Dragging a group's bar shifts every member's timing together.
  const groupShiftRef = useRef<{ startX: number; base: DesignElement[]; minStart: number; lastDt: number } | null>(null);

  const [pps, setPps] = useState(DEFAULT_PPS);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const trackRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // `from`: where the playhead rested when the scrub began (auto-key motion start).
  const scrubRef = useRef<{ active: boolean; from: number }>({ active: false, from: 0 });
  const dragKfRef = useRef<{ elementId: string; keyframeId: string; offset: number } | null>(null);
  const dragSegmentRef = useRef<{
    elementId: string;
    segmentId: string;
    type: 'move' | 'move-entrance' | 'resize-end';
    startX: number;
    /** Value of the field the drag rewrites (delay / start), at drag start. */
    initialValue: number;
    initialDuration: number;
    /** The layer's cut (hideAt) at drag start: moving the entrance carries it along. */
    initialHideAt?: number;
    /** The layer at drag start. */
    base: DesignElement;
  } | null>(null);
  const endMarkerRef = useRef<{ pointerId: number } | null>(null);

  const rowDragRef = useRef<{
    id: string;
    fromIndex: number;
    span: number;
    pointerId: number;
    startY: number;
    side: 'left' | 'right';
    thresholdPassed: boolean;
    captured: boolean;
    overIndex: number;
  } | null>(null);
  const [rowDragOver, setRowDragOver] = useState<{ id: string; fromIndex: number; span: number; overIndex: number; dy: number } | null>(null);
  const leftRowsRef = useRef<HTMLDivElement>(null);
  const rightRowsRef = useRef<HTMLDivElement>(null);

  const lastTimeRef = useRef<number>(0);
  const needleRef = useRef<HTMLDivElement>(null);
  const rulerNeedleRef = useRef<HTMLDivElement>(null);
  const rulerHoverRef = useRef<HTMLDivElement>(null);
  const timecodeRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef(playheadTime);
  const scrubRafRef = useRef<number>(0);

  // During playback / scrubbing the needle + timecode are moved through the DOM
  // (updateNeedleDOM) and the canvases are seeked directly (seekAllMasters):
  // the store is NOT written per frame, because every whole-store subscriber
  // (layout, every artboard canvas, panels) re-rendered on each write and those
  // render spikes made playback and scrubbing stutter. React only renders the
  // settled time.
  const displayTime = playheadTime;

  // Responsive: shorter panel on short screens, narrower layer column and
  // icon-only header buttons on small widths, and a collapse toggle so the
  // canvas can take the full height.
  const isMd = useMediaQuery(BREAKPOINTS.md);
  const isLgW = useMediaQuery(BREAKPOINTS.lg);
  const isShort = useMediaQuery('(max-height: 760px)');
  const [collapsed, setCollapsed] = useState(false);
  // Drag the panel's top edge to make the timeline taller (up to nearly the
  // top of the editor) or shorter; the height is remembered on this device.
  const [customHeight, setCustomHeight] = useState<number | null>(loadTimelineHeight);
  const [available, setAvailable] = useState(0);
  const [resizing, setResizing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const resizeRef = useRef<{ startY: number; startH: number; height: number } | null>(null);
  const restoreHeightRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openHeight = available > 0
    ? clampTimelineHeight(customHeight ?? (isShort ? 210 : 280), available)
    : customHeight ?? (isShort ? 210 : 280);
  const maxOpenHeight = available > 0 ? maxTimelineHeight(available) : null;
  const isStretched = !collapsed && maxOpenHeight !== null && openHeight >= maxOpenHeight - 1;
  const panelHeight = collapsed ? 38 : openHeight;

  // The column the timeline shares with the canvas: its height caps ours.
  useLayoutEffect(() => {
    const column = rootRef.current?.parentElement;
    if (!column) return;
    const measure = () => setAvailable(column.clientHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(column);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      announceCanvasResize(false);
    }
  }, []);

  /** An animated height change (collapse, stretch, arrow keys): the canvas holds still until it settles. */
  const changeHeightSmoothly = (apply: () => void) => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    else announceCanvasResize(true);
    apply();
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      announceCanvasResize(false);
    }, HEIGHT_EASE_MS);
  };

  const setOpenHeight = (height: number | null) => {
    setCustomHeight(height);
    saveTimelineHeight(height);
  };

  const togglePanelCollapsed = () => changeHeightSmoothly(() => setCollapsed((v) => !v));

  /** Stretch the timeline to the top of the editor, or back to its last height. */
  const toggleStretch = () => changeHeightSmoothly(() => {
    if (isStretched) {
      setOpenHeight(restoreHeightRef.current);
      restoreHeightRef.current = null;
    } else {
      restoreHeightRef.current = collapsed ? customHeight : openHeight;
      setCollapsed(false);
      // Infinity-like: stays stretched when the window is resized.
      setOpenHeight(100000);
    }
  });

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startH = collapsed ? TIMELINE_MIN_HEIGHT : openHeight;
    resizeRef.current = { startY: e.clientY, startH, height: startH };
    if (collapsed) setCollapsed(false);
    restoreHeightRef.current = null;
    setResizing(true);
    announceCanvasResize(true);
  };
  const moveResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r) return;
    const column = rootRef.current?.parentElement?.clientHeight ?? window.innerHeight;
    r.height = clampTimelineHeight(r.startH + (r.startY - e.clientY), column);
    setCustomHeight(r.height);
  };
  const endResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r) return;
    resizeRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    setResizing(false);
    saveTimelineHeight(r.height);
    announceCanvasResize(false);
  };
  const resizeKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? TIMELINE_KEY_STEP * 4 : TIMELINE_KEY_STEP;
    const target =
      e.key === 'ArrowUp' ? openHeight + step :
      e.key === 'ArrowDown' ? openHeight - step :
      e.key === 'Home' ? TIMELINE_MIN_HEIGHT :
      e.key === 'End' ? 100000 : null;
    if (e.key === 'Enter') {
      e.preventDefault();
      toggleStretch();
      return;
    }
    if (target === null) return;
    e.preventDefault();
    e.stopPropagation();
    changeHeightSmoothly(() => {
      setCollapsed(false);
      setOpenHeight(available > 0 ? clampTimelineHeight(target, available) : target);
    });
  };
  // The layer-name column can be dragged wider (long layer names) or
  // narrower from its right edge; double-click puts it back. Remembered.
  const defaultColW = isMd ? 220 : 136;
  const [customColW, setCustomColW] = useState<number | null>(loadLayerColumnWidth);
  const [panelW, setPanelW] = useState(0);
  const [resizingCol, setResizingCol] = useState(false);
  const colResizeRef = useRef<{ startX: number; startW: number; width: number } | null>(null);
  const layerColW = customColW === null ? defaultColW : clampLayerColumnWidth(customColW, panelW);

  useLayoutEffect(() => {
    const panel = rootRef.current;
    if (!panel) return;
    const measure = () => setPanelW(panel.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  const startColResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    colResizeRef.current = { startX: e.clientX, startW: layerColW, width: layerColW };
    setResizingCol(true);
  };
  const moveColResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = colResizeRef.current;
    if (!r) return;
    r.width = clampLayerColumnWidth(r.startW + (e.clientX - r.startX), rootRef.current?.clientWidth ?? 0);
    setCustomColW(r.width);
  };
  const endColResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = colResizeRef.current;
    if (!r) return;
    colResizeRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    setResizingCol(false);
    saveLayerColumnWidth(r.width);
  };
  const colResizeKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 80 : 20;
    const target = e.key === 'ArrowRight' ? layerColW + step : e.key === 'ArrowLeft' ? layerColW - step : e.key === 'Home' ? LAYER_COLUMN_MIN_WIDTH : null;
    if (target === null) return;
    e.preventDefault();
    e.stopPropagation();
    const w = clampLayerColumnWidth(target, panelW);
    setCustomColW(w);
    saveLayerColumnWidth(w);
  };
  const resetColWidth = () => {
    setCustomColW(null);
    saveLayerColumnWidth(null);
  };

  const [viewW, setViewW] = useState(0);
  // The ruler runs past the banner end (TheBrief-style) so the end marker can
  // be dragged out to lengthen the banner.
  const rulerEnd = Math.max(totalDuration + 10, Math.ceil(Math.max(0, viewW - 40) / pps));
  const trackWidth = Math.max(viewW, rulerEnd * pps + 40);
  const [trackMinHeight, setTrackMinHeight] = useState(0);

  useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const measure = () => {
      setTrackMinHeight(el.clientHeight);
      setViewW(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      playheadRef.current = playheadTime;
    }
  }, [isPlaying, playheadTime]);

  const formatTimecode = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 100);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms.toString().padStart(2, '0')}`;
  };

  /** Directly update needle + ruler indicator + timecode via DOM (no React re-render). */
  const updateNeedleDOM = (t: number) => {
    const px = `${t * pps}px`;
    if (needleRef.current) needleRef.current.style.transform = `translateX(${px})`;
    if (rulerNeedleRef.current) rulerNeedleRef.current.style.left = px;
    if (timecodeRef.current) timecodeRef.current.textContent = formatTimecode(t);
  };

  useEffect(() => {
    if (!isPlaying) return;
    let raf: number;
    lastTimeRef.current = performance.now();
    // Play runs from the playhead; parked at the very end it starts over.
    if (playheadRef.current >= totalDuration - 0.001) {
      playheadRef.current = 0;
      updateNeedleDOM(0);
      seekAllMasters(0);
    }

    const tick = (now: number) => {
      if (!previewPaused) {
        const dt = Math.min((now - lastTimeRef.current) / 1000, 0.1);
        lastTimeRef.current = now;
        const next = playheadRef.current + dt;

        if (next >= totalDuration) {
          if (loop) {
            playheadRef.current = 0;
            updateNeedleDOM(0);
            seekAllMasters(0);
          } else {
            playheadRef.current = totalDuration;
            updateNeedleDOM(totalDuration);
            seekAllMasters(totalDuration);
            // setIsPlaying(false) adopts the live playhead (= totalDuration).
            setIsPlaying(false);
            return;
          }
        } else {
          playheadRef.current = next;
          updateNeedleDOM(next);
          seekAllMasters(next);
        }
      } else {
        lastTimeRef.current = now;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, totalDuration, loop, setIsPlaying, previewPaused, pps, updateNeedleDOM]);

  const timeFromEvent = useCallback(
    (clientX: number, snap = snapToGrid) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect) return 0;
      const offset = clientX - rect.left;
      let raw = Math.max(0, Math.min(totalDuration, offset / pps));
      if (snap) {
        const step = pps >= 120 ? 0.05 : 0.1;
        raw = Math.round(raw / step) * step;
      }
      return Math.round(raw * 100) / 100;
    },
    [pps, totalDuration, snapToGrid],
  );

  const scrubTo = (t: number, syncStore = true, motionFrom?: number) => {
    playheadRef.current = t;
    updateNeedleDOM(t);
    seekAllMasters(t);
    if (syncStore) setPlayheadTime(t, motionFrom);
  };

  const startScrub = (e: React.PointerEvent) => {
    scrubRef.current.active = true;
    scrubRef.current.from = useDesignStore.getState().playheadTime;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsPlaying(false);
    scrubTo(timeFromEvent(e.clientX, false), true, scrubRef.current.from);
  };

  /** Ghost line + time on the ruler under the pointer (DOM only, no re-render). */
  const showRulerHover = (clientX: number | null) => {
    const ghost = rulerHoverRef.current;
    if (!ghost) return;
    if (clientX === null) { ghost.style.display = 'none'; return; }
    const t = timeFromEvent(clientX, false);
    ghost.style.display = 'block';
    ghost.style.left = `${t * pps}px`;
    const label = ghost.firstElementChild as HTMLElement | null;
    if (label) label.textContent = `${t.toFixed(2)}s`;
  };

  const scrubMove = (e: React.PointerEvent) => {
    if (!scrubRef.current.active) return;
    const t = timeFromEvent(e.clientX, false);
    playheadRef.current = t;

    // Cancel any pending RAF from a previous pointer event within the same
    // frame so we coalesce to one seek per animation frame (smooth 60fps).
    if (scrubRafRef.current) cancelAnimationFrame(scrubRafRef.current);

    scrubRafRef.current = requestAnimationFrame(() => {
      scrubRafRef.current = 0;
      const curT = playheadRef.current;
      updateNeedleDOM(curT);
      seekAllMasters(curT);
      // The store is synced once on release (endScrub), not per frame.
    });
  };

  const endScrub = () => {
    if (!scrubRef.current.active) return;
    scrubRef.current.active = false;
    if (scrubRafRef.current) {
      cancelAnimationFrame(scrubRafRef.current);
      scrubRafRef.current = 0;
    }
    // Final sync: ensure canvas and store are at the exact release position
    const finalT = playheadRef.current;
    updateNeedleDOM(finalT);
    seekAllMasters(finalT);
    setPlayheadTime(finalT, scrubRef.current.from);
    // Scrubbing only moves the playhead; playback starts from the Play /
    // Preview buttons (or Space), never from a timeline click.
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      setIsPlaying(!isPlaying);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrubTo(Math.max(0, playheadTime - (e.shiftKey ? 0.5 : 0.1)));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrubTo(Math.min(totalDuration, playheadTime + (e.shiftKey ? 0.5 : 0.1)));
    } else if (e.key === 'Home') {
      e.preventDefault(); scrubTo(0);
    } else if (e.key === 'End') {
      e.preventDefault(); scrubTo(totalDuration);
    }
    // Delete / Backspace is handled once, by the editor (MainLayout): a picked
    // keyframe first, otherwise the selected layers.
  };

  const handleAddKeyframe = (el: DesignElement, offset = 0) => (e: React.MouseEvent) => {
    if (e.detail !== 2) return;
    const time = Math.max(0, timeFromEvent(e.clientX) - offset);
    const base = getElementBaseState(el);
    addKeyframe(el.id, {
      id: `kf-${Date.now()}`,
      time,
      x: base.x, y: base.y,
      opacity: base.opacity,
      rotation: base.rotation,
      scaleX: base.scaleX,
      scaleY: base.scaleY,
      blur: base.blur,
      easing: 'power1.inOut',
    });
  };

  const addKeyframeAtPlayhead = () => {
    if (!selectedId) return;
    const el = elements.find((x) => x.id === selectedId);
    if (!el) return;
    // Capture the pose on screen at the playhead (mid-move, mid-entrance…),
    // not the resting pose, so adding a keyframe never makes the layer jump.
    const pose = getElementPoseAt(el, playheadTime, totalDuration);
    const r2 = (v: number) => Math.round(v * 100) / 100;
    recordCanvasKeyframe(el.id, {
      x: r2(pose.x),
      y: r2(pose.y),
      scaleX: r2(pose.scaleX),
      scaleY: r2(pose.scaleY),
      rotation: r2(pose.rotation),
    }, undefined, { motionFrom: null });
  };

  const startDragKf = (el: DesignElement, kfId: string, offset = 0) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    selectKeyframe({ elementId: el.id, keyframeId: kfId });
    dragKfRef.current = { elementId: el.id, keyframeId: kfId, offset };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveDragKf = (e: React.PointerEvent) => {
    if (!dragKfRef.current) return;
    setIsPlaying(false);
    const time = Math.max(0, timeFromEvent(e.clientX) - dragKfRef.current.offset);
    updateKeyframe(dragKfRef.current.elementId, dragKfRef.current.keyframeId, { time });
  };

  const endDragKf = () => {
    dragKfRef.current = null;
  };

  /**
   * `move` slides the segment; on the entrance that means the whole layer
   * (the bar's body uses it). `move-entrance` (the entrance chip itself)
   * slides only the entrance: the exit and any cut stay where they are.
   */
  const startDragSegment = (
    el: DesignElement,
    segment: ElementAnimationSegment,
    type: 'move' | 'move-entrance' | 'resize-end',
  ) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    selectElement(el.id);
    let initialValue = 0;
    if (segment.id === 'enter' || segment.id === 'main') initialValue = el.enterDelay ?? el.animationDelay ?? 0;
    else if (segment.id === 'exit') initialValue = el.exitDelay || 0;
    else if (segment.id === 'text') initialValue = el.textAnimationDelay || 0;
else if (segment.id === 'loop-main') initialValue = el.animationDelay ?? 0;
    else if (segment.id === 'spin') initialValue = el.spin?.start ?? 0;
    else {
      const block = el.animations?.find((b) => b.id === segment.id);
      initialValue = block ? block.start : 0;
    }
    dragSegmentRef.current = {
      elementId: el.id,
      segmentId: segment.id,
      type,
      startX: e.clientX,
      initialValue,
      initialDuration: Math.max(0.1, segment.end - segment.start),
      initialHideAt: el.hideAt,
      base: el,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveDragSegment = (e: React.PointerEvent) => {
    if (!dragSegmentRef.current) return;
    const { elementId, segmentId, type, startX, initialValue, initialDuration, initialHideAt } = dragSegmentRef.current;
    // The automatic end-fade ("Disappear") is derived from the banner length,
    // not from a field the drag could rewrite, so it never re-times.
    if (segmentId === 'hide') return;
    const el = elements.find((x) => x.id === elementId);
    if (!el) return;
    const deltaSeconds = (e.clientX - startX) / pps;
    const snap = (v: number) => Math.max(0, Math.round(v * 20) / 20);
    if (type === 'move-entrance' && (segmentId === 'enter' || (segmentId === 'main' && !el.enterAnimation))) {
      // Re-timed from the layer as it was when the drag began, so the exit's
      // gap is worked out against its original start every move.
      const base = dragSegmentRef.current.base;
      updateElement(elementId, entranceMovePatch(base, snap(initialValue + deltaSeconds), totalDuration, segmentId === 'main'));
      return;
    }
    if (type === 'move' || type === 'move-entrance') {
      // Every field is a delay/offset: apply the drag delta to its value at
      // drag start (the exit's delay is a gap after the entrance, not an
      // absolute time, so writing the absolute start made it jump).
      const next = snap(initialValue + deltaSeconds);
      // Moving the entrance moves the whole layer: its cut (if any) comes along.
      const cut = initialHideAt !== undefined && initialHideAt > 0
        ? { hideAt: Math.max(0.01, Math.round((initialHideAt + next - initialValue) * 100) / 100) }
        : {};
      if (segmentId === 'enter') updateElement(elementId, { enterDelay: next, ...cut });
      else if (segmentId === 'main') {
        // A distinct main animation chains after the entrance: not movable.
        if (!el.enterAnimation) {
          updateElement(elementId, { enterDelay: next, animationDelay: next, ...cut });
        }
      } else if (segmentId === 'loop-main') {
        updateElement(elementId, { animationDelay: next });
      } else if (segmentId === 'exit') updateElement(elementId, { exitDelay: next });
      else if (segmentId === 'text') updateElement(elementId, { textAnimationDelay: next });
      else if (segmentId === 'spin') {
        // The whole spin slides: its stop time moves with its start.
        if (el.spin) {
          const shift = next - el.spin.start;
          updateElement(elementId, {
            spin: { ...el.spin, start: next, end: el.spin.end !== undefined ? Math.max(next + 0.1, el.spin.end + shift) : undefined },
          });
        }
      }
      else if (el.animations?.some((b) => b.id === segmentId)) {
        updateElement(elementId, {
          animations: el.animations.map((b) => (b.id === segmentId ? { ...b, start: next } : b)),
        });
      }
    } else if (type === 'resize-end') {
      const newDuration = Math.max(0.1, Math.round((initialDuration + deltaSeconds) * 20) / 20);
      updateElement(elementId, { animationDuration: newDuration });
    }
  };

  // Banner end marker on the ruler: drag to change the banner duration.
  const startEndMarker = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    endMarkerRef.current = { pointerId: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveEndMarker = (e: React.PointerEvent) => {
    if (!endMarkerRef.current) return;
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const t = Math.round(((e.clientX - rect.left) / pps) * 2) / 2;
    const next = Math.max(0.5, Math.min(60, t));
    if (next !== totalDuration) setTotalDuration(next);
  };
  const endEndMarker = () => { endMarkerRef.current = null; };

  const endDragSegment = () => { dragSegmentRef.current = null; };

  const startRowDrag = (row: LayerRow, fromIndex: number, side: 'left' | 'right') => (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    // Modifier clicks only toggle the selection (in onClick); no drag.
    if (additive) return;
    const ids = row.kind === 'group' ? row.memberIds : [row.el.id];
    // Keep a selection the row is already part of (e.g. its group).
    if (!ids.every((id) => selectedSet.has(id))) selectRow(row, false);
    rowDragRef.current = {
      id: row.kind === 'group' ? row.groupId : row.el.id, fromIndex, span: rowSpan(rows, fromIndex),
      pointerId: e.pointerId, startY: e.clientY,
      side, thresholdPassed: false, captured: false, overIndex: fromIndex,
    };
  };

  const moveRowDrag = (e: React.PointerEvent) => {
    const d = rowDragRef.current;
    if (!d) return;
    const dy = e.clientY - d.startY;
    if (!d.thresholdPassed) {
      if (Math.abs(dy) < 10) return;
      d.thresholdPassed = true;
      if (!d.captured) {
        d.captured = true;
        (e.currentTarget as HTMLElement).setPointerCapture(d.pointerId);
      }
    }
    e.preventDefault();
    const scroller = d.side === 'left' ? leftRowsRef.current : scrollContainerRef.current;
    if (scroller) {
      const rect = scroller.getBoundingClientRect();
      if (e.clientY < rect.top + 28) scroller.scrollTop -= 12;
      else if (e.clientY > rect.bottom - 28) scroller.scrollTop += 12;
    }
    let yContent: number;
    if (d.side === 'left') {
      const box = leftRowsRef.current;
      if (!box) return;
      yContent = (e.clientY - box.getBoundingClientRect().top) + box.scrollTop;
    } else {
      const box = rightRowsRef.current;
      if (!box) return;
      yContent = e.clientY - box.getBoundingClientRect().top;
    }
    const pointerRow = Math.max(0, Math.min(rows.length - 1, Math.floor(yContent / ROW_H)));
    let overIndex = pointerRow;
    if (pointerRow > d.fromIndex) overIndex = Math.min(rows.length, pointerRow + 1);
    d.overIndex = overIndex;
    setRowDragOver({ id: d.id, fromIndex: d.fromIndex, span: d.span, overIndex, dy });
  };

  // A layer dropped between a group's members joins that group: the drop
  // line is indented (in the group colour) so the join is visible before release.
  const dropJoinsGroup = (() => {
    if (!rowDragOver) return false;
    const dragged = rows[rowDragOver.fromIndex];
    const after = rows[rowDragOver.overIndex];
    return dragged?.kind === 'element' && after?.kind === 'element' && !!after.groupId;
  })();

  const endRowDrag = () => {
    const d = rowDragRef.current;
    if (!d) return;
    rowDragRef.current = null;
    if (d.thresholdPassed) {
      const next = moveFrontFirstRow(elements, rows, d.fromIndex, d.overIndex);
      if (next) setElementOrder(next);
    }
    setRowDragOver(null);
  };

  const startGroupShift = (row: Extract<LayerRow, { kind: 'group' }>, minStart: number) => (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    setSelection(row.memberIds);
    groupShiftRef.current = { startX: e.clientX, base: membersOf(row), minStart, lastDt: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveGroupShift = (e: React.PointerEvent) => {
    const d = groupShiftRef.current;
    if (!d) return;
    const raw = (e.clientX - d.startX) / pps;
    const step = snapToGrid ? (pps >= 120 ? 0.05 : 0.1) : 0.01;
    const dt = Math.max(-d.minStart, Math.round(raw / step) * step);
    if (Math.abs(dt - d.lastDt) < 0.001) return;
    d.lastDt = dt;
    setIsPlaying(false);
    const patches: Record<string, Partial<DesignElement>> = {};
    d.base.forEach((el) => {
      const patch = shiftElementTiming(el, dt);
      if (Object.keys(patch).length > 0) patches[el.id] = patch;
    });
    updateElements(patches);
  };
  const endGroupShift = () => { groupShiftRef.current = null; };

  // A layer with no entrance: dragging its bar sets when it appears
  // (`showAt`) and carries its keyframes / loop / effects along.
  const layerShiftRef = useRef<{ base: DesignElement; startX: number; minStart: number; lastDt: number } | null>(null);
  const startLayerShift = (el: DesignElement) => (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    selectElement(el.id);
    const shown = el.showAt ?? 0;
    const shiftable = getShiftableStart(el);
    layerShiftRef.current = { base: el, startX: e.clientX, minStart: Math.min(shown, shiftable ?? shown), lastDt: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveLayerShift = (e: React.PointerEvent) => {
    const d = layerShiftRef.current;
    if (!d) return;
    const step = snapToGrid ? (pps >= 120 ? 0.05 : 0.1) : 0.01;
    const dt = Math.max(-d.minStart, Math.round((e.clientX - d.startX) / pps / step) * step);
    if (Math.abs(dt - d.lastDt) < 0.001) return;
    d.lastDt = dt;
    setIsPlaying(false);
    const showAt = Math.max(0, Math.round(((d.base.showAt ?? 0) + dt) * 100) / 100);
    updateElement(d.base.id, { ...shiftElementTiming(d.base, dt), showAt: showAt > 0 ? showAt : undefined });
  };
  const endLayerShift = () => { layerShiftRef.current = null; };

  // The edges of a layer's bar: drag the left one to set when it appears, the
  // right one to set when it disappears (a layer with an exit moves its exit).
  // Both snap to the playhead, so "from here" / "until here" is one drag.
  const trimRef = useRef<{ base: DesignElement; edge: 'start' | 'end'; startX: number; from: number; min: number; max: number; last: number } | null>(null);
  const startTrim = (el: DesignElement, m: TrackModel, edge: 'start' | 'end') => (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault(); e.stopPropagation();
    selectElement(el.id);
    const from = edge === 'start' ? m.lifeStart : m.lifeEnd;
    trimRef.current = edge === 'start'
      ? { base: el, edge, startX: e.clientX, from, min: 0, max: Math.max(0, m.lifeEnd - MIN_ON_SCREEN), last: from }
      : { base: el, edge, startX: e.clientX, from, min: m.lifeStart + MIN_ON_SCREEN, max: totalDuration, last: from };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const moveTrim = (e: React.PointerEvent) => {
    const d = trimRef.current;
    if (!d) return;
    const step = snapToGrid ? (pps >= 120 ? 0.05 : 0.1) : 0.01;
    const raw = d.from + (e.clientX - d.startX) / pps;
    const snapped = Math.abs(raw - playheadTime) * pps <= 6 ? playheadTime : Math.round(raw / step) * step;
    const t = Math.min(d.max, Math.max(d.min, Math.round(snapped * 100) / 100));
    if (Math.abs(t - d.last) < 0.001) return;
    d.last = t;
    setIsPlaying(false);
    updateElement(d.base.id, d.edge === 'start' ? layerStartPatch(t) : layerEndPatch(d.base, t, totalDuration));
  };
  const endTrim = () => { trimRef.current = null; };

  /** Double-click a row: open the Studio with new animations pinned to that second (Alt: add a keyframe). */
  const handleRowDoubleClick = (el: DesignElement, offset = 0) => (e: React.MouseEvent) => {
    if (e.detail !== 2) return;
    if (e.altKey) { handleAddKeyframe(el, offset)(e); return; }
    const t = timeFromEvent(e.clientX);
    scrubTo(t);
    selectElement(el.id);
    window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in', time: t } }));
  };

  const handleFitZoom = () => {
    if (!scrollContainerRef.current) return;
    const containerWidth = scrollContainerRef.current.clientWidth - 40;
    if (containerWidth > 0 && totalDuration > 0) {
      const targetPps = Math.max(MIN_PPS, Math.min(MAX_PPS, Math.floor(containerWidth / totalDuration)));
      setPps(targetPps);
    }
  };

  // Ruler: whole seconds labelled (every 2s when zoomed far out), half-second
  // minor ticks. It runs past the banner end like TheBrief's timeline.
  const ticks = useMemo(() => {
    const list: Array<{ time: number; isMajor: boolean; label?: string }> = [];
    const labelEvery = pps < 40 ? 2 : 1;
    const step = pps >= 60 ? 0.5 : 1;
    for (let t = 0; t <= rulerEnd + 0.001; t += step) {
      const rounded = Math.round(t * 100) / 100;
      const isMajor = rounded % 1 === 0;
      list.push({
        time: rounded,
        isMajor,
        label: isMajor && rounded % labelEvery === 0 ? String(rounded) : undefined,
      });
    }
    return list;
  }, [rulerEnd, pps]);

  const models = useMemo(
    () => new Map(elements.map((el) => [el.id, buildTrackModel(el, totalDuration)])),
    [elements, totalDuration],
  );

  const endX = totalDuration * pps;
  // Auto-key: the stretch the next recording on the selected layer animates over.
  const autoKeyEl = autoKeyframe && !isPlaying && selectedId ? elements.find((x) => x.id === selectedId) : undefined;
  const autoKeyPlan = autoKeyEl ? planAutoKeyMotion(autoKeyEl, playheadTime, autoKeyFrom) : null;

  const iconBtn = (active = false): React.CSSProperties => ({
    border: `1px solid ${active ? alpha(ACCENT, 0.45) : 'rgb(var(--ui-650))'}`,
    background: active ? alpha(ACCENT, 0.12) : 'transparent',
    color: active ? ACCENT : 'rgb(var(--ui-300))',
  });

  /**
   * One coloured block (entrance / exit / loop / timed / text) inside a pill.
   * `half` puts the block in the top or bottom half of the pill, used when
   * an entrance and a text effect play at the same time.
   */
  const renderSegment = (el: DesignElement, seg: TrackSegment, color: string, half?: 'top' | 'bottom') => {
    const left = seg.start * pps;
    const width = Math.max(24, (seg.end - seg.start) * pps);
    const blockTop = half === 'bottom' ? PILL_H / 2 : 0;
    const blockHeight = half ? PILL_H / 2 : PILL_H;
    const common = {
      title: `${seg.label} · ${seg.start.toFixed(2)}s → ${seg.end.toFixed(2)}s\nDrag to re-time · Double-click to change it in the Animation Studio`,
      onPointerDown: seg.id === 'hide' ? undefined : startDragSegment(el, seg, seg.kind === 'enter' ? 'move-entrance' : 'move'),
      onDoubleClick: (e: React.MouseEvent) => {
        e.stopPropagation();
        selectElement(el.id);
        const tab = seg.kind === 'enter' ? 'in' : seg.kind === 'exit' ? 'out' : seg.kind === 'text' ? 'text' : 'loop';
        // Pinned to this animation's own start, so swapping the preset keeps its timing.
        window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab, time: seg.start } }));
      },
    };

    if (seg.kind === 'spin') {
      // A thin strip along the bottom of the pill: the spin plays on top of
      // the other blocks, so it must not hide them.
      return (
        <div
          key={seg.id + seg.kind}
          {...common}
          data-spin-segment
          className="absolute cursor-grab active:cursor-grabbing"
          style={{
            left,
            width,
            top: PILL_H - 5,
            height: 4,
            borderRadius: 2,
            background: `repeating-linear-gradient(90deg, ${alpha(seg.color, 0.95)} 0 6px, ${alpha(seg.color, 0.55)} 6px 9px)`,
            zIndex: 7,
          }}
        />
      );
    }

    if (seg.kind === 'text') {
      // Drawn like the entrance block, in the text-effect colour.
      return (
        <div
          key={seg.id + seg.kind}
          {...common}
          data-text-segment
          className="absolute flex items-center gap-1 cursor-grab active:cursor-grabbing overflow-hidden"
          style={{
            left,
            width,
            top: blockTop,
            height: blockHeight,
            borderRadius: half ? 4 : 6,
            background: alpha(seg.color, 0.95),
            color: '#fff',
            zIndex: 6,
            padding: half ? '0 6px 0 3px' : '0 6px 0 2px',
          }}
        >
          {half ? (
            <Type size={8} className="shrink-0 pointer-events-none" />
          ) : (
            <span
              className="flex items-center justify-center shrink-0 pointer-events-none"
              style={{ width: 20, height: 18, borderRadius: 4, background: 'rgba(0,0,0,0.22)' }}
            >
              <Type size={11} />
            </span>
          )}
          {width > 70 && (
            <span className={`${half ? 'text-[8px] leading-none' : 'text-[9px]'} font-semibold truncate pointer-events-none`}>{seg.label}</span>
          )}
        </div>
      );
    }

    if (seg.kind === 'loop' || seg.kind === 'block') {
      return (
        <div
          key={seg.id + seg.kind}
          {...common}
          className="absolute flex items-center gap-1 px-1.5 cursor-grab active:cursor-grabbing overflow-hidden"
          style={{
            left,
            width,
            top: 4,
            height: PILL_H - 8,
            borderRadius: 4,
            background: `repeating-linear-gradient(135deg, ${alpha(color, 0.55)} 0 5px, ${alpha(color, 0.3)} 5px 10px)`,
            border: `1px solid ${alpha(color, 0.7)}`,
            color: '#fff',
            zIndex: 4,
          }}
        >
          <Repeat size={9} className="shrink-0 pointer-events-none" />
          {width > 60 && <span className="text-[9px] font-semibold truncate pointer-events-none">{seg.label}</span>}
          {seg.kind === 'loop' && width > 34 && (
            <span className="ml-auto text-[9px] font-bold pointer-events-none">{seg.plays ? `×${seg.plays}` : '∞'}</span>
          )}
        </div>
      );
    }

    const isEnter = seg.kind === 'enter';
    return (
      <div
        key={seg.id + seg.kind}
        {...common}
        className="absolute flex items-center gap-1 cursor-grab active:cursor-grabbing overflow-hidden"
        style={{
          left,
          width,
          top: blockTop,
          height: blockHeight,
          borderRadius: half ? 4 : 6,
          background: isEnter ? alpha(color, 0.95) : alpha(color, 0.6),
          color: '#fff',
          zIndex: 5,
          padding: isEnter ? '0 6px 0 2px' : '0 6px',
          justifyContent: isEnter ? 'flex-start' : 'flex-end',
        }}
      >
        {isEnter && half && <LogIn size={8} className="shrink-0 ml-[1px] pointer-events-none" />}
        {isEnter && !half && (
          <span
            className="flex items-center justify-center shrink-0 pointer-events-none"
            style={{ width: 20, height: 18, borderRadius: 4, background: 'rgba(0,0,0,0.22)' }}
          >
            <LogIn size={11} />
          </span>
        )}
        {width > 70 && (
          <span className={`${half ? 'text-[8px] leading-none' : 'text-[9px]'} font-semibold truncate pointer-events-none`}>{seg.label}</span>
        )}
        {!isEnter && <LogOut size={11} className="shrink-0 pointer-events-none" />}
        {isEnter && (
          <div
            className="absolute top-0 right-0 h-full cursor-ew-resize hover:bg-overlay/25"
            style={{ width: 6 }}
            onPointerDown={startDragSegment(el, seg, 'resize-end')}
            title="Drag to change the entrance duration"
          />
        )}
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      data-timeline-panel
      className="relative flex flex-col z-10 select-none outline-none"
      style={{ height: panelHeight, background: PANEL_BG, borderTop: `1px solid ${LINE}`, transition: resizing ? 'none' : 'height 0.18s ease-out' }}
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* Resize handle along the top edge: drag up to stretch the timeline. */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Timeline height. Drag, or use the up and down arrow keys; Enter stretches it to the top"
        aria-valuemin={TIMELINE_MIN_HEIGHT}
        aria-valuemax={maxOpenHeight ?? undefined}
        aria-valuenow={Math.round(panelHeight)}
        tabIndex={0}
        title="Drag to resize the timeline · double-click to stretch it to the top"
        className="group/split absolute left-0 right-0 z-40 flex items-center justify-center cursor-row-resize touch-none outline-none focus-visible:bg-red-500/20"
        style={{ top: -5, height: 9 }}
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={toggleStretch}
        onKeyDown={resizeKey}
        data-timeline-resize
      >
        <span
          className={`pointer-events-none h-[3px] rounded-full transition-all ${resizing ? 'w-16 opacity-100' : 'w-10 opacity-0 group-hover/split:opacity-100 group-focus-visible/split:opacity-100'}`}
          style={{ background: resizing ? ACCENT : 'rgb(var(--ui-400))' }}
        />
      </div>
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div
        className="flex items-center justify-between px-3 shrink-0"
        style={{ height: 38, borderBottom: `1px solid ${LINE}` }}
      >
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            onClick={togglePanelCollapsed}
            className="flex items-center gap-1 text-[12px] font-semibold rounded px-1 -ml-1 hover:bg-overlay/5 transition"
            style={{ color: 'rgb(var(--ui-100))' }}
            title={collapsed ? 'Expand timeline' : 'Collapse timeline'}
          >
            <ChevronDown size={13} style={{ transform: collapsed ? 'rotate(-90deg)' : 'none', transition: 'transform 0.15s' }} />
            Timeline
          </button>
          {collapsed && (
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="flex items-center justify-center rounded-md"
              style={{ width: 24, height: 22, background: ACCENT, color: '#fff' }}
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Pause size={12} fill="#fff" /> : <Play size={12} fill="#fff" />}
            </button>
          )}

          {/* Banner duration chip */}
          <label
            className="flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-lg text-[11px]"
            style={{ background: alpha(ACCENT, 0.12), border: `1px solid ${alpha(ACCENT, 0.35)}`, color: 'rgb(var(--ui-100))' }}
            title="Banner duration (seconds) — or drag the end marker on the ruler"
          >
            <Timer size={12} style={{ color: ACCENT }} />
            <DurationInput value={totalDuration} onChange={setTotalDuration} />
            <span style={{ color: 'rgb(var(--ui-300))' }}>s</span>
          </label>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
          <button
            data-copy-layers
            onClick={() => copyElements(selection)}
            disabled={selection.length === 0}
            className="p-1.5 rounded-md transition disabled:opacity-30"
            style={iconBtn()}
            title="Copy layers with their animations (Ctrl+C) — paste into any size or banner"
            aria-label="Copy layers"
          >
            <ClipboardCopy size={13} />
          </button>
          <button
            data-paste-layers
            onClick={() => pasteElements()}
            disabled={clipboardLayers === 0}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] transition disabled:opacity-30"
            style={iconBtn()}
            title={clipboardLayers > 0
              ? `Paste ${clipboardLayers} copied layer${clipboardLayers > 1 ? 's' : ''} with their animations (Ctrl+V)`
              : 'Copy layers first (Ctrl+C), then paste them here or in another banner'}
            aria-label="Paste layers"
          >
            <ClipboardPaste size={12} />{isLgW && ' Paste'}
          </button>
          <div style={{ width: 1, height: 16, background: 'rgb(var(--ui-650))' }} />
          <button
            onClick={groupSelection}
            disabled={selection.length === 0}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] transition disabled:opacity-30"
            style={iconBtn()}
            title="Group selected layers (Ctrl+G)"
            aria-label="Group layers"
          >
            <GroupIcon size={12} />{isLgW && ' Group'}
          </button>
          <button
            onClick={ungroupSelection}
            disabled={selectedGroupIds.length === 0}
            className="p-1.5 rounded-md transition disabled:opacity-30"
            style={iconBtn()}
            title="Ungroup (Ctrl+Shift+G)"
            aria-label="Ungroup layers"
          >
            <UngroupIcon size={13} />
          </button>
          <div style={{ width: 1, height: 16, background: 'rgb(var(--ui-650))' }} />
          <button
            onClick={addKeyframeAtPlayhead}
            disabled={!selectedId}
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] transition disabled:opacity-30"
            style={iconBtn()}
            title="Add keyframe at playhead (Alt + double-click a row also adds one)"
          >
            <Plus size={12} />{isLgW && ' Keyframe'}
          </button>
          <button
            onClick={toggleAutoKeyframe}
            className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] transition"
            style={iconBtn(autoKeyframe)}
            data-autokey-toggle
            aria-pressed={autoKeyframe}
            title={autoKeyframe
              ? 'Auto-Keyframe ON: park the playhead where a move should start, move it to where the move ends, then drag / scale / rotate the layer. It holds still until the start and animates over the shaded stretch. Click to turn off.'
              : 'Auto-Keyframe OFF: turn on, move the playhead, then drag or scale a layer to animate it'}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${autoKeyframe ? 'animate-pulse' : ''}`} style={{ background: autoKeyframe ? ACCENT : 'rgb(var(--ui-400))' }} />
            {isLgW && 'Auto-key'}
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'sequence' } }))}
            className="p-1.5 rounded-md transition"
            style={iconBtn()}
            title="Stagger all layers"
          >
            <Sliders size={13} />
          </button>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }))}
            data-studio-button
            className="shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold text-white transition hover:brightness-110 active:scale-[0.97]"
            style={{
              background: `linear-gradient(180deg, #f6845f 0%, ${ACCENT} 100%)`,
              border: `1px solid ${alpha(ACCENT, 0.9)}`,
              boxShadow: `0 2px 10px ${alpha(ACCENT, 0.4)}, inset 0 1px 0 rgba(255,255,255,0.25)`,
            }}
            title="Open Animation Studio"
            aria-label="Open Animation Studio"
          >
            <Sparkles size={13} fill="currentColor" />
            Studio
          </button>
          <div style={{ width: 1, height: 16, background: 'rgb(var(--ui-650))' }} />
          <button onClick={() => setLoop(!loop)} className="p-1.5 rounded-md transition" style={iconBtn(loop)} title="Loop playback">
            <Repeat size={13} />
          </button>
          <button onClick={() => setSnapToGrid(!snapToGrid)} className="p-1.5 rounded-md transition" style={iconBtn(snapToGrid)} title="Snap to 0.1s grid">
            <Magnet size={13} />
          </button>
          <div style={{ width: 1, height: 16, background: 'rgb(var(--ui-650))' }} />
          <button
            onClick={toggleStretch}
            className="p-1.5 rounded-md transition"
            style={iconBtn(isStretched)}
            title={isStretched ? 'Restore the timeline height' : 'Stretch the timeline to the top (or drag its top edge)'}
            aria-label={isStretched ? 'Restore the timeline height' : 'Stretch the timeline to the top'}
            aria-pressed={isStretched}
            data-timeline-stretch
          >
            {isStretched ? <ChevronsDown size={13} /> : <ChevronsUp size={13} />}
          </button>
        </div>
      </div>

      {/* ── Workspace ────────────────────────────────────────────────────── */}
      <div className="flex-1 flex min-h-0" style={{ display: collapsed ? 'none' : undefined }}>
        {/* Left: transport + layer list */}
        <div className="relative shrink-0 flex flex-col" style={{ width: layerColW, borderRight: `1px solid ${LINE}` }} data-layer-column>
          {/* Drag the column's right edge to widen it for long layer names. */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Layer column width. Drag, or use the left and right arrow keys"
            aria-valuemin={LAYER_COLUMN_MIN_WIDTH}
            aria-valuenow={Math.round(layerColW)}
            tabIndex={0}
            title="Drag to widen the layer names · double-click to reset"
            // Inside the column: the playhead's grip sits just past its edge at 0s.
            className="group/colsplit absolute top-0 bottom-0 z-50 flex justify-end cursor-col-resize touch-none outline-none focus-visible:bg-red-500/20"
            style={{ right: 0, width: 8 }}
            onPointerDown={startColResize}
            onPointerMove={moveColResize}
            onPointerUp={endColResize}
            onPointerCancel={endColResize}
            onDoubleClick={resetColWidth}
            onKeyDown={colResizeKey}
            data-layer-column-resize
          >
            <span
              className={`pointer-events-none w-[3px] h-full transition-opacity ${resizingCol ? 'opacity-100' : 'opacity-0 group-hover/colsplit:opacity-100 group-focus-visible/colsplit:opacity-100'}`}
              style={{ background: resizingCol ? ACCENT : 'rgb(var(--ui-400))' }}
            />
          </div>
          <div className="flex items-center gap-1.5 px-2 shrink-0" style={{ height: RULER_H, borderBottom: `1px solid ${LINE}` }}>
            <button
              onClick={() => scrubTo(0)}
              className="p-1 rounded transition hover:bg-overlay/5"
              style={{ color: 'rgb(var(--ui-300))' }}
              title="Jump to start (Home)"
            >
              <SkipBack size={13} />
            </button>
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="flex items-center justify-center rounded-md transition"
              style={{ width: 24, height: 22, background: ACCENT, color: '#fff', boxShadow: `0 2px 8px ${alpha(ACCENT, 0.35)}` }}
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Pause size={12} fill="#fff" /> : <Play size={12} fill="#fff" />}
            </button>
            <span ref={timecodeRef} className="ml-1 font-mono text-[11px] font-semibold" style={{ color: 'rgb(var(--ui-100))' }}>
              {formatTimecode(displayTime)}
            </span>
            {isMd && <span className="font-mono text-[10px]" style={{ color: 'rgb(var(--ui-400))' }}>/ {formatTimecode(totalDuration)}</span>}
          </div>

          <div
            ref={leftRowsRef}
            className="flex-1 overflow-y-auto relative"
            style={{ overflowX: 'hidden', scrollbarWidth: 'none' }}
            onScroll={(e) => {
              const right = scrollContainerRef.current;
              if (right && right.scrollTop !== e.currentTarget.scrollTop) right.scrollTop = e.currentTarget.scrollTop;
            }}
          >
            {rowDragOver && (
              <div
                data-drop-line={dropJoinsGroup ? 'group' : 'layer'}
                className="absolute right-0 pointer-events-none z-10"
                style={{
                  top: rowDragOver.overIndex * ROW_H,
                  left: dropJoinsGroup ? 12 + GROUP_INDENT : 0,
                  height: 2,
                  background: dropJoinsGroup ? GROUP_COLOR : ACCENT,
                }}
              />
            )}

            {rows.map((row, i) => {
              const isDragSource = !!rowDragOver && i >= rowDragOver.fromIndex && i < rowDragOver.fromIndex + rowDragOver.span;
              const dragTransform = isDragSource && rowDragOver ? `translateY(${rowDragOver.dy}px)` : undefined;

              if (row.kind === 'group') {
                const members = membersOf(row);
                const groupSelected = row.memberIds.every((id) => selectedSet.has(id));
                const allHidden = members.every((el) => el.visible === false);
                const allLocked = members.every((el) => el.locked);
                return (
                  <div
                    key={`group-${row.groupId}`}
                    data-group-row={row.groupId}
                    onClick={(e) => selectRow(row, e.shiftKey || e.ctrlKey || e.metaKey)}
                    onDoubleClick={(e) => { e.stopPropagation(); setRenamingGroup(row.groupId); }}
                    onPointerDown={startRowDrag(row, i, 'left')}
                    onPointerMove={moveRowDrag}
                    onPointerUp={endRowDrag}
                    onPointerCancel={endRowDrag}
                    className={`flex items-center gap-1.5 pl-1 pr-2 group select-none ${isDragSource ? 'z-30 cursor-grabbing' : 'cursor-pointer'}`}
                    style={{
                      height: ROW_H,
                      background: groupSelected ? alpha(GROUP_COLOR, 0.14) : isDragSource ? 'rgb(var(--ui-800))' : undefined,
                      opacity: allHidden ? 0.45 : 1,
                      transform: dragTransform,
                    }}
                    title={`${row.name} · ${row.memberIds.length} layer${row.memberIds.length === 1 ? '' : 's'} — double-click to rename`}
                  >
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); toggleCollapsed(row.groupId); }}
                      className="shrink-0 flex items-center justify-center rounded hover:bg-overlay/10"
                      style={{ width: 16, height: 16, color: 'rgb(var(--ui-300))' }}
                      title={row.collapsed ? 'Expand group' : 'Collapse group'}
                      aria-label={row.collapsed ? 'Expand group' : 'Collapse group'}
                      aria-expanded={!row.collapsed}
                    >
                      {row.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                    </button>
                    <span className="shrink-0 flex items-center justify-center" style={{ width: 16, color: groupSelected ? 'rgb(var(--ui-75))' : 'rgb(var(--ui-300))' }}>
                      <GroupIcon size={13} />
                    </span>
                    {renamingGroup === row.groupId ? (
                      <GroupNameInput
                        value={row.name}
                        onCommit={(v) => { renameGroup(row.groupId, v); setRenamingGroup(null); }}
                        onCancel={() => setRenamingGroup(null)}
                      />
                    ) : (
                      <span className="text-[11.5px] font-medium truncate flex-1" style={{ color: groupSelected ? 'rgb(var(--ui-50))' : 'rgb(var(--ui-150))' }}>
                        {row.name}
                      </span>
                    )}

                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); ungroup(row.groupId); }}
                      className="shrink-0 opacity-0 group-hover:opacity-100 transition"
                      style={{ color: 'rgb(var(--ui-300))' }}
                      title="Ungroup"
                    >
                      <UngroupIcon size={12} />
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); toggleGroupVisibility(row); }}
                      className={`shrink-0 transition ${allHidden ? '' : 'opacity-0 group-hover:opacity-100'}`}
                      style={{ color: 'rgb(var(--ui-300))' }}
                      title={allHidden ? 'Show group' : 'Hide group'}
                    >
                      {allHidden ? <EyeOff size={12} /> : <Eye size={12} />}
                    </button>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => { e.stopPropagation(); toggleGroupLock(row); }}
                      className={`shrink-0 transition ${allLocked ? '' : 'opacity-0 group-hover:opacity-100'}`}
                      style={{ color: 'rgb(var(--ui-300))' }}
                      title={allLocked ? 'Unlock group' : 'Lock group'}
                    >
                      {allLocked ? <Lock size={11} /> : <Unlock size={11} />}
                    </button>
                  </div>
                );
              }

              const el = row.el;
              const isSelected = selectedSet.has(el.id);
              const inSelectedGroup = !!row.groupId && rows.some((r) => r.kind === 'group' && r.groupId === row.groupId && r.memberIds.every((id) => selectedSet.has(id)));
              const hidden = el.visible === false;
              const color = models.get(el.id)?.color || '#8a94a8';
              return (
                <div
                  key={el.id}
                  data-layer-row={el.id}
                  onClick={(e) => selectRow(row, e.shiftKey || e.ctrlKey || e.metaKey)}
                  onDoubleClick={(e) => { e.stopPropagation(); setRenamingLayer(el.id); }}
                  onPointerDown={startRowDrag(row, i, 'left')}
                  onPointerMove={moveRowDrag}
                  onPointerUp={endRowDrag}
                  onPointerCancel={endRowDrag}
                  className={`flex items-center gap-2 pr-2 group select-none ${isDragSource ? 'z-30 cursor-grabbing' : 'cursor-pointer'}`}
                  style={{
                    height: ROW_H,
                    paddingLeft: row.groupId ? 12 + GROUP_INDENT : 12,
                    background: inSelectedGroup
                      ? alpha(GROUP_COLOR, 0.08)
                      : isSelected ? alpha(color, 0.12) : isDragSource ? 'rgb(var(--ui-800))' : undefined,
                    opacity: hidden ? 0.45 : 1,
                    transform: dragTransform,
                  }}
                >
                  <span className="shrink-0 flex items-center justify-center" style={{ width: 16, color: isSelected ? color : 'rgb(var(--ui-300))' }}>
                    {layerIcon(el.type)}
                  </span>
                  {renamingLayer === el.id ? (
                    <GroupNameInput
                      value={elementLabel(el)}
                      onCommit={(v) => {
                        const name = v.replace(/\s+/g, ' ').trim();
                        if (name !== elementLabel(el)) updateElement(el.id, { name: name || undefined });
                        setRenamingLayer(null);
                      }}
                      onCancel={() => setRenamingLayer(null)}
                    />
                  ) : (
                    <span
                      className="text-[11.5px] truncate flex-1"
                      style={{ color: isSelected ? 'rgb(var(--ui-50))' : 'rgb(var(--ui-200))' }}
                      title={`${elementLabel(el)} — double-click to rename`}
                    >
                      {elementLabel(el)}
                    </span>
                  )}
                  {el.textAnimation && <Type size={10} className="shrink-0" style={{ color: '#f5b942' }} />}

                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); toggleVisibility(el.id); }}
                    className={`shrink-0 transition ${hidden ? '' : 'opacity-0 group-hover:opacity-100'}`}
                    style={{ color: 'rgb(var(--ui-300))' }}
                    title={hidden ? 'Show layer' : 'Hide layer'}
                  >
                    {hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); toggleLock(el.id); }}
                    className={`shrink-0 transition ${el.locked ? '' : 'opacity-0 group-hover:opacity-100'}`}
                    style={{ color: 'rgb(var(--ui-300))' }}
                    title={el.locked ? 'Unlock layer' : 'Lock layer'}
                  >
                    {el.locked ? <Lock size={11} /> : <Unlock size={11} />}
                  </button>
                  <button
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); removeElement(el.id); }}
                    className="shrink-0 opacity-0 group-hover:opacity-100 transition hover:!text-[#e4567d]"
                    style={{ color: 'rgb(var(--ui-350))' }}
                    title="Delete layer"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              );
            })}

            {rows.length === 0 && (
              <div className="p-6 text-[11px] text-center" style={{ color: 'rgb(var(--ui-400))' }}>
                Add elements to start animating
              </div>
            )}
          </div>
        </div>

        {/* Right: ruler + tracks */}
        <div className="flex-1 relative min-w-0">
          <div
            className="absolute inset-0 overflow-auto"
            ref={scrollContainerRef}
            style={{ background: TRACK_BG }}
            onScroll={(e) => {
              // Keep the layer list aligned with the tracks.
              const left = leftRowsRef.current;
              if (left && left.scrollTop !== e.currentTarget.scrollTop) left.scrollTop = e.currentTarget.scrollTop;
            }}
          >
            <div
              ref={trackRef}
              style={{ width: trackWidth, position: 'relative', minHeight: trackMinHeight || undefined }}
              className="min-h-full"
              onPointerMove={(e) => { moveDragSegment(e); moveEndMarker(e); }}
              onPointerUp={() => { endDragSegment(); endEndMarker(); }}
              onPointerCancel={() => { endDragSegment(); endEndMarker(); }}
            >
              {/* ── Ruler ── */}
              <div
                data-timeline-ruler
                className="sticky top-0 z-30 cursor-ew-resize touch-none"
                style={{ height: RULER_H, background: PANEL_BG, borderBottom: `1px solid ${LINE}` }}
                title="Click or drag to move the playhead — Play starts from here"
                onPointerDown={(e) => { showRulerHover(null); startScrub(e); }}
                onPointerMove={(e) => { if (scrubRef.current.active) scrubMove(e); else showRulerHover(e.clientX); }}
                onPointerLeave={() => showRulerHover(null)}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
              >
                {ticks.map((t, idx) => (
                  <div
                    key={idx}
                    className="absolute bottom-0 pointer-events-none"
                    style={{
                      left: t.time * pps,
                      height: t.isMajor ? 8 : 4,
                      borderLeft: `1px solid ${t.time > totalDuration ? 'rgb(var(--ui-600))' : t.isMajor ? 'rgb(var(--ui-450))' : 'rgb(var(--ui-550))'}`,
                    }}
                  >
                    {t.label && (
                      <span
                        className="absolute font-mono select-none"
                        style={{
                          bottom: 9,
                          left: 0,
                          transform: 'translateX(-50%)',
                          fontSize: 10,
                          color: t.time > totalDuration ? 'rgb(var(--ui-500))' : 'rgb(var(--ui-300))',
                        }}
                      >
                        {t.label}
                      </span>
                    )}
                  </div>
                ))}

                {autoKeyPlan && playheadTime - autoKeyPlan.start > 0.04 && (
                  <div
                    data-autokey-span
                    className="absolute top-0 bottom-0 pointer-events-none"
                    style={{
                      left: autoKeyPlan.start * pps,
                      width: (playheadTime - autoKeyPlan.start) * pps,
                      background: 'rgba(245, 158, 11, 0.18)',
                      borderLeft: '1px dashed rgba(245, 158, 11, 0.8)',
                    }}
                    title={`Auto-key: a move recorded now animates ${autoKeyPlan.start.toFixed(2)}s → ${playheadTime.toFixed(2)}s`}
                  />
                )}

                {/* Past the banner end: greyed */}
                <div className="absolute top-0 bottom-0 pointer-events-none" style={{ left: endX, right: 0, background: 'rgba(0,0,0,0.25)' }} />

                {/* Hover: where a click puts the playhead */}
                <div
                  ref={rulerHoverRef}
                  data-ruler-hover
                  className="absolute top-0 bottom-0 pointer-events-none"
                  style={{ display: 'none', width: 1, background: 'rgb(var(--ui-300) / 0.6)' }}
                >
                  <span
                    className="absolute font-mono select-none rounded px-1"
                    style={{ top: 2, left: 5, fontSize: 9, lineHeight: '13px', color: 'rgb(var(--ui-850))', background: 'rgb(var(--ui-200))' }}
                  />
                </div>

                {/* Playhead handle — lives in the sticky ruler so it stays
                    grabbable however far the layer rows are scrolled. */}
                <div
                  ref={rulerNeedleRef}
                  data-playhead-handle
                  className="absolute top-0 bottom-0 pointer-events-none z-20"
                  style={{ left: displayTime * pps, width: 0 }}
                >
                  <div
                    className="absolute"
                    style={{
                      top: 3,
                      left: -6,
                      width: 12,
                      height: 16,
                      background: 'rgb(var(--ui-50))',
                      clipPath: 'polygon(0 0, 100% 0, 100% 66%, 50% 100%, 0 66%)',
                      borderRadius: 3,
                      filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.4))',
                    }}
                  />
                </div>

                {/* Draggable banner end marker */}
                <div
                  className="absolute top-0 bottom-0 cursor-ew-resize z-10"
                  style={{ left: endX - 5, width: 10 }}
                  onPointerDown={startEndMarker}
                  title={`Banner end · ${totalDuration}s — drag to change the duration`}
                >
                  <div className="absolute" style={{ left: 4, top: 4, bottom: 0, width: 2, borderRadius: 1, background: 'rgb(var(--ui-100))' }} />
                </div>
              </div>

              {/* ── Rows ── */}
              <div ref={rightRowsRef} className="relative" style={{ height: rows.length * ROW_H }}>
                {rowDragOver && (
                  <div
                    className="absolute left-0 right-0 pointer-events-none z-10"
                    style={{ top: rowDragOver.overIndex * ROW_H, height: 2, background: ACCENT }}
                  />
                )}

                {rows.map((row, i) => {
                  const isDragSource = !!rowDragOver && i >= rowDragOver.fromIndex && i < rowDragOver.fromIndex + rowDragOver.span;

                  if (row.kind === 'group') {
                    // One bar over the members' animated lifetimes; drag it to
                    // shift them together. Layers with no animation are on
                    // screen the whole banner: they don't move, so they neither
                    // stretch the bar back to 0s nor stop it being dragged back.
                    const members = membersOf(row);
                    const shiftStarts = members.map(getShiftableStart);
                    const timed = members.filter((_, k) => shiftStarts[k] !== null);
                    const memberModels = row.memberIds.map((id) => models.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
                    const barModels = timed.length
                      ? timed.map((el) => models.get(el.id)).filter((x): x is NonNullable<typeof x> => Boolean(x))
                      : memberModels;
                    const start = barModels.length ? Math.min(...barModels.map((x) => x.lifeStart)) : 0;
                    const end = barModels.length ? Math.max(...barModels.map((x) => x.lifeEnd)) : 0;
                    const minShift = timed.length ? Math.min(...shiftStarts.filter((v): v is number => v !== null)) : 0;
                    const stillCount = members.length - timed.length;
                    const groupSelected = row.memberIds.every((id) => selectedSet.has(id));
                    return (
                      <div
                        key={`group-${row.groupId}`}
                        className={`absolute left-0 right-0 select-none ${isDragSource ? 'z-30 cursor-grabbing' : ''}`}
                        style={{
                          top: i * ROW_H,
                          height: ROW_H,
                          background: groupSelected ? alpha(GROUP_COLOR, 0.06) : undefined,
                          transform: isDragSource && rowDragOver ? `translateY(${rowDragOver.dy}px)` : undefined,
                          opacity: members.every((el) => el.visible === false) ? 0.45 : 1,
                        }}
                        onClick={(e) => selectRow(row, e.shiftKey || e.ctrlKey || e.metaKey)}
                        onPointerDown={startRowDrag(row, i, 'right')}
                        onPointerMove={moveRowDrag}
                        onPointerUp={endRowDrag}
                        onPointerCancel={endRowDrag}
                      >
                        <div
                          data-group-bar={row.groupId}
                          className={`absolute flex items-center justify-center gap-1 px-2 overflow-hidden touch-none ${timed.length ? 'cursor-grab active:cursor-grabbing' : ''}`}
                          style={{
                            top: (ROW_H - PILL_H) / 2,
                            left: start * pps,
                            width: Math.max(8, (end - start) * pps),
                            height: PILL_H,
                            borderRadius: 6,
                            background: alpha(GROUP_COLOR, groupSelected ? 0.4 : 0.26),
                            boxShadow: groupSelected ? `inset 0 0 0 1.5px ${alpha(GROUP_COLOR, 0.9)}` : `inset 0 0 0 1px ${alpha(GROUP_COLOR, 0.35)}`,
                            color: 'rgb(var(--ui-100))',
                          }}
                          title={`${row.name} · ${start.toFixed(2)}s → ${end.toFixed(2)}s
${timed.length ? 'Drag to move every animated layer in this group in time' : 'No layer in this group is animated yet, so there is nothing to move'}${stillCount && timed.length ? ` (${stillCount} still layer${stillCount > 1 ? 's stay' : ' stays'} on screen throughout)` : ''} · Double-click to animate the group`}
                          onPointerDown={timed.length ? startGroupShift(row, minShift) : undefined}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setSelection(row.memberIds);
                            window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }));
                          }}
                          onPointerMove={moveGroupShift}
                          onPointerUp={endGroupShift}
                          onPointerCancel={endGroupShift}
                        >
                          {(end - start) * pps > 34 && <GroupIcon size={11} className="shrink-0 pointer-events-none opacity-80" />}
                          {(end - start) * pps > 80 && (
                            <span className="text-[10px] font-medium truncate pointer-events-none">{row.name}</span>
                          )}
                        </div>
                        {/* Collapsed: a tick per member entrance so the timing stays readable. */}
                        {row.collapsed && memberModels.map((x, k) => x.enter && (
                          <div
                            key={k}
                            className="absolute pointer-events-none"
                            style={{ top: (ROW_H + PILL_H) / 2 - 2, left: x.enter.start * pps, width: Math.max(3, (x.enter.end - x.enter.start) * pps), height: 2, borderRadius: 1, background: x.color }}
                          />
                        ))}
                      </div>
                    );
                  }

                  const el = row.el;
                  const m = models.get(el.id)!;
                  const isSelected = selectedSet.has(el.id);
                  const manualKfs = el.anim?.keyframes || [];
                  const lifeLeft = m.lifeStart * pps;
                  const lifeWidth = Math.max(8, (m.lifeEnd - m.lifeStart) * pps);
                  // Entrance and text effect drawn on top of each other share
                  // the pill: entrance on top, text effect below (in pixels,
                  // since short blocks are drawn at least 24px wide).
                  const blockEndPx = (seg: TrackSegment) => seg.start * pps + Math.max(24, (seg.end - seg.start) * pps);
                  const textOverlapsEnter = !!m.enter && !!m.text
                    && m.text.start * pps < blockEndPx(m.enter) && m.enter.start * pps < blockEndPx(m.text);

                  return (
                    <div
                      key={el.id}
                      className={`absolute left-0 right-0 select-none ${isDragSource ? 'z-30 cursor-grabbing' : ''}`}
                      style={{
                        top: i * ROW_H,
                        height: ROW_H,
                        background: isSelected ? alpha(m.color, 0.06) : undefined,
                        transform: isDragSource && rowDragOver ? `translateY(${rowDragOver.dy}px)` : undefined,
                        opacity: el.visible === false ? 0.45 : 1,
                      }}
                      onClick={(e) => selectRow(row, e.shiftKey || e.ctrlKey || e.metaKey)}
                      onDoubleClick={handleRowDoubleClick(el, m.keyframeOffset)}
                      onPointerDown={startRowDrag(row, i, 'right')}
                      onPointerMove={moveRowDrag}
                      onPointerUp={endRowDrag}
                      onPointerCancel={endRowDrag}
                    >
                      {/* Lifetime pill + its blocks */}
                      <div
                        className="absolute group/life"
                        style={{ top: (ROW_H - PILL_H) / 2, left: 0, right: 0, height: PILL_H }}
                      >
                        <div
                          data-life-bar={el.id}
                          className="absolute cursor-grab active:cursor-grabbing touch-none"
                          style={{
                            left: lifeLeft,
                            width: lifeWidth,
                            height: PILL_H,
                            borderRadius: 6,
                            background: alpha(m.color, isSelected ? 0.3 : 0.2),
                            boxShadow: isSelected ? `inset 0 0 0 1.5px ${alpha(m.color, 0.9)}` : `inset 0 0 0 1px ${alpha(m.color, 0.25)}`,
                          }}
                          title={m.enter
                            ? `On screen ${m.lifeStart.toFixed(2)}s – ${m.lifeEnd.toFixed(2)}s · drag to move this layer in time, or drag the bar's right edge to set when it disappears`
                            : `On screen ${m.lifeStart.toFixed(2)}s – ${m.lifeEnd.toFixed(2)}s · drag to move it, or drag either edge to set when it appears / disappears`}
                          onPointerDown={m.enter ? startDragSegment(el, m.enter, 'move') : startLayerShift(el)}
                          onPointerMove={m.enter ? undefined : moveLayerShift}
                          onPointerUp={m.enter ? undefined : endLayerShift}
                          onPointerCancel={m.enter ? undefined : endLayerShift}
                        />

                        {m.middles.map((seg) => renderSegment(el, seg, m.color))}
                        {m.enter && renderSegment(el, m.enter, m.color, textOverlapsEnter ? 'top' : undefined)}
                        {m.exit && renderSegment(el, m.exit, m.color)}
                        {m.text && renderSegment(el, m.text, m.color, textOverlapsEnter ? 'bottom' : undefined)}
                        {m.spin && renderSegment(el, m.spin, m.color)}

                        {/* Bar edges: when the layer appears / disappears */}
                        {canSetStart(el) && (
                          <div
                            data-life-start={el.id}
                            className={`absolute flex items-center justify-center cursor-ew-resize touch-none transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0 group-hover/life:opacity-100'}`}
                            style={{ left: lifeLeft - 4, width: 9, top: 0, height: PILL_H, zIndex: 9 }}
                            title={`Appears at ${m.lifeStart.toFixed(2)}s · drag to change (snaps to the playhead)`}
                            onPointerDown={startTrim(el, m, 'start')}
                            onPointerMove={moveTrim}
                            onPointerUp={endTrim}
                            onPointerCancel={endTrim}
                            onDoubleClick={(e) => e.stopPropagation()}
                          >
                            <span className="pointer-events-none rounded-full" style={{ width: 3, height: PILL_H - 10, background: '#fff', boxShadow: `0 0 0 1px ${alpha(m.color, 0.9)}` }} />
                          </div>
                        )}
                        <div
                          data-life-end={el.id}
                          className={`absolute flex items-center justify-center cursor-ew-resize touch-none transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0 group-hover/life:opacity-100'}`}
                          style={{ left: lifeLeft + lifeWidth - 5, width: 9, top: 0, height: PILL_H, zIndex: 9 }}
                          title={m.exit && m.exit.id === 'exit'
                            ? `Leaves at ${m.lifeEnd.toFixed(2)}s (end of its exit) · drag to change (snaps to the playhead)`
                            : el.hideAt
                              ? `Disappears at ${m.lifeEnd.toFixed(2)}s · drag to change, or to the banner end to keep it`
                              : 'On screen to the end · drag left to make it disappear earlier (snaps to the playhead)'}
                          onPointerDown={startTrim(el, m, 'end')}
                          onPointerMove={moveTrim}
                          onPointerUp={endTrim}
                          onPointerCancel={endTrim}
                          onDoubleClick={(e) => e.stopPropagation()}
                        >
                          <span className="pointer-events-none rounded-full" style={{ width: 3, height: PILL_H - 10, background: '#fff', boxShadow: `0 0 0 1px ${alpha(m.color, 0.9)}` }} />
                        </div>

                        {/* Manual keyframes */}
                        {manualKfs.map((kf) => {
                          const isKfSelected = selectedKeyframe?.elementId === el.id && selectedKeyframe.keyframeId === kf.id;
                          const t = kf.time + m.keyframeOffset;
                          return (
                            <div
                              key={kf.id}
                              className="absolute cursor-grab active:cursor-grabbing"
                              style={{
                                top: '50%',
                                left: t * pps,
                                width: isKfSelected ? 11 : 9,
                                height: isKfSelected ? 11 : 9,
                                transform: 'translate(-50%, -50%) rotate(45deg)',
                                borderRadius: 2,
                                background: isKfSelected ? '#fff' : m.color,
                                border: `1.5px solid ${isKfSelected ? m.color : '#fff'}`,
                                boxShadow: '0 1px 4px rgba(0,0,0,0.5)',
                                zIndex: isKfSelected ? 12 : 10,
                              }}
                              title={`Keyframe · ${t.toFixed(2)}s (drag to move, Delete to remove)`}
                              onPointerDown={startDragKf(el, kf.id, m.keyframeOffset)}
                              onPointerMove={moveDragKf}
                              onPointerUp={endDragKf}
                              onPointerCancel={endDragKf}
                              onClick={(e) => {
                                e.stopPropagation();
                                selectElement(el.id);
                                selectKeyframe({ elementId: el.id, keyframeId: kf.id });
                                setPlayheadTime(t);
                                seekAllMasters(t);
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Past the banner end: greyed over the rows */}
              <div
                className="absolute bottom-0 pointer-events-none z-20"
                style={{ top: RULER_H, left: endX, right: 0, background: 'rgba(0,0,0,0.28)', borderLeft: '1px solid rgb(var(--ui-500))' }}
              />

              {/* ── Playhead ── */}
              <div
                ref={needleRef}
                className="absolute top-0 bottom-0 pointer-events-none z-40 will-change-transform"
                style={{ width: 1, background: 'rgb(var(--ui-50))', transform: `translateX(${displayTime * pps}px)` }}
              >
                <div
                  className="absolute top-0 bottom-0 cursor-ew-resize touch-none pointer-events-auto"
                  style={{ left: -3, width: 7 }}
                  onPointerDown={startScrub}
                  onPointerMove={scrubMove}
                  onPointerUp={endScrub}
                  onPointerCancel={endScrub}
                />
              </div>

              {/* Scrub zone below the rows */}
              <div
                className="absolute left-0 right-0 bottom-0 cursor-pointer touch-none"
                style={{ top: RULER_H + rows.length * ROW_H, zIndex: 5 }}
                onPointerDown={startScrub}
                onPointerMove={scrubMove}
                onPointerUp={endScrub}
                onPointerCancel={endScrub}
              />
            </div>
          </div>

          {/* Zoom — floating bottom-right like TheBrief */}
          <div
            className="absolute bottom-3 right-4 z-50 flex items-center gap-1 px-1.5 py-1 rounded-lg"
            style={{ background: 'rgb(var(--ui-850))', border: '1px solid rgb(var(--ui-650))', boxShadow: '0 4px 14px rgba(0,0,0,0.45)' }}
          >
            <button
              onClick={() => setPps((p) => Math.max(MIN_PPS, p - 20))}
              disabled={pps <= MIN_PPS}
              className="p-1 rounded transition disabled:opacity-30 hover:bg-overlay/5"
              style={{ color: 'rgb(var(--ui-250))' }}
              title="Zoom out"
            >
              <Minus size={12} />
            </button>
            <span className="text-[11px] font-mono w-10 text-center" style={{ color: 'rgb(var(--ui-100))' }}>
              {Math.round((pps / DEFAULT_PPS) * 100)}%
            </span>
            <button
              onClick={() => setPps((p) => Math.min(MAX_PPS, p + 20))}
              disabled={pps >= MAX_PPS}
              className="p-1 rounded transition disabled:opacity-30 hover:bg-overlay/5"
              style={{ color: 'rgb(var(--ui-250))' }}
              title="Zoom in"
            >
              <Plus size={12} />
            </button>
            <button onClick={handleFitZoom} className="p-1 rounded transition hover:bg-overlay/5" style={{ color: 'rgb(var(--ui-250))' }} title="Fit banner to view">
              <Maximize2 size={11} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
