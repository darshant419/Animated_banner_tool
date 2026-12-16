import type { DesignElement } from '../store/designStore';

/*
 * Layer groups. A group is not an element of its own: every member carries the
 * same `groupId` (and `groupName`), so saving, undo, artboards and export need
 * nothing extra. Members always sit next to each other in the elements array
 * (z-order), which is what lets the timeline draw them as one block.
 */

export interface LayerGroupInfo {
    id: string;
    name: string;
    memberIds: string[];
}

export type LayerRow =
    | { kind: 'group'; groupId: string; name: string; memberIds: string[]; collapsed: boolean }
    | { kind: 'element'; el: DesignElement; groupId?: string };

export const newGroupId = () => `grp-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/** Every group, in z-order of its first member. */
export const getGroups = (elements: DesignElement[]): LayerGroupInfo[] => {
    const map = new Map<string, LayerGroupInfo>();
    elements.forEach((el) => {
        if (!el.groupId) return;
        const g = map.get(el.groupId);
        if (g) g.memberIds.push(el.id);
        else map.set(el.groupId, { id: el.groupId, name: el.groupName || 'Group', memberIds: [el.id] });
    });
    return [...map.values()];
};

export const getGroupMemberIds = (elements: DesignElement[], groupId: string | undefined): string[] =>
    groupId ? elements.filter((el) => el.groupId === groupId).map((el) => el.id) : [];

/** "Group N" with the first N no other group uses. */
export const nextGroupName = (elements: DesignElement[]): string => {
    const used = new Set(getGroups(elements).map((g) => g.name));
    let n = 1;
    while (used.has(`Group ${n}`)) n++;
    return `Group ${n}`;
};

/**
 * Pulls each group's members together at the position of its front-most member
 * (highest index), keeping their relative order. A no-op when every group is
 * already contiguous, so it is safe to run after any reorder.
 */
export const normalizeGroupOrder = (elements: DesignElement[]): DesignElement[] => {
    const lastIndex = new Map<string, number>();
    elements.forEach((el, i) => { if (el.groupId) lastIndex.set(el.groupId, i); });
    const out: DesignElement[] = [];
    elements.forEach((el, i) => {
        if (!el.groupId) { out.push(el); return; }
        if (lastIndex.get(el.groupId) !== i) return;
        out.push(...elements.filter((m) => m.groupId === el.groupId));
    });
    return out;
};

/**
 * Groups `ids` into one new group. Members of other groups are moved out of
 * them (groups do not nest). The members end up together, where the front-most
 * of them was.
 */
export const groupElementsInOrder = (
    elements: DesignElement[],
    ids: string[],
    groupId: string,
    groupName: string,
): DesignElement[] => {
    const wanted = new Set(ids);
    const tagged = elements.map((el) => (wanted.has(el.id) ? { ...el, groupId, groupName } : el));
    return normalizeGroupOrder(tagged);
};

/**
 * Which group grouping `ids` should produce. When the selection holds exactly
 * one whole group, the other layers join that group (it keeps its id and
 * name) instead of the group being dissolved into a new one; with no whole
 * group, or several, a new group is made. `changed` is false when the
 * selection already is that one group.
 */
export const planGrouping = (
    elements: DesignElement[],
    ids: string[],
): { groupId: string; groupName: string; changed: boolean } | null => {
    const wanted = new Set(ids);
    const members = elements.filter((el) => wanted.has(el.id));
    if (members.length === 0) return null;
    const whole = getGroups(elements).filter((g) => g.memberIds.every((id) => wanted.has(id)));
    if (whole.length === 1) {
        const g = whole[0];
        return { groupId: g.id, groupName: g.name, changed: members.some((el) => el.groupId !== g.id) };
    }
    return { groupId: newGroupId(), groupName: nextGroupName(elements), changed: true };
};

export const ungroupInOrder =(elements: DesignElement[], groupId: string): DesignElement[] =>
    elements.map((el) => (el.groupId === groupId ? { ...el, groupId: undefined, groupName: undefined } : el));

/** The rows the timeline draws: a header per group, members under it unless collapsed. */
export const buildLayerRows = (elements: DesignElement[], collapsed: ReadonlySet<string>): LayerRow[] => {
    const rows: LayerRow[] = [];
    const seen = new Set<string>();
    elements.forEach((el) => {
        if (!el.groupId) { rows.push({ kind: 'element', el }); return; }
        if (seen.has(el.groupId)) return;
        seen.add(el.groupId);
        const members = elements.filter((m) => m.groupId === el.groupId);
        const isCollapsed = collapsed.has(el.groupId);
        rows.push({
            kind: 'group',
            groupId: el.groupId,
            name: el.groupName || 'Group',
            memberIds: members.map((m) => m.id),
            collapsed: isCollapsed,
        });
        if (!isCollapsed) members.forEach((m) => rows.push({ kind: 'element', el: m, groupId: el.groupId }));
    });
    return rows;
};

/** Element ids a row stands for (a group header stands for all its members). */
export const rowElementIds = (row: LayerRow): string[] => (row.kind === 'group' ? row.memberIds : [row.el.id]);

/** How many rows a row drags along with it (a group header + its visible members). */
export const rowSpan = (rows: LayerRow[], index: number): number => {
    const row = rows[index];
    if (!row || row.kind !== 'group' || row.collapsed) return 1;
    return 1 + row.memberIds.length;
};

/**
 * Drops row `from` (with the rows it carries) into the gap before row `slot`
 * (`rows.length` = after the last row) and returns the new elements array.
 * An element dropped between members of a group joins that group; dropped
 * anywhere else it leaves its group. A group is never dropped inside another
 * group: it lands before that group's block. Returns `null` for a no-op.
 */
export const moveLayerRow = (
    elements: DesignElement[],
    rows: LayerRow[],
    from: number,
    slot: number,
): DesignElement[] | null => {
    const row = rows[from];
    if (!row) return null;
    const span = rowSpan(rows, from);
    if (slot >= from && slot <= from + span) return null;

    const moving = new Set(rowElementIds(row));
    const after = rows[slot];

    let anchorId: string | undefined;
    let joinGroup: { id: string; name: string } | undefined;
    if (after) {
        if (after.kind === 'element' && after.groupId) {
            if (row.kind === 'element') {
                anchorId = after.el.id;
                joinGroup = { id: after.groupId, name: after.el.groupName || 'Group' };
            } else {
                // A group lands before the block it was dropped into.
                anchorId = getGroupMemberIds(elements, after.groupId)[0];
            }
        } else {
            anchorId = rowElementIds(after)[0];
        }
    }

    const movingEls = elements
        .filter((el) => moving.has(el.id))
        .map((el) => {
            if (row.kind === 'group') return el;
            if (joinGroup) return { ...el, groupId: joinGroup.id, groupName: joinGroup.name };
            return el.groupId ? { ...el, groupId: undefined, groupName: undefined } : el;
        });
    const rest = elements.filter((el) => !moving.has(el.id));
    const at = anchorId ? rest.findIndex((el) => el.id === anchorId) : -1;
    const next = at === -1 ? [...rest, ...movingEls] : [...rest.slice(0, at), ...movingEls, ...rest.slice(at)];
    return normalizeGroupOrder(next);
};

/*
 * The timeline lists layers like the Layers panel and design tools do: the
 * front-most layer at the top, the background at the bottom, so a newly added
 * layer appears at the top. The elements array stays in z-order (back first).
 */

/** Timeline rows, front-most layer first (members of a group too). */
export const buildFrontFirstRows = (elements: DesignElement[], collapsed: ReadonlySet<string>): LayerRow[] =>
    buildLayerRows([...elements].reverse(), collapsed);

/** moveLayerRow for rows from buildFrontFirstRows; returns the elements in z-order. */
export const moveFrontFirstRow = (
    elements: DesignElement[],
    rows: LayerRow[],
    from: number,
    slot: number,
): DesignElement[] | null => {
    const next = moveLayerRow([...elements].reverse(), rows, from, slot);
    return next ? normalizeGroupOrder(next.reverse()) : null;
};

/**
 * Moves one element one step in z-order ('up' = towards the front). Inside a
 * group it stays inside; outside one it jumps over a whole group block.
 */
export const stepLayer = (
    elements: DesignElement[],
    id: string,
    type: 'up' | 'down' | 'top' | 'bottom',
): DesignElement[] | null => {
    const index = elements.findIndex((el) => el.id === id);
    if (index === -1) return null;
    const el = elements[index];
    const next = [...elements];
    next.splice(index, 1);

    if (el.groupId) {
        const members = elements.map((m, i) => (m.groupId === el.groupId ? i : -1)).filter((i) => i !== -1);
        const lo = members[0];
        const hi = members[members.length - 1];
        let target = index;
        if (type === 'top') target = hi;
        else if (type === 'bottom') target = lo;
        else if (type === 'up') target = Math.min(hi, index + 1);
        else target = Math.max(lo, index - 1);
        if (target === index) return null;
        next.splice(target, 0, el);
        return next;
    }

    if (type === 'top') next.push(el);
    else if (type === 'bottom') next.unshift(el);
    else if (type === 'up') {
        const neighbour = elements[index + 1];
        if (!neighbour) return null;
        const jump = neighbour.groupId ? getGroupMemberIds(elements, neighbour.groupId).length : 1;
        next.splice(Math.min(next.length, index + jump), 0, el);
    } else {
        const neighbour = elements[index - 1];
        if (!neighbour) return null;
        const jump = neighbour.groupId ? getGroupMemberIds(elements, neighbour.groupId).length : 1;
        next.splice(Math.max(0, index - jump), 0, el);
    }
    return next;
};

/**
 * Shifts everything an element does on the timeline by `dt` seconds (dragging
 * a group's bar). Exit and hand-set keyframes that chain after the entrance
 * follow it on their own, so only the fields that are absolute times move.
 */
export const shiftElementTiming = (el: DesignElement, dt: number): Partial<DesignElement> => {
    const clamp = (v: number) => Math.max(0, Math.round(v * 100) / 100);
    const patch: Partial<DesignElement> = {};
    const hasEnter = (!!el.enterAnimation && el.enterAnimation !== 'none') || (!!el.animation && el.animation !== 'none');
    const manual = el.anim?.keyframes?.length ? el.anim : undefined;

    if (hasEnter) {
        const base = el.enterDelay ?? el.animationDelay ?? 0;
        patch.enterDelay = clamp(base + dt);
        if (!el.enterAnimation || el.enterAnimation === 'none') patch.animationDelay = clamp((el.animationDelay ?? base) + dt);
    } else if (manual) {
        patch.anim = { ...manual, keyframes: manual.keyframes.map((k) => ({ ...k, time: clamp(k.time + dt) })) };
    } else if (el.exitAnimation && el.exitAnimation !== 'none') {
        patch.exitDelay = clamp((el.exitDelay || 0) + dt);
    }
    if (el.textAnimation) patch.textAnimationDelay = clamp((el.textAnimationDelay || 0) + dt);
    if (el.animations?.length) patch.animations = el.animations.map((b) => ({ ...b, start: clamp(b.start + dt) }));
    // When it appears / cuts out moves with it.
    if (typeof el.showAt === 'number' && el.showAt > 0) {
        const at = clamp(el.showAt + dt);
        patch.showAt = at > 0 ? at : undefined;
    }
    if (typeof el.hideAt === 'number' && el.hideAt > 0) patch.hideAt = Math.max(0.01, clamp(el.hideAt + dt));
    return patch;
};

/**
 * The earliest of the times `shiftElementTiming` moves, or null when the layer
 * has nothing to shift (no animation: it is on screen the whole banner). A
 * group can be dragged back until this reaches 0 for one of its members;
 * still layers in the group don't pin it at 0s.
 */
export const getShiftableStart = (el: DesignElement): number | null => {
    const starts: number[] = [];
    const hasEnter = (!!el.enterAnimation && el.enterAnimation !== 'none') || (!!el.animation && el.animation !== 'none');
    const keyframes = el.anim?.keyframes ?? [];
    if (hasEnter) starts.push(el.enterDelay ?? el.animationDelay ?? 0);
    else if (keyframes.length) starts.push(Math.min(...keyframes.map((k) => k.time)));
    else if (el.exitAnimation && el.exitAnimation !== 'none') starts.push(el.exitDelay || 0);
    if (el.textAnimation) starts.push(el.textAnimationDelay || 0);
    el.animations?.forEach((b) => starts.push(b.start));
    if (typeof el.showAt === 'number' && el.showAt > 0) starts.push(el.showAt);
    return starts.length ? Math.max(0, Math.min(...starts)) : null;
};
