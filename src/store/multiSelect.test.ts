import { beforeEach, describe, expect, it } from 'vitest';
import { getSelectedIds, useDesignStore } from './designStore';

const add = (id: string, x: number) =>
    useDesignStore.getState().addElement({ id, type: 'rect', x, y: 10, width: 50, height: 50, fill: '#000' });

describe('multi-selection', () => {
    beforeEach(() => {
        useDesignStore.getState().reset();
        add('a', 0);
        add('b', 100);
        add('c', 200);
    });

    it('keeps a single selection in selectedId and several in selectedIds', () => {
        const s = useDesignStore.getState();
        s.setSelection(['a']);
        expect(useDesignStore.getState().selectedId).toBe('a');
        expect(useDesignStore.getState().selectedIds).toEqual([]);

        s.setSelection(['a', 'b']);
        expect(useDesignStore.getState().selectedId).toBeNull();
        expect(getSelectedIds(useDesignStore.getState())).toEqual(['a', 'b']);
    });

    it('drops a picked keyframe when another layer is selected', () => {
        const s = useDesignStore.getState();
        s.selectElement('a');
        s.selectKeyframe({ elementId: 'a', keyframeId: 'k1' });
        s.selectElement('a');
        expect(useDesignStore.getState().selectedKeyframe).toEqual({ elementId: 'a', keyframeId: 'k1' });
        s.selectElement('b');
        expect(useDesignStore.getState().selectedKeyframe).toBeNull();
    });

    it('toggles elements in and out of the selection', () => {
        const s = useDesignStore.getState();
        s.selectElement('a');
        s.toggleSelection('b');
        expect(getSelectedIds(useDesignStore.getState())).toEqual(['a', 'b']);
        s.toggleSelection('a');
        // Back to one element: a plain single selection again.
        expect(useDesignStore.getState().selectedId).toBe('b');
        expect(useDesignStore.getState().selectedIds).toEqual([]);
    });

    it('ignores unknown ids', () => {
        useDesignStore.getState().setSelection(['a', 'nope']);
        expect(useDesignStore.getState().selectedId).toBe('a');
    });

    it('moves several elements in one undo step', () => {
        const s = useDesignStore.getState();
        s.updateElements({ a: { x: 5 }, b: { x: 105 } });
        const els = useDesignStore.getState().elements;
        expect(els.find((e) => e.id === 'a')?.x).toBe(5);
        expect(els.find((e) => e.id === 'b')?.x).toBe(105);
        useDesignStore.getState().undo();
        const undone = useDesignStore.getState().elements;
        expect(undone.find((e) => e.id === 'a')?.x).toBe(0);
        expect(undone.find((e) => e.id === 'b')?.x).toBe(100);
    });

    it('deletes and duplicates several elements', () => {
        const s = useDesignStore.getState();
        s.duplicateElements(['a', 'b']);
        let state = useDesignStore.getState();
        expect(state.elements).toHaveLength(5);
        expect(state.selectedIds).toHaveLength(2);
        expect(state.selectedIds).not.toContain('a');

        state.removeElements(state.selectedIds);
        state = useDesignStore.getState();
        expect(state.elements.map((e) => e.id)).toEqual(['a', 'b', 'c']);
        expect(getSelectedIds(state)).toEqual([]);
    });

    it('plain selectElement clears a multi-selection', () => {
        const s = useDesignStore.getState();
        s.setSelection(['a', 'b', 'c']);
        s.selectElement('c');
        expect(getSelectedIds(useDesignStore.getState())).toEqual(['c']);
    });
});
