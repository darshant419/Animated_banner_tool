import React from 'react';
import { ArrowLeftRight } from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import {
    DEFAULT_GRADIENT_ANGLE,
    DEFAULT_GRADIENT_END,
    DEFAULT_GRADIENT_START,
    getCssBackground,
    type FillType,
    type LineStyle,
} from '../../utils/shapeFill';

interface ShapeStyleSectionProps {
    element: DesignElement;
    onChange: (patch: Partial<DesignElement>) => void;
}

const inputClass =
    'w-full border border-[#2a2a35] rounded px-2 py-1.5 text-sm focus:border-red-500 focus:outline-none bg-[#1a1a21] text-gray-100';

const segClass = (active: boolean) =>
    `flex-1 py-1.5 rounded-md text-xs font-medium transition ${active ? 'bg-red-600 text-white' : 'text-gray-400 hover:text-white hover:bg-white/10'
    }`;

const ColorField: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
    <div>
        <label className="text-xs text-gray-400 mb-1 block">{label}</label>
        <div className="flex items-center gap-2">
            <input
                type="color"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="w-8 h-8 rounded cursor-pointer border border-[#2a2a35] bg-transparent"
            />
            <span className="text-xs text-gray-400 font-mono uppercase">{value}</span>
        </div>
    </div>
);

