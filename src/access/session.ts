import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type DocumentSnapshot } from 'firebase/firestore';
import { getDb, isFirebaseConfigured } from '../services/firebase';
import { isPermissionDenied } from '../services/firebaseErrors';
import { pmLogin } from '../services/pmAuth';
import { clearSaveFailure, waitForPendingSaves } from '../services/pendingSaves';
import { useDesignStore } from '../store/designStore';
import { clearLayerClipboard } from '../utils/layerClipboard';
import { navigate } from '../router/hashRouter';
import { displayNameFor, memberFromDoc } from '../services/memberService';
import { isMedtrixEmail, type Member } from './permissions';
import { isOwnerEmail, withOwnerRule } from './owner';
import { accessMode, resolveAccess, useAccessStore, type Account } from './accessStore';

export const SIGN_IN_TEXT = {
    missing: 'Enter your email and password.',
    notMedtrix: 'Use your MedTrix email (@medtrixhealthcare.com).',
    wrongCredentials: 'Wrong email or password.',
    unreachable: "Couldn't reach the PM tool. Check your connection, or ask the PM team to allow this web address.",
    failed: 'Sign-in failed. Try again.',
} as const;

/** Where the signed-in person is remembered on this browser. Never holds a password or token. */
export interface SessionStorageLike {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export const SESSION_KEY = 'bannerStudio.session';

const MEMBERS = 'members';

interface SessionFacts {
    configured: boolean;
    started: boolean;
    account: Account | null;
    memberLoaded: boolean;
    member: Member | null;
    error: boolean;
    dbSetup: boolean;
}

const freshFacts = (): SessionFacts => ({
    configured: true,
    started: false,
    account: null,
    memberLoaded: false,
    member: null,
    error: false,
    dbSetup: false,
});

let facts: SessionFacts = freshFacts();
let storage: SessionStorageLike = memoryStorage();
let stopMember: (() => void) | null = null;
/** Bumped whenever the member subscription changes; late callbacks from an older one are ignored. */
let generation = 0;
/** This subscription's one attempt to create the record. */
let createState: 'none' | 'pending' | 'done' | 'failed' = 'none';
/** Whether a server-confirmed snapshot of this subscription has shown the record. */
let recordSeen = false;

function memoryStorage(): SessionStorageLike {
    const values = new Map<string, string>();
    return {
        getItem: (k) => values.get(k) ?? null,
        setItem: (k, v) => void values.set(k, v),
        removeItem: (k) => void values.delete(k),
    };
}

function browserStorage(): SessionStorageLike {
    try {
        if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch {
        // Storage blocked (privacy settings): remember the person for this page only.
    }
    return memoryStorage();
}

const publish = (): void => {
    useAccessStore.setState(resolveAccess({ ...facts, mode: accessMode(), production: import.meta.env.PROD }));
};

const accountFor = (email: string, name: string): Account => {
    const clean = email.trim().toLowerCase();
    return { uid: clean, email: clean, name: displayNameFor({ displayName: name, email: clean }) };
};

/** The person remembered on this browser; a corrupt value is removed (Review Focus 3). */
const readStored = (): Account | null => {
    let raw: string | null = null;
    try {
        raw = storage.getItem(SESSION_KEY);
    } catch {
        return null;
    }
    if (!raw) return null;
    try {
        const value = JSON.parse(raw) as { email?: unknown; name?: unknown };
        if (typeof value?.email === 'string' && value.email.trim()) {
            return accountFor(value.email, typeof value.name === 'string' ? value.name : '');
        }
    } catch {
        // fall through: not JSON
    }
    forget();
    return null;
};

const remember = (account: Account): void => {
    try {
        storage.setItem(SESSION_KEY, JSON.stringify({ email: account.email, name: account.name }));
    } catch {
        // Storage full or blocked: the person stays signed in until the page closes.
    }
};

function forget(): void {
    try {
        storage.removeItem(SESSION_KEY);
    } catch {
        // nothing to remove
    }
}

const stopMemberListener = (): void => {
    generation += 1;
    stopMember?.();
    stopMember = null;
    createState = 'none';
    recordSeen = false;
};

const applyRecord = (email: string, snap: DocumentSnapshot): void => {
    const member = memberFromDoc(email, snap.data());
    facts.member = member ? withOwnerRule(member) : null;
    facts.memberLoaded = true;
    facts.error = false;
};

const failWith = (err: unknown): void => {
    if (isPermissionDenied(err)) facts.dbSetup = true;
    else facts.error = true;
};

/**
 * First sign-in: create the person's record as an active User (the Owner as
 * owner). A refusal may mean another tab created it a moment earlier, so read
 * it again before calling it an error.
 */
const createMember = (account: Account, gen: number): void => {
    const db = getDb();
    if (!db) {
        createState = 'failed';
        facts.error = true;
        publish();
        return;
    }
    createState = 'pending';
    facts.error = false;
    const ref = doc(db, MEMBERS, account.uid);
    setDoc(ref, {
        name: account.name,
        email: account.email,
        role: isOwnerEmail(account.email) ? 'owner' : 'user',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedBy: account.uid,
    })
        .then(() => {
            // The listener's server-confirmed snapshot, not this, makes the status ready.
            if (gen === generation) createState = 'done';
        })
        .catch(async (err: unknown) => {
            if (gen !== generation) return;
            createState = 'failed';
            if (isPermissionDenied(err)) {
                facts.dbSetup = true;
                publish();
                return;
            }
            try {
                const again = await getDoc(ref);
                if (gen !== generation) return;
                if (again.exists()) applyRecord(account.uid, again);
                else facts.error = true;
            } catch (readErr) {
                if (gen !== generation) return;
                failWith(readErr);
            }
            publish();
        });
};

const subscribeMember = (account: Account): void => {
    stopMemberListener();
    facts.memberLoaded = false;
    facts.member = null;
    facts.error = false;
    facts.dbSetup = false;
    const db = getDb();
    if (!db) {
        facts.error = true;
        publish();
        return;
    }
    const gen = generation;
    stopMember = onSnapshot(
        doc(db, MEMBERS, account.uid),
        { includeMetadataChanges: true },
        (snap) => {
            if (gen !== generation) return;
            // Our own create's local echo is ignored: only what the server holds counts.
            if (snap.metadata?.hasPendingWrites) return;
            if (snap.exists()) {
                recordSeen = true;
                applyRecord(account.uid, snap);
            } else if (snap.metadata?.fromCache) {
                // Offline: the record may well exist. Never create or deny on a guess.
                facts.error = true;
            } else if (recordSeen || createState === 'done') {
                // The server held the record and it has since been deleted.
                facts.memberLoaded = true;
                facts.member = null;
                facts.error = false;
            } else if (createState === 'none') {
                createMember(account, gen);
            }
            publish();
        },
        (err) => {
            if (gen !== generation) return;
            failWith(err);
            publish();
        },
    );
    publish();
};

/** Shows the signed-in person, or the sign-in page, and follows their record. */
const follow = (account: Account | null): void => {
    stopMemberListener();
    facts.account = account;
    facts.memberLoaded = false;
    facts.member = null;
    facts.error = false;
    facts.dbSetup = false;
    if (account && isMedtrixEmail(account.email)) {
        subscribeMember(account);
        return;
    }
    publish();
};

/**
 * Starts the session: reads the person remembered on this browser (none in the
 * direct version) and follows their member record, publishing the result to
 * the access store. Returns a function that stops the record listener.
 */
export function startSession(store?: SessionStorageLike | null): () => void {
    stopMemberListener();
    facts = freshFacts();
    storage = store ?? browserStorage();

    if (!isFirebaseConfigured()) {
        facts.configured = false;
        publish();
        return stopMemberListener;
    }
    facts.started = true;
    if (accessMode() === 'direct') {
        publish();
        return stopMemberListener;
    }
    follow(readStored());
    return stopMemberListener;
}

/** Checks the email and password with the PM tool. Returns the message to show, or null. */
export async function signIn(email: string, password: string): Promise<{ error: string | null }> {
    const clean = email.trim().toLowerCase();
    if (!clean || !password) return { error: SIGN_IN_TEXT.missing };
    if (!isMedtrixEmail(clean)) return { error: SIGN_IN_TEXT.notMedtrix };

    const result = await pmLogin(clean, password);
    if (!result.ok) {
        if (result.reason === 'wrong-credentials') return { error: SIGN_IN_TEXT.wrongCredentials };
        if (result.reason === 'unreachable') return { error: SIGN_IN_TEXT.unreachable };
        return { error: SIGN_IN_TEXT.failed };
    }

    const account = accountFor(clean, result.name ?? '');
    remember(account);
    follow(account);
    return { error: null };
}

/** Reads the member record again after a failed check. */
export function retryAccess(): void {
    const { account } = facts;
    if (!facts.configured || !account || !isMedtrixEmail(account.email)) return;
    subscribeMember(account);
}

/** Signs out at once, without waiting for saves: forgets the person on this browser. */
export async function signOutNow(): Promise<boolean> {
    forget();
    follow(null);
    return true;
}

const SAVE_WAIT_MS = 10000;

/** The question asked when saves did not finish before sign-out. */
export const confirmSignOutAnyway = (): boolean =>
    typeof window !== 'undefined' && window.confirm('Some changes are not saved. Sign out anyway?');

/**
 * Waits for pending saves, asks before dropping unsaved changes, then signs out
 * and clears the editor, the layer clipboard and the route so the next person
 * on this browser sees nothing of the last one's work. False when the person
 * stayed signed in.
 */
export async function signOutSafely(confirmLoss: () => boolean): Promise<boolean> {
    const saved = await waitForPendingSaves(SAVE_WAIT_MS);
    if (!saved && !confirmLoss()) return false;
    if (!(await signOutNow())) return false;
    // The last person's failed save must not warn the next person on this tab.
    clearSaveFailure();
    useDesignStore.getState().reset();
    clearLayerClipboard();
    navigate('/');
    return true;
}
