import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import { DEFAULT_IMAGE_SHADOW, IMAGE_BLUR_MAX, NO_SHADOW, getImageBlur } from '../../utils/imageEffects';
import { ShadowControls, SliderField } from './ShadowControls';

interface ImageEffectsSectionProps {
    element: DesignElement;
    onChange: (patch: Partial<DesignElement>) => void;
}

/**
 * Opacity, blur and drop shadow for an image. The same values drive the
 * canvas and the exported HTML5 banner (see utils/imageEffects).
 */
export const ImageEffectsSection: React.FC<ImageEffectsSectionProps> = ({ element, onChange }) => {
    if (element.type !== 'image') return null;

    const opacity = element.opacity ?? 100;
    const blur = getImageBlur(element);
    const hasEffects = opacity !== 100 || blur > 0 || Boolean(element.shadowColor);

    return (
        <div className="space-y-4 border-t border-ui-700 pt-4">
            <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-gray-400 uppercase">Image Effects</label>
                {hasEffects && (
                    <button
                        type="button"
                        onClick={() => onChange({ opacity: 100, blur: undefined, ...NO_SHADOW })}
                        className="flex items-center gap-1 text-[11px] text-gray-400 hover:text-gray-50 transition"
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

            <ShadowControls
                element={element}
                onChange={onChange}
                switchLabel="Image shadow"
                defaults={DEFAULT_IMAGE_SHADOW}
                hint="The shadow follows the image's transparent areas (e.g. a cut-out logo)."
            />
        </div>
    );
};
