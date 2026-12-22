import React, { useRef, useEffect, useState, useCallback, useLayoutEffect, useMemo, memo } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  Stage, Layer, Rect, Circle, Line, Text, Transformer, Image as KonvaImage, Group, Shape,
} from 'react-konva';
import { useDesignStore, getSelectedIds, planAutoKeyMotion, type Artboard, type DesignElement } from '../../store/designStore';
import { LayoutGrid, Square, Link2, ZoomIn, ZoomOut, EyeOff } from 'lucide-react';
import Konva from 'konva';
import { toCanvas as htmlToCanvas } from 'html-to-image';

import { ISIScroll } from './ISIScroll';
import { ISIOverlay } from './ISIOverlay';
import { InlineTextEditor, type TextEditPose } from './InlineTextEditor';
import { buildMasterTimeline, registerMasterSeeker, unregisterMasterSeeker } from './AnimationHelpers';
import { ShapePath } from './ShapePath';
import { getDesignPose, getElementBaseState, getElementPoseAt, getElementTransformOffset, getKeyframeOffset, samplePoseAt } from '../../utils/keyframes';
import { buildTrackModel } from '../Timeline/trackModel';
import { getPiStripStyle, hasPiExtras } from '../../utils/bannerExport';
import { buildBannerPackage, zipBannerPackage } from '../../utils/bannerPackage';
import { buildClickTagPlanForElements, linkKey } from '../../utils/bannerExport';
import { sanitizeRichText } from '../../utils/richText';
import { useTextEditSession } from '../../store/textEditSession';
import { getTextAnimation } from '../../utils/textAnimations';
import { TextAnimationLayer, type TextAnimationSeeker } from './TextAnimationLayer';
import { getKonvaFillProps, getLineDash } from '../../utils/shapeFill';
import { getKonvaCornerRadius } from '../../utils/cornerRadius';
import { IsiRichTextEditor } from '../Common/IsiRichTextEditor';
import { getImageBlur, getTextShadowCss, isAspectRatioLocked } from '../../utils/imageEffects';
import { getKonvaCrop } from '../../utils/imageCrop';
import { openImageCrop } from '../ImageCrop/openImageCrop';
import { SceneCanvas } from 'konva/lib/Canvas';
import { getGroupMemberIds } from '../../utils/layerGroups';
import { PANEL_SLIDE_EVENT } from '../Layout/SidePanelSlot';
import { CanvasRulers } from './CanvasRulers';
import { GuidesMenu } from './GuidesMenu';
import { useCanvasView } from '../../store/canvasViewStore';
import { RULER_SIZE, boxStops, nearestStop, snapEdges } from '../../utils/rulerGuides';
import type { Vector2d } from 'konva/lib/types';

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of a single line of text in a CSS font, as the canvas draws it. */
const measureTextWidth = (text: string, font: string): number => {
  if (!text) return 0;
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 5;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
};

/** The PI strip's before / link / after text laid out on one line. */
const layoutPiRuns = (
  el: DesignElement,
  s: ReturnType<typeof getPiStripStyle>,
  fontStyle: string,
): Array<{ key: string; text: string; x: number; linked: boolean }> => {
  const w = el.width || 300;
  const font = `${fontStyle === 'bold' ? 'bold ' : ''}${el.fontSize || 10}px ${el.fontFamily || 'Arial, Helvetica, sans-serif'}`;
  const runs = [
    { key: 'before', text: el.piPrefix || '', linked: false },
    { key: 'link', text: el.text || '', linked: true },
    { key: 'after', text: el.piSuffix || '', linked: false },
  ].map((run) => ({ ...run, width: measureTextWidth(run.text, font) }));
  const total = runs.reduce((sum, run) => sum + run.width, 0);
  const inner = w - s.paddingLeft - s.paddingRight;
  let x = s.align === 'center' ? s.paddingLeft + (inner - total) / 2 : s.align === 'right' ? w - s.paddingRight - total : s.paddingLeft;
  return runs.flatMap((run) => {
    const at = x;
    x += run.width;
    return run.text ? [{ key: run.key, text: run.text, x: at, linked: run.linked }] : [];
  });
};

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.05;

