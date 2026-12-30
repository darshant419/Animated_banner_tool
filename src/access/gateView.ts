import { matchPath } from '../router/hashRouter';
import type { AccessStatus } from './accessStore';

export type GateView = 'app' | 'app-access-lost' | 'app-access-error' | Exclude<AccessStatus, 'ready'>;

/** Text shown by the gate's message pages and the bars over an open editor. */
export const ACCESS_TEXT = {
    'wrong-domain': 'Sign in with your MedTrix (@medtrixhealthcare.com) account.',
    'no-access': "You don't have access. Ask the owner.",
    error: 'Could not check your access.',
    misconfigured: 'Banner Studio is not set up: Firebase settings are missing from this build.',
    'db-setup': "The database isn't set up for sign-in yet. The Owner needs to update the Firestore rules (see the release guide).",
    'direct-build': "This version runs only on the Owner's computer.",
    accessLost: 'Your access was turned off. Your latest changes may not be saved.',
    accessError: 'Could not check your access. Your latest changes may not be saved.',
} as const;

const isEditorPath = (path: string): boolean => matchPath(path, '/builder/:id') !== null;

/** Views in which the gate renders the routes (so an editor may be open). */
export const isAppView = (view: GateView): boolean =>
    view === 'app' || view === 'app-access-lost' || view === 'app-access-error';

/**
 * Which screen the access gate shows. An editor that is open while access is
 * turned off (Review Focus 3) or can no longer be checked stays open under a
 * notice, so unsaved work is not torn down; every other page gives way at once.
 * `editorOpen` must mean the routes are mounted right now for this account:
 * use `gateStep` to track it.
 */
export function gateView(status: AccessStatus, path: string, editorOpen: boolean): GateView {
    if (status === 'ready') return 'app';
    if (editorOpen && isEditorPath(path)) {
        if (status === 'no-access') return 'app-access-lost';
        if (status === 'error') return 'app-access-error';
    }
    return status;
}

/**
 * One render of the gate. `wasReady` stays true only while the routes stay
 * mounted for the same account: it resets as soon as the gate shows anything
 * else (the routes, and any editor, are then unmounted) and when the account
 * changes, so the editor exception never mounts an editor that was not open.
 */
export function gateStep(
    prevWasReady: boolean,
    prevUid: string | null,
    status: AccessStatus,
    path: string,
    uid: string | null,
): { view: GateView; wasReady: boolean } {
    const carried = prevWasReady && prevUid === uid;
    const view = gateView(status, path, carried);
    return { view, wasReady: isAppView(view) };
}

/** Gate states shown as a full-page message (all but loading, sign-in and the app). */
export type MessageView = 'wrong-domain' | 'no-access' | 'error' | 'db-setup' | 'misconfigured' | 'direct-build';

/**
 * Buttons on a message page. Retry is offered for errors (it re-reads the
 * record, or reloads when there is no account); Sign out needs an account.
 */
export function messageButtons(
    view: MessageView,
    hasAccount: boolean,
): { retry: boolean; signOut: boolean } {
    if (view === 'misconfigured' || view === 'direct-build') return { retry: false, signOut: false };
    return { retry: view === 'error' || view === 'db-setup', signOut: hasAccount };
}
