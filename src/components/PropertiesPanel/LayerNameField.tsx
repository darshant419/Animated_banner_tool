import { useLayoutEffect, useRef } from 'react';

/** About four lines; a longer name scrolls inside the box. */
const MAX_HEIGHT = 76;

interface LayerNameFieldProps {
    value: string;
    placeholder: string;
    onChange: (name: string | undefined) => void;
}

/**
 * The layer's name at the top of the Properties panel. It wraps onto as many
 * lines as the name needs (up to a few, then scrolls), so a long name is
 * always readable in full. Enter finishes editing; a name stays one line of
 * text (pasted line breaks become spaces).
 */
export function LayerNameField({ value, placeholder, onChange }: LayerNameFieldProps) {
    const ref = useRef<HTMLTextAreaElement>(null);

    // Grow to fit the name: also when another layer is selected or the panel
    // changes width. The new height is measured with transitions off, then
    // the box eases from its old height to it (CSS cannot animate to `auto`).
    useLayoutEffect(() => {
        const area = ref.current;
        if (!area) return;
        const fit = () => {
            const from = area.style.height;
            area.style.transition = 'none';
            area.style.height = 'auto';
            const to = `${Math.min(area.scrollHeight, MAX_HEIGHT)}px`;
            area.style.height = from || to;
            void area.offsetHeight; // commit the old height before animating
            area.style.transition = '';
            area.style.height = to;
        };
        fit();
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
        observer?.observe(area);
        return () => observer?.disconnect();
    }, [value]);

    return (
        <textarea
            ref={ref}
            rows={1}
            value={value}
            placeholder={placeholder}
            spellCheck={false}
            onChange={(e) => onChange(e.target.value.replace(/\s*[\r\n]+\s*/g, ' ') || undefined)}
            onKeyDown={(e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                }
            }}
            title={value ? `${value}\nRename this layer — the name shows in the Layers panel and Timeline` : 'Rename this layer — the name shows in the Layers panel and Timeline'}
            aria-label="Layer name"
            data-layer-name
            className="block w-full -ml-1.5 px-1.5 py-1 rounded-md resize-none overflow-y-auto bg-transparent text-[13px] leading-[18px] font-semibold text-gray-50 placeholder:text-gray-300 break-words hover:bg-overlay/[0.05] focus:bg-ui-800 focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-[height,background-color,box-shadow] duration-200 ease-out motion-reduce:transition-none"
        />
    );
}