// Image loader for normal canvas rendering.
// crossOrigin is NOT set here so that images from any source render correctly.
// During PNG export, images are reloaded with crossOrigin (see
// reloadImagesForExportPromise) so toDataURL() doesn't hit a tainted canvas.
function useImageWithCrossOrigin(src: string): [HTMLImageElement | undefined] {
  // Remember which src the loaded image belongs to, so a stale image is never
  // shown after `src` changes (and no synchronous setState runs in the effect).
  const [loaded, setLoaded] = useState<{ src: string; img: HTMLImageElement } | null>(null);
  useEffect(() => {
    if (!src) return;
    const image = new Image();
    image.onload = () => setLoaded({ src, img: image });
    image.onerror = () => setLoaded(null);
    image.src = src;
    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [src]);
  return [loaded && loaded.src === src ? loaded.img : undefined];
}

const konvaImageSceneFunc = (Konva.Image.prototype as unknown as { _sceneFunc: (c: Konva.Context) => void })._sceneFunc;
const nativeContext = (ctx: Konva.Context) => (ctx as unknown as { _context?: CanvasRenderingContext2D })._context;
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
/** Reused scratch canvas for drawImageAsOneLayer (drawing is synchronous). */
let imageScratch: SceneCanvas | null = null;

const hasVisibleShadow = (c: CanvasRenderingContext2D) =>
  c.shadowColor !== TRANSPARENT && (c.shadowBlur > 0 || c.shadowOffsetX !== 0 || c.shadowOffsetY !== 0);

/**
 * Draws image + shadow at full strength on a scratch canvas, then puts the
 * result down once at the element's opacity. That is how the browser renders
 * the exported `<img>` (opacity fades the image and its drop shadow as one
 * layer). Drawing directly would fade the shadow and the image separately, so
 * the shadow would show through a semi-transparent image and look darker.
 */
const drawImageAsOneLayer = (shape: Konva.Shape, native: CanvasRenderingContext2D, filter: string) => {
  const { width, height } = native.canvas;
  if (!imageScratch) imageScratch = new SceneCanvas({ width, height, pixelRatio: 1 });
  else if (imageScratch.width !== width || imageScratch.height !== height) imageScratch.setSize(width, height);
  const scratchCtx = imageScratch.getContext();
  const s = nativeContext(scratchCtx)!;
  s.setTransform(1, 0, 0, 1, 0, 0);
  s.clearRect(0, 0, width, height);
  s.save();
  s.setTransform(native.getTransform());
  s.globalAlpha = 1;
  s.filter = filter;
  s.shadowColor = native.shadowColor;
  s.shadowBlur = native.shadowBlur;
  s.shadowOffsetX = native.shadowOffsetX;
  s.shadowOffsetY = native.shadowOffsetY;
  s.imageSmoothingEnabled = native.imageSmoothingEnabled;
  konvaImageSceneFunc.call(shape, scratchCtx);
  s.restore();

  native.save();
  native.setTransform(1, 0, 0, 1, 0, 0);
  native.filter = 'none';
  native.shadowColor = TRANSPARENT;
  native.drawImage(imageScratch._canvas, 0, 0);
  native.restore();
};

/**
 * Draws a Konva image with its blur: the image's own blur ("imageBlur" attr)
 * plus any animated blur ("animBlur", set by the keyframe timeline). Uses the
 * canvas `filter`, the same blur() the exported CSS uses, so both match; any
 * drop shadow is then cast from the blurred image, like CSS
 * `filter: blur() drop-shadow()`.
 */
const drawBlurredImage = (ctx: Konva.Context, shape: Konva.Shape) => {
  const native = nativeContext(ctx);
  if (!native) {
    konvaImageSceneFunc.call(shape, ctx);
    return;
  }
  const blur = (Number(shape.getAttr('imageBlur')) || 0) + (Number(shape.getAttr('animBlur')) || 0);
  let filter = 'none';
  if (blur > 0 && 'filter' in native) {
    // Canvas filters ignore the transform, so scale the radius with the zoom /
    // export pixel ratio (Konva does the same for shadowBlur).
    const scale = shape.getAbsoluteScale();
    filter = `blur(${blur * ctx.canvas.getPixelRatio() * Math.min(Math.abs(scale.x), Math.abs(scale.y))}px)`;
  }

  if (native.globalAlpha < 1 && hasVisibleShadow(native)) {
    drawImageAsOneLayer(shape, native, filter);
    return;
  }
  if (filter === 'none') {
    konvaImageSceneFunc.call(shape, ctx);
    return;
  }
  const previous = native.filter;
  native.filter = filter;
  try {
    konvaImageSceneFunc.call(shape, ctx);
  } finally {
    native.filter = previous;
  }
};

const URLImage = React.forwardRef<Konva.Image, any>(function URLImage({ image, ...props }, ref) {
  const [img] = useImageWithCrossOrigin(image.src);
  // Konva draws only the cropped part of the source, scaled to the box.
  const crop = getKonvaCrop(image, img || undefined);
  return <KonvaImage ref={ref} image={img} crop={crop} imageBlur={getImageBlur(image)} sceneFunc={drawBlurredImage} {...props} />;
});

const BackgroundImage = ({ src, width, height }: { src: string, width: number, height: number }) => {
  const [img] = useImageWithCrossOrigin(src);
  return <KonvaImage image={img} width={width} height={height} />;
};

const GUIDELINE_OFFSET = 5;

/**
 * Off-artboard ("pasteboard") view: in the single-size view the stage reaches
 * past the banner into the empty workspace, so layers hanging outside the
 * banner stay visible — faded by this much — and can still be grabbed.
 * Playback, exports and thumbnails stay clipped to the banner.
 */
const BLEED_FADE = 0.6;
/** Largest pasteboard margin per side, in screen px (keeps the canvas small). */
const MAX_BLEED = 1200;
const NO_BLEED = { l: 0, t: 0, r: 0, b: 0 };
type Bleed = typeof NO_BLEED;

/** Shift / Ctrl / Cmd + click adds to (or removes from) the selection. */
const isAdditiveClick = (evt?: MouseEvent | TouchEvent | null) =>
  Boolean(evt && 'shiftKey' in evt && (evt.shiftKey || evt.ctrlKey || evt.metaKey));

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distribute-h' | 'distribute-v';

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

/** The HTML <img> elements currently drawn by the stage's Konva.Image nodes. */
const getStageImageNodes = (stage: Konva.Stage) => {
  const nodes: Array<{ node: Konva.Image; img: HTMLImageElement }> = [];
  stage.find('Image').forEach((node) => {
    if (!(node instanceof Konva.Image)) return;
    const img = node.image();
    if (img instanceof HTMLImageElement) nodes.push({ node, img });
  });
  return nodes;
};

// Wait until every image drawn by the stage has finished loading (or failed),
// with a safety timeout so an export can never hang forever.
const waitForStageImages = (stage: Konva.Stage, timeoutMs = 10000): Promise<void> => {
  const pending = getStageImageNodes(stage)
    .map(({ img }) => img)
    .filter((img) => !img.complete);
  if (pending.length === 0) return Promise.resolve();

  const loads = pending.map(
    (img) =>
      new Promise<void>((resolve) => {
        img.addEventListener('load', () => resolve(), { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      }),
  );
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
  return Promise.race([Promise.all(loads).then(() => undefined), timeout]);
};

// Reloads external images with crossOrigin="anonymous" so toDataURL() won't
// taint the canvas. Images whose server doesn't allow CORS keep their original
// image (the export then fails with a clear message instead of hanging).
const reloadImagesForExportPromise = (stage: Konva.Stage): Promise<void> => {
  const targets = getStageImageNodes(stage).filter(({ img }) => {
    const src = img.src;
    return src && !src.startsWith('data:') && !src.startsWith('blob:') && img.crossOrigin !== 'anonymous';
  });
  if (targets.length === 0) return Promise.resolve();

  return Promise.all(
    targets.map(
      ({ node, img }) =>
        new Promise<void>((resolve) => {
          const cleanImg = new Image();
          cleanImg.crossOrigin = 'anonymous';
          cleanImg.onload = () => {
            node.image(cleanImg);
            resolve();
          };
          cleanImg.onerror = () => resolve();
          cleanImg.src = img.src;
        }),
    ),
  ).then(() => undefined);
};

/** True when drawing this image would taint the canvas (external, no CORS). */
const isTaintingImage = (img: HTMLImageElement) => {
  const src = img.src;
  if (!src || src.startsWith('data:') || src.startsWith('blob:')) return false;
  try {
    if (new URL(src, window.location.href).origin === window.location.origin) return false;
  } catch {
    return false;
  }
  return img.crossOrigin !== 'anonymous';
};

export interface StageExportResult {
  dataURL: string;
  /** Images left out because their server doesn't allow cross-origin use. */
  skippedImages: number;
}

/**
 * Renders the stage at the banner's design size (ignoring canvas zoom) and
 * returns a PNG data URL. Images are made CORS-safe and fully loaded first.
 * If some external images still can't be used (their server sends no CORS
 * headers), the PNG is exported without them instead of failing outright.
 */
const exportStageAtDesignSize = async (
  stage: Konva.Stage,
  width: number,
  height: number,
  pixelRatio: number,
): Promise<StageExportResult> => {
  await reloadImagesForExportPromise(stage);
  await waitForStageImages(stage);
  const originalSize = stage.size();
  const originalScale = stage.scale();
  const originalPosition = stage.position();
  const hidden: Konva.Image[] = [];
  // Pasteboard fade + artboard frame are editor-only.
  const editorOnly = stage.find('.editor-only').filter((n) => n.visible());
  try {
    editorOnly.forEach((n) => n.visible(false));
    stage.position({ x: 0, y: 0 });
    stage.scale({ x: 1, y: 1 });
    stage.size({ width, height });
    stage.draw();
    try {
      return { dataURL: stage.toDataURL({ pixelRatio }), skippedImages: 0 };
    } catch (err) {
      // Tainted canvas: hide the offending images and try once more.
      getStageImageNodes(stage).forEach(({ node, img }) => {
        if (isTaintingImage(img) && node.visible()) {
          node.visible(false);
          hidden.push(node);
        }
      });
      if (hidden.length === 0) throw err;
      stage.draw();
      return { dataURL: stage.toDataURL({ pixelRatio }), skippedImages: hidden.length };
    }
  } finally {
    hidden.forEach((node) => node.visible(true));
    editorOnly.forEach((n) => n.visible(true));
    stage.position(originalPosition);
    stage.size(originalSize);
    stage.scale(originalScale);
    stage.draw();
  }
};

const TRANSPARENT_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * The ISI tray, rich text and animated text are HTML layers drawn on top of
 * the Konva stage, so stage.toDataURL() alone leaves them out. This rasterises
 * the board's HTML overlay at design size and paints it over the stage image.
 * Returns the stage image unchanged (overlayFailed: true) if capture fails.
 */
const compositeHtmlOverlay = async (
  stageDataURL: string,
  overlay: HTMLElement | null,
  width: number,
  height: number,
  pixelRatio: number,
): Promise<{ dataURL: string; overlayFailed: boolean }> => {
  if (!overlay || overlay.childElementCount === 0) return { dataURL: stageDataURL, overlayFailed: false };
  try {
    const [base, layer] = await Promise.all([
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = stageDataURL;
      }),
      htmlToCanvas(overlay, {
        width,
        height,
        pixelRatio,
        // The live overlay is scaled by the canvas zoom; capture it at 1:1.
        style: { transform: 'none' },
        // Skip editor-only helpers (e.g. click-tag area outlines).
        filter: (node) => !(node instanceof HTMLElement && node.hasAttribute('data-export-ignore')),
        // An image that can't be fetched (no CORS) is left blank instead of
        // failing the whole capture.
        imagePlaceholder: TRANSPARENT_PIXEL,
      }),
    ]);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas not available');
    ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
    ctx.drawImage(layer, 0, 0, canvas.width, canvas.height);
    return { dataURL: canvas.toDataURL('image/png'), overlayFailed: false };
  } catch (err) {
    console.warn('Could not capture HTML overlay (ISI / rich text) for PNG export:', err);
    return { dataURL: stageDataURL, overlayFailed: true };
  }
};

interface ShapeProps {
  el: DesignElement;
  /** All board elements — lets a docked PI strip find its tray. */
  elements?: DesignElement[];
  editingTextId?: string;
  isPlaying: boolean;
  registerNode: (id: string, node: Konva.Node | null) => void;
  /** `additive` = Shift / Ctrl / Cmd held: toggle the element in the selection. */
  onSelect: (id: string, additive: boolean) => void;
  /** Pointer down on the element (before any drag): selects its whole group. */
  onPress: (id: string, additive: boolean) => void;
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
  onPress,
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
    // A locked, fully transparent layer (e.g. a click area over the banner)
    // lets canvas clicks through to the layers under it; it is still
    // selectable from the Layers panel.
    listening: !(el.locked && el.opacity === 0),
    cornerRadius: getKonvaCornerRadius(el),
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
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => onSelect(el.id, isAdditiveClick(e.evt)),
    onTap: () => onSelect(el.id, false),
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => onPress(el.id, isAdditiveClick(e.evt)),
    onTouchStart: () => onPress(el.id, false),
    onDragMove,
    onDragEnd,
    onTransformEnd,
    onEditText,
    onEditISI,
  };

  const ref = (node: Konva.Node | null) => registerNode(el.id, node);

  switch (el.type) {
    case 'rect':
      return (
        <Rect
          ref={ref as any}
          {...commonProps}
          {...getKonvaFillProps(el, commonProps.width, commonProps.height)}
        />
      );
    case 'circle': {
      const diameter = el.width || 100;
      return (
        <Circle
          ref={ref as any}
          {...commonProps}
          radius={diameter / 2}
          {...getKonvaFillProps(el, diameter, diameter, true)}
        />
      );
    }
    case 'line': {
      // Drawn with a custom Shape (not Konva.Line) so width()/height() stay the
      // element box: Konva.Line reports a 0 height, which breaks resizing.
      const thickness = Math.max(1, el.strokeWidth || 2);
      return (
        <Shape
          ref={ref as any}
          {...commonProps}
          fill={undefined}
          stroke={el.stroke || '#000000'}
          strokeWidth={thickness}
          dash={getLineDash(el.lineStyle, thickness)}
          lineCap={el.lineStyle === 'dotted' ? 'round' : 'butt'}
          hitStrokeWidth={Math.max(12, thickness)}
          sceneFunc={(ctx, shape) => {
            const w = shape.width();
            const midY = shape.height() / 2;
            ctx.beginPath();
            ctx.moveTo(0, midY);
            ctx.lineTo(w, midY);
            ctx.strokeShape(shape);
          }}
        />
      );
    }
    case 'image':
      return (
        <URLImage
          ref={ref as any}
          image={el}
          {...commonProps}
          // Double-click an image to crop it.
          onDblClick={isPlaying || el.locked || !el.src ? undefined : () => openImageCrop(el.id)}
        />
      );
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
          onClick={(e) => onSelect(el.id, isAdditiveClick(e.evt))}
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
      const color = editingTextId === el.id && !isPlaying ? 'rgba(0, 0, 0, 0)' : el.fill || '#000000';
      return (
        <Group ref={ref as any} {...commonProps}>
          <Rect
            width={el.width || 300}
            height={el.height || 20}
            fill={s.background}
            cornerRadius={s.borderRadius}
          />
          {hasPiExtras(el) ? (
            // "Please see Full [Prescribing Information], including…": three runs
            // on one line, only the middle (linked) one underlined.
            layoutPiRuns(el, s, konvaFontStyle).map((run) => (
              <Text
                key={run.key}
                text={run.text}
                x={run.x}
                y={s.paddingTop}
                height={Math.max(1, (el.height || 20) - s.paddingTop - s.paddingBottom)}
                wrap="none"
                fontSize={el.fontSize || 10}
                fontFamily={el.fontFamily || 'Arial, Helvetica, sans-serif'}
                fontStyle={konvaFontStyle}
                fill={color}
                verticalAlign="middle"
                textDecoration={run.linked && el.linkUrl && el.piUnderline !== false ? 'underline' : 'normal'}
                onDblClick={run.linked ? () => onEditText(el.id) : undefined}
              />
            ))
          ) : (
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
              fill={color}
              align={s.align}
              verticalAlign="middle"
              textDecoration={el.linkUrl && el.piUnderline !== false ? 'underline' : 'normal'}
              onDblClick={() => onEditText(el.id)}
            />
          )}
        </Group>
      );
    }
    case 'shape':
      return (
        <ShapePath ref={ref as any} {...commonProps} el={el} />
      );
    default:
      return null;
  }
});

