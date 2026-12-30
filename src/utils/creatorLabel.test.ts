import { describe, expect, it } from 'vitest';
import { formatCreatorLabel } from './creatorLabel';

const at = new Date(2026, 11, 28, 12, 40).getTime();

describe('formatCreatorLabel', () => {
    it('shows the name and the creation time', () => {
        expect(formatCreatorLabel({ createdById: 'u1', createdByName: 'Darshan T', createdAt: at })).toBe(
            'Darshan T · 28 Dec 2026, 12:40',
        );
    });

    it('is null without a creator id, even when a name is present', () => {
        expect(formatCreatorLabel({ createdByName: 'Darshan T', createdAt: at })).toBeNull();
        expect(formatCreatorLabel({ createdAt: at })).toBeNull();
    });

    it('falls back to Unknown for an empty name', () => {
        expect(formatCreatorLabel({ createdById: 'u1', createdByName: '', createdAt: at })).toBe('Unknown · 28 Dec 2026, 12:40');
        expect(formatCreatorLabel({ createdById: 'u1', createdAt: at })).toBe('Unknown · 28 Dec 2026, 12:40');
    });
});
