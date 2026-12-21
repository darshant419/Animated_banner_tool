import { create } from 'zustand';
import { bakeEntrance, getElementBaseState, getEntrancePreset, getKeyframeOffset, samplePoseAt } from '../utils/keyframes';
import { getLivePlayhead } from '../utils/livePlayhead';
import { collectLayersToCopy, prepareLayersForPaste, readLayerClipboard, shiftLayer, writeLayerClipboard } from '../utils/layerClipboard';
import {
    getGroupMemberIds,
    groupElementsInOrder,
    newGroupId,
    normalizeGroupOrder,
    planGrouping,
    stepLayer,
    ungroupInOrder,
} from '../utils/layerGroups';

/** ISI auto-scroll ending: loop forever, back to the top once, or stay at the end. */
export type IsiScrollEnd = 'loop' | 'top' | 'stay';

/** Corner radii in px: top left, top right, bottom right, bottom left. */
export type CornerRadii = [number, number, number, number];

export type ElementType = 'text' | 'rect' | 'circle' | 'line' | 'image' | 'video' | 'isiScroll' | 'shape' | 'html' | 'piStrip';

export interface AnimationKeyframe {
    id: string;
    /** Absolute time on the global timeline, in seconds */
    time: number;
    x?: number;
    y?: number;
    /** 0-100 */
    opacity?: number;
    /** Degrees */
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    /** Skew in degrees (CSS skew()). Positive X leans top to the right. */
    skewX?: number;
    skewY?: number;
    /**
     * Fill/background color at this keyframe (hex). Used by color-cycling
     * presets (e.g. animista `color-change-*`) so an element's color can be
     * animated. Konva exposes `fill()` for shapes/text; the CSS exporter maps
     * this to `background-color`.
     */
    fill?: string;
    /** Pixels (or other CSS units) */
    letterSpacing?: number;
    /** CSS blur radius in pixels (The Brief's 5th keyframe action) */
    blur?: number;
    /**
     * Animated cast shadow (the Shadow Drop / Shadow Pop presets): a black
     * drop shadow `castX`/`castY` px away, `castBlur` px soft, `castAlpha`
     * (0-1) strong. While it shows it stands in for the layer's own shadow.
     * A frame that leaves these unset keeps the previous frame's shadow.
     */
    castX?: number;
    castY?: number;
    castBlur?: number;
    castAlpha?: number;
    /** GSAP ease id, e.g. "power2.out" */
    easing: string;
}

export interface ElementAnimation {
    keyframes: AnimationKeyframe[];
    loop?: boolean;
}

/**
 * Click-tag variables declared in the exported banner (`var clickTag1 = "…";`).
 * Ad platforms (Google Ads / DCM) inject their own destination into these
 * globals, so the exported banner must route clicks through them.
 */
export type ClickTagName = 'clickTag1' | 'clickTag2' | 'clickTag3' | 'clickTag4';

/** Every click-tag variable a link can use, in order. */
export const CLICK_TAG_NAMES: ClickTagName[] = ['clickTag1', 'clickTag2', 'clickTag3', 'clickTag4'];

/**
 * The variables "Auto" hands out and the export always declares (unused ones
 * as "#"). clickTag4 is only used when a link asks for it by name, e.g. a
 * banner with a fourth destination such as a state pricing disclosure page.
 */
export const STANDARD_CLICK_TAG_NAMES: ClickTagName[] = ['clickTag1', 'clickTag2', 'clickTag3'];

/** Where a click opens: a new tab (`_blank`, banner default) or the same window. */
export type LinkTarget = '_blank' | '_self';

/**
 * How a link is wired in the exported banner:
 * - `auto` (default): the exporter assigns the next free `clickTagN`,
 * - `clickTagN`: this link owns that variable (falls back to `auto` if taken),
 * - `none`: plain `href`, no click-tag variable is declared for it.
 */
export type LinkClickTag = ClickTagName | 'auto' | 'none';

/** A preset animation block playing inside its own timeframe on the global timeline. */
export interface ElementTimedAnimation {
    id: string;
    preset: string;
    /** Start time on the global timeline, in seconds */
    start: number;
    duration: number;
    delay?: number;
    ease?: string;
    loop?: boolean;
    /** With `loop`: how many times the block plays. Unset / 0 = until the banner ends. */
    loopCount?: number;
}

/** A continuous spin that plays on top of the element's other animations. */
export interface ElementSpin {
    /** Seconds per full turn (lower = faster). */
    turnDuration: number;
    direction: 'cw' | 'ccw';
    /** Seconds from the banner start when the spin begins. */
    start: number;
    /** Seconds from the banner start when the spin stops; unset = the banner end. */
    end?: number;
    /** Seconds the spin takes to glide to a stop after `end` (0 / unset = stops dead). */
    stopEase?: number;
}

export interface Artboard {
    id: string;
    label: string;
    width: number;
    height: number;
    /** Elements belonging to this artboard (each size keeps its own layout). */
    elements: DesignElement[];
    /** Ruler guides drawn on this size (editor only, never exported). */
    guides?: Guide[];
}

/**
 * A ruler guide: a line across the canvas that layers snap to. `axis: 'x'`
 * is a vertical line at x = pos, `axis: 'y'` a horizontal one at y = pos, in
 * banner pixels from the artboard's top-left corner.
 */
export interface Guide {
    id: string;
    axis: 'x' | 'y';
    pos: number;
}

