import React from 'react';
import {
    AlignStartVertical, AlignCenterVertical, AlignEndVertical,
    AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
    AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter,
    Copy, Trash2, MousePointerClick, Group, Ungroup, Sparkles, ClipboardCopy,
} from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import type { AlignMode } from '../Canvas/DesignCanvas';
import { Button, Hint, Section } from './ui';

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
    'flex-1 flex items-center justify-center h-7 rounded-md text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.08] transition disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed';

/**
 * Align buttons. With one element selected they align it to the banner; with
 * several they align the elements to each other (and can distribute 3+).
 */
export const AlignControls: React.FC<{ count: number }> = ({ count }) => {
    const isPlaying = useDesignStore((s) => s.isPlaying);
    const multi = count >= 2;
    return (
        <div className="space-y-2">
            <div className="flex gap-0.5 p-0.5 rounded-lg bg-ui-800 border border-ui-600" role="group" aria-label={multi ? 'Align to selection' : 'Align to canvas'}>
                {ALIGN_BUTTONS.map((b) => (
                    <button
                        key={b.mode}
                        type="button"
                        className={iconBtn}
                        title={`${b.label} (${multi ? 'to selection' : 'to canvas'})`}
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
                    <Button
                        className="flex-1"
                        icon={<AlignHorizontalDistributeCenter size={14} />}
                        disabled={count < 3 || isPlaying}
                        onClick={() => requestAlign('distribute-h')}
                        title={count < 3 ? 'Select 3 or more elements to distribute' : 'Equal horizontal spacing'}
                    >
                        Space across
                    </Button>
                    <Button
                        className="flex-1"
                        icon={<AlignVerticalDistributeCenter size={14} />}
                        disabled={count < 3 || isPlaying}
                        onClick={() => requestAlign('distribute-v')}
                        title={count < 3 ? 'Select 3 or more elements to distribute' : 'Equal vertical spacing'}
                    >
                        Space down
                    </Button>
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
    const copyElements = useDesignStore((s) => s.copyElements);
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
        <aside className="w-80 bg-ui-850 border-l border-ui-600 overflow-y-auto overflow-x-hidden z-10 flex flex-col">
            <div className="px-4 pt-4 pb-3 border-b border-ui-700/70">
                <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center shrink-0">
                        <MousePointerClick size={15} />
                    </span>
                    <div className="min-w-0">
                        <h2 className="text-[13px] font-semibold text-gray-50 truncate">
                            {wholeGroup ? (selected[0].groupName || 'Group') : `${selected.length} layers selected`}
                        </h2>
                        <p className="text-[11px] text-gray-500">{wholeGroup ? `Group · ${selected.length} layers` : 'Shift / Ctrl + click to add or remove'}</p>
                    </div>
                </div>
                <Button
                    variant="primary"
                    className="w-full mt-3"
                    icon={<Sparkles size={14} />}
                    onClick={() => window.dispatchEvent(new CustomEvent('open-animation-studio', { detail: { tab: 'in' } }))}
                    title="Give every selected layer the same animation, together or one by one"
                >
                    {wholeGroup ? 'Animate group' : 'Animate selection'}
                </Button>
            </div>
            <Section id="multi-align" title="Align">
                <AlignControls count={selected.length} />
                {lockedCount > 0 && (
                    <Hint tone="warn">{lockedCount} locked element{lockedCount > 1 ? 's' : ''} won't move or align.</Hint>
                )}
            </Section>
            <Section id="multi-actions" title="Selection">
                <div className="grid grid-cols-2 gap-2">
                    {!wholeGroup && (
                        <Button icon={<Group size={13} />} onClick={() => groupElements(selectedIds)} title="Group the selected layers (Ctrl + G)">
                            Group
                        </Button>
                    )}
                    {groupIds.length > 0 && (
                        <Button icon={<Ungroup size={13} />} onClick={() => groupIds.forEach((id) => ungroup(id))} title="Ungroup (Ctrl + Shift + G)">
                            Ungroup
                        </Button>
                    )}
                    <Button icon={<Copy size={13} />} onClick={() => duplicateElements(selectedIds)} title="Duplicate (Ctrl + D)">
                        Duplicate
                    </Button>
                    <Button icon={<ClipboardCopy size={13} />} onClick={() => copyElements(selectedIds)} title="Copy the layers with their animations (Ctrl + C) — paste into any size or banner (Ctrl + V)">
                        Copy
                    </Button>
                    <Button variant="danger" icon={<Trash2 size={13} />} onClick={() => removeElements(selectedIds)} title="Delete (Del)">
                        Delete
                    </Button>
                </div>
                <Button variant="ghost" className="w-full" onClick={() => setSelection([])}>Clear selection (Esc)</Button>
            </Section>
            <Section id="multi-layers" title={`Layers (${selected.length})`}>
                <div className="-mx-2">
                    {selected.map((el) => (
                        <button
                            key={el.id}
                            type="button"
                            onClick={() => setSelection([el.id])}
                            className="w-full text-left px-2 h-8 rounded-md text-xs text-gray-300 hover:bg-overlay/[0.06] hover:text-gray-50 truncate"
                            title="Select only this element"
                        >
                            {el.name || `${el.type} ${el.id.slice(-4)}`}
                        </button>
                    ))}
                </div>
            </Section>
        </aside>
    );
};
