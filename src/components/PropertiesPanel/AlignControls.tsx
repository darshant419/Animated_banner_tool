import React from 'react';
import {
    AlignStartVertical, AlignCenterVertical, AlignEndVertical,
    AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
    AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter,
    Copy, Trash2, MousePointerClick, Group, Ungroup, Sparkles,
} from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import type { AlignMode } from '../Canvas/DesignCanvas';

/** Asks the active canvas to align / distribute the current selection. */
const requestAlign = (mode: AlignMode) =>
    window.dispatchEvent(new CustomEvent('align-elements', { detail: { mode } }));

const ALIGN_BUTTONS: Array<{ mode: AlignMode; label: string; icon: React.ReactNode }> = [
    { mode: 'left', label: 'Align left', icon: <AlignStartVertical size={16} /> },
    { mode: 'center', label: 'Align horizontal centers', icon: <AlignCenterVertical size={16} /> },
    { mode: 'right', label: 'Align right', icon: <AlignEndVertical size={16} /> },
    { mode: 'top', label: 'Align top', icon: <AlignStartHorizontal size={16} /> },
    { mode: 'middle', label: 'Align vertical centers', icon: <AlignCenterHorizontal size={16} /> },
    { mode: 'bottom', label: 'Align bottom', icon: <AlignEndHorizontal size={16} /> },
];

const iconBtn =
    'flex-1 flex items-center justify-center h-8 rounded-md text-gray-300 hover:text-white hover:bg-[#26262f] transition disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed';

/**
 * Align buttons. With one element selected they align it to the banner; with
 * several they align the elements to each other (and can distribute 3+).
 */
