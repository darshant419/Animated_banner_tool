import { beforeEach, describe, expect, it } from 'vitest';
import type { DesignElement } from '../store/designStore';
import { getSelectedIds, useDesignStore } from '../store/designStore';
import {
    buildFrontFirstRows,
    buildLayerRows,
    moveFrontFirstRow,
    moveLayerRow,
    normalizeGroupOrder,
    planGrouping,
    getShiftableStart,
    shiftElementTiming,
    stepLayer,
} from './layerGroups';

const el = (id: string, groupId?: string): DesignElement =>
    ({ id, type: 'rect', x: 0, y: 0, groupId, groupName: groupId ? `G-${groupId}` : undefined });
const ids = (list: DesignElement[]) => list.map((e) => e.id).join(',');

describe('layer group ordering', () => {
    it('pulls group members together at the front-most member', () => {
        const list = [el('a', 'g'), el('b'), el('c', 'g'), el('d')];
        expect(ids(normalizeGroupOrder(list))).toBe('b,a,c,d');
    });

    it('builds header + member rows and hides members of collapsed groups', () => {
        const list = [el('a'), el('b', 'g'), el('c', 'g'), el('d')];
        const open = buildLayerRows(list, new Set());
        expect(open.map((r) => (r.kind === 'group' ? `[${r.groupId}]` : r.el.id)).join(',')).toBe('a,[g],b,c,d');
        const shut = buildLayerRows(list, new Set(['g']));
        expect(shut.map((r) => (r.kind === 'group' ? `[${r.groupId}]` : r.el.id)).join(',')).toBe('a,[g],d');
    });

    it('drops an element between group members into the group', () => {
        const list = [el('a'), el('b', 'g'), el('c', 'g'), el('d')];
        const rows = buildLayerRows(list, new Set());
        // rows: a,[g],b,c,d — drop d (row 4) before c (row 3)
        const next = moveLayerRow(list, rows, 4, 3)!;
        expect(ids(next)).toBe('a,b,d,c');
        expect(next.find((e) => e.id === 'd')?.groupId).toBe('g');
        expect(next.find((e) => e.id === 'd')?.groupName).toBe('G-g');
    });

    it('drags a member out of its group', () => {
        const list = [el('a'), el('b', 'g'), el('c', 'g'), el('d')];
        const rows = buildLayerRows(list, new Set());
        const next = moveLayerRow(list, rows, 2, 0)!; // b before a
        expect(ids(next)).toBe('b,a,c,d');
        expect(next[0].groupId).toBeUndefined();
    });

    it('moves a whole group block, never into another group', () => {
        const list = [el('a', 'h'), el('b', 'h'), el('c', 'g'), el('d', 'g'), el('e')];
        const rows = buildLayerRows(list, new Set());
        // rows: [h],a,b,[g],c,d,e — drop group g (row 3) between a and b (slot 2)
        const next = moveLayerRow(list, rows, 3, 2)!;
        expect(ids(next)).toBe('c,d,a,b,e');
        expect(next.map((e) => e.groupId).join(',')).toBe('g,g,h,h,');
        // A collapsed group moves as one row.
        const shut = buildLayerRows(list, new Set(['g']));
        expect(ids(moveLayerRow(list, shut, 3, shut.length)!)).toBe('a,b,e,c,d');
    });

    it('ignores drops onto the row itself', () => {
        const list = [el('a'), el('b', 'g'), el('c', 'g')];
        const rows = buildLayerRows(list, new Set());
        expect(moveLayerRow(list, rows, 1, 3)).toBeNull(); // inside its own block
        expect(moveLayerRow(list, rows, 0, 1)).toBeNull();
    });

    it('steps a member only inside its group, and a free layer over a whole group', () => {
        const list = [el('a'), el('b', 'g'), el('c', 'g'), el('d')];
        expect(stepLayer(list, 'c', 'up')).toBeNull();
        expect(ids(stepLayer(list, 'c', 'down')!)).toBe('a,c,b,d');
        expect(ids(stepLayer(list, 'a', 'up')!)).toBe('b,c,a,d');
        expect(ids(stepLayer(list, 'd', 'down')!)).toBe('a,d,b,c');
    });

    it('shifts the absolute timing fields of an element', () => {
        const withEnter = { ...el('a'), enterAnimation: 'fade-in', enterDelay: 1, exitDelay: 2, textAnimation: 'x', textAnimationDelay: 0.5 } as DesignElement;
        expect(shiftElementTiming(withEnter, 0.5)).toEqual({ enterDelay: 1.5, textAnimationDelay: 1 });
        const keyed = { ...el('b'), anim: { keyframes: [{ id: 'k', time: 1, easing: 'none' }] } } as DesignElement;
        expect(shiftElementTiming(keyed, -2).anim?.keyframes[0].time).toBe(0);
        const exitOnly = { ...el('c'), exitAnimation: 'fade-out', exitDelay: 3 } as DesignElement;
        expect(shiftElementTiming(exitOnly, 1)).toEqual({ exitDelay: 4 });
    });

    it('finds how far back a layer can be shifted, ignoring still layers', () => {
        expect(getShiftableStart({ ...el('a'), enterAnimation: 'fade-in', enterDelay: 2, textAnimation: 'x', textAnimationDelay: 3 } as DesignElement)).toBe(2);
        expect(getShiftableStart({ ...el('b'), anim: { keyframes: [{ id: 'k', time: 1.5, easing: 'none' }, { id: 'j', time: 4, easing: 'none' }] } } as DesignElement)).toBe(1.5);
        expect(getShiftableStart({ ...el('c'), exitAnimation: 'fade-out', exitDelay: 3 } as DesignElement)).toBe(3);
        expect(getShiftableStart(el('still'))).toBeNull();
    });
});

