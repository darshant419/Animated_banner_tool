import { describe, expect, it } from 'vitest';
import { DIRECT_OWNER, OWNER_EMAIL, isOwnerEmail, withOwnerRule } from './owner';
import type { Member } from './permissions';

describe('owner', () => {
    it('is the Owner email, compared trimmed and lowercased', () => {
        expect(OWNER_EMAIL).toBe('darshan.t@medtrixhealthcare.com');
        expect(isOwnerEmail(' Darshan.T@MedtrixHealthcare.com ')).toBe(true);
        expect(isOwnerEmail('someone@medtrixhealthcare.com')).toBe(false);
        expect(isOwnerEmail(null)).toBe(false);
    });

    it('always makes the Owner email an active owner', () => {
        const record: Member = { uid: OWNER_EMAIL, name: 'D', email: OWNER_EMAIL, role: 'user', active: false };
        expect(withOwnerRule(record)).toEqual({ ...record, role: 'owner', active: true });
    });

    it('leaves everyone else unchanged', () => {
        const other: Member = { uid: 'a@medtrixhealthcare.com', name: 'A', email: 'a@medtrixhealthcare.com', role: 'user', active: false };
        expect(withOwnerRule(other)).toEqual(other);
    });

    it('acts as the Owner in the direct version', () => {
        expect(DIRECT_OWNER).toEqual({ uid: OWNER_EMAIL, name: 'Darshan T', email: OWNER_EMAIL, role: 'owner', active: true });
    });
});