export const AlignControls: React.FC<{ count: number }> = ({ count }) => {
    const isPlaying = useDesignStore((s) => s.isPlaying);
    const multi = count >= 2;
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-400 uppercase">Align</label>
                <span className="text-[10px] text-gray-500">{multi ? 'to selection' : 'to canvas'}</span>
            </div>
            <div className="flex gap-0.5 p-1 rounded-lg bg-[#1a1a21] border border-[#2a2a35]">
                {ALIGN_BUTTONS.map((b) => (
                    <button
                        key={b.mode}
                        type="button"
                        className={iconBtn}
                        title={b.label}
                        aria-label={b.label}
                        disabled={isPlaying}
                        onClick={() => requestAlign(b.mode)}
                    >
                        {b.icon}
                    </button>
                ))}
            </div>
            {multi && (
                <div className="flex gap-2">
                    <button
                        type="button"
                        className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md border border-[#2a2a35] text-xs text-gray-300 hover:text-white hover:bg-[#26262f] transition disabled:opacity-30 disabled:cursor-not-allowed"
                        disabled={count < 3 || isPlaying}
                        onClick={() => requestAlign('distribute-h')}
                        title={count < 3 ? 'Select 3 or more elements to distribute' : 'Equal horizontal spacing'}
                    >
                        <AlignHorizontalDistributeCenter size={14} /> Space horizontally
                    </button>
                    <button
                        type="button"
                        className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md border border-[#2a2a35] text-xs text-gray-300 hover:text-white hover:bg-[#26262f] transition disabled:opacity-30 disabled:cursor-not-allowed"
                        disabled={count < 3 || isPlaying}
                        onClick={() => requestAlign('distribute-v')}
                        title={count < 3 ? 'Select 3 or more elements to distribute' : 'Equal vertical spacing'}
                    >
                        <AlignVerticalDistributeCenter size={14} /> Space vertically
                    </button>
                </div>
            )}
        </div>
    );
};

/** Properties panel content while 2+ elements are selected. */
export const MultiSelectionPanel: React.FC = () => {
    const selectedIds = useDesignStore((s) => s.selectedIds);
    const elements = useDesignStore((s) => s.elements);
    const duplicateElements = useDesignStore((s) => s.duplicateElements);
    const removeElements = useDesignStore((s) => s.removeElements);
    const setSelection = useDesignStore((s) => s.setSelection);
    const groupElements = useDesignStore((s) => s.groupElements);
    const ungroup = useDesignStore((s) => s.ungroup);
    const selected = elements.filter((el) => selectedIds.includes(el.id));
    const groupIds = [...new Set(selected.map((el) => el.groupId).filter((id): id is string => Boolean(id)))];
    // The selection is exactly one whole group.
    const wholeGroup = groupIds.length === 1
        && selected.every((el) => el.groupId === groupIds[0])
        && elements.filter((el) => el.groupId === groupIds[0]).length === selected.length;
    const lockedCount = selected.filter((el) => el.locked).length;

    return (
        <div className="w-80 bg-[#15151c] border-l border-[#2a2a35] overflow-y-auto overflow-x-hidden z-10 flex flex-col">
            <div className="p-4 border-b border-[#232330]">
                <div className="flex items-center gap-2">
                    <MousePointerClick size={16} className="text-red-400" />
                    <h2 className="text-sm font-semibold text-gray-100">
                        {wholeGroup ? `${selected[0].groupName || 'Group'} · ${selected.length} layers` : `${selected.length} elements selected`}
                    </h2>
                </div>
                <p className="text-[11px] text-gray-500 mt-1">
                    Drag any of them on the canvas to move them together. Shift/Ctrl + click adds or removes an element.
                </p>
            </div>
            <div className="p-4 space-y-6">
                <button
                    type="button"
                    onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }))}
                    className="w-full flex items-center justify-center gap-1.5 h-9 rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 shadow-sm transition"
                    title="Give every selected layer the same animation, together or one by one"
                >
                    <Sparkles size={14} /> {wholeGroup ? 'Animate group' : 'Animate selection'}
                </button>
                <AlignControls count={selected.length} />
                {lockedCount > 0 && (
                    <p className="text-[11px] text-amber-400/90">
                        {lockedCount} locked element{lockedCount > 1 ? 's' : ''} won't move or align.
                    </p>
                )}
                <div className="space-y-2 border-t border-[#232330] pt-4">
                    <label className="text-xs font-medium text-gray-400 uppercase">Selection</label>
                    <div className="flex gap-2">
                        {!wholeGroup && (
                            <button
                                type="button"
                                onClick={() => groupElements(selectedIds)}
                                className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md border border-[#2a2a35] text-xs font-medium text-gray-200 hover:bg-[#26262f] transition"
                                title="Group the selected layers (Ctrl + G)"
                            >
                                <Group size={13} /> Group
                            </button>
                        )}
                        {groupIds.length > 0 && (
                            <button
                                type="button"
                                onClick={() => groupIds.forEach((id) => ungroup(id))}
                                className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md border border-[#2a2a35] text-xs font-medium text-gray-200 hover:bg-[#26262f] transition"
                                title="Ungroup (Ctrl + Shift + G)"
                            >
                                <Ungroup size={13} /> Ungroup
                            </button>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => duplicateElements(selectedIds)}
                            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md bg-red-600 text-xs font-medium text-white hover:bg-red-700 shadow-sm transition"
                            title="Duplicate (Ctrl + D)"
                        >
                            <Copy size={13} /> Duplicate
                        </button>
                        <button
                            type="button"
                            onClick={() => removeElements(selectedIds)}
                            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md border border-red-500/30 text-xs font-medium text-red-400 hover:text-white hover:bg-red-500/20 transition"
                            title="Delete (Del)"
                        >
                            <Trash2 size={13} /> Delete
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSelection([])}
                        className="w-full h-8 rounded-md text-xs text-gray-400 hover:text-white hover:bg-[#26262f] transition"
                    >
                        Clear selection (Esc)
                    </button>
                </div>
                <div className="space-y-1 border-t border-[#232330] pt-4">
                    <label className="text-xs font-medium text-gray-400 uppercase">Selected layers</label>
                    {selected.map((el) => (
                        <button
                            key={el.id}
                            type="button"
                            onClick={() => setSelection([el.id])}
                            className="w-full text-left px-2 py-1.5 rounded text-xs text-gray-300 hover:bg-[#26262f] hover:text-white truncate"
                            title="Select only this element"
                        >
                            {el.name || `${el.type} ${el.id.slice(-4)}`}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};
