import { describe, expect, it } from 'vitest';
import { keyframePct } from './bannerExport';

describe('keyframePct', () => {
    it('writes two decimals unless more are needed to keep frames apart', () => {
        expect(keyframePct(50)).toBe('50.00');
        expect(keyframePct(2.5)).toBe('2.50');
        expect(keyframePct(83.33)).toBe('83.33');
        expect(keyframePct(1.234)).toBe('1.234');
        expect(keyframePct((9.999 / 12) * 100)).toBe('83.325');
        expect(keyframePct((10 / 12) * 100)).toBe('83.3333');
        expect(keyframePct((9.999 / 12) * 100)).not.toBe(keyframePct((10 / 12) * 100));
    });
});