interface MotionPathProps {
  el: DesignElement;
  zoom: number;
  playheadTime: number;
  interactive: boolean;
  /** Clicked a keyframe point: jump the playhead there. */
  onPick: (keyframeId: string, time: number) => void;
  /** Dragged a keyframe point to a new position (banner coordinates). */
  onMove: (keyframeId: string, x: number, y: number) => void;
}

const PATH_COLOR = '#f59e0b';

/**
 * On-canvas motion path of the selected layer: a dashed line through the
 * positions of its hand-set keyframes, a square at the start and a round handle
 * at every later keyframe (filled when the playhead is on it). Points can be
 * clicked (jump the playhead to that keyframe) and dragged (move that keyframe).
 */
const MotionPath: React.FC<MotionPathProps> = ({ el, zoom, playheadTime, interactive, onPick, onMove }) => {
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const frames = [...(el.anim?.keyframes || [])].sort((a, b) => a.time - b.time);
  if (frames.length < 2) return null;
  const base = getElementBaseState(el);
  const offset = getKeyframeOffset(el);
  const points = frames.map((k) => {
    const pose = samplePoseAt(frames, k.time, base);
    const moved = drag && drag.id === k.id;
    return { id: k.id, x: moved ? drag.x : (k.x ?? pose.x), y: moved ? drag.y : (k.y ?? pose.y), time: k.time + offset };
  });
  const first = points[0];
  if (points.every((pt) => Math.abs(pt.x - first.x) < 0.5 && Math.abs(pt.y - first.y) < 0.5)) return null;

  const px = 1 / zoom; // one screen pixel in banner units
  // Where the layer is on screen now. A point sitting there (the layer holds
  // still at that keyframe) lets clicks through, so grabbing the layer moves
  // the layer at the playhead instead of silently dragging an earlier keyframe.
  const here = samplePoseAt(frames, playheadTime - offset, base);
  const handleEvents = (id: string, time: number, underLayer: boolean) => ({
    draggable: interactive && !underLayer,
    listening: interactive && !underLayer,
    onMouseDown: (e: Konva.KonvaEventObject<MouseEvent>) => { e.cancelBubble = true; },
    onClick: (e: Konva.KonvaEventObject<MouseEvent>) => { e.cancelBubble = true; onPick(id, time); },
    onTap: (e: Konva.KonvaEventObject<Event>) => { e.cancelBubble = true; onPick(id, time); },
    onDragStart: (e: Konva.KonvaEventObject<DragEvent>) => { e.cancelBubble = true; },
    onDragMove: (e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      setDrag({ id, x: e.target.x(), y: e.target.y() });
    },
    onDragEnd: (e: Konva.KonvaEventObject<DragEvent>) => {
      e.cancelBubble = true;
      // Read the drop point first: clearing the drag state re-renders the
      // point at its stored position straight away.
      const x = Math.round(e.target.x());
      const y = Math.round(e.target.y());
      onMove(id, x, y);
      setDrag(null);
    },
    onMouseEnter: (e: Konva.KonvaEventObject<MouseEvent>) => {
      const c = e.target.getStage()?.container();
      if (c) c.style.cursor = interactive ? 'move' : 'default';
    },
  });

  return (
    <Group name="editor-only" data-motion-path={el.id}>
      <Line
        points={points.flatMap((pt) => [pt.x, pt.y])}
        stroke={PATH_COLOR}
        strokeWidth={1.5 * px}
        dash={[5 * px, 4 * px]}
        opacity={0.9}
        listening={false}
        shadowColor="rgba(0,0,0,0.35)"
        shadowBlur={2 * px}
      />
      {points.map((pt, i) => {
        const current = Math.abs(pt.time - playheadTime) < 0.05;
        const underLayer = drag?.id !== pt.id && Math.hypot(pt.x - here.x, pt.y - here.y) < 6 * px;
        const label = `${Math.round(pt.time * 100) / 100}s`;
        return (
          <Group key={pt.id}>
            {i === 0 ? (
              <Rect
                name="motion-point"
                id={`mp-${pt.id}`}
                x={pt.x}
                y={pt.y}
                width={9 * px}
                height={9 * px}
                offsetX={4.5 * px}
                offsetY={4.5 * px}
                fill={current ? PATH_COLOR : '#ffffff'}
                stroke={PATH_COLOR}
                strokeWidth={1.5 * px}
                hitStrokeWidth={8 * px}
                {...handleEvents(pt.id, pt.time, underLayer)}
              />
            ) : (
              <Circle
                name="motion-point"
                id={`mp-${pt.id}`}
                x={pt.x}
                y={pt.y}
                radius={5 * px}
                fill={current ? PATH_COLOR : '#ffffff'}
                stroke={PATH_COLOR}
                strokeWidth={1.5 * px}
                hitStrokeWidth={8 * px}
                {...handleEvents(pt.id, pt.time, underLayer)}
              />
            )}
            <Text
              x={pt.x + 8 * px}
              y={pt.y - 14 * px}
              text={label}
              fontSize={10 * px}
              fontStyle="bold"
              fill={PATH_COLOR}
              shadowColor="rgba(0,0,0,0.5)"
              shadowBlur={2 * px}
              listening={false}
            />
          </Group>
        );
      })}
    </Group>
  );
};

interface BoardStageProps {
  board: Artboard;
  isActive: boolean;
  zoom: number;
  registerStage?: (id: string, stage: Konva.Stage | null) => void;
  /** Show layers that hang outside the banner (single-size view). */
  bleed?: boolean;
}

/**
 * A fully interactive editing surface for one artboard. Used both for the
 * focused single-size view and for each tile of the multi-size view, so every
 * banner size can be edited without switching away from the others.
 */
