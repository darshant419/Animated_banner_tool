import React from 'react';
import { RotateCw, RotateCcw } from 'lucide-react';
import type { ElementSpin } from '../../store/designStore';
import { Grid, Hint, NumberField, Section, Segmented, Switch } from './ui';

interface SpinControlsProps {
    spin?: ElementSpin;
    /** Banner length, shown as the default stop time. */
    totalDuration: number;
    onChange: (next: ElementSpin | undefined) => void;
}

const DEFAULT_SPIN: ElementSpin = { turnDuration: 3, direction: 'cw', start: 0 };

/**
 * "Spin on top": a continuous spin that keeps turning the layer while its
 * entrance, keyframes and exit move, scale or fade it, e.g. a glowing ring
 * that spins while it zooms in and out.
 */
export const SpinControls: React.FC<SpinControlsProps> = ({ spin, totalDuration, onChange }) => {
    const on = !!spin;
    const value = spin ?? DEFAULT_SPIN;
    const set = (patch: Partial<ElementSpin>) => onChange({ ...value, ...patch });

    return (
        <Section
            id="spin"
            title="Spin on top"
            action={<Switch id="spin-on-top" checked={on} label="Spin on top" onChange={(c) => onChange(c ? { ...DEFAULT_SPIN } : undefined)} />}
            defaultOpen={on}
        >
            <div data-spin-controls className="space-y-3">
                {!on ? (
                    <Hint>Spins the layer continuously while its entrance, keyframes and exit play.</Hint>
                ) : (
                    <>
                        <Segmented<'cw' | 'ccw'>
                            ariaLabel="Spin direction"
                            value={value.direction === 'ccw' ? 'ccw' : 'cw'}
                            onChange={(d) => set({ direction: d })}
                            options={[
                                { value: 'cw', label: 'Clockwise', icon: <RotateCw size={12} />, data: { 'spin-direction': 'cw' } },
                                { value: 'ccw', label: 'Anti-clockwise', icon: <RotateCcw size={12} />, data: { 'spin-direction': 'ccw' } },
                            ]}
                        />
                        <Grid>
                            <NumberField
                                label="Sec per turn"
                                title="Seconds for one full turn (lower = faster)"
                                min={0.1}
                                step={0.1}
                                suffix="s"
                                value={value.turnDuration}
                                onChange={(n) => { if (n !== undefined && n > 0) set({ turnDuration: n }); }}
                                data-field="spin-turn"
                            />
                            <NumberField
                                label="Start"
                                title="Seconds from the banner start when the spin begins"
                                min={0}
                                step={0.1}
                                suffix="s"
                                value={value.start}
                                onChange={(n) => set({ start: Math.max(0, n ?? 0) })}
                                data-field="spin-start"
                            />
                            <NumberField
                                label="Stop at"
                                title="Seconds from the banner start when the spin stops (empty = banner end)"
                                min={0}
                                step={0.1}
                                suffix="s"
                                allowEmpty
                                value={value.end}
                                placeholder={`${totalDuration} (end)`}
                                onChange={(n) => set({ end: n })}
                                data-field="spin-end"
                            />
                            <NumberField
                                label="Glide to stop"
                                title="Seconds the spin takes to glide to a stop (0 = stops dead)"
                                min={0}
                                step={0.1}
                                suffix="s"
                                value={value.stopEase ?? 0}
                                onChange={(n) => set({ stopEase: Math.max(0, n ?? 0) })}
                                data-field="spin-stopEase"
                            />
                        </Grid>
                        <Hint>Turns around the rotation centre while the layer's other animations play.</Hint>
                    </>
                )}
            </div>
        </Section>
    );
};
