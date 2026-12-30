import { describe, it, expect } from 'vitest';
import {
    can,
    canChangeMember,
    canDeleteAsset,
    canDeleteBanner,
    isMedtrixEmail,
    type Member,
    type Role,
} from './permissions';

const make = (role: Role, uid = role, active = true): Member => ({
    uid,
    name: role,
    email: `${role}@medtrixhealthcare.com`,
    role,
    active,
});

const owner = make('owner');
const admin = make('admin');
const user = make('user');

describe('can', () => {
    it.each([
        ['banner.deleteAny', true, true, false],
        ['library.delete', true, true, false],
        ['people.manage', true, false, false],
    ] as const)('%s', (action, o, a, u) => {
        expect(can(owner, action)).toBe(o);
        expect(can(admin, action)).toBe(a);
        expect(can(user, action)).toBe(u);
    });
});

describe('canDeleteBanner', () => {
    it('lets everyone delete their own banner', () => {
        for (const m of [owner, admin, user]) {
            expect(canDeleteBanner(m, { createdById: m.uid })).toBe(true);
        }
    });
    it("only owner and admin delete others' or creator-less banners", () => {
        for (const b of [{ createdById: 'other' }, {}]) {
            expect(canDeleteBanner(owner, b)).toBe(true);
            expect(canDeleteBanner(admin, b)).toBe(true);
            expect(canDeleteBanner(user, b)).toBe(false);
        }
    });
});

describe('canDeleteAsset', () => {
    it('lets everyone delete project assets', () => {
        for (const m of [owner, admin, user]) {
            expect(canDeleteAsset(m, { projectId: 'p1' })).toBe(true);
        }
    });
    it('only owner and admin delete shared assets', () => {
        expect(canDeleteAsset(owner, {})).toBe(true);
        expect(canDeleteAsset(admin, {})).toBe(true);
        expect(canDeleteAsset(user, {})).toBe(false);
    });
});

describe('no access', () => {
    const off = make('owner', 'owner', false);
    it.each([null, off])('denies everything for %j', (m) => {
        expect(can(m, 'banner.deleteAny')).toBe(false);
        expect(can(m, 'library.delete')).toBe(false);
        expect(can(m, 'people.manage')).toBe(false);
        expect(canDeleteBanner(m, { createdById: 'owner' })).toBe(false);
        expect(canDeleteBanner(m, {})).toBe(false);
        expect(canDeleteAsset(m, { projectId: 'p1' })).toBe(false);
        expect(canDeleteAsset(m, {})).toBe(false);
        expect(canChangeMember(m, user)).toBe(false);
    });
});

describe('canChangeMember', () => {
    it('lets an active owner change admins and users', () => {
        expect(canChangeMember(owner, admin)).toBe(true);
        expect(canChangeMember(owner, user)).toBe(true);
    });
    it('refuses the owner changing themselves or another owner', () => {
        expect(canChangeMember(owner, owner)).toBe(false);
        expect(canChangeMember(owner, { ...owner, uid: 'owner2' })).toBe(false);
    });
    it('refuses an admin or user actor', () => {
        expect(canChangeMember(admin, user)).toBe(false);
        expect(canChangeMember(user, user)).toBe(false);
    });
});

describe('isMedtrixEmail', () => {
    it.each([
        'darshan.t@medtrixhealthcare.com',
        'Name@MedTrixHealthcare.com',
        '  a@medtrixhealthcare.com ',
    ])('accepts %j', (e) => expect(isMedtrixEmail(e)).toBe(true));

    it.each([
        'a@gmail.com',
        'a@evil.medtrixhealthcare.com',
        'medtrixhealthcare.com',
        '',
        null,
        undefined,
    ])('rejects %j', (e) => expect(isMedtrixEmail(e)).toBe(false));
});
