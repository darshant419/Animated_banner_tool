import { create } from 'zustand';
import { cleanEnv } from '../services/env';
import { DIRECT_OWNER } from './owner';
import { isMedtrixEmail, type Member } from './permissions';

export type AccessStatus =
    | 'loading'
    | 'signed-out'
    | 'wrong-domain'
    | 'no-access'
    | 'ready'
    | 'error'
    /** The database refuses the member record: its rules have not been updated yet. */
    | 'db-setup'
    | 'misconfigured'
    /** A production build made in direct mode: that version runs only on the Owner's computer. */
    | 'direct-build';

/** Which version this build is: role-based (sign-in) or direct (no sign-in, acting as the Owner). */
export type AccessMode = 'roles' | 'direct';

export const accessMode = (): AccessMode => (cleanEnv(import.meta.env.VITE_ACCESS_MODE) === 'direct' ? 'direct' : 'roles');

/** The signed-in person, before their member record is known. `uid` is the lowercased email. */
export interface Account {
    uid: string;
    email: string;
    name: string;
}

export interface AccessState {
    status: AccessStatus;
    account: Account | null;
    /** The member, set only when the status is `ready`. */
    member: Member | null;
    /** True when Firebase is not configured in a development build. */
    localMode: boolean;
    /** True in the direct version (no sign-in, acting as the Owner). */
    direct: boolean;
}

/** Local mode (no Firebase, development build) acts as the Owner with no login. */
export const LOCAL_OWNER: Member = { uid: 'local', name: 'Local', email: 'local', role: 'owner', active: true };

export const useAccessStore = create<AccessState>(() => ({
    status: 'loading',
    account: null,
    member: null,
    localMode: false,
    direct: false,
}));

export interface AccessInput {
    configured: boolean;
    production: boolean;
    mode: AccessMode;
    /** The stored sign-in has been read. */
    started: boolean;
    account: Account | null;
    memberLoaded: boolean;
    member: Member | null;
    /** The member record could not be read (or created). */
    error: boolean;
    /** The database refused the member record (permission denied). */
    dbSetup: boolean;
}

const blank = (status: AccessStatus): AccessState => ({ status, account: null, member: null, localMode: false, direct: false });

/** Turns the raw session facts into the one access state screens read. */
export function resolveAccess(input: AccessInput): AccessState {
    const { configured, production, mode, started, account, memberLoaded, member, error, dbSetup } = input;
    const state = (status: AccessStatus, withMember: Member | null = null): AccessState => ({
        status,
        account,
        member: withMember,
        localMode: false,
        direct: false,
    });

    if (!configured) {
        if (production) return blank('misconfigured');
        return { ...blank('ready'), member: LOCAL_OWNER, localMode: true };
    }
    if (mode === 'direct') {
        if (production) return blank('direct-build');
        return { ...blank('ready'), member: DIRECT_OWNER, direct: true };
    }
    if (!started) return state('loading');
    if (!account) return state('signed-out');
    if (!isMedtrixEmail(account.email)) return state('wrong-domain');
    if (dbSetup) return state('db-setup');
    // A failed check never reads as "no access".
    if (error) return state('error');
    if (!memberLoaded) return state('loading');
    if (!member || !member.active) return state('no-access');
    return state('ready', member);
}

/** Who is acting, for stamping records. Null unless access is ready. */
export function currentActor(): { id: string; name: string } | null {
    const { status, member } = useAccessStore.getState();
    if (status !== 'ready' || !member) return null;
    return { id: member.uid, name: member.name };
}
