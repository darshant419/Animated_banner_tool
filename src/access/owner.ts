import { nameFromEmail } from '../utils/nameFromEmail';
import type { Member } from './permissions';

/** The one Owner. Only this person can make or remove Admins and delete people. */
export const OWNER_EMAIL = 'darshan.t@medtrixhealthcare.com';

export const isOwnerEmail = (email: string | null | undefined): boolean =>
    (email ?? '').trim().toLowerCase() === OWNER_EMAIL;

/** The Owner email is always an active Owner, whatever its stored record says. */
export const withOwnerRule = (member: Member): Member =>
    isOwnerEmail(member.email) ? { ...member, role: 'owner', active: true } : member;

/** Who the direct (no sign-in) version acts as. */
export const DIRECT_OWNER: Member = {
    uid: OWNER_EMAIL,
    name: nameFromEmail(OWNER_EMAIL),
    email: OWNER_EMAIL,
    role: 'owner',
    active: true,
};