const BoardStage: React.FC<BoardStageProps> = ({ board, isActive, zoom, registerStage, bleed = false }) => {
  const {
    selectedId,
    selectedIds,
    selectedKeyframe,
    autoKeyframe,
    autoKeyFrom,
    updateElement,
    updateElements,
    selectElement,
    setSelection,
    toggleSelection,
    selectKeyframe,
    setPlayheadTime,
    recordCanvasKeyframe,
    recordCanvasKeyframes,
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
  // True while the nodes show the design poses instead of the timeline's frame.
  const designPosesShown = useRef(false);
  /**
   * Seeks the board's timeline. After the design poses were shown, GSAP still
   * believes the nodes are on the 0s frame and would leave every layer whose
   * animation starts later as posed; running to the end and back re-renders
   * every tween so the nodes show the real frame again.
   */
  const seekMaster = useCallback((t: number) => {
    const master = masterRef.current;
    if (!master) return;
    if (designPosesShown.current) {
      designPosesShown.current = false;
      master.seek(master.duration(), false);
    }
    master.seek(t, false);
  }, []);
  const [guides, setGuides] = useState<{ x?: number, y?: number }[]>([]);
  const [editingText, setEditingText] = useState<{ id: string; pose?: TextEditPose } | null>(null);
  const [editingISI, setEditingISI] = useState<{ id: string; header: string; html: string } | null>(null);

  const elements = board.elements;
  // Ruler guides of this size that layers snap to (when shown and snapping is on).
  const snapToGuides = useCanvasView((s) => s.snapToGuides && s.showGuides);
  const boardGuides = board.guides;

  // Every selected element (one, or several with Shift-click / box select).
  const selection = useMemo(() => getSelectedIds({ selectedId, selectedIds }), [selectedId, selectedIds]);
  const isMulti = selection.length >= 2;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;

  // Layer groups: pressing a grouped element selects the whole group (so a
  // drag moves all of it); clicking again inside a selected group picks the
  // single element. `pressedGroupRef` marks the press that just selected a
  // group, so its click does not immediately drill in.
  const pressedGroupRef = useRef<string | null>(null);
  const selectableGroupMembers = useCallback((id: string) => {
    const list = useDesignStore.getState().elements;
    const el = list.find((item) => item.id === id);
    if (!el?.groupId) return [];
    return getGroupMemberIds(list, el.groupId).filter((memberId) => {
      const member = list.find((item) => item.id === memberId);
      return memberId === id || (member && member.visible !== false && !member.locked);
    });
  }, []);

  const handleElementPress = useCallback((id: string, additive: boolean) => {
    pressedGroupRef.current = null;
    if (additive) return;
    const members = selectableGroupMembers(id);
    if (members.length < 2) return;
    const current = selectionRef.current;
    // Already selected (the group, or this element): keep it so the drag moves it.
    if (current.includes(id)) return;
    // Drilled into a sibling: the click selects this one instead.
    if (current.length === 1 && members.includes(current[0])) return;
    setSelection(members);
    pressedGroupRef.current = id;
  }, [selectableGroupMembers, setSelection]);

  const handleElementSelect = useCallback((id: string, additive: boolean) => {
    if (pressedGroupRef.current === id) {
      pressedGroupRef.current = null;
      return;
    }
    const members = selectableGroupMembers(id);
    if (members.length < 2) {
      if (additive) toggleSelection(id);
      else selectElement(id);
      return;
    }
    const current = selectionRef.current;
    if (additive) {
      const allIn = members.every((m) => current.includes(m));
      setSelection(allIn ? current.filter((m) => !members.includes(m)) : [...current, ...members.filter((m) => !current.includes(m))]);
      return;
    }
    const groupSelected = members.every((m) => current.includes(m));
    const drilledIn = current.length === 1 && members.includes(current[0]);
    if (groupSelected || drilledIn) selectElement(id);
    else setSelection(members);
  }, [selectableGroupMembers, selectElement, setSelection, toggleSelection]);

  // Box (marquee) selection, in banner coordinates.
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // Base positions of a multi-selection when a group drag starts.
  const groupDragRef = useRef<Map<string, { nodeX: number; nodeY: number }> | null>(null);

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

  // Nodes the current master timeline drives, and a counter that rebuilds it.
  const timelineNodes = useRef<Set<Konva.Node> | null>(null);
  // Design view (paused at 0s): element id -> keyframe its shown pose comes from.
  const designTargets = useRef(new Map<string, string>());
  const applyDesignPosesRef = useRef<() => void>(() => {});
  const rebuildQueued = useRef(false);
  const [nodeEpoch, setNodeEpoch] = useState(0);

  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (!node) {
      nodeRefs.current.delete(id);
      return;
    }
    nodeRefs.current.set(id, node);
    // A node attached after the timeline was built is not animated by it
    // (React's StrictMode re-attaches refs after re-running effects in dev,
    // which left the canvas frozen until the next edit): rebuild once.
    if (timelineNodes.current && !timelineNodes.current.has(node) && !rebuildQueued.current) {
      rebuildQueued.current = true;
      requestAnimationFrame(() => {
        rebuildQueued.current = false;
        setNodeEpoch((n) => n + 1);
      });
    }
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
    // Animated cast shadow (Shadow Drop / Pop): the Konva text is invisible
    // under the overlay, so the overlay casts it.
    overlay.style.filter = String(node.getAttr('castShadow') || '');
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
  // the canvas instead of the document origin. Measured when editing starts
  // (a side panel may have moved the banner since) and kept in step while it
  // is open: window scroll/resize, and the workspace resizing when a panel
  // opens or closes.
  const editingTextId = editingText?.id;
  useLayoutEffect(() => {
    const container = canvasContainerRef.current;
    if (!container || !editingTextId) return;
    const measure = () => {
      const rect = container.getBoundingClientRect();
      const left = rect.left + container.clientLeft;
      const top = rect.top + container.clientTop;
      setCanvasOffset((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    const workspace = container.closest<HTMLElement>('[data-canvas-workspace]');
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (workspace) observer?.observe(workspace);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
      observer?.disconnect();
    };
  }, [board.width, board.height, zoom, editingTextId]);

  // Pasteboard margins (screen px): the gap between the banner and each edge of
  // the scrolling workspace. The stage grows into exactly that space, so it
  // shows off-banner layers without ever adding scrollbars.
  const [bleedGaps, setBleedGaps] = useState<Bleed>(NO_BLEED);
  useLayoutEffect(() => {
    if (!bleed) return;
    const wrapper = canvasContainerRef.current;
    const scroller = wrapper?.closest<HTMLElement>('[data-canvas-workspace]');
    if (!wrapper || !scroller) return;
    let raf = 0;
    // A side panel is sliding: the workspace changes width every frame. Re-fitting
    // the stage each frame (a frame behind the board's CSS centring, plus a full
    // redraw) made the board shake, so the stage keeps its size and rides along
    // with the board until the slide ends, then is fitted once.
    let sliding = false;
    let restoreOverflow: string | null = null;
    const measure = () => {
      raf = 0;
      if (sliding) return;
      const w = wrapper.getBoundingClientRect();
      const sc = scroller.getBoundingClientRect();
      const left = sc.left + scroller.clientLeft;
      const top = sc.top + scroller.clientTop;
      const gap = (v: number) => Math.max(0, Math.min(MAX_BLEED, Math.floor(v) - 1));
      const next = {
        l: gap(w.left - left),
        t: gap(w.top - top),
        r: gap(left + scroller.clientWidth - (w.left + board.width * zoom)),
        b: gap(top + scroller.clientHeight - (w.top + board.height * zoom)),
      };
      setBleedGaps((prev) => (prev.l === next.l && prev.t === next.t && prev.r === next.r && prev.b === next.b ? prev : next));
    };
    const schedule = () => { if (!raf && !sliding) raf = requestAnimationFrame(measure); };
    const finishSlide = () => {
      raf = 0;
      if (sliding) return; // another slide started meanwhile
      // Fit the stage first, with the workspace still clipped: given back its
      // scrollbars while the held stage overhangs, it would measure narrower.
      flushSync(measure);
      if (restoreOverflow !== null) {
        scroller.style.overflow = restoreOverflow;
        restoreOverflow = null;
      }
    };
    const onSlide = (e: Event) => {
      const active = Boolean((e as CustomEvent<boolean>).detail);
      if (active === sliding) return;
      sliding = active;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (active) {
        // While the workspace narrows the held stage can reach past its edge;
        // clip it rather than flash scrollbars (only when there are none to keep).
        if (restoreOverflow === null && scroller.scrollWidth <= scroller.clientWidth && scroller.scrollHeight <= scroller.clientHeight) {
          restoreOverflow = scroller.style.overflow;
          scroller.style.overflow = 'hidden';
        }
      } else {
        // Next frame, outside any React commit (the end can come from a cleanup).
        raf = requestAnimationFrame(finishSlide);
      }
    };
    measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(scroller);
    ro.observe(wrapper);
    scroller.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    window.addEventListener(PANEL_SLIDE_EVENT, onSlide);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      scroller.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener(PANEL_SLIDE_EVENT, onSlide);
      if (restoreOverflow !== null) scroller.style.overflow = restoreOverflow;
    };
  }, [bleed, board.width, board.height, zoom]);
  const gaps = bleed ? bleedGaps : NO_BLEED;
  const hasBleed = gaps.l + gaps.t + gaps.r + gaps.b > 0;
  // react-konva resizes the stage (which redraws it at once, still at the old
  // x / y) before it moves it, then only schedules a redraw for the next frame.
  // Meanwhile the stage's box has already moved, so for one frame the board was
  // painted at the old offset: a doubled artboard that flashed at the end of
  // every side-panel slide. Redraw now, once every stage prop is in (this
  // effect runs after the Stage's own), with the pasteboard bands read from a
  // ref because the layer's children are reconciled a tick later.
  const gapsRef = useRef(gaps);
  useLayoutEffect(() => {
    gapsRef.current = gaps;
    stageRef.current?.draw();
  }, [gaps, zoom]);

  // Clicking anywhere on a non-focused board makes it the active editing target.
  const activate = useCallback(() => {
    if (!isActive) setActiveArtboard(board.id);
  }, [isActive, board.id, setActiveArtboard]);

  /**
   * Where a dragged layer or resize handle snaps (banner px): the artboard's
   * edges and centre, the other layers' edges and centres as they are drawn
   * (their real boxes, whatever their pivot, rotation or current pose), and
   * the size's ruler guides.
   */
  const getLineGuideStops = useCallback((skipIds: readonly string[]) => {
    const vertical = boxStops(0, board.width);
    const horizontal = boxStops(0, board.height);
    elements.forEach((el) => {
      if (skipIds.includes(el.id) || el.visible === false) return;
      const node = nodeRefs.current.get(el.id);
      const layer = node?.getLayer();
      if (!node || !layer || !node.isVisible()) return;
      const box = node.getClientRect({ relativeTo: layer });
      vertical.push(...boxStops(box.x, box.width));
      horizontal.push(...boxStops(box.y, box.height));
    });
    if (snapToGuides) {
      boardGuides?.forEach((g) => (g.axis === 'x' ? vertical : horizontal).push(g.pos));
    }
    return {
      vertical: Array.from(new Set(vertical)),
      horizontal: Array.from(new Set(horizontal)),
    };
  }, [elements, board.width, board.height, snapToGuides, boardGuides]);

  const getObjectSnappingEdges = (node: Konva.Node) => {
    // Banner coordinates (independent of zoom and the pasteboard offset), the
    // same space as the guide stops and node.x() / node.y().
    const layer = node.getLayer();
    const box = layer ? node.getClientRect({ relativeTo: layer }) : node.getClientRect();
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
    // Group drag: the Transformer moves every selected node together. Skip
    // snapping (it would only nudge the grabbed node) and keep overlays glued.
    if (groupDragRef.current) {
      setGuides([]);
      syncRichTextOverlays();
      return;
    }
    const lineGuideStops = getLineGuideStops([e.target.id()]);
    const itemBounds = getObjectSnappingEdges(e.target);
    const resultGuides: { x?: number, y?: number }[] = [];
    // The same reach on screen at any zoom; the closest edge on each axis wins.
    const tolerance = GUIDELINE_OFFSET / zoom;
    const snapX = snapEdges(itemBounds.vertical, lineGuideStops.vertical, tolerance);
    if (snapX) {
      e.target.x(snapX.nodePos);
      resultGuides.push({ x: snapX.line });
    }
    const snapY = snapEdges(itemBounds.horizontal, lineGuideStops.horizontal, tolerance);
    if (snapY) {
      e.target.y(snapY.nodePos);
      resultGuides.push({ y: snapY.line });
    }
    setGuides(resultGuides);
    syncRichTextOverlay(e.target.id());
  }, [getLineGuideStops, syncRichTextOverlay, syncRichTextOverlays, zoom]);

  /**
   * Resize handles snap too: the dragged handle lands on an artboard edge or
   * centre, another layer's edge or a ruler guide. Unrotated boxes only (a
   * rotated box's handles don't move along the guides' axes).
   */
  const snapAnchor = useCallback((_oldPos: Vector2d, newPos: Vector2d): Vector2d => {
    const tr = trRef.current;
    const layer = tr?.getLayer();
    const anchor = tr?.getActiveAnchor();
    if (!tr || !layer || !anchor || anchor === 'rotater') return newPos;
    const turn = ((tr.rotation() % 360) + 360) % 360;
    if (turn > 0.5 && turn < 359.5) return newPos;
    const toLayer = layer.getAbsoluteTransform().copy().invert();
    const p = toLayer.point(newPos);
    const stops = getLineGuideStops(selectionRef.current);
    const tolerance = GUIDELINE_OFFSET / zoom;
    // Side handles move one axis only.
    const hitX = anchor.includes('center') ? null : nearestStop(p.x, stops.vertical, tolerance);
    const hitY = anchor.startsWith('middle') ? null : nearestStop(p.y, stops.horizontal, tolerance);
    const lines: { x?: number, y?: number }[] = [];
    if (hitX) lines.push({ x: hitX.stop });
    if (hitY) lines.push({ y: hitY.stop });
    setGuides(lines);
    if (!hitX && !hitY) return newPos;
    return layer.getAbsoluteTransform().point({ x: hitX ? hitX.stop : p.x, y: hitY ? hitY.stop : p.y });
  }, [getLineGuideStops, zoom]);

  // Group drag start (fires for the grabbed node and each node the
  // Transformer drags along): remember where every selected node started.
  const handleStageDragStart = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    if (selectionRef.current.length < 2 || groupDragRef.current) return;
    // Dragging an element outside the selection is an ordinary single drag.
    if (!selectionRef.current.includes(e.target.id())) return;
    const start = new Map<string, { nodeX: number; nodeY: number }>();
    selectionRef.current.forEach((id) => {
      const node = nodeRefs.current.get(id);
      if (node) start.set(id, { nodeX: node.x(), nodeY: node.y() });
    });
    groupDragRef.current = start;
  }, []);

  const handleDragEnd = useCallback((e: Konva.KonvaEventObject<DragEvent>) => {
    setGuides([]);
    // Group drag: commit every selected element's move as one undo step, the
    // first time any of the dragged nodes reports dragend.
    if (groupDragRef.current) {
      const start = groupDragRef.current;
      groupDragRef.current = null;
      const current = useDesignStore.getState().elements;
      const patches: Record<string, Partial<DesignElement>> = {};
      const recorded: Array<{ elementId: string; updates: { x: number; y: number }; targetKeyframeId?: string }> = [];
      start.forEach((pos, id) => {
        const node = nodeRefs.current.get(id);
        const el = current.find((item) => item.id === id);
        if (!node || !el) return;
        const dx = node.x() - pos.nodeX;
        const dy = node.y() - pos.nodeY;
        if (!dx && !dy) return;
        // Same rule as a single drag: with auto-key on (or a keyframe pose
        // shown in the design view) the move is recorded as a keyframe.
        const targetKf = designTargets.current.get(id);
        if (autoKeyframe || targetKf) {
          recorded.push({ elementId: id, updates: { x: Math.round(node.x()), y: Math.round(node.y()) }, targetKeyframeId: targetKf });
        } else {
          patches[id] = { x: (el.x || 0) + dx, y: (el.y || 0) + dy };
        }
      });
      if (recorded.length > 0) recordCanvasKeyframes(recorded);
      if (Object.keys(patches).length > 0) updateElements(patches);
      return;
    }
    // Remaining dragend events of an already-committed group drag.
    if (selectionRef.current.length >= 2 && selectionRef.current.includes(e.target.id())) return;
    const id = e.target.id();
    const el = elements.find((item) => item.id === id);
    // In the design view a layer shown at a later keyframe edits that keyframe.
    const targetKf = keyframeTarget(id, selectedKeyframe, autoKeyframe) ?? designTargets.current.get(id);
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
        { nearestRotation: true },
      );
    } else {
      updateElement(id, { x: e.target.x(), y: e.target.y() });
    }
  }, [elements, selectedKeyframe, autoKeyframe, playheadTime, recordCanvasKeyframe, recordCanvasKeyframes, updateElement, updateElements]);

  const handleTransformEnd = useCallback((e: any) => {
    setGuides([]);
    const node = e.target;
    const id = node.id();
    const el = elements.find((item) => item.id === id);
    // In the design view a layer shown at a later keyframe edits that keyframe.
    const targetKf = keyframeTarget(id, selectedKeyframe, autoKeyframe) ?? designTargets.current.get(id);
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
        { nearestRotation: true },
      );
    } else {
      // 4 decimals: a handle snapped to a guide lands on e.g. 169, not 168.99999999999991.
      const r4 = (v: number) => Math.round(v * 10000) / 10000;
      updateElement(id, {
        x: r4(node.x()),
        y: r4(node.y()),
        width: r4(node.width() * node.scaleX()),
        height: r4(node.height() * node.scaleY()),
        rotation: r4(node.rotation()),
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
    timelineNodes.current = new Set(nodeRefs.current.values());
    designPosesShown.current = true; // the nodes may still hold design poses
    seekMaster(playheadTime);
    applyDesignPosesRef.current();
    syncRichTextOverlays();
    // Force Konva to redraw the stage so elements render at their correct
    // positions immediately after switching artboards / sizes.
    stageRef.current?.batchDraw();
    // Let the Timeline drive this board's canvas at 60fps without a global store
    // update on every frame (keeps playback smooth and panels from re-rendering).
    registerMasterSeeker(board.id, (t) => {
      seekTextAnimations(t, true);
      if (masterRef.current) {
        seekMaster(t);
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
  }, [elements, totalDuration, board.width, board.height, syncRichTextOverlays, syncRichTextOverlay, syncIsiOverlays, seekTextAnimations, selectedId, nodeEpoch]);

  useEffect(() => {
    seekTextAnimations(playheadTime, isPlaying);
    if (masterRef.current) {
      seekMaster(playheadTime);
      stageRef.current?.batchDraw();
      if (trRef.current && selectedId) {
        trRef.current.forceUpdate();
        trRef.current.getLayer()?.batchDraw();
      }
    }
    syncRichTextOverlays();
    // autoKeyframe: toggling it switches the 0s view between design poses and
    // the real starting frame, so re-seek to drop the previous poses.
  }, [playheadTime, isPlaying, selectedId, syncRichTextOverlays, seekTextAnimations, seekMaster, autoKeyframe]);

  // Overlays follow the canvas from the master seeker every frame during
  // playback / scrubbing; here they only need a sync when playback toggles.
  useEffect(() => {
    syncRichTextOverlays();
  }, [isPlaying, syncRichTextOverlays]);

  // Design view: paused at the very start, every layer is shown at rest (see
  // getDesignPose) so text and pictures with transitions stay visible and
  // editable even when their animation starts them hidden at 0s. Applied after
  // every seek or rebuild of the timeline, since each of those puts the nodes
  // back on the real 0s frame.
  const applyDesignPoses = useCallback(() => {
    const { isPlaying: playing, playheadTime: t, autoKeyframe: autoKey } = useDesignStore.getState();
    designTargets.current.clear();
    if (playing || t !== 0) return;
    designPosesShown.current = true;
    elements.forEach((el) => {
      const node = nodeRefs.current.get(el.id);
      if (!node) return;
      const { state: b, keyframeId } = getDesignPose(el, { width: board.width, height: board.height });
      // Auto-key records at the playhead, so at 0s it must show (and edit) the
      // real starting pose: keep the timeline's 0s position / scale / rotation
      // and only lift the opacity, so layers that fade in stay visible to grab.
      if (autoKey) {
        node.opacity(Math.max(node.opacity(), (b.opacity ?? 100) / 100));
        return;
      }
      if (keyframeId) designTargets.current.set(el.id, keyframeId);
      node.x(b.x);
      node.y(b.y);
      node.opacity((b.opacity ?? 100) / 100);
      node.rotation(b.rotation || 0);
      node.scaleX(b.scaleX || 1);
      node.scaleY(b.scaleY || 1);
    });
    stageRef.current?.batchDraw();
  }, [elements, board.width, board.height]);
  applyDesignPosesRef.current = applyDesignPoses;

  useEffect(() => {
    applyDesignPoses();
    if (trRef.current && selectedId) trRef.current.forceUpdate();
    syncRichTextOverlays();
  }, [isPlaying, playheadTime, applyDesignPoses, selectedId, syncRichTextOverlays, autoKeyframe]);

  // Transformer selection — only the active board shows selection handles, so
  // picking a component in the multi-size view never highlights other sizes.
  useEffect(() => {
    if (!trRef.current) return;
    if (!isActive) {
      trRef.current.nodes([]);
      trRef.current.getLayer()?.batchDraw();
      return;
    }
    // A multi-selection skips locked elements (they must not move with the group).
    const nodes = selection
      .filter((id) => !(selection.length >= 2 && elements.find((el) => el.id === id)?.locked))
      .map((id) => nodeRefs.current.get(id))
      .filter((node): node is Konva.Node => Boolean(node && node.getStage()));
    trRef.current.nodes(nodes);
    trRef.current.getLayer()?.batchDraw();
  }, [selection, elements, isActive]);

  // Keyboard nudging — only the active board handles it (others are mounted too).
  // Keyboard nudging
  useEffect(() => {
    if (!isActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;
      if ((document.activeElement as HTMLElement | null)?.isContentEditable) return;
      if (isPlaying) return;
      if (selection.length >= 2) {
        const step = e.shiftKey ? 10 : 1;
        const delta: Record<string, [number, number]> = {
          ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0],
        };
        const d = delta[e.key];
        if (!d) return;
        e.preventDefault();
        const patches: Record<string, Partial<DesignElement>> = {};
        elements.forEach((el) => {
          if (selection.includes(el.id) && !el.locked) patches[el.id] = { x: (el.x || 0) + d[0], y: (el.y || 0) + d[1] };
        });
        updateElements(patches);
        return;
      }
      if (!selectedId) return;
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
  }, [isActive, selectedId, selection, elements, updateElement, updateElements, recordCanvasKeyframe, selectedKeyframe, autoKeyframe, playheadTime, isPlaying]);

  const checkDeselect = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    activate();
    const clickedOnEmpty = e.target === e.target.getStage() || e.target.name() === 'canvas-bg';
    if (!clickedOnEmpty) return;
    const additive = isAdditiveClick(e.evt);
    if (!additive) {
      selectElement(null);
      selectKeyframe(null);
    }
    // Drag on empty canvas = box-select (mouse only, not during playback).
    if (isPlaying || !('clientX' in e.evt)) return;
    startMarquee(e.evt as MouseEvent, additive);
  };

  const startMarquee = (downEvt: MouseEvent, additive: boolean) => {
    const container = canvasContainerRef.current;
    if (!container) return;
    const toBanner = (evt: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      return {
        x: (evt.clientX - rect.left - container.clientLeft) / zoom,
        y: (evt.clientY - rect.top - container.clientTop) / zoom,
      };
    };
    const origin = toBanner(downEvt);
    const baseSelection = additive ? selectionRef.current : [];
    let box = { x: origin.x, y: origin.y, w: 0, h: 0 };

    const onMove = (evt: MouseEvent) => {
      const p = toBanner(evt);
      box = {
        x: Math.min(origin.x, p.x),
        y: Math.min(origin.y, p.y),
        w: Math.abs(p.x - origin.x),
        h: Math.abs(p.y - origin.y),
      };
      setMarquee(box.w > 2 || box.h > 2 ? box : null);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setMarquee(null);
      if (box.w <= 2 && box.h <= 2) return; // a plain click: already handled
      const layer = stageRef.current?.getLayers()[0];
      const hits = elements
        .filter((el) => el.visible !== false && !el.locked)
        .filter((el) => {
          const node = nodeRefs.current.get(el.id);
          if (!node || !layer || !node.getStage()) return false;
          const r = node.getClientRect({ relativeTo: layer, skipShadow: true });
          return r.x < box.x + box.w && r.x + r.width > box.x && r.y < box.y + box.h && r.y + r.height > box.y;
        })
        .map((el) => el.id);
      // Touching one member of a group selects the whole group.
      const withGroups = hits.flatMap((id) => {
        const members = selectableGroupMembers(id);
        return members.length >= 2 ? members : [id];
      });
      setSelection([...baseSelection, ...withGroups.filter((id) => !baseSelection.includes(id))]);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Align / distribute the selection (from the Properties panel). One element
  // aligns to the banner; several align to their combined bounding box.
  useEffect(() => {
    if (!isActive) return;
    const handler = (e: Event) => {
      const mode = (e as CustomEvent<{ mode: AlignMode }>).detail?.mode;
      if (!mode || isPlaying) return;
      const layer = stageRef.current?.getLayers()[0];
      if (!layer) return;
      const items = selectionRef.current
        .map((id) => {
          const el = elements.find((item) => item.id === id);
          const node = nodeRefs.current.get(id);
          if (!el || el.locked || !node) return null;
          return { el, r: node.getClientRect({ relativeTo: layer, skipShadow: true }) };
        })
        .filter((item): item is { el: DesignElement; r: { x: number; y: number; width: number; height: number } } => Boolean(item));
      if (items.length === 0) return;

      const patches: Record<string, Partial<DesignElement>> = {};
      const move = (el: DesignElement, dx: number, dy: number) => {
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
        patches[el.id] = { x: Math.round(((el.x || 0) + dx) * 100) / 100, y: Math.round(((el.y || 0) + dy) * 100) / 100 };
      };

      if (mode === 'distribute-h' || mode === 'distribute-v') {
        if (items.length < 3) return;
        const horizontal = mode === 'distribute-h';
        const sorted = [...items].sort((a, b) => (horizontal ? a.r.x - b.r.x : a.r.y - b.r.y));
        const first = sorted[0].r;
        const last = sorted[sorted.length - 1].r;
        const span = horizontal ? last.x + last.width - first.x : last.y + last.height - first.y;
        const total = sorted.reduce((sum, i) => sum + (horizontal ? i.r.width : i.r.height), 0);
        const gap = (span - total) / (sorted.length - 1);
        let cursor = horizontal ? first.x : first.y;
        sorted.forEach(({ el, r }) => {
          if (horizontal) move(el, cursor - r.x, 0);
          else move(el, 0, cursor - r.y);
          cursor += (horizontal ? r.width : r.height) + gap;
        });
      } else {
        const bounds = items.length === 1
          ? { left: 0, top: 0, right: board.width, bottom: board.height }
          : {
            left: Math.min(...items.map((i) => i.r.x)),
            top: Math.min(...items.map((i) => i.r.y)),
            right: Math.max(...items.map((i) => i.r.x + i.r.width)),
            bottom: Math.max(...items.map((i) => i.r.y + i.r.height)),
          };
        items.forEach(({ el, r }) => {
          if (mode === 'left') move(el, bounds.left - r.x, 0);
          else if (mode === 'center') move(el, (bounds.left + bounds.right) / 2 - (r.x + r.width / 2), 0);
          else if (mode === 'right') move(el, bounds.right - (r.x + r.width), 0);
          else if (mode === 'top') move(el, 0, bounds.top - r.y);
          else if (mode === 'middle') move(el, 0, (bounds.top + bounds.bottom) / 2 - (r.y + r.height / 2));
          else if (mode === 'bottom') move(el, 0, bounds.bottom - (r.y + r.height));
        });
      }
      updateElements(patches);
    };
    window.addEventListener('align-elements', handler);
    return () => window.removeEventListener('align-elements', handler);
  }, [isActive, isPlaying, elements, board.width, board.height, updateElements]);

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
  const startEditText = useCallback((id: string): boolean => {
    if (!isActive || isPlaying) return false;
    const el = elements.find((e) => e.id === id);
    if (!el || el.locked) return false;
    // The editor sits on the text exactly as it is drawn right now (a
    // keyframe pose at the playhead can differ from the layer's own x/y).
    const node = nodeRefs.current.get(id);
    const pose: TextEditPose | undefined = node
      ? {
          x: node.x(),
          y: node.y(),
          offsetX: node.offsetX(),
          offsetY: node.offsetY(),
          rotation: node.rotation(),
          scaleX: node.scaleX(),
          scaleY: node.scaleY(),
        }
      : undefined;
    setEditingText({ id, pose });
    return true;
  }, [isActive, isPlaying, elements]);

  // A Properties panel control that needs the text editor (superscript,
  // lists …) used on the whole text box: open the editor on that layer; it
  // selects all of the text and runs the control (InlineTextEditor).
  const startEditTextRef = useRef(startEditText);
  useLayoutEffect(() => { startEditTextRef.current = startEditText; });
  useEffect(() => {
    if (!isActive) return;
    return useTextEditSession.subscribe((state, prev) => {
      const pending = state.pendingEdit;
      if (!pending || pending === prev.pendingEdit || state.editingId === pending.id) return;
      if (!startEditTextRef.current(pending.id)) state.clearPendingEdit();
    });
  }, [isActive]);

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
  // Auto-key: the stretch a recording here would animate over.
  const autoKeyPlan = autoKeyframe && selectedElement ? planAutoKeyMotion(selectedElement, playheadTime, autoKeyFrom) : null;
  // The selected layer is not on screen at the playhead (before it appears or
  // after it has gone): only its selection box would show, which reads as if
  // the layer were there. Say so, with when it is on screen. (At exactly 0s,
  // paused, every layer is shown at rest for editing.)
  const offScreenLife = isActive && !isPlaying && !isMulti && selectedElement && playheadTime > 0
    && (getElementPoseAt(selectedElement, playheadTime, totalDuration).opacity ?? 100) <= 1
    ? buildTrackModel(selectedElement, totalDuration)
    : null;

  return (
    <div
      ref={canvasContainerRef}
      data-canvas-board
      className={`relative bg-white transition-shadow ${bleed ? '' : 'overflow-hidden'} ${isActive ? 'shadow-xl' : 'shadow-md'
        }`}
      style={{
        width: board.width * zoom,
        height: board.height * zoom,
        // With the pasteboard the stage draws the artboard frame itself.
        // Otherwise the frame is an inset outline painted over the stage, like
        // Figma's inside stroke: a border would push the stage 1px right and
        // down, so layers would sit off the X / Y typed for them.
        outline: bleed ? 'none' : '1px solid #000000',
        outlineOffset: bleed ? undefined : -1,
        boxSizing: 'border-box',
      }}
    >
      {isActive && !isPlaying && (autoKeyframe || (selectedId && isEditingKeyframe)) && (
        <div
          data-autokey-badge
          // Single-size view: float just above the banner (the board is not
          // clipped there) so it never hides the layer being edited.
          className={`absolute z-30 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-ui-900/90 text-amber-300 border border-amber-500/40 shadow-lg backdrop-blur ${bleed ? 'bottom-full mb-2 left-0 whitespace-nowrap' : 'top-2 left-2 max-w-[calc(100%-16px)]'}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <span className="whitespace-nowrap">
            {autoKeyframe ? 'Auto-key' : activeKfTarget || hasKfAtPlayhead ? 'Editing Keyframe' : 'Recording Keyframe'} @ {playheadTime.toFixed(2)}s
          </span>
          <span className="text-gray-400 text-[10px] ml-1 truncate">
            {!autoKeyframe
              ? '(Drag / Scale to animate)'
              : !selectedId
                ? 'Select a layer, then drag or scale it'
                : playheadTime <= 0.04
                  ? 'Sets the starting pose · move the playhead to animate'
                  : autoKeyPlan
                    ? `Moves ${autoKeyPlan.start.toFixed(2)}s → ${playheadTime.toFixed(2)}s${autoKeyPlan.hold ? ' · holds still before' : ''}`
                    : hasKfAtPlayhead ? 'Drag / scale / rotate to edit this keyframe' : 'Drag / scale / rotate to record'}
          </span>
        </div>
      )}
      {offScreenLife && (
        <div
          data-offscreen-badge
          className={`absolute z-30 pointer-events-none flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-ui-900/90 text-sky-300 border border-sky-500/40 shadow-lg backdrop-blur ${bleed ? 'top-full mt-2 left-0 whitespace-nowrap' : 'bottom-2 left-2 max-w-[calc(100%-16px)]'}`}
        >
          <EyeOff size={12} className="shrink-0" />
          <span className="whitespace-nowrap">Not on screen at {playheadTime.toFixed(2)}s</span>
          <span className="text-gray-400 text-[10px] ml-1 truncate">
            shows {offScreenLife.lifeStart.toFixed(2)}s – {offScreenLife.lifeEnd.toFixed(2)}s
          </span>
        </div>
      )}
      <Stage
        ref={(stage) => {
          stageRef.current = stage;
          registerStage?.(board.id, stage ?? null);
        }}
        width={board.width * zoom + gaps.l + gaps.r}
        height={board.height * zoom + gaps.t + gaps.b}
        x={gaps.l}
        y={gaps.t}
        style={bleed ? { position: 'absolute', left: -gaps.l, top: -gaps.t } : undefined}
        scaleX={zoom}
        scaleY={zoom}
        onMouseDown={checkDeselect}
        onTouchStart={checkDeselect}
        onDragStart={handleStageDragStart}
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
      >
        <Layer>
          <Rect
            name="canvas-bg"
            width={board.width}
            height={board.height}
            fill={canvasBackground}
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
              onSelect={(id, additive) => { activate(); handleElementSelect(id, additive); }}
              onPress={(id, additive) => { activate(); handleElementPress(id, additive); }}
              onDragMove={handleDragMove}
              onDragEnd={handleDragEnd}
              onTransformEnd={handleTransformEnd}
              onEditText={startEditText}
              onEditISI={startEditISI}
            />
          ))}

          {/* Pasteboard: erase part of whatever sits outside the banner, so
              off-banner layers read as faded (fully hidden while playing). */}
          {hasBleed && (
            <Shape
              name="editor-only"
              listening={false}
              fill="#000"
              opacity={isPlaying ? 1 : BLEED_FADE}
              globalCompositeOperation="destination-out"
              sceneFunc={(ctx, shape) => {
                const g = gapsRef.current;
                const z = shape.getStage()?.scaleX() || zoom;
                const ox = -g.l / z;
                const oy = -g.t / z;
                const right = board.width + g.r / z;
                const bottom = board.height + g.b / z;
                ctx.beginPath();
                ctx.rect(ox, oy, right - ox, -oy);                       // top band
                ctx.rect(ox, board.height, right - ox, bottom - board.height); // bottom band
                ctx.rect(ox, 0, -ox, board.height);                      // left band
                ctx.rect(board.width, 0, right - board.width, board.height); // right band
                ctx.fillStrokeShape(shape);
              }}
            />
          )}

          {isActive && !isPlaying && !isMulti && selectedElement && selectedElement.visible !== false && (
            <MotionPath
              el={selectedElement}
              zoom={zoom}
              playheadTime={playheadTime}
              interactive={!selectedElement.locked}
              onPick={(keyframeId, time) => {
                selectKeyframe({ elementId: selectedElement.id, keyframeId });
                setPlayheadTime(time);
              }}
              onMove={(keyframeId, x, y) => recordCanvasKeyframe(selectedElement.id, { x, y }, keyframeId)}
            />
          )}

          {guides.map((guide, i) => (
            <Line
              key={i}
              points={guide.x !== undefined ? [guide.x, 0, guide.x, board.height] : [0, guide.y!, board.width, guide.y!]}
              stroke="rgb(0, 161, 255)"
              strokeWidth={1}
              dash={[4, 6]}
            />
          ))}

          {marquee && (
            <Rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.w}
              height={marquee.h}
              fill="rgba(0, 161, 255, 0.08)"
              stroke="rgb(0, 161, 255)"
              strokeWidth={1 / zoom}
              dash={[4 / zoom, 3 / zoom]}
              listening={false}
            />
          )}

          {bleed && (
            <Rect
              name="editor-only"
              listening={false}
              width={board.width}
              height={board.height}
              stroke={hasBleed ? 'rgba(15, 23, 42, 0.55)' : '#000000'}
              strokeWidth={1 / zoom}
            />
          )}

          {isActive && selection.length > 0 && (
            <Transformer
              ref={trRef}
              keepRatio={
                selectedElement?.type === 'image'
                  ? isAspectRatioLocked(selectedElement)
                  : selectedElement?.type !== 'isiScroll' && selectedElement?.type !== 'line'
              }
              enabledAnchors={
                isMulti
                  ? []
                  : selectedElement?.type === 'line'
                  ? ['middle-left', 'middle-right']
                  : isAspectRatioLocked(selectedElement)
                  // Locked image: corner handles only, which scale both sides
                  // together (Konva's side handles would stretch it). Hold
                  // Shift while dragging a corner to stretch freely.
                  ? ['top-left', 'top-right', 'bottom-left', 'bottom-right']
                  : ['top-left', 'top-center', 'top-right', 'middle-right', 'middle-left', 'bottom-left', 'bottom-center', 'bottom-right']
              }
              rotateEnabled={!isMulti && selectedElement?.type !== 'isiScroll'}
              ignoreStroke={selectedElement?.type === 'isiScroll'}
              anchorDragBoundFunc={snapAnchor}
              borderStroke={isEditingKeyframe ? '#f59e0b' : 'rgb(0, 161, 255)'}
              anchorStroke={isEditingKeyframe ? '#f59e0b' : 'rgb(0, 161, 255)'}
              anchorFill="#ffffff"
              borderDash={isEditingKeyframe ? [4, 4] : offScreenLife ? [3, 3] : undefined}
              // Fainter while the layer itself is not on screen at the playhead.
              opacity={offScreenLife ? 0.55 : 1}
              onTransform={() => {
                if (selectedId) syncRichTextOverlay(selectedId);
              }}
            />
          )}
        </Layer>
      </Stage>

      <div
        data-export-overlay={board.id}
        className="absolute left-0 top-0 overflow-hidden"
        style={{
          width: board.width,
          height: board.height,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          pointerEvents: 'none',
        }}
      >
      {elements.map((el, index) => {
        // The layer being edited is shown by the inline editor instead.
        if (el.type !== 'text' || el.visible === false || !getTextAnimation(el.textAnimation) || editingText?.id === el.id) return null;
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
        if (el.type !== 'text' || !el.richText || el.visible === false || getTextAnimation(el.textAnimation) || editingText?.id === el.id) return null;
        const { offsetX, offsetY } = getElementTransformOffset(el);
        return (
          <div
            key={`rich-text-${el.id}`}
            ref={(node) => {
              if (node) richTextRefs.current.set(el.id, node);
              else richTextRefs.current.delete(el.id);
            }}
            aria-hidden="true"
            data-rich-text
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
              textShadow: getTextShadowCss(el) || undefined,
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
          data-export-ignore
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
          pose={editingText?.pose}
          canvasOffset={canvasOffset}
          canvasWidth={board.width}
          canvasHeight={board.height}
          zoom={zoom}
          onCommit={(richText, text) => {
            updateElement(editingElement.id, { richText, text });
            setEditingText(null);
          }}
          onCancel={() => setEditingText(null)}
        />
      )}

      {/* On-canvas ISI rich-content editor — rendered via a portal so the banner's
          overflow-hidden wrapper can't clip or misposition it */}
      {editingISI && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60" onClick={commitISI}>
          <div className="bg-ui-850 border border-ui-600 rounded-xl shadow-2xl w-[600px] max-h-[85vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-ui-700">
              <div>
                <h3 className="font-semibold text-gray-50 text-sm">Edit ISI content</h3>
                <p className="text-xs text-gray-400 mt-0.5">Formatted text. Double-click the ISI tray on the canvas to reopen. Use the HTML button for the source.</p>
              </div>
              <button onClick={commitISI} className="text-gray-400 hover:text-gray-50 text-xl leading-none">&times;</button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="text-[11px] text-gray-400 mb-1 block">Header text (patient link strip)</label>
                <input
                  type="text"
                  value={editingISI.header}
                  onChange={(e) => setEditingISI({ ...editingISI, header: e.target.value })}
                  className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                  placeholder="e.g. Prescribing Information & Important Safety Information"
                />
              </div>
              <div>
                <label className="text-[11px] text-gray-400 mb-1 block">ISI body</label>
                <IsiRichTextEditor
                  value={editingISI.html}
                  onChange={(html) => setEditingISI((prev) => (prev ? { ...prev, html } : prev))}
                  onEscape={commitISI}
                  minHeight={280}
                  maxHeight={520}
                  autoFocus
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-ui-700">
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
    setActiveArtboard,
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
  // Rounded to 2 decimals so repeated 0.1 steps don't drift (e.g. 1.2000000002).
  const setZoomClamped = useCallback((delta: number) => {
    setZoom((current) => Math.round(Math.min(Math.max(current + delta, MIN_ZOOM), MAX_ZOOM) * 100) / 100);
  }, []);
  const resetZoom = useCallback(() => setZoom(1), []);
  const zoomRef = useRef<HTMLDivElement>(null);

  // Live stage instances by artboard id G lets exports grab the focused board's stage.
  const stageRegistry = useRef<Map<string, Konva.Stage>>(new Map());
  const registerStage = useCallback((id: string, stage: Konva.Stage | null) => {
    if (stage) stageRegistry.current.set(id, stage);
    else stageRegistry.current.delete(id);
  }, []);

  const activeBoard = artboards.find((a) => a.id === activeArtboardId) ?? artboards[0];
  const activeBoardId = activeBoard?.id;
  const getActiveStage = useCallback(() => (activeBoardId ? stageRegistry.current.get(activeBoardId) : undefined), [activeBoardId]);
  const showRulers = useCanvasView((s) => s.showRulers);
  const rulersShown = showRulers && !multiArtboardView && !!activeBoard;

  // Export PNG (focused size).
  useEffect(() => {
    const handleExport = async () => {
      const stage = stageRegistry.current.get(activeArtboardId);
      if (!stage) {
        console.error('Export failed: stage not found for artboard', activeArtboardId);
        alert('Export failed: canvas stage not ready. Please try again.');
        return;
      }
      selectElement(null);
      try {
        // Wait briefly for React to apply selectElement(null), then render + export
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const stageResult = await exportStageAtDesignSize(stage, canvasWidth, canvasHeight, 2);
        const overlay = document.querySelector<HTMLElement>(`[data-export-overlay="${CSS.escape(activeArtboardId)}"]`);
        const { dataURL, overlayFailed } = await compositeHtmlOverlay(stageResult.dataURL, overlay, canvasWidth, canvasHeight, 2);
        const { skippedImages } = stageResult;
        const link = document.createElement('a');
        link.download = `banner-${canvasWidth}x${canvasHeight}.png`;
        link.href = dataURL;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (overlayFailed) {
          alert('PNG downloaded, but the ISI / rich text layer could not be captured. See the browser console for details.');
        } else if (skippedImages > 0) {
          alert(
            `PNG downloaded, but ${skippedImages} image(s) were left out because their server ` +
              'does not allow cross-origin access (CORS). For Firebase Storage, apply the ' +
              "project's cors.json to the storage bucket and try again.",
          );
        }
      } catch (err) {
        console.error('Export failed:', err);
        alert('Failed to export PNG: ' + (err instanceof Error ? err.message : String(err)));
      }
    };
    const handleGetThumbnail = async (e: any) => {
      const stage = activeArtboardId ? stageRegistry.current.get(activeArtboardId) : null;
      if (stage && e.detail?.callback) {
        // Keep selection handles out of the banner thumbnail without changing
        // the user's selection (auto-save captures while they keep working).
        const handles = stage.find('Transformer').filter((t) => t.visible());
        handles.forEach((t) => t.visible(false));
        try {
          const { dataURL } = await exportStageAtDesignSize(stage, canvasWidth, canvasHeight, 1);
          e.detail.callback(dataURL);
        } catch (err) {
          console.error('Failed to export thumbnail:', err);
          e.detail.callback(null);
        } finally {
          handles.forEach((t) => t.visible(true));
          stage.batchDraw();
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
      setZoomClamped(e.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP);
    };
    container.addEventListener('wheel', handler, { passive: false });
    return () => container.removeEventListener('wheel', handler);
  }, [setZoomClamped]);

  // Ctrl/Cmd + "+" / "-" / "0" zoom the artboard instead of the browser page.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoomClamped(ZOOM_STEP);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        setZoomClamped(-ZOOM_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        resetZoom();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setZoomClamped, resetZoom]);

  const segBtn = (active: boolean) =>
    `flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${
      active ? 'bg-red-600 text-white shadow-sm' : 'text-gray-400 hover:text-gray-50 hover:bg-overlay/10'
    }`;

  const zoomBtn =
    'flex items-center justify-center w-7 h-7 rounded-md text-gray-300 hover:text-gray-50 hover:bg-overlay/10 transition disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed';

  return (
    // Outer wrapper doesn't scroll, so the floating toolbars stay put while the
    // (possibly zoomed-in) board scrolls underneath them.
    <div className="flex-1 flex min-w-0 min-h-0 relative overflow-hidden">
      {/* View mode toggle, and the rulers & guides menu (below the top ruler). */}
      <div
        className="absolute right-4 z-50 flex items-center gap-1 bg-ui-850 border border-ui-600 rounded-lg p-1 shadow-lg"
        style={{ top: rulersShown ? RULER_SIZE + 10 : 16 }}
      >
        <GuidesMenu board={activeBoard} singleView={!multiArtboardView} />
        <div className="w-px h-5 bg-ui-600 mx-0.5" aria-hidden />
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

      {/* Zoom controls */}
      <div className="absolute bottom-4 right-4 z-50 flex items-center gap-0.5 bg-ui-850 border border-ui-600 rounded-lg p-1 shadow-lg">
        <button
          onClick={() => setZoomClamped(-ZOOM_STEP)}
          disabled={zoom <= MIN_ZOOM}
          className={zoomBtn}
          title="Zoom out (Ctrl + -)"
          aria-label="Zoom out"
        >
          <ZoomOut size={14} />
        </button>
        <button
          onClick={resetZoom}
          className="min-w-[48px] h-7 px-1.5 rounded-md text-xs font-medium font-mono text-gray-200 hover:text-gray-50 hover:bg-overlay/10 transition"
          title="Reset to 100% (Ctrl + 0)"
        >
          {Math.round(zoom * 100)}%
        </button>
        <button
          onClick={() => setZoomClamped(ZOOM_STEP)}
          disabled={zoom >= MAX_ZOOM}
          className={zoomBtn}
          title="Zoom in (Ctrl + +)"
          aria-label="Zoom in"
        >
          <ZoomIn size={14} />
        </button>
      </div>

    <div
      ref={(el) => {
        zoomRef.current = el;
      }}
      data-canvas-workspace
      className="flex-1 bg-workspace flex flex-col items-center justify-start overflow-auto p-4 sm:p-6 md:p-8 pt-10 sm:pt-14 md:pt-16 relative"
      // Room for the rulers, and for the toolbar that moves down below them.
      style={rulersShown ? { paddingLeft: RULER_SIZE + 24, paddingTop: RULER_SIZE + 66 } : undefined}
    >
      {multiArtboardView ? (
        /* Multi-size view — every artboard live & editable side by side */
        <div className="w-full min-h-full flex flex-wrap items-start justify-center gap-x-6 sm:gap-x-8 md:gap-x-10 gap-y-8 sm:gap-y-10">
          {artboards.map((ab) => {
            const isActive = activeArtboardId === ab.id;
            const width = ab.width * zoom;
            // Narrow sizes (e.g. 120 / 160 wide) put the dimensions on a second
            // line, so the label never makes the column wider than the banner.
            // Every label area has the same height, so all boards start on one line.
            const narrow = width < 170;
            return (
              <div key={ab.id} className="flex flex-col gap-1.5" style={{ width }} data-artboard-card={ab.label}>
                <button
                  type="button"
                  onClick={() => setActiveArtboard(ab.id)}
                  aria-pressed={isActive}
                  title={isActive ? `Editing ${ab.label}` : `Click to edit ${ab.label}`}
                  className={`group flex min-w-0 min-h-[32px] text-left ${narrow ? 'flex-col items-start justify-end gap-0' : 'items-end gap-1.5'}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0 max-w-full">
                    {isActive && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden />}
                    <span
                      className={`text-[11px] font-semibold truncate transition-colors ${
                        isActive ? 'text-red-600' : 'text-[#475569] group-hover:text-[#0f172a]'
                      }`}
                    >
                      {ab.label}
                    </span>
                  </span>
                  <span className={`text-[10px] font-mono text-[#94a3b8] shrink-0 tabular-nums ${narrow ? '' : 'ml-auto'}`}>
                    {ab.width} × {ab.height}
                  </span>
                </button>
                <div
                  className={`rounded-[1px] transition-shadow ${
                    isActive
                      ? 'ring-2 ring-red-500 ring-offset-2 ring-offset-workspace'
                      : 'cursor-pointer hover:ring-2 hover:ring-[#94a3b8]/70 hover:ring-offset-2 hover:ring-offset-workspace'
                  }`}
                >
                  <BoardStage
                    board={ab}
                    isActive={isActive}
                    zoom={zoom}
                    registerStage={registerStage}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Focused single-size view */
        activeBoard && (
          // Keyed by size: switching sizes fades the new banner in (opacity
          // only, so rulers and on-canvas editors measure it correctly).
          <div key={activeBoard.id} className="m-auto board-fade-in">
            <BoardStage
              key={activeBoard.id}
              board={activeBoard}
              isActive={true}
              zoom={zoom}
              registerStage={registerStage}
              bleed
            />
          </div>
        )
      )}
    </div>
      {!multiArtboardView && activeBoard && (
        <CanvasRulers board={activeBoard} zoom={zoom} workspaceRef={zoomRef} getStage={getActiveStage} />
      )}
    </div>
  );
};
