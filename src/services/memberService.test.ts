import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./firebase', () => ({ getDb: vi.fn(() => ({ __db: true })) }));
vi.mock('firebase/firestore', () => ({
    collection: vi.fn((_db: unknown, name: string) => ({ __col: name })),
    doc: vi.fn((_db: unknown, col: string, id: string) => ({ __path: `${col}/${id}` })),
    onSnapshot: vi.fn(),
    updateDoc: vi.fn(() => Promise.resolve()),
    deleteDoc: vi.fn(() => Promise.resolve()),
    serverTimestamp: vi.fn(() => 'SERVER_TIME'),
}));
vi.mock('../access/accessStore', () => ({ currentActor: vi.fn() }));

import { deleteDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { currentActor } from '../access/accessStore';
import {
    deleteMember,
    displayNameFor,
    memberFromDoc,
    setMemberActive,
    setMemberRole,
    sortMembers,
    subscribeToMembers,
} from './memberService';

describe('memberFromDoc', () => {
    it('parses a member record', () => {
        expect(memberFromDoc('u1', { name: 'A', email: 'a@x', role: 'admin', active: true })).toEqual({
            uid: 'u1',
            name: 'A',
            email: 'a@x',
            role: 'admin',
            active: true,
        });
    });

    it('returns null for an unknown role', () => {
        expect(memberFromDoc('u1', { name: 'A', email: 'a@x', role: 'boss', active: true })).toBeNull();
    });

    it('returns null when active is missing', () => {
        expect(memberFromDoc('u1', { name: 'A', email: 'a@x', role: 'user' })).toBeNull();
    });

    it('returns null for no data', () => {
        expect(memberFromDoc('u1', undefined)).toBeNull();
    });

    it('reads createdAt from a Firestore timestamp', () => {
        const member = memberFromDoc('u1', {
            name: 'A',
            email: 'a@x',
            role: 'user',
            active: false,
            createdAt: { toMillis: () => 1234 },
        });
        expect(member?.createdAt).toBe(1234);
        expect(member?.active).toBe(false);
    });

    it('falls back to the email name when the stored name is empty', () => {
        expect(memberFromDoc('u1', { name: ' ', email: 'darshan.t@medtrixhealthcare.com', role: 'user', active: true })?.name)
            .toBe('darshan.t');
    });
});

describe('displayNameFor', () => {
    it('makes a name from the email when the display name is blank (Review Focus 4)', () => {
        expect(displayNameFor({ displayName: '  ', email: 'darshan.t@medtrixhealthcare.com' })).toBe('Darshan T');
        expect(displayNameFor({ displayName: null, email: 'darshan.t@medtrixhealthcare.com' })).toBe('Darshan T');
    });

    it('returns the display name trimmed', () => {
        expect(displayNameFor({ displayName: '  Darshan T ', email: 'darshan.t@medtrixhealthcare.com' })).toBe('Darshan T');
    });

    it('never returns an empty name', () => {
        expect(displayNameFor({ displayName: null, email: null })).not.toBe('');
    });
});

describe('owner member writes', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(currentActor).mockReturnValue({ id: 'owner1', name: 'Owner' });
    });

    it('setMemberRole writes exactly role, updatedAt and updatedBy', async () => {
        await setMemberRole('u2', 'admin');
        expect(updateDoc).toHaveBeenCalledWith(
            { __path: 'members/u2' },
            { role: 'admin', updatedAt: 'SERVER_TIME', updatedBy: 'owner1' },
        );
    });

    it('setMemberActive writes exactly active, updatedAt and updatedBy', async () => {
        await setMemberActive('u2', false);
        expect(updateDoc).toHaveBeenCalledWith(
            { __path: 'members/u2' },
            { active: false, updatedAt: 'SERVER_TIME', updatedBy: 'owner1' },
        );
    });

    it('deleteMember deletes members/u2', async () => {
        await deleteMember('u2');
        expect(deleteDoc).toHaveBeenCalledWith({ __path: 'members/u2' });
    });

    it('refuses the owner level at runtime', async () => {
        await expect(setMemberRole('u2', 'owner' as 'admin')).rejects.toThrow();
        expect(updateDoc).not.toHaveBeenCalled();
    });

    it('refuses every write with no actor', async () => {
        vi.mocked(currentActor).mockReturnValue(null);
        await expect(setMemberRole('u2', 'user')).rejects.toThrow();
        await expect(setMemberActive('u2', true)).rejects.toThrow();
        await expect(deleteMember('u2')).rejects.toThrow();
        expect(updateDoc).not.toHaveBeenCalled();
        expect(deleteDoc).not.toHaveBeenCalled();
    });
});

describe('subscribeToMembers', () => {
    beforeEach(() => vi.clearAllMocks());

    it('skips rejected records and sorts by name', () => {
        const unsub = vi.fn();
        vi.mocked(onSnapshot).mockImplementation(((_q: unknown, next: (s: unknown) => void) => {
            next({
                docs: [
                    { id: 'a', data: () => ({ name: 'zoe', email: 'z@x', role: 'user', active: true }) },
                    { id: 'b', data: () => ({ name: 'Bad', role: 'boss', active: true }) },
                    { id: 'c', data: () => ({ name: 'Adam', email: 'a@x', role: 'admin', active: true }) },
                ],
            });
            return unsub;
        }) as never);
        const onChange = vi.fn();
        const stop = subscribeToMembers(onChange, vi.fn());
        expect(onChange.mock.calls[0][0].map((m: { name: string }) => m.name)).toEqual(['Adam', 'zoe']);
        stop();
        expect(unsub).toHaveBeenCalled();
    });

    it('reports listener errors', () => {
        const err = new Error('x');
        vi.mocked(onSnapshot).mockImplementation(((_q: unknown, _n: unknown, fail: (e: unknown) => void) => {
            fail(err);
            return vi.fn();
        }) as never);
        const onError = vi.fn();
        subscribeToMembers(vi.fn(), onError);
        expect(onError).toHaveBeenCalledWith(err);
    });
});

describe('sortMembers', () => {
    it('sorts case-insensitively by name without mutating', () => {
        const mk = (name: string) => ({ uid: name, name, email: '', role: 'user' as const, active: true });
        const input = [mk('bob'), mk('Alice')];
        expect(sortMembers(input).map((m) => m.name)).toEqual(['Alice', 'bob']);
        expect(input[0].name).toBe('bob');
    });
});