const OpacityField: React.FC<{ value: number; onChange: (v: number) => void }> = ({ value, onChange }) => (
    <div>
        <div className="flex justify-between mb-1">
            <label className="text-xs text-gray-400 block">Opacity</label>
            <span className="text-xs text-gray-400">{value}%</span>
        </div>
        <input
            type="range"
            min="0"
            max="100"
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-full h-1.5 bg-[#26262f] rounded-lg appearance-none cursor-pointer accent-red-500"
        />
    </div>
);

/** Fill (solid / linear / radial gradient) + border controls for rect & circle, and stroke controls for lines. */
export const ShapeStyleSection: React.FC<ShapeStyleSectionProps> = ({ element, onChange }) => {
    if (element.type === 'line') return <LineControls element={element} onChange={onChange} />;
    if (element.type !== 'rect' && element.type !== 'circle') return null;

    const fillType: FillType = element.fillType || 'solid';
    const start = element.gradientStart || element.fill || DEFAULT_GRADIENT_START;
    const end = element.gradientEnd || DEFAULT_GRADIENT_END;
    const angle = element.gradientAngle ?? DEFAULT_GRADIENT_ANGLE;

    const setFillType = (next: FillType) => {
        if (next === fillType) return;
        // Seed the gradient from the current solid colour the first time.
        onChange(
            next === 'solid'
                ? { fillType: 'solid' }
                : { fillType: next, gradientStart: start, gradientEnd: end, gradientAngle: angle },
        );
    };

    return (
        <div className="space-y-4 border-t border-[#232330] pt-4">
            <label className="text-xs font-medium text-gray-400 uppercase">Fill</label>
            <div className="space-y-3">
                <div className="flex gap-1 p-1 rounded-lg bg-[#1a1a21] border border-[#2a2a35]">
                    <button type="button" className={segClass(fillType === 'solid')} onClick={() => setFillType('solid')}>Solid</button>
                    <button type="button" className={segClass(fillType === 'linear')} onClick={() => setFillType('linear')}>Linear</button>
                    <button type="button" className={segClass(fillType === 'radial')} onClick={() => setFillType('radial')}>Radial</button>
                </div>

                {/* Live swatch of the current fill */}
                <div
                    className="h-8 rounded-md border border-[#2a2a35]"
                    style={{ background: getCssBackground(element) }}
                    aria-hidden="true"
                />

                {fillType === 'solid' ? (
                    <ColorField label="Color" value={element.fill || '#d1d5db'} onChange={(v) => onChange({ fill: v })} />
                ) : (
                    <>
                        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                            <ColorField label={fillType === 'radial' ? 'Center' : 'Start'} value={start} onChange={(v) => onChange({ gradientStart: v })} />
                            <button
                                type="button"
                                onClick={() => onChange({ gradientStart: end, gradientEnd: start })}
                                className="mb-1 p-1.5 rounded text-gray-400 hover:text-white hover:bg-white/10 transition"
                                title="Swap colors"
                                aria-label="Swap gradient colors"
                            >
                                <ArrowLeftRight size={14} />
                            </button>
                            <ColorField label={fillType === 'radial' ? 'Edge' : 'End'} value={end} onChange={(v) => onChange({ gradientEnd: v })} />
                        </div>
                        {fillType === 'linear' && (
                            <div>
                                <div className="flex justify-between mb-1">
                                    <label className="text-xs text-gray-400 block">Angle</label>
                                    <span className="text-xs text-gray-400">{angle}°</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="360"
                                    step="1"
                                    value={angle}
                                    onChange={(e) => onChange({ gradientAngle: Number(e.target.value) })}
                                    className="w-full h-1.5 bg-[#26262f] rounded-lg appearance-none cursor-pointer accent-red-500"
                                />
                            </div>
                        )}
                    </>
                )}

                <OpacityField value={element.opacity ?? 100} onChange={(v) => onChange({ opacity: v })} />

                <div className="grid grid-cols-2 gap-3">
                    <ColorField label="Border Color" value={element.stroke || '#000000'} onChange={(v) => onChange({ stroke: v })} />
                    <div>
                        <label className="text-xs text-gray-400 mb-1 block">Border Width</label>
                        <input
                            type="number"
                            min="0"
                            value={element.strokeWidth || 0}
                            onChange={(e) => {
                                const width = Math.max(0, Number(e.target.value));
                                // A width with no colour yet would be invisible: default it to black.
                                onChange(width > 0 && !element.stroke ? { strokeWidth: width, stroke: '#000000' } : { strokeWidth: width });
                            }}
                            className={inputClass}
                        />
                    </div>
                </div>

                {element.type === 'rect' && (
                    <div>
                        <label className="text-xs text-gray-400 mb-1 block">Corner Radius</label>
                        <input
                            type="number"
                            min="0"
                            value={element.cornerRadius || 0}
                            onChange={(e) => onChange({ cornerRadius: Math.max(0, Number(e.target.value)) })}
                            className={inputClass}
                        />
                    </div>
                )}
            </div>
        </div>
    );
};

const LineControls: React.FC<ShapeStyleSectionProps> = ({ element, onChange }) => {
    const thickness = Math.max(1, element.strokeWidth || 2);
    const style: LineStyle = element.lineStyle || 'solid';

    const setThickness = (next: number) => {
        const t = Math.max(1, Math.round(next));
        // The element box is as tall as the line; keep the line's centre in place.
        const oldHeight = element.height || thickness;
        onChange({ strokeWidth: t, height: t, y: element.y + (oldHeight - t) / 2 });
    };

    return (
        <div className="space-y-4 border-t border-[#232330] pt-4">
            <label className="text-xs font-medium text-gray-400 uppercase">Line</label>
            <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                    <ColorField label="Color" value={element.stroke || '#000000'} onChange={(v) => onChange({ stroke: v })} />
                    <div>
                        <label className="text-xs text-gray-400 mb-1 block">Thickness</label>
                        <input type="number" min="1" value={thickness} onChange={(e) => setThickness(Number(e.target.value))} className={inputClass} />
                    </div>
                </div>
                <div>
                    <label className="text-xs text-gray-400 mb-1 block">Style</label>
                    <div className="flex gap-1 p-1 rounded-lg bg-[#1a1a21] border border-[#2a2a35]">
                        {(['solid', 'dashed', 'dotted'] as LineStyle[]).map((s) => (
                            <button key={s} type="button" className={segClass(style === s)} onClick={() => onChange({ lineStyle: s })}>
                                {s.charAt(0).toUpperCase() + s.slice(1)}
                            </button>
                        ))}
                    </div>
                </div>
                <div>
                    <label className="text-xs text-gray-400 mb-1 block">Length</label>
                    <input
                        type="number"
                        min="1"
                        value={Math.round(element.width || 200)}
                        onChange={(e) => onChange({ width: Math.max(1, Number(e.target.value)) })}
                        className={inputClass}
                    />
                </div>
                <OpacityField value={element.opacity ?? 100} onChange={(v) => onChange({ opacity: v })} />
            </div>
        </div>
    );
};
