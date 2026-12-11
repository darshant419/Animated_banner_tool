/*
 * Multi-selection in a grid/list: click toggles one item, Shift-click selects
 * every item between the last clicked one and this one (in display order).
 */

/** Toggles `id`, or with `range` adds everything between `anchor` and `id`. */
export const pickInList = (
    orderedIds: string[],
    selected: ReadonlySet<string>,
    id: string,
    anchor: string | null,
    range: boolean,
): Set<string> => {
    const next = new Set(selected);
    const from = anchor ? orderedIds.indexOf(anchor) : -1;
    const to = orderedIds.indexOf(id);
    if (range && from !== -1 && to !== -1) {
        const [lo, hi] = from < to ? [from, to] : [to, from];
        orderedIds.slice(lo, hi + 1).forEach((x) => next.add(x));
        return next;
    }
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
};
