import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Type, Layers, Shapes, Layout, FileJson, ScrollText } from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import { getSafeElementPosition } from '../../utils/canvasPosition';
import { createIsiPreset } from '../../utils/isiPreset';
import { ISI_LIBRARY } from '../../templates/isiLibrary';
import { createDockedPiStrip, type IsiLibraryEntry } from '../../templates/isiContent';

/**
 * 'select' means "no side panel open". 'insert', 'assets', 'templates',
 * 'layers' and 'variations' each open their side panel; 'text' and 'isi' are
 * quick-adds.
 */
export type ToolType =
    | 'select' | 'insert' | 'text' | 'isi'
    | 'assets' | 'templates' | 'layers' | 'variations';

/** Id for a newly added layer (same scheme as the other quick-adds). */
const newElementId = () => Date.now().toString();

const PANEL_TOOLS: ToolType[] = ['insert', 'assets', 'templates', 'layers', 'variations'];

interface ToolbarProps {
    activeTool: ToolType;
    onToolChange: (tool: ToolType) => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onToolChange }) => {
    const { addElement, selectElement, elements, canvasWidth, canvasHeight } = useDesignStore();
    // "Which ISI?" menu next to the ISI button: its top edge, in px.
    const [isiMenuTop, setIsiMenuTop] = useState<number | null>(null);
    const isiMenuRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isiMenuTop === null) return;
        const onDown = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (isiMenuRef.current?.contains(target) || target.closest('[data-isi-tool]')) return;
            setIsiMenuTop(null);
        };
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setIsiMenuTop(null);
        window.addEventListener('mousedown', onDown);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('mousedown', onDown);
            window.removeEventListener('keydown', onKey);
        };
    }, [isiMenuTop]);

    const insertIsi = (entry: IsiLibraryEntry) => {
        setIsiMenuTop(null);
        const preset = createIsiPreset(canvasWidth, entry);
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, preset);
        const isi = { id: newElementId(), ...preset, x, y };
        addElement(isi);
        // A brand with its own PI bar (e.g. Geron) gets it pinned on the tray.
        const strip = createDockedPiStrip(entry, isi, isi.id + '-pi');
        if (strip) {
            addElement(strip);
            selectElement(isi.id);
        }
    };

    const handleToolClick = (tool: ToolType, button?: HTMLElement) => {
        if (PANEL_TOOLS.includes(tool)) {
            // Clicking the open panel's button again closes it.
            onToolChange(activeTool === tool ? 'select' : tool);
            return;
        }

        if (tool === 'text') {
            const width = 200;
            const height = 60;
            const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, { type: 'text', width, height });
            addElement({
                id: Date.now().toString(),
                type: 'text',
                x,
                y,
                width,
                height,
                text: 'Double click to edit',
                fontSize: 24,
                fill: '#000000',
            });
        }

        if (tool === 'isi') {
            // A banner has one ISI: select it when there is one already.
            const existing = elements.find((el) => el.type === 'isiScroll');
            if (existing) {
                selectElement(existing.id);
                return;
            }
            // Otherwise ask which ISI content (Elzonris_ISI, Orserdu_ISI, ...).
            setIsiMenuTop(isiMenuTop === null ? button?.getBoundingClientRect().top ?? 120 : null);
        }
    };

    return (
        <div className="w-16 sm:w-[72px] shrink-0 bg-ui-925 border-r border-overlay/[0.06] flex flex-col items-center py-3 gap-1 z-10 overflow-y-auto" style={{ scrollbarWidth: 'none' }}>
            <ToolButton
                icon={<Plus size={16} strokeWidth={2.5} />}
                label="Insert"
                round
                isActive={activeTool === 'insert'}
                onClick={() => handleToolClick('insert')}
            />
            <ToolButton
                icon={<Type size={20} />}
                label="Text"
                onClick={() => handleToolClick('text')}
            />
            <ToolButton
                icon={<ScrollText size={20} />}
                label="ISI"
                isActive={isiMenuTop !== null}
                dataAttr="data-isi-tool"
                onClick={(e) => handleToolClick('isi', e.currentTarget)}
            />
            {/* Portalled to <body>: inside the toolbar (its own z-10 layer) the
                menu was painted under an open side panel such as Insert. */}
            {isiMenuTop !== null && createPortal(
                <div
                    ref={isiMenuRef}
                    role="menu"
                    aria-label="Choose ISI content"
                    data-isi-menu
                    className="fixed z-[1000] w-64 rounded-xl border border-ui-600 bg-ui-850 shadow-2xl p-1.5"
                    style={{ left: 76, top: isiMenuTop }}
                >
                    <div className="px-2 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Add ISI</div>
                    {ISI_LIBRARY.map((entry) => (
                        <button
                            key={entry.id}
                            role="menuitem"
                            data-isi-entry={entry.id}
                            onClick={() => insertIsi(entry)}
                            className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-overlay/[0.06] transition-colors"
                        >
                            <span className="flex items-center gap-1.5">
                                <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ background: entry.content.isiHeadingColor || entry.content.fill || '#006937' }}
                                />
                                <span className="text-[12px] font-semibold text-gray-50">{entry.name}</span>
                            </span>
                            <span className="block mt-0.5 pl-4 text-[10.5px] leading-snug text-gray-400">{entry.description}</span>
                        </button>
                    ))}
                </div>,
                document.body,
            )}
            <ToolButton
                icon={<Shapes size={20} />}
                label="Assets"
                isActive={activeTool === 'assets'}
                onClick={() => handleToolClick('assets')}
            />
            <ToolButton
                icon={<FileJson size={20} />}
                label="Templates"
                isActive={activeTool === 'templates'}
                onClick={() => handleToolClick('templates')}
            />
            <div className="flex-1" />
            <ToolButton
                icon={<Layers size={20} />}
                label="Layers"
                isActive={activeTool === 'layers'}
                onClick={() => handleToolClick('layers')}
            />
            <ToolButton
                icon={<Layout size={20} />}
                label="Sizes"
                isActive={activeTool === 'variations'}
                onClick={() => handleToolClick('variations')}
            />
        </div>
    );
};

interface ToolButtonProps {
    icon: React.ReactNode;
    label: string;
    isActive?: boolean;
    /** Draws the icon inside a filled circle (used for the Insert button). */
    round?: boolean;
    /** Extra data-* attribute name for the button, e.g. "data-isi-tool". */
    dataAttr?: string;
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

const ToolButton: React.FC<ToolButtonProps> = ({ icon, label, isActive, round, dataAttr, onClick }) => (
    <button
        {...(dataAttr ? { [dataAttr]: '' } : {})}
        onClick={onClick}
        title={label}
        aria-pressed={isActive}
        className="group w-full shrink-0 py-1.5 flex flex-col items-center gap-1 transition-colors"
    >
        <span
            className={`w-9 h-9 flex items-center justify-center rounded-xl transition-colors ${isActive
                    ? 'bg-red-500/15 text-red-400'
                    : 'text-gray-300 group-hover:bg-overlay/[0.06] group-hover:text-gray-50'
                }`}
        >
            {round ? (
                <span className="w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center">
                    {icon}
                </span>
            ) : (
                icon
            )}
        </span>
        <span
            className={`text-[10px] font-medium leading-none truncate max-w-full px-0.5 ${isActive ? 'text-red-400' : 'text-gray-400 group-hover:text-gray-200'
                }`}
        >
            {label}
        </span>
    </button>
);
