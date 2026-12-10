import React from 'react';
import type { DesignElement } from '../../store/designStore';
import { NO_SHADOW } from '../../utils/imageEffects';

type ShadowPatch = Pick<DesignElement, 'shadowColor' | 'shadowBlur' | 'shadowOffsetX' | 'shadowOffsetY' | 'shadowOpacity'>;

const SLIDER_CLASS = 'w-full h-1.5 bg-ui-650 rounded-lg appearance-none cursor-pointer accent-red-500';
const NUMBER_CLASS =
    'w-full border border-ui-600 rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-ui-800 text-gray-100';

export const SliderField: React.FC<{
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    unit: string;
    onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, unit, onChange }) => (
    <div>
        <div className="flex justify-between mb-1">
            <label className="text-xs text-gray-400 block">{label}</label>
            <span className="text-xs text-gray-400 tabular-nums">{value}{unit}</span>
        </div>
        <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className={SLIDER_CLASS}
        />
    </div>
);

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
 * Shadow on/off switch with colour, opacity, blur and offset. Images and text
 * share the same shadow fields (shadowColor, shadowBlur, ...).
 */
export const ShadowControls: React.FC<ShadowControlsProps> = ({ element, onChange, switchLabel, defaults, presets, hint }) => {
    const shadowOn = Boolean(element.shadowColor);
    const shadowOpacity = Math.round((element.shadowOpacity ?? 1) * 100);
    const isPreset = (shadow: ShadowPatch) =>
        (Object.keys(shadow) as Array<keyof ShadowPatch>).every((key) => element[key] === shadow[key]);

    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between">
                <span className="text-xs text-gray-400">Shadow</span>
                <button
                    type="button"
                    role="switch"
                    aria-checked={shadowOn}
                    aria-label={switchLabel}
                    onClick={() => onChange(shadowOn ? { ...NO_SHADOW } : { ...defaults })}
                    className={`relative w-8 h-[18px] rounded-full transition ${shadowOn ? 'bg-red-600' : 'bg-ui-550'}`}
                >
                    <span
                        className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all ${shadowOn ? 'left-[16px]' : 'left-[2px]'}`}
                    />
                </button>
            </div>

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
                                        className={`h-7 px-2.5 rounded-md border text-xs font-medium transition ${active
                                            ? 'border-red-500/50 bg-red-500/10 text-red-400'
                                            : 'border-ui-600 text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.06]'}`}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    <div className="grid grid-cols-[auto_1fr] gap-3 items-end">
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Color</label>
                            <input
                                type="color"
                                value={element.shadowColor || '#000000'}
                                onChange={(e) => onChange({ shadowColor: e.target.value })}
                                aria-label="Shadow color"
                                className="w-10 h-8 rounded cursor-pointer border border-ui-600 bg-transparent"
                            />
                        </div>
                        <SliderField
                            label="Shadow opacity"
                            value={shadowOpacity}
                            min={0}
                            max={100}
                            unit="%"
                            onChange={(v) => onChange({ shadowOpacity: v / 100 })}
                        />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Blur</label>
                            <input
                                type="number"
                                min={0}
                                value={element.shadowBlur ?? 0}
                                onChange={(e) => onChange({ shadowBlur: Math.max(0, Number(e.target.value) || 0) })}
                                aria-label="Shadow blur"
                                className={NUMBER_CLASS}
                            />
                        </div>
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">X</label>
                            <input
                                type="number"
                                value={element.shadowOffsetX ?? 0}
                                onChange={(e) => onChange({ shadowOffsetX: Number(e.target.value) || 0 })}
                                aria-label="Shadow offset X"
                                className={NUMBER_CLASS}
                            />
                        </div>
                        <div>
                            <label className="text-xs text-gray-400 mb-1 block">Y</label>
                            <input
                                type="number"
                                value={element.shadowOffsetY ?? 0}
                                onChange={(e) => onChange({ shadowOffsetY: Number(e.target.value) || 0 })}
                                aria-label="Shadow offset Y"
                                className={NUMBER_CLASS}
                            />
                        </div>
                    </div>
                    {hint && <p className="text-[10px] text-gray-500">{hint}</p>}
                </>
            )}
        </div>
    );
};
