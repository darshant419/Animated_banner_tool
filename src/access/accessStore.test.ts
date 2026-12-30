import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_OWNER, accessMode, currentActor, resolveAccess, useAccessStore, type Account, type AccessInput } from './accessStore';
import { DIRECT_OWNER } from './owner';
import type { Member } from './permissions';

const medtrix: Account = { uid: 'asha.r@medtrixhealthcare.com', email: 'asha.r@medtrixhealthcare.com', name: 'Asha R' };
const member: Member = { uid: medtrix.uid, name: 'Asha R', email: medtrix.email, role: 'user', active: true };

const base: AccessInput = {
    configured: true,
    production: false,
    mode: 'roles',
    started: true,
    account: medtrix,
    memberLoaded: true,
    member,
    error: false,
    dbSetup: false,
};

describe('accessMode', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('is direct only when VITE_ACCESS_MODE says direct', () => {
        vi.stubEnv('VITE_ACCESS_MODE', ' direct ');
        expect(accessMode()).toBe('direct');
    });

    it('is roles otherwise', () => {
        vi.stubEnv('VITE_ACCESS_MODE', '');
        expect(accessMode()).toBe('roles');
        vi.stubEnv('VITE_ACCESS_MODE', 'other');
        expect(accessMode()).toBe('roles');
    });
});

describe('resolveAccess', () => {
    it('acts as the local Owner when Firebase is not configured in development', () => {
        const state = resolveAccess({ ...base, configured: false, started: false, account: null });
        expect(state.status).toBe('ready');
        expect(state.localMode).toBe(true);
        expect(state.direct).toBe(false);
        expect(state.member).toEqual(LOCAL_OWNER);
        expect(LOCAL_OWNER).toEqual({ uid: 'local', name: 'Local', email: 'local', role: 'owner', active: true });
    });

    it('is misconfigured when Firebase is not configured in production', () => {
        const state = resolveAccess({ ...base, configured: false, production: true });
        expect(state.status).toBe('misconfigured');
        expect(state.member).toBeNull();
    });

    it('lets missing Firebase settings win over the direct version', () => {
        expect(resolveAccess({ ...base, configured: false, mode: 'direct' }).localMode).toBe(true);
        expect(resolveAccess({ ...base, configured: false, mode: 'direct', production: true }).status).toBe('misconfigured');
    });

    it('acts as the Owner with no sign-in in the direct version on the dev server', () => {
        const state = resolveAccess({ ...base, mode: 'direct', started: false, account: null, memberLoaded: false, member: null });
        expect(state).toEqual({ status: 'ready', account: null, member: DIRECT_OWNER, localMode: false, direct: true });
    });

    it('refuses the direct version in a production build (Review Focus 5)', () => {
        const state = resolveAccess({ ...base, mode: 'direct', production: true });
        expect(state.status).toBe('direct-build');
        expect(state.member).toBeNull();
    });

    it('is loading until the stored sign-in has been read', () => {
        expect(resolveAccess({ ...base, started: false, account: null }).status).toBe('loading');
    });

    it('is signed-out with no account', () => {
        const state = resolveAccess({ ...base, account: null, memberLoaded: false, member: null });
        expect(state.status).toBe('signed-out');
        expect(state.account).toBeNull();
    });

    it('is wrong-domain for a non-MedTrix account', () => {
        const state = resolveAccess({ ...base, account: { uid: 'a@gmail.com', email: 'a@gmail.com', name: 'A' } });
        expect(state.status).toBe('wrong-domain');
        expect(state.member).toBeNull();
    });

    it('is db-setup when the database refuses the member record, even with an error (Review Focus 4)', () => {
        expect(resolveAccess({ ...base, dbSetup: true, memberLoaded: false, member: null }).status).toBe('db-setup');
        expect(resolveAccess({ ...base, dbSetup: true, error: true }).status).toBe('db-setup');
    });

    it('is error, never no-access, when the member check failed', () => {
        expect(resolveAccess({ ...base, error: true, memberLoaded: false, member: null }).status).toBe('error');
    });

    it('is loading while the member record is on its way', () => {
        expect(resolveAccess({ ...base, memberLoaded: false, member: null }).status).toBe('loading');
    });

    it('is no-access when the member is missing or turned off, keeping the account', () => {
        expect(resolveAccess({ ...base, member: null }).status).toBe('no-access');
        const off = resolveAccess({ ...base, member: { ...member, active: false } });
        expect(off.status).toBe('no-access');
        expect(off.account).toEqual(medtrix);
        expect(off.member).toBeNull();
    });

    it('is ready for an active member', () => {
        expect(resolveAccess(base)).toEqual({ status: 'ready', account: medtrix, member, localMode: false, direct: false });
    });
});

describe('currentActor', () => {
    beforeEach(() => {
        useAccessStore.setState({ status: 'loading', account: null, member: null, localMode: false, direct: false });
    });

    it('returns the member id and name when ready', () => {
        useAccessStore.setState(resolveAccess(base));
        expect(currentActor()).toEqual({ id: medtrix.uid, name: 'Asha R' });
    });

    it('acts as the Owner in the direct version', () => {
        useAccessStore.setState(resolveAccess({ ...base, mode: 'direct' }));
        expect(currentActor()).toEqual({ id: 'darshan.t@medtrixhealthcare.com', name: 'Darshan T' });
    });

    it('returns null when not ready', () => {
        expect(currentActor()).toBeNull();
        useAccessStore.setState({ status: 'no-access', account: medtrix, member, localMode: false, direct: false });
        expect(currentActor()).toBeNull();
    });
});