export interface DesignElement {
    id: string;
    type: ElementType;
    x: number;
    y: number;
    width?: number;
    height?: number;
    naturalWidth?: number;
    naturalHeight?: number;
    /**
     * Images only: the part of the source image shown, as fractions (0–1) of
     * its natural size. Unset = the whole image. See utils/imageCrop.
     */
    crop?: { x: number; y: number; width: number; height: number };
    /** Image blur in px (0 / unset = sharp). See utils/imageEffects. */
    blur?: number;
    /**
     * Images only: resize keeping the current proportions (canvas corner
     * handles + width/height fields). Unset counts as locked.
     */
    lockAspectRatio?: boolean;
    /**
     * Layer group: every member carries the same id and name (see
     * utils/layerGroups). Members stay next to each other in z-order.
     */
    groupId?: string;
    groupName?: string;
    name?: string;
    visible?: boolean;
    locked?: boolean;
    fill?: string;
    text?: string;
    /** Inline rich-text markup for text elements; `text` remains the plain-text canvas fallback. */
    richText?: string;
    htmlContent?: string;
    path?: string;
    /** Shapes: size of the box `path` is drawn in (default 24×24); the path is stretched to the element. */
    pathBox?: [number, number];
    /** Shapes: draw `path` as a line this thick (in box units) instead of filling it. */
    pathStrokeWidth?: number;
    /** Shapes drawn as a line: round ends and corners instead of square ones. */
    pathRound?: boolean;
    points?: number[];
    fontSize?: number;
    rotation?: number;
    scaleX?: number;
    scaleY?: number;
    src?: string;
    fontFamily?: string;
    fontWeight?: string;
    fontStyle?: string;
    textDecoration?: string;
    textAlign?: 'left' | 'center' | 'right';
    opacity?: number;
    cornerRadius?: number;
    /**
     * Separate corner radii (top left, top right, bottom right, bottom left).
     * When set they replace `cornerRadius`.
     */
    cornerRadii?: CornerRadii;
    stroke?: string;
    strokeWidth?: number;
    /** Rect / circle fill mode; gradients use gradientStart → gradientEnd. */
    fillType?: 'solid' | 'linear' | 'radial';
    gradientStart?: string;
    gradientEnd?: string;
    /** Linear gradient direction in degrees (CSS convention: 90 = left → right). */
    gradientAngle?: number;
    /** Line element dash style. */
    lineStyle?: 'solid' | 'dashed' | 'dotted';
    letterSpacing?: number;
    lineHeight?: number;
    shadowBlur?: number;
    shadowColor?: string;
    shadowOffsetX?: number;
    shadowOffsetY?: number;
    shadowOpacity?: number;
    // Keyframe animation
    anim?: ElementAnimation;
    // Preset animation id (legacy names or Animista catalog id; converted to keyframes when not overridden)
    animation?: string;
    animationDuration?: number;
    animationDelay?: number;
    animationLoop?: boolean;
    /** How many times a looping animation plays. Unset / 0 = loop forever. */
    animationLoopCount?: number;
    // Creatopy-style entrance / exit animations (preset ids from Animista catalog)
    enterAnimation?: string;
    exitAnimation?: string;
    enterDelay?: number;
    exitDelay?: number;
    /** Easing curve overrides applied to the generated entrance / exit keyframes. */
    enterEasing?: string;
    exitEasing?: string;
    /** Rotation pivot (transform origin), e.g. "50% 50%" (center), "0% 0%" (top-left), "100% 100%" (bottom-right). Defaults to center. */
    transformOrigin?: string;
    /**
     * What happens to the element once its animation finishes.
     * - `stay` (default): the element remains visible at its resting state for
     *   the rest of the banner, e.g. a logo that only plays an entrance.
     * - `hide`: the element fades out when the banner ends, even if the user
     *   did not pick an exit preset.
     */
    endBehavior?: 'stay' | 'hide';
    /**
     * For a layer with no entrance animation: hidden until this time (s),
     * then it cuts in — "show this layer from 4s". Set by dragging the
     * layer's bar on the timeline. Unset / 0 = on screen from the start.
     */
    showAt?: number;
    /**
     * The layer cuts off screen at this time (s) — "show it until 7s". Set by
     * dragging the right edge of the layer's bar on the timeline (a layer with
     * an exit animation moves its exit instead). Unset = on screen to the end.
     */
    hideAt?: number;
    // Word-by-word text animation (like "Real experiences. Real tips." stagger)
    textWordAnimation?: boolean;
    wordAnimationStyle?: 'fade-up' | 'slide-up' | 'slide-down' | 'slide-left' | 'slide-right' | 'moving-letters';
    wordAnimationDuration?: number;
    wordAnimationDelay?: number;
    // Letter/word text effect from the Moving Letters catalog (utils/textAnimations).
    textAnimation?: string;
    /** Seconds from banner start before the text effect begins. */
    textAnimationDelay?: number;
    /** Playback speed multiplier for the text effect (1 = original timing). */
    textAnimationSpeed?: number;
    // Additional timed animation blocks, each playing inside its own timeframe
    animations?: ElementTimedAnimation[];
    /**
     * Continuous spin layered ON TOP of every other animation: it turns the
     * element while its entrance, keyframes and exit move / scale / fade it
     * (e.g. a glowing ring that keeps spinning while it zooms). See
     * `getSpinPlan` in utils/keyframes.
     */
    spin?: ElementSpin;
    // Hover Effects
    hoverAnimation?: 'none' | 'colorChange' | 'glow' | 'shadowPop' | 'letterSpacing' | 'scale';
    hoverColor?: string;
    // ISI Scroll properties
    isiText?: string;
    isiScrollSpeed?: number;
    isiAutoStart?: boolean;
    /** Seconds the ISI tray waits (holding at the top) before the optional
     *  auto-scroll begins (0 = immediately). Measured on the ISI tray's OWN
     *  clock — the ISI scroll timeline is completely independent of the banner
     *  (master) timeline. */
    isiStartDelay?: number;
    /** How long (seconds) the ISI content takes to scroll top→bottom before resetting (default 60). */
    isiScrollDuration?: number;
    /** Seconds the ISI tray holds at the bottom once the content has fully
     *  scrolled, before resetting to the top (default 3). Part of the ISI's own
     *  clock, independent of the banner timeline. */
    isiHoldDuration?: number;
    /**
     * What the auto-scroll does once the copy reaches the bottom:
     * 'loop' (default) holds, snaps back to the top and scrolls again, forever;
     * 'top' holds, then returns to the top and stops; 'stay' stops at the end.
     */
    isiScrollEnd?: IsiScrollEnd;
    /**
     * Number of auto-scroll passes (unset / 0 = forever with 'loop', once with
     * 'top' / 'stay'). After the last pass the ISI rests per `isiScrollEnd`:
     * at the top ('loop' / 'top') or at the end ('stay'). See getIsiScrollPlan.
     */
    isiLoopCount?: number;
    isiLogoSrc?: string;
    isiLogoLink?: string;
    isiLogoWidth?: number;
    isiLogoPosition?: 'top' | 'bottom';
    isiPadding?: number;
    isiPaddingTop?: number;
    isiPaddingRight?: number;
    isiPaddingBottom?: number;
    isiPaddingLeft?: number;
    isiMargin?: number;
    isiMarginTop?: number;
    isiMarginRight?: number;
    isiMarginBottom?: number;
    isiMarginLeft?: number;
    isiBackgroundColor?: string;
    isiScrollbarColor?: string;
    isiScrollbarTrackColor?: string;
    /**
     * Colours of the ISI copy. Unset = the standard look (green headings,
     * black text, mint bullets, black links); see `buildIsiColorCss`.
     */
    isiHeadingColor?: string;
    isiTextColor?: string;
    isiBulletColor?: string;
    isiLinkColor?: string;
    isiScrollbarMarginTop?: number;
    isiScrollbarMarginRight?: number;
    isiScrollbarPadding?: number;
    isiScrollbarHeight?: number;
    isiScrollbarWidth?: number;
    /** Size of the scrollbar thumb (the draggable indicator); default 6 × 13. */
    isiScrollbarThumbWidth?: number;
    isiScrollbarThumbHeight?: number;
    isiLineHeight?: number;
    isiLetterSpacing?: number;
    /** Vertical gap between the ISI bullet-list items, in px (defaults to 4). */
    isiBulletSpacing?: number;
    /** Left indent applied to the ISI bullet list, in px (defaults to 0). */
    isiBulletIndent?: number;
    /**
     * Gap between the bullet glyph and the item text, in px. Applied to the
     * hanging indent so wrapped lines line up under the first character
     * (defaults to 4).
     */
    isiBulletGap?: number;
    isiFontFamily?: string;
    isiFontWeight?: string;
    isiFontStyle?: 'normal' | 'italic';
    isiBorderWidth?: number;
    isiBorderColor?: string;
    // Traditional ISI header bar ("Prescribing Information" patient link strip)
    // LEGACY: the PI strip used to live inside the ISI tray. It is now its own
    // `piStrip` element (own position, size and z-order); these fields are only
    // read by `migrateIsiHeaderToPiStrip` to upgrade older saved banners.
    /** @deprecated moved to the standalone `piStrip` element. */
    isiHeaderText?: string;
    /** @deprecated moved to the standalone `piStrip` element. */
    isiHeaderLink?: string;
    isiHeaderColor?: string;
    isiHeaderBackground?: string;
    isiHeaderHeight?: number;
    /** The PI strip's own padding (all sides), independent of the ISI padding. */
    isiHeaderPadding?: number;
    /** Per-side overrides of the PI strip padding. */
    isiHeaderPaddingTop?: number;
    isiHeaderPaddingRight?: number;
    isiHeaderPaddingBottom?: number;
    isiHeaderPaddingLeft?: number;
    /** Gap above the PI strip (0 = flush with the top of the tray). */
    isiHeaderMarginTop?: number;
    /** Gap between the PI strip and the scrolling body (0 = flush). */
    isiHeaderMarginBottom?: number;

    // ---- Standalone "Prescribing Information" strip (its own layer) ----
    // Uses the shared element fields for geometry and linking: x / y / width /
    // height place and size it, `text` is the label, `fill` the text colour,
    // `fontSize` the type size, and `linkUrl` / `linkTarget` / `linkClickTag`
    // drive the click-through. Everything below is specific to the strip.
    /** Background colour of the strip band. */
    piBackground?: string;
    /** Strip padding (all sides); individual sides override it. */
    piPadding?: number;
    piPaddingTop?: number;
    piPaddingRight?: number;
    piPaddingBottom?: number;
    piPaddingLeft?: number;
    /** Corner radius of the strip band. */
    piBorderRadius?: number;
    /** Horizontal alignment of the label inside the strip. */
    piAlign?: 'left' | 'center' | 'right';
    /**
     * Plain (not linked, not underlined) text around the linked label, e.g.
     * "Please see Full " + [Prescribing Information] + ", including Boxed WARNING".
     */
    piPrefix?: string;
    piSuffix?: string;
    /** Underline the linked label (default true). */
    piUnderline?: boolean;
    /**
     * Docking: id of the ISI tray this strip is pinned to. When set (and the
     * tray exists + is visible), the strip renders INSIDE the tray — a pinned,
     * full-bleed (end-to-end) header at the tray's top — instead of as its own
     * free-floating layer. The ISI body scrolls underneath it. Cleared on
     * "Undock" / element delete.
     */
    dockedIsiId?: string;
    // Wave properties
    waveAmplitude?: number;
    waveFrequency?: number;
    waveSpeed?: number;
    waveColor?: string;
    wavePoints?: number;
    waveLayers?: number;
    /**
     * Click tag / link — the element's box becomes the clickable area in the
     * exported banner (a transparent hotspot is emitted over it). Leave
     * `linkUrl` empty for a non-clickable element.
     */
    linkUrl?: string;
    linkTarget?: LinkTarget;
    linkClickTag?: LinkClickTag;
    /** Click-tag binding for the ISI tray's "Prescribing Information" strip. */
    isiHeaderClickTag?: LinkClickTag;
    /** Click-tag binding for the ISI tray's logo image. */
    isiLogoClickTag?: LinkClickTag;
    /**
     * Click-tag binding per anchor of the ISI rich text, keyed by the anchor's
     * position in `isiText` (0-based, counting every `<a>`). Lets each ISI
     * section link — medwatch, Prescribing Information, … — be pinned to a
     * specific variable instead of being auto-assigned.
     */
    isiTextClickTags?: Record<number, LinkClickTag>;
}

export interface SelectedKeyframe {
    elementId: string;
    keyframeId: string;
}


interface HistoryState {
    elements: DesignElement[];
    canvasWidth: number;
    canvasHeight: number;
    totalDuration: number;
    loop: boolean;
    canvasBackground: string;
    canvasBackgroundImage?: string;
    useAsClickTag: boolean;
    clickTagUrl?: string;
    clickTagTarget: LinkTarget;
    artboards: Artboard[];
    activeArtboardId: string;
}

