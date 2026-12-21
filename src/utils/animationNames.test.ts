import { describe, expect, it } from 'vitest';
import type { AnimationKeyframe, DesignElement } from '../store/designStore';
import { ANIMISTA_ANIMATIONS, getPresetsForTab, splitDirection, type AnimistaDef } from './animations';
import { getElementBaseState } from './keyframes';

/**
 * Every preset offered in the pickers does what its name says: the side it
 * comes from / leaves to, where it starts and lands, blur when it says
 * "Blurred", the side its shadow falls on, and no two presets of a tab are
 * the same motion under different names.
 */

const el = (over: Partial<DesignElement> = {}): DesignElement => ({
    id: 'e', type: 'rect', x: 150, y: 125, width: 100, height: 40, opacity: 100, rotation: 0, scaleX: 1, scaleY: 1, ...over,
} as DesignElement);

const framesOf = (def: AnimistaDef, element = el()): AnimationKeyframe[] =>
    def.frames(getElementBaseState(element), 1, 0, element).sort((a, b) => a.time - b.time);

const first = (f: AnimationKeyframe[]) => f[0];
const last = (f: AnimationKeyframe[]) => f[f.length - 1];

/** Unit vector of a direction token, screen axes (y grows downwards). */
const SIDE: Record<string, [number, number]> = {
    top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1],
    tl: [-1, -1], tr: [1, -1], bl: [-1, 1], br: [1, 1],
    'top-left': [-1, -1], 'top-right': [1, -1], 'bottom-left': [-1, 1], 'bottom-right': [1, 1],
};
/** The direction token at the end of an id (before a trailing -fwd / -bck). */
const sideOf = (id: string): [number, number] | null => {
    const stem = id.replace(/-(fwd|bck)$/, '');
    const token = Object.keys(SIDE).sort((a, b) => b.length - a.length).find((t) => stem.endsWith(`-${t}`));
    return token ? SIDE[token] : null;
};
const sign = (n: number) => (Math.abs(n) < 1e-6 ? 0 : Math.sign(n));

const entrances = getPresetsForTab('in');
const exits = getPresetsForTab('out');

