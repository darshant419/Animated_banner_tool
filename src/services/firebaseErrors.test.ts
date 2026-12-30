import { describe, expect, it } from 'vitest';
import { AccessRefusedError, isPermissionDenied } from './firebaseErrors';

describe('isPermissionDenied', () => {
    it('is true for Firestore and Storage permission refusals', () => {
        expect(isPermissionDenied({ code: 'permission-denied' })).toBe(true);
        expect(isPermissionDenied({ code: 'storage/unauthorized' })).toBe(true);
    });

    it('is true for a write the app refused itself because nobody with access is signed in', () => {
        const err = new AccessRefusedError();
        expect(err).toBeInstanceOf(Error);
        expect(err.message).toBe('Not signed in');
        expect(isPermissionDenied(err)).toBe(true);
    });

    it('is false for other errors and non-errors', () => {
        expect(isPermissionDenied({ code: 'unavailable' })).toBe(false);
        expect(isPermissionDenied(new Error('x'))).toBe(false);
        expect(isPermissionDenied(null)).toBe(false);
        expect(isPermissionDenied('x')).toBe(false);
    });
});
