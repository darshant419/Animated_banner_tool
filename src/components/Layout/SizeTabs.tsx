import { useLayoutEffect, useRef, useState } from 'react';

interface SizeTab {
    id: string;
    label: string;
    width: number;
    height: number;
}

interface SizeTabsProps {
    artboards: SizeTab[];
    activeId: string | null;
    onSelect: (id: string) => void;
}

/**
 * The banner sizes in the top bar. The red highlight slides from the old
 * size to the one clicked (instead of jumping), and a size that was scrolled
 * out of the strip glides into view.
 */
export function SizeTabs({ artboards, activeId, onSelect }: SizeTabsProps) {
    const stripRef = useRef<HTMLDivElement>(null);
    // `slide` is off for the first placement: the pill appears where it
    // belongs, and only later moves glide.
    const [pill, setPill] = useState<{ left: number; width: number; slide: boolean } | null>(null);
    const placedRef = useRef(false);
    const sizesKey = artboards.map((ab) => `${ab.id}:${ab.width}x${ab.height}`).join('|');

    useLayoutEffect(() => {
        const strip = stripRef.current;
        if (!strip) return;
        const place = () => {
            const tab = strip.querySelector<HTMLElement>(`[data-size-tab="${CSS.escape(activeId ?? '')}"]`);
            if (!tab) {
                setPill(null);
                return;
            }
            const left = tab.offsetLeft;
            const width = tab.offsetWidth;
            setPill((prev) => (prev && prev.left === left && prev.width === width ? prev : { left, width, slide: prev !== null }));
        };
        place();
        strip.querySelector<HTMLElement>(`[data-size-tab="${CSS.escape(activeId ?? '')}"]`)
            ?.scrollIntoView({ behavior: placedRef.current ? 'smooth' : 'auto', block: 'nearest', inline: 'nearest' });
        placedRef.current = true;
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place);
        observer?.observe(strip);
        return () => observer?.disconnect();
    }, [activeId, sizesKey]);

    return (
        <div
            ref={stripRef}
            className="relative flex items-center gap-0.5 min-w-0 overflow-x-auto"
            style={{ scrollbarWidth: 'none' }}
            data-size-tabs
        >
            {pill && (
                <span
                    aria-hidden
                    data-size-pill
                    className={`absolute top-0 left-0 h-7 rounded-lg bg-red-600 shadow-[0_2px_10px_rgba(220,38,38,0.25)] pointer-events-none motion-reduce:transition-none ${pill.slide ? 'transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]' : ''}`}
                    style={{ width: pill.width, transform: `translateX(${pill.left}px)` }}
                />
            )}
            {artboards.map((ab) => {
                const active = activeId === ab.id;
                return (
                    <button
                        key={ab.id}
                        data-size-tab={ab.id}
                        onClick={() => onSelect(ab.id)}
                        aria-pressed={active}
                        className={`relative h-7 shrink-0 px-2.5 rounded-lg text-[11.5px] font-medium tabular-nums transition-colors duration-300 ${active
                            ? 'text-white'
                            : 'text-ui-300 hover:text-gray-50 hover:bg-overlay/[0.06]'}`}
                        title={`${ab.label} — ${ab.width}×${ab.height}`}
                    >
                        {ab.width}×{ab.height}
                    </button>
                );
            })}
        </div>
    );
}
