import React from 'react';
import { Plus, Type, Layers, Shapes, Layout, FileJson, ScrollText } from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import { getSafeElementPosition } from '../../utils/canvasPosition';
import { createIsiPreset } from '../../utils/isiPreset';

/**
 * 'select' means "no side panel open". 'insert', 'assets', 'templates',
 * 'layers' and 'variations' each open their side panel; 'text' and 'isi' are
 * quick-adds.
 */
export type ToolType =
    | 'select' | 'insert' | 'text' | 'isi'
    | 'assets' | 'templates' | 'layers' | 'variations';

const PANEL_TOOLS: ToolType[] = ['insert', 'assets', 'templates', 'layers', 'variations'];

interface ToolbarProps {
    activeTool: ToolType;
    onToolChange: (tool: ToolType) => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({ activeTool, onToolChange }) => {
    const { addElement, selectElement, elements, canvasWidth, canvasHeight } = useDesignStore();

    const handleToolClick = (tool: ToolType) => {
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
            const preset = createIsiPreset(canvasWidth);
            const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, preset);
            addElement({ id: Date.now().toString(), ...preset, x, y });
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
                onClick={() => handleToolClick('isi')}
            />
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
    onClick: () => void;
}

const ToolButton: React.FC<ToolButtonProps> = ({ icon, label, isActive, round, onClick }) => (
    <button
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
