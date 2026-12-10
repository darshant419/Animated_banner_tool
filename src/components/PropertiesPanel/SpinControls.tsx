import React from 'react';
import { RotateCw, RotateCcw } from 'lucide-react';
import type { ElementSpin } from '../../store/designStore';

interface SpinControlsProps {
    spin?: ElementSpin;
    /** Banner length, shown as the default stop time. */
    totalDuration: number;
    onChange: (next: ElementSpin | undefined) => void;
}

const ACCENT = '#f59e0b';

const DEFAULT_SPIN: ElementSpin = { turnDuration: 3, direction: 'cw', start: 0 };

const inputClass =
    'w-full border border-ui-600 rounded px-2 py-1.5 text-xs focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100';

/** Parses a number field; empty or invalid returns undefined. */
const readNumber = (raw: string): number | undefined => {
    if (raw.trim() === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
};

/**
 * "Spin on top": a continuous spin that keeps turning the layer while its
 * entrance, keyframes and exit move, scale or fade it, e.g. a glowing ring
 * that spins while it zooms in and out.
 */
export const SpinControls: React.FC<SpinControlsProps> = ({ spin, totalDuration, onChange }) => {
    const on = !!spin;
    const value = spin ?? DEFAULT_SPIN;
    const set = (patch: Partial<ElementSpin>) => onChange({ ...value, ...patch });

    const chip = (active: boolean): React.CSSProperties => ({
        background: active ? `${ACCENT}22` : 'rgb(var(--ui-800))',
        border: `1px solid ${active ? ACCENT + '70' : 'rgb(var(--ui-600))'}`,
        color: active ? ACCENT : 'rgb(var(--ui-250))',
    });

    return (
        <div className="space-y-3 border-t border-ui-700 pt-4" data-spin-controls>
            <div className="flex items-center justify-between">
                <label
                    htmlFor="spin-on-top"
                    className="text-xs font-semibold text-gray-300 uppercase tracking-wider"
                    title="Keeps turning the layer while its other animations play"
                >
                    Spin on top
                </label>
                <input
                    id="spin-on-top"
                    type="checkbox"
                    checked={on}
                    onChange={(e) => onChange(e.target.checked ? { ...DEFAULT_SPIN } : undefined)}
                    className="w-4 h-4 accent-amber-500 cursor-pointer"
                />
            </div>

            {!on ? (
                <p className="text-[10px] text-gray-500">
                    Spins the layer continuously while its entrance, keyframes and exit play.
                </p>
            ) : (
                <>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => set({ direction: 'cw' })}
                            className="flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition"
                            style={chip(value.direction !== 'ccw')}
                            data-spin-direction="cw"
                        >
                            <RotateCw size={12} /> Clockwise
                        </button>
                        <button
                            type="button"
                            onClick={() => set({ direction: 'ccw' })}
                            className="flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition"
                            style={chip(value.direction === 'ccw')}
                            data-spin-direction="ccw"
                        >
                            <RotateCcw size={12} /> Anti-clockwise
                        </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                        <div>
                            <label className="text-[10px] text-gray-400 mb-1 block" title="Seconds for one full turn (lower = faster)">
                                Sec per turn
                            </label>
                            <input
                                type="number"
                                min={0.1}
                                step={0.1}
                                value={value.turnDuration}
                                onChange={(e) => {
                                    const n = readNumber(e.target.value);
                                    if (n !== undefined && n > 0) set({ turnDuration: n });
                                }}
                                className={inputClass}
                                data-spin-field="turn"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] text-gray-400 mb-1 block" title="Seconds from the banner start when the spin begins">
                                Start (s)
                            </label>
                            <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={value.start}
                                onChange={(e) => set({ start: Math.max(0, readNumber(e.target.value) ?? 0) })}
                                className={inputClass}
                                data-spin-field="start"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] text-gray-400 mb-1 block" title="Seconds from the banner start when the spin stops (empty = banner end)">
                                Stop at (s)
                            </label>
                            <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={value.end ?? ''}
                                placeholder={`${totalDuration} (end)`}
                                onChange={(e) => set({ end: readNumber(e.target.value) })}
                                className={inputClass}
                                data-spin-field="end"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] text-gray-400 mb-1 block" title="Seconds the spin takes to glide to a stop (0 = stops dead)">
                                Glide to stop (s)
                            </label>
                            <input
                                type="number"
                                min={0}
                                step={0.1}
                                value={value.stopEase ?? 0}
                                onChange={(e) => set({ stopEase: Math.max(0, readNumber(e.target.value) ?? 0) })}
                                className={inputClass}
                                data-spin-field="stopEase"
                            />
                        </div>
                    </div>
                    <p className="text-[10px] text-gray-500">
                        Turns around the Rotation Center while the layer's other animations play.
                    </p>
                </>
            )}
        </div>
    );
};