describe('entrance presets', () => {
    it.each(entrances.map((d) => [d.id, d] as const))('%s lands on the layer at rest', (_id, def) => {
        const end = last(framesOf(def));
        const base = getElementBaseState(el());
        expect(end.x ?? base.x).toBeCloseTo(base.x, 6);
        expect(end.y ?? base.y).toBeCloseTo(base.y, 6);
        expect(end.opacity ?? 100).toBe(100);
        expect(end.rotation ?? 0).toBeCloseTo(0, 6);
        expect(end.scaleX ?? 1).toBeCloseTo(1, 6);
        expect(end.scaleY ?? 1).toBeCloseTo(1, 6);
        expect(end.blur ?? 0).toBe(0);
    });

    // Presets whose direction is where the layer comes FROM.
    const moving = entrances.filter((d) => sideOf(d.id) && !/^(shadow-|swing-in-|kenburns)/.test(d.id));
    it.each(moving.map((d) => [d.id, d] as const))('%s comes in from the side it names', (id, def) => {
        const [sx, sy] = sideOf(id)!;
        const start = first(framesOf(def));
        const base = getElementBaseState(el());
        expect([sign((start.x ?? base.x) - base.x), sign((start.y ?? base.y) - base.y)]).toEqual([sx, sy]);
    });

    it.each(entrances.filter((d) => /blurred|blur-in|focus-in(?!-contract-bck|-expand-fwd)|puff-in/.test(d.id)).map((d) => [d.id, d] as const))(
        '%s starts blurred',
        (_id, def) => {
            expect(first(framesOf(def)).blur ?? 0).toBeGreaterThan(0);
        },
    );

    it.each(entrances.filter((d) => d.id.startsWith('shadow-')).map((d) => [d.id, d] as const))(
        '%s ends with a shadow on the side it names',
        (id, def) => {
            const end = last(framesOf(def));
            expect(end.castAlpha ?? 0).toBeGreaterThan(0.2);
            const side = sideOf(id);
            if (side) expect([sign(end.castX ?? 0), sign(end.castY ?? 0)]).toEqual(side);
            expect(first(framesOf(def)).castAlpha ?? 0).toBe(0);
        },
    );

    it('2X shadows are deeper than the plain ones', () => {
        const depth = (id: string) => {
            const end = last(framesOf(ANIMISTA_ANIMATIONS[id]));
            return Math.hypot(end.castX ?? 0, end.castY ?? 0) + (end.castBlur ?? 0);
        };
        ['tl', 'top', 'center', 'br'].forEach((dir) => expect(depth(`shadow-drop-2-${dir}`)).toBeGreaterThan(depth(`shadow-drop-${dir}`)));
    });

    it.each(['top', 'bottom', 'left', 'right'])('Swing In %s keeps its hinge edge still', (edge) => {
        const element = el();
        const frames = framesOf(ANIMISTA_ANIMATIONS[`swing-in-${edge}-fwd`], element);
        const vertical = edge === 'top' || edge === 'bottom';
        const half = vertical ? 20 : 50;
        const edgeAt = (f: AnimationKeyframe) => vertical
            ? (f.y ?? 125) + (edge === 'top' ? -half : half) * (f.scaleY ?? 1)
            : (f.x ?? 150) + (edge === 'left' ? -half : half) * (f.scaleX ?? 1);
        const rest = vertical ? 125 + (edge === 'top' ? -half : half) : 150 + (edge === 'left' ? -half : half);
        frames.forEach((f) => expect(edgeAt(f)).toBeCloseTo(rest, 6));
        expect(vertical ? first(frames).scaleY : first(frames).scaleX).toBe(0);
    });

    it('slits open from a thin line, without spinning', () => {
        const v = framesOf(ANIMISTA_ANIMATIONS['slit-in-vertical']);
        const h = framesOf(ANIMISTA_ANIMATIONS['slit-in-horizontal']);
        expect(first(v).scaleX).toBe(0);
        expect(first(h).scaleY).toBe(0);
        [...v, ...h].forEach((f) => expect(f.rotation ?? 0).toBe(0));
    });

    it('forward comes from smaller and backward from larger', () => {
        const startScale = (id: string) => first(framesOf(ANIMISTA_ANIMATIONS[id])).scaleX ?? 1;
        expect(startScale('slide-in-blurred-forward')).toBeLessThan(1);
        expect(startScale('slide-in-blurred-backward')).toBeGreaterThan(1);
        expect(startScale('flip-in-hor-fwd')).toBeLessThan(1);
        expect(startScale('flip-in-hor-bck')).toBeGreaterThan(1);
        expect(first(framesOf(ANIMISTA_ANIMATIONS['slide-in-blurred-forward'])).x).toBe(150);
    });

    it('rolls turn the way they roll', () => {
        const turn = (id: string) => (last(framesOf(ANIMISTA_ANIMATIONS[id])).rotation ?? 0) - (first(framesOf(ANIMISTA_ANIMATIONS[id])).rotation ?? 0);
        // Rolling right (coming in from the left) turns clockwise.
        expect(turn('roll-in-left')).toBeGreaterThan(0);
        expect(turn('roll-in-blurred-left')).toBeGreaterThan(0);
        expect(turn('roll-in-right')).toBeLessThan(0);
        expect(turn('roll-in-blurred-right')).toBeLessThan(0);
    });
});

