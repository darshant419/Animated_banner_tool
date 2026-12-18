import React from 'react';
import { useDesignStore, CLICK_TAG_NAMES, type CanvasKeyframeUpdates, type DesignElement, type LinkClickTag } from '../../store/designStore';
import { ISI_LIBRARY, findIsiLibraryEntry, getIsiLibraryEntry } from '../../templates/isiLibrary';
import { createDockedPiStrip, isiContentPatch } from '../../templates/isiContent';
import { EASINGS, canSpin, getElementPoseAt } from '../../utils/keyframes';
import { getIsiScrollPlan, isiPlaysPatch } from '../../utils/isiScrollPlan';
import { getAnimationGroupsForTab, animationLabel, isAnimistaLoop } from '../../utils/animations';
import {
    buildClickTagPlanForElements,
    collectIsiTextAnchors,
    collectLinkSources,
    getIsiBulletSpacing,
    getIsiThumbSize,
    splitAtIsiLogoMarker,
    getPiStripStyle,
    isSafeLinkUrl,
    linkKey,
    normalizeLinkUrl,
} from '../../utils/bannerExport';

import {
    ArrowUp, ArrowDown, ChevronsUp, ChevronsDown, Copy, Trash2,
    AlignLeft, AlignCenter, AlignRight,
    Bold, Italic, Underline, Link as LinkIcon, Sparkles, Upload, ExternalLink, RotateCcw, RotateCw,
    Lock, LockOpen, Proportions, Crop, X, Maximize2, Minimize2, ClipboardCopy, Replace,
    Type, Image as ImageIcon, Square, Circle, Minus, Shapes, ScrollText, SeparatorHorizontal, Video, Code2, LayoutTemplate,
} from 'lucide-react';
import { uploadAndSaveAsset } from '../../services/assetService';
import { TEXT_ANIMATIONS } from '../../utils/textAnimations';
import { WEB_FONTS } from '../../utils/webFonts';
import { ShapeStyleSection } from './ShapeStyleSection';
import { ImageEffectsSection } from './ImageEffectsSection';
import { DEFAULT_TEXT_SHADOW, TEXT_SHADOW_PRESETS, getOriginalRatioHeight, isAspectRatioLocked, resizeElementBox } from '../../utils/imageEffects';
import { ShadowControls } from './ShadowControls';
import { SpinControls } from './SpinControls';
import { applyCrop, isCropped } from '../../utils/imageCrop';
import { changePivotKeepingBox, cornerToPivot, getBoxCorner, resizeKeepingCorner } from '../../utils/boxPosition';
import { canSetStart, getExitSegment, layerEndPatch, layerStartPatch } from '../../utils/layerLifetime';
import { buildTrackModel } from '../Timeline/trackModel';
import { openImageCrop } from '../ImageCrop/openImageCrop';
import { openImageLibrary } from '../ImageLibrary/events';
import { AlignControls, MultiSelectionPanel } from './AlignControls';
import { LoopCountControl } from '../Animation/LoopCountControl';
import { IsiRichTextEditor } from '../Common/IsiRichTextEditor';
import {
    Badge, Button, ColorField, Field, Grid, HeaderLink, Hint, IconButton, InlineRow, NumberField, PanelTabs,
    Section, Segmented, SelectField, SliderField, Switch, TextField, ToggleButton, ToggleGroup, fieldBase,
} from './ui';

/**
 * Preset options come straight from the shared Animista catalog, grouped by
 * category, so this panel offers exactly the same ids the Animation Studio
 * does. Keeping a hardcoded list here is what made the two surfaces disagree.
 */
const ENTRANCE_GROUPS = getAnimationGroupsForTab('in');
const EXIT_GROUPS = getAnimationGroupsForTab('out');
const LOOP_GROUPS = getAnimationGroupsForTab('loop');

/**
 * Older elements can still hold a legacy id (`fadeIn`, `zoomOut`, …) that is not
 * in the catalog. Surface it as an extra option so the stored value stays
 * visible and editable instead of silently resetting to "None".
 */
const withCurrentOption = (
    groups: Array<{ label: string; options: Array<{ value: string; label: string }> }>,
    current: string,
): Array<{ label: string; options: Array<{ value: string; label: string }> }> => {
    if (!current || current === 'none') return groups;
    if (groups.some((g) => g.options.some((o) => o.value === current))) return groups;
    return [...groups, { label: 'Current', options: [{ value: current, label: animationLabel(current) }] }];
};

const presetOptions = (groups: Array<{ label: string; options: Array<{ value: string; label: string }> }>) =>
    groups.map((group) => (
        <optgroup key={group.label} label={group.label}>
            {group.options.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
        </optgroup>
    ));

/**
 * Click-tag binding picker, shared by the element link and the ISI sub-links.
 * `auto` lets the exporter hand out the next free `clickTagN`.
 */
const ClickTagSelect: React.FC<{
    label?: string;
    value?: LinkClickTag;
    onChange: (value: LinkClickTag | undefined) => void;
}> = ({ label, value, onChange }) => (
    <SelectField
        label={label}
        value={value || 'auto'}
        onChange={(v) => onChange(v === 'auto' ? undefined : (v as LinkClickTag))}
        title="Which clickTag variable the exported banner uses for this link"
    >
        <option value="auto">Auto (next free)</option>
        {CLICK_TAG_NAMES.map((name) => (
            <option key={name} value={name}>{name}</option>
        ))}
        <option value="none">Direct URL (no click tag)</option>
    </SelectField>
);

const openStudio = (tab: string) => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab } }));

const TYPE_INFO: Record<string, { label: string; icon: React.ReactNode }> = {
    text: { label: 'Text', icon: <Type size={15} /> },
    image: { label: 'Image', icon: <ImageIcon size={15} /> },
    rect: { label: 'Rectangle', icon: <Square size={15} /> },
    circle: { label: 'Circle', icon: <Circle size={15} /> },
    line: { label: 'Line', icon: <Minus size={15} /> },
    shape: { label: 'Shape', icon: <Shapes size={15} /> },
    isiScroll: { label: 'ISI', icon: <ScrollText size={15} /> },
    piStrip: { label: 'PI strip', icon: <SeparatorHorizontal size={15} /> },
    video: { label: 'Video', icon: <Video size={15} /> },
    html: { label: 'HTML', icon: <Code2 size={15} /> },
};

const PIVOTS = [
    { id: '0% 0%', desc: 'Top-left' },
    { id: '50% 0%', desc: 'Top' },
    { id: '100% 0%', desc: 'Top-right' },
    { id: '0% 50%', desc: 'Left' },
    { id: '50% 50%', desc: 'Center' },
    { id: '100% 50%', desc: 'Right' },
    { id: '0% 100%', desc: 'Bottom-left' },
    { id: '50% 100%', desc: 'Bottom' },
    { id: '100% 100%', desc: 'Bottom-right' },
];

const ARTBOARD_SIZES = [
    { label: 'Medium Rectangle', w: 300, h: 250 },
    { label: 'Leaderboard', w: 728, h: 90 },
    { label: 'Wide Skyscraper', w: 160, h: 600 },
    { label: 'Half Page', w: 300, h: 600 },
    { label: 'Billboard', w: 970, h: 250 },
    { label: 'Large Rectangle', w: 336, h: 280 },
    { label: 'Square', w: 250, h: 250 },
    { label: 'Mobile Leaderboard', w: 320, h: 50 },
    { label: 'Mobile Banner', w: 320, h: 100 },
    { label: 'Skyscraper', w: 120, h: 600 },
];

const ISI_FONTS = [
    { value: 'Arial, Helvetica, sans-serif', label: 'Sans Serif (System)' },
    { value: "'Times New Roman', serif", label: 'Times New Roman' },
    { value: "'Courier New', monospace", label: 'Courier New' },
    { value: 'Georgia, serif', label: 'Georgia' },
    { value: 'Verdana, sans-serif', label: 'Verdana' },
    { value: "'Trebuchet MS', sans-serif", label: 'Trebuchet MS' },
    { value: "'Lucida Sans', sans-serif", label: 'Lucida Sans' },
    { value: 'Tahoma, sans-serif', label: 'Tahoma' },
    { value: 'Impact, sans-serif', label: 'Impact' },
    { value: "'Comic Sans MS', cursive", label: 'Comic Sans MS' },
];

const TEXT_FONTS = ['Arial', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Impact', 'Comic Sans MS'];

type Tab = 'design' | 'animate' | 'link';

/** A file picker styled as a button. */
const UploadButton: React.FC<{ label: string; onFile: (file: File) => void }> = ({ label, onFile }) => (
    <label className="h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium bg-overlay/[0.06] text-gray-200 hover:bg-overlay/[0.1] hover:text-gray-50 border border-ui-600 cursor-pointer transition shrink-0">
        <Upload size={13} />
        <span>{label}</span>
        <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFile(file);
                e.target.value = '';
            }}
        />
    </label>
);

/** Four side values (top, right, bottom, left) in one row. */
const SidesField: React.FC<{
    values: Array<number | undefined>;
    placeholders?: string[];
    onChange: (index: number, value: number | undefined) => void;
}> = ({ values, placeholders, onChange }) => (
    <Grid cols={4}>
        {['T', 'R', 'B', 'L'].map((side, i) => (
            <NumberField
                key={side}
                prefix={side}
                aria-label={['Top', 'Right', 'Bottom', 'Left'][i]}
                min={0}
                allowEmpty
                value={values[i]}
                placeholder={placeholders?.[i] ?? 'Auto'}
                onChange={(v) => onChange(i, v)}
            />
        ))}
    </Grid>
);