export interface DesignState {
    elements: DesignElement[];
    selectedId: string | null;
    /**
     * Multi-selection (2+ elements). Empty when 0 or 1 element is selected —
     * a single selection lives in `selectedId` only, and `selectedId` is null
     * while several elements are selected. Use `getSelectedIds()` to read both.
     */
    selectedIds: string[];
    selectedKeyframe: SelectedKeyframe | null;
    /** Layers waiting on the layer clipboard (copy / cut), for the Paste button. */
    clipboardLayers: number;
    playheadTime: number;
    /**
     * Auto-key: where the playhead was parked before it last moved (banner
     * seconds). A motion recorded at the playhead starts here: the layer holds
     * still until then (see planAutoKeyMotion).
     */
    autoKeyFrom: number;
    isPlaying: boolean;
    /** True while the user hovers over ISI content during playback — the global
     *  playhead (timeline) freezes until the mouse leaves. */
    previewPaused: boolean;
    canvasWidth: number;
    canvasHeight: number;
    totalDuration: number;
    loop: boolean;
    canvasBackground: string;
    canvasBackgroundImage?: string;
    /**
     * Banner-level click tag ("Use as click tag" + URL + target): the exported
     * banner declares the standard `clickTag` variable with this URL and the
     * whole banner becomes the click area. Ad platforms may override the value
     * at serve time (`window.clickTag` / `?clickTag=`).
     */
    useAsClickTag: boolean;
    clickTagUrl?: string;
    clickTagTarget: LinkTarget;
    artboards: Artboard[];
    activeArtboardId: string;
    /** Show every artboard side by side in the canvas (edit multiple sizes without switching). */
    multiArtboardView: boolean;

    // History
    past: HistoryState[];
    future: HistoryState[];
    clearHistory: () => void;

    // Element Actions
    addElement: (element: DesignElement) => void;
    /** Adds several layers at once (one undo step) and selects them. */
    /** Adds several layers in one undo step and selects the top one. */
    addElements: (elements: DesignElement[]) => void;
    updateElement: (id: string, updates: Partial<DesignElement>) => void;
    duplicateElement: (id: string) => void;
    selectElement: (id: string | null) => void;
    /** Replaces the selection (0, 1 or many elements). */
    setSelection: (ids: string[]) => void;
    /** Adds/removes one element from the selection (Shift / Ctrl / Cmd + click). */
    toggleSelection: (id: string) => void;
    /** Updates several elements in one undo step. */
    updateElements: (patches: Record<string, Partial<DesignElement>>) => void;
    /** Removes several elements in one undo step. */
    removeElements: (ids: string[]) => void;
    /** Duplicates several elements in one undo step and selects the copies. */
    duplicateElements: (ids: string[]) => void;
    /** Copies the layers (with their animations) to the layer clipboard. Returns how many. */
    copyElements: (ids: string[]) => number;
    /** Copies the layers, then removes them (one undo step). Returns how many. */
    cutElements: (ids: string[]) => number;
    /** Pastes the layer clipboard on top of this size, selected. Returns how many. */
    pasteElements: () => number;
    removeElement: (id: string) => void;
    reorderElement: (id: string, type: 'up' | 'down' | 'top' | 'bottom') => void;
    /** Move an element to a specific z-order index (final position in the elements array). */
    moveElement: (id: string, toIndex: number) => void;
    toggleVisibility: (id: string) => void;
    toggleLock: (id: string) => void;

    // Layer groups (utils/layerGroups)
    /** Groups the elements into a new group and selects them; returns its id. */
    groupElements: (ids: string[]) => string | null;
    /** Dissolves a group, keeping its members selected. */
    ungroup: (groupId: string) => void;
    renameGroup: (groupId: string, name: string) => void;
    /** Replaces the element order (and group membership) in one undo step. */
    setElementOrder: (elements: DesignElement[]) => void;

    // Keyframe Actions
    autoKeyframe: boolean;
    setAutoKeyframe: (enabled: boolean) => void;
    toggleAutoKeyframe: () => void;
    addKeyframe: (elementId: string, keyframe: AnimationKeyframe) => void;
    updateKeyframe: (elementId: string, keyframeId: string, updates: Partial<AnimationKeyframe>) => void;
    recordCanvasKeyframe: (
        elementId: string,
        updates: CanvasKeyframeUpdates,
        targetKeyframeId?: string,
        options?: RecordKeyframeOptions,
    ) => void;
    /** Records canvas keyframes for several elements at the playhead, as one undo step. */
    recordCanvasKeyframes: (
        entries: Array<{ elementId: string; updates: CanvasKeyframeUpdates; targetKeyframeId?: string }>,
        options?: RecordKeyframeOptions,
    ) => void;
    removeKeyframe: (elementId: string, keyframeId: string) => void;
    selectKeyframe: (selection: SelectedKeyframe | null) => void;
    /**
     * Moves the playhead. `motionFrom` says where this move started (a scrub
     * passes its start); otherwise a move after a pause starts at the old
     * playhead. Sets `autoKeyFrom`.
     */
    setPlayheadTime: (time: number, motionFrom?: number) => void;
    setIsPlaying: (playing: boolean) => void;
    setPreviewPaused: (paused: boolean) => void;
    setTotalDuration: (duration: number) => void;
    setLoop: (loop: boolean) => void;

    // Artboards
    addArtboard: (width: number, height: number, label?: string) => void;
    addCampaignSizes: (sizes: Array<{ width: number; height: number; label?: string }>) => void;
    removeArtboard: (id: string) => void;
    setActiveArtboard: (id: string) => void;
    setMultiArtboardView: (value: boolean) => void;
    /** Replaces one size's ruler guides (one undo step). */
    setArtboardGuides: (artboardId: string, guides: Guide[]) => void;

    // Global Actions
    reset: () => void;
    setSize: (width: number, height: number) => void;
    setCanvasBackground: (color: string) => void;
    setCanvasBackgroundImage: (src: string | undefined) => void;
    /** Updates the banner-level click tag (switch / URL / open-in target). */
    setClickTag: (patch: {
        useAsClickTag?: boolean;
        clickTagUrl?: string;
        clickTagTarget?: LinkTarget;
    }) => void;
    // Project Metadata
    projectId: string | null;
    projectName: string;
    isSaving: boolean;
    lastSavedAt: number | null;
    /** True while the design has edits that auto-save has not written yet. */
    hasUnsavedChanges: boolean;
    /** Last auto-save / save failure message (cleared by the next successful save). */
    saveError: string | null;
    setProjectId: (id: string | null) => void;
    setProjectName: (name: string) => void;
    setIsSaving: (isSaving: boolean) => void;
    setLastSavedAt: (timestamp: number | null) => void;
    setHasUnsavedChanges: (value: boolean) => void;
    setSaveError: (message: string | null) => void;
    /** Replaces the design with a built-in template (elements + size + duration). */
    loadTemplate: (elements: DesignElement[], width: number, height: number, totalDuration?: number) => void;
    /**
     * Loads a saved banner template into the editor as a NEW, unsaved banner
     * (keeps every artboard/size, resets the project id/name).
     */
    loadTemplateState: (template: {
        name?: string;
        canvasWidth: number;
        canvasHeight: number;
        totalDuration: number;
        loop: boolean;
        canvasBackground: string;
        canvasBackgroundImage?: string;
        useAsClickTag?: boolean;
        clickTagUrl?: string;
        clickTagTarget?: LinkTarget;
        artboards?: Artboard[];
        elements?: DesignElement[];
    }) => void;
    loadProjectState: (project: {
        id: string;
        name: string;
        canvasWidth: number;
        canvasHeight: number;
        totalDuration: number;
        loop: boolean;
        canvasBackground: string;
        canvasBackgroundImage?: string;
        useAsClickTag?: boolean;
        clickTagUrl?: string;
        clickTagTarget?: LinkTarget;
        artboards?: Artboard[];
        activeArtboardId?: string;
        elements?: DesignElement[];
    }) => void;

    undo: () => void;
    redo: () => void;
}

const ARTBOARD_PRESETS: Array<{ label: string; width: number; height: number }> = [
    { label: 'Medium Rectangle', width: 300, height: 250 },
    { label: 'Leaderboard', width: 728, height: 90 },
    { label: 'Wide Skyscraper', width: 160, height: 600 },
    { label: 'Half Page', width: 300, height: 600 },
    { label: 'Billboard', width: 970, height: 250 },
    { label: 'Large Rectangle', width: 336, height: 280 },
    { label: 'Square', width: 250, height: 250 },
    { label: 'Mobile Leaderboard', width: 320, height: 50 },
    { label: 'Mobile Banner', width: 320, height: 100 },
    { label: 'Skyscraper', width: 120, height: 600 },
];

export const getArtboardPresets = () => ARTBOARD_PRESETS;

let artboardIdCounter = 0;
export const makeArtboard = (width: number, height: number, label?: string, elements: DesignElement[] = []): Artboard => ({
    id: `art-${Date.now()}-${++artboardIdCounter}`,
    label: label || `${width}x${height}`,
    width,
    height,
    elements,
});

