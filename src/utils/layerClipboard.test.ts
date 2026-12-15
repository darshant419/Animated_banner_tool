import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore, type DesignElement } from '../store/designStore';
import { getElementKeyframes } from './keyframes';
import { clearLayerClipboard, collectLayersToCopy, prepareLayersForPaste, readLayerClipboard, writeLayerClipboard, type LayerClipboard } from './layerClipboard';

const image: DesignElement = {
    id: 'img', type: 'image', name: 'Hero', x: 150, y: 125, width: 300, height: 250, src: 'https://cdn.example/hero.png',
    animation: 'kenburns-top-left', animationLoop: true, animationDuration: 5, animationLoopCount: 1,
} as DesignElement;
const headline: DesignElement = {
    id: 'txt', type: 'text', name: 'Headline', x: 150, y: 60, width: 260, height: 40, text: 'Hello', fontFamily: 'Montserrat', fontSize: 22, fill: '#fff',
    enterAnimation: 'fade-in-up', enterDelay: 1, enterDuration: 0.6, exitAnimation: 'fade-out', exitDelay: 2,
    textAnimation: 'ml3', textAnimationDelay: 0.5, groupId: 'g1', groupName: 'Copy block',
} as DesignElement;
const cta: DesignElement = {
    id: 'cta', type: 'rect', name: 'CTA', x: 150, y: 210, width: 120, height: 30, fill: '#f00', groupId: 'g1', groupName: 'Copy block',
    anim: { keyframes: [{ id: 'k1', time: 0, x: 150, y: 210, easing: 'none' }, { id: 'k2', time: 2, x: 180, y: 200, rotation: 10, easing: 'power2.out' }] },
    animations: [{ id: 'b1', preset: 'heartbeat', start: 3, duration: 1 }],
} as unknown as DesignElement;
const isi = { id: 'isi', type: 'isiScroll', x: 0, y: 160, width: 300, height: 90, isiText: '<p>Safety</p>' } as DesignElement;
const strip = { id: 'pi', type: 'piStrip', x: 150, y: 150, width: 300, height: 20, dockedIsiId: 'isi' } as DesignElement;

const clip = (elements: DesignElement[], extra: Partial<LayerClipboard> = {}): LayerClipboard =>
    ({ version: 1, sourceProjectId: 'proj-a', sourceBoardId: 'art-1', elements, cut: false, ...extra });
const target = { projectId: 'proj-b', boardId: 'art-9', canvasWidth: 300, canvasHeight: 250 };
const motion = (el: DesignElement) =>
    getElementKeyframes(el, 15).map(({ time, x, y, scaleX, scaleY, rotation, opacity, easing }) => ({ time, x, y, scaleX, scaleY, rotation, opacity, easing }));
/** Everything but the ids that a paste renews. */
const strip_ = (el: DesignElement) => {
    const rest: Partial<DesignElement> = { ...el };
    delete rest.id; delete rest.groupId; delete rest.anim; delete rest.animations; delete rest.dockedIsiId;
    return rest;
};