describe('exit presets', () => {
    it.each(exits.map((d) => [d.id, d] as const))('%s starts at rest and ends hidden', (_id, def) => {
        const frames = framesOf(def);
        const base = getElementBaseState(el());
        expect(first(frames).x ?? base.x).toBe(base.x);
        expect(first(frames).opacity ?? 100).toBe(100);
        expect(last(frames).opacity).toBe(0);
    });

    it.each(exits.filter((d) => sideOf(d.id)).map((d) => [d.id, d] as const))('%s leaves towards the side it names', (id, def) => {
        const [sx, sy] = sideOf(id)!;
        const end = last(framesOf(def));
        const base = getElementBaseState(el());
        expect([sign((end.x ?? base.x) - base.x), sign((end.y ?? base.y) - base.y)]).toEqual([sx, sy]);
    });

    it('roll outs turn the way they roll', () => {
        const turn = (id: string) => last(framesOf(ANIMISTA_ANIMATIONS[id])).rotation ?? 0;
        expect(turn('roll-out-right')).toBeGreaterThan(0);
        expect(turn('roll-out-left')).toBeLessThan(0);
    });
});

describe('the catalog', () => {
    it.each(['in', 'out', 'loop'] as const)('offers no two %s presets with the same motion', (tab) => {
        const element = el({ type: 'text', text: 'Hello world', letterSpacing: 0 } as Partial<DesignElement>);
        const motion = (def: AnimistaDef) => JSON.stringify(framesOf(def, element).map((f) => ({ ...f, id: '' })));
        const seen = new Map<string, string>();
        const dupes: string[] = [];
        getPresetsForTab(tab).forEach((def) => {
            const key = motion(def);
            const other = seen.get(key);
            if (other) dupes.push(`${other} = ${def.id}`);
            else seen.set(key, def.id);
        });
        expect(dupes).toEqual([]);
    });

    it('labels say the full direction, never a code like TB or BR', () => {
        getPresetsForTab('in').concat(getPresetsForTab('out')).forEach((def) => {
            expect(def.label).not.toMatch(/\((TB|LR|TL|TR|BL|BR)\)/);
        });
    });

    it('still plays the hidden presets old banners use', () => {
        ['fade-in-up', 'fade-out-down', 'text-char-fade-up', 'shadow-drop-tb', 'text-pop-up-lr'].forEach((id) => {
            expect(ANIMISTA_ANIMATIONS[id].hidden).toBe(true);
            expect(framesOf(ANIMISTA_ANIMATIONS[id]).length).toBeGreaterThan(1);
        });
    });

    it('the direction pad finds Top and Bottom for fades', () => {
        expect(splitDirection('fade-in-top')).toEqual({ base: 'fade-in', direction: 'top' });
        expect(ANIMISTA_ANIMATIONS['fade-in-top']).toBeDefined();
        expect(ANIMISTA_ANIMATIONS['fade-out-bottom']).toBeDefined();
    });
});

describe('cast shadow in the exported banner', () => {
    it('writes the dropping shadow as a drop-shadow() in every step', async () => {
        const { buildElementAnimationCss } = await import('./bannerExport');
        const element = el();
        const frames = framesOf(ANIMISTA_ANIMATIONS['shadow-drop-br'], element);
        const out = buildElementAnimationCss({ id: 'e', frames, base: getElementBaseState(element), elX: 150, elY: 125, totalDuration: 2 })!;
        const steps = out.css.filter((line) => line.includes('%'));
        expect(steps.length).toBeGreaterThan(2);
        steps.forEach((line) => expect(line).toMatch(/filter: drop-shadow\(/));
        expect(steps[0]).toContain('drop-shadow(0px 0px 0px rgba(0, 0, 0, 0))');
        expect(steps[steps.length - 1]).toContain('drop-shadow(10px 10px 16px rgba(0, 0, 0, 0.35))');
    });

    it('leaves layers without a cast shadow alone', async () => {
        const { buildElementAnimationCss } = await import('./bannerExport');
        const element = el();
        const frames = framesOf(ANIMISTA_ANIMATIONS['fade-in-left'], element);
        const out = buildElementAnimationCss({ id: 'e', frames, base: getElementBaseState(element), elX: 150, elY: 125, totalDuration: 2 })!;
        expect(out.css.join('\n')).not.toContain('drop-shadow');
    });
});
