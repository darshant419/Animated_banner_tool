import React, { useMemo } from 'react';
import { useDesignStore, CLICK_TAG_NAMES, type LinkClickTag } from '../../store/designStore';
import { EASINGS, canSpin } from '../../utils/keyframes';
import { getAnimationGroupsForTab, animationLabel, isAnimistaLoop } from '../../utils/animations';
import {
    buildClickTagPlanForElements,
    collectIsiTextAnchors,
    collectLinkSources,
    getIsiBulletSpacing,
    getPiStripStyle,
    isSafeLinkUrl,
    linkKey,
    normalizeLinkUrl,
} from '../../utils/bannerExport';

import {
    ArrowUp, ArrowDown, ChevronsUp, ChevronsDown, Copy,
    AlignLeft, AlignCenter, AlignRight,
    Bold, Italic, Underline, Link as LinkIcon, Sparkles, Upload, ExternalLink, RotateCcw,
    Lock, LockOpen, Proportions, Crop, X,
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
import { openImageCrop } from '../ImageCrop/openImageCrop';
import { AlignControls, MultiSelectionPanel } from './AlignControls';
import { LoopCountControl } from '../Animation/LoopCountControl';
import { IsiRichTextEditor } from '../Common/IsiRichTextEditor';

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

/**
 * Click-tag binding picker, shared by the element link and the ISI sub-links.
 * `auto` lets the exporter hand out the next free `clickTagN`.
 */
const ClickTagSelect: React.FC<{
    value?: LinkClickTag;
    onChange: (value: LinkClickTag | undefined) => void;
}> = ({ value, onChange }) => (
    <select
        value={value || 'auto'}
        onChange={(e) => {
            const next = e.target.value as LinkClickTag;
            onChange(next === 'auto' ? undefined : next);
        }}
        className="w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
        title="Which clickTag variable the exported banner uses for this link"
    >
        <option value="auto">Auto (next free)</option>
        {CLICK_TAG_NAMES.map((name) => (
            <option key={name} value={name}>{name}</option>
        ))}
        <option value="none">Direct URL (no click tag)</option>
    </select>
);

export const PropertiesPanel: React.FC = () => {
    const {
        elements,
        selectedId,
        selectedIds,
        selectElement,
        selectedKeyframe,
        updateElement,
        updateKeyframe,
        removeKeyframe,
        reorderElement,
        duplicateElement,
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
    } = useDesignStore();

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
    const isiAnchors = useMemo(
        () => (selectedElement?.type === 'isiScroll' ? collectIsiTextAnchors(selectedElement.isiText) : []),
        [selectedElement],
    );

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

    // Per-side padding inputs for the standalone PI strip. `pad` is the matching
    // key on `piStrip`, used to show the effective default when a field is empty.
    const PI_PAD_FIELDS: Array<{
        key: 'piPaddingTop' | 'piPaddingRight' | 'piPaddingBottom' | 'piPaddingLeft';
        pad: 'paddingTop' | 'paddingRight' | 'paddingBottom' | 'paddingLeft';
        label: string;
    }> = [
        { key: 'piPaddingTop', pad: 'paddingTop', label: 'Pad Top' },
        { key: 'piPaddingRight', pad: 'paddingRight', label: 'Pad Right' },
        { key: 'piPaddingBottom', pad: 'paddingBottom', label: 'Pad Bottom' },
        { key: 'piPaddingLeft', pad: 'paddingLeft', label: 'Pad Left' },
    ];

    const selectedKf =
        selectedElement && selectedKeyframe && selectedKeyframe.elementId === selectedElement.id
            ? selectedElement.anim?.keyframes.find(k => k.id === selectedKeyframe.keyframeId) || null
            : null;

    // This handleChange is for properties of a selected element
    const handleChange = (key: string, value: string | number | boolean | number[] | undefined) => {
        if (selectedElement) { // Ensure an element is selected before updating its properties
            updateElement(selectedElement.id, { [key]: value });
        }
    };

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

    // 2+ elements selected: alignment / group actions instead of one element's properties.
    if (selectedIds.length >= 2) return <MultiSelectionPanel />;

    if (!selectedElement) {
        return (
            <div className="w-80 bg-ui-850 border-l border-ui-600 p-6 overflow-y-auto overflow-x-hidden z-10">
                <h2 className="text-xl font-bold mb-6">Canvas Settings</h2>
                <div className="space-y-6">
                    <div>
                        <label className="text-xs font-medium text-gray-400 uppercase block mb-3">Background</label>
                        {/* Color and image on separate rows: side by side they don't fit the panel. */}
                        <div className="space-y-4">
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Color</label>
                                <div className="flex items-center gap-2">
                                    <input
                                        type="color"
                                        value={canvasBackground}
                                        onChange={(e) => setCanvasBackground(e.target.value)}
                                        className="h-10 w-10 rounded border border-ui-600 cursor-pointer"
                                    />
                                    <span className="text-xs text-gray-400">{canvasBackground.toUpperCase()}</span>
                                </div>
                            </div>
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Background Image</label>
                                <div className="flex gap-1.5 min-w-0">
                                    <input
                                        type="text"
                                        placeholder="https://..."
                                        value={canvasBackgroundImage || ''}
                                        onChange={(e) => setCanvasBackgroundImage(e.target.value || undefined)}
                                        className="flex-1 min-w-0 border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                    <label className="px-2 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium rounded border border-red-500/30 cursor-pointer transition flex items-center gap-1 shrink-0">
                                        <Upload size={12} />
                                        <span>Upload</span>
                                        <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={async (e) => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                try {
                                                    // Stored in this banner's own image folder.
                                                    const res = await uploadAndSaveAsset(file, undefined, projectId || undefined);
                                                    setCanvasBackgroundImage(res.downloadUrl);
                                                } catch (err) {
                                                    console.error('Failed to upload bg image:', err);
                                                }
                                                e.target.value = '';
                                            }}
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="border-t border-ui-700 pt-6">
                        <label className="text-xs font-medium text-gray-400 uppercase block mb-3">Canvas Size</label>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Width</label>
                                <div className="px-3 py-2 bg-ui-800 rounded text-sm text-gray-400 border border-ui-700 font-medium">
                                    {canvasWidth}px
                                </div>
                            </div>
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Height</label>
                                <div className="px-3 py-2 bg-ui-800 rounded text-sm text-gray-400 border border-ui-700 font-medium">
                                    {canvasHeight}px
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="border-t border-ui-700 pt-6">
                        <label className="text-xs font-medium text-gray-400 uppercase block mb-3">Artboards (Sizes)</label>
                        <div className="space-y-2">
                            {artboards.map((ab) => (
                                <div
                                    key={ab.id}
                                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-sm ${activeArtboardId === ab.id ? 'border-red-500 bg-red-500/10 text-red-400' : 'border-ui-700 bg-ui-800 text-gray-400'
                                        }`}
                                >
                                    <button className="flex-1 text-left" onClick={() => setActiveArtboard(ab.id)}>
                                        <span className="font-medium">{ab.label}</span>
                                        <span className="text-xs text-gray-400 ml-2">{ab.width}×{ab.height}</span>
                                    </button>
                                    <button
                                        onClick={() => removeArtboard(ab.id)}
                                        disabled={artboards.length <= 1}
                                        className="text-gray-400 hover:text-red-500 disabled:opacity-30 px-1"
                                        title="Remove size"
                                    >
                                        ×
                                    </button>
                                </div>
                            ))}
                            <div className="flex items-center gap-2 pt-1">
                                <select
                                    className="flex-1 border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    onChange={(e) => {
                                        const [w, h] = e.target.value.split('x').map(Number);
                                        if (w && h) addArtboard(w, h);
                                        e.target.value = '';
                                    }}
                                    value=""
                                >
                                    <option value="" disabled>Add a common size…</option>
                                    {[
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
                                    ].map((s) => (
                                        <option key={`${s.w}x${s.h}`} value={`${s.w}x${s.h}`}>
                                            {s.label} · {s.w}×{s.h}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    </div>

                    {/* Banner-level click tag — The Brief-style switch + URL + target */}
                    <div className="border-t border-ui-700 pt-6">
                        <div className="flex items-center justify-between mb-3">
                            <label className="text-xs font-medium text-gray-400 uppercase">Banner Click Tag</label>
                            <label className="flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    checked={useAsClickTag}
                                    onChange={(e) => setClickTag({ useAsClickTag: e.target.checked })}
                                    className="rounded border-ui-550 text-red-500 focus:ring-red-500"
                                />
                                Use as click tag
                            </label>
                        </div>
                        <label className="text-xs text-gray-400 mb-1 block">Click-through URL</label>
                        <input
                            type="text"
                            value={clickTagUrl || ''}
                            onChange={(e) => setClickTag({ clickTagUrl: e.target.value })}
                            placeholder="https://www.example.com/landing"
                            disabled={!useAsClickTag}
                            className="w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 placeholder:text-gray-600 disabled:opacity-40 mb-2"
                        />
                        <label className="text-xs text-gray-400 mb-1 block">Open URL in</label>
                        <select
                            value={clickTagTarget}
                            onChange={(e) => setClickTag({ clickTagTarget: e.target.value === '_self' ? '_self' : '_blank' })}
                            disabled={!useAsClickTag}
                            className="w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 disabled:opacity-40"
                        >
                            <option value="_blank">New tab</option>
                            <option value="_self">Same window</option>
                        </select>
                        <p className="text-[10px] text-gray-500 leading-relaxed mt-2">
                            The whole banner becomes clickable and the export declares{' '}
                            <span className="font-mono text-gray-400">window.clickTag</span>. Ad platforms can override it
                            at serve time (<span className="font-mono text-gray-400">?clickTag=…</span>); element links keep
                            their own click tags.
                        </p>
                    </div>

                    {/* Click tags & links on this size */}
                    <div className="border-t border-ui-700 pt-6">
                        <div className="flex items-center justify-between mb-3">
                            <label className="text-xs font-medium text-gray-400 uppercase">Click Tags & Links</label>
                            <span className="text-[10px] text-gray-500">
                                {linkSources.length + (bannerClickTagActive ? 1 : 0)} clickable area{linkSources.length + (bannerClickTagActive ? 1 : 0) === 1 ? '' : 's'}
                            </span>
                        </div>

                        {linkSources.length === 0 && !bannerClickTagActive ? (
                            <p className="text-[11px] text-gray-500 leading-relaxed">
                                Select an element, then set its <span className="text-gray-300">Link URL</span> under
                                “Click Tag / Link” to make that exact area of the banner clickable.
                            </p>
                        ) : (
                            <ul className="space-y-1.5">
                                {bannerClickTagActive && (
                                    <li>
                                        <div className="w-full px-2.5 py-2 rounded-lg bg-ui-800 border border-ui-700">
                                            <span className="flex items-center gap-1.5">
                                                <LinkIcon size={11} className="text-emerald-400 shrink-0" />
                                                <span className="text-[11px] text-gray-100 truncate">Whole banner</span>
                                                <span className="ml-auto text-[9px] uppercase tracking-wide text-gray-500 shrink-0">banner</span>
                                            </span>
                                            <span className="block text-[10px] text-gray-400 truncate mt-0.5" title={bannerClickTagUrl}>{bannerClickTagUrl}</span>
                                            <span className="block text-[9px] text-gray-500 mt-0.5 font-mono">
                                                window.clickTag · {clickTagTarget === '_self' ? 'same window' : 'new tab'}
                                            </span>
                                        </div>
                                    </li>
                                )}
                                {linkSources.map((source) => {
                                    const owner = elements.find((el) => el.id === source.elementId);
                                    const assignment = linkPlan.byElementSlot[linkKey(source.elementId, source.slot, source.index)];
                                    const slotLabel = source.slot === 'box'
                                        ? 'element'
                                        : source.slot === 'isiLogo' ? 'ISI logo' : 'ISI section link';
                                    return (
                                        <li key={linkKey(source.elementId, source.slot, source.index)}>
                                            <button
                                                onClick={() => selectElement(source.elementId)}
                                                className="w-full text-left px-2.5 py-2 rounded-lg bg-ui-800 border border-ui-700 hover:border-red-500/50 transition"
                                                title="Select this area on the canvas"
                                            >
                                                <span className="flex items-center gap-1.5">
                                                    <LinkIcon size={11} className="text-emerald-400 shrink-0" />
                                                    <span className="text-[11px] text-gray-100 truncate">
                                                        {owner?.name || (owner ? owner.type : source.elementId)}
                                                    </span>
                                                    <span className="ml-auto text-[9px] uppercase tracking-wide text-gray-500 shrink-0">{slotLabel}</span>
                                                </span>
                                                <span className="block text-[10px] text-gray-400 truncate mt-0.5" title={source.url}>{source.url}</span>
                                                <span className="block text-[10px] mt-0.5">
                                                    {assignment?.name
                                                        ? <span className="text-emerald-400 font-mono">window.{assignment.name}</span>
                                                        : <span className="text-gray-500">direct href</span>}
                                                    <span className="text-gray-600"> · {source.target === '_self' ? 'same window' : 'new tab'}</span>
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        <p className="text-[10px] text-gray-500 mt-3 leading-relaxed">
                            The export declares <span className="font-mono text-gray-400">var clickTag1…3</span> and puts a
                            transparent anchor over every area above — the standard clickTag setup for ad platforms.
                        </p>
                    </div>

                    <div className="border-t border-ui-700 pt-6">
                        <label className="text-xs font-medium text-gray-400 uppercase block mb-3">Animation Timeline</label>
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Duration (s)</label>
                                <input
                                    type="number"
                                    min="0.5"
                                    step="0.5"
                                    value={totalDuration}
                                    onChange={(e) => { const { setTotalDuration } = useDesignStore.getState(); setTotalDuration(parseFloat(e.target.value) || 1); }}
                                    className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                />
                            </div>
                            <div className="flex items-end pb-2">
                                <label className="flex items-center gap-2 text-xs text-gray-400">
                                    <input
                                        type="checkbox"
                                        checked={loop}
                                        onChange={(e) => setLoop(e.target.checked)}
                                        className="rounded border-ui-550 text-red-500 focus:ring-red-500"
                                    />
                                    Loop
                                </label>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }



return (
    <div className="w-72 sm:w-80 bg-ui-850 border-l border-ui-600 flex flex-col overflow-y-auto overflow-x-hidden z-10">
        <div className="p-4 border-b border-ui-700">
            <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-100">Properties</h2>
                <span className="text-[10px] uppercase tracking-wide text-gray-400 font-medium">
                    {selectedElement.type}
                </span>
            </div>
            <input
                type="text"
                value={selectedElement.name || ''}
                placeholder={selectedElement.type}
                onChange={(e) => handleChange('name', e.target.value || undefined)}
                className="mt-2 w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
            />
        </div>

        <div className="p-4 space-y-6">
            <AlignControls count={1} />

            {/* Layer Management */}
            <div className="space-y-3">
                <label className="text-xs font-medium text-gray-400 uppercase">Layering</label>
                    <div className="flex gap-2">
                        <button onClick={() => reorderElement(selectedElement.id, 'up')} className="p-2 hover:bg-ui-650 rounded" title="Bring Forward"><ArrowUp size={16} /></button>
                        <button onClick={() => reorderElement(selectedElement.id, 'down')} className="p-2 hover:bg-ui-650 rounded" title="Send Backward"><ArrowDown size={16} /></button>
                        <button onClick={() => reorderElement(selectedElement.id, 'top')} className="p-2 hover:bg-ui-650 rounded" title="Bring to Front"><ChevronsUp size={16} /></button>
                        <button onClick={() => reorderElement(selectedElement.id, 'bottom')} className="p-2 hover:bg-ui-650 rounded" title="Send to Back"><ChevronsDown size={16} /></button>
                        <button
                            onClick={() => duplicateElement(selectedElement.id)}
                            className="ml-auto flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 shadow-sm transition"
                            title="Duplicate (Ctrl + D)"
                        >
                            <Copy size={13} /> Duplicate
                        </button>
                    </div>
                </div>

                {/* Click Tag / Link — the element's box becomes the clickable area */}
                <div className="space-y-3 border-t border-ui-700 pt-4">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-gray-400 uppercase">Click Tag / Link</label>
                        {boxAssignment?.name && (
                            <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                                window.{boxAssignment.name}
                            </span>
                        )}
                    </div>

                    {selectedElement.type === 'isiScroll' ? (
                        <p className="text-[11px] text-gray-500 leading-relaxed">
                            The ISI tray is not a click area (it would block its own scrolling). Use the
                            <span className="text-gray-300"> header strip</span> and
                            <span className="text-gray-300"> logo</span> links under “ISI Content” below, or any
                            <span className="text-gray-300"> &lt;a href&gt;</span> inside the ISI HTML.
                        </p>
                    ) : (
                        <>
                            <div>
                                <label className="text-[11px] text-gray-400 mb-1 block">Link URL</label>
                                <div className="flex gap-1.5">
                                    <input
                                        type="text"
                                        value={selectedElement.linkUrl || ''}
                                        onChange={(e) => handleChange('linkUrl', e.target.value || undefined)}
                                        placeholder="https://www.example.com/landing-page"
                                        className="flex-1 border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                    <button
                                        onClick={() => {
                                            const url = normalizeLinkUrl(selectedElement.linkUrl);
                                            if (isSafeLinkUrl(url)) window.open(url, '_blank', 'noopener,noreferrer');
                                        }}
                                        disabled={!isSafeLinkUrl(normalizeLinkUrl(selectedElement.linkUrl))}
                                        className="px-2 py-1.5 rounded border border-ui-600 text-gray-300 hover:text-gray-50 hover:border-red-500/60 transition disabled:opacity-30 disabled:hover:border-ui-600"
                                        title="Test this link in a new tab"
                                    >
                                        <ExternalLink size={12} />
                                    </button>
                                </div>
                                {selectedElement.linkUrl && !isSafeLinkUrl(normalizeLinkUrl(selectedElement.linkUrl)) && (
                                    <p className="text-[10px] text-red-400 mt-1">
                                        Only http(s), mailto, tel or relative links are exported.
                                    </p>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[11px] text-gray-400 mb-1 block">Open in</label>
                                    <select
                                        value={selectedElement.linkTarget || '_blank'}
                                        onChange={(e) => handleChange('linkTarget', e.target.value)}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    >
                                        <option value="_blank">New tab</option>
                                        <option value="_self">Same window</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[11px] text-gray-400 mb-1 block">Click tag</label>
                                    <ClickTagSelect
                                        value={selectedElement.linkClickTag}
                                        onChange={(value) => handleChange('linkClickTag', value)}
                                    />
                                </div>
                            </div>

                            <p className="text-[10px] text-gray-500 leading-relaxed">
                                {boxAssignment
                                    ? <>Exports as a transparent hotspot over this element’s box{boxAssignment.name ? <> driven by <span className="text-gray-300 font-mono">window.{boxAssignment.name}</span></> : <> with a direct <span className="text-gray-300 font-mono">href</span></>}.</>
                                    : 'Paste a URL to make this element’s exact position on the banner clickable.'}
                            </p>
                        </>
                    )}
                </div>

                {/* Keyframe Editor */}
                <div className="space-y-3 border-t border-ui-700 pt-4">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-gray-400 uppercase">Keyframe</label>
                        {selectedKf && (
                            <button
                                onClick={() => removeKeyframe(selectedElement.id, selectedKf.id)}
                                className="text-[10px] text-red-500 hover:text-red-600 font-medium"
                            >
                                Delete
                            </button>
                        )}
                    </div>
                    {selectedKf ? (
                        <div className="space-y-3">
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Time (s)</label>
                                <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    value={Math.round(selectedKf.time * 100) / 100}
                                    onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { time: Number(e.target.value) })}
                                    className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">X</label>
                                    <input
                                        type="number"
                                        value={selectedKf.x ?? ''}
                                        onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { x: e.target.value === '' ? undefined : Number(e.target.value) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Y</label>
                                    <input
                                        type="number"
                                        value={selectedKf.y ?? ''}
                                        onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { y: e.target.value === '' ? undefined : Number(e.target.value) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>
                            <div>
                                <div className="flex justify-between mb-1">
                                    <label className="text-xs text-gray-400 block">Opacity</label>
                                    <span className="text-xs text-gray-400">{selectedKf.opacity ?? 100}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    value={selectedKf.opacity ?? 100}
                                    onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { opacity: Number(e.target.value) })}
                                    className="w-full h-1.5 bg-ui-650 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Rotation</label>
                                    <input
                                        type="number"
                                        value={selectedKf.rotation ?? 0}
                                        onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { rotation: Number(e.target.value) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Scale X</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        value={selectedKf.scaleX ?? 1}
                                        onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { scaleX: Number(e.target.value) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Scale Y</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        value={selectedKf.scaleY ?? 1}
                                        onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { scaleY: Number(e.target.value) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Easing</label>
                                <select
                                    value={selectedKf.easing}
                                    onChange={(e) => updateKeyframe(selectedElement.id, selectedKf.id, { easing: e.target.value })}
                                    className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                >
                                    {EASINGS.map((e) => (
                                        <option key={e.id} value={e.id}>{e.label}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    ) : (
                        <p className="text-xs text-gray-400">
                            {selectedElement.anim?.keyframes?.length
                                ? 'Select a diamond on the timeline to edit its values.'
                                : 'No keyframes yet. Double-click this layer\'s row on the timeline to add one.'}
                        </p>
                    )}
                </div>

                {/* Layer Name (rename) */}
                <div className="space-y-1">
                    <label className="text-xs font-medium text-gray-400 uppercase">Layer Name</label>
                    <input
                        type="text"
                        value={selectedElement.name || ''}
                        placeholder={`${selectedElement.type.charAt(0).toUpperCase() + selectedElement.type.slice(1)} ${selectedElement.id.slice(-4)}`}
                        onChange={(e) => handleChange('name', e.target.value || undefined)}
                        title="Rename this element — the name shows in the Layers panel and Timeline"
                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                    />
                </div>

                {/* Position & Size */}
                <div className="space-y-3">
                    <label className="text-xs font-medium text-gray-400 uppercase">Position & Size</label>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">X</label>
                            <input
                                type="number"
                                value={Math.round(selectedElement.x)}
                                onChange={(e) => handleChange('x', Number(e.target.value))}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Y</label>
                            <input
                                type="number"
                                value={Math.round(selectedElement.y)}
                                onChange={(e) => handleChange('y', Number(e.target.value))}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>
                    </div>

                    <div className={`grid gap-3 mt-2 items-end ${selectedElement.type === 'image' ? 'grid-cols-[1fr_auto_1fr] !gap-2' : 'grid-cols-2'}`}>
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Width</label>
                            <input
                                type="number"
                                min={1}
                                value={Math.round(selectedElement.width || 0)}
                                onChange={(e) => updateElement(selectedElement.id, resizeElementBox(selectedElement, 'width', Number(e.target.value)))}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>
                        {selectedElement.type === 'image' && (() => {
                            const locked = isAspectRatioLocked(selectedElement);
                            return (
                                <button
                                    type="button"
                                    onClick={() => handleChange('lockAspectRatio', !locked)}
                                    aria-pressed={locked}
                                    aria-label="Lock proportions"
                                    title={locked
                                        ? 'Proportions locked: width and height change together (corner handles on the canvas). Click to unlock.'
                                        : 'Proportions unlocked: width and height change separately. Click to lock.'}
                                    className={`h-[34px] w-8 flex items-center justify-center rounded border transition ${locked
                                        ? 'border-red-500/50 bg-red-500/10 text-red-400'
                                        : 'border-ui-600 text-gray-500 hover:text-gray-300'}`}
                                >
                                    {locked ? <Lock size={13} /> : <LockOpen size={13} />}
                                </button>
                            );
                        })()}
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Height</label>
                            <input
                                type="number"
                                min={1}
                                value={Math.round(selectedElement.height || 0)}
                                onChange={(e) => updateElement(selectedElement.id, resizeElementBox(selectedElement, 'height', Number(e.target.value)))}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>
                    </div>
                    {selectedElement.type === 'image' && (
                        <p className="text-[10px] text-gray-500 -mt-1">
                            {isAspectRatioLocked(selectedElement)
                                ? 'Proportions locked. Hold Shift on a corner handle to stretch freely.'
                                : 'Proportions unlocked — the image can be stretched.'}
                        </p>
                    )}

                    <div className="grid grid-cols-2 gap-3 mt-2">
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Rotation (°)</label>
                            <input
                                type="number"
                                value={Math.round(selectedElement.rotation || 0)}
                                onChange={(e) => handleChange('rotation', Number(e.target.value))}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>
                    </div>

                    {selectedElement.type === 'image' && selectedElement.src && (
                        <div className="mt-2 space-y-2">
                            <div className="flex gap-2">
                                <button
                                    type="button"
                                    onClick={() => openImageCrop(selectedElement.id)}
                                    data-crop-button
                                    className="flex-1 flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-overlay/5 hover:bg-overlay/10 text-xs font-medium text-gray-300 hover:text-gray-50 border border-ui-600 hover:border-gray-500 transition"
                                    title="Crop the image (or double-click it on the canvas)"
                                >
                                    <Crop size={12} />
                                    <span>{isCropped(selectedElement) ? 'Edit Crop' : 'Crop Image'}</span>
                                </button>
                                {isCropped(selectedElement) && (
                                    <button
                                        type="button"
                                        onClick={() => updateElement(selectedElement.id, applyCrop(selectedElement, undefined))}
                                        className="flex items-center justify-center gap-1.5 py-1.5 px-3 rounded text-xs font-medium text-gray-400 hover:text-gray-50 border border-ui-600 hover:border-gray-500 transition"
                                        title="Show the whole image again"
                                    >
                                        <X size={12} />
                                        <span>Remove Crop</span>
                                    </button>
                                )}
                            </div>
                            {(() => {
                                const originalHeight = getOriginalRatioHeight(selectedElement);
                                if (originalHeight === null || Math.abs(originalHeight - (selectedElement.height || 0)) < 0.5) return null;
                                return (
                                    <button
                                        type="button"
                                        onClick={() => updateElement(selectedElement.id, { height: originalHeight })}
                                        className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-overlay/5 hover:bg-overlay/10 text-xs font-medium text-gray-300 hover:text-gray-50 border border-ui-600 hover:border-gray-500 transition"
                                        title="Keep the width and fix the height so the image is no longer stretched"
                                    >
                                        <Proportions size={12} />
                                        <span>Restore Original Proportions</span>
                                    </button>
                                );
                            })()}
                            <button
                                type="button"
                                onClick={() => {
                                    const img = new Image();
                                    img.onload = () => {
                                        const nw = img.naturalWidth || img.width;
                                        const nh = img.naturalHeight || img.height;
                                        if (nw && nh) {
                                            updateElement(selectedElement.id, {
                                                width: nw,
                                                height: nh,
                                                naturalWidth: nw,
                                                naturalHeight: nh,
                                                crop: undefined,
                                            });
                                        }
                                    };
                                    img.src = selectedElement.src!;
                                }}
                                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-overlay/5 hover:bg-overlay/10 text-xs font-medium text-gray-300 hover:text-gray-50 border border-ui-600 hover:border-gray-500 transition"
                                title="Reset the image to its original size (and remove any crop)"
                            >
                                <RotateCcw size={12} />
                                <span>Reset to Original Size</span>
                            </button>
                        </div>
                    )}

                    {/* Rotation Center / Transform Origin */}
                    <div className="mt-3">
                        <label className="text-xs text-gray-400 mb-2 block">Rotation Center</label>
                        <div className="grid grid-cols-3 gap-1" style={{ width: '120px', margin: '0 auto' }}>
                            {[
                                { id: '0% 0%', label: 'TL', desc: 'Top-Left' },
                                { id: '50% 0%', label: 'T', desc: 'Top' },
                                { id: '100% 0%', label: 'TR', desc: 'Top-Right' },
                                { id: '0% 50%', label: 'L', desc: 'Left' },
                                { id: '50% 50%', label: 'C', desc: 'Center' },
                                { id: '100% 50%', label: 'R', desc: 'Right' },
                                { id: '0% 100%', label: 'BL', desc: 'Bottom-Left' },
                                { id: '50% 100%', label: 'B', desc: 'Bottom' },
                                { id: '100% 100%', label: 'BR', desc: 'Bottom-Right' },
                            ].map((pos) => {
                                const active = selectedElement.transformOrigin === pos.id;
                                return (
                                    <button
                                        key={pos.id}
                                        type="button"
                                        onClick={() => handleChange('transformOrigin', pos.id)}
                                        title={pos.desc}
                                        className={`w-6 h-6 rounded text-[10px] font-medium transition border border-transparent ${
                                            active
                                                ? 'bg-amber-500/30 border-amber-500 text-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.4)]'
                                                : 'bg-ui-800 border-ui-600 text-gray-400 hover:bg-ui-650 hover:border-ui-500 hover:text-gray-50'
                                        }`}
                                    >
                                        {pos.label}
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[10px] text-gray-500 mt-1 text-center">
                            Pivot point for spin & rotate animations
                        </p>
                    </div>
                </div>

                {/* Appearance */}
                {( selectedElement.type === 'text') && (
                    <div className="space-y-4 border-t border-ui-700 pt-4">
                        <label className="text-xs font-medium text-gray-400 uppercase">Appearance</label>
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Fill</label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={selectedElement.fill || '#000000'}
                                            onChange={(e) => handleChange('fill', e.target.value)}
                                            className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                                        />
                                        <span className="text-xs text-gray-400">{selectedElement.fill}</span>
                                    </div>
                                </div>
                      
                            </div>

                            <div>
                                <div className="flex justify-between mb-1">
                                    <label className="text-xs text-gray-400 block">Opacity</label>
                                    <span className="text-xs text-gray-400">{selectedElement.opacity ?? 100}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    value={selectedElement.opacity ?? 100}
                                    onChange={(e) => handleChange('opacity', Number(e.target.value))}
                                    className="w-full h-1.5 bg-ui-650 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Stroke Color</label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={selectedElement.stroke || '#000000'}
                                            onChange={(e) => handleChange('stroke', e.target.value)}
                                            className="w-8 h-8 rounded cursor-pointer border border-ui-600"
                                        />
                                        <span className="text-xs text-gray-400">{selectedElement.stroke || 'None'}</span>
                                    </div>
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Stroke Width</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={selectedElement.strokeWidth || 0}
                                        onChange={(e) => handleChange('strokeWidth', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>

                            <div data-text-shadow>
                                <ShadowControls
                                    element={selectedElement}
                                    onChange={(patch) => updateElement(selectedElement.id, patch)}
                                    switchLabel="Text shadow"
                                    defaults={DEFAULT_TEXT_SHADOW}
                                    presets={TEXT_SHADOW_PRESETS}
                                />
                            </div>
                        </div>
                    </div>
                )}

                {/* Image opacity / blur / shadow */}
                <ImageEffectsSection
                    element={selectedElement}
                    onChange={(patch) => updateElement(selectedElement.id, patch)}
                />

                {/* Rect / circle fill (solid or gradient) and line styling */}
                <ShapeStyleSection
                    element={selectedElement}
                    onChange={(patch) => updateElement(selectedElement.id, patch)}
                />

                {/* Text Specific */}
                {selectedElement.type === 'text' && (
                    <div className="space-y-4 border-t border-ui-700 pt-4">
                        <label className="text-xs font-medium text-gray-400 uppercase">Typography</label>
                        <div className="space-y-3">
                            <textarea
                                value={selectedElement.text || ''}
                                onChange={(e) => updateElement(selectedElement.id, { text: e.target.value, richText: undefined })}
                                className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 min-h-[60px]"
                            />

                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Font Size</label>
                                    <input
                                        type="number"
                                        value={selectedElement.fontSize || 20}
                                        onChange={(e) => handleChange('fontSize', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Color</label>
                                    <div className="flex items-center gap-2">
                                        <input
                                            type="color"
                                            value={selectedElement.fill || '#000000'}
                                            onChange={(e) => handleChange('fill', e.target.value)}
                                            className="w-8 h-8 rounded cursor-pointer border-none bg-transparent"
                                        />
                                        <span className="text-xs text-gray-400">{selectedElement.fill}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2">
                                <label className="text-xs text-gray-400 block">Alignment</label>
                                <div className="flex bg-ui-750 p-1 rounded-md w-fit">
                                    <button
                                        onClick={() => handleChange('textAlign', 'left')}
                                        className={`p-1.5 rounded ${selectedElement.textAlign === 'left' || !selectedElement.textAlign ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                    >
                                        <AlignLeft size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleChange('textAlign', 'center')}
                                        className={`p-1.5 rounded ${selectedElement.textAlign === 'center' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                    >
                                        <AlignCenter size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleChange('textAlign', 'right')}
                                        className={`p-1.5 rounded ${selectedElement.textAlign === 'right' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                    >
                                        <AlignRight size={16} />
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-col gap-2">
                                <label className="text-xs text-gray-400 block">Style</label>
                                <div className="flex bg-ui-750 p-1 rounded-md w-fit gap-1">
                                    <button
                                        onClick={() => handleChange('fontWeight', selectedElement.fontWeight === 'bold' ? 'normal' : 'bold')}
                                        className={`p-1.5 rounded ${selectedElement.fontWeight === 'bold' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                        title="Bold"
                                    >
                                        <Bold size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleChange('fontStyle', selectedElement.fontStyle === 'italic' ? 'normal' : 'italic')}
                                        className={`p-1.5 rounded ${selectedElement.fontStyle === 'italic' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                        title="Italic"
                                    >
                                        <Italic size={16} />
                                    </button>
                                    <button
                                        onClick={() => handleChange('textDecoration', selectedElement.textDecoration === 'underline' ? 'none' : 'underline')}
                                        className={`p-1.5 rounded ${selectedElement.textDecoration === 'underline' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                        title="Underline"
                                    >
                                        <Underline size={16} />
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Font Family</label>
                                <select
                                    value={selectedElement.fontFamily || 'Arial'}
                                    onChange={(e) => handleChange('fontFamily', e.target.value)}
                                    className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                >
                                    <option value="Arial">Arial</option>
                                    <option value="Times New Roman">Times New Roman</option>
                                    <option value="Courier New">Courier New</option>
                                    <option value="Verdana">Verdana</option>
                                    <option value="Georgia">Georgia</option>
                                    <option value="Impact">Impact</option>
                                    <option value="Comic Sans MS">Comic Sans MS</option>
                                    <optgroup label="Web Fonts">
                                        {WEB_FONTS.map((f) => (
                                            <option key={f.family} value={f.value} style={{ fontFamily: f.value }}>{f.family}</option>
                                        ))}
                                    </optgroup>
                                </select>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-2">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Letter Spacing</label>
                                    <input
                                        type="number"
                                        step="0.5"
                                        value={selectedElement.letterSpacing || 0}
                                        onChange={(e) => handleChange('letterSpacing', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Line Height</label>
                                    <input
                                        type="number"
                                        step="0.1"
                                        min="0.1"
                                        value={selectedElement.lineHeight || 1.2}
                                        onChange={(e) => handleChange('lineHeight', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Text Animation (letter / word effects — Moving Letters catalog) */}
                {selectedElement.type === 'text' && (
                    <div className="space-y-2 border-t border-ui-700 pt-4">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Text Animation</label>
                            <button
                                onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'text' } }))}
                                className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 transition"
                                title="Browse all text animations in Animation Studio"
                            >
                                <Sparkles size={12} />
                                <span>Studio</span>
                            </button>
                        </div>
                        <select
                            value={selectedElement.textAnimation || ''}
                            onChange={(e) => updateElement(selectedElement.id, { textAnimation: e.target.value || undefined })}
                            className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                        >
                            <option value="">None</option>
                            {TEXT_ANIMATIONS.map((fx, i) => (
                                <option key={fx.id} value={fx.id}>{String(i + 1).padStart(2, '0')} · {fx.label}</option>
                            ))}
                        </select>
                        {selectedElement.textAnimation && (
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block" title="Seconds from the banner start before the text effect begins">Start (s)</label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.1"
                                        value={selectedElement.textAnimationDelay ?? 0}
                                        onChange={(e) => updateElement(selectedElement.id, { textAnimationDelay: Math.max(0, Number(e.target.value)) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block" title="Playback speed (1 = original timing)">Speed (×)</label>
                                    <input
                                        type="number"
                                        min="0.25"
                                        max="4"
                                        step="0.25"
                                        value={selectedElement.textAnimationSpeed ?? 1}
                                        onChange={(e) => updateElement(selectedElement.id, { textAnimationSpeed: Math.min(4, Math.max(0.25, Number(e.target.value) || 1)) })}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* Animation Controls */}
                <div className="space-y-3.5 border-t border-ui-700 pt-4">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Animation</label>
                        <button
                            onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }))}
                            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 transition"
                            title="Open Animation Studio Dialogue"
                        >
                            <Sparkles size={12} />
                            <span>Studio</span>
                        </button>
                    </div>

                    {/* Entrance Animation Dropdown & Trigger */}
                    <div>
                        <label className="text-xs text-gray-400 mb-1 block">Entrance (In)</label>
                        <div className="flex items-center gap-2">
                            <select
                                value={entranceValue}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    handleChange('enterAnimation', val === 'none' ? undefined : val);
                                    handleChange('animation', val === 'none' ? undefined : val);
                                }}
                                className="flex-1 border border-ui-600 rounded-lg px-2.5 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            >
                                <option value="none">None (Static)</option>
                                {entranceGroups.map((group) => (
                                    <optgroup key={group.label} label={group.label}>
                                        {group.options.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>

                            <button
                                onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }))}
                                className="p-1.5 rounded-lg bg-ui-750 border border-ui-550 text-amber-400 hover:bg-ui-600 transition shrink-0"
                                title="Browse all presets in Animation Studio"
                            >
                                <Sparkles size={14} />
                            </button>
                        </div>
                    </div>

                    {/* Duration & Delay */}
                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Duration (s)</label>
                            <input
                                type="number"
                                step="0.1"
                                min="0.1"
                                value={selectedElement.animationDuration || 0.8}
                                onChange={(e) => handleChange('animationDuration', Number(e.target.value))}
                                className="w-full border border-ui-600 rounded-lg px-2.5 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 font-mono"
                            />
                        </div>
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Delay (s)</label>
                            <input
                                type="number"
                                step="0.1"
                                min="0"
                                value={selectedElement.enterDelay ?? selectedElement.animationDelay ?? 0}
                                onChange={(e) => {
                                    const val = Number(e.target.value);
                                    handleChange('enterDelay', val);
                                    handleChange('animationDelay', val);
                                }}
                                className="w-full border border-ui-600 rounded-lg px-2.5 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 font-mono"
                            />
                        </div>
                    </div>

                    {/* Exit Animation (Optional) */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-xs text-gray-400 block">Exit Animation</label>
                            <span className="text-[10px] text-gray-500">Optional</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <select
                                value={exitValue}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    handleChange('exitAnimation', val === 'none' ? undefined : val);
                                }}
                                className="flex-1 border border-ui-600 rounded-lg px-2.5 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            >
                                <option value="none">None</option>
                                {exitGroups.map((group) => (
                                    <optgroup key={group.label} label={group.label}>
                                        {group.options.map((opt) => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </optgroup>
                                ))}
                            </select>

                            {selectedElement.exitAnimation && (
                                <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    placeholder="Exit at (s)"
                                    value={selectedElement.exitDelay || 0}
                                    onChange={(e) => handleChange('exitDelay', Number(e.target.value))}
                                    className="w-16 border border-ui-600 rounded-lg px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100 font-mono text-center shrink-0"
                                    title="Exit start delay in seconds"
                                />
                            )}
                        </div>
                    </div>

                    {/* End Behavior: stay on banner vs. disappear when the banner ends.
                        Only asked when the element plays an ENTRANCE but no EXIT: with
                        an exit preset the exit itself owns the ending, so the plain
                        stay/disappear choice would be meaningless (and is ignored by
                        the export, which uses the exit instead). */}
                    {hasEntrance && !hasExit && (
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">After animation ends</label>
                            <div className="grid grid-cols-2 gap-2">
                                {([
                                    { value: 'stay', label: 'Stay on banner', hint: 'Remains visible for the rest of the banner' },
                                    { value: 'hide', label: 'Disappear', hint: 'Fades out when the banner ends' },
                                ] as const).map((opt) => {
                                    const active = (selectedElement.endBehavior || 'stay') === opt.value;
                                    return (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            onClick={() => handleChange('endBehavior', opt.value)}
                                            title={opt.hint}
                                            className="px-2 py-1.5 text-[11px] font-medium rounded-lg border transition text-left"
                                            style={{
                                                background: active ? 'rgba(245, 158, 11, 0.12)' : 'rgb(var(--ui-800))',
                                                borderColor: active ? '#f59e0b' : 'rgb(var(--ui-600))',
                                                color: active ? '#fbbf24' : 'rgb(var(--gray-400))',
                                            }}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                            <p className="text-[10px] text-gray-500 mt-1 leading-snug">
                                {(selectedElement.endBehavior || 'stay') === 'stay'
                                    ? 'The element stays visible after its entrance.'
                                    : 'The element fades out when the banner ends.'}
                            </p>
                        </div>
                    )}

                    {/* Stagger Sequence Shortcut */}
                    <div className="border-t border-ui-700 pt-2.5">
                        <button
                            onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'sequence' } }))}
                            className="w-full bg-ui-750 hover:bg-ui-650 text-gray-300 border border-ui-600 rounded-xl px-3 py-2 text-xs font-medium transition flex items-center justify-center gap-1.5"
                        >
                            <Sparkles size={12} className="text-emerald-400" />
                            <span>Sequence & Stagger All Layers</span>
                        </button>
                    </div>
                </div>

                {/* Loop Animation — its own section: loop/emphasis preset + repeat count */}
                <div className="space-y-3 border-t border-ui-700 pt-4">
                    <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-gray-300 uppercase tracking-wider">Loop Animation</label>
                        <button
                            onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'loop' } }))}
                            className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 transition"
                            title="Browse all loop & emphasis presets in Animation Studio"
                        >
                            <Sparkles size={12} />
                            <span>Studio</span>
                        </button>
                    </div>

                    <div>
                        <label className="text-xs text-gray-400 mb-1 block">Loop &amp; Emphasis</label>
                        <select
                            value={loopValue}
                            onChange={(e) => {
                                const val = e.target.value;
                                handleChange('animation', val === 'none' ? undefined : val);
                                handleChange('animationLoop', val !== 'none');
                            }}
                            className="w-full border border-ui-600 rounded-lg px-2.5 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                        >
                            <option value="none">None</option>
                            {loopGroups.map((group) => (
                                <optgroup key={group.label} label={group.label}>
                                    {group.options.map((opt) => (
                                        <option key={opt.value} value={opt.value}>
                                            {opt.label}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                    </div>

                    {(isLoopMain || selectedElement.anim?.loop) ? (
                        <div>
                            <label className="text-xs text-gray-400 mb-1.5 block">Repeat</label>
                            <LoopCountControl
                                value={selectedElement.animationLoopCount}
                                onChange={(n) => handleChange('animationLoopCount', n)}
                                accent="#f59e0b"
                            />
                        </div>
                    ) : (
                        <p className="text-[10px] text-gray-500">Pick a loop preset to set how many times it repeats.</p>
                    )}
                </div>

                {/* Spin on top — keeps turning while the other animations play */}
                {canSpin(selectedElement) && (
                    <SpinControls
                        spin={selectedElement.spin}
                        totalDuration={totalDuration}
                        onChange={(next) => updateElement(selectedElement.id, { spin: next })}
                    />
                )}

                {/* Shadow */}
                {((selectedElement.type as string) === 'rect' || (selectedElement.type as string) === 'text') && (
                    <div className="space-y-4 border-t border-ui-700 pt-4 pb-2">
                        <label className="text-xs font-medium text-gray-400 uppercase">Shadow</label>
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Blur</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={selectedElement.shadowBlur || 0}
                                        onChange={(e) => handleChange('shadowBlur', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Color</label>
                                    <input
                                        type="color"
                                        value={selectedElement.shadowColor || '#000000'}
                                        onChange={(e) => handleChange('shadowColor', e.target.value)}
                                        className="w-full h-8 rounded cursor-pointer border-none bg-transparent"
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Offset X</label>
                                    <input
                                        type="number"
                                        value={selectedElement.shadowOffsetX || 0}
                                        onChange={(e) => handleChange('shadowOffsetX', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs text-gray-400 mb-1 block">Offset Y</label>
                                    <input
                                        type="number"
                                        value={selectedElement.shadowOffsetY || 0}
                                        onChange={(e) => handleChange('shadowOffsetY', Number(e.target.value))}
                                        className="w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

           

                {/* Standalone PI strip element: its own layer, its own z-order. */}
                {(selectedElement.type as string) === 'piStrip' && (
                    <div className="space-y-3 border-t border-ui-700 pt-4 pb-6">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">PI Strip</label>
                            {selectedElement.dockedIsiId ? (
                                <span className="bg-emerald-500/15 text-emerald-400 text-[10px] px-1.5 py-0.5 rounded-full font-bold">Pinned in ISI</span>
                            ) : (
                                <span className="bg-gray-100 text-gray-600 text-[10px] px-1.5 py-0.5 rounded-full font-bold">Separate Layer</span>
                            )}
                        </div>

                        {/* Dock to ISI: pins this strip end-to-end across the top
                            of the chosen tray; the ISI body scrolls beneath it. */}
                        <div>
                            <label className="text-[11px] text-gray-400 mb-1 block">Pin inside ISI tray</label>
                            <select
                                value={selectedElement.dockedIsiId || ''}
                                onChange={(e) => handleChange('dockedIsiId', e.target.value || undefined)}
                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            >
                                <option value="">Not pinned (separate layer)</option>
                                {elements.filter((t) => t.type === 'isiScroll' && t.visible !== false).map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name || `ISI ${t.id.slice(-4)}`} ({t.width || 300}×{t.height || 200})
                                    </option>
                                ))}
                            </select>
                            {selectedElement.dockedIsiId && (
                                <p className="text-[10px] text-emerald-400 mt-1 leading-relaxed">
                                    Pinned end-to-end across the tray's top — spans its full width and stays fixed while the ISI text scrolls underneath. Position/size on the canvas are ignored while pinned.
                                </p>
                            )}
                        </div>

                        <div>
                            <label className="text-[11px] text-gray-400 mb-1 block">Strip Text</label>
                            <input
                                type="text"
                                value={selectedElement.text || ''}
                                onChange={(e) => handleChange('text', e.target.value)}
                                placeholder="Prescribing Information"
                                className="w-full border border-ui-700 text-underlined rounded px-2 py-1.5 text-xs focus:border-red-500  bg-ui-800 text-gray-100"
                            />
                        </div>

                        <div>
                            <label className="text-[11px] text-gray-400 mb-1 block">Link URL</label>
                            <input
                                type="text"
                                value={selectedElement.linkUrl || ''}
                                onChange={(e) => handleChange('linkUrl', e.target.value || undefined)}
                                placeholder="https://.../prescribing_information.pdf"
                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                            />
                        </div>

                        <div>
                            <label className="text-[11px] text-gray-400 mb-1 block">Click Tag</label>
                            <ClickTagSelect
                                value={selectedElement.linkClickTag}
                                onChange={(value) => handleChange('linkClickTag', value)}
                            />
                            {boxAssignment?.name && (
                                <p className="text-[10px] text-emerald-400 mt-1 font-mono">
                                    &rarr; window.{boxAssignment.name}
                                </p>
                            )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-[11px] text-gray-400 mb-1 block">Bar BG</label>
                                <input
                                    type="color"
                                    value={selectedElement.piBackground || '#E8FFF9'}
                                    onChange={(e) => handleChange('piBackground', e.target.value)}
                                    className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] text-gray-400 mb-1 block">Text</label>
                                <input
                                    type="color"
                                    value={selectedElement.fill || '#000000'}
                                    onChange={(e) => handleChange('fill', e.target.value)}
                                    className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] text-gray-400 mb-1 block">Font Size</label>
                                <input
                                    type="number"
                                    value={selectedElement.fontSize || 10}
                                    onChange={(e) => handleChange('fontSize', Number(e.target.value))}
                                    className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                />
                            </div>
                            <div>
                                <label className="text-[11px] text-gray-400 mb-1 block">Align</label>
                                <select
                                    value={selectedElement.piAlign || 'left'}
                                    onChange={(e) => handleChange('piAlign', e.target.value)}
                                    className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                >
                                    <option value="left">Left</option>
                                    <option value="center">Center</option>
                                    <option value="right">Right</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight mb-1 block">Padding</label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {PI_PAD_FIELDS.map((field) => (
                                    <div key={field.key}>
                                        <label className="text-[10px] text-gray-500 mb-1 block">{field.label}</label>
                                        <input
                                            type="number"
                                            min={0}
                                            placeholder={String(piStrip[field.pad])}
                                            value={selectedElement[field.key] ?? ''}
                                            onChange={(e) => handleChange(field.key, e.target.value === '' ? undefined : Number(e.target.value))}
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>

                        <p className="text-[10px] text-gray-500 leading-relaxed">
                            This strip is an ordinary layer: drag it, resize it, or use the Layers panel to move it
                            above or below other elements. Its padding is its own and is never affected by the ISI
                            tray padding.
                        </p>
                    </div>
                )}

                {/* HTML Content Editor */}
                {(selectedElement.type as string) === 'html' && (
                    <div className="space-y-4 border-t border-ui-700 pt-4 pb-6">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">HTML Content</label>
                        </div>
                        
                        <div className="space-y-2">
                            <div>
                                <label className="text-xs text-gray-400 font-medium mb-1.5 block">HTML Code</label>
                                <textarea
                                    value={selectedElement.htmlContent || ''}
                                    onChange={(e) => handleChange('htmlContent', e.target.value)}
                                    rows={10}
                                    className="w-full border border-ui-600 rounded-lg px-3 py-2 text-sm focus:border-red-500 focus:ring-1 focus:ring-red-500/30 focus:outline-none resize-y bg-ui-800 transition-all font-mono"
                                    placeholder="<div>Your HTML here...</div>"
                                />
                            </div>
                        </div>
                    </div>
                )}

                {/* ISI Scroll Controls */}
                {(selectedElement.type as string) === 'isiScroll' && (
                    <div className="space-y-4 border-t border-ui-700 pt-4 pb-6">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-semibold text-gray-400 uppercase tracking-wider">ISI Pro Suite</label>
                  
                        </div>
                        
                        <div className="space-y-4">
                            {/* Content */}
                            <div>
                                <label className="text-xs text-gray-400 font-medium mb-1.5 block">ISI Text</label>
                                <IsiRichTextEditor
                                    value={selectedElement.isiText || ''}
                                    onChange={(html) => handleChange('isiText', html)}
                                    minHeight={180}
                                    maxHeight={360}
                                />

                                {/* Click tags for the links INSIDE the ISI text (medwatch,
                                    Prescribing Information, ...). Each anchor gets its own
                                    variable; unset entries fall back to auto-assignment. */}
                                <div className="pt-2 border-t border-ui-800">
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">
                                            ISI Section Links
                                        </label>
                                        <span className="text-[10px] text-gray-500">
                                            {isiAnchors.length} link{isiAnchors.length === 1 ? '' : 's'}
                                        </span>
                                    </div>

                                    {isiAnchors.length === 0 ? (
                                        <p className="text-[10px] text-gray-500">
                                            No links in the ISI text yet. Select some text and click the link button to make it clickable.
                                        </p>
                                    ) : (
                                        <div className="space-y-1.5">
                                            {isiAnchors.map((anchor) => {
                                                const anchorLink = linkPlan.byElementSlot[linkKey(selectedElement.id, 'isiText', anchor.index)];
                                                const anchorLabel = anchor.text || anchor.url || 'link';
                                                return (
                                                    <div key={anchor.index} className="rounded-md border border-ui-700 bg-ui-850 px-2 py-1.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span className="text-[11px] text-gray-200 truncate" title={anchor.url || 'No usable URL'}>
                                                                {anchorLabel}
                                                            </span>
                                                            <span className="text-[9px] text-gray-500 font-mono shrink-0">
                                                                #{anchor.index + 1}
                                                            </span>
                                                        </div>
                                                        <div className="mt-1">
                                                            <ClickTagSelect
                                                                value={selectedElement.isiTextClickTags?.[anchor.index]}
                                                                onChange={(value) => setIsiAnchorClickTag(anchor.index, value)}
                                                            />
                                                            {anchorLink?.name ? (
                                                                <p className="text-[10px] text-emerald-400 mt-0.5 font-mono">
                                                                    &rarr; window.{anchorLink.name}
                                                                </p>
                                                            ) : (
                                                                <p className="text-[10px] text-gray-500 mt-0.5">
                                                                    plain href (no variable free)
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* The PI strip is no longer part of the ISI tray. It is its own layer now,
                                so it can be placed and z-ordered independently. */}
                            <div className="space-y-2 border-t border-ui-700 pt-3">
                                <div className="flex items-center justify-between">
                                    <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">PI Strip</label>
                                    <span className="bg-gray-100 text-gray-600 text-[10px] px-1.5 py-0.5 rounded-full font-bold">Separate Layer</span>
                                </div>
                                <p className="text-[10px] text-gray-500 leading-relaxed">
                                    The Prescribing Information strip is its own element, listed in the Layers
                                    panel. Select it there to change its text, link, click tag, colours and
                                    padding, or add another one from the toolbar.
                                </p>
                            </div>

                            {/* Branding Section */}
                            <div className="space-y-2 border-t border-ui-700 pt-3">
                                <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">Logo / Branding</label>
                                <div className="grid grid-cols-1 gap-2">
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Logo Link URL</label>
                                        <input
                                            type="text"
                                            value={selectedElement.isiLogoLink || ''}
                                            onChange={(e) => handleChange('isiLogoLink', e.target.value)}
                                            placeholder="https://logo-click-through.com"
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-850 text-gray-100 mb-2"
                                        />
                                    </div>
                                    <div className="mb-2">
                                        <label className="text-[11px] text-gray-400 mb-1 block">Logo Click Tag</label>
                                        <ClickTagSelect
                                            value={selectedElement.isiLogoClickTag}
                                            onChange={(value) => handleChange('isiLogoClickTag', value)}
                                        />
                                        {linkAssignment(selectedElement.id, 'isiLogo')?.name && (
                                            <p className="text-[10px] text-emerald-400 mt-1 font-mono">
                                                → window.{linkAssignment(selectedElement.id, 'isiLogo')!.name}
                                            </p>
                                        )}
                                    </div>
                                    <div>
                                        <input
                                            type="text"
                                            value={selectedElement.isiLogoSrc || ''}
                                            onChange={(e) => handleChange('isiLogoSrc', e.target.value)}
                                            placeholder="https://... or upload below"
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-850 text-gray-100"
                                        />
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label className="flex-1 cursor-pointer">
                                            <input
                                                type="file"
                                                accept="image/*"
                                                className="hidden"
                                                onChange={async (e) => {
                                                    const file = e.target.files?.[0];
                                                    if (!file) return;
                                                    try {
                                                        const res = await uploadAndSaveAsset(file, undefined, projectId || undefined);
                                                        handleChange('isiLogoSrc', res.downloadUrl);
                                                    } catch (err) {
                                                        console.error('Failed to upload ISI logo:', err);
                                                    }
                                                    e.target.value = '';
                                                }}
                                            />
                                            <div className="text-center px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-medium rounded border border-red-500/30 transition-colors">
                                                Upload Logo
                                            </div>
                                        </label>
                                        {selectedElement.isiLogoSrc && (
                                            <button
                                                type="button"
                                                onClick={() => handleChange('isiLogoSrc', '')}
                                                title="Remove logo"
                                                className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium rounded border border-red-500/30 transition-colors"
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                    {selectedElement.isiLogoSrc && (
                                        <div className="bg-ui-800 rounded p-2 border border-ui-700 flex items-center justify-center">
                                            <img
                                                src={selectedElement.isiLogoSrc}
                                                alt="Logo preview"
                                                className="max-h-12 object-contain"
                                            />
                                        </div>
                                    )}
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Logo Width</label>
                                            <input
                                                type="number"
                                                title="Logo width in pixels"
                                                value={selectedElement.isiLogoWidth || 187}
                                                onChange={(e) => handleChange('isiLogoWidth', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Position</label>
                                            <select
                                                title="Logo position"
                                                value={selectedElement.isiLogoPosition || 'bottom'}
                                                onChange={(e) => handleChange('isiLogoPosition', e.target.value)}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            >
                                                <option value="top">Top</option>
                                                <option value="bottom">Bottom</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Styling Section */}
                            <div className="space-y-2 border-t border-ui-700 pt-3">
                                <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">Styling & Scroll</label>
                                <div className="grid grid-cols-2 gap-3">
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">BG Color</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={selectedElement.isiBackgroundColor || '#ffffff'}
                                                onChange={(e) => handleChange('isiBackgroundColor', e.target.value)}
                                                className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                            />
                                            <span className="text-[10px] text-gray-400 font-mono">{(selectedElement.isiBackgroundColor || '#ffffff').toUpperCase()}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3 mt-2">
                                    <div className="col-span-2">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <label className="text-[11px] text-gray-400 mb-1 block">Padding</label>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsiPaddingExpanded(!isiPaddingExpanded)}
                                                    className="text-[10px] text-gray-400 hover:text-gray-200 flex items-center gap-1"
                                                    title={isiPaddingExpanded ? 'Collapse' : 'Expand'}
                                                >
                                                    {isiPaddingExpanded ? (
                                                        <ChevronsUp size={12} />
                                                    ) : (
                                                        <ChevronsDown size={12} />
                                                    )}
                                                </button>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <label className="text-[10px] text-gray-400 mb-1 block">All Sides</label>
                                                    <input
                                                        type="number"
                                                        value={selectedElement.isiPadding ?? 10}
                                                        onChange={(e) => handleChange('isiPadding', Number(e.target.value))}
                                                        className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                    />
                                                </div>
                                            </div>
                                            {isiPaddingExpanded && (
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-ui-700">
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Top</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiPaddingTop ?? ''}
                                                            onChange={(e) => handleChange('isiPaddingTop', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Right</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiPaddingRight ?? ''}
                                                            onChange={(e) => handleChange('isiPaddingRight', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Bottom</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiPaddingBottom ?? ''}
                                                            onChange={(e) => handleChange('isiPaddingBottom', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Left</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiPaddingLeft ?? ''}
                                                            onChange={(e) => handleChange('isiPaddingLeft', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Margin Section */}
                                    <div className="col-span-2">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <label className="text-[11px] text-gray-400 mb-1 block">Margin</label>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsiMarginExpanded(!isiMarginExpanded)}
                                                    className="text-[10px] text-gray-400 hover:text-gray-200 flex items-center gap-1"
                                                    title={isiMarginExpanded ? 'Collapse' : 'Expand'}
                                                >
                                                    {isiMarginExpanded ? (
                                                        <ChevronsUp size={12} />
                                                    ) : (
                                                        <ChevronsDown size={12} />
                                                    )}
                                                </button>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2">
                                                <div>
                                                    <label className="text-[10px] text-gray-400 mb-1 block">All Sides</label>
                                                    <input
                                                        type="number"
                                                        value={selectedElement.isiMargin ?? 0}
                                                        onChange={(e) => handleChange('isiMargin', Number(e.target.value))}
                                                        className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                    />
                                                </div>
                                            </div>
                                            {isiMarginExpanded && (
                                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-ui-700">
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Top</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiMarginTop ?? ''}
                                                            onChange={(e) => handleChange('isiMarginTop', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Right</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiMarginRight ?? ''}
                                                            onChange={(e) => handleChange('isiMarginRight', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Bottom</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiMarginBottom ?? ''}
                                                            onChange={(e) => handleChange('isiMarginBottom', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                    <div>
                                                        <label className="text-[10px] text-gray-400 mb-1 block">Left</label>
                                                        <input
                                                            type="number"
                                                            value={selectedElement.isiMarginLeft ?? ''}
                                                            onChange={(e) => handleChange('isiMarginLeft', e.target.value === '' ? undefined : Number(e.target.value))}
                                                            placeholder="Auto"
                                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Track Color</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={selectedElement.isiScrollbarColor || '#006937'}
                                                onChange={(e) => handleChange('isiScrollbarColor', e.target.value)}
                                                className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                            />
                                            <span className="text-[10px] text-gray-400 font-mono">{(selectedElement.isiScrollbarColor || '#006937').toUpperCase()}</span>
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Indicator</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                value={selectedElement.isiScrollbarTrackColor || '#f2f2f2'}
                                                onChange={(e) => handleChange('isiScrollbarTrackColor', e.target.value)}
                                                className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                            />
                                            <span className="text-[10px] text-gray-400 font-mono">{(selectedElement.isiScrollbarTrackColor || '#f2f2f2').toUpperCase()}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-2 border-t border-ui-700 pt-3 mt-3">
                                    <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">Scrollbar Size &amp; Spacing</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Height (%)</label>
                                            <input
                                                type="number"
                                                title="Scrollbar height as a percent of the content body"
                                                min={1}
                                                max={100}
                                                value={selectedElement.isiScrollbarHeight ?? 66}
                                                onChange={(e) => handleChange('isiScrollbarHeight', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Width (px)</label>
                                            <input
                                                type="number"
                                                title="Scrollbar width in pixels"
                                                value={selectedElement.isiScrollbarWidth ?? 8}
                                                onChange={(e) => handleChange('isiScrollbarWidth', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Padding</label>
                                            <input
                                                type="number"
                                                title="Padding inside the scrollbar track"
                                                value={selectedElement.isiScrollbarPadding ?? 0}
                                                onChange={(e) => handleChange('isiScrollbarPadding', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Margin Top</label>
                                            <input
                                                type="number"
                                                title="Offset the scrollbar from the top (defaults to 5px)"
                                                value={selectedElement.isiScrollbarMarginTop ?? 5}
                                                onChange={(e) => handleChange('isiScrollbarMarginTop', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[11px] text-gray-400 mb-1 block">Margin Right</label>
                                            <input
                                                type="number"
                                                title="Offset the scrollbar from the right edge"
                                                value={selectedElement.isiScrollbarMarginRight ?? 3}
                                                onChange={(e) => handleChange('isiScrollbarMarginRight', Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Typography Section */}
                            <div className="space-y-2 border-t border-ui-700 pt-3">
                                <label className="text-[10px] text-gray-400 uppercase font-bold tracking-tight">ISI Typography</label>

                                <div className="grid grid-cols-2 gap-2">
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Font Size</label>
                                        <input
                                            type="number"
                                            min="6"
                                            title="ISI font size"
                                            value={selectedElement.fontSize || 12}
                                            onChange={(e) => handleChange('fontSize', Number(e.target.value))}
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Font Color</label>
                                        <div className="flex items-center gap-2">
                                            <input
                                                type="color"
                                                title="ISI font color"
                                                value={selectedElement.fill || '#000000'}
                                                onChange={(e) => handleChange('fill', e.target.value)}
                                                className="w-6 h-6 rounded cursor-pointer border border-ui-700 shadow-sm"
                                            />
                                            <span className="text-[10px] text-gray-400 font-mono">{(selectedElement.fill || '#000000').toUpperCase()}</span>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-2">
                                    <label className="text-[11px] text-gray-400 mb-1 block">Font Style</label>
                                    <div className="flex bg-ui-750 p-1 rounded-md w-fit gap-1">
                                        <button
                                            onClick={() => handleChange('isiFontWeight', selectedElement.isiFontWeight === 'bold' ? 'normal' : 'bold')}
                                            className={`p-1.5 rounded ${selectedElement.isiFontWeight === 'bold' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                            title="Bold"
                                        >
                                            <Bold size={14} />
                                        </button>
                                        <button
                                            onClick={() => handleChange('isiFontStyle', selectedElement.isiFontStyle === 'italic' ? 'normal' : 'italic')}
                                            className={`p-1.5 rounded ${selectedElement.isiFontStyle === 'italic' ? 'bg-ui-850 shadow-sm text-red-500' : 'text-gray-400'}`}
                                            title="Italic"
                                        >
                                            <Italic size={14} />
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-2 mt-2">
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Line Height</label>
                                        <input
                                            type="number"
                                            step="0.1"
                                            min={0.5}
                                            max={4}
                                            title="Line height of the whole ISI (× font size). Leave empty for the standard 14px lines. Single paragraphs can be changed in the ISI text toolbar."
                                            placeholder="Auto"
                                            value={selectedElement.isiLineHeight ?? ''}
                                            onChange={(e) => handleChange('isiLineHeight', e.target.value === '' ? undefined : Number(e.target.value))}
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-[11px] text-gray-400 mb-1 block">Spacing</label>
                                        <input
                                            type="number"
                                            step="0.1"
                                            title="Letter spacing"
                                            value={selectedElement.isiLetterSpacing || 0}
                                            onChange={(e) => handleChange('isiLetterSpacing', Number(e.target.value))}
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-2 mt-2">
                                    <div className="col-span-2">
                                        <label className="text-[11px] text-gray-400 mb-1 block">Font Family</label>
                                        <select
                                            title="Font family"
                                            value={selectedElement.isiFontFamily || 'Arial, Helvetica, sans-serif'}
                                            onChange={(e) => handleChange('isiFontFamily', e.target.value)}
                                            className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                        >
                                            <option value="Arial, Helvetica, sans-serif">Sans Serif (System)</option>
                                            <option value="'Times New Roman', serif">Times New Roman</option>
                                            <option value="'Courier New', monospace">Courier New</option>
                                            <option value="Georgia, serif">Georgia</option>
                                            <option value="Verdana, sans-serif">Verdana</option>
                                            <option value="'Trebuchet MS', sans-serif">Trebuchet MS</option>
                                            <option value="'Lucida Sans', sans-serif">Lucida Sans</option>
                                            <option value="Tahoma, sans-serif">Tahoma</option>
                                            <option value="Impact, sans-serif">Impact</option>
                                            <option value="'Comic Sans MS', cursive">Comic Sans MS</option>
                                            <optgroup label="Web Fonts">
                                                {WEB_FONTS.map((f) => (
                                                    <option key={f.family} value={f.value} style={{ fontFamily: f.value }}>{f.family}</option>
                                                ))}
                                            </optgroup>
                                        </select>
                                    </div>
                                </div>

                                {/* Bullet list spacing. Exported by the same helper that
                                    styles the canvas overlay, so the preview and the
                                    downloaded banner always match. */}
                                <div className="mt-2 pt-2 border-t border-ui-800">
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-[11px] text-gray-400">Bullet Spacing</label>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (!selectedElement) return;
                                                updateElement(selectedElement.id, {
                                                    isiBulletSpacing: undefined,
                                                    isiBulletIndent: undefined,
                                                    isiBulletGap: undefined,
                                                });
                                            }}
                                            title="Reset bullet spacing to the default"
                                            className="text-[10px] text-gray-500 hover:text-red-500 transition"
                                        >
                                            Reset
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        <div>
                                            <label className="text-[10px] text-gray-500 mb-1 block" title="Vertical gap between bullet items">Gap</label>
                                            <input
                                                type="number"
                                                min={0}
                                                step={1}
                                                value={bulletSpacing.spacing}
                                                onChange={(e) => handleChange('isiBulletSpacing', e.target.value === '' ? undefined : Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-gray-500 mb-1 block" title="Left indent of the bullet list">Indent</label>
                                            <input
                                                type="number"
                                                min={0}
                                                step={1}
                                                value={bulletSpacing.indent}
                                                onChange={(e) => handleChange('isiBulletIndent', e.target.value === '' ? undefined : Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-[10px] text-gray-500 mb-1 block" title="Gap between the bullet glyph and the text">Bullet Gap</label>
                                            <input
                                                type="number"
                                                min={0}
                                                step={1}
                                                value={bulletSpacing.gap}
                                                onChange={(e) => handleChange('isiBulletGap', e.target.value === '' ? undefined : Number(e.target.value))}
                                                className="w-full border border-ui-700 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-2 border-t border-ui-800 space-y-2">
                                <div className="flex items-center gap-2">
                                    <input
                                        type="checkbox"
                                        id="isiAutoStart"
                                        checked={selectedElement.isiAutoStart !== false}
                                        onChange={(e) => handleChange('isiAutoStart', e.target.checked)}
                                        className="rounded border-ui-550 text-red-500 focus:ring-red-500 h-3 w-3"
                                    />
                                    <label htmlFor="isiAutoStart" className="text-[11px] text-gray-200 font-medium" title="Automatically scroll the ISI content. Runs on the ISI tray's own timeline — independent of the banner animation.">
                                        Auto ISI Scroll
                                    </label>
                                </div>

                                {/* Start delay + scroll duration for the auto-scroll (ISI's own clock) */}
                                <div className="flex items-center gap-2 pl-5">
                                    <label className="text-[11px] text-gray-300 whitespace-nowrap" title="Seconds the ISI tray waits (holding at the top) before the auto-scroll begins. Measured on the ISI tray's own clock — independent of the banner animation.">
                                        Start scrolling at
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        step={0.1}
                                        value={selectedElement.isiStartDelay || 0}
                                        onChange={(e) => handleChange('isiStartDelay', Math.max(0, Number(e.target.value) || 0))}
                                        title="Seconds the ISI tray waits (holding at the top) before the auto-scroll begins. Measured on the ISI tray's own clock — independent of the banner animation."
                                        className="w-16 border border-ui-700 rounded px-2 py-1 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                    <span className="text-[11px] text-gray-400">secs</span>
                                </div>
                                <div className="flex items-center gap-2 pl-5">
                                    <label className="text-[11px] text-gray-300 whitespace-nowrap" title="How long (seconds) the ISI content takes to scroll top→bottom before resetting to the top (ISI tray's own timeline)">
                                        Scroll duration
                                    </label>
                                    <input
                                        type="number"
                                        min={1}
                                        step={1}
                                        value={selectedElement.isiScrollDuration || 60}
                                        onChange={(e) => handleChange('isiScrollDuration', Math.max(1, Number(e.target.value) || 60))}
                                        title="How long (seconds) the ISI content takes to scroll top→bottom before resetting to the top (ISI tray's own timeline)"
                                        className="w-16 border border-ui-700 rounded px-2 py-1 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                    <span className="text-[11px] text-gray-400">secs</span>
                                    <span className="text-[10px] text-gray-500">· then holds</span>
                                </div>
                                <div className="flex items-center gap-2 pl-5">
                                    <label className="text-[11px] text-gray-300 whitespace-nowrap" title="Seconds the ISI tray holds at the bottom after the content has fully scrolled, before it resets to the top. Measured on the ISI tray's own clock — independent of the banner animation.">
                                        Hold at bottom
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        step={0.5}
                                        value={selectedElement.isiHoldDuration ?? 3}
                                        onChange={(e) => handleChange('isiHoldDuration', Math.max(0, Number(e.target.value) || 0))}
                                        title="Seconds the ISI tray holds at the bottom after the content has fully scrolled, before it resets to the top. Measured on the ISI tray's own clock — independent of the banner animation."
                                        className="w-16 border border-ui-700 rounded px-2 py-1 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100"
                                    />
                                    <span className="text-[11px] text-gray-400">secs</span>
                                    <span className="text-[10px] text-gray-500">· then resets to top</span>
                                </div>
                                <p className="text-[10px] text-gray-500 pl-5 leading-snug">
                                    Hovering the tray pauses the scroll in preview and in the downloaded HTML.
                                </p>
                            </div>
                         </div>
                     </div>
                 )}
             </div>
         </div>
  
    );
};
