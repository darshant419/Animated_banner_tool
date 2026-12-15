import React from 'react';
import { ArrowLeftRight, Scan, Square } from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import {
    DEFAULT_GRADIENT_ANGLE,
    DEFAULT_GRADIENT_END,
    DEFAULT_GRADIENT_START,
    getCssBackground,
    type FillType,
    type LineStyle,
} from '../../utils/shapeFill';
import { DEFAULT_IMAGE_SHADOW } from '../../utils/imageEffects';
import { CORNERS, getCornerRadii, hasCornerRadii, setCornerRadius, toggleCornerRadii } from '../../utils/cornerRadius';
import { ShadowControls } from './ShadowControls';
import { ColorField, Grid, NumberField, Section, Segmented, SliderField } from './ui';

interface ShapeStyleSectionProps {
    element: DesignElement;
    onChange: (patch: Partial<DesignElement>) => void;
}

/**
 * Look of the drawn elements: fill (solid / linear / radial gradient), border
 * and shadow for rectangles and circles, stroke for lines, colour for vector
 * shapes (arrows, decorative lines).
 */
export const ShapeStyleSection: React.FC<ShapeStyleSectionProps> = ({ element, onChange }) => {
    if (element.type === 'line') return <LineControls element={element} onChange={onChange} />;
    if (element.type === 'shape') {
        return (
            <Section id="shape-fill" title="Fill">
                <div data-shape-style className="space-y-3">
                    <ColorField label="Color" value={element.fill || '#000000'} onChange={(v) => onChange({ fill: v })} />
                    <SliderField label="Opacity" value={element.opacity ?? 100} min={0} max={100} unit="%" onChange={(v) => onChange({ opacity: v })} />
                </div>
            </Section>
        );
    }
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
        <>
            <Section
                id="shape-fill"
                title="Fill"
                action={<span className="block w-5 h-5 rounded-md border border-overlay/15" style={{ background: getCssBackground(element) }} aria-hidden="true" />}
            >
                <Segmented<FillType>
                    ariaLabel="Fill type"
                    value={fillType}
                    onChange={setFillType}
                    options={[
                        { value: 'solid', label: 'Solid' },
                        { value: 'linear', label: 'Linear' },
                        { value: 'radial', label: 'Radial' },
                    ]}
                />
                {fillType === 'solid' ? (
                    <ColorField label="Color" value={element.fill || '#d1d5db'} onChange={(v) => onChange({ fill: v })} />
                ) : (
                    <>
                        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
                            <ColorField label={fillType === 'radial' ? 'Center' : 'Start'} value={start} onChange={(v) => onChange({ gradientStart: v })} />
                            <button
                                type="button"
                                onClick={() => onChange({ gradientStart: end, gradientEnd: start })}
                                className="h-8 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.07] transition"
                                title="Swap colors"
                                aria-label="Swap gradient colors"
                            >
                                <ArrowLeftRight size={13} />
                            </button>
                            <ColorField label={fillType === 'radial' ? 'Edge' : 'End'} value={end} onChange={(v) => onChange({ gradientEnd: v })} />
                        </div>
                        {fillType === 'linear' && (
                            <SliderField label="Angle" value={angle} min={0} max={360} unit="°" onChange={(v) => onChange({ gradientAngle: v })} />
                        )}
                    </>
                )}
                <SliderField label="Opacity" value={element.opacity ?? 100} min={0} max={100} unit="%" onChange={(v) => onChange({ opacity: v })} />
            </Section>

            <Section id="shape-border" title="Border & corners" defaultOpen={Boolean(element.strokeWidth || element.cornerRadius || hasCornerRadii(element))}>
                <Grid>
                    <ColorField label="Color" aria-label="Border color" value={element.stroke || '#000000'} onChange={(v) => onChange({ stroke: v })} />
                    <NumberField
                        label="Width"
                        aria-label="Border width"
                        min={0}
                        suffix="px"
                        value={element.strokeWidth || 0}
                        onChange={(v) => {
                            const width = Math.max(0, v ?? 0);
                            // A width with no colour yet would be invisible: default it to black.
                            onChange(width > 0 && !element.stroke ? { strokeWidth: width, stroke: '#000000' } : { strokeWidth: width });
                        }}
                    />
                </Grid>
                {element.type === 'rect' && <CornerRadiusControls element={element} onChange={onChange} />}
            </Section>

            <Section id="shape-shadow" title="Shadow" defaultOpen={Boolean(element.shadowColor)}>
                <ShadowControls element={element} onChange={onChange} switchLabel="Shape shadow" defaults={DEFAULT_IMAGE_SHADOW} />
            </Section>
        </>
    );
};

