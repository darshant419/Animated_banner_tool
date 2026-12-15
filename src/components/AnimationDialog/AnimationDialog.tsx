import React, { useState, useMemo } from 'react';
import {
    X, Sparkles, Search, Layers,
    ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
    ArrowUpLeft, ArrowUpRight, ArrowDownLeft, ArrowDownRight,
    Dot, Check, Zap, FastForward, RefreshCw, Type, Pin,
} from 'lucide-react';
import { useDesignStore, getSelectedIds, type DesignElement } from '../../store/designStore';
import {
    animationLabel,
    getPresetsForTab,
    getDirectionVariants,
    getActiveDirection,
    resolvePresetForDirection,
    isAnimistaLoop,
    getAnimistaDef,
    type AnimationDirection,
} from '../../utils/animations';
import { applyStaggeredDelays, pinAnimationStart, type PinTab, type StaggerOrder } from '../../utils/keyframes';
import { getTextAnimation } from '../../utils/textAnimations';
import { TextAnimationPanel } from './TextAnimationPanel';
import { LoopCountControl } from '../Animation/LoopCountControl';

export type AnimationStudioTab = 'in' | 'out' | 'loop' | 'text' | 'sequence';

interface AnimationDialogProps {
    isOpen: boolean;
    onClose: () => void;
    initialTab?: AnimationStudioTab;
    /** Second the Studio was opened at (playhead / double-clicked time): new animations start here. */
    pinTime?: number;
}

// TheBrief-style color accents per animation type
const TAB_META = {
    in: { color: '#1bbfa7', bg: '#1bbfa715', border: '#1bbfa730', label: 'Entrance', icon: <Zap size={13} /> },
    loop: { color: '#9b7df8', bg: '#9b7df815', border: '#9b7df830', label: 'Loop & Emphasis', icon: <RefreshCw size={13} /> },
    out: { color: '#e4567d', bg: '#e4567d15', border: '#e4567d30', label: 'Exit', icon: <FastForward size={13} /> },
    text: { color: '#f5b942', bg: '#f5b94215', border: '#f5b94230', label: 'Text Animation', icon: <Type size={13} /> },
    sequence: { color: '#9b7df8', bg: '#9b7df815', border: '#9b7df830', label: 'Sequence', icon: <Layers size={13} /> },
};

const EASING_PRESETS = [
    { id: 'power2.out', label: 'Smooth' },
    { id: 'power3.out', label: 'Snappy' },
    { id: 'back.out', label: 'Bounce' },
    { id: 'elastic.out', label: 'Spring' },
    { id: 'bounce.out', label: 'Rubber' },
    { id: 'expo.out', label: 'Expo' },
    { id: 'sine.inOut', label: 'Sine' },
    { id: 'linear', label: 'Linear' },
];

/** 3x3 direction pad. Availability per preset comes from the catalog, not from guessing. */
const DIRECTION_PAD: { id: AnimationDirection; icon: React.ReactNode; label: string }[] = [
    { id: 'tl', icon: <ArrowUpLeft size={13} />, label: 'Top-Left' },
    { id: 'top', icon: <ArrowUp size={13} />, label: 'Top' },
    { id: 'tr', icon: <ArrowUpRight size={13} />, label: 'Top-Right' },
    { id: 'left', icon: <ArrowLeft size={13} />, label: 'Left' },
    { id: 'center', icon: <Dot size={17} />, label: 'Center' },
    { id: 'right', icon: <ArrowRight size={13} />, label: 'Right' },
    { id: 'bl', icon: <ArrowDownLeft size={13} />, label: 'Bottom-Left' },
    { id: 'bottom', icon: <ArrowDown size={13} />, label: 'Bottom' },
    { id: 'br', icon: <ArrowDownRight size={13} />, label: 'Bottom-Right' },
];