describe('layer clipboard', () => {
    beforeEach(() => clearLayerClipboard());

    it('pastes into another banner looking and moving exactly the same', () => {
        clearLayerClipboard();
        const pasted = prepareLayersForPaste(clip([image, headline, cta]), target);
        expect(pasted.map((p) => p.name)).toEqual(['Hero', 'Headline', 'CTA']);
        [image, headline, cta].forEach((source, i) => {
            const copy = pasted[i];
            expect(copy.id).not.toBe(source.id);
            // Same picture / text / style / animation settings…
            expect(strip_(copy)).toEqual(strip_(source));
            // …and the same motion, frame for frame.
            expect(motion(copy)).toEqual(motion(source));
        });
        expect(pasted[2].anim!.keyframes.map((k) => k.id)).not.toContain('k1');
        expect(pasted[2].animations![0].id).not.toBe('b1');
        // The copied group is a new group in the new banner, still together.
        expect(pasted[1].groupId).toBeTruthy();
        expect(pasted[1].groupId).toBe(pasted[2].groupId);
        expect(pasted[1].groupId).not.toBe('g1');
    });

    it('copies an ISI with the PI strip docked in its tray, re-linked', () => {
        const layers = collectLayersToCopy([image, isi, strip], ['isi']);
        expect(layers.map((l) => l.id)).toEqual(['isi', 'pi']);
        const [isiCopy, stripCopy] = prepareLayersForPaste(clip(layers), target);
        expect(stripCopy.dockedIsiId).toBe(isiCopy.id);
        // A strip copied without its tray becomes a free layer.
        const [lone] = prepareLayersForPaste(clip([strip]), target);
        expect(lone.dockedIsiId).toBeUndefined();
    });

    it('steps repeated pastes on the same banner, keyframes and all', () => {
        const c = clip([cta], { sourceProjectId: 'proj-b', sourceBoardId: 'art-9' });
        writeLayerClipboard(c);
        const first = prepareLayersForPaste(readLayerClipboard()!, target)[0];
        const second = prepareLayersForPaste(readLayerClipboard()!, target)[0];
        expect([first.x, first.y]).toEqual([162, 222]);
        expect([second.x, second.y]).toEqual([174, 234]);
        expect(first.anim!.keyframes.map((k) => [k.x, k.y])).toEqual([[162, 222], [192, 212]]);
    });

    it('pastes a cut layer back in place', () => {
        writeLayerClipboard(clip([cta], { sourceProjectId: 'proj-b', sourceBoardId: 'art-9', cut: true }));
        const first = prepareLayersForPaste(readLayerClipboard()!, target)[0];
        expect([first.x, first.y]).toEqual([150, 210]);
    });

    it('pulls layers onto a size they would miss entirely', () => {
        const low = { ...cta, y: 400, anim: undefined, animations: undefined } as DesignElement;
        const [copy] = prepareLayersForPaste(clip([low]), { ...target, canvasWidth: 728, canvasHeight: 90 });
        expect([copy.x, copy.y]).toEqual([364, 45]);
    });
});

describe('store copy / cut / paste', () => {
    beforeEach(() => {
        clearLayerClipboard();
        const s = useDesignStore.getState();
        s.reset();
        s.setProjectId('proj-a');
        [image, headline, cta].forEach((el) => useDesignStore.getState().addElement(el));
    });

    it('copies in one banner and pastes into another as one undo step', () => {
        expect(useDesignStore.getState().copyElements(['txt', 'cta'])).toBe(2);
        expect(useDesignStore.getState().clipboardLayers).toBe(2);
        // Open another banner.
        useDesignStore.getState().reset();
        useDesignStore.getState().setProjectId('proj-b');
        expect(useDesignStore.getState().pasteElements()).toBe(2);
        const st = useDesignStore.getState();
        expect(st.elements.map((e) => e.name)).toEqual(['Headline', 'CTA']);
        expect(st.selectedIds).toEqual(st.elements.map((e) => e.id));
        expect(motion(st.elements[1])).toEqual(motion(cta));
        st.undo();
        expect(useDesignStore.getState().elements).toHaveLength(0);
    });

    it('cut removes the layers and pastes them back in place', () => {
        useDesignStore.getState().cutElements(['img']);
        expect(useDesignStore.getState().elements.map((e) => e.id)).toEqual(['txt', 'cta']);
        useDesignStore.getState().pasteElements();
        const pasted = useDesignStore.getState().elements.at(-1)!;
        expect([pasted.name, pasted.x, pasted.y, pasted.src]).toEqual(['Hero', 150, 125, image.src]);
    });

    it('duplicate moves hand-set keyframes with the copy', () => {
        useDesignStore.getState().duplicateElement('cta');
        const copy = useDesignStore.getState().elements.at(-1)!;
        expect(copy.anim!.keyframes.map((k) => [k.x, k.y])).toEqual([[162, 222], [192, 212]]);
    });
});
