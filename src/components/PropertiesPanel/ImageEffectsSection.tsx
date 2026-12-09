import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import { DEFAULT_IMAGE_SHADOW, IMAGE_BLUR_MAX, getImageBlur } from '../../utils/imageEffects';

interface ImageEffectsSectionProps {
    element: DesignElement;
    onChange: (patch: Partial<DesignElement>) => void;
}

const SLIDER_CLASS = 'w-full h-1.5 bg-[#26262f] rounded-lg appearance-none cursor-pointer accent-red-500';
const NUMBER_CLASS =
    'w-full border border-[#2a2a35] rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-[#1a1a21] text-gray-100';

const SliderField: React.FC<{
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

/**
 * Opacity, blur and drop shadow for an image. The same values drive the
 * canvas and the exported HTML5 banner (see utils/imageEffects).
 */
export const ImageEffectsSection: React.FC<ImageEffectsSectionProps> = ({ element, onChange }) => {
    if (element.type !== 'image') return null;

    const opacity = element.opacity ?? 100;
    const blur = getImageBlur(element);
    const shadowOn = Boolean(element.shadowColor);
    const shadowOpacity = Math.round((element.shadowOpacity ?? 1) * 100);
    const hasEffects = opacity !== 100 || blur > 0 || shadowOn;

    const setShadow = (on: boolean) =>
        onChange(
            on
                ? { ...DEFAULT_IMAGE_SHADOW }
                : { shadowColor: undefined, shadowBlur: undefined, shadowOffsetX: undefined, shadowOffsetY: undefined, shadowOpacity: undefined },
        );

    return (
        <div className="space-y-4 border-t border-[#232330] pt-4">
            <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-400 uppercase">Image Effects</label>
                {hasEffects && (
                    <button
                        type="button"
                        onClick={() =>
                            onChange({
                                opacity: 100,
                                blur: undefined,
                                shadowColor: undefined,
                                shadowBlur: undefined,
                                shadowOffsetX: undefined,
                                shadowOffsetY: undefined,
                                shadowOpacity: undefined,
                            })
                        }
                        className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-white transition"
                        title="Remove opacity, blur and shadow"
                    >
                        <RotateCcw size={11} />
                        Reset
                    </button>
                )}
            </div>

            <SliderField label="Opacity" value={opacity} min={0} max={100} unit="%" onChange={(v) => onChange({ opacity: v })} />
            <SliderField
                label="Blur"
                value={blur}
                min={0}
                max={IMAGE_BLUR_MAX}
                step={0.5}
                unit="px"
                onChange={(v) => onChange({ blur: v > 0 ? v : undefined })}
            />

            <div className="space-y-3">
                <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-400">Shadow</span>
                    <button
                        type="button"
                        role="switch"
                        aria-checked={shadowOn}
                        aria-label="Image shadow"
                        onClick={() => setShadow(!shadowOn)}
                        className={`relative w-8 h-[18px] rounded-full transition ${shadowOn ? 'bg-red-600' : 'bg-[#33333f]'}`}
                    >
                        <span
                            className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all ${shadowOn ? 'left-[16px]' : 'left-[2px]'}`}
                        />
                    </button>
                </div>

                {shadowOn && (
                    <>
                        <div className="grid grid-cols-[auto_1fr] gap-3 items-end">
                            <div>
                                <label className="text-xs text-gray-400 mb-1 block">Color</label>
                                <input
                                    type="color"
                                    value={element.shadowColor || '#000000'}
                                    onChange={(e) => onChange({ shadowColor: e.target.value })}
                                    aria-label="Shadow color"
                                    className="w-10 h-8 rounded cursor-pointer border border-[#2a2a35] bg-transparent"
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
                        <p className="text-[10px] text-gray-500">The shadow follows the image's transparent areas (e.g. a cut-out logo).</p>
                    </>
                )}
            </div>
        </div>
    );
};
