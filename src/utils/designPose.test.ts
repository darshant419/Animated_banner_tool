import { describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { getDesignPose } from './keyframes';

const el = (patch: Partial<DesignElement> = {}): DesignElement => ({
    id: 'a', type: 'image', x: 100, y: 80, width: 50, height: 50, ...patch,
});
const kf = (id: string, time: number, patch: Record<string, number>) => ({ id, time, easing: 'none', ...patch });

describe('getDesignPose (layers shown at rest while designing)', () => {
    it('shows a preset-animated layer at its resting state', () => {
        const pose = getDesignPose(el({ enterAnimation: 'fade-in', enterDelay: 3, exitAnimation: 'fade-out' }));
        expect(pose.state).toMatchObject({ x: 100, y: 80, opacity: 100, scaleX: 1, scaleY: 1 });
        expect(pose.keyframeId).toBeUndefined();
    });

    it('keeps a layer whose own opacity is 0 hidden', () => {
        expect(getDesignPose(el({ opacity: 0 })).state.opacity).toBe(0);
    });

    it('uses the opening keyframe when it is visible', () => {
        const pose = getDesignPose(el({ anim: { keyframes: [kf('k0', 0, { x: 10, opacity: 100 }), kf('k1', 2, { x: 200 })] } }));
        expect(pose.state).toMatchObject({ x: 10, opacity: 100 });
        expect(pose.keyframeId).toBeUndefined();
    });

    it('skips invisible opening keyframes to the first visible one, and targets it', () => {
        const pose = getDesignPose(el({
            anim: {
                keyframes: [
                    kf('k2', 1.3, { scaleX: 2.9, scaleY: 2.9, opacity: 100 }),
                    kf('k0', 0.45, { scaleX: 0.1, scaleY: 0.1, opacity: 0 }),
                    kf('k3', 3, { scaleX: 0.8, scaleY: 0.8, opacity: 100 }),
                ],
            },
        }));
        expect(pose.state).toMatchObject({ scaleX: 2.9, scaleY: 2.9, opacity: 100 });
        expect(pose.keyframeId).toBe('k2');
    });

    it('falls back to the opening keyframe when the layer never becomes visible', () => {
        const pose = getDesignPose(el({ anim: { keyframes: [kf('k0', 0, { opacity: 0 }), kf('k1', 1, { x: 5 })] } }));
        expect(pose.state.opacity).toBe(0);
        expect(pose.keyframeId).toBeUndefined();
    });
});

describe('getDesignPose with the canvas size', () => {
    const canvas = { width: 300, height: 250 };
    const zoomIn = el({
        anim: {
            keyframes: [
                kf('k0', 0.45, { scaleX: 0.1, scaleY: 0.1, opacity: 0 }),
                kf('k1', 0.5, { scaleX: 0.1, scaleY: 0.1, opacity: 50 }),
                kf('k2', 1.3, { scaleX: 2.9, scaleY: 2.9, opacity: 100 }),
            ],
        },
    });

    it('shows a keyframe fade in at full opacity, not half way', () => {
        expect(getDesignPose(zoomIn, canvas).keyframeId).toBe('k2');
    });

    it('shows a slide in from off the banner where it arrives', () => {
        const slide = el({ anim: { keyframes: [kf('k0', 0, { y: 640, opacity: 100 }), kf('k1', 13.5, { y: 640 }), kf('k2', 14.4, { y: 140 })] } });
        const pose = getDesignPose(slide, canvas);
        expect(pose.state.y).toBe(140);
        expect(pose.keyframeId).toBe('k2');
        // Without the canvas size, the opening keyframe.
        expect(getDesignPose(slide).state.y).toBe(640);
    });
});