export const PropertiesPanel: React.FC = () => {
    const {
        elements,
        selectedId,
        selectedIds,
        selectElement,
        selectedKeyframe,
        addElement,
        updateElement,
        updateKeyframe,
        removeKeyframe,
        reorderElement,
        duplicateElement,
        copyElements,
        removeElement,
        canvasWidth,
        canvasHeight,
        canvasBackground,
        canvasBackgroundImage,
        setCanvasBackground,
        setCanvasBackgroundImage,
        artboards,
        activeArtboardId,
        setActiveArtboard,
        removeArtboard,
        addArtboard,
        totalDuration,
        loop,
        setLoop,
        useAsClickTag,
        clickTagUrl,
        clickTagTarget,
        setClickTag,
        projectId,
        autoKeyframe,
        playheadTime,
        isPlaying,
        recordCanvasKeyframe,
    } = useDesignStore();

    const [tab, setTab] = React.useState<Tab>('design');
    const [isiPaddingExpanded, setIsiPaddingExpanded] = React.useState(false);
    const [isiMarginExpanded, setIsiMarginExpanded] = React.useState(false);

    const selectedElement = elements.find(el => el.id === selectedId);

    // Every link on this artboard resolved against clickTag1..3 — exactly the
    // plan the exported banner uses, so the panel can show what will ship.
    const linkPlan = React.useMemo(() => buildClickTagPlanForElements(elements), [elements]);
    // Links that will actually ship, using the exporter's own rules.
    const linkSources = React.useMemo(() => collectLinkSources(elements), [elements]);
    // Banner-level click tag, resolved exactly like the exporter resolves it.
    const bannerClickTagActive = useAsClickTag && isSafeLinkUrl(normalizeLinkUrl(clickTagUrl));
    const bannerClickTagUrl = bannerClickTagActive ? normalizeLinkUrl(clickTagUrl) : '';
    const linkAssignment = (elementId: string, slot: 'box' | 'isiLogo') =>
        linkPlan.byElementSlot[linkKey(elementId, slot)];
    const boxAssignment = selectedElement ? linkAssignment(selectedElement.id, 'box') : undefined;

    // Resolved bullet spacing for the read-out of the ISI bullet controls.
    // Read through the exporter's helper so the numbers shown here are exactly
    // the ones written into the downloaded banner.
    const bulletSpacing = getIsiBulletSpacing(selectedElement ?? {});

    // Resolved box for the standalone PI strip element, read through the
    // exporter's helper so the placeholders match the exported CSS exactly.
    const piStrip = getPiStripStyle(selectedElement ?? {});

    // Anchors inside the selected ISI element's rich text, so each one can be
    // given its own click tag. Parsed by the same function the exporter uses, so
    // the numbering in this list always matches the exported anchors.
    const isiAnchors = selectedElement?.type === 'isiScroll' ? collectIsiTextAnchors(selectedElement.isiText) : [];

    /**
     * Binds one ISI section link to a click tag. `undefined` clears the entry so
     * the exporter falls back to auto-assignment, and an emptied map is removed
     * entirely rather than persisted as `{}`.
     */
    const setIsiAnchorClickTag = (index: number, value: LinkClickTag | undefined) => {
        if (!selectedElement) return;
        const next: Record<number, LinkClickTag> = { ...(selectedElement.isiTextClickTags ?? {}) };
        if (value === undefined) delete next[index];
        else next[index] = value;
        updateElement(selectedElement.id, {
            isiTextClickTags: Object.keys(next).length > 0 ? next : undefined,
        });
    };

    const selectedKf =
        selectedElement && selectedKeyframe && selectedKeyframe.elementId === selectedElement.id
            ? selectedElement.anim?.keyframes.find(k => k.id === selectedKeyframe.keyframeId) || null
            : null;

    // Picking a keyframe diamond on the timeline brings up its values.
    const selectedKfId = selectedKf?.id;
    React.useEffect(() => {
        if (selectedKfId) setTab('animate');
    }, [selectedKfId]);

    // Auto-key with the playhead past the start: the Layout fields show the
    // pose at the playhead and record keyframes there, like a canvas edit.
    const autoKeyLayout = Boolean(
        selectedElement && autoKeyframe && !isPlaying && playheadTime > 0.04
        && selectedElement.type !== 'isiScroll' && selectedElement.type !== 'piStrip',
    );
    const autoPose = autoKeyLayout && selectedElement ? getElementPoseAt(selectedElement, playheadTime, totalDuration) : null;
    const recordPose = (updates: CanvasKeyframeUpdates) => {
        if (selectedElement) recordCanvasKeyframe(selectedElement.id, updates, undefined, { select: false });
    };

    // Updates the selected element.
    const update = (patch: Partial<DesignElement>) => {
        if (selectedElement) updateElement(selectedElement.id, patch);
    };
    const handleChange = (key: keyof DesignElement, value: unknown) => update({ [key]: value } as Partial<DesignElement>);

    // Canonical entrance/exit/loop values, read the same way the Animation Studio
    // reads them so a preset picked in either surface shows up selected in the other.
    // `animation` / `animationDelay` are legacy fallbacks for older elements only.
    // A loop/emphasis preset also lives on `animation` (flagged by `animationLoop`),
    // so it must NOT be surfaced as the entrance value.
    const mainPreset = selectedElement?.animation;
    const isLoopMain = !!mainPreset && mainPreset !== 'none' && (selectedElement?.animationLoop === true || isAnimistaLoop(mainPreset));
    const entranceValue = selectedElement
        ? selectedElement.enterAnimation || (isLoopMain ? undefined : mainPreset) || 'none'
        : 'none';
    const exitValue = selectedElement?.exitAnimation || 'none';
    const loopValue = isLoopMain ? (mainPreset as string) : 'none';
    const entranceGroups = withCurrentOption(ENTRANCE_GROUPS, entranceValue);
    const exitGroups = withCurrentOption(EXIT_GROUPS, exitValue);
    const loopGroups = withCurrentOption(LOOP_GROUPS, loopValue);
    // The "After animation ends" (stay / disappear) choice is only meaningful
    // for an element that plays an ENTRANCE with no EXIT: an exit preset owns
    // the ending, so the plain choice is hidden in that case.
    const hasEntrance = entranceValue !== 'none';
    const hasExit = exitValue !== 'none';

    const uploadTo = async (file: File, apply: (url: string) => void, what: string) => {
        try {
            // Stored in this banner's own image folder.
            const res = await uploadAndSaveAsset(file, undefined, projectId || undefined);
            apply(res.downloadUrl);
        } catch (err) {
            console.error(`Failed to upload ${what}:`, err);
        }
    };

    // 2+ elements selected: alignment / group actions instead of one element's properties.
    if (selectedIds.length >= 2) return <MultiSelectionPanel />;

    /* ============================================================ banner */
    if (!selectedElement) {
        const areaCount = linkSources.length + (bannerClickTagActive ? 1 : 0);
        return (
            <aside data-properties-panel className="w-72 sm:w-80 bg-ui-850 border-l border-ui-600 flex flex-col min-h-0 z-10">
                <header className="px-4 pt-4 pb-3 border-b border-ui-700/70 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded-lg bg-overlay/[0.06] text-gray-300 flex items-center justify-center shrink-0">
                            <LayoutTemplate size={15} />
                        </span>
                        <div className="min-w-0">
                            <h2 className="text-[13px] font-semibold text-gray-50">Banner</h2>
                            <p className="text-[11px] text-gray-500 tabular-nums">{canvasWidth} × {canvasHeight} px · {totalDuration}s{loop ? ' · loops' : ''}</p>
                        </div>
                    </div>
                </header>
                <div className="flex-1 overflow-y-auto overflow-x-hidden">
                    <Section id="banner-background" title="Background">
                        <ColorField label="Color" aria-label="Background color" value={canvasBackground} onChange={setCanvasBackground} />
                        <TextField
                            label="Image"
                            value={canvasBackgroundImage || ''}
                            placeholder="https://…"
                            onChange={(v) => setCanvasBackgroundImage(v || undefined)}
                            trailing={<UploadButton label="Upload" onFile={(f) => uploadTo(f, setCanvasBackgroundImage, 'bg image')} />}
                        />
                    </Section>

                    <Section id="banner-timeline" title="Timeline">
                        <Grid>
                            <NumberField
                                label="Duration"
                                min={0.5}
                                step={0.5}
                                suffix="s"
                                value={totalDuration}
                                onChange={(v) => { if (v !== undefined) useDesignStore.getState().setTotalDuration(v || 1); }}
                            />
                            <Field label="Playback">
                                <Segmented<'loop' | 'once'>
                                    ariaLabel="Playback"
                                    value={loop ? 'loop' : 'once'}
                                    onChange={(v) => setLoop(v === 'loop')}
                                    options={[{ value: 'loop', label: 'Loop' }, { value: 'once', label: 'Once' }]}
                                />
                            </Field>
                        </Grid>
                    </Section>

                    <Section id="banner-sizes" title="Sizes" action={<Badge>{artboards.length}</Badge>}>
                        <div className="space-y-1">
                            {artboards.map((ab) => {
                                const active = activeArtboardId === ab.id;
                                return (
                                    <div
                                        key={ab.id}
                                        className={`group flex items-center h-9 pl-3 pr-1 rounded-lg text-xs transition ${active ? 'bg-red-500/10 text-red-300 ring-1 ring-red-500/40' : 'bg-ui-800 text-gray-300 hover:bg-ui-750'}`}
                                    >
                                        <button className="flex-1 min-w-0 flex items-center gap-2 text-left" onClick={() => setActiveArtboard(ab.id)}>
                                            <span className="font-medium truncate">{ab.label}</span>
                                            {ab.label.replace(/\s/g, '').replace('×', 'x') !== `${ab.width}x${ab.height}` && (
                                                <span className="text-[11px] text-gray-500 tabular-nums">{ab.width}×{ab.height}</span>
                                            )}
                                        </button>
                                        <IconButton onClick={() => removeArtboard(ab.id)} disabled={artboards.length <= 1} title="Remove size">
                                            <X size={13} />
                                        </IconButton>
                                    </div>
                                );
                            })}
                        </div>
                        <SelectField
                            value=""
                            onChange={(v) => {
                                const [w, h] = v.split('x').map(Number);
                                if (w && h) addArtboard(w, h);
                            }}
                            title="Add a common size"
                        >
                            <option value="" disabled>+ Add a common size…</option>
                            {ARTBOARD_SIZES.map((s) => (
                                <option key={`${s.w}x${s.h}`} value={`${s.w}x${s.h}`}>{s.label} · {s.w}×{s.h}</option>
                            ))}
                        </SelectField>
                    </Section>

                    {/* Banner-level click tag — The Brief-style switch + URL + target */}
                    <Section
                        id="banner-click"
                        title="Banner click tag"
                        action={<Switch checked={useAsClickTag} label="Use as click tag" onChange={(c) => setClickTag({ useAsClickTag: c })} />}
                    >
                        <TextField
                            label="Click-through URL"
                            value={clickTagUrl || ''}
                            onChange={(v) => setClickTag({ clickTagUrl: v })}
                            placeholder="https://www.example.com/landing"
                            disabled={!useAsClickTag}
                        />
                        <Field label="Open in">
                            <Segmented<'_blank' | '_self'>
                                ariaLabel="Open URL in"
                                value={clickTagTarget === '_self' ? '_self' : '_blank'}
                                onChange={(v) => setClickTag({ clickTagTarget: v })}
                                options={[{ value: '_blank', label: 'New tab' }, { value: '_self', label: 'Same window' }]}
                            />
                        </Field>
                        <Hint>
                            The whole banner becomes clickable and the export declares{' '}
                            <span className="font-mono text-gray-400">window.clickTag</span>. Element links keep their own click tags.
                        </Hint>
                    </Section>

                    {/* Click tags & links on this size */}
                    <Section id="banner-links" title="Click areas" action={<Badge>{areaCount}</Badge>}>
                        {areaCount === 0 ? (
                            <Hint>
                                Select an element and paste a URL in its <span className="text-gray-300">Link</span> tab to make that
                                part of the banner clickable.
                            </Hint>
                        ) : (
                            <ul className="space-y-1.5">
                                {bannerClickTagActive && (
                                    <li className="px-3 py-2 rounded-lg bg-ui-800">
                                        <span className="flex items-center gap-1.5">
                                            <LinkIcon size={11} className="text-emerald-400 shrink-0" />
                                            <span className="text-[12px] text-gray-100 truncate">Whole banner</span>
                                            <span className="ml-auto"><Badge>banner</Badge></span>
                                        </span>
                                        <span className="block text-[11px] text-gray-400 truncate mt-0.5" title={bannerClickTagUrl}>{bannerClickTagUrl}</span>
                                        <span className="block text-[10px] text-gray-500 mt-0.5 font-mono">
                                            window.clickTag · {clickTagTarget === '_self' ? 'same window' : 'new tab'}
                                        </span>
                                    </li>
                                )}
                                {linkSources.map((source) => {
                                    const owner = elements.find((el) => el.id === source.elementId);
                                    const assignment = linkPlan.byElementSlot[linkKey(source.elementId, source.slot, source.index)];
                                    const slotLabel = source.slot === 'box'
                                        ? 'element'
                                        : source.slot === 'isiLogo' ? 'ISI logo' : 'ISI link';
                                    return (
                                        <li key={linkKey(source.elementId, source.slot, source.index)}>
                                            <button
                                                onClick={() => selectElement(source.elementId)}
                                                className="w-full text-left px-3 py-2 rounded-lg bg-ui-800 hover:bg-ui-750 ring-1 ring-transparent hover:ring-red-500/40 transition"
                                                title="Select this area on the canvas"
                                            >
                                                <span className="flex items-center gap-1.5">
                                                    <LinkIcon size={11} className="text-emerald-400 shrink-0" />
                                                    <span className="text-[12px] text-gray-100 truncate">
                                                        {owner?.name || (owner ? owner.type : source.elementId)}
                                                    </span>
                                                    <span className="ml-auto"><Badge>{slotLabel}</Badge></span>
                                                </span>
                                                <span className="block text-[11px] text-gray-400 truncate mt-0.5" title={source.url}>{source.url}</span>
                                                <span className="block text-[10px] mt-0.5">
                                                    {assignment?.name
                                                        ? <span className="text-emerald-400 font-mono">window.{assignment.name}</span>
                                                        : <span className="text-gray-500">direct href</span>}
                                                    <span className="text-gray-500"> · {source.target === '_self' ? 'same window' : 'new tab'}</span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                        <Hint>
                            The export declares <span className="font-mono text-gray-400">var clickTag1…3</span> and puts a transparent
                            link over every area above, the standard setup for ad platforms.
                        </Hint>
                    </Section>
                </div>
            </aside>
        );
    }

    /* =========================================================== element */
    const el = selectedElement;
    const info = TYPE_INFO[el.type] || { label: el.type, icon: <Shapes size={15} /> };
    const defaultName = `${info.label} ${el.id.slice(-4)}`;
    const isText = el.type === 'text';
    const isImage = el.type === 'image';
    const isIsi = el.type === 'isiScroll';
    // ISI auto-scroll: number of passes (0 = forever) and where it rests after the last.
    const isiPlan = getIsiScrollPlan(el);
    const isPi = el.type === 'piStrip';
    const hasLink = Boolean(el.linkUrl) || (isIsi && (Boolean(el.isiLogoLink) || isiAnchors.length > 0));
    const hasMotion = hasEntrance || hasExit || isLoopMain || Boolean(el.anim?.keyframes?.length) || Boolean(el.textAnimation) || Boolean(el.spin);
    // Figma-style X / Y: the box's top-left corner (at the playhead pose while auto-key is on).
    const boxCorner = getBoxCorner(el, autoPose ?? undefined);

    /* ----------------------------------------------------- design tab */
    const designTab = (
        <>
            <Section id="arrange" title="Arrange">
                <AlignControls count={1} />
                <div className="flex items-center gap-1">
                    <span className="text-[11px] text-gray-400 mr-auto">Layer order</span>
                    <IconButton onClick={() => reorderElement(el.id, 'top')} title="Bring to front"><ChevronsUp size={15} /></IconButton>
                    <IconButton onClick={() => reorderElement(el.id, 'up')} title="Bring forward"><ArrowUp size={15} /></IconButton>
                    <IconButton onClick={() => reorderElement(el.id, 'down')} title="Send backward"><ArrowDown size={15} /></IconButton>
                    <IconButton onClick={() => reorderElement(el.id, 'bottom')} title="Send to back"><ChevronsDown size={15} /></IconButton>
                </div>
            </Section>

            <Section id="layout" title="Layout">
                {/* X / Y are the box's top-left corner, as in Figma; the store keeps the pivot. */}
                <Grid>
                    <NumberField
                        prefix="X"
                        title="Left edge, measured from the artboard's left (same as Figma's X)"
                        value={boxCorner.x}
                        onChange={(v) => {
                            if (v === undefined) return;
                            const x = cornerToPivot(el, 'x', v, autoPose?.rotation);
                            if (autoPose) recordPose({ x });
                            else handleChange('x', x);
                        }}
                    />
                    <NumberField
                        prefix="Y"
                        title="Top edge, measured from the artboard's top (same as Figma's Y)"
                        value={boxCorner.y}
                        onChange={(v) => {
                            if (v === undefined) return;
                            const y = cornerToPivot(el, 'y', v, autoPose?.rotation);
                            if (autoPose) recordPose({ y });
                            else handleChange('y', y);
                        }}
                    />
                </Grid>
                {autoPose && (
                    <Hint tone="warn">Auto-key: X, Y and Rotation record a keyframe at {playheadTime.toFixed(2)}s.</Hint>
                )}
                <div className={`grid gap-2 items-center ${isImage ? 'grid-cols-[1fr_auto_1fr]' : 'grid-cols-2'}`}>
                    <NumberField
                        prefix="W"
                        aria-label="Width"
                        min={1}
                        value={Math.round((el.width || 0) * 100) / 100}
                        onChange={(v) => v !== undefined && update(resizeKeepingCorner(el, resizeElementBox(el, 'width', v)))}
                    />
                    {isImage && (() => {
                        const locked = isAspectRatioLocked(el);
                        return (
                            <button
                                type="button"
                                onClick={() => handleChange('lockAspectRatio', !locked)}
                                aria-pressed={locked}
                                aria-label="Lock proportions"
                                title={locked
                                    ? 'Proportions locked: width and height change together. Hold Shift on a corner handle to stretch freely. Click to unlock.'
                                    : 'Proportions unlocked: width and height change separately. Click to lock.'}
                                className={`h-8 w-7 flex items-center justify-center rounded-lg transition ${locked
                                    ? 'text-red-400 bg-red-500/10'
                                    : 'text-gray-500 hover:text-gray-200 hover:bg-overlay/[0.07]'}`}
                            >
                                {locked ? <Lock size={13} /> : <LockOpen size={13} />}
                            </button>
                        );
                    })()}
                    <NumberField
                        prefix="H"
                        aria-label="Height"
                        min={1}
                        value={Math.round((el.height || 0) * 100) / 100}
                        onChange={(v) => v !== undefined && update(resizeKeepingCorner(el, resizeElementBox(el, 'height', v)))}
                    />
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
                    <NumberField
                        label="Rotation"
                        prefix="↻"
                        suffix="°"
                        value={Math.round(autoPose ? autoPose.rotation : el.rotation || 0)}
                        onChange={(v) => v !== undefined && (autoPose ? recordPose({ rotation: v }) : handleChange('rotation', v))}
                    />
                    {/* Rotation centre / transform origin: pivot for spin & rotate animations */}
                    <Field label="Pivot" hint="Pivot point for rotation, scale and spin animations">
                        <div className="grid grid-cols-3 gap-[3px] p-[3px] rounded-lg bg-ui-800 border border-ui-600 w-[50px] h-8 box-content -my-px">
                            {PIVOTS.map((pos) => {
                                const active = (el.transformOrigin || '50% 50%') === pos.id;
                                return (
                                    <button
                                        key={pos.id}
                                        type="button"
                                        onClick={() => update(changePivotKeepingBox(el, pos.id))}
                                        title={`Pivot: ${pos.desc}`}
                                        aria-label={`Pivot ${pos.desc}`}
                                        aria-pressed={active}
                                        className="flex items-center justify-center"
                                    >
                                        <span className={`block rounded-full transition ${active ? 'w-2 h-2 bg-red-500' : 'w-1 h-1 bg-gray-500 hover:bg-gray-200'}`} />
                                    </button>
                                );
                            })}
                        </div>
                    </Field>
                </div>
                {autoPose && (
                    <div data-autokey-spin className="flex items-center gap-2">
                        <span className="text-[11px] text-gray-400 mr-auto" title="One full turn, ending at the playhead (starts where the shaded stretch on the timeline starts)">
                            Spin one turn
                        </span>
                        <Button
                            onClick={() => recordPose({ rotation: Math.round(autoPose.rotation) + 360 })}
                            icon={<RotateCw size={12} />}
                            title="Spin clockwise one full turn, ending at the playhead"
                            data-spin-turn="cw"
                        >
                            360°
                        </Button>
                        <Button
                            onClick={() => recordPose({ rotation: Math.round(autoPose.rotation) - 360 })}
                            icon={<RotateCcw size={12} />}
                            title="Spin anti-clockwise one full turn, ending at the playhead"
                            data-spin-turn="ccw"
                        >
                            360°
                        </Button>
                    </div>
                )}
            </Section>

            {isImage && el.src && (
                <Section id="image" title="Image">
                    <div className="grid grid-cols-2 gap-2">
                        <Button
                            data-crop-button
                            icon={<Crop size={13} />}
                            onClick={() => openImageCrop(el.id)}
                            title="Crop the image (or double-click it on the canvas)"
                            className={isCropped(el) ? '' : 'col-span-2'}
                        >
                            {isCropped(el) ? 'Edit crop' : 'Crop image'}
                        </Button>
                        {isCropped(el) && (
                            <Button icon={<X size={13} />} onClick={() => update(applyCrop(el, undefined))} title="Show the whole image again">
                                Remove crop
                            </Button>
                        )}
                    </div>
                    <Button
                        className="w-full"
                        icon={<Replace size={13} />}
                        onClick={() => openImageLibrary(el.id)}
                        title="Swap this picture for one from the image library (keeps the layer's place, size and animations)"
                        data-replace-from-library
                    >
                        Replace from library
                    </Button>
                    {(() => {
                        const originalHeight = getOriginalRatioHeight(el);
                        if (originalHeight === null || Math.abs(originalHeight - (el.height || 0)) < 0.5) return null;
                        return (
                            <Button
                                className="w-full"
                                icon={<Proportions size={13} />}
                                onClick={() => update(resizeKeepingCorner(el, { height: originalHeight }))}
                                title="Keep the width and fix the height so the image is no longer stretched"
                            >
                                Restore original proportions
                            </Button>
                        );
                    })()}
                    <Button
                        variant="ghost"
                        className="w-full"
                        icon={<RotateCcw size={13} />}
                        onClick={() => {
                            const img = new Image();
                            img.onload = () => {
                                const nw = img.naturalWidth || img.width;
                                const nh = img.naturalHeight || img.height;
                                if (nw && nh) update({ width: nw, height: nh, naturalWidth: nw, naturalHeight: nh, crop: undefined });
                            };
                            img.src = el.src!;
                        }}
                        title="Reset the image to its original pixel size (and remove any crop)"
                    >
                        Reset to original size
                    </Button>
                </Section>
            )}

            {/* Image opacity / blur / shadow */}
            <ImageEffectsSection element={el} onChange={update} />

            {isText && (
                <>
                    <Section id="text" title="Text">
                        <textarea
                            value={el.text || ''}
                            onChange={(e) => update({ text: e.target.value, richText: undefined })}
                            aria-label="Text content"
                            rows={3}
                            className={`${fieldBase} h-auto min-h-[64px] px-2.5 py-2 leading-relaxed resize-y`}
                        />
                        <SelectField label="Font" value={el.fontFamily || 'Arial'} onChange={(v) => handleChange('fontFamily', v)}>
                            {TEXT_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                            <optgroup label="Web Fonts">
                                {WEB_FONTS.map((f) => (
                                    <option key={f.family} value={f.value} style={{ fontFamily: f.value }}>{f.family}</option>
                                ))}
                            </optgroup>
                        </SelectField>
                        <Grid>
                            <NumberField label="Size" min={1} suffix="px" value={el.fontSize || 20} onChange={(v) => v !== undefined && handleChange('fontSize', v)} />
                            <ColorField label="Color" aria-label="Text color" value={el.fill || '#000000'} onChange={(v) => handleChange('fill', v)} />
                        </Grid>
                        <div className="grid grid-cols-[auto_1fr] gap-2">
                            <ToggleGroup>
                                <ToggleButton active={el.fontWeight === 'bold'} title="Bold" onClick={() => handleChange('fontWeight', el.fontWeight === 'bold' ? 'normal' : 'bold')}>
                                    <Bold size={14} />
                                </ToggleButton>
                                <ToggleButton active={el.fontStyle === 'italic'} title="Italic" onClick={() => handleChange('fontStyle', el.fontStyle === 'italic' ? 'normal' : 'italic')}>
                                    <Italic size={14} />
                                </ToggleButton>
                                <ToggleButton active={el.textDecoration === 'underline'} title="Underline" onClick={() => handleChange('textDecoration', el.textDecoration === 'underline' ? 'none' : 'underline')}>
                                    <Underline size={14} />
                                </ToggleButton>
                            </ToggleGroup>
                            <Segmented<'left' | 'center' | 'right'>
                                ariaLabel="Text alignment"
                                value={(el.textAlign as 'left' | 'center' | 'right') || 'left'}
                                onChange={(v) => handleChange('textAlign', v)}
                                options={[
                                    { value: 'left', icon: <AlignLeft size={14} />, title: 'Align left' },
                                    { value: 'center', icon: <AlignCenter size={14} />, title: 'Align center' },
                                    { value: 'right', icon: <AlignRight size={14} />, title: 'Align right' },
                                ]}
                            />
                        </div>
                        <Grid>
                            <NumberField label="Letter spacing" step={0.5} suffix="px" value={el.letterSpacing || 0} onChange={(v) => handleChange('letterSpacing', v ?? 0)} />
                            <NumberField label="Line height" step={0.1} min={0.1} value={el.lineHeight || 1.2} onChange={(v) => v !== undefined && handleChange('lineHeight', v)} />
                        </Grid>
                    </Section>

                    <Section id="text-appearance" title="Appearance">
                        <SliderField label="Opacity" value={el.opacity ?? 100} min={0} max={100} unit="%" onChange={(v) => handleChange('opacity', v)} />
                        <Grid>
                            <ColorField label="Outline" aria-label="Outline color" value={el.stroke || '#000000'} onChange={(v) => handleChange('stroke', v)} />
                            <NumberField label="Outline width" min={0} suffix="px" value={el.strokeWidth || 0} onChange={(v) => handleChange('strokeWidth', v ?? 0)} />
                        </Grid>
                        <div data-text-shadow>
                            <ShadowControls
                                element={el}
                                onChange={update}
                                switchLabel="Text shadow"
                                defaults={DEFAULT_TEXT_SHADOW}
                                presets={TEXT_SHADOW_PRESETS}
                            />
                        </div>
                    </Section>
                </>
            )}

            {/* Rect / circle fill (solid or gradient), line styling, shape colour */}
            <ShapeStyleSection element={el} onChange={update} />

            {/* Standalone PI strip element: its own layer, its own z-order. */}
            {isPi && (
                <Section
                    id="pi-strip"
                    title="PI strip"
                    action={el.dockedIsiId ? <Badge tone="ok">Pinned in ISI</Badge> : <Badge>Own layer</Badge>}
                >
                    <TextField label="Text" value={el.text || ''} onChange={(v) => handleChange('text', v)} placeholder="Prescribing Information" />
                    <Grid>
                        <TextField label="Before link" value={el.piPrefix || ''} onChange={(v) => handleChange('piPrefix', v || undefined)} placeholder="Please see Full " />
                        <TextField label="After link" value={el.piSuffix || ''} onChange={(v) => handleChange('piSuffix', v || undefined)} placeholder=", including…" />
                    </Grid>
                    <InlineRow label="Underline link">
                        <Switch checked={el.piUnderline !== false} label="Underline link" onChange={(c) => handleChange('piUnderline', c ? undefined : false)} />
                    </InlineRow>
                    <Grid>
                        <ColorField label="Bar" aria-label="Bar background" value={el.piBackground || '#E8FFF9'} onChange={(v) => handleChange('piBackground', v)} />
                        <ColorField label="Text color" value={el.fill || '#000000'} onChange={(v) => handleChange('fill', v)} />
                    </Grid>
                    <div className="grid grid-cols-[90px_1fr] gap-2">
                        <NumberField label="Size" min={1} suffix="px" value={el.fontSize || 10} onChange={(v) => v !== undefined && handleChange('fontSize', v)} />
                        <Field label="Align">
                            <Segmented<'left' | 'center' | 'right'>
                                ariaLabel="Strip text alignment"
                                value={(el.piAlign as 'left' | 'center' | 'right') || 'left'}
                                onChange={(v) => handleChange('piAlign', v)}
                                options={[
                                    { value: 'left', icon: <AlignLeft size={14} />, title: 'Left' },
                                    { value: 'center', icon: <AlignCenter size={14} />, title: 'Center' },
                                    { value: 'right', icon: <AlignRight size={14} />, title: 'Right' },
                                ]}
                            />
                        </Field>
                    </div>
                    <Field label="Padding">
                        <SidesField
                            values={[el.piPaddingTop, el.piPaddingRight, el.piPaddingBottom, el.piPaddingLeft]}
                            placeholders={[piStrip.paddingTop, piStrip.paddingRight, piStrip.paddingBottom, piStrip.paddingLeft].map(String)}
                            onChange={(i, v) => handleChange((['piPaddingTop', 'piPaddingRight', 'piPaddingBottom', 'piPaddingLeft'] as const)[i], v)}
                        />
                    </Field>
                    {/* Dock to ISI: pins this strip end-to-end across the top
                        of the chosen tray; the ISI body scrolls beneath it. */}
                    <SelectField label="Pin inside ISI tray" value={el.dockedIsiId || ''} onChange={(v) => handleChange('dockedIsiId', v || undefined)}>
                        <option value="">Not pinned (own layer)</option>
                        {elements.filter((t) => t.type === 'isiScroll' && t.visible !== false).map((t) => (
                            <option key={t.id} value={t.id}>
                                {t.name || `ISI ${t.id.slice(-4)}`} ({t.width || 300}×{t.height || 200})
                            </option>
                        ))}
                    </SelectField>
                    <Hint tone={el.dockedIsiId ? 'ok' : 'muted'}>
                        {el.dockedIsiId
                            ? 'Spans the tray’s full width and stays fixed while the ISI text scrolls underneath; its canvas position is ignored.'
                            : 'An ordinary layer: drag it, resize it, or reorder it in Layers. Its link is set in the Link tab.'}
                    </Hint>
                </Section>
            )}

            {el.type === 'html' && (
                <Section id="html" title="HTML">
                    <textarea
                        value={el.htmlContent || ''}
                        onChange={(e) => handleChange('htmlContent', e.target.value)}
                        rows={10}
                        aria-label="HTML code"
                        className={`${fieldBase} h-auto px-2.5 py-2 font-mono resize-y`}
                        placeholder="<div>Your HTML here...</div>"
                    />
                </Section>
            )}

            {isIsi && (
                <>
                    <Section id="isi-text" title="ISI text">
                        <SelectField
                            label="ISI content"
                            title="Fills the tray with a brand's ISI copy and its look (colours, scrollbar, logo, link click tags). Size and scroll timing stay."
                            value={findIsiLibraryEntry(el)?.id || 'custom'}
                            onChange={(id) => {
                                const entry = getIsiLibraryEntry(id);
                                if (!entry) return;
                                update(isiContentPatch(entry));
                                // The brand's PI bar: restyle the pinned one, or pin a new one.
                                if (entry.piStrip) {
                                    const docked = elements.find((t) => t.type === 'piStrip' && t.dockedIsiId === el.id);
                                    if (docked) updateElement(docked.id, entry.piStrip);
                                    else {
                                        const strip = createDockedPiStrip(entry, el, el.id + '-pi');
                                        if (strip) {
                                            addElement(strip);
                                            selectElement(el.id);
                                        }
                                    }
                                }
                            }}
                        >
                            {!findIsiLibraryEntry(el) && <option value="custom">Custom (edited copy)</option>}
                            {ISI_LIBRARY.map((entry) => (
                                <option key={entry.id} value={entry.id}>{entry.name}</option>
                            ))}
                        </SelectField>
                        <IsiRichTextEditor
                            value={el.isiText || ''}
                            onChange={(html) => handleChange('isiText', html)}
                            minHeight={180}
                            maxHeight={360}
                        />
                        <Hint>The Prescribing Information strip is its own layer (Insert → PI Strip). Links inside the text get their click tags in the Link tab.</Hint>
                    </Section>

                    <Section
                        id="isi-scroll"
                        title="Auto scroll"
                        action={<Switch checked={el.isiAutoStart !== false} label="Auto ISI scroll" onChange={(c) => handleChange('isiAutoStart', c)} />}
                    >
                        <Grid cols={3}>
                            <NumberField
                                label="Start at"
                                title="Seconds the ISI tray waits (holding at the top) before the auto-scroll begins. Measured on the ISI tray's own clock — independent of the banner animation."
                                min={0}
                                step={0.1}
                                suffix="s"
                                value={el.isiStartDelay || 0}
                                onChange={(v) => handleChange('isiStartDelay', Math.max(0, v ?? 0))}
                            />
                            <NumberField
                                label="Scroll for"
                                title="How long (seconds) the ISI content takes to scroll top→bottom (ISI tray's own timeline)"
                                min={1}
                                step={1}
                                suffix="s"
                                value={el.isiScrollDuration || 60}
                                onChange={(v) => handleChange('isiScrollDuration', Math.max(1, v || 60))}
                            />
                            <NumberField
                                label="Hold"
                                title={isiPlan.plays === 1 && isiPlan.ending === 'stay'
                                    ? 'Not used: the ISI scrolls once and stays at the end'
                                    : 'Seconds the ISI tray holds at the bottom before it goes back to the top'}
                                min={0}
                                step={0.5}
                                suffix="s"
                                disabled={isiPlan.plays === 1 && isiPlan.ending === 'stay'}
                                value={el.isiHoldDuration ?? 3}
                                onChange={(v) => handleChange('isiHoldDuration', Math.max(0, v ?? 0))}
                            />
                        </Grid>
                        <Field label="Scroll passes">
                            <div data-isi-plays>
                                <LoopCountControl
                                    value={isiPlan.plays || undefined}
                                    onChange={(n) => update(isiPlaysPatch(el, n))}
                                    accent="#ef4444"
                                    describe={(n) => n === 0
                                        ? 'Scrolls, holds, goes back to the top and scrolls again, forever'
                                        : `Scrolls ${n} time${n === 1 ? '' : 's'}, then stops`}
                                />
                            </div>
                        </Field>
                        {isiPlan.plays > 0 && (
                            <Field label="After the last pass">
                                <Segmented<'top' | 'stay'>
                                    ariaLabel="After the last ISI pass"
                                    value={isiPlan.ending}
                                    onChange={(v) => handleChange('isiScrollEnd', v)}
                                    options={[
                                        { value: 'top', label: 'Back to top', data: { 'isi-end': 'top' } },
                                        { value: 'stay', label: 'Stay at end', data: { 'isi-end': 'stay' } },
                                    ]}
                                />
                            </Field>
                        )}
                        <Hint>
                            {isiPlan.plays > 0 && 'Press Play to watch it again. '}
                            Runs on the tray’s own clock; hovering pauses it, in preview and in the export.
                        </Hint>
                    </Section>

                    <Section id="isi-type" title="ISI typography">
                        <SelectField label="Font" value={el.isiFontFamily || 'Arial, Helvetica, sans-serif'} onChange={(v) => handleChange('isiFontFamily', v)}>
                            {ISI_FONTS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                            <optgroup label="Web Fonts">
                                {WEB_FONTS.map((f) => (
                                    <option key={f.family} value={f.value} style={{ fontFamily: f.value }}>{f.family}</option>
                                ))}
                            </optgroup>
                        </SelectField>
                        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
                            <NumberField label="Size" min={6} suffix="px" value={el.fontSize || 12} onChange={(v) => v !== undefined && handleChange('fontSize', v)} />
                            <ColorField label="Color" aria-label="ISI font color" value={el.fill || '#000000'} onChange={(v) => handleChange('fill', v)} />
                            <ToggleGroup>
                                <ToggleButton active={el.isiFontWeight === 'bold'} title="Bold" onClick={() => handleChange('isiFontWeight', el.isiFontWeight === 'bold' ? 'normal' : 'bold')}>
                                    <Bold size={14} />
                                </ToggleButton>
                                <ToggleButton active={el.isiFontStyle === 'italic'} title="Italic" onClick={() => handleChange('isiFontStyle', el.isiFontStyle === 'italic' ? 'normal' : 'italic')}>
                                    <Italic size={14} />
                                </ToggleButton>
                            </ToggleGroup>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] text-gray-400">Copy colours</span>
                            <HeaderLink
                                onClick={() => update({ isiHeadingColor: undefined, isiTextColor: undefined, isiBulletColor: undefined, isiLinkColor: undefined })}
                                title="Back to the standard ISI colours"
                            >
                                Reset
                            </HeaderLink>
                        </div>
                        <Grid>
                            <ColorField label="Headings" aria-label="ISI heading color" value={el.isiHeadingColor || '#006937'} onChange={(v) => handleChange('isiHeadingColor', v)} />
                            <ColorField label="Body text" aria-label="ISI body text color" value={el.isiTextColor || '#000000'} onChange={(v) => handleChange('isiTextColor', v)} />
                            <ColorField label="Bullets" aria-label="ISI bullet color" value={el.isiBulletColor || '#61AE99'} onChange={(v) => handleChange('isiBulletColor', v)} />
                            <ColorField label="Links" aria-label="ISI link color" value={el.isiLinkColor || '#000000'} onChange={(v) => handleChange('isiLinkColor', v)} />
                        </Grid>
                        <Grid>
                            <NumberField
                                label="Line height"
                                title="Line height of the whole ISI (× font size). Leave empty for the standard 14px lines. Single paragraphs can be changed in the ISI text toolbar."
                                step={0.1}
                                min={0.5}
                                max={4}
                                allowEmpty
                                placeholder="Auto"
                                value={el.isiLineHeight}
                                onChange={(v) => handleChange('isiLineHeight', v)}
                            />
                            <NumberField label="Letter spacing" step={0.1} suffix="px" value={el.isiLetterSpacing || 0} onChange={(v) => handleChange('isiLetterSpacing', v ?? 0)} />
                        </Grid>
                        {/* Bullet list spacing. Exported by the same helper that styles
                            the canvas overlay, so the preview and the banner match. */}
                        <div className="flex items-center justify-between pt-1">
                            <span className="text-[11px] text-gray-400">Bullets</span>
                            <HeaderLink
                                onClick={() => update({ isiBulletSpacing: undefined, isiBulletIndent: undefined, isiBulletGap: undefined })}
                                title="Reset bullet spacing to the default"
                            >
                                Reset
                            </HeaderLink>
                        </div>
                        <Grid cols={3}>
                            <NumberField label="Gap" title="Vertical gap between bullet items" min={0} allowEmpty value={bulletSpacing.spacing} onChange={(v) => handleChange('isiBulletSpacing', v)} />
                            <NumberField label="Indent" title="Left indent of the bullet list" min={0} allowEmpty value={bulletSpacing.indent} onChange={(v) => handleChange('isiBulletIndent', v)} />
                            <NumberField label="Bullet gap" title="Gap between the bullet glyph and the text" min={0} allowEmpty value={bulletSpacing.gap} onChange={(v) => handleChange('isiBulletGap', v)} />
                        </Grid>
                    </Section>

                    <Section id="isi-box" title="Box & scrollbar" defaultOpen={false}>
                        <ColorField label="Background" aria-label="ISI background" value={el.isiBackgroundColor || '#ffffff'} onChange={(v) => handleChange('isiBackgroundColor', v)} />
                        <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                            <NumberField label="Padding" min={0} suffix="px" value={el.isiPadding ?? 10} onChange={(v) => handleChange('isiPadding', v ?? 0)} />
                            <IconButton onClick={() => setIsiPaddingExpanded(!isiPaddingExpanded)} title={isiPaddingExpanded ? 'Same padding on all sides' : 'Padding per side'} active={isiPaddingExpanded}>
                                {isiPaddingExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                            </IconButton>
                        </div>
                        {isiPaddingExpanded && (
                            <SidesField
                                values={[el.isiPaddingTop, el.isiPaddingRight, el.isiPaddingBottom, el.isiPaddingLeft]}
                                onChange={(i, v) => handleChange((['isiPaddingTop', 'isiPaddingRight', 'isiPaddingBottom', 'isiPaddingLeft'] as const)[i], v)}
                            />
                        )}
                        <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                            <NumberField label="Margin" min={0} suffix="px" value={el.isiMargin ?? 0} onChange={(v) => handleChange('isiMargin', v ?? 0)} />
                            <IconButton onClick={() => setIsiMarginExpanded(!isiMarginExpanded)} title={isiMarginExpanded ? 'Same margin on all sides' : 'Margin per side'} active={isiMarginExpanded}>
                                {isiMarginExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                            </IconButton>
                        </div>
                        {isiMarginExpanded && (
                            <SidesField
                                values={[el.isiMarginTop, el.isiMarginRight, el.isiMarginBottom, el.isiMarginLeft]}
                                onChange={(i, v) => handleChange((['isiMarginTop', 'isiMarginRight', 'isiMarginBottom', 'isiMarginLeft'] as const)[i], v)}
                            />
                        )}
                        <div className="pt-1 text-[11px] text-gray-400">Scrollbar</div>
                        <Grid>
                            {/* isiScrollbarColor paints the track, isiScrollbarTrackColor the thumb (names kept for saved banners). */}
                            <ColorField label="Track" aria-label="Scrollbar color" value={el.isiScrollbarColor || '#006937'} onChange={(v) => handleChange('isiScrollbarColor', v)} />
                            <ColorField label="Thumb" aria-label="Scrollbar thumb color" value={el.isiScrollbarTrackColor || '#f2f2f2'} onChange={(v) => handleChange('isiScrollbarTrackColor', v)} />
                        </Grid>
                        <Grid>
                            <NumberField label="Thumb width" title="Width of the draggable thumb" min={1} suffix="px" value={getIsiThumbSize(el).width} onChange={(v) => handleChange('isiScrollbarThumbWidth', v)} />
                            <NumberField label="Thumb height" title="Height of the draggable thumb" min={1} suffix="px" value={getIsiThumbSize(el).height} onChange={(v) => handleChange('isiScrollbarThumbHeight', v)} />
                        </Grid>
                        <Grid cols={3}>
                            <NumberField label="Height" title="Scrollbar height as a percent of the content body" min={1} max={100} suffix="%" value={el.isiScrollbarHeight ?? 66} onChange={(v) => handleChange('isiScrollbarHeight', v ?? 66)} />
                            <NumberField label="Width" title="Scrollbar width in pixels" min={1} suffix="px" value={el.isiScrollbarWidth ?? 8} onChange={(v) => handleChange('isiScrollbarWidth', v ?? 8)} />
                            <NumberField label="Padding" title="Padding inside the scrollbar track" min={0} suffix="px" value={el.isiScrollbarPadding ?? 0} onChange={(v) => handleChange('isiScrollbarPadding', v ?? 0)} />
                        </Grid>
                        <Grid>
                            <NumberField label="Offset top" title="Offset the scrollbar from the top (defaults to 5px)" suffix="px" value={el.isiScrollbarMarginTop ?? 5} onChange={(v) => handleChange('isiScrollbarMarginTop', v ?? 5)} />
                            <NumberField label="Offset right" title="Offset the scrollbar from the right edge" suffix="px" value={el.isiScrollbarMarginRight ?? 3} onChange={(v) => handleChange('isiScrollbarMarginRight', v ?? 3)} />
                        </Grid>
                    </Section>

                    <Section id="isi-logo" title="Logo" defaultOpen={Boolean(el.isiLogoSrc)}>
                        <TextField
                            value={el.isiLogoSrc || ''}
                            onChange={(v) => handleChange('isiLogoSrc', v)}
                            placeholder="https://… or upload"
                            trailing={<UploadButton label="Upload" onFile={(f) => uploadTo(f, (url) => handleChange('isiLogoSrc', url), 'ISI logo')} />}
                        />
                        {el.isiLogoSrc && (
                            <div className="relative rounded-lg bg-ui-800 border border-ui-600 p-2 flex items-center justify-center">
                                <img src={el.isiLogoSrc} alt="Logo preview" className="max-h-12 object-contain" />
                                <button
                                    type="button"
                                    onClick={() => handleChange('isiLogoSrc', '')}
                                    title="Remove logo"
                                    aria-label="Remove logo"
                                    className="absolute top-1 right-1 w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:text-white hover:bg-red-500/30 transition"
                                >
                                    <Trash2 size={12} />
                                </button>
                            </div>
                        )}
                        <Grid>
                            <NumberField label="Width" title="Logo width in pixels" min={1} suffix="px" value={el.isiLogoWidth || 187} onChange={(v) => v !== undefined && handleChange('isiLogoWidth', v)} />
                            <Field label="Position">
                                <Segmented<'top' | 'bottom'>
                                    ariaLabel="Logo position"
                                    value={el.isiLogoPosition === 'top' ? 'top' : 'bottom'}
                                    onChange={(v) => handleChange('isiLogoPosition', v)}
                                    options={[{ value: 'top', label: 'Top' }, { value: 'bottom', label: 'Bottom' }]}
                                />
                            </Field>
                        </Grid>
                        {splitAtIsiLogoMarker(el.isiText || '') && (
                            <Hint>This ISI text marks its own spot for the logo (above the copyright lines), so Top / Bottom is not used.</Hint>
                        )}
                    </Section>
                </>
            )}
        </>
    );

    /* ---------------------------------------------------- animate tab */
    const animateTab = (
        <>
            {(() => {
                // When the layer is on screen: the same ends as its bar on the timeline.
                const life = buildTrackModel(el, totalDuration);
                const startEditable = canSetStart(el);
                const exitTimed = Boolean(getExitSegment(el, totalDuration));
                const trimmed = (startEditable && (el.showAt ?? 0) > 0) || (el.hideAt ?? 0) > 0;
                return (
                    <Section
                        id="on-screen"
                        title="On screen"
                        action={trimmed ? (
                            <HeaderLink
                                onClick={() => update({ showAt: undefined, hideAt: undefined })}
                                icon={<RotateCcw size={11} />}
                                title="Show this layer for the whole banner again"
                            >
                                Whole banner
                            </HeaderLink>
                        ) : undefined}
                    >
                        <Grid>
                            <NumberField
                                label="From"
                                data-field="on-screen-from"
                                step={0.1}
                                min={0}
                                suffix="s"
                                disabled={!startEditable}
                                title={startEditable
                                    ? 'When the layer appears (it is hidden before). Same as dragging the left edge of its bar on the timeline.'
                                    : 'Set by its entrance animation: move the entrance on the timeline (or pin it in the Studio).'}
                                value={Math.round((startEditable ? el.showAt ?? 0 : life.lifeStart) * 100) / 100}
                                onChange={(v) => v !== undefined && update(layerStartPatch(v))}
                            />
                            <NumberField
                                label="Until"
                                data-field="on-screen-until"
                                step={0.1}
                                min={0}
                                suffix="s"
                                allowEmpty={!exitTimed}
                                placeholder={`${totalDuration}s (end)`}
                                title={exitTimed
                                    ? 'When the layer has left: its exit animation ends here. Same as dragging the right edge of its bar.'
                                    : 'When the layer disappears. Empty = it stays to the end of the banner. Same as dragging the right edge of its bar.'}
                                value={exitTimed
                                    ? Math.round(life.lifeEnd * 100) / 100
                                    : el.hideAt && el.hideAt > 0 ? el.hideAt : undefined}
                                onChange={(v) => update(v === undefined ? { hideAt: undefined } : layerEndPatch(el, v, totalDuration))}
                            />
                        </Grid>
                        {!exitTimed && (el.hideAt ?? 0) > 0 && (el.hideAt ?? 0) <= life.lifeStart && (
                            <Hint tone="warn">It would disappear before it appears ({life.lifeStart.toFixed(2)}s), so it stays on screen.</Hint>
                        )}
                    </Section>
                );
            })()}
            <Section
                id="keyframe"
                title="Keyframe"
                action={selectedKf ? (
                    <HeaderLink onClick={() => removeKeyframe(el.id, selectedKf.id)} icon={<Trash2 size={11} />} title="Delete this keyframe">
                        Delete
                    </HeaderLink>
                ) : el.anim?.keyframes?.length ? <Badge>{el.anim.keyframes.length}</Badge> : undefined}
                defaultOpen
            >
                {selectedKf ? (
                    <>
                        <Grid>
                            <NumberField
                                label="Time"
                                step={0.1}
                                min={0}
                                suffix="s"
                                value={Math.round(selectedKf.time * 100) / 100}
                                onChange={(v) => v !== undefined && updateKeyframe(el.id, selectedKf.id, { time: v })}
                            />
                            <SelectField label="Easing" value={selectedKf.easing} onChange={(v) => updateKeyframe(el.id, selectedKf.id, { easing: v })}>
                                {EASINGS.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
                            </SelectField>
                        </Grid>
                        <Grid>
                            {/* Top-left corner, like the Layout X / Y; keyframes store the pivot. */}
                            <NumberField
                                prefix="X"
                                allowEmpty
                                value={selectedKf.x === undefined ? undefined : getBoxCorner(el, { x: selectedKf.x, y: selectedKf.y ?? el.y, rotation: selectedKf.rotation }).x}
                                onChange={(v) => updateKeyframe(el.id, selectedKf.id, { x: v === undefined ? undefined : cornerToPivot(el, 'x', v, selectedKf.rotation) })}
                            />
                            <NumberField
                                prefix="Y"
                                allowEmpty
                                value={selectedKf.y === undefined ? undefined : getBoxCorner(el, { x: selectedKf.x ?? el.x, y: selectedKf.y, rotation: selectedKf.rotation }).y}
                                onChange={(v) => updateKeyframe(el.id, selectedKf.id, { y: v === undefined ? undefined : cornerToPivot(el, 'y', v, selectedKf.rotation) })}
                            />
                        </Grid>
                        <Grid cols={3}>
                            <NumberField label="Rotation" suffix="°" value={selectedKf.rotation ?? 0} onChange={(v) => updateKeyframe(el.id, selectedKf.id, { rotation: v ?? 0 })} />
                            <NumberField label="Scale X" step={0.1} value={selectedKf.scaleX ?? 1} onChange={(v) => updateKeyframe(el.id, selectedKf.id, { scaleX: v ?? 1 })} />
                            <NumberField label="Scale Y" step={0.1} value={selectedKf.scaleY ?? 1} onChange={(v) => updateKeyframe(el.id, selectedKf.id, { scaleY: v ?? 1 })} />
                        </Grid>
                        <SliderField label="Opacity" value={selectedKf.opacity ?? 100} min={0} max={100} unit="%" onChange={(v) => updateKeyframe(el.id, selectedKf.id, { opacity: v })} />
                    </>
                ) : (
                    <Hint>
                        {el.anim?.keyframes?.length
                            ? 'Select a diamond on the timeline to edit its values.'
                            : 'No keyframes yet. Double-click this layer’s row on the timeline to add one.'}
                    </Hint>
                )}
            </Section>

            <Section
                id="motion"
                title="Entrance & exit"
                action={<HeaderLink onClick={() => openStudio('in')} icon={<Sparkles size={11} />} title="Browse all presets in Animation Studio">Studio</HeaderLink>}
            >
                <SelectField
                    label="Entrance"
                    value={entranceValue}
                    onChange={(val) => update({ enterAnimation: val === 'none' ? undefined : val, animation: val === 'none' ? undefined : val })}
                >
                    <option value="none">None (static)</option>
                    {presetOptions(entranceGroups)}
                </SelectField>
                <Grid>
                    <NumberField
                        label="Duration"
                        step={0.1}
                        min={0.1}
                        suffix="s"
                        value={el.animationDuration || 0.8}
                        onChange={(v) => v !== undefined && handleChange('animationDuration', v)}
                    />
                    <NumberField
                        label="Delay"
                        step={0.1}
                        min={0}
                        suffix="s"
                        value={el.enterDelay ?? el.animationDelay ?? 0}
                        onChange={(v) => update({ enterDelay: v ?? 0, animationDelay: v ?? 0 })}
                    />
                </Grid>
                <div className="grid grid-cols-[1fr_84px] gap-2 items-end">
                    <SelectField label="Exit" value={exitValue} onChange={(val) => handleChange('exitAnimation', val === 'none' ? undefined : val)}>
                        <option value="none">None</option>
                        {presetOptions(exitGroups)}
                    </SelectField>
                    <NumberField
                        label="Exit at"
                        title="Exit start delay in seconds"
                        step={0.1}
                        min={0}
                        suffix="s"
                        disabled={!el.exitAnimation}
                        value={el.exitDelay || 0}
                        onChange={(v) => handleChange('exitDelay', v ?? 0)}
                    />
                </div>
                {/* End behaviour: only asked when the element plays an ENTRANCE but
                    no EXIT; with an exit preset the exit itself owns the ending. */}
                {hasEntrance && !hasExit && (
                    <Field label="When the banner ends">
                        <Segmented<'stay' | 'hide'>
                            ariaLabel="After animation ends"
                            value={el.endBehavior === 'hide' ? 'hide' : 'stay'}
                            onChange={(v) => handleChange('endBehavior', v)}
                            options={[
                                { value: 'stay', label: 'Stay visible', title: 'Remains visible for the rest of the banner' },
                                { value: 'hide', label: 'Fade out', title: 'Fades out when the banner ends' },
                            ]}
                        />
                    </Field>
                )}
            </Section>

            <Section
                id="loop"
                title="Loop & emphasis"
                defaultOpen={isLoopMain}
                action={<HeaderLink onClick={() => openStudio('loop')} icon={<Sparkles size={11} />} title="Browse all loop & emphasis presets in Animation Studio">Studio</HeaderLink>}
            >
                <SelectField
                    label="Preset"
                    value={loopValue}
                    onChange={(val) => update({ animation: val === 'none' ? undefined : val, animationLoop: val !== 'none' })}
                >
                    <option value="none">None</option>
                    {presetOptions(loopGroups)}
                </SelectField>
                {(isLoopMain || el.anim?.loop) ? (
                    <Field label="Repeat">
                        <LoopCountControl
                            value={el.animationLoopCount}
                            onChange={(n) => handleChange('animationLoopCount', n)}
                            accent="#ef4444"
                        />
                    </Field>
                ) : (
                    <Hint>Pick a preset to set how many times it repeats.</Hint>
                )}
            </Section>

            {/* Letter / word effects (Moving Letters catalog) */}
            {isText && (
                <Section
                    id="text-effect"
                    title="Text effect"
                    defaultOpen={Boolean(el.textAnimation)}
                    action={<HeaderLink onClick={() => openStudio('text')} icon={<Sparkles size={11} />} title="Browse all text animations in Animation Studio">Studio</HeaderLink>}
                >
                    <SelectField label="Effect" value={el.textAnimation || ''} onChange={(v) => update({ textAnimation: v || undefined })}>
                        <option value="">None</option>
                        {TEXT_ANIMATIONS.map((fx, i) => (
                            <option key={fx.id} value={fx.id}>{String(i + 1).padStart(2, '0')} · {fx.label}</option>
                        ))}
                    </SelectField>
                    {el.textAnimation && (
                        <Grid>
                            <NumberField
                                label="Start"
                                title="Seconds from the banner start before the text effect begins"
                                min={0}
                                step={0.1}
                                suffix="s"
                                value={el.textAnimationDelay ?? 0}
                                onChange={(v) => update({ textAnimationDelay: Math.max(0, v ?? 0) })}
                            />
                            <NumberField
                                label="Speed"
                                title="Playback speed (1 = original timing)"
                                min={0.25}
                                max={4}
                                step={0.25}
                                suffix="×"
                                value={el.textAnimationSpeed ?? 1}
                                onChange={(v) => update({ textAnimationSpeed: Math.min(4, Math.max(0.25, v || 1)) })}
                            />
                        </Grid>
                    )}
                </Section>
            )}

            {/* Spin on top — keeps turning while the other animations play */}
            {canSpin(el) && (
                <SpinControls spin={el.spin} totalDuration={totalDuration} onChange={(next) => update({ spin: next })} />
            )}

            <div className="p-4">
                <Button className="w-full" icon={<Sparkles size={13} className="text-emerald-400" />} onClick={() => openStudio('sequence')}>
                    Sequence & stagger all layers
                </Button>
            </div>
        </>
    );

    /* ------------------------------------------------------- link tab */
    const linkTab = (
        <>
            {/* Click Tag / Link — the element's box becomes the clickable area */}
            <Section
                id="link"
                title="Click-through"
                action={boxAssignment?.name ? <Badge tone="ok">window.{boxAssignment.name}</Badge> : undefined}
            >
                {isIsi ? (
                    <Hint>
                        The ISI tray itself is not a click area (it would block its own scrolling). Link its logo and the
                        links inside its text below.
                    </Hint>
                ) : (
                    <>
                        <TextField
                            label="Link URL"
                            value={el.linkUrl || ''}
                            onChange={(v) => handleChange('linkUrl', v || undefined)}
                            placeholder={isPi ? 'https://…/prescribing_information.pdf' : 'https://www.example.com/landing-page'}
                            trailing={
                                <IconButton
                                    onClick={() => {
                                        const url = normalizeLinkUrl(el.linkUrl);
                                        if (isSafeLinkUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
                                    }}
                                    disabled={!isSafeLinkUrl(normalizeLinkUrl(el.linkUrl))}
                                    title="Test this link in a new tab"
                                >
                                    <ExternalLink size={13} />
                                </IconButton>
                            }
                        />
                        {el.linkUrl && !isSafeLinkUrl(normalizeLinkUrl(el.linkUrl)) && (
                            <Hint tone="warn">Only http(s), mailto, tel or relative links are exported.</Hint>
                        )}
                        <Field label="Open in">
                            <Segmented<'_blank' | '_self'>
                                ariaLabel="Open link in"
                                value={el.linkTarget === '_self' ? '_self' : '_blank'}
                                onChange={(v) => handleChange('linkTarget', v)}
                                options={[{ value: '_blank', label: 'New tab' }, { value: '_self', label: 'Same window' }]}
                            />
                        </Field>
                        <ClickTagSelect label="Click tag" value={el.linkClickTag} onChange={(value) => handleChange('linkClickTag', value)} />
                        <Hint>
                            {boxAssignment
                                ? <>Exports as a transparent hotspot over this layer{boxAssignment.name ? <> driven by <span className="text-gray-300 font-mono">window.{boxAssignment.name}</span></> : <> with a direct <span className="text-gray-300 font-mono">href</span></>}.</>
                                : 'Paste a URL to make this layer’s area of the banner clickable.'}
                        </Hint>
                    </>
                )}
            </Section>

            {isIsi && (
                <>
                    <Section id="isi-logo-link" title="ISI logo link">
                        <TextField label="Link URL" value={el.isiLogoLink || ''} onChange={(v) => handleChange('isiLogoLink', v)} placeholder="https://logo-click-through.com" />
                        <ClickTagSelect label="Click tag" value={el.isiLogoClickTag} onChange={(value) => handleChange('isiLogoClickTag', value)} />
                        {linkAssignment(el.id, 'isiLogo')?.name && (
                            <Hint tone="ok"><span className="font-mono">→ window.{linkAssignment(el.id, 'isiLogo')!.name}</span></Hint>
                        )}
                    </Section>

                    {/* Click tags for the links INSIDE the ISI text (medwatch,
                        Prescribing Information, ...). Each anchor gets its own
                        variable; unset entries fall back to auto-assignment. */}
                    <Section id="isi-links" title="Links in the ISI text" action={<Badge>{isiAnchors.length}</Badge>}>
                        {isiAnchors.length === 0 ? (
                            <Hint>No links in the ISI text yet. Select some text in the editor and click the link button.</Hint>
                        ) : (
                            <div className="space-y-2">
                                {isiAnchors.map((anchor) => {
                                    const anchorLink = linkPlan.byElementSlot[linkKey(el.id, 'isiText', anchor.index)];
                                    const anchorLabel = anchor.text || anchor.url || 'link';
                                    return (
                                        <div key={anchor.index} className="rounded-lg bg-ui-800 p-2.5 space-y-2">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-[12px] text-gray-200 truncate" title={anchor.url || 'No usable URL'}>{anchorLabel}</span>
                                                <span className="text-[10px] text-gray-500 font-mono shrink-0">#{anchor.index + 1}</span>
                                            </div>
                                            <ClickTagSelect
                                                value={el.isiTextClickTags?.[anchor.index]}
                                                onChange={(value) => setIsiAnchorClickTag(anchor.index, value)}
                                            />
                                            {anchorLink?.name ? (
                                                <Hint tone="ok"><span className="font-mono">→ window.{anchorLink.name}</span></Hint>
                                            ) : (
                                                <Hint>plain href (no variable free)</Hint>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </Section>
                </>
            )}
        </>
    );

    return (
        <aside data-properties-panel className="w-72 sm:w-80 bg-ui-850 border-l border-ui-600 flex flex-col min-h-0 z-10">
            <header className="shrink-0 border-b border-ui-700/70">
                <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-1">
                    <span className="w-8 h-8 rounded-lg bg-overlay/[0.06] text-gray-300 flex items-center justify-center shrink-0" title={info.label}>
                        {info.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                        <input
                            type="text"
                            value={el.name || ''}
                            placeholder={defaultName}
                            onChange={(e) => handleChange('name', e.target.value || undefined)}
                            title="Rename this layer — the name shows in the Layers panel and Timeline"
                            aria-label="Layer name"
                            className="w-full h-7 -ml-1.5 px-1.5 rounded-md bg-transparent text-[13px] font-semibold text-gray-50 placeholder:text-gray-300 hover:bg-overlay/[0.05] focus:bg-ui-800 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition"
                        />
                        <p className="text-[11px] text-gray-500 tabular-nums truncate">
                            {info.label} · {Math.round(el.width || 0)} × {Math.round(el.height || 0)}
                        </p>
                    </div>
                    <IconButton onClick={() => copyElements([el.id])} title="Copy layer with its animations (Ctrl + C) — paste into any size or banner (Ctrl + V)"><ClipboardCopy size={15} /></IconButton>
                    <IconButton onClick={() => duplicateElement(el.id)} title="Duplicate (Ctrl + D)"><Copy size={15} /></IconButton>
                    <IconButton onClick={() => removeElement(el.id)} title="Delete (Del)"><Trash2 size={15} /></IconButton>
                </div>
                <PanelTabs<Tab>
                    value={tab}
                    onChange={setTab}
                    tabs={[
                        { value: 'design', label: 'Design' },
                        { value: 'animate', label: 'Animate', dot: hasMotion },
                        { value: 'link', label: 'Link', dot: hasLink },
                    ]}
                />
            </header>
            <div className="flex-1 overflow-y-auto overflow-x-hidden" key={tab}>
                {tab === 'design' && designTab}
                {tab === 'animate' && animateTab}
                {tab === 'link' && linkTab}
            </div>
        </aside>
    );
};