export const AnimationDialog: React.FC<AnimationDialogProps> = ({
    isOpen,
    onClose,
    initialTab = 'in',
    pinTime = 0,
}) => {
    const {
        elements,
        selectedId,
        selectedIds,
        updateElements,
    } = useDesignStore();

    // Every selected layer: one, or a whole group / multi-selection. Presets
    // and timing apply to all of them; the first one is shown in the controls.
    const targets = useMemo(() => {
        const ids = getSelectedIds({ selectedId, selectedIds });
        return elements.filter((el) => ids.includes(el.id));
    }, [elements, selectedId, selectedIds]);
    const selectedElement: DesignElement | undefined = targets[0];
    const isMulti = targets.length >= 2;
    const wholeGroupName = useMemo(() => {
        const gid = targets[0]?.groupId;
        if (!isMulti || !gid || !targets.every((el) => el.groupId === gid)) return null;
        return elements.filter((el) => el.groupId === gid).length === targets.length ? targets[0].groupName || 'Group' : null;
    }, [elements, targets, isMulti]);

    /** Patches every target in one undo step (a function patch is evaluated per layer). */
    const updateTargets = (patch: Partial<DesignElement> | ((el: DesignElement) => Partial<DesignElement>), only = targets) => {
        if (only.length === 0) return;
        updateElements(Object.fromEntries(only.map((el) => [el.id, typeof patch === 'function' ? patch(el) : patch])));
    };
    const updateElement = (id: string, patch: Partial<DesignElement>) => updateElements({ [id]: patch });

    // Group timing: entrances start together, or one by one `groupStep` apart
    // (in layer order), from the earliest entrance of the selection.
    const enterDelayOf = (el: DesignElement) => el.enterDelay ?? el.animationDelay ?? 0;
    const groupStart = targets.length ? Math.min(...targets.map(enterDelayOf)) : 0;
    const detectedStep = isMulti ? Math.round((enterDelayOf(targets[1]) - enterDelayOf(targets[0])) * 100) / 100 : 0;
    const [groupStep, setGroupStep] = useState(detectedStep > 0 ? detectedStep : 0.2);
    const groupPlaysTogether = isMulti && targets.every((el) => Math.abs(enterDelayOf(el) - groupStart) < 0.001);
    const setGroupTiming = (together: boolean, step = groupStep) =>
        updateTargets((el) => {
            const delay = Math.round((groupStart + (together ? 0 : targets.indexOf(el) * step)) * 100) / 100;
            // A lone preset on `animation` reads its delay from animationDelay too.
            return !el.enterAnimation && el.animation ? { enterDelay: delay, animationDelay: delay } : { enterDelay: delay };
        });

    const [activeTab, setActiveTab] = useState<AnimationStudioTab>(initialTab);
    // Pin: a picked animation starts at the second the Studio was opened at.
    // On by default unless that was the very start of the banner.
    const [pinOn, setPinOn] = useState(pinTime > 0.04);
    const pinTab = activeTab === 'in' || activeTab === 'loop' || activeTab === 'out' || activeTab === 'text' ? activeTab : null;
    /** Timing patch that starts the `tab` animation of `el` (already carrying `updates`) at the pin. */
    const pinPatch = (el: DesignElement, tab: PinTab, updates: Partial<DesignElement>): Partial<DesignElement> => {
        if (!pinOn) return {};
        // A group keeps its stagger: the earliest entrance lands on the pin.
        const time = tab === 'in' && isMulti ? pinTime + (enterDelayOf(el) - groupStart) : pinTime;
        return pinAnimationStart({ ...el, ...updates }, tab, time).patch;
    };
    // Where the current tab's animation would really start (a loop / exit
    // waits for the entrance to finish).
    const pinnedStart = pinOn && pinTab && selectedElement
        ? pinAnimationStart(selectedElement, pinTab, pinTime).start
        : null;
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedCategory, setSelectedCategory] = useState<string>('All');
    const [staggerGap, setStaggerGap] = useState(0.2);
    const [staggerOrder, setStaggerOrder] = useState<StaggerOrder>('bottomToTop');
    const [staggerTarget, setStaggerTarget] = useState<'enter' | 'main'>('enter');

    const currentPreset = useMemo(() => {
        if (!selectedElement) return 'none';
        if (activeTab === 'in') return selectedElement.enterAnimation || selectedElement.animation || 'none';
        if (activeTab === 'out') return selectedElement.exitAnimation || 'none';
        if (activeTab === 'loop') {
            // Loop/emphasis presets live on `animation` (with `animationLoop`),
            // but that field is also a legacy entrance fallback — only report it
            // here when it really is a loop preset so the chip highlights correctly.
            const main = selectedElement.animation;
            return main && main !== 'none' && isAnimistaLoop(main) ? main : 'none';
        }
        return 'none';
    }, [selectedElement, activeTab]);


    const currentDuration = selectedElement?.animationDuration || 0.8;
    const currentDelay = activeTab === 'in'
        ? (isMulti ? groupStart : (selectedElement?.enterDelay ?? selectedElement?.animationDelay ?? 0))
        : activeTab === 'loop'
        ? (selectedElement?.animationDelay ?? 0)
        : (selectedElement?.exitDelay || 0);
    const currentEasing = activeTab === 'out'
        ? selectedElement?.exitEasing
        : selectedElement?.enterEasing;

    /** Direction variants that really exist in the catalog for the current preset. */
    const directionVariants = useMemo(
        () => (currentPreset === 'none' ? {} : getDirectionVariants(currentPreset)),
        [currentPreset],
    );
    const activeDirection = currentPreset === 'none' ? null : getActiveDirection(currentPreset);
    const hasDirections = Object.keys(directionVariants).length > 0;

    const tabPresets = useMemo(
        () => (activeTab === 'text' || activeTab === 'sequence' ? [] : getPresetsForTab(activeTab)),
        [activeTab],
    );

    const availableCategories = useMemo(() => {
        const cats = new Set<string>();
        tabPresets.forEach((p) => cats.add(p.category));
        return ['All', ...Array.from(cats)];
    }, [tabPresets]);

    const filteredPresets = useMemo(() => {
        return tabPresets.filter((p) => {
            const matchesSearch =
                searchQuery === '' ||
                p.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
                p.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
                p.category.toLowerCase().includes(searchQuery.toLowerCase());
            const matchesCat = selectedCategory === 'All' || p.category === selectedCategory;
            return matchesSearch && matchesCat;
        });
    }, [tabPresets, searchQuery, selectedCategory]);

    const handleSelectPreset = (presetId: string) => {
        if (!selectedElement) return;
        if (activeTab === 'in') {
            // An entrance must not destroy a running loop: the legacy
            // `animation` field is only rewritten when no loop is active.
            updateTargets((el) => {
                const updates: Partial<DesignElement> = {
                    enterAnimation: presetId === 'none' ? undefined : presetId,
                };
                if (!(el.animationLoop === true)) {
                    updates.animation = presetId === 'none' ? undefined : presetId;
                    updates.animationLoop = false;
                }
                return presetId === 'none' ? updates : { ...updates, ...pinPatch(el, 'in', updates) };
            });
            return;
        }
        if (activeTab === 'loop') {
            // Presets with their own pacing (Ken Burns: 5s, once, then hold)
            // start from it; the duration / loop count stay editable after.
            const def = presetId === 'none' ? undefined : getAnimistaDef(presetId);
            updateTargets((el) => {
                const updates: Partial<DesignElement> = {
                    animation: presetId === 'none' ? undefined : presetId,
                    animationLoop: presetId !== 'none',
                    ...(def?.defaultDuration ? { animationDuration: def.defaultDuration } : {}),
                    ...(def?.defaultPlays ? { animationLoopCount: def.defaultPlays } : {}),
                };
                return presetId === 'none' ? updates : { ...updates, ...pinPatch(el, 'loop', updates) };
            });
            return;
        }
        if (activeTab === 'out') {
            updateTargets((el) => {
                const updates: Partial<DesignElement> = { exitAnimation: presetId === 'none' ? undefined : presetId };
                return presetId === 'none' ? updates : { ...updates, ...pinPatch(el, 'out', updates) };
            });
            return;
        }
    };

    const handleDirectionSelect = (dir: AnimationDirection) => {
        if (!selectedElement || currentPreset === 'none') return;
        // Resolved against the real catalog: a direction with no sibling preset
        // simply does nothing (and is disabled in the pad) instead of writing an
        // id that does not exist.
        const next = resolvePresetForDirection(currentPreset, dir);
        if (!next || next === currentPreset) return;
        handleSelectPreset(next);
    };

    const handleEasingSelect = (easingId?: string) => {
        if (!selectedElement) return;
        if (activeTab === 'out') updateTargets({ exitEasing: easingId });
        else updateTargets({ enterEasing: easingId });
    };

    // The sequencer works on the selected group / layers, or the whole banner.
    const sequenceTargets = isMulti ? targets : elements;
    const handleApplyStagger = () => {
        // A selection keeps its start time; the whole banner starts at 0.
        const offset = isMulti ? groupStart : 0;
        const updates = applyStaggeredDelays(sequenceTargets, staggerGap, staggerTarget === 'enter', staggerOrder);
        const patches: Record<string, Partial<DesignElement>> = {};
        updates.forEach((u) => {
            if (!u.id) return;
            patches[u.id] = staggerTarget === 'enter'
                ? { enterDelay: Math.round(((u.enterDelay || 0) + offset) * 100) / 100 }
                : { animationDelay: Math.round(((u.animationDelay || 0) + offset) * 100) / 100 };
        });
        updateElements(patches);
    };

    const handleApplyToAll = () => {
        if (!selectedElement || currentPreset === 'none') return;
        elements.forEach((el) => {
            if (activeTab === 'in') {
                const updates: Partial<DesignElement> = {
                    enterAnimation: currentPreset,
                    animationDuration: currentDuration,
                };
                if (!(el.animationLoop === true)) {
                    updates.animation = currentPreset;
                    updates.animationLoop = false;
                }
                updateElement(el.id, updates);
            } else if (activeTab === 'loop') {
                updateElement(el.id, { animation: currentPreset, animationLoop: true, animationDuration: currentDuration });
            } else if (activeTab === 'out') {
                updateElement(el.id, { exitAnimation: currentPreset });
            }
        });
    };

    if (!isOpen) return null;

    const accent = TAB_META[activeTab] ?? TAB_META.in;

    return (
        <div
            className="fixed inset-0 z-[10000] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }}
            onClick={onClose}
        >
            <div
                className="flex flex-col overflow-hidden"
                style={{
                    width: 960,
                    maxWidth: '95vw',
                    height: '88vh',
                    maxHeight: 780,
                    background: 'rgb(var(--ui-925))',
                    border: '1px solid rgb(var(--ui-750))',
                    borderRadius: 16,
                    boxShadow: '0 32px 80px rgba(0,0,0,0.7)',
                    color: 'rgb(var(--ui-100))',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                {/* ── Header ──────────────────────────────────────────────── */}
                <div
                    className="flex items-center justify-between px-5 shrink-0"
                    style={{ height: 60, background: 'rgb(var(--ui-950))', borderBottom: '1px solid rgb(var(--ui-800))' }}
                >
                    <div className="flex items-center gap-3">
                        <div
                            className="w-9 h-9 rounded-xl flex items-center justify-center"
                            style={{
                                background: `linear-gradient(135deg, ${accent.color}30, ${accent.color}10)`,
                                border: `1px solid ${accent.border}`,
                            }}
                        >
                            <Sparkles size={17} style={{ color: accent.color }} />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h2 className="text-sm font-bold" style={{ color: 'rgb(var(--ui-75))', letterSpacing: '-0.01em' }}>
                                    Animation Studio
                                </h2>
                                {selectedElement ? (
                                    <span
                                        className="text-[10px] px-2 py-0.5 rounded-full font-medium"
                                        style={{
                                            background: 'rgb(var(--ui-800))',
                                            border: '1px solid rgb(var(--ui-650))',
                                            color: 'rgb(var(--ui-300))',
                                        }}
                                    >
                                        {wholeGroupName
                                            ? `${wholeGroupName} · ${targets.length} layers`
                                            : isMulti ? `${targets.length} layers` : selectedElement.name || selectedElement.type}
                                    </span>
                                ) : (
                                    <span className="text-[10px] font-medium" style={{ color: '#f0a050' }}>
                                        Select a layer first
                                    </span>
                                )}
                            </div>
                            <p className="text-[10px] mt-0.5" style={{ color: 'rgb(var(--ui-450))' }}>
                                Entrance · Exit · Emphasis · Stagger sequences
                            </p>
                        </div>
                    </div>

                    <button
                        onClick={onClose}
                        className="p-2 rounded-lg transition"
                        style={{ color: 'rgb(var(--ui-400))' }}
                        onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = 'rgb(var(--ui-100))'; (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-800))'; }}
                        onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = 'rgb(var(--ui-400))'; (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* ── Tab nav ──────────────────────────────────────────────── */}
                <div
                    className="flex items-center px-3 sm:px-5 gap-1 shrink-0 overflow-x-auto"
                    style={{ height: 46, background: 'rgb(var(--ui-925))', borderBottom: '1px solid rgb(var(--ui-800))', scrollbarWidth: 'none' }}
                >
                    {(['in', 'loop', 'out', 'text', 'sequence'] as const).map((t) => {
                        const meta = TAB_META[t];
                        const active = activeTab === t;
                        return (
                            <button
                                key={t}
                                onClick={() => { setActiveTab(t); setSelectedCategory('All'); setSearchQuery(''); }}
                                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                                style={{
                                    background: active ? meta.bg : 'transparent',
                                    border: `1px solid ${active ? meta.border : 'transparent'}`,
                                    color: active ? meta.color : 'rgb(var(--ui-400))',
                                }}
                            >
                                <span style={{ color: active ? meta.color : 'rgb(var(--ui-450))' }}>{meta.icon}</span>
                                {meta.label}
                                {active && (
                                    <span
                                        className="w-1.5 h-1.5 rounded-full"
                                        style={{ background: meta.color }}
                                    />
                                )}
                            </button>
                        );
                    })}
                    {pinTab && selectedElement && (
                        <button
                            data-studio-pin
                            aria-pressed={pinOn}
                            onClick={() => setPinOn((v) => !v)}
                            className="ml-auto shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition"
                            style={{
                                background: pinOn ? 'rgba(245, 158, 11, 0.14)' : 'transparent',
                                border: `1px solid ${pinOn ? 'rgba(245, 158, 11, 0.55)' : 'rgb(var(--ui-700))'}`,
                                color: pinOn ? '#f59e0b' : 'rgb(var(--ui-400))',
                            }}
                            title={pinOn
                                ? `A picked animation starts at ${pinTime.toFixed(2)}s (where the playhead was). Click to keep each animation's own timing instead.`
                                : `Click to start picked animations at ${pinTime.toFixed(2)}s (where the playhead was)`}
                        >
                            <Pin size={12} />
                            {pinOn ? `Starts at ${pinTime.toFixed(2)}s` : `Pin to ${pinTime.toFixed(2)}s`}
                            {pinOn && pinnedStart !== null && pinnedStart > pinTime + 0.005 && (
                                <span style={{ color: 'rgb(var(--ui-400))' }}>· after entrance, {pinnedStart.toFixed(2)}s</span>
                            )}
                        </button>
                    )}
                </div>

                {/* ── Content ──────────────────────────────────────────────── */}
                {activeTab === 'text' ? (
                    <TextAnimationPanel
                        element={targets.find((el) => el.type === 'text') || selectedElement}
                        onChange={(patch) => updateTargets(
                            (el) => (patch.textAnimation ? { ...patch, ...pinPatch(el, 'text', patch) } : patch),
                            targets.filter((el) => el.type === 'text'),
                        )}
                    />
                ) : activeTab !== 'sequence' ? (
                    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-y-auto md:overflow-visible">
                        {/* Left: search + grid */}
                        <div className="flex-1 flex flex-col min-w-0 min-h-[320px] md:min-h-0 md:border-r border-ui-800">
                            {/* Search + categories */}
                            <div
                                className="px-4 py-3 space-y-2 shrink-0"
                                style={{ background: 'rgb(var(--ui-950))', borderBottom: '1px solid rgb(var(--ui-800))' }}
                            >
                                {/* Search */}
                                <div className="relative">
                                    <Search
                                        size={13}
                                        className="absolute"
                                        style={{ left: 10, top: '50%', transform: 'translateY(-50%)', color: 'rgb(var(--ui-450))' }}
                                    />
                                    <input
                                        type="text"
                                        placeholder="Search animations…"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="w-full text-xs focus:outline-none"
                                        style={{
                                            background: 'rgb(var(--ui-900))',
                                            border: '1px solid rgb(var(--ui-700))',
                                            borderRadius: 8,
                                            padding: '7px 32px',
                                            color: 'rgb(var(--ui-150))',
                                        }}
                                        onFocus={(e) => (e.target.style.borderColor = accent.color)}
                                        onBlur={(e) => (e.target.style.borderColor = 'rgb(var(--ui-700))')}
                                    />
                                    {searchQuery && (
                                        <button
                                            onClick={() => setSearchQuery('')}
                                            className="absolute"
                                            style={{ right: 10, top: '50%', transform: 'translateY(-50%)', color: 'rgb(var(--ui-400))' }}
                                        >
                                            <X size={13} />
                                        </button>
                                    )}
                                </div>

                                {/* Category chips */}
                                <div className="flex items-center gap-1 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
                                    {availableCategories.map((cat) => {
                                        const active = selectedCategory === cat;
                                        return (
                                            <button
                                                key={cat}
                                                onClick={() => setSelectedCategory(cat)}
                                                className="px-2.5 py-1 rounded-lg text-[10px] font-medium whitespace-nowrap transition"
                                                style={{
                                                    background: active ? `${accent.color}20` : 'rgb(var(--ui-900))',
                                                    border: `1px solid ${active ? accent.border : 'rgb(var(--ui-750))'}`,
                                                    color: active ? accent.color : 'rgb(var(--ui-400))',
                                                    flexShrink: 0,
                                                }}
                                            >
                                                {cat}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Preset grid */}
                            <div
                                className="flex-1 p-3 overflow-y-auto"
                                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8, alignContent: 'start', background: 'rgb(var(--ui-950))' }}
                            >
                                {/* None card */}
                                <button
                                    onClick={() => handleSelectPreset('none')}
                                    className="flex flex-col justify-between text-left transition"
                                    style={{
                                        height: 76,
                                        padding: '10px 12px',
                                        borderRadius: 10,
                                        background: currentPreset === 'none' ? 'rgb(var(--ui-800))' : 'rgb(var(--ui-925))',
                                        border: `1px solid ${currentPreset === 'none' ? 'rgb(var(--ui-550))' : 'rgb(var(--ui-750))'}`,
                                    }}
                                    onMouseEnter={(e) => { if (currentPreset !== 'none') (e.currentTarget as HTMLElement).style.borderColor = 'rgb(var(--ui-550))'; }}
                                    onMouseLeave={(e) => { if (currentPreset !== 'none') (e.currentTarget as HTMLElement).style.borderColor = 'rgb(var(--ui-750))'; }}
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold" style={{ color: 'rgb(var(--ui-250))' }}>None</span>
                                        {currentPreset === 'none' && <Check size={13} style={{ color: accent.color }} />}
                                    </div>
                                    <span className="text-[10px]" style={{ color: 'rgb(var(--ui-450))' }}>No preset / keyframe only</span>
                                </button>

                                {filteredPresets.map((preset) => {
                                    const isSelected = currentPreset === preset.id;
                                    return (
                                        <button
                                            key={preset.id}
                                            onClick={() => handleSelectPreset(preset.id)}
                                            className="flex flex-col justify-between text-left transition relative"
                                            style={{
                                                height: 76,
                                                padding: '10px 12px',
                                                borderRadius: 10,
                                                background: isSelected
                                                    ? `${accent.color}12`
                                                    : 'rgb(var(--ui-925))',
                                                border: `1px solid ${isSelected ? accent.color + '50' : 'rgb(var(--ui-750))'}`,
                                                boxShadow: isSelected ? `0 0 12px ${accent.color}15` : 'none',
                                            }}
                                            onMouseEnter={(e) => {
                                                if (!isSelected) {
                                                    (e.currentTarget as HTMLElement).style.borderColor = accent.color + '35';
                                                    (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-850))';
                                                }
                                            }}
                                            onMouseLeave={(e) => {
                                                if (!isSelected) {
                                                    (e.currentTarget as HTMLElement).style.borderColor = 'rgb(var(--ui-750))';
                                                    (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-925))';
                                                }
                                            }}
                                        >
                                            {/* Selected accent strip */}
                                            {isSelected && (
                                                <div
                                                    className="absolute top-0 left-0 bottom-0 rounded-l-[9px]"
                                                    style={{ width: 3, background: accent.color }}
                                                />
                                            )}

                                            <div className="flex items-center justify-between gap-1">
                                                <span
                                                    className="text-xs font-bold truncate"
                                                    style={{ color: isSelected ? accent.color : 'rgb(var(--ui-200))' }}
                                                >
                                                    {preset.label}
                                                </span>
                                                {isSelected && <Check size={12} style={{ color: accent.color, flexShrink: 0 }} />}
                                            </div>

                                            <div className="flex items-center justify-between">
                                                <span className="text-[9px]" style={{ color: 'rgb(var(--ui-450))' }}>{preset.category}</span>
                                                {preset.loop && (
                                                    <span
                                                        className="text-[9px] px-1.5 py-0.5 rounded font-medium"
                                                        style={{ background: '#9b7df815', color: '#9b7df8', border: '1px solid #9b7df830' }}
                                                    >
                                                        Loop
                                                    </span>
                                                )}
                                            </div>
                                        </button>
                                    );
                                })}

                                {filteredPresets.length === 0 && (
                                    <div
                                        className="col-span-3 text-center py-12 text-xs"
                                        style={{ color: 'rgb(var(--ui-500))' }}
                                    >
                                        No presets match "{searchQuery}"
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Right: controls */}
                        <div
                            className="shrink-0 flex flex-col md:overflow-y-auto w-full md:w-[280px] border-t md:border-t-0 border-ui-800"
                            style={{ background: 'rgb(var(--ui-925))', gap: 0 }}
                        >
                            {/* Direction pad */}
                            <div className="p-4" style={{ borderBottom: '1px solid rgb(var(--ui-800))' }}>
                                <div className="flex items-center justify-between mb-2">
                                    <label
                                        className="text-[10px] font-semibold uppercase tracking-wider"
                                        style={{ color: 'rgb(var(--ui-400))' }}
                                    >
                                        Direction
                                    </label>
                                    {activeDirection && (
                                        <span className="text-[9px] font-mono uppercase" style={{ color: accent.color }}>
                                            {activeDirection}
                                        </span>
                                    )}
                                </div>
                                <div
                                    className="grid"
                                    style={{
                                        gridTemplateColumns: 'repeat(3, 1fr)',
                                        gap: 4,
                                        background: 'rgb(var(--ui-950))',
                                        border: '1px solid rgb(var(--ui-800))',
                                        borderRadius: 10,
                                        padding: 6,
                                    }}
                                >
                                    {DIRECTION_PAD.map((d) => {
                                        const variantId = directionVariants[d.id];
                                        // A direction with no sibling preset cannot be
                                        // applied, so it is disabled rather than
                                        // silently doing nothing.
                                        const disabled = !variantId;
                                        const isActive = !!variantId && variantId === currentPreset;
                                        return (
                                            <button
                                                key={d.id}
                                                onClick={() => handleDirectionSelect(d.id)}
                                                disabled={disabled}
                                                title={
                                                    disabled
                                                        ? `${d.label} — not available for this preset`
                                                        : d.label
                                                }
                                                className="flex items-center justify-center rounded-lg transition"
                                                style={{
                                                    height: 34,
                                                    background: isActive ? `${accent.color}22` : 'rgb(var(--ui-900))',
                                                    border: `1px solid ${isActive ? accent.border : 'rgb(var(--ui-750))'}`,
                                                    color: isActive ? accent.color : disabled ? 'rgb(var(--ui-550))' : 'rgb(var(--ui-400))',
                                                    opacity: disabled ? 0.45 : 1,
                                                    cursor: disabled ? 'not-allowed' : 'pointer',
                                                }}
                                                onMouseEnter={(e) => {
                                                    if (disabled || isActive) return;
                                                    (e.currentTarget as HTMLElement).style.background = `${accent.color}20`;
                                                    (e.currentTarget as HTMLElement).style.color = accent.color;
                                                    (e.currentTarget as HTMLElement).style.borderColor = accent.border;
                                                }}
                                                onMouseLeave={(e) => {
                                                    (e.currentTarget as HTMLElement).style.background = isActive ? `${accent.color}22` : 'rgb(var(--ui-900))';
                                                    (e.currentTarget as HTMLElement).style.color = isActive ? accent.color : disabled ? 'rgb(var(--ui-550))' : 'rgb(var(--ui-400))';
                                                    (e.currentTarget as HTMLElement).style.borderColor = isActive ? accent.border : 'rgb(var(--ui-750))';
                                                }}
                                            >
                                                {d.icon}
                                            </button>
                                        );
                                    })}
                                </div>
                                {!hasDirections && (
                                    <p className="mt-2 text-[10px] leading-snug" style={{ color: 'rgb(var(--ui-450))' }}>
                                        {currentPreset === 'none'
                                            ? 'Pick a preset first to choose a direction.'
                                            : 'This preset has no direction variants.'}
                                    </p>
                                )}
                            </div>

                            {/* Timing */}
                            <div className="p-4 space-y-4" style={{ borderBottom: '1px solid rgb(var(--ui-800))' }}>
                                <label className="text-[10px] font-semibold uppercase tracking-wider block" style={{ color: 'rgb(var(--ui-400))' }}>
                                    Timing
                                </label>

                                {/* Duration */}
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>Duration</span>
                                        <span className="text-xs font-bold font-mono" style={{ color: accent.color }}>
                                            {currentDuration}s
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0.1" max="5.0" step="0.1"
                                        value={currentDuration}
                                        onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            if (selectedElement) updateTargets({ animationDuration: val });
                                        }}
                                        className="w-full h-1 rounded-lg appearance-none cursor-pointer"
                                        style={{ accentColor: accent.color }}
                                    />
                                    <div className="flex gap-1">
                                        {[0.3, 0.5, 0.8, 1.2, 2.0].map((sec) => (
                                            <button
                                                key={sec}
                                                onClick={() => {
                                                    if (selectedElement) updateTargets({ animationDuration: sec });
                                                }}
                                                className="flex-1 py-1 text-[10px] font-medium rounded transition"
                                                style={{
                                                    background: currentDuration === sec ? `${accent.color}20` : 'rgb(var(--ui-900))',
                                                    border: `1px solid ${currentDuration === sec ? accent.border : 'rgb(var(--ui-750))'}`,
                                                    color: currentDuration === sec ? accent.color : 'rgb(var(--ui-400))',
                                                }}
                                            >
                                                {sec}s
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* Delay */}
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>
                                            {activeTab === 'out' ? 'Gap After In' : 'Delay'}
                                        </span>
                                        <span className="text-xs font-bold font-mono" style={{ color: 'rgb(var(--ui-300))' }}>
                                            {currentDelay}s
                                        </span>
                                    </div>
                                    <input
                                        type="range"
                                        min="0" max="5.0" step="0.1"
                                        value={currentDelay}
                                        onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            if (!selectedElement) return;
                                            if (activeTab === 'in') {
                                                // Moves the group's start; one-by-one offsets are kept.
                                                const shift = val - (isMulti ? groupStart : enterDelayOf(selectedElement));
                                                updateTargets((el) => ({ enterDelay: Math.max(0, Math.round((enterDelayOf(el) + shift) * 100) / 100) }));
                                            } else if (activeTab === 'out') updateTargets({ exitDelay: val });
                                            else updateTargets({ animationDelay: val });
                                        }}
                                        className="w-full h-1 rounded-lg appearance-none cursor-pointer"
                                        style={{ accentColor: 'rgb(var(--ui-300))' }}
                                    />
                                </div>

                                {/* Group: entrances together or one by one */}
                                {isMulti && activeTab === 'in' && (
                                    <div className="space-y-2" data-group-timing>
                                        <span className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>
                                            {wholeGroupName ? 'Group layers enter' : 'Selected layers enter'}
                                        </span>
                                        <div className="grid grid-cols-2 gap-1">
                                            {([['together', 'Together'], ['one', 'One by one']] as const).map(([id, label]) => {
                                                const active = (id === 'together') === groupPlaysTogether;
                                                return (
                                                    <button
                                                        key={id}
                                                        onClick={() => setGroupTiming(id === 'together')}
                                                        className="py-1 text-[10px] font-medium rounded transition"
                                                        style={{
                                                            background: active ? `${accent.color}20` : 'rgb(var(--ui-900))',
                                                            border: `1px solid ${active ? accent.border : 'rgb(var(--ui-750))'}`,
                                                            color: active ? accent.color : 'rgb(var(--ui-400))',
                                                        }}
                                                    >
                                                        {label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        {!groupPlaysTogether && (
                                            <div className="flex items-center gap-2">
                                                <span className="text-[10px]" style={{ color: 'rgb(var(--ui-400))' }}>Gap</span>
                                                <input
                                                    type="range"
                                                    min="0.05" max="1.5" step="0.05"
                                                    value={groupStep}
                                                    aria-label="Gap between layers"
                                                    onChange={(e) => {
                                                        const step = parseFloat(e.target.value);
                                                        setGroupStep(step);
                                                        setGroupTiming(false, step);
                                                    }}
                                                    className="flex-1 h-1 rounded-lg appearance-none cursor-pointer"
                                                    style={{ accentColor: accent.color }}
                                                />
                                                <span className="text-[10px] font-mono w-9 text-right" style={{ color: accent.color }}>{groupStep}s</span>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {/* Repeat count — loop tab only */}
                                {activeTab === 'loop' && (
                                    <div className="space-y-2">
                                        <span className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>Repeat</span>
                                        <LoopCountControl
                                            value={selectedElement?.animationLoopCount}
                                            onChange={(n) => selectedElement && updateTargets({ animationLoopCount: n })}
                                            accent={accent.color}
                                            disabled={!selectedElement || currentPreset === 'none'}
                                        />
                                    </div>
                                )}

                                {/* Easing */}
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>Easing</span>
                                        <span className="text-[10px] font-mono" style={{ color: 'rgb(var(--ui-400))' }}>
                                            {currentEasing ?? 'default'}
                                        </span>
                                    </div>
                                    <div className="grid grid-cols-4 gap-1">
                                        {EASING_PRESETS.map((e) => {
                                            const isActive = currentEasing === e.id;
                                            const disabled = !selectedElement;
                                            return (
                                                <button
                                                    key={e.id}
                                                    onClick={() => handleEasingSelect(e.id)}
                                                    disabled={disabled}
                                                    className="py-1 text-[10px] rounded transition"
                                                    style={{
                                                        background: isActive ? `${accent.color}20` : 'rgb(var(--ui-900))',
                                                        border: `1px solid ${isActive ? accent.border : 'rgb(var(--ui-750))'}`,
                                                        color: isActive ? accent.color : 'rgb(var(--ui-400))',
                                                        opacity: disabled ? 0.4 : 1,
                                                        cursor: disabled ? 'not-allowed' : 'pointer',
                                                    }}
                                                    onMouseEnter={(ev) => {
                                                        if (isActive || disabled) return;
                                                        (ev.currentTarget as HTMLElement).style.background = `${accent.color}20`;
                                                        (ev.currentTarget as HTMLElement).style.color = accent.color;
                                                    }}
                                                    onMouseLeave={(ev) => {
                                                        if (isActive) return;
                                                        (ev.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-900))';
                                                        (ev.currentTarget as HTMLElement).style.color = 'rgb(var(--ui-400))';
                                                    }}
                                                    title={e.id}
                                                >
                                                    {e.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {currentEasing && (
                                        <button
                                            onClick={() => handleEasingSelect(undefined)}
                                            className="w-full py-1 text-[10px] rounded transition"
                                            style={{ background: 'rgb(var(--ui-900))', border: '1px solid rgb(var(--ui-750))', color: 'rgb(var(--ui-400))' }}
                                        >
                                            Reset to preset easing
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Batch actions */}
                            <div className="p-4 space-y-2 mt-auto">
                                <button
                                    onClick={handleApplyToAll}
                                    disabled={!selectedElement || currentPreset === 'none'}
                                    className="w-full py-2 text-xs font-semibold rounded-xl transition"
                                    style={{
                                        background: 'rgb(var(--ui-900))',
                                        border: '1px solid rgb(var(--ui-750))',
                                        color: 'rgb(var(--ui-300))',
                                    }}
                                    onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-800))'; }}
                                    onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-900))'; }}
                                >
                                    Apply Style to All Layers
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    /* ── Sequence / Stagger tab ──────────────────────────── */
                    <div
                        className="flex-1 overflow-y-auto"
                        style={{ background: 'rgb(var(--ui-950))', padding: 24 }}
                    >
                        <div className="mb-5">
                            <h3 className="text-sm font-bold mb-1" style={{ color: 'rgb(var(--ui-100))' }}>
                                Layer Sequencer & Auto-Stagger
                            </h3>
                            <p className="text-xs" style={{ color: 'rgb(var(--ui-400))' }}>
                                {isMulti
                                    ? `Cascade the ${targets.length} selected layers${wholeGroupName ? ` of ${wholeGroupName}` : ''} so they enter one after another.`
                                    : 'Cascade all banner layers so elements enter smoothly one after another.'}
                            </p>
                        </div>

                        <div className="grid gap-5" style={{ gridTemplateColumns: '1fr 1fr' }}>
                            {/* Config */}
                            <div
                                className="p-5 space-y-4 rounded-2xl"
                                style={{ background: 'rgb(var(--ui-925))', border: '1px solid rgb(var(--ui-750))' }}
                            >
                                <h4 className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'rgb(var(--ui-400))' }}>
                                    Configuration
                                </h4>

                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <label className="text-xs" style={{ color: 'rgb(var(--ui-300))' }}>Stagger Gap</label>
                                        <span className="text-xs font-bold font-mono" style={{ color: '#9b7df8' }}>{staggerGap}s</span>
                                    </div>
                                    <input
                                        type="range" min="0.05" max="0.8" step="0.05"
                                        value={staggerGap}
                                        onChange={(e) => setStaggerGap(parseFloat(e.target.value))}
                                        className="w-full h-1 rounded-lg appearance-none cursor-pointer"
                                        style={{ accentColor: '#9b7df8' }}
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs block" style={{ color: 'rgb(var(--ui-300))' }}>Cascade Order</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {[
                                            { id: 'bottomToTop', label: 'Bottom → Top' },
                                            { id: 'topToBottom', label: 'Top → Bottom' },
                                            { id: 'centerOut', label: 'Center Out' },
                                            { id: 'random', label: 'Random' },
                                        ].map((ord) => (
                                            <button
                                                key={ord.id}
                                                onClick={() => setStaggerOrder(ord.id as StaggerOrder)}
                                                className="px-3 py-2 rounded-xl text-xs font-medium transition"
                                                style={{
                                                    background: staggerOrder === ord.id ? '#9b7df820' : 'rgb(var(--ui-900))',
                                                    border: `1px solid ${staggerOrder === ord.id ? '#9b7df840' : 'rgb(var(--ui-750))'}`,
                                                    color: staggerOrder === ord.id ? '#9b7df8' : 'rgb(var(--ui-350))',
                                                }}
                                            >
                                                {ord.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs block" style={{ color: 'rgb(var(--ui-300))' }}>Target</label>
                                    <div className="flex gap-2">
                                        {[
                                            { id: 'enter', label: 'Entrance Delay' },
                                            { id: 'main', label: 'Main Anim' },
                                        ].map((t) => (
                                            <button
                                                key={t.id}
                                                onClick={() => setStaggerTarget(t.id as 'enter' | 'main')}
                                                className="flex-1 py-1.5 rounded-lg text-xs font-medium transition"
                                                style={{
                                                    background: staggerTarget === t.id ? '#9b7df820' : 'rgb(var(--ui-900))',
                                                    border: `1px solid ${staggerTarget === t.id ? '#9b7df840' : 'rgb(var(--ui-750))'}`,
                                                    color: staggerTarget === t.id ? '#9b7df8' : 'rgb(var(--ui-350))',
                                                }}
                                            >
                                                {t.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <button
                                    onClick={handleApplyStagger}
                                    className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition"
                                    style={{
                                        background: 'linear-gradient(135deg, #9b7df8, #7c5de8)',
                                        color: '#fff',
                                        boxShadow: '0 4px 16px #9b7df830',
                                    }}
                                >
                                    <Sparkles size={13} />
                                    Sequence All Layers
                                </button>
                            </div>

                            {/* Layer preview */}
                            <div
                                className="p-5 rounded-2xl flex flex-col"
                                style={{ background: 'rgb(var(--ui-925))', border: '1px solid rgb(var(--ui-750))' }}
                            >
                                <h4 className="text-[10px] font-semibold uppercase tracking-wider mb-3" style={{ color: 'rgb(var(--ui-400))' }}>
                                    Layers ({sequenceTargets.length})
                                </h4>

                                <div className="space-y-1.5 flex-1 overflow-y-auto pr-1">
                                    {sequenceTargets.map((el, i) => (
                                        <div
                                            key={el.id}
                                            className="flex items-center justify-between p-2 rounded-lg text-xs"
                                            style={{
                                                background: 'rgb(var(--ui-950))',
                                                border: '1px solid rgb(var(--ui-800))',
                                            }}
                                        >
                                            <span className="font-medium truncate max-w-[120px]" style={{ color: 'rgb(var(--ui-200))' }}>
                                                {i + 1}. {el.name || el.type}
                                            </span>
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-[10px]" style={{ color: '#9b7df8' }}>
                                                    +{(el.enterDelay || 0).toFixed(2)}s
                                                </span>
                                                <span className="truncate max-w-[70px] text-[9px]" style={{ color: 'rgb(var(--ui-450))' }}>
                                                    {animationLabel(el.enterAnimation || el.animation || 'none')}
                                                </span>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <button
                                    onClick={() => updateTargets({ enterDelay: 0, animationDelay: 0 }, sequenceTargets)}
                                    className="mt-4 w-full py-2 rounded-xl text-xs font-medium transition"
                                    style={{ background: 'rgb(var(--ui-900))', border: '1px solid rgb(var(--ui-750))', color: 'rgb(var(--ui-350))' }}
                                    onMouseEnter={(e) => (e.currentTarget.style.color = 'rgb(var(--ui-250))')}
                                    onMouseLeave={(e) => (e.currentTarget.style.color = 'rgb(var(--ui-350))')}
                                >
                                    Reset All Delays
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── Footer ───────────────────────────────────────────────── */}
                <div
                    className="flex items-center justify-between px-5 shrink-0"
                    style={{ height: 52, background: 'rgb(var(--ui-950))', borderTop: '1px solid rgb(var(--ui-800))' }}
                >
                    <div className="flex items-center gap-3 text-xs" style={{ color: 'rgb(var(--ui-400))' }}>
                        <span>Active:</span>
                        <span
                            className="font-bold px-2.5 py-1 rounded-lg"
                            style={{ background: 'rgb(var(--ui-900))', border: '1px solid rgb(var(--ui-750))', color: 'rgb(var(--ui-150))' }}
                        >
                            {activeTab === 'text'
                                ? getTextAnimation(selectedElement?.textAnimation)?.label || 'None'
                                : animationLabel(currentPreset)}
                        </span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => {
                                if (activeTab === 'text') {
                                    updateTargets({ textAnimation: undefined }, targets.filter((el) => el.type === 'text'));
                                } else {
                                    handleSelectPreset('none');
                                }
                            }}
                            className="px-4 py-1.5 rounded-xl text-xs transition"
                            style={{ color: 'rgb(var(--ui-350))' }}
                            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.color = 'rgb(var(--ui-150))'; (e.currentTarget as HTMLElement).style.background = 'rgb(var(--ui-800))'; }}
                            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.color = 'rgb(var(--ui-350))'; (e.currentTarget as HTMLElement).style.background = 'transparent'; }}
                        >
                            Remove
                        </button>
                        <button
                            onClick={onClose}
                            className="px-5 py-1.5 rounded-xl text-xs font-bold transition"
                            style={{
                                background: accent.color,
                                color: '#000',
                                boxShadow: `0 2px 12px ${accent.color}40`,
                            }}
                        >
                            Done
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};
