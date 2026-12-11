import { describe, expect, it } from 'vitest';
import { pickInList } from './listSelection';

const ids = ['a', 'b', 'c', 'd', 'e'];
const list = (s: Set<string>) => [...s].sort().join(',');

describe('pickInList', () => {
    it('toggles one item on a plain click', () => {
        const one = pickInList(ids, new Set(), 'b', null, false);
        expect(list(one)).toBe('b');
        expect(list(pickInList(ids, one, 'b', 'b', false))).toBe('');
    });

    it('adds the range between the last clicked item and this one on Shift-click, either way', () => {
        expect(list(pickInList(ids, new Set(['b']), 'd', 'b', true))).toBe('b,c,d');
        expect(list(pickInList(ids, new Set(['e']), 'c', 'e', true))).toBe('c,d,e');
    });

    it('falls back to a toggle when there is no anchor in the list', () => {
        expect(list(pickInList(ids, new Set(), 'c', null, true))).toBe('c');
        expect(list(pickInList(ids, new Set(), 'c', 'gone', true))).toBe('c');
    });
});