const defaultArtboard = (): Artboard => ({ id: 'art-1', label: '300x250', width: 300, height: 250, elements: [] });

const elementLabel = (el: DesignElement) =>
    el.name || `${el.type.charAt(0).toUpperCase() + el.type.slice(1)} ${el.id.slice(-4)}`;

/** Every selected element id: the multi-selection, or the single selection. */
export const getSelectedIds = (state: Pick<DesignState, 'selectedId' | 'selectedIds'>): string[] =>
    state.selectedIds.length >= 2 ? state.selectedIds : state.selectedId ? [state.selectedId] : [];

/** After undo/redo, keep a multi-selection only if 2+ of its elements still exist. */
const keepMultiSelection = (ids: string[], existing: Set<string>): string[] => {
    const kept = ids.filter((id) => existing.has(id));
    return kept.length >= 2 ? kept : [];
};

/**
 * A copy of an element, offset by 12px, with fresh ids for its
 * keyframes/animations. Hand-set keyframes hold absolute positions, so they
 * move with it — otherwise the copy would snap back onto the original.
 */
const cloneElement = (source: DesignElement): DesignElement => {
    const el = shiftLayer(source, 12, 12);
    return {
    ...el,
    id: `el-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
    name: `${el.name || elementLabel(el)} Copy`,
    // A copy of a PI strip docked in an ISI tray becomes a free layer; a
    // second docked strip would be hidden in the same tray.
    dockedIsiId: undefined,
    anim: el.anim
        ? {
            ...el.anim,
            keyframes: el.anim.keyframes.map((k) => ({
                ...k,
                id: `kf-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
            })),
        }
        : undefined,
    animations: el.animations?.map((b) => ({
        ...b,
        id: `${b.id}-copy-${Math.floor(Math.random() * 1e4)}`,
    })),
    };
};

/**
 * Inserts copies of `sources`. Copying a whole group makes a new group (on
 * top, like any copy); copying part of a group keeps the copies in that group,
 * right after its last member, so the group stays in one block.
 */
const insertClones = (elements: DesignElement[], sources: DesignElement[]) => {
    const sourceIds = new Set(sources.map((s) => s.id));
    const renamedGroups = new Map<string, string>();
    sources.forEach((s) => {
        if (!s.groupId || renamedGroups.has(s.groupId)) return;
        const whole = getGroupMemberIds(elements, s.groupId).every((id) => sourceIds.has(id));
        if (whole) renamedGroups.set(s.groupId, newGroupId());
    });

    const clones = sources.map((s) => {
        const c = cloneElement(s);
        if (s.groupId && renamedGroups.has(s.groupId)) {
            return { ...c, groupId: renamedGroups.get(s.groupId), groupName: `${s.groupName || 'Group'} Copy` };
        }
        return c;
    });

    const next = [...elements];
    const onTop: DesignElement[] = [];
    clones.forEach((c, i) => {
        const source = sources[i];
        if (source.groupId && !renamedGroups.has(source.groupId)) {
            let last = -1;
            next.forEach((el, i) => { if (el.groupId === c.groupId) last = i; });
            next.splice(last + 1, 0, c);
        } else {
            onTop.push(c);
        }
    });
    return { elements: [...next, ...onTop], clones };
};

const snapshot = (state: DesignState): HistoryState => ({
    elements: state.elements,
    canvasWidth: state.canvasWidth,
    canvasHeight: state.canvasHeight,
    totalDuration: state.totalDuration,
    loop: state.loop,
    canvasBackground: state.canvasBackground,
    canvasBackgroundImage: state.canvasBackgroundImage,
    useAsClickTag: state.useAsClickTag,
    clickTagUrl: state.clickTagUrl,
    clickTagTarget: state.clickTagTarget,
    artboards: state.artboards,
    activeArtboardId: state.activeArtboardId,
});

const saveHistory = (state: DesignState): Partial<DesignState> => ({
    past: [...state.past, snapshot(state)],
    future: [],
});

/** Write new elements into state AND the active artboard (each size is independent). */
const withActiveElements = (state: DesignState, elements: DesignElement[]): Partial<DesignState> => ({
    elements,
    artboards: state.artboards.map((a) => (a.id === state.activeArtboardId ? { ...a, elements } : a)),
});

/** Copy the active board's current elements into its artboard record before switching boards. */
const persistActiveElements = (state: DesignState): Artboard[] =>
    state.artboards.map((a) => (a.id === state.activeArtboardId ? { ...a, elements: state.elements } : a));

/**
 * Clone elements for another artboard with fresh, board-unique ids so that in
 * the multi-size view every size owns independent elements — selecting or
 * editing a component affects only that one size, never the others.
 * Keyframe and timed-animation block ids are remapped too.
 */
const cloneElementsForBoard = (elements: DesignElement[], boardId: string): DesignElement[] => {
    const suffix = `-${boardId.replace(/^art-/, 'b')}`;
    return elements.map((el) => ({
        ...el,
        id: `${el.id}${suffix}`,
        anim: el.anim
            ? {
                ...el.anim,
                keyframes: el.anim.keyframes.map((k) => ({ ...k, id: `${k.id}${suffix}` })),
            }
            : undefined,
    }));
};

export const reflowElements = (
    elements: DesignElement[],
    oldWidth: number,
    oldHeight: number,
    newWidth: number,
    newHeight: number,
): DesignElement[] => {
    if (!oldWidth || !oldHeight) return elements;
    const scaleX = newWidth / oldWidth;
    const scaleY = newHeight / oldHeight;
    const minScale = Math.min(scaleX, scaleY);

    return elements.map((el) => {
        const newX = (el.x / oldWidth) * newWidth;
        const newY = (el.y / oldHeight) * newHeight;
        const targetWidth = (el.width || 0) * minScale;
        const targetHeight = (el.height || 0) * minScale;

        return {
            ...el,
            x: newX,
            y: newY,
            width: targetWidth,
            height: targetHeight,
            fontSize: el.fontSize ? Math.round(el.fontSize * minScale) : el.fontSize,
        };
    });
};

/** Playhead moves closer together than this are one move (arrow-key steps). */
const PLAYHEAD_SETTLE_MS = 500;
let lastPlayheadMoveAt = 0;

const extendForNewKeyframe = (totalDuration: number, time: number) =>
    Math.max(totalDuration, Math.ceil(time * 2) / 2);

/**
 * A loop / main preset or timed blocks drive the element's whole motion, so
 * they replace hand-set keyframes. Entrance and exit presets do not: the
 * keyframed motion plays between them.
 */
const presetReplacesKeyframes = (updates: Partial<DesignElement>, next: DesignElement): boolean => {
    if (updates.animationLoop === true) return true;
    if (updates.animations && updates.animations.length > 0) return true;
    const main = updates.animation;
    if (!main || main === 'none') return false;
    // The entrance pickers mirror the entrance onto `animation`.
    return main !== next.enterAnimation;
};

/** The reverse: hand-set keyframes drop the loop / main preset and timed blocks, keeping entrance and exit. */
const withKeyframes = (el: DesignElement, keyframes: AnimationKeyframe[]): DesignElement => {
    const entrance = getEntrancePreset(el);
    const hasExit = !!el.exitAnimation && el.exitAnimation !== 'none';
    return {
        ...el,
        enterAnimation: entrance,
        animation: entrance,
        animations: undefined,
        animationLoop: undefined,
        animationLoopCount: undefined,
        enterDelay: entrance ? el.enterDelay : undefined,
        animationDelay: entrance ? el.animationDelay : undefined,
        animationDuration: entrance || hasExit ? el.animationDuration : undefined,
        exitDelay: hasExit ? el.exitDelay : undefined,
        anim: { ...(el.anim || { keyframes: [] }), keyframes },
    };
};

/** What a canvas edit (drag, scale, rotate) sets on a keyframe. */
export type CanvasKeyframeUpdates = { x?: number; y?: number; scaleX?: number; scaleY?: number; rotation?: number };

const CANVAS_CHANNELS = ['x', 'y', 'scaleX', 'scaleY', 'rotation'] as const;
/** Keyframes closer than this to the playhead are "at" the playhead. */
const KF_SNAP = 0.04;
const round2 = (v: number) => Math.round(v * 100) / 100;

const setChannels = (kf: AnimationKeyframe, updates: CanvasKeyframeUpdates): AnimationKeyframe => {
    const next = { ...kf };
    CANVAS_CHANNELS.forEach((ch) => {
        if (updates[ch] !== undefined) next[ch] = updates[ch];
    });
    return next;
};

/** How a canvas / panel edit is recorded as a keyframe. */
export interface RecordKeyframeOptions {
    /**
     * Auto-key: banner time the recorded motion starts from. When it lies after
     * the previous keyframe, a hold keyframe there keeps the layer still until
     * then, instead of drifting all the way from the previous keyframe.
     * Defaults to `autoKeyFrom` while auto-key is on; null = no hold.
     */
    motionFrom?: number | null;
    /**
     * The rotation comes from the canvas transformer, which reports angles in
     * -180..180: record the equivalent angle nearest the current one, so a
     * layer that has turned 360° is not unwound by the next small rotate.
     */
    nearestRotation?: boolean;
    /** Select the written keyframe (default true). */
    select?: boolean;
}

