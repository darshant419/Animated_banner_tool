import { describe, expect, it } from 'vitest';
import { nameFromEmail } from './nameFromEmail';

describe('nameFromEmail', () => {
    it('capitalises each dot-separated piece before the @', () => {
        expect(nameFromEmail('darshan.t@medtrixhealthcare.com')).toBe('Darshan T');
    });

    it('splits on underscores and hyphens too', () => {
        expect(nameFromEmail('mary_jane-ross@x.com')).toBe('Mary Jane Ross');
    });

    it('returns an empty string for a missing email', () => {
        expect(nameFromEmail(null)).toBe('');
        expect(nameFromEmail(undefined)).toBe('');
        expect(nameFromEmail('')).toBe('');
    });

    it('ignores surrounding spaces', () => {
        expect(nameFromEmail('  A.B@x.com ')).toBe('A B');
    });
});
