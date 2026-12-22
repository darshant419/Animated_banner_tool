import React from 'react';
import { createPortal } from 'react-dom';
import { Check, Pipette } from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import { COLOR_PALETTES, collectUsedColors, getColorPalette, sameColor } from '../../utils/colorPalettes';

/*
 * The panel a colour field's swatch opens: named presets of a brand palette
 * (2 columns, swatch + name), the colours already used in this banner, and
 * the system picker for anything else. It stays open while you try colours;
 * a click outside or Escape closes it.
 */

const PALETTE_KEY = 'banner-color-palette';
const PANEL_WIDTH = 276;
const PANEL_ESTIMATED_HEIGHT = 330;

const readPalette = () => {
    try { return localStorage.getItem(PALETTE_KEY); } catch { return null; }
};
const writePalette = (id: string) => {
    try { localStorage.setItem(PALETTE_KEY, id); } catch { /* private mode: not remembered */ }
};

/** Below the anchor (above it when there is no room), kept inside the window. */
const placePanel = (anchor: HTMLElement) => {
    const r = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - PANEL_WIDTH - 8));
    const below = window.innerHeight - r.bottom;
    const top = below >= PANEL_ESTIMATED_HEIGHT || below >= r.top
        ? r.bottom + 6
        : Math.max(8, r.top - 6 - PANEL_ESTIMATED_HEIGHT);
    return { left, top };
};

export const ColorPresetPopover: React.FC<{
    anchor: HTMLElement;
    value: string;
    name: string;
    onPick: (hex: string) => void;
    onClose: () => void;
}> = ({ anchor, value, name, onPick, onClose }) => {
    const panelRef = React.useRef<HTMLDivElement>(null);
    const [paletteId, setPaletteId] = React.useState(() => getColorPalette(readPalette()).id);
    const palette = getColorPalette(paletteId);
    const elements = useDesignStore((s) => s.elements);
    const used = React.useMemo(() => collectUsedColors(elements), [elements]);
    // Re-place on scroll / resize (the panel is fixed, its field scrolls).
    const [, reposition] = React.useReducer((n: number) => n + 1, 0);

    React.useEffect(() => {
        const onDown = (e: MouseEvent) => {
            const t = e.target as Node;
            if (panelRef.current?.contains(t) || anchor.contains(t)) return;
            onClose();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('scroll', reposition, true);
        window.addEventListener('resize', reposition);
        return () => {
            document.removeEventListener('mousedown', onDown, true);
            document.removeEventListener('keydown', onKey, true);
            window.removeEventListener('scroll', reposition, true);
            window.removeEventListener('resize', reposition);
        };
    }, [anchor, onClose]);

    const pick = (hex: string) => onPick(hex.toLowerCase());
    const { left, top } = placePanel(anchor);

    return createPortal(
        <div
            ref={panelRef}
            role="dialog"
            aria-label={`${name} presets`}
            data-color-presets
            className="fixed z-[10010] rounded-xl border border-ui-600 bg-ui-850 shadow-2xl p-3"
            style={{ left, top, width: PANEL_WIDTH }}
        >
            <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold text-gray-300">Color presets</span>
                <select
                    value={palette.id}
                    onChange={(e) => { setPaletteId(e.target.value); writePalette(e.target.value); }}
                    aria-label="Palette"
                    data-palette-select
                    className="h-6 rounded-md border border-ui-600 bg-ui-800 text-[11px] text-gray-200 px-1.5 focus:outline-none focus:border-red-500 cursor-pointer"
                >
                    {COLOR_PALETTES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
                {palette.colors.map((c) => {
                    const active = sameColor(value, c.hex);
                    return (
                        <button
                            key={c.name + c.hex}
                            type="button"
                            onClick={() => pick(c.hex)}
                            title={`${c.name} · ${c.hex}`}
                            data-preset={c.hex}
                            aria-pressed={active}
                            className={`flex items-center gap-2 h-8 px-2 rounded-lg border text-left transition-colors ${active
                                ? 'border-red-500/70 bg-red-500/10'
                                : 'border-ui-600 bg-ui-800 hover:border-ui-500'}`}
                        >
                            <span className="w-4 h-4 rounded shrink-0 border border-overlay/20" style={{ background: c.hex }} />
                            <span className="text-[11px] text-gray-200 truncate flex-1">{c.name}</span>
                            {active && <Check size={11} className="text-red-400 shrink-0" />}
                        </button>
                    );
                })}
            </div>

            {used.length > 0 && (
                <>
                    <div className="text-[11px] font-semibold text-gray-300 mt-3 mb-1.5">In this banner</div>
                    <div className="flex flex-wrap gap-1.5">
                        {used.map((hex) => (
                            <button
                                key={hex}
                                type="button"
                                onClick={() => pick(hex)}
                                title={hex}
                                data-used-color={hex}
                                aria-label={`Use ${hex}`}
                                className={`w-6 h-6 rounded-md border transition ${sameColor(value, hex)
                                    ? 'border-red-500 ring-2 ring-red-500/30'
                                    : 'border-overlay/20 hover:scale-110'}`}
                                style={{ background: hex }}
                            />
                        ))}
                    </div>
                </>
            )}

            <label className="mt-3 flex items-center gap-2 h-8 px-2 rounded-lg border border-ui-600 bg-ui-800 hover:border-ui-500 cursor-pointer text-[11px] text-gray-200">
                <Pipette size={12} className="text-gray-400" />
                Custom color…
                <span className="ml-auto font-mono text-gray-400">{value.toUpperCase()}</span>
                <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'}
                    onChange={(e) => pick(e.target.value)}
                    aria-label={name}
                    className="sr-only"
                />
            </label>
        </div>,
        document.body,
    );
};