/** `angle` plus or minus whole turns, as close as possible to `ref`. */
export const nearestAngle = (angle: number, ref: number): number =>
    angle + 360 * Math.round((ref - angle) / 360);

/**
 * Where an auto-key motion recorded at `playheadTime` begins (banner time):
 * at `motionFrom` when that lies between the previous keyframe and the
 * playhead (a hold keyframe is added there: `hold`), otherwise at the previous
 * keyframe. Null when a keyframe already sits at the playhead (it is edited
 * in place) or the playhead is at the start.
 */
export const planAutoKeyMotion = (
    el: DesignElement,
    playheadTime: number,
    motionFrom?: number,
): { start: number; hold: boolean } | null => {
    const offset = getKeyframeOffset(el);
    const time = Math.max(0, round2(playheadTime - offset));
    if (time <= KF_SNAP) return null;
    const frames = el.anim?.keyframes || [];
    if (frames.some((k) => Math.abs(k.time - time) < KF_SNAP)) return null;
    // Without a keyframe at 0s the recording adds one there.
    const prevTime = Math.max(0, ...frames.filter((k) => k.time < time).map((k) => k.time));
    const from = motionFrom !== undefined ? round2(motionFrom - offset) : undefined;
    const hold = from !== undefined && from > prevTime + KF_SNAP && from < time - KF_SNAP;
    return { start: (hold ? (from as number) : prevTime) + offset, hold };
};

/**
 * Records a canvas edit (auto-key, or editing a keyframe on the canvas) as a
 * keyframe of `el` at banner time `playheadTime`, so the element is exactly
 * where it was dropped / scaled at that moment and animates there:
 *
 * - `targetKeyframeId` (a keyframe chosen on the timeline, or the one the
 *   design view shows) is edited in place.
 * - Hand-set keyframes play after the entrance preset. An edit made during the
 *   entrance (or right where it ends) turns the entrance into keyframes first,
 *   so the edit becomes motion while the entrance plays, instead of silently
 *   moving the element's resting place. The entrance frames after the playhead
 *   follow the edit, so the element stays where it was put.
 * - Otherwise a keyframe at the playhead is updated, or a new one is added
 *   (with a starting keyframe at 0s holding the previous pose when needed).
 *   Channels the edit did not touch keep the pose shown at that moment.
 * - Auto-key (`options.motionFrom`): a new keyframe's motion starts where the
 *   playhead was parked before it moved here; a hold keyframe at that time
 *   keeps the layer still between the previous keyframe and the motion.
 *
 * Returns the updated element, the keyframe written and its banner time.
 */
