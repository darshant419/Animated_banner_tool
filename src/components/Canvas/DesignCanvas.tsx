import React, { useRef, useEffect, useState, useCallback, useLayoutEffect, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import {
  Stage, Layer, Rect, Circle, Line, Text, Transformer, Image as KonvaImage, Path, Group,
} from 'react-konva';
import { useDesignStore, type Artboard, type DesignElement } from '../../store/designStore';
import { LayoutGrid, Square, Link2 } from 'lucide-react';
import Konva from 'konva';
import useImage from 'use-image';
import { ISIScroll } from './ISIScroll';
import { ISIOverlay } from './ISIOverlay';
import { InlineTextEditor } from './InlineTextEditor';
import { buildMasterTimeline, registerMasterSeeker, unregisterMasterSeeker } from './AnimationHelpers';
import { getElementBaseState, getElementTransformOffset, getKeyframeOffset, getRestingElement } from '../../utils/keyframes';
import { getPiStripStyle } from '../../utils/bannerExport';
import { buildBannerPackage, zipBannerPackage } from '../../utils/bannerPackage';
import { buildClickTagPlanForElements, linkKey } from '../../utils/bannerExport';
import { sanitizeRichText } from '../../utils/richText';
import { getTextAnimation } from '../../utils/textAnimations';
import { TextAnimationLayer, type TextAnimationSeeker } from './TextAnimationLayer';

const URLImage = React.forwardRef<Konva.Image, any>(function URLImage({ image, ...props }, ref) {
  const [img] = useImage(image.src);
  return <KonvaImage ref={ref} image={img} {...props} />;
});

const BackgroundImage = ({ src, width, height }: { src: string, width: number, height: number }) => {
  const [img] = useImage(src);
  return <KonvaImage image={img} width={width} height={height} />;
};

const GUIDELINE_OFFSET = 5;

/** Whether one of the element's hand-set keyframes sits under the playhead (their times count from the end of the entrance). */
const hasKeyframeAt = (el: DesignElement | undefined, playheadTime: number) => {
  if (!el?.anim?.keyframes?.length) return false;
  const time = Math.max(0, playheadTime - getKeyframeOffset(el));
  return el.anim.keyframes.some((k) => Math.abs(k.time - time) < 0.05);
};

/**
 * The keyframe a canvas edit writes to. With auto-key on the playhead decides,
 * so moving the playhead on and editing again records a new keyframe; a
 * keyframe selected on the timeline is only the target with auto-key off.
 */
const keyframeTarget = (
  elementId: string | null,
  selected: { elementId: string; keyframeId: string } | null,
  autoKeyframe: boolean,
) => (!autoKeyframe && selected && selected.elementId === elementId ? selected.keyframeId : undefined);

const exportStageAtDesignSize = (
  stage: Konva.Stage,
  width: number,
  height: number,
  pixelRatio: number,
) => {
  const originalSize = stage.size();
  const originalScale = stage.scale();
  try {
    stage.scale({ x: 1, y: 1 });
    stage.size({ width, height });
    stage.draw();
    return stage.toDataURL({ pixelRatio });
  } finally {
    stage.size(originalSize);
    stage.scale(originalScale);
    stage.draw();
  }
};

interface ShapeProps {
  el: DesignElement;
  /** All board elements — lets a docked PI strip find its tray. */
  elements?: DesignElement[];
  editingTextId?: string;
  isPlaying: boolean;
  registerNode: (id: string, node: Konva.Node | null) => void;
  onSelect: (id: string) => void;
  onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd: (e: any) => void;
  onEditText: (id: string) => void;
  onEditISI: (id: string) => void;
}

const ElementShape = memo(function ElementShape({
  el,
  elements,
  editingTextId,
  isPlaying,
  registerNode,
  onSelect,
  onDragMove,
  onDragEnd,
  onTransformEnd,
  onEditText,
  onEditISI,
}: ShapeProps) {
  const { offsetX, offsetY } = getElementTransformOffset(el);

  const commonProps = {
    id: el.id,
    x: el.x,
    y: el.y,
    width: el.width || 300,
    height: el.height || 200,
    rotation: el.rotation || 0,
    offsetX,
    offsetY,
    fill: el.fill,
    draggable: !el.locked && !isPlaying,
    visible: el.visible !== false,
    cornerRadius: el.cornerRadius,
    stroke: el.stroke,
    strokeWidth: el.strokeWidth,
    shadowBlur: el.shadowBlur,
    shadowColor: el.shadowColor,
    shadowOffsetX: el.shadowOffsetX,
    shadowOffsetY: el.shadowOffsetY,
    shadowOpacity: el.shadowOpacity,
    // Perf: skip perfect-pixel redraws so dragging stays smooth (esp. with shadows)
    perfectDrawEnabled: false,
    shadowForStrokeEnabled: false,
    onClick: () => onSelect(el.id),
    onTap: () => onSelect(el.id),
    onDragMove,
    onDragEnd,
    onTransformEnd,
    onEditText,
    onEditISI,
  };

  const ref = (node: Konva.Node | null) => registerNode(el.id, node);

  switch (el.type) {
    case 'rect':
      return <Rect ref={ref as any} {...commonProps} />;
    case 'circle':
      return <Circle ref={ref as any} {...commonProps} radius={(el.width || 100) / 2} />;
    case 'image':
      return <URLImage ref={ref as any} image={el} {...commonProps} />;
    case 'text': {
      // Konva has no separate fontWeight: it must be combined into fontStyle
      // (e.g. "bold", "italic", "bold italic"), otherwise bold text won't
      // render in the canvas preview.
      const konvaFontStyle =
        [el.fontWeight === 'bold' ? 'bold' : '', el.fontStyle === 'italic' ? 'italic' : '']
          .filter(Boolean)
          .join(' ') || 'normal';
      return (
        <Text
          ref={ref as any}
          {...commonProps}
          height={el.height || 60}
          text={el.text}
          fill={el.richText || getTextAnimation(el.textAnimation) || (editingTextId === el.id && !isPlaying) ? 'rgba(0, 0, 0, 0)' : el.fill}
          fontSize={el.fontSize}
          fontFamily={el.fontFamily}
          fontStyle={konvaFontStyle}
          textDecoration={el.textDecoration || 'none'}
          align={el.textAlign || 'left'}
          letterSpacing={el.letterSpacing || 0}
          lineHeight={el.lineHeight || 1.2}
          onDblClick={() => onEditText(el.id)}
        />
      );
    }
    case 'isiScroll':
      return (
        <ISIScroll
          ref={ref as any}
          id={el.id}
          x={el.x}
          y={el.y}
          width={el.width || 300}
          height={el.height || 200}
          draggable={!el.locked && !isPlaying}
          isAnimating={isPlaying}
          isiText={el.isiText || ''}
          isiScrollSpeed={el.isiScrollSpeed}
          fontSize={el.fontSize}
          fill={el.fill}
          hideText={true}
          isiLogoSrc={el.isiLogoSrc}
          isiLogoWidth={el.isiLogoWidth}
          isiLogoPosition={el.isiLogoPosition}
          isiPadding={el.isiPadding}
          isiBackgroundColor={el.isiBackgroundColor}
          isiScrollbarColor={el.isiScrollbarColor}
          isiScrollbarTrackColor={el.isiScrollbarTrackColor}
          isiScrollbarMarginTop={el.isiScrollbarMarginTop}
          isiScrollbarMarginRight={el.isiScrollbarMarginRight}
          isiScrollbarPadding={el.isiScrollbarPadding}
          isiScrollbarHeight={el.isiScrollbarHeight}
          isiScrollbarWidth={el.isiScrollbarWidth}
          isiLineHeight={el.isiLineHeight}
          isiLetterSpacing={el.isiLetterSpacing}
          isiFontFamily={el.isiFontFamily}
          isiFontWeight={el.isiFontWeight}
          isiFontStyle={el.isiFontStyle}
          onClick={() => onSelect(el.id)}
          onDblClick={() => onEditISI(el.id)}
          onDragEnd={onDragEnd}
          onTransformEnd={onTransformEnd}
        />
      );
    case 'piStrip': {
      // Standalone PI strip: a band plus its label. Its own box (and therefore
      // its own z-order) comes from the normal element rendering order.
      // DOCKED strips are skipped here — they render pinned inside their ISI
      // tray (see ISIOverlay), so drawing them free would duplicate them.
      const dockedTo = elements?.find((t) => t.id === el.dockedIsiId && t.type === 'isiScroll' && t.visible !== false);
      if (el.dockedIsiId && dockedTo) return null;
      const s = getPiStripStyle(el);
      const konvaFontStyle = [el.fontWeight === 'bold' ? 'bold' : ''].filter(Boolean).join(' ') || 'normal';
      return (
        <Group ref={ref as any} {...commonProps}>
          <Rect
            width={el.width || 300}
            height={el.height || 20}
            fill={s.background}
            cornerRadius={s.borderRadius}
          />
          <Text
            text={el.text || ''}
            width={el.width || 300}
            height={el.height || 20}
            padding={s.paddingLeft}
            x={0}
            y={0}
            fontSize={el.fontSize || 10}
            fontFamily={el.fontFamily || 'Arial, Helvetica, sans-serif'}
            fontStyle={konvaFontStyle}
            fill={editingTextId === el.id && !isPlaying ? 'rgba(0, 0, 0, 0)' : el.fill || '#000000'}
            align={s.align}
            verticalAlign="middle"
            textDecoration={el.linkUrl ? 'underline' : 'normal'}
            onDblClick={() => onEditText(el.id)}
          />
        </Group>
      );
    }
    case 'shape':
      return (
        <Path
          ref={ref as any}
          {...commonProps}
          data={el.path || ''}
          scaleX={(el.width || 50) / 24}
          scaleY={(el.height || 50) / 24}
        />
      );
    default:
      return null;
  }
});

interface BoardStageProps {
  board: Artboard;
  isActive: boolean;
  zoom: number;
  registerStage?: (id: string, stage: Konva.Stage | null) => void;
}

/**
 * A fully interactive editing surface for one artboard. Used both for the
 * focused single-size view and for each tile of the multi-size view, so every
 * banner size can be edited without switching away from the others.
 */
const BoardStage: React.FC<BoardStageProps> = ({ board, isActive, zoom, registerStage }) => {
  const {
    selectedId,
    selectedKeyframe,
    autoKeyframe,
    updateElement,
    selectElement,
    selectKeyframe,
    recordCanvasKeyframe,
    totalDuration,
    isPlaying,
    playheadTime,
    canvasBackground,
    canvasBackgroundImage,
    setActiveArtboard,
  } = useDesignStore();

  const trRef = useRef<Konva.Transformer>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Map<string, Konva.Node>>(new Map());
  const richTextRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [canvasOffset, setCanvasOffset] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const masterRef = useRef<gsap.core.Timeline | null>(null);
  const [guides, setGuides] = useState<{ x?: number, y?: number }[]>([]);
  const [editingText, setEditingText] = useState<{ id: string } | null>(null);
  const [editingISI, setEditingISI] = useState<{ id: string; header: string; html: string } | null>(null);

  const elements = board.elements;

  // Click-tag areas of this board, resolved with the exporter's own rules so the
  // canvas shows exactly which regions of the banner are clickable. A docked
  // PI strip renders pinned inside its tray (not at its own x/y), so it gets
  // no free-floating hotspot box — its link lives in the tray header instead.
  const linkPlan = useMemo(() => buildClickTagPlanForElements(elements), [elements]);
  const linkAreas = elements.flatMap((el) => {
    if (el.type === 'piStrip' && el.dockedIsiId && elements.some((t) => t.id === el.dockedIsiId && t.type === 'isiScroll' && t.visible !== false)) return [];
    const link = linkPlan.byElementSlot[linkKey(el.id, 'box')];
    return link ? [{ el, link }] : [];
  });

  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (node) nodeRefs.current.set(id, node);
    else nodeRefs.current.delete(id);
  }, []);

  const syncRichTextOverlay = useCallback((id: string) => {
    const node = nodeRefs.current.get(id);
    const overlay = richTextRefs.current.get(id);
    if (!node || !overlay) return;
    const offsetX = node.offsetX();
    const offsetY = node.offsetY();
    overlay.style.left = `${node.x() - offsetX}px`;
    overlay.style.top = `${node.y() - offsetY}px`;
    overlay.style.opacity = String(node.opacity());
    overlay.style.transform = `rotate(${node.rotation()}deg) scale(${node.scaleX()}, ${node.scaleY()})`;
  }, []);

  // Letter/word text effects (TextAnimationLayer) are seeked from the same
  // playhead as the Konva master timeline. At t=0 while paused they show their
  // final frame, matching how every other element shows its base state there.
  const textSeekers = useRef<Map<string, TextAnimationSeeker>>(new Map());
  const playStateRef = useRef({ t: playheadTime, playing: isPlaying });
  playStateRef.current = { t: playheadTime, playing: isPlaying };
  // Both the 60fps master seeker and the ~30fps store effect report the
  // playhead; skipping repeats keeps a late store update from dragging the
  // letters back a frame (visible as a jerk while scrubbing / playing).
  const lastTextSeekRef = useRef<{ t: number; settled: boolean } | null>(null);
  const seekTextAnimations = useCallback((t: number, playing: boolean) => {
    const settled = !playing && t === 0;
    const last = lastTextSeekRef.current;
    if (last && last.t === t && last.settled === settled) return;
    lastTextSeekRef.current = { t, settled };
    textSeekers.current.forEach((seek) => seek(t, settled));
  }, []);
  const textBoxRegistrars = useRef<Map<string, (node: HTMLDivElement | null) => void>>(new Map());
  const getTextBoxRegistrar = useCallback((id: string) => {
    let fn = textBoxRegistrars.current.get(id);
    if (!fn) {
      fn = (node) => {
        if (node) richTextRefs.current.set(id, node);
        else richTextRefs.current.delete(id);
      };
      textBoxRegistrars.current.set(id, fn);
    }
    return fn;
  }, []);
  const textSeekerRegistrars = useRef<Map<string, (s: TextAnimationSeeker | null) => void>>(new Map());
  const getTextSeekerRegistrar = useCallback((id: string) => {
    let fn = textSeekerRegistrars.current.get(id);
    if (!fn) {
      fn = (seeker) => {
        if (seeker) {
          textSeekers.current.set(id, seeker);
          const { t, playing } = playStateRef.current;
          const last = lastTextSeekRef.current;
          seeker(last ? last.t : t, last ? last.settled : !playing && t === 0);
        } else {
          textSeekers.current.delete(id);
        }
      };
      textSeekerRegistrars.current.set(id, fn);
    }
    return fn;
  }, []);

  // ISI trays are HTML overlays laid out at the element's resting x/y; the
  // master timeline animates the (hidden) Konva shell. Mirror the shell's
  // animated state onto the tray each frame. Only `transform`, `transform-origin`
  // and `filter` are written — React never sets those on the tray, so its own
  // style updates (position, edit/preview opacity) can't fight this.
  const isiBoxes = useRef<Map<string, HTMLDivElement>>(new Map());
  const isiBoxRegistrars = useRef<Map<string, (node: HTMLDivElement | null) => void>>(new Map());
  const getIsiBoxRegistrar = useCallback((id: string) => {
    let fn = isiBoxRegistrars.current.get(id);
    if (!fn) {
      fn = (node) => {
        if (node) isiBoxes.current.set(id, node);
        else isiBoxes.current.delete(id);
      };
      isiBoxRegistrars.current.set(id, fn);
    }
    return fn;
  }, []);
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const syncIsiOverlays = useCallback(() => {
    isiBoxes.current.forEach((box, id) => {
      const node = nodeRefs.current.get(id);
      const el = elementsRef.current.find((e) => e.id === id);
      if (!node || !el) return;
      const ox = node.offsetX();
      const oy = node.offsetY();
      // Konva draws local point p at pos + R·S·(p − offset); the tray is laid
      // out at el.x(+margin), so translate by the node's displacement and use
      // the node offset as the CSS transform origin.
      const dx = node.x() - ox - (el.x || 0);
      const dy = node.y() - oy - (el.y || 0);
      const r = node.rotation();
      const sx = node.scaleX();
      const sy = node.scaleY();
      const o = node.opacity();
      const still = dx === 0 && dy === 0 && r === 0 && sx === 1 && sy === 1;
      box.style.transformOrigin = `${ox}px ${oy}px`;
      box.style.transform = still ? '' : `translate(${dx}px, ${dy}px) rotate(${r}deg) scale(${sx}, ${sy})`;
      box.style.filter = o >= 1 ? '' : `opacity(${Math.max(0, o)})`;
      box.style.visibility = o <= 0.001 ? 'hidden' : '';
    });
  }, []);

  const syncRichTextOverlays = useCallback(() => {
    syncIsiOverlays();
    elements.forEach((el) => {
      if (el.type === 'text' && (el.richText || getTextAnimation(el.textAnimation)) && el.visible !== false) {
        syncRichTextOverlay(el.id);
      }
    });
  }, [elements, syncRichTextOverlay, syncIsiOverlays]);

  // Clean up node refs on unmount so stale Konva node references don't
  // leak into the next artboard when switching sizes.
  useEffect(() => {
    return () => {
      nodeRefs.current.clear();
    };
  }, []);

  // Measure the canvas container position on screen so the inline text
  // editor (portaled to document.body) can position itself relative to
  // the canvas instead of the document origin. Re-measure on scroll/resize so
  // the editor keeps tracking the canvas when the workspace scrolls.
  useLayoutEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      const left = rect.left + container.clientLeft;
      const top = rect.top + container.clientTop;
      setCanvasOffset((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [board.width, board.height, zoom]);

  // Clicking anywhere on a non-focused board makes it the active editing target.
  const activate = useCallback(() => {
    if (!isActive) setActiveArtboard(board.id);
  }, [isActive, board.id, setActiveArtboard]);

  const getLineGuideStops = useCallback((skipShapeId: string) => {
    const vertical = [0, board.width / 2, board.width];
    const horizontal = [0, board.height / 2, board.height];
    elements.forEach((el) => {
      if (el.id === skipShapeId) return;
      vertical.push(el.x, el.x + (el.width || 0) / 2, el.x + (el.width || 0));
      horizontal.push(el.y, el.y + (el.height || 0) / 2, el.y + (el.height || 0));
    });
    return {
      vertical: Array.from(new Set(vertical)),
      horizontal: Array.from(new Set(horizontal)),
    };
  }, [elements, board.width, board.height]);

  const getObjectSnappingEdges = (node: Konva.Node) => {
    const box = node.getClientRect();
    return {
      vertical: [
        { guide: box.x, offset: box.x - node.x(), snap: 'start' },
        { guide: box.x + box.width / 2, offset: (box.x + box.width / 2) - node.x(), snap: 'center' },
        { guide: box.x + box.width, offset: (box.x + box.width) - node.x(), snap: 'end' },
      ],
      horizontal: [
        { guide: box.y, offset: box.y - node.y(), snap: 'start' },
        { guide: box.y + box.height / 2, offset: (box.y + box.height / 2) - node.y(), snap: 'center' },
        { guide: box.y + box.height, offset: (box.y + box.height) - node.y(), snap: 'end' },
      ],
    };
  };

  const handleDragMove = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    const stage = e.target.getStage();
    if (!stage) return;
    const lineGuideStops = getLineGuideStops(e.target.id());
    const itemBounds = getObjectSnappingEdges(e.target);
    const resultGuides: { x?: number, y?: number }[] = [];

    itemBounds.vertical.forEach((itemBound) => {
      lineGuideStops.vertical.forEach((guide) => {
        if (Math.abs(guide - itemBound.guide) < GUIDELINE_OFFSET) {
          resultGuides.push({ x: guide });
          e.target.x(guide - itemBound.offset);
        }
      });
    });
    itemBounds.horizontal.forEach((itemBound) => {
      lineGuideStops.horizontal.forEach((guide) => {
        if (Math.abs(guide - itemBound.guide) < GUIDELINE_OFFSET) {
          resultGuides.push({ y: guide });
          e.target.y(guide - itemBound.offset);
        }
      });
    });
    setGuides(resultGuides);
    syncRichTextOverlay(e.target.id());
  }, [getLineGuideStops, syncRichTextOverlay]);

  const handleDragEnd = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    setGuides([]);
    const id = e.target.id();
    const el = elements.find((item) => item.id === id);
    const targetKf = keyframeTarget(id, selectedKeyframe, autoKeyframe);
    const hasKfAtPlayhead = hasKeyframeAt(el, playheadTime);
    const isKf = Boolean(targetKf || (autoKeyframe && (playheadTime >= 0 || hasKfAtPlayhead)));

    if (isKf) {
      recordCanvasKeyframe(
        id,
        {
          x: Math.round(e.target.x()),
          y: Math.round(e.target.y()),
          scaleX: Math.round(e.target.scaleX() * 100) / 100,
          scaleY: Math.round(e.target.scaleY() * 100) / 100,
          rotation: Math.round(e.target.rotation()),
        },
        targetKf,
      );
    } else {
      updateElement(id, { x: e.target.x(), y: e.target.y() });
    }
  }, [elements, selectedKeyframe, autoKeyframe, playheadTime, recordCanvasKeyframe, updateElement]);

  const handleTransformEnd = useCallback((e: any) => {
    const node = e.target;
    const id = node.id();
    const el = elements.find((item) => item.id === id);
    const targetKf = keyframeTarget(id, selectedKeyframe, autoKeyframe);
    const hasKfAtPlayhead = hasKeyframeAt(el, playheadTime);
    const isKf = Boolean(targetKf || (autoKeyframe && (playheadTime >= 0 || hasKfAtPlayhead)));

    // ISI tray: always a real resize (never a scale keyframe). The tray is an
    // HTML overlay sized from width/height and ignores Konva scale, and a Konva
    // Group reports width()/height() as 0 — so derive the size from the stored
    // element dimensions times the transformer's scale.
    if (el?.type === 'isiScroll') {
      const newWidth = Math.max(40, Math.round((el.width || 300) * node.scaleX()));
      const newHeight = Math.max(30, Math.round((el.height || 200) * node.scaleY()));
      node.scaleX(1);
      node.scaleY(1);
      node.rotation(0);
      updateElement(id, {
        x: Math.round(node.x()),
        y: Math.round(node.y()),
        width: newWidth,
        height: newHeight,
      });
      return;
    }

    if (isKf) {
      recordCanvasKeyframe(
        id,
        {
          x: Math.round(node.x()),
          y: Math.round(node.y()),
          scaleX: Math.round(node.scaleX() * 100) / 100,
          scaleY: Math.round(node.scaleY() * 100) / 100,
          rotation: Math.round(node.rotation()),
        },
        targetKf,
      );
    } else {
      updateElement(id, {
        x: node.x(),
        y: node.y(),
        width: node.width() * node.scaleX(),
        height: node.height() * node.scaleY(),
        rotation: node.rotation(),
      });
      node.scaleX(1);
      node.scaleY(1);
    }
  }, [elements, selectedKeyframe, autoKeyframe, playheadTime, recordCanvasKeyframe, updateElement]);

  // Build this board's animation timeline and seek it with the shared playhead,
  // so previews animate on every visible size during playback.
  useLayoutEffect(() => {
    if (masterRef.current) masterRef.current.kill();
    masterRef.current = buildMasterTimeline(
      nodeRefs.current,
      elements,
      totalDuration,
      false,
    );
    masterRef.current.seek(playheadTime, false);
    syncRichTextOverlays();
    // Force Konva to redraw the stage so elements render at their correct
    // positions immediately after switching artboards / sizes.
    stageRef.current?.batchDraw();
    // Let the Timeline drive this board's canvas at 60fps without a global store
    // update on every frame (keeps playback smooth and panels from re-rendering).
    registerMasterSeeker(board.id, (t) => {
      seekTextAnimations(t, true);
      if (masterRef.current) {
        masterRef.current.seek(t, false);
        stageRef.current?.batchDraw();
        if (trRef.current && selectedId) {
          trRef.current.forceUpdate();
          trRef.current.getLayer()?.batchDraw();
        }
        // Playback and scrubbing no longer update the store per frame, so this
        // is the only per-frame path: keep every HTML overlay (rich text, text
        // effects, ISI tray) glued to its animated Konva node. It only writes
        // a few style properties per overlay — no layout reads, no React.
        syncRichTextOverlays();
      }
    });
    return () => {
      unregisterMasterSeeker(board.id);
      masterRef.current?.kill();
      masterRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- playheadTime intentionally excluded: it only seeks, and rebuilding each tick is wasteful.
  }, [elements, totalDuration, board.width, board.height, syncRichTextOverlays, syncRichTextOverlay, syncIsiOverlays, seekTextAnimations, selectedId]);

  useEffect(() => {
    seekTextAnimations(playheadTime, isPlaying);
    if (masterRef.current) {
      masterRef.current.seek(playheadTime, false);
      stageRef.current?.batchDraw();
      if (trRef.current && selectedId) {
        trRef.current.forceUpdate();
        trRef.current.getLayer()?.batchDraw();
      }
    }
    syncRichTextOverlays();
  }, [playheadTime, isPlaying, selectedId, syncRichTextOverlays, seekTextAnimations]);

  // Overlays follow the canvas from the master seeker every frame during
  // playback / scrubbing; here they only need a sync when playback toggles.
  useEffect(() => {
    syncRichTextOverlays();
  }, [isPlaying, syncRichTextOverlays]);

  // When paused at the very start, show the designer base state so elements stay
  // visible while editing (their entrance animation may begin hidden/offset at t=0).
  useEffect(() => {
    if (isPlaying || playheadTime !== 0) return;
    elements.forEach((el) => {
      // Keyframes without an entrance already start on the opening keyframe.
      if (el.anim && el.anim.keyframes.length > 0 && getKeyframeOffset(el) === 0) return;
      const node = nodeRefs.current.get(el.id);
      if (!node) return;
      const b = getElementBaseState(getRestingElement(el));
      node.x(b.x);
      node.y(b.y);
      node.opacity((b.opacity ?? 100) / 100);
      node.rotation(b.rotation || 0);
      node.scaleX(b.scaleX || 1);
      node.scaleY(b.scaleY || 1);
    });
    nodeRefs.current.forEach((n) => n.getLayer()?.batchDraw());
    syncRichTextOverlays();
  }, [isPlaying, playheadTime, elements, syncRichTextOverlays]);

  // Transformer selection G�� only the active board shows selection handles, so
  // picking a component in the multi-size view never highlights other sizes.
  useEffect(() => {
    if (!trRef.current) return;
    if (!isActive) {
      trRef.current.nodes([]);
      trRef.current.getLayer()?.batchDraw();
      return;
    }
    const node = trRef.current.getStage()?.findOne('#' + selectedId);
    if (selectedId && node) {
      trRef.current.nodes([node]);
      trRef.current.getLayer()?.batchDraw();
    } else {
      trRef.current.nodes([]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [selectedId, elements, isActive]);

  // Keyboard nudging G�� only the active board handles it (others are mounted too).
  // Keyboard nudging
  useEffect(() => {
    if (!isActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if (!selectedId || isPlaying) return;
      const el = elements.find((el) => el.id === selectedId);
      if (!el || el.locked) return;

      const node = nodeRefs.current.get(selectedId);
      const currentX = node ? node.x() : (el.x || 0);
      const currentY = node ? node.y() : (el.y || 0);

      const targetKf = keyframeTarget(selectedId, selectedKeyframe, autoKeyframe);
      const hasKf = hasKeyframeAt(el, playheadTime);
      const isKf = Boolean(targetKf || (autoKeyframe && (playheadTime > 0.04 || hasKf)));

      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;
      if (e.key === 'ArrowUp') { dy = -step; e.preventDefault(); }
      else if (e.key === 'ArrowDown') { dy = step; e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { dx = -step; e.preventDefault(); }
      else if (e.key === 'ArrowRight') { dx = step; e.preventDefault(); }
      else return;

      if (isKf) {
        recordCanvasKeyframe(
          selectedId,
          { x: currentX + dx, y: currentY + dy },
          targetKf,
        );
      } else {
        updateElement(selectedId, { x: (el.x || 0) + dx, y: (el.y || 0) + dy });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, selectedId, elements, updateElement, recordCanvasKeyframe, selectedKeyframe, autoKeyframe, playheadTime, isPlaying]);

  const checkDeselect = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    activate();
    const clickedOnEmpty = e.target === e.target.getStage() || e.target.name() === 'canvas-bg';
    if (clickedOnEmpty) {
      selectElement(null);
      selectKeyframe(null);
    }
  };

  // Hand cursor over elements, default arrow over the empty canvas.
  const handleStageMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    const stage = e.target.getStage();
    if (!stage) return;
    const onEmpty = e.target === stage || e.target.name() === 'canvas-bg';
    stage.container().style.cursor = onEmpty ? 'default' : 'pointer';
  };

  const handleStageMouseLeave = () => {
    const container = stageRef.current?.container();
    if (container) container.style.cursor = 'default';
  };

  // Inline text editing (double-click a text element on canvas).
  const startEditText = useCallback((id: string) => {
    if (!isActive || isPlaying) return;
    const el = elements.find((e) => e.id === id);
    if (!el || el.locked) return;
    setEditingText({ id });
  }, [isActive, isPlaying, elements]);

  // On-canvas ISI editor (double-click the ISI tray).
  const startEditISI = useCallback((id: string) => {
    if (!isActive || isPlaying) return;
    const el = elements.find((e) => e.id === id);
    if (!el || el.locked) return;
    setEditingISI({ id, header: el.isiHeaderText || '', html: el.isiText || '' });
  }, [isActive, isPlaying, elements]);

  const commitISI = () => {
    if (editingISI) {
      updateElement(editingISI.id, { isiText: editingISI.html, isiHeaderText: editingISI.header });
    }
    setEditingISI(null);
  };

  const editingElement = editingText ? elements.find((e) => e.id === editingText.id) : null;
  const selectedElement = elements.find((el) => el.id === selectedId);
  const activeKfTarget = keyframeTarget(selectedId, selectedKeyframe, autoKeyframe);
  const hasKfAtPlayhead = hasKeyframeAt(selectedElement, playheadTime);
  const isEditingKeyframe = Boolean(activeKfTarget || (autoKeyframe && (playheadTime > 0.04 || hasKfAtPlayhead)));

  return (
    <div
      ref={canvasContainerRef}
      data-canvas-board
      className={`relative bg-white overflow-hidden transition-shadow ${isActive ? 'shadow-xl' : 'shadow-md'
        }`}
      style={{ width: board.width * zoom, height: board.height * zoom, border: '1px solid #000000', boxSizing: 'border-box' }}
    >
      {isActive && selectedId && isEditingKeyframe && !isPlaying && (
        <div className="absolute top-2 left-2 z-30 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#121218]/90 text-amber-300 border border-amber-500/40 shadow-lg backdrop-blur">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
          <span>{activeKfTarget || hasKfAtPlayhead ? 'Editing Keyframe' : 'Recording Keyframe'} @ {playheadTime.toFixed(2)}s</span>
          <span className="text-gray-400 text-[10px] ml-1">(Drag / Scale to animate)</span>
        </div>
      )}
      <Stage
        ref={(stage) => {
          stageRef.current = stage;
          registerStage?.(board.id, stage ?? null);
        }}
        width={board.width * zoom}
        height={board.height * zoom}
        scaleX={zoom}
        scaleY={zoom}
        onMouseDown={checkDeselect}
        onTouchStart={checkDeselect}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
      >
        <Layer>
          <Rect
            name="canvas-bg"
            width={board.width}
            height={board.height}
            fill={canvasBackground}
            onClick={() => { selectElement(null); selectKeyframe(null); }}
            onTap={() => { selectElement(null); selectKeyframe(null); }}
          />
          {canvasBackgroundImage && (
            <BackgroundImage src={canvasBackgroundImage} width={board.width} height={board.height} />
          )}

          {elements.map((el) => (
            <ElementShape
              key={el.id}
              el={el}
              elements={elements}
              editingTextId={editingText?.id}
              isPlaying={isPlaying}
              registerNode={registerNode}
              onSelect={(id) => { activate(); selectElement(id); }}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
              onTransformEnd={handleTransformEnd}
              onEditText={startEditText}
              onEditISI={startEditISI}
            />
          ))}

          {guides.map((guide, i) => (
            <Line
              key={i}
              points={guide.x !== undefined ? [guide.x, 0, guide.x, board.height] : [0, guide.y!, board.width, guide.y!]}
              stroke="rgb(0, 161, 255)"
              strokeWidth={1}
              dash={[4, 6]}
            />
          ))}

          {isActive && selectedId && (
            <Transformer
              ref={trRef}
              keepRatio={selectedElement?.type !== 'isiScroll'}
              rotateEnabled={selectedElement?.type !== 'isiScroll'}
              ignoreStroke={selectedElement?.type === 'isiScroll'}
              borderStroke={isEditingKeyframe ? '#f59e0b' : 'rgb(0, 161, 255)'}
              anchorStroke={isEditingKeyframe ? '#f59e0b' : 'rgb(0, 161, 255)'}
              anchorFill="#ffffff"
              borderDash={isEditingKeyframe ? [4, 4] : undefined}
              onTransform={() => {
                if (selectedId) syncRichTextOverlay(selectedId);
              }}
            />
          )}
        </Layer>
      </Stage>

      <div
        className="absolute left-0 top-0"
        style={{
          width: board.width,
          height: board.height,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
      {elements.map((el, index) => {
        if (el.type !== 'text' || el.visible === false || !getTextAnimation(el.textAnimation)) return null;
        const { offsetX, offsetY } = getElementTransformOffset(el);
        return (
          <TextAnimationLayer
            key={`text-anim-${el.id}`}
            el={el}
            zIndex={index + 1}
            offsetX={offsetX}
            offsetY={offsetY}
            isPlaying={isPlaying}
            registerBox={getTextBoxRegistrar(el.id)}
            registerSeeker={getTextSeekerRegistrar(el.id)}
          />
        );
      })}

      {elements.map((el, index) => {
        if (el.type !== 'text' || !el.richText || el.visible === false || getTextAnimation(el.textAnimation)) return null;
        const { offsetX, offsetY } = getElementTransformOffset(el);
        return (
          <div
            key={`rich-text-${el.id}`}
            ref={(node) => {
              if (node) richTextRefs.current.set(el.id, node);
              else richTextRefs.current.delete(el.id);
            }}
            aria-hidden="true"
            className="absolute overflow-hidden"
            style={{
              left: el.x - offsetX,
              top: el.y - offsetY,
              width: el.width || 300,
              height: el.height || 60,
              zIndex: index + 1,
              opacity: (el.opacity ?? 100) / 100,
              color: el.fill || '#000000',
              fontSize: el.fontSize || 12,
              fontFamily: el.fontFamily || 'Arial, sans-serif',
              fontWeight: el.fontWeight || 'normal',
              fontStyle: el.fontStyle || 'normal',
              textDecoration: el.textDecoration || 'none',
              textAlign: el.textAlign || 'left',
              lineHeight: el.lineHeight || 1.2,
              letterSpacing: `${el.letterSpacing || 0}px`,
              whiteSpace: 'pre-wrap',
              overflowWrap: 'break-word',
              transform: `rotate(${el.rotation || 0}deg) scale(${el.scaleX || 1}, ${el.scaleY || 1})`,
              transformOrigin: el.transformOrigin || '50% 50%',
              pointerEvents: isPlaying ? 'auto' : 'none',
            }}
            dangerouslySetInnerHTML={{ __html: sanitizeRichText(el.richText) }}
          />
        );
      })}

      {/* Click-tag areas: an HTML overlay (outside the Konva stage, so it can
          never leak into the PNG export) marking where the banner is clickable.
          Boxes are drawn unrotated, i.e. the exported hotspot's own geometry. */}
      {isActive && !isPlaying && linkAreas.map(({ el, link }) => (
        <div
          key={`link-area-${el.id}`}
          className="absolute border border-dashed border-emerald-500/50 pointer-events-none"
          style={{
            left: el.x,
            top: el.y,
            width: el.width || 0,
            height: el.height || 0,
            zIndex: 120,
          }}
        >
          <span className="absolute -top-[9px] left-0 inline-flex items-center gap-1 px-1 py-[3px] rounded bg-emerald-600 text-white text-[9px] font-medium leading-none whitespace-nowrap">
            <Link2 size={9} />
            {link.name || 'link'}
          </span>
        </div>
      ))}

      {/* Rich HTML ISI content — the ISI tray lives on its OWN layer above the
          banner canvas, and its scroll timeline is fully independent of the
          master banner timeline. Respects the element's visibility toggle;
          during playback it becomes interactive (hover pause + scrollbar). */}
      {elements.some((el) => el.type === 'isiScroll' && el.visible !== false) && (
        elements.filter((el) => el.type === 'isiScroll' && el.visible !== false).map((el) => (
          <ISIOverlay key={el.id} element={el} isActive={true} isAnimating={isPlaying} allElements={elements} registerBox={getIsiBoxRegistrar(el.id)} />
        ))
      )}
      </div>

      {/* Inline rich-text editor overlay */}
      {editingElement && (
        <InlineTextEditor
          element={editingElement}
          canvasOffset={canvasOffset}
          canvasWidth={board.width}
          canvasHeight={board.height}
          zoom={zoom}
          onCommit={(richText, text) => {
            updateElement(editingElement.id, { richText, text });
            setEditingText(null);
          }}
          onCancel={() => setEditingText(null)}
          canvasBackground={canvasBackground}
        />
      )}

      {/* On-canvas ISI rich-content editor G�� rendered via a portal so the banner's
          overflow-hidden wrapper can't clip or misposition it */}
      {editingISI && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60" onClick={commitISI}>
          <div className="bg-[#15151c] border border-[#2a2a35] rounded-xl shadow-2xl w-[600px] max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#232330]">
              <div>
                <h3 className="font-semibold text-gray-50 text-sm">Edit ISI content</h3>
                <p className="text-xs text-gray-400 mt-0.5">Rich HTML double-click the ISI tray on canvas to reopen</p>
              </div>
              <button onClick={commitISI} className="text-gray-400 hover:text-white text-xl leading-none">&times;</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="text-[11px] text-gray-400 mb-1 block">Header text (patient link strip)</label>
                <input
                  type="text"
                  value={editingISI.header}
                  onChange={(e) => setEditingISI({ ...editingISI, header: e.target.value })}
                  className="w-full border border-[#2a2a35] rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-[#1a1a21] text-gray-100"
                  placeholder="e.g. Prescribing Information & Important Safety Information"
                />
              </div>
              <div>
                <label className="text-[11px] text-gray-400 mb-1 block">ISI body HTML</label>
                <textarea
                  value={editingISI.html}
                  onChange={(e) => setEditingISI({ ...editingISI, html: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      commitISI();
                    }
                  }}
                  className="w-full border border-[#2a2a35] rounded-lg px-3 py-2 text-sm focus:border-red-500 focus:outline-none resize-y bg-[#1a1a21] transition-all font-mono min-h-[280px] text-gray-100"
                  spellCheck={false}
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[#232330]">
              <button onClick={commitISI} className="px-4 py-1.5 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700">
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};

export const DesignCanvas: React.FC = () => {
  const {
    elements,
    artboards,
    activeArtboardId,
    setMultiArtboardView,
    multiArtboardView,
    selectElement,
    canvasWidth,
    canvasHeight,
    totalDuration,
    loop,
    canvasBackground,
    canvasBackgroundImage,
    useAsClickTag,
    clickTagUrl,
    clickTagTarget,
  } = useDesignStore();

  const [zoom, setZoom] = useState(1);
  const setZoomClamped = useCallback((delta: number) => {
    setZoom((current) => Math.min(Math.max(current + delta, 0.5), 3));
  }, []);
  const zoomRef = useRef<HTMLDivElement>(null);

  // Live stage instances by artboard id G lets exports grab the focused board's stage.
  const stageRegistry = useRef<Map<string, Konva.Stage>>(new Map());
  const registerStage = useCallback((id: string, stage: Konva.Stage | null) => {
    if (stage) stageRegistry.current.set(id, stage);
    else stageRegistry.current.delete(id);
  }, []);

  const activeBoard = artboards.find((a) => a.id === activeArtboardId) ?? artboards[0];

  // Export PNG (focused size).
  useEffect(() => {
    const handleExport = () => {
      const stage = stageRegistry.current.get(activeArtboardId);
      if (stage) {
        selectElement(null);
        setTimeout(() => {
          const dataURL = exportStageAtDesignSize(stage, canvasWidth, canvasHeight, 2);
          const link = document.createElement('a');
          link.download = `banner-${canvasWidth}x${canvasHeight}.png`;
          link.href = dataURL;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }, 0);
      }
    };
    const handleGetThumbnail = (e: any) => {
      const stage = activeArtboardId ? stageRegistry.current.get(activeArtboardId) : null;
      if (stage && e.detail?.callback) {
        try {
          const dataURL = exportStageAtDesignSize(stage, canvasWidth, canvasHeight, 1);
          e.detail.callback(dataURL);
        } catch (err) {
          console.error('Failed to export thumbnail:', err);
          e.detail.callback(null);
        }
      }
    };

    window.addEventListener('export-canvas', handleExport);
    window.addEventListener('get-canvas-thumbnail', handleGetThumbnail as EventListener);
    return () => {
      window.removeEventListener('export-canvas', handleExport);
      window.removeEventListener('get-canvas-thumbnail', handleGetThumbnail as EventListener);
    };
  }, [selectElement, activeArtboardId, canvasWidth, canvasHeight]);

  // Export HTML package in traditional banner format with CSS classes and setTimeout timeline.
  useEffect(() => {
    const handleExportHTML = async () => {
      const pkg = await buildBannerPackage({
        canvasWidth,
        canvasHeight,
        canvasBackground,
        canvasBackgroundImage,
        totalDuration,
        loop,
        elements,
        useAsClickTag,
        clickTagUrl,
        clickTagTarget,
      });
      const content = await zipBannerPackage(pkg);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = 'banner-package-' + canvasWidth + 'x' + canvasHeight + '.zip';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    };
    window.addEventListener('export-html', handleExportHTML);
    return () => window.removeEventListener('export-html', handleExportHTML);
  }, [elements, canvasWidth, canvasHeight, loop, totalDuration, canvasBackground, canvasBackgroundImage, useAsClickTag, clickTagUrl, clickTagTarget]);

  // Ctrl/Cmd + wheel zooms the artboard without scaling the surrounding controls.
  useEffect(() => {
    const container = zoomRef.current;
    if (!container) return;
    const handler = (e: WheelEvent) => {
      const target = e.target;
      if (!(target instanceof Element) || !target.closest('[data-canvas-board]')) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoomClamped(e.deltaY > 0 ? -0.1 : 0.1);
    };
    container.addEventListener('wheel', handler, { passive: false });
    return () => container.removeEventListener('wheel', handler);
  }, [setZoomClamped]);

  const segBtn = (active: boolean) =>
    `flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${
      active ? 'bg-red-600 text-white shadow-sm' : 'text-gray-400 hover:text-white hover:bg-white/10'
    }`;

  return (
    <div
      ref={(el) => {
        zoomRef.current = el;
      }}
      className="flex-1 bg-gray-100 flex flex-col items-center justify-start overflow-auto p-4 sm:p-6 md:p-8 pt-10 sm:pt-14 md:pt-16 relative"
    >
      {/* View mode toggle */}
      <div className="absolute top-4 right-4 z-50 flex items-center gap-1 bg-[#15151c] border border-[#2a2a35] rounded-lg p-1 shadow-lg">
        <button
          onClick={() => setMultiArtboardView(false)}
          className={segBtn(!multiArtboardView)}
          title="Edit one size at a time"
        >
          <Square size={12} /> Single
        </button>
        <button
          onClick={() => setMultiArtboardView(true)}
          className={segBtn(multiArtboardView)}
          title="Show and edit all sizes together"
        >
          <LayoutGrid size={12} /> All sizes ({artboards.length})
        </button>
      </div>

      {multiArtboardView ? (
        /* Multi-size view G�� every artboard live & editable side by side */
        <div className="w-full min-h-full flex flex-wrap items-start justify-center gap-x-4 sm:gap-x-6 md:gap-x-8 gap-y-6 sm:gap-y-8 md:gap-y-10">
          {artboards.map((ab) => (
            <div
              key={ab.id}
              className={`rounded-xl border p-2 ${activeArtboardId === ab.id ? 'border-white bg-white/5' : 'border-[#2a2a35] bg-[#15151c]'}`}
            >
              <div className="flex items-center justify-between gap-3 px-1 pb-2">
                <span className="text-[11px] font-semibold text-gray-100">{ab.label}</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] text-gray-500 font-mono">{ab.width}+�{ab.height}</span>
                  {activeArtboardId === ab.id ? (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-400 font-bold tracking-wide">EDITING</span>
                  ) : (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/5 text-gray-500">click to edit</span>
                  )}
                </span>
              </div>
              <BoardStage
                board={ab}
                isActive={activeArtboardId === ab.id}
                zoom={zoom}
                registerStage={registerStage}
              />
            </div>
          ))}
        </div>
      ) : (
        /* Focused single-size view */
        activeBoard && (
          <div className="m-auto">
            <BoardStage
              key={activeBoard.id}
              board={activeBoard}
              isActive={true}
              zoom={zoom}
              registerStage={registerStage}
            />
          </div>
        )
      )}
    </div>
  );
};