/** A tiny square with the given corner rounded, as a field prefix. */
const CornerGlyph: React.FC<{ index: number }> = ({ index }) => (
    <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true" style={{ transform: `rotate(${index * 90}deg)` }}>
        <path d="M1.5 10V6.5A5 5 0 0 1 6.5 1.5H10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
);

/**
 * Corner radius: one value for every corner, or (with the toggle) each corner
 * on its own: top left, top right, bottom right, bottom left.
 */
const CornerRadiusControls: React.FC<ShapeStyleSectionProps> = ({ element, onChange }) => {
    const separate = hasCornerRadii(element);
    const radii = getCornerRadii(element);
    return (
        <div data-corner-radius className="space-y-2">
            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                <NumberField
                    label="Corner radius"
                    min={0}
                    suffix="px"
                    value={separate ? undefined : element.cornerRadius || 0}
                    placeholder={separate ? 'Mixed' : undefined}
                    allowEmpty={separate}
                    disabled={separate}
                    title={separate ? 'Each corner is set below' : 'Radius of all four corners'}
                    onChange={(v) => v !== undefined && onChange({ cornerRadius: Math.max(0, v), cornerRadii: undefined })}
                />
                <button
                    type="button"
                    onClick={() => onChange(toggleCornerRadii(element))}
                    aria-pressed={separate}
                    aria-label="Individual corners"
                    data-corner-toggle
                    title={separate
                        ? 'Each corner has its own radius. Click to use one radius for all corners.'
                        : 'Set each corner separately'}
                    className={`h-8 w-8 flex items-center justify-center rounded-lg transition ${separate
                        ? 'text-red-400 bg-red-500/10'
                        : 'text-gray-500 hover:text-gray-200 hover:bg-overlay/[0.07]'}`}
                >
                    {separate ? <Scan size={14} /> : <Square size={14} />}
                </button>
            </div>
            {separate && (
                <Grid>
                    {/* Laid out like the shape: top left, top right / bottom left, bottom right. */}
                    {[0, 1, 3, 2].map((i) => (
                        <NumberField
                            key={CORNERS[i].key}
                            prefix={<CornerGlyph index={i} />}
                            aria-label={`${CORNERS[i].label} radius`}
                            title={`${CORNERS[i].label} corner radius`}
                            data-field={`radius-${CORNERS[i].key}`}
                            min={0}
                            suffix="px"
                            value={radii[i]}
                            onChange={(v) => v !== undefined && onChange(setCornerRadius(element, i, v))}
                        />
                    ))}
                </Grid>
            )}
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
        <Section id="line-style" title="Line">
            <Segmented<LineStyle>
                ariaLabel="Line style"
                value={style}
                onChange={(s) => onChange({ lineStyle: s })}
                options={[
                    { value: 'solid', label: 'Solid' },
                    { value: 'dashed', label: 'Dashed' },
                    { value: 'dotted', label: 'Dotted' },
                ]}
            />
            <ColorField label="Color" value={element.stroke || '#000000'} onChange={(v) => onChange({ stroke: v })} />
            <Grid>
                <NumberField label="Thickness" min={1} suffix="px" value={thickness} onChange={(v) => v !== undefined && setThickness(v)} />
                <NumberField
                    label="Length"
                    min={1}
                    suffix="px"
                    value={Math.round(element.width || 200)}
                    onChange={(v) => v !== undefined && onChange({ width: Math.max(1, v) })}
                />
            </Grid>
            <SliderField label="Opacity" value={element.opacity ?? 100} min={0} max={100} unit="%" onChange={(v) => onChange({ opacity: v })} />
        </Section>
    );
};