describe('store groups', () => {
    const add = (id: string) =>
        useDesignStore.getState().addElement({ id, type: 'rect', x: 0, y: 0, width: 10, height: 10 });
    const order = () => ids(useDesignStore.getState().elements);

    beforeEach(() => {
        useDesignStore.getState().reset();
        ['a', 'b', 'c', 'd'].forEach(add);
    });

    it('groups, selects, renames and ungroups in undoable steps', () => {
        const s = useDesignStore.getState();
        const groupId = s.groupElements(['a', 'c'])!;
        expect(order()).toBe('b,a,c,d');
        expect(getSelectedIds(useDesignStore.getState())).toEqual(['a', 'c']);
        expect(useDesignStore.getState().elements.find((e) => e.id === 'a')?.groupName).toBe('Group 1');

        useDesignStore.getState().renameGroup(groupId, 'Hero');
        expect(useDesignStore.getState().elements.filter((e) => e.groupName === 'Hero')).toHaveLength(2);

        useDesignStore.getState().ungroup(groupId);
        expect(useDesignStore.getState().elements.some((e) => e.groupId)).toBe(false);

        useDesignStore.getState().undo();
        useDesignStore.getState().undo();
        expect(useDesignStore.getState().elements.find((e) => e.id === 'c')?.groupId).toBe(groupId);
        useDesignStore.getState().undo();
        expect(useDesignStore.getState().elements.some((e) => e.groupId)).toBe(false);
        expect(order()).toBe('a,b,c,d');
    });

    it('copies a whole group as a new group and part of one inside it', () => {
        const s = useDesignStore.getState();
        const groupId = s.groupElements(['b', 'c'])!;
        useDesignStore.getState().duplicateElements(['b', 'c']);
        const after = useDesignStore.getState().elements;
        const copies = after.slice(-2);
        expect(copies.every((e) => e.groupId && e.groupId !== groupId)).toBe(true);
        expect(copies[0].groupName).toBe('Group 1 Copy');

        useDesignStore.getState().duplicateElement('b');
        const list = useDesignStore.getState().elements;
        const members = list.map((e, i) => (e.groupId === groupId ? i : -1)).filter((i) => i >= 0);
        expect(members).toHaveLength(3);
        expect(members[2] - members[0]).toBe(2); // still one block
    });

    it('adds layers to a whole selected group instead of dissolving it into a new one', () => {
        const groupId = useDesignStore.getState().groupElements(['a', 'b'])!;
        useDesignStore.getState().renameGroup(groupId, 'Hero');
        expect(useDesignStore.getState().groupElements(['a', 'b', 'd'])).toBe(groupId);
        const list = useDesignStore.getState().elements;
        expect(list.filter((e) => e.groupId === groupId).map((e) => e.id)).toEqual(['a', 'b', 'd']);
        expect(list.find((e) => e.id === 'd')?.groupName).toBe('Hero');
        expect(order()).toBe('c,a,b,d');
    });

    it('leaves a group alone when it is grouped again', () => {
        const groupId = useDesignStore.getState().groupElements(['a', 'b'])!;
        const pastBefore = useDesignStore.getState().past.length;
        expect(useDesignStore.getState().groupElements(['b', 'a'])).toBe(groupId);
        expect(useDesignStore.getState().past.length).toBe(pastBefore);
        expect(useDesignStore.getState().elements.find((e) => e.id === 'a')?.groupName).toBe('Group 1');
    });

    it('still makes a new group from two whole groups (groups do not nest)', () => {
        const g1 = useDesignStore.getState().groupElements(['a', 'b'])!;
        const g2 = useDesignStore.getState().groupElements(['c', 'd'])!;
        const g3 = useDesignStore.getState().groupElements(['a', 'b', 'c', 'd'])!;
        expect([g1, g2]).not.toContain(g3);
        expect(useDesignStore.getState().elements.every((e) => e.groupId === g3)).toBe(true);
    });
});

