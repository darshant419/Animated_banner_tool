import { describe, it, expect } from 'vitest';
import { getElementAnimationSegments, getSpinPlan, spinAngleAt, presetToKeyframes } from './keyframes';
import { buildSpinAnimationCss } from './bannerExport';
import { buildBannerPackage } from './bannerPackage';
import { buildTrackModel } from '../components/Timeline/trackModel';
import type { DesignElement } from '../store/designStore';

const orb = (overrides: Partial<DesignElement> = {}): DesignElement => ({
    id: 'orb',
    type: 'rect',
    x: 150,
    y: 70,
    width: 120,
    height: 120,
    fill: '#00ff88',
    spin: { turnDuration: 3.2, direction: 'cw', start: 0.5, end: 14.5, stopEase: 0.6 },
    ...overrides,
});

describe('getSpinPlan', () => {
    it('turns at 360° per turn duration between start and end, then glides to a stop', () => {
        const plan = getSpinPlan(orb(), 15)!;
        expect(plan.start).toBe(0.5);
        expect(plan.end).toBe(14.5);
        expect(plan.stopEnd).toBe(15);
        expect(plan.degrees).toBeCloseTo((360 / 3.2) * 14);
    });

    it('clamps the stop glide to the banner end and defaults the stop to the banner end', () => {
        expect(getSpinPlan(orb(), 15)!.stopEnd).toBe(15);
        const open = getSpinPlan(orb({ spin: { turnDuration: 2, direction: 'ccw', start: 1 } }), 9)!;
        expect(open.end).toBe(9);
        expect(open.degrees).toBeCloseTo(-180 * 8);
        expect(open.stopDegrees).toBe(0);
    });

    it('is off for ISI layers, invalid speeds and empty windows', () => {
        expect(getSpinPlan(orb({ type: 'isiScroll' }), 10)).toBeNull();
        expect(getSpinPlan(orb({ spin: { turnDuration: 0, direction: 'cw', start: 0 } }), 10)).toBeNull();
        expect(getSpinPlan(orb({ spin: { turnDuration: 1, direction: 'cw', start: 5, end: 4 } }), 10)).toBeNull();
        expect(getSpinPlan(orb({ spin: undefined }), 10)).toBeNull();
    });

    it('keeps the spin speed continuous into the glide (no jolt at the stop)', () => {
        const plan = getSpinPlan(orb(), 20)!;
        const speed = plan.degrees / (plan.end - plan.start);
        const dt = 1e-4;
        const glideSpeed = (spinAngleAt(plan, plan.end + dt) - spinAngleAt(plan, plan.end)) / dt;
        expect(glideSpeed).toBeCloseTo(speed, 0);
        expect(spinAngleAt(plan, 0)).toBe(0);
        expect(spinAngleAt(plan, 99)).toBeCloseTo(plan.degrees + plan.stopDegrees);
    });
});

describe('spin on the timeline', () => {
    it('adds a Spin segment without moving the other segments', () => {
        const el = orb({ enterAnimation: 'fade-in', animationDuration: 0.8 });
        const without = getElementAnimationSegments({ ...el, spin: undefined }, 15);
        const withSpin = getElementAnimationSegments(el, 15);
        expect(withSpin.slice(0, without.length)).toEqual(without);
        expect(withSpin[withSpin.length - 1]).toMatchObject({ id: 'spin', start: 0.5, end: 15 });
        expect(buildTrackModel(el, 15).spin).toMatchObject({ kind: 'spin', start: 0.5 });
    });
});

describe('buildSpinAnimationCss', () => {
    it('holds at 0° until the start, spins linearly, then eases out to the final angle', () => {
        const plan = getSpinPlan(orb(), 20)!;
        const { animationName, css, durationMs } = buildSpinAnimationCss({ id: 'el-orb', plan, totalDuration: 20 });
        const text = css.join('\n');
        expect(animationName).toBe('spin-el-orb');
        expect(durationMs).toBe(20000);
        expect(text).toContain('2.50% { transform: rotate(0deg); animation-timing-function: linear; }');
        expect(text).toContain('72.50% { transform: rotate(1575deg); animation-timing-function: cubic-bezier(0.5, 1, 0.89, 1); }');
        expect(text).toContain('75.50% { transform: rotate(1608.75deg); }');
        expect(text).toContain('100.00% { transform: rotate(1608.75deg); }');
    });
});

describe('buildBannerPackage spin', () => {
    const build = (elements: DesignElement[]) =>
        buildBannerPackage({ canvasWidth: 300, canvasHeight: 250, canvasBackground: '#fff', totalDuration: 15, loop: false, elements });

    it('wraps a spinning element in a motion box that carries the main animation', async () => {
        const pkg = await build([orb({
            anim: { keyframes: [
                { id: 'a', time: 0, scaleX: 0.1, scaleY: 0.1, opacity: 0, easing: 'none' },
                { id: 'b', time: 1, scaleX: 2.9, scaleY: 2.9, opacity: 100, easing: 'none' },
            ] },
        })]);
        expect(pkg.html).toMatch(/<div id="el-orb-motion" class="element spin-host">\s*<div id="el-orb" class="element"><\/div>\s*<\/div>/);
        expect(pkg.css).toContain('#el-orb-motion { position: absolute; left: 90px; top: 10px; width: 120px; height: 120px;');
        expect(pkg.css).toContain('#el-orb { left: 0; top: 0;');
        expect(pkg.css).toContain('@keyframes anim-el-orb-motion {');
        expect(pkg.css).toContain('@keyframes spin-el-orb {');
        expect(pkg.css).not.toContain('@keyframes anim-el-orb {');
        expect(pkg.js).toContain('"el-orb-motion"');
        expect(pkg.js).toContain('linear spin-el-orb');
    });

    it('leaves elements without a spin unwrapped', async () => {
        const pkg = await build([orb({ spin: undefined, enterAnimation: 'fade-in' })]);
        expect(pkg.html).not.toContain('spin-host');
        expect(pkg.css).toContain('@keyframes anim-el-orb {');
    });
});

describe('Puff In blur', () => {
    it('puffs in out of a 4px blur and lands sharp', () => {
        const frames = presetToKeyframes(orb({ spin: undefined }), 'puff-in-center', 0, 1);
        expect(frames[0].blur).toBe(4);
        expect(frames[frames.length - 1].blur).toBe(0);
    });
});
