import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore';
import type { Member, Role } from '../access/permissions';
import { currentActor } from '../access/accessStore';
import { getDb } from './firebase';
import { nameFromEmail } from '../utils/nameFromEmail';

const ROLES: readonly Role[] = ['owner', 'admin', 'user'];

const isRole = (value: unknown): value is Role => typeof value === 'string' && (ROLES as readonly string[]).includes(value);

const emailName = (email: string | null | undefined): string => (email ?? '').split('@')[0].trim();

/** Name shown when neither a name nor an email is known, so a badge is never empty. */
const FALLBACK_NAME = 'Unknown';

const toMillis = (value: unknown): number | undefined => {
    if (typeof value === 'number') return value;
    if (value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
        return (value as { toMillis: () => number }).toMillis();
    }
    return undefined;
};

/**
 * Parses a `members/{uid}` record. Returns null when the record is missing or
 * does not carry a known level and an `active` flag, so a malformed record
 * never grants access.
 */
export function memberFromDoc(uid: string, data: Record<string, unknown> | undefined): Member | null {
    if (!data) return null;
    if (!isRole(data.role) || typeof data.active !== 'boolean') return null;

    const email = typeof data.email === 'string' ? data.email : '';
    const storedName = typeof data.name === 'string' ? data.name.trim() : '';
    const member: Member = {
        uid,
        name: storedName || emailName(email) || FALLBACK_NAME,
        email,
        role: data.role,
        active: data.active,
    };
    const createdAt = toMillis(data.createdAt);
    if (createdAt !== undefined) member.createdAt = createdAt;
    return member;
}

/**
 * The name to store for a person: the name the PM tool sent, or one made from
 * their email ("darshan.t@…" → "Darshan T") when it sent none.
 */
export function displayNameFor(user: { displayName: string | null; email: string | null }): string {
    return user.displayName?.trim() || nameFromEmail(user.email) || FALLBACK_NAME;
}

const MEMBERS = 'members';

/** Members ordered by name, ignoring case. Does not change the input. */
export function sortMembers(members: Member[]): Member[] {
    return [...members].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/** Listens to every member record (the Owner's People page). Returns the unsubscribe function. */
export function subscribeToMembers(onChange: (m: Member[]) => void, onError: (e: unknown) => void): () => void {
    const db = getDb();
    if (!db) {
        onError(new Error('Firestore is not available'));
        return () => {};
    }
    return onSnapshot(
        collection(db, MEMBERS),
        (snap) => {
            const members: Member[] = [];
            snap.docs.forEach((d) => {
                const member = memberFromDoc(d.id, d.data() as Record<string, unknown>);
                if (member) members.push(member);
            });
            onChange(sortMembers(members));
        },
        onError,
    );
}

const requireActorAndDb = () => {
    const actor = currentActor();
    if (!actor) throw new Error('Not signed in');
    const db = getDb();
    if (!db) throw new Error('Firestore is not available');
    return { actor, db };
};

/** Owner only: makes a person an Admin or a User. Never writes `owner`. */
export async function setMemberRole(uid: string, role: 'admin' | 'user'): Promise<void> {
    if (role !== 'admin' && role !== 'user') throw new Error('Invalid level');
    const { actor, db } = requireActorAndDb();
    await updateDoc(doc(db, MEMBERS, uid), { role, updatedAt: serverTimestamp(), updatedBy: actor.id });
}

/** Owner only: turns a person's access off or on. */
export async function setMemberActive(uid: string, active: boolean): Promise<void> {
    const { actor, db } = requireActorAndDb();
    await updateDoc(doc(db, MEMBERS, uid), { active, updatedAt: serverTimestamp(), updatedBy: actor.id });
}

/** Owner only: deletes a person's record. They rejoin as a User if they sign in again. */
export async function deleteMember(uid: string): Promise<void> {
    const { db } = requireActorAndDb();
    await deleteDoc(doc(db, MEMBERS, uid));
}
