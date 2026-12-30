import { describe, expect, it } from 'vitest';
import { ACCESS_TEXT, gateStep, gateView, messageButtons, type GateView } from './gateView';
import type { AccessStatus } from './accessStore';

describe('gateView', () => {
    it('shows the app when ready', () => {
        expect(gateView('ready', '/', false)).toBe('app');
        expect(gateView('ready', '/builder/p1', true)).toBe('app');
    });

    it('shows no-access on a dashboard page', () => {
        expect(gateView('no-access', '/banners', true)).toBe('no-access');
        expect(gateView('no-access', '/banners', false)).toBe('no-access');
    });

    it('keeps an open editor with a notice when access is lost mid-session (Review Focus 3)', () => {
        expect(gateView('no-access', '/builder/p1', true)).toBe('app-access-lost');
        expect(gateView('no-access', '/builder/p1', false)).toBe('no-access');
    });

    it('keeps an open editor with a notice when the access check fails mid-session (I3)', () => {
        expect(gateView('error', '/builder/p1', true)).toBe('app-access-error');
        expect(gateView('error', '/builder/p1', false)).toBe('error');
        expect(gateView('error', '/banners', true)).toBe('error');
    });

    it.each<AccessStatus>(['loading', 'signed-out', 'wrong-domain', 'misconfigured', 'db-setup', 'direct-build'])(
        'maps %s to itself',
        (status) => {
            expect(gateView(status, '/', false)).toBe(status);
            expect(gateView(status, '/builder/p1', true)).toBe(status);
        },
    );
});

describe('gateStep', () => {
    type Frame = { status: AccessStatus; path: string; uid: string | null };
    const run = (frames: Frame[]): GateView[] => {
        let wasReady = false;
        let uid: string | null = null;
        return frames.map((frame) => {
            const step = gateStep(wasReady, uid, frame.status, frame.path, frame.uid);
            wasReady = step.wasReady;
            uid = frame.uid;
            return step.view;
        });
    };

    it('keeps the editor open when the person is turned off while it is open', () => {
        expect(run([
            { status: 'ready', path: '/builder/p1', uid: 'u1' },
            { status: 'no-access', path: '/builder/p1', uid: 'u1' },
        ])).toEqual(['app', 'app-access-lost']);
    });

    it('keeps the editor open when the access check fails while it is open', () => {
        expect(run([
            { status: 'ready', path: '/builder/p1', uid: 'u1' },
            { status: 'error', path: '/builder/p1', uid: 'u1' },
        ])).toEqual(['app', 'app-access-error']);
    });

    it('does not open an editor after being turned off on another page (I2)', () => {
        expect(run([
            { status: 'ready', path: '/banners', uid: 'u1' },
            { status: 'no-access', path: '/banners', uid: 'u1' },
            { status: 'no-access', path: '/builder/p2', uid: 'u1' },
        ])).toEqual(['app', 'no-access', 'no-access']);
    });

    it('does not open an editor after an account switch through loading (I2)', () => {
        expect(run([
            { status: 'ready', path: '/builder/p1', uid: 'u1' },
            { status: 'loading', path: '/builder/p1', uid: 'u2' },
            { status: 'no-access', path: '/builder/p1', uid: 'u2' },
        ])).toEqual(['app', 'loading', 'no-access']);
    });

    it('does not carry an open editor over to a different account (I2)', () => {
        expect(run([
            { status: 'ready', path: '/builder/p1', uid: 'u1' },
            { status: 'no-access', path: '/builder/p1', uid: 'u2' },
            { status: 'error', path: '/builder/p1', uid: 'u2' },
        ])).toEqual(['app', 'no-access', 'error']);
    });

    it('forgets the session on sign-out', () => {
        expect(run([
            { status: 'ready', path: '/builder/p1', uid: 'u1' },
            { status: 'signed-out', path: '/builder/p1', uid: null },
            { status: 'no-access', path: '/builder/p1', uid: 'u1' },
        ])).toEqual(['app', 'signed-out', 'no-access']);
    });
});

describe('messageButtons', () => {
    it('offers Retry and Sign out on the error page when signed in', () => {
        expect(messageButtons('error', true)).toEqual({ retry: true, signOut: true });
    });

    it('offers only Retry (a reload) on the error page with no account', () => {
        expect(messageButtons('error', false)).toEqual({ retry: true, signOut: false });
    });

    it('offers Sign out on wrong-domain and no-access, and nothing when misconfigured', () => {
        expect(messageButtons('wrong-domain', true)).toEqual({ retry: false, signOut: true });
        expect(messageButtons('no-access', true)).toEqual({ retry: false, signOut: true });
        expect(messageButtons('misconfigured', false)).toEqual({ retry: false, signOut: false });
        expect(messageButtons('direct-build', false)).toEqual({ retry: false, signOut: false });
        expect(messageButtons('db-setup', true)).toEqual({ retry: true, signOut: true });
    });
});

describe('ACCESS_TEXT', () => {
    it('uses the agreed wording', () => {
        expect(ACCESS_TEXT['wrong-domain']).toBe('Sign in with your MedTrix (@medtrixhealthcare.com) account.');
        expect(ACCESS_TEXT['no-access']).toBe("You don't have access. Ask the owner.");
        expect(ACCESS_TEXT.error).toBe('Could not check your access.');
        expect(ACCESS_TEXT.misconfigured).toBe(
            'Banner Studio is not set up: Firebase settings are missing from this build.',
        );
        expect(ACCESS_TEXT['db-setup']).toBe(
            "The database isn't set up for sign-in yet. The Owner needs to update the Firestore rules (see the release guide).",
        );
        expect(ACCESS_TEXT['direct-build']).toBe("This version runs only on the Owner's computer.");
        expect(ACCESS_TEXT.accessLost).toBe('Your access was turned off. Your latest changes may not be saved.');
        expect(ACCESS_TEXT.accessError).toBe('Could not check your access. Your latest changes may not be saved.');
    });
});