export const applyCanvasKeyframe = (
    el: DesignElement,
    rawUpdates: CanvasKeyframeUpdates,
    playheadTime: number,
    targetKeyframeId?: string,
    options: RecordKeyframeOptions = {},
): { element: DesignElement; keyframeId: string; time: number } => {
    let updates = rawUpdates;
    const syncRest = (item: DesignElement, kfTime: number): DesignElement =>
        kfTime <= KF_SNAP
            ? { ...item, x: updates.x !== undefined ? updates.x : item.x, y: updates.y !== undefined ? updates.y : item.y }
            : item;
    const unwrapRotation = (ref: number | undefined) => {
        if (options.nearestRotation && rawUpdates.rotation !== undefined && ref !== undefined) {
            updates = { ...rawUpdates, rotation: nearestAngle(rawUpdates.rotation, ref) };
        }
    };

    // 1. A specific keyframe.
    const target = targetKeyframeId ? el.anim?.keyframes.find((k) => k.id === targetKeyframeId) : undefined;
    if (target) {
        unwrapRotation(target.rotation ?? el.rotation ?? 0);
        const keyframes = el.anim!.keyframes.map((k) => (k.id === target.id ? setChannels(k, updates) : k));
        return {
            element: syncRest({ ...el, anim: { ...el.anim!, keyframes } }, target.time),
            keyframeId: target.id,
            time: target.time + getKeyframeOffset(el),
        };
    }

    // 2. Inside the entrance: turn it into keyframes so the edit can animate.
    let work = el;
    let bakedIds: string[] = [];
    const entranceEnd = getKeyframeOffset(el);
    if (entranceEnd > 0 && playheadTime > KF_SNAP && playheadTime - entranceEnd < KF_SNAP) {
        ({ element: work, bakedIds } = bakeEntrance(el));
    }
    const offset = getKeyframeOffset(work);
    const time = Math.max(0, round2(playheadTime - offset));
    const base = getElementBaseState(work);
    const frames = [...(work.anim?.keyframes || [])].sort((a, b) => a.time - b.time);
    // The pose on screen at the playhead, before this edit.
    const before = frames.length > 0 ? samplePoseAt(frames, time, base) : base;
    unwrapRotation(before.rotation);

    let keyframes: AnimationKeyframe[];
    let keyframeId: string;
    const existing = frames.find((k) => Math.abs(k.time - time) < KF_SNAP);
    if (existing) {
        // 3. A keyframe already sits at the playhead.
        keyframeId = existing.id;
        keyframes = frames.map((k) => (k.id === existing.id ? setChannels(k, updates) : k));
    } else {
        // 4. A new keyframe; a starting one at 0s keeps the previous pose there.
        keyframes = [...frames];
        if (time > KF_SNAP && !frames.some((k) => k.time <= KF_SNAP)) {
            const start = frames.length > 0 ? samplePoseAt(frames, 0, base) : base;
            keyframes.push({
                id: `kf-base-${Date.now()}`,
                time: 0,
                x: start.x,
                y: start.y,
                scaleX: start.scaleX,
                scaleY: start.scaleY,
                rotation: start.rotation,
                opacity: start.opacity,
                blur: start.blur,
                easing: 'power1.inOut',
            });
        }
        // Auto-key: hold still until the playhead's previous resting place, so
        // the motion plays only over the stretch the playhead was moved across.
        if (options.motionFrom != null && bakedIds.length === 0) {
            const from = round2(options.motionFrom - offset);
            const prevTime = Math.max(0, ...keyframes.filter((k) => k.time < time).map((k) => k.time));
            if (from > prevTime + KF_SNAP && from < time - KF_SNAP) {
                const pose = samplePoseAt(keyframes, from, base);
                keyframes.push({
                    id: `kf-hold-${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
                    time: from,
                    x: pose.x,
                    y: pose.y,
                    scaleX: pose.scaleX,
                    scaleY: pose.scaleY,
                    rotation: pose.rotation,
                    opacity: pose.opacity,
                    blur: pose.blur,
                    easing: 'none',
                });
            }
        }
        keyframeId = `kf-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
        keyframes.push(setChannels({
            id: keyframeId,
            time,
            x: before.x,
            y: before.y,
            scaleX: before.scaleX,
            scaleY: before.scaleY,
            rotation: before.rotation,
            opacity: before.opacity,
            blur: before.blur,
            easing: 'power1.inOut',
        }, updates));
    }

    // The baked entrance frames after the playhead follow the edit (by the
    // same offset / factor), so e.g. a fade-in keeps the element where it was
    // dropped instead of pulling it back to its old resting place.
    if (bakedIds.length > 0) {
        const baked = new Set(bakedIds);
        keyframes = keyframes.map((k) => {
            if (!baked.has(k.id) || k.id === keyframeId || k.time <= time) return k;
            const next = { ...k };
            CANVAS_CHANNELS.forEach((ch) => {
                const to = updates[ch];
                const cur = k[ch];
                if (to === undefined || cur === undefined) return;
                const from = before[ch];
                if (ch === 'scaleX' || ch === 'scaleY') next[ch] = from ? round2((cur * to) / from) : to;
                else next[ch] = round2(cur + (to - from));
            });
            return next;
        });
    }

    keyframes.sort((a, b) => a.time - b.time);
    return {
        element: syncRest(withKeyframes(work, keyframes), time),
        keyframeId,
        time: time + offset,
    };
};

export const useDesignStore = create<DesignState>((set, get) => ({
    elements: [],
    selectedId: null,
    selectedIds: [],
    selectedKeyframe: null,
    clipboardLayers: readLayerClipboard()?.elements.length ?? 0,
    autoKeyframe: false,
    autoKeyframeAtStart: false,
    playheadTime: 0,
    autoKeyFrom: 0,
    isPlaying: false,
    previewPaused: false,
    canvasWidth: 300,
    canvasHeight: 250,
    totalDuration: 10,
    loop: true,
    canvasBackground: '#ffffff',
    canvasBackgroundImage: undefined,
    useAsClickTag: false,
    clickTagUrl: '',
    clickTagTarget: '_blank',
    artboards: [defaultArtboard()],
    activeArtboardId: 'art-1',
    multiArtboardView: false,
    past: [],
    future: [],

    // Project metadata
    projectId: null,
    projectName: 'Untitled Banner',
    isSaving: false,
    lastSavedAt: null,
    hasUnsavedChanges: false,
    saveError: null,
    setProjectId: (id) => set({ projectId: id }),
    setProjectName: (name) => set({ projectName: name }),
    setIsSaving: (isSaving) => set({ isSaving }),
    setLastSavedAt: (timestamp) => set({ lastSavedAt: timestamp }),
    setHasUnsavedChanges: (value) => set({ hasUnsavedChanges: value }),
    setSaveError: (message) => set({ saveError: message }),

    clearHistory: () => set({ past: [], future: [] }),

    reset: () => set({
        elements: [],
        selectedId: null,
        selectedIds: [],
        selectedKeyframe: null,
        playheadTime: 0,
        autoKeyFrom: 0,
        isPlaying: false,
        previewPaused: false,
        canvasWidth: 300,
        canvasHeight: 250,
        totalDuration: 10,
        loop: true,
        canvasBackground: '#ffffff',
        canvasBackgroundImage: undefined,
        useAsClickTag: false,
        clickTagUrl: '',
        clickTagTarget: '_blank',
        artboards: [defaultArtboard()],
        activeArtboardId: 'art-1',
        multiArtboardView: false,
        past: [],
        future: [],
        projectId: null,
        projectName: 'Untitled Banner',
        isSaving: false,
        lastSavedAt: null,
        hasUnsavedChanges: false,
        saveError: null,
    }),

    addElement: (element) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(state, [...state.elements, element]),
            selectedId: element.id,
            selectedIds: [],
        })),

    addElements: (added) =>
        set((state) => {
            if (added.length === 0) return {};
            return {
                ...saveHistory(state),
                ...withActiveElements(state, [...state.elements, ...added]),
                // Only the top new layer is selected: a multi-selection would
                // make the next drag on any of them move all of them (e.g. a
                // CTA dragging its background along).
                selectedId: added[added.length - 1].id,
                selectedIds: [],
                selectedKeyframe: null,
            };
        }),

    updateElement: (id, updates) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(
                state,
                state.elements.map((el) => {
                    if (el.id !== id) return el;
                    const next = { ...el, ...updates };
                    return {
                        ...next,
                        anim: presetReplacesKeyframes(updates, next)
                            ? undefined
                            : (updates.anim !== undefined ? updates.anim : el.anim),
                    };
                })
            ),
        })),

    selectElement: (id) => set((state) => ({
        selectedId: id,
        selectedIds: [],
        // A keyframe stays picked only while its own layer is the selection;
        // a stale one would make Delete remove that keyframe, not the layer.
        selectedKeyframe: id && state.selectedKeyframe?.elementId === id ? state.selectedKeyframe : null,
    })),

    setSelection: (ids) => set((state) => {
        const unique = Array.from(new Set(ids)).filter((id) => state.elements.some((el) => el.id === id));
        if (unique.length >= 2) return { selectedId: null, selectedIds: unique, selectedKeyframe: null };
        const id = unique[0] ?? null;
        return {
            selectedId: id,
            selectedIds: [],
            selectedKeyframe: id && state.selectedKeyframe?.elementId === id ? state.selectedKeyframe : null,
        };
    }),

    toggleSelection: (id) => {
        const current = getSelectedIds(get());
        const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
        get().setSelection(next);
    },

    updateElements: (patches) =>
        set((state) => {
            if (Object.keys(patches).length === 0) return state;
            return {
                ...saveHistory(state),
                ...withActiveElements(
                    state,
                    state.elements.map((el) => {
                        const updates = patches[el.id];
                        if (!updates) return el;
                        // Same rule as updateElement: a new main/loop preset
                        // replaces hand-set keyframes.
                        const next = { ...el, ...updates };
                        return presetReplacesKeyframes(updates, next) ? { ...next, anim: undefined } : next;
                    }),
                ),
            };
        }),

    removeElements: (ids) =>
        set((state) => {
            const doomed = new Set(ids);
            if (doomed.size === 0) return state;
            return {
                ...saveHistory(state),
                selectedId: state.selectedId && doomed.has(state.selectedId) ? null : state.selectedId,
                selectedIds: [],
                selectedKeyframe:
                    state.selectedKeyframe && doomed.has(state.selectedKeyframe.elementId) ? null : state.selectedKeyframe,
                ...withActiveElements(
                    state,
                    state.elements
                        .filter((el) => !doomed.has(el.id))
                        .map((el) => (el.type === 'piStrip' && el.dockedIsiId && doomed.has(el.dockedIsiId)
                            ? { ...el, dockedIsiId: undefined }
                            : el)),
                ),
            };
        }),

    duplicateElements: (ids) =>
        set((state) => {
            // Keep the copies in the originals' stacking order.
            const sources = state.elements.filter((el) => ids.includes(el.id));
            if (sources.length === 0) return state;
            const { elements: nextElements, clones } = insertClones(state.elements, sources);
            const cloneIds = clones.map((c) => c.id);
            return {
                ...saveHistory(state),
                ...withActiveElements(state, nextElements),
                selectedId: cloneIds.length === 1 ? cloneIds[0] : null,
                selectedIds: cloneIds.length >= 2 ? cloneIds : [],
                selectedKeyframe: null,
            };
        }),

    copyElements: (ids) => {
        const state = get();
        const layers = collectLayersToCopy(state.elements, ids);
        if (layers.length === 0) return 0;
        writeLayerClipboard({
            version: 1,
            sourceProjectId: state.projectId,
            sourceBoardId: state.activeArtboardId,
            elements: layers,
            cut: false,
        });
        set({ clipboardLayers: layers.length });
        return layers.length;
    },

    cutElements: (ids) => {
        const state = get();
        const layers = collectLayersToCopy(state.elements, ids);
        if (layers.length === 0) return 0;
        writeLayerClipboard({
            version: 1,
            sourceProjectId: state.projectId,
            sourceBoardId: state.activeArtboardId,
            elements: layers,
            cut: true,
        });
        set({ clipboardLayers: layers.length });
        get().removeElements(layers.map((el) => el.id));
        return layers.length;
    },

    pasteElements: () => {
        const clip = readLayerClipboard();
        if (!clip) return 0;
        const state = get();
        const pasted = prepareLayersForPaste(clip, {
            projectId: state.projectId,
            boardId: state.activeArtboardId,
            canvasWidth: state.canvasWidth,
            canvasHeight: state.canvasHeight,
        });
        if (pasted.length === 0) return 0;
        const ids = pasted.map((el) => el.id);
        set((s) => ({
            ...saveHistory(s),
            ...withActiveElements(s, [...s.elements, ...pasted]),
            selectedId: ids.length === 1 ? ids[0] : null,
            selectedIds: ids.length >= 2 ? ids : [],
            selectedKeyframe: null,
        }));
        return pasted.length;
    },

    duplicateElement: (id) =>
        set((state) => {
            const el = state.elements.find((e) => e.id === id);
            if (!el) return state;
            const { elements: nextElements, clones: [clone] } = insertClones(state.elements, [el]);
            return {
                ...saveHistory(state),
                ...withActiveElements(state, nextElements),
                selectedId: clone.id,
                selectedIds: [],
            };
        }),

    removeElement: (id) =>
        set((state) => ({
            ...saveHistory(state),
            selectedId: state.selectedId === id ? null : state.selectedId,
            selectedIds: [],
            selectedKeyframe:
                state.selectedKeyframe?.elementId === id ? null : state.selectedKeyframe,
            ...withActiveElements(
                state,
                // Deleting a tray undocks any strip pinned to it (stale ids
                // would otherwise hide the strip forever as "docked").
                state.elements
                    .filter((el) => el.id !== id)
                    .map((el) => (el.type === 'piStrip' && el.dockedIsiId === id
                        ? { ...el, dockedIsiId: undefined }
                        : el))
            ),
        })),

    reorderElement: (id, type) =>
        set((state) => {
            // Group-aware: a member stays inside its group, a free layer
            // steps over a whole group.
            const newElements = stepLayer(state.elements, id, type);
            if (!newElements) return state;
            return { ...saveHistory(state), ...withActiveElements(state, newElements) };
        }),

    moveElement: (id, toIndex) =>
        set((state) => {
            const fromIndex = state.elements.findIndex((el) => el.id === id);
            if (fromIndex === -1 || state.elements.length === 0) return state;
            const target = Math.max(0, Math.min(state.elements.length - 1, toIndex));
            if (fromIndex === target) return state;
            const newElements = [...state.elements];
            const [el] = newElements.splice(fromIndex, 1);
            newElements.splice(target, 0, el);
            return { ...saveHistory(state), ...withActiveElements(state, normalizeGroupOrder(newElements)) };
        }),

    groupElements: (ids) => {
        const state = get();
        const members = state.elements.filter((el) => ids.includes(el.id));
        const plan = planGrouping(state.elements, ids);
        if (!plan) return null;
        if (plan.changed) {
            const elements = groupElementsInOrder(state.elements, ids, plan.groupId, plan.groupName);
            set({
                ...saveHistory(state),
                ...withActiveElements(state, elements),
            });
        }
        get().setSelection(members.map((el) => el.id));
        return plan.groupId;
    },

    ungroup: (groupId) => {
        const state = get();
        const memberIds = getGroupMemberIds(state.elements, groupId);
        if (memberIds.length === 0) return;
        set({
            ...saveHistory(state),
            ...withActiveElements(state, ungroupInOrder(state.elements, groupId)),
        });
        get().setSelection(memberIds);
    },

    renameGroup: (groupId, name) =>
        set((state) => {
            const trimmed = name.trim();
            if (!trimmed || !state.elements.some((el) => el.groupId === groupId)) return state;
            return {
                ...saveHistory(state),
                ...withActiveElements(
                    state,
                    state.elements.map((el) => (el.groupId === groupId ? { ...el, groupName: trimmed } : el)),
                ),
            };
        }),

    setElementOrder: (elements) =>
        set((state) => ({ ...saveHistory(state), ...withActiveElements(state, normalizeGroupOrder(elements)) })),

    toggleVisibility: (id) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(
                state,
                state.elements.map((el) =>
                    el.id === id ? { ...el, visible: el.visible === false } : el
                )
            ),
        })),

    toggleLock: (id) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(
                state,
                state.elements.map((el) => (el.id === id ? { ...el, locked: !el.locked } : el))
            ),
        })),

    addKeyframe: (elementId, keyframe) =>
        set((state) => {
            const target = state.elements.find((el) => el.id === elementId);
            const offset = target ? getKeyframeOffset(target) : 0;
            return {
                ...saveHistory(state),
                selectedKeyframe: { elementId, keyframeId: keyframe.id },
                totalDuration: extendForNewKeyframe(state.totalDuration, keyframe.time + offset),
                ...withActiveElements(
                    state,
                    state.elements.map((el) => {
                        if (el.id !== elementId) return el;
                        const existing = el.anim?.keyframes || [];
                        const keyframes = [...existing.filter((k) => k.id !== keyframe.id), keyframe].sort(
                            (a, b) => a.time - b.time,
                        );
                        return withKeyframes(el, keyframes);
                    })
                ),
            };
        }),

    updateKeyframe: (elementId, keyframeId, updates) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(
                state,
                state.elements.map((el) => {
                    if (el.id !== elementId || !el.anim) return el;
                    return {
                        ...el,
                        anim: {
                            ...el.anim,
                            keyframes: el.anim.keyframes.map((k) =>
                                k.id === keyframeId
                                    ? { ...k, ...updates, time: updates.time ?? k.time }
                                    : k
                            ),
                        },
                    };
                })
            ),
        })),

    removeKeyframe: (elementId, keyframeId) =>
        set((state) => ({
            ...saveHistory(state),
            ...withActiveElements(
                state,
                state.elements.map((el) => {
                    if (el.id !== elementId || !el.anim) return el;
                    return {
                        ...el,
                        anim: { ...el.anim, keyframes: el.anim.keyframes.filter((k) => k.id !== keyframeId) },
                    };
                })
            ),
            selectedKeyframe:
                state.selectedKeyframe?.elementId === elementId &&
                    state.selectedKeyframe.keyframeId === keyframeId
                    ? null
                    : state.selectedKeyframe,
        })),

    selectKeyframe: (selection) => set({ selectedKeyframe: selection }),

    setAutoKeyframe: (enabled) => set({ autoKeyframe: enabled }),

    toggleAutoKeyframe: () => set((state) => ({ autoKeyframe: !state.autoKeyframe })),

    recordCanvasKeyframe: (elementId, updates, targetKeyframeId, options = {}) =>
        set((state) => {
            const el = state.elements.find((e) => e.id === elementId);
            if (!el) return state;
            const result = applyCanvasKeyframe(el, updates, state.playheadTime, targetKeyframeId, {
                ...options,
                motionFrom: options.motionFrom !== undefined ? options.motionFrom : state.autoKeyframe ? state.autoKeyFrom : null,
            });
            const updatedElements = state.elements.map((item) => (item.id === elementId ? result.element : item));
            return {
                ...saveHistory(state),
                ...(options.select === false ? {} : { selectedKeyframe: { elementId, keyframeId: result.keyframeId } }),
                totalDuration: extendForNewKeyframe(state.totalDuration, result.time),
                ...withActiveElements(state, updatedElements),
            };
        }),

    recordCanvasKeyframes: (entries, options = {}) =>
        set((state) => {
            const byId = new Map(entries.map((e) => [e.elementId, e]));
            let latest = 0;
            let changed = false;
            const updatedElements = state.elements.map((item) => {
                const entry = byId.get(item.id);
                if (!entry) return item;
                changed = true;
                const result = applyCanvasKeyframe(item, entry.updates, state.playheadTime, entry.targetKeyframeId, {
                    ...options,
                    motionFrom: options.motionFrom !== undefined ? options.motionFrom : state.autoKeyframe ? state.autoKeyFrom : null,
                });
                latest = Math.max(latest, result.time);
                return result.element;
            });
            if (!changed) return state;
            return {
                ...saveHistory(state),
                totalDuration: extendForNewKeyframe(state.totalDuration, latest),
                ...withActiveElements(state, updatedElements),
            };
        }),

    setPlayheadTime: (time, motionFrom) => set((state) => {
        const next = Math.max(0, Math.min(time, state.totalDuration));
        // Auto-key remembers where this move started: the scrub's start, or the
        // old playhead when it had been resting (quick arrow-key steps count as
        // one move).
        const now = Date.now();
        const moved = Math.abs(next - state.playheadTime) > KF_SNAP;
        const settled = now - lastPlayheadMoveAt > PLAYHEAD_SETTLE_MS;
        if (moved) lastPlayheadMoveAt = now;
        const from = motionFrom !== undefined ? motionFrom : moved && settled ? state.playheadTime : state.autoKeyFrom;
        return { playheadTime: next, autoKeyFrom: Math.max(0, Math.min(from, state.totalDuration)) };
    }),

    setIsPlaying: (playing) => set((state) => {
        // During playback the Timeline drives the canvases directly (no store
        // updates per frame), so on stop adopt the frame actually on screen —
        // in the same update as isPlaying, so nothing renders a stale time.
        const live = getLivePlayhead();
        const stopping = state.isPlaying && !playing && live !== null;
        return {
            isPlaying: playing,
            // Stopping playback clears any hover-pause so the next run starts fresh.
            previewPaused: playing ? state.previewPaused : false,
            ...(stopping ? { playheadTime: Math.max(0, Math.min(live as number, state.totalDuration)) } : {}),
        };
    }),
    setPreviewPaused: (paused) => set({ previewPaused: paused }),
    setTotalDuration: (duration) => set((state) => ({
        ...saveHistory(state),
        totalDuration: Math.max(0.5, duration),
        playheadTime: Math.min(state.playheadTime, Math.max(0.5, duration)),
    })),
    setLoop: (loop) => set((state) => ({ ...saveHistory(state), loop })),

    addArtboard: (width, height, label) =>
        set((state) => {
            const artboards = persistActiveElements(state);
            const existing = artboards.find((a) => a.width === width && a.height === height);
            if (existing) {
                return {
                    ...saveHistory(state),
                    artboards,
                    activeArtboardId: existing.id,
                    elements:
                        existing.elements && existing.elements.length > 0
                            ? existing.elements
                            : reflowElements(state.elements, state.canvasWidth, state.canvasHeight, existing.width, existing.height),
                    canvasWidth: existing.width,
                    canvasHeight: existing.height,
                };
            }
            const reflowed = reflowElements(state.elements, state.canvasWidth, state.canvasHeight, width, height);
            const artboard = makeArtboard(width, height, label);
            const boardElements = cloneElementsForBoard(reflowed, artboard.id);
            artboard.elements = boardElements;
            return {
                ...saveHistory(state),
                artboards: [...artboards, artboard],
                activeArtboardId: artboard.id,
                elements: boardElements,
                canvasWidth: artboard.width,
                canvasHeight: artboard.height,
            };
        }),

    addCampaignSizes: (sizes) =>
        set((state) => {
            const artboards = persistActiveElements(state);
            const newBoards: Artboard[] = [];
            sizes.forEach((s) => {
                if (!artboards.some((a) => a.width === s.width && a.height === s.height)) {
                    const board = makeArtboard(s.width, s.height, s.label);
                    board.elements = cloneElementsForBoard(
                        reflowElements(state.elements, state.canvasWidth, state.canvasHeight, s.width, s.height),
                        board.id,
                    );
                    newBoards.push(board);
                }
            });
            if (newBoards.length === 0) return state;
            const first = newBoards[0];
            return {
                ...saveHistory(state),
                artboards: [...artboards, ...newBoards],
                activeArtboardId: first.id,
                elements: first.elements,
                canvasWidth: first.width,
                canvasHeight: first.height,
            };
        }),

    removeArtboard: (id) =>
        set((state) => {
            if (state.artboards.length <= 1) return state;
            const removedActive = state.activeArtboardId === id;
            const artboards = state.artboards.filter((a) => a.id !== id);
            const activeArtboardId = removedActive
                ? artboards[artboards.length - 1].id
                : state.activeArtboardId;
            const active = artboards.find((a) => a.id === activeArtboardId)!;
            return {
                ...saveHistory(state),
                artboards,
                activeArtboardId,
                elements: removedActive
                    ? active.elements && active.elements.length > 0
                        ? active.elements
                        : cloneElementsForBoard(
                            reflowElements(state.elements, state.canvasWidth, state.canvasHeight, active.width, active.height),
                            active.id,
                        )
                    : state.elements,
                canvasWidth: active.width,
                canvasHeight: active.height,
            };
        }),

    setActiveArtboard: (id) =>
        set((state) => {
            const artboard = state.artboards.find((a) => a.id === id);
            if (!artboard || artboard.id === state.activeArtboardId) return state;
            return {
                ...saveHistory(state),
                artboards: persistActiveElements(state),
                elements:
                    artboard.elements && artboard.elements.length > 0
                        ? artboard.elements
                        : cloneElementsForBoard(
                            reflowElements(state.elements, state.canvasWidth, state.canvasHeight, artboard.width, artboard.height),
                            artboard.id,
                        ),
                canvasWidth: artboard.width,
                canvasHeight: artboard.height,
                activeArtboardId: artboard.id,
            };
        }),

    setMultiArtboardView: (value) => set({ multiArtboardView: value, selectedId: null, selectedIds: [] }),

    setArtboardGuides: (artboardId, guides) =>
        set((state) => {
            const board = state.artboards.find((a) => a.id === artboardId);
            if (!board) return state;
            const before = board.guides ?? [];
            const same = before.length === guides.length
                && before.every((g, i) => g.id === guides[i].id && g.axis === guides[i].axis && g.pos === guides[i].pos);
            if (same) return state;
            return {
                ...saveHistory(state),
                artboards: state.artboards.map((a) => (a.id === artboardId ? { ...a, guides } : a)),
            };
        }),

    setSize: (width, height) =>
        set((state) => {
            const reflowed = reflowElements(state.elements, state.canvasWidth, state.canvasHeight, width, height);
            return {
                ...saveHistory(state),
                elements: reflowed,
                canvasWidth: width,
                canvasHeight: height,
                artboards: state.artboards.map((a) =>
                    a.id === state.activeArtboardId ? { ...a, width, height, elements: reflowed } : a
                ),
            };
        }),

    setCanvasBackground: (color) =>
        set((state) => ({ ...saveHistory(state), canvasBackground: color })),

    setCanvasBackgroundImage: (src) =>
        set((state) => ({ ...saveHistory(state), canvasBackgroundImage: src })),

    setClickTag: (patch) => set((state) => ({ ...saveHistory(state), ...patch })),

    loadTemplate: (elements, width, height, totalDuration = 10) =>
        set(() => {
            const clean = elements.map((el) => ({ ...el, visible: el.visible !== false }));
            return {
                elements: clean,
                selectedId: null,
                selectedIds: [],
                selectedKeyframe: null,
                playheadTime: 0,
                autoKeyFrom: 0,
                isPlaying: false,
                canvasWidth: width,
                canvasHeight: height,
                totalDuration,
                loop: true,
                canvasBackground: '#ffffff',
                canvasBackgroundImage: undefined,
                useAsClickTag: false,
                clickTagUrl: '',
                clickTagTarget: '_blank',
                artboards: [{ id: 'art-1', label: `${width}x${height}`, width, height, elements: clean }],
                activeArtboardId: 'art-1',
                past: [],
                future: [],
            };
        }),

    loadTemplateState: (template) =>
        set(() => {
            const cleanElements = (template.elements || []).map((el) => ({ ...el, visible: el.visible !== false }));
            const artboards = (template.artboards && template.artboards.length > 0)
                ? template.artboards
                : [{ id: 'art-1', label: `${template.canvasWidth}x${template.canvasHeight}`, width: template.canvasWidth, height: template.canvasHeight, elements: cleanElements }];
            return {
                projectId: null,
                projectName: template.name || 'Untitled Banner',
                elements: cleanElements,
                selectedId: null,
                selectedIds: [],
                selectedKeyframe: null,
                playheadTime: 0,
                autoKeyFrom: 0,
                isPlaying: false,
                previewPaused: false,
                canvasWidth: template.canvasWidth || 300,
                canvasHeight: template.canvasHeight || 250,
                totalDuration: template.totalDuration || 10,
                loop: template.loop ?? true,
                canvasBackground: template.canvasBackground || '#ffffff',
                canvasBackgroundImage: template.canvasBackgroundImage,
                useAsClickTag: template.useAsClickTag ?? false,
                clickTagUrl: template.clickTagUrl || '',
                clickTagTarget: template.clickTagTarget === '_self' ? '_self' : '_blank',
                artboards,
                activeArtboardId: artboards[0]?.id || 'art-1',
                multiArtboardView: false,
                past: [],
                future: [],
                lastSavedAt: null,
                hasUnsavedChanges: false,
                saveError: null,
            };
        }),

    loadProjectState: (project) =>
        set(() => {
            const cleanElements = (project.elements || []).map((el) => ({ ...el, visible: el.visible !== false }));
            const artboards = (project.artboards || []).map((artboard) => ({
                ...artboard,
                elements: (artboard.elements || []).map((el) => ({ ...el, visible: el.visible !== false })),
            }));
            const matchingBoard = artboards.find(
                (artboard) => artboard.width === project.canvasWidth && artboard.height === project.canvasHeight,
            );
            const activeBoard = artboards.find((artboard) => artboard.id === project.activeArtboardId)
                || matchingBoard
                || artboards[0];
            const activeArtboardId = activeBoard?.id || 'art-1';
            const activeElements = activeBoard
                ? (activeBoard === matchingBoard || activeBoard.id === project.activeArtboardId
                    ? cleanElements
                    : activeBoard.elements)
                : cleanElements;
            const activeArtboards = activeBoard
                ? artboards.map((artboard) => (
                    artboard.id === activeArtboardId ? { ...artboard, elements: activeElements } : artboard
                ))
                : [{
                    id: activeArtboardId,
                    label: `${project.canvasWidth}x${project.canvasHeight}`,
                    width: project.canvasWidth,
                    height: project.canvasHeight,
                    elements: activeElements,
                }];
            return {
                projectId: project.id,
                projectName: project.name || 'Untitled Banner',
                elements: activeElements,
                selectedId: null,
                selectedIds: [],
                selectedKeyframe: null,
                playheadTime: 0,
                autoKeyFrom: 0,
                isPlaying: false,
                previewPaused: false,
                canvasWidth: activeBoard?.width || project.canvasWidth || 300,
                canvasHeight: activeBoard?.height || project.canvasHeight || 250,
                totalDuration: project.totalDuration || 10,
                loop: project.loop ?? true,
                canvasBackground: project.canvasBackground || '#ffffff',
                canvasBackgroundImage: project.canvasBackgroundImage,
                useAsClickTag: project.useAsClickTag ?? false,
                clickTagUrl: project.clickTagUrl || '',
                clickTagTarget: project.clickTagTarget === '_self' ? '_self' : '_blank',
                artboards: activeArtboards,
                activeArtboardId,
                multiArtboardView: false,
                past: [],
                future: [],
                lastSavedAt: Date.now(),
                hasUnsavedChanges: false,
                saveError: null,
            };
        }),

    undo: () => set((state) => {
        if (state.past.length === 0) return state;
        const previous = state.past[state.past.length - 1];
        const newPast = state.past.slice(0, -1);
        const restoredIds = new Set(previous.elements.map((el) => el.id));
        return {
            past: newPast,
            future: [snapshot(state), ...state.future],
            elements: previous.elements,
            canvasWidth: previous.canvasWidth,
            canvasHeight: previous.canvasHeight,
            totalDuration: previous.totalDuration,
            loop: previous.loop,
            canvasBackground: previous.canvasBackground,
            canvasBackgroundImage: previous.canvasBackgroundImage,
            useAsClickTag: previous.useAsClickTag,
            clickTagUrl: previous.clickTagUrl,
            clickTagTarget: previous.clickTagTarget,
            artboards: previous.artboards,
            activeArtboardId: previous.activeArtboardId,
            // Keep the current selection if that element still exists after undo
            selectedId: restoredIds.has(state.selectedId ?? '') ? state.selectedId : null,
            selectedIds: keepMultiSelection(state.selectedIds, restoredIds),
            selectedKeyframe: null,
        };
    }),

    redo: () => set((state) => {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        const newFuture = state.future.slice(1);
        const restoredIds = new Set(next.elements.map((el) => el.id));
        return {
            past: [...state.past, snapshot(state)],
            future: newFuture,
            elements: next.elements,
            canvasWidth: next.canvasWidth,
            canvasHeight: next.canvasHeight,
            totalDuration: next.totalDuration,
            loop: next.loop,
            canvasBackground: next.canvasBackground,
            canvasBackgroundImage: next.canvasBackgroundImage,
            useAsClickTag: next.useAsClickTag,
            clickTagUrl: next.clickTagUrl,
            clickTagTarget: next.clickTagTarget,
            artboards: next.artboards,
            activeArtboardId: next.activeArtboardId,
            // Keep the current selection if that element still exists after redo
            selectedId: restoredIds.has(state.selectedId ?? '') ? state.selectedId : null,
            selectedIds: keepMultiSelection(state.selectedIds, restoredIds),
            selectedKeyframe: null,
        };
    }),
}));