describe('planGrouping', () => {
    it('reuses the one whole group in the selection', () => {
        const list = [el('a', 'g'), el('b', 'g'), el('c'), el('d', 'h'), el('e', 'h')];
        expect(planGrouping(list, ['a', 'b', 'c'])).toEqual({ groupId: 'g', groupName: 'G-g', changed: true });
        // Part of h comes along into g.
        expect(planGrouping(list, ['a', 'b', 'd'])?.groupId).toBe('g');
        expect(planGrouping(list, ['a', 'b'])?.changed).toBe(false);
        expect(planGrouping(list, ['a', 'c'])?.groupId).toMatch(/^grp-/);
        expect(planGrouping(list, ['zz'])).toBeNull();
    });
});

describe('animating a group', () => {
    beforeEach(() => {
        useDesignStore.getState().reset();
        ['a', 'b'].forEach((id) => useDesignStore.getState().addElement({
            id, type: 'rect', x: 0, y: 0,
            anim: { keyframes: [{ id: `k-${id}`, time: 1, opacity: 50, easing: 'none' }] },
        }));
    });

    it('applies a loop preset to every member in one step, replacing hand-set keyframes like a single update', () => {
        useDesignStore.getState().updateElements({
            a: { animation: 'pulsate-bck', animationLoop: true },
            b: { animation: 'pulsate-bck', animationLoop: true },
        });
        const list = useDesignStore.getState().elements;
        expect(list.every((e) => e.animation === 'pulsate-bck' && !e.anim)).toBe(true);
        useDesignStore.getState().undo();
        expect(useDesignStore.getState().elements.every((e) => e.anim?.keyframes.length === 1)).toBe(true);
    });

    it('keeps keyframes for plain patches such as moves', () => {
        useDesignStore.getState().updateElements({ a: { x: 40 } });
        expect(useDesignStore.getState().elements[0].anim?.keyframes).toHaveLength(1);
    });
});

describe('timeline order (front-most layer first)', () => {
    const label = (rows: ReturnType<typeof buildFrontFirstRows>) => rows.map((r) => (r.kind === 'group' ? `[${r.groupId}]` : r.el.id)).join(',');
    // z-order: a is the background, d is in front.
    const list = [el('a'), el('b', 'g'), el('c', 'g'), el('d')];

    it('lists the front-most layer at the top and the background last', () => {
        expect(label(buildFrontFirstRows(list, new Set()))).toBe('d,[g],c,b,a');
        expect(label(buildFrontFirstRows(list, new Set(['g'])))).toBe('d,[g],a');
    });

    it('puts a newly added layer at the top of the list', () => {
        expect(label(buildFrontFirstRows([...list, el('new')], new Set()))[0]).toBe('n');
    });

    it('dragging a row up brings the layer forward', () => {
        const rows = buildFrontFirstRows(list, new Set());
        // Drag the background (last row) to the very top.
        expect(ids(moveFrontFirstRow(list, rows, 4, 0)!)).toBe('b,c,d,a');
        // Drag the front layer to the bottom: it becomes the background.
        expect(ids(moveFrontFirstRow(list, rows, 0, rows.length)!)).toBe('d,a,b,c');
    });

    it('drops an element between group members into the group, in the order shown', () => {
        const rows = buildFrontFirstRows(list, new Set());
        // a dropped between c and b: shown c, a, b, so a sits above b, below c.
        const next = moveFrontFirstRow(list, rows, 4, 3)!;
        expect(ids(next)).toBe('b,a,c,d');
        expect(next.find((e) => e.id === 'a')?.groupId).toBe('g');
    });

    it('moves a whole group', () => {
        const rows = buildFrontFirstRows(list, new Set());
        expect(ids(moveFrontFirstRow(list, rows, 1, 0)!)).toBe('a,d,b,c');
        expect(moveFrontFirstRow(list, rows, 1, 2)).toBeNull();
    });
});
