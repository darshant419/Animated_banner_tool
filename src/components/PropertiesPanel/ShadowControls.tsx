import React from 'react';
import type { DesignElement } from '../../store/designStore';
import { NO_SHADOW } from '../../utils/imageEffects';
import { ColorField, Grid, Hint, InlineRow, NumberField, SliderField, Switch } from './ui';

export { SliderField } from './ui';

type ShadowPatch = Pick<DesignElement, 'shadowColor' | 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY' | 'shadowOpacity'>;

interface ShadowControlsProps {
    element: DesignElement;
    onChange: (patch: Partial<DesignElement>) => void;
    /** Accessible name of the on/off switch, e.g. "Image shadow". */
    switchLabel: string;
    /** Shadow used when the switch is turned on. */
    defaults: ShadowPatch;
    /** One-click looks shown as chips above the fine controls. */
    presets?: Array<{ label: string; shadow: ShadowPatch }>;
    hint?: string;
}

/**
 * Shadow on/off switch with colour, opacity, blur and offset. Images, text and
 * shapes share the same shadow fields (shadowColor, shadowBlur, ...).
 */
export const ShadowControls: React.FC<ShadowControlsProps> = ({ element, onChange, switchLabel, defaults, presets, hint }) => {
    const shadowOn = Boolean(element.shadowColor);
    const shadowOpacity = Math.round((element.shadowOpacity ?? 1) * 100);
    const isPreset = (shadow: ShadowPatch) =>
        (Object.keys(shadow) as Array<keyof ShadowPatch>).every((key) => element[key] === shadow[key]);

    return (
        <div className="space-y-3">
            <InlineRow label="Shadow">
                <Switch checked={shadowOn} label={switchLabel} onChange={(on) => onChange(on ? { ...defaults } : { ...NO_SHADOW })} />
            </InlineRow>

            {shadowOn && (
                <>
                    {presets && presets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Shadow presets">
                            {presets.map((preset) => {
                                const active = isPreset(preset.shadow);
                                return (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => onChange({ ...preset.shadow })}
                                        className={`h-7 px-2.5 rounded-lg text-[11px] font-medium transition ${active
                                            ? 'bg-red-500/10 text-red-400 ring-1 ring-red-500/40'
                                            : 'bg-overlay/[0.05] text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.09]'}`}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <ColorField label="Color" aria-label="Shadow color" value={element.shadowColor || '#000000'} onChange={(v) => onChange({ shadowColor: v })} />
                    <SliderField
                        label="Shadow opacity"
                        value={shadowOpacity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v) => onChange({ shadowOpacity: v / 100 })}
                    />
                    <Grid cols={3}>
                        <NumberField
                            label="Blur"
                            aria-label="Shadow blur"
                            min={0}
                            value={element.shadowBlur ?? 0}
                            onChange={(v) => onChange({ shadowBlur: Math.max(0, v ?? 0) })}
                        />
                        <NumberField
                            label="Offset X"
                            aria-label="Shadow offset X"
                            value={element.shadowOffsetX ?? 0}
                            onChange={(v) => onChange({ shadowOffsetX: v ?? 0 })}
                        />
                        <NumberField
                            label="Offset Y"
                            aria-label="Shadow offset Y"
                            value={element.shadowOffsetY ?? 0}
                            onChange={(v) => onChange({ shadowOffsetY: v ?? 0 })}
                        />
                    </Grid>
                    {hint && <Hint>{hint}</Hint>}
                </>
            )}
        </div>
    );
};
