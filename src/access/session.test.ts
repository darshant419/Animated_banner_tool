import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Snap = {
    exists: () => boolean;
    data: () => Record<string, unknown> | undefined;
    metadata: { fromCache: boolean; hasPendingWrites: boolean };
};
type Listener = { ref: string; options: unknown; next: (snap: Snap) => void; error: (err: { code: string }) => void; unsub: ReturnType<typeof vi.fn> };

const h = vi.hoisted(() => ({
    configured: true,
    listeners: [] as Listener[],
    setDoc: vi.fn(),
    getDoc: vi.fn(),
    getDb: vi.fn(),
    pmLogin: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
    isFirebaseConfigured: () => h.configured,
    getDb: h.getDb,
    db: {},
}));

vi.mock('../services/pmAuth', () => ({ pmLogin: h.pmLogin }));

const sh = vi.hoisted(() => ({
    waitForPendingSaves: vi.fn(),
    clearSaveFailure: vi.fn(),
    reset: vi.fn(),
    clearLayerClipboard: vi.fn(),
    navigate: vi.fn(),
}));

vi.mock('../services/pendingSaves', () => ({
    waitForPendingSaves: sh.waitForPendingSaves,
    clearSaveFailure: sh.clearSaveFailure,
}));
vi.mock('../store/designStore', () => ({ useDesignStore: { getState: () => ({ reset: sh.reset }) } }));
vi.mock('../utils/layerClipboard', () => ({ clearLayerClipboard: sh.clearLayerClipboard }));
vi.mock('../router/hashRouter', () => ({ navigate: sh.navigate }));

vi.mock('firebase/firestore', () => ({
    doc: vi.fn((_db: unknown, collection: string, id: string) => `${collection}/${id}`),
    onSnapshot: vi.fn((ref: string, options: unknown, next: Listener['next'], error: Listener['error']) => {
        const unsub = vi.fn();
        h.listeners.push({ ref, options, next, error, unsub });
        return unsub;
    }),
    setDoc: h.setDoc,
    getDoc: h.getDoc,
    serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

const ASHA = 'asha.r@medtrixhealthcare.com';
const OWNER = 'darshan.t@medtrixhealthcare.com';
const KEY = 'bannerStudio.session';

const snap = (data: Record<string, unknown> | null, fromCache = false, hasPendingWrites = false): Snap => ({
    exists: () => data !== null,
    data: () => data ?? undefined,
    metadata: { fromCache, hasPendingWrites },
});

const record = (overrides: Record<string, unknown> = {}) => ({
    name: 'Asha R',
    email: ASHA,
    role: 'user',
    active: true,
    ...overrides,
});

class MemoryStorage {
    values = new Map<string, string>();
    getItem(k: string) {
        return this.values.has(k) ? this.values.get(k)! : null;
    }
    setItem(k: string, v: string) {
        this.values.set(k, v);
    }
    removeItem(k: string) {
        this.values.delete(k);
    }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let storage: MemoryStorage;
let stopSession: (() => void) | null = null;

const load = async (stored?: unknown) => {
    if (stored !== undefined) storage.setItem(KEY, typeof stored === 'string' ? stored : JSON.stringify(stored));
    const session = await import('./session');
    const { useAccessStore } = await import('./accessStore');
    const stop = session.startSession(storage);
    stopSession = stop;
    return { session, status: () => useAccessStore.getState().status, state: () => useAccessStore.getState() };
};

const last = () => h.listeners[h.listeners.length - 1];

beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    h.configured = true;
    h.listeners = [];
    h.getDb.mockReturnValue({});
    h.setDoc.mockResolvedValue(undefined);
    h.getDoc.mockResolvedValue(snap(null));
    h.pmLogin.mockResolvedValue({ ok: true, name: null });
    sh.waitForPendingSaves.mockResolvedValue(true);
    storage = new MemoryStorage();
});

afterEach(() => {
    stopSession?.();
    stopSession = null;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('startSession', () => {
    it('acts as the local Owner when Firebase is not configured', async () => {
        h.configured = false;
        const { state } = await load();
        expect(state().status).toBe('ready');
        expect(state().localMode).toBe(true);
        expect(h.listeners).toHaveLength(0);
    });

    it('acts as the Owner with no sign-in and no listener in the direct version', async () => {
        vi.stubEnv('VITE_ACCESS_MODE', 'direct');
        const { state } = await load();
        expect(state().status).toBe('ready');
        expect(state().direct).toBe(true);
        expect(state().member?.email).toBe(OWNER);
        expect(h.listeners).toHaveLength(0);
    });

    it('is signed-out with nothing stored, with no listener', async () => {
        const { status } = await load();
        expect(status()).toBe('signed-out');
        expect(h.listeners).toHaveLength(0);
    });

    it('follows the stored person\'s member record', async () => {
        const { status, state } = await load({ email: ASHA, name: 'Asha R' });
        expect(status()).toBe('loading');
        expect(last().ref).toBe(`members/${ASHA}`);
        expect(state().account).toEqual({ uid: ASHA, email: ASHA, name: 'Asha R' });
    });

    it('treats a corrupt stored value as signed out and removes it (Review Focus 3)', async () => {
        const { status } = await load('{not json');
        expect(status()).toBe('signed-out');
        expect(storage.getItem(KEY)).toBeNull();
    });

    it('treats a stored value without an email as signed out and removes it', async () => {
        const { status } = await load({ name: 'X' });
        expect(status()).toBe('signed-out');
        expect(storage.getItem(KEY)).toBeNull();
    });

    it('is wrong-domain for a stored non-MedTrix email, with no listener (Review Focus 3)', async () => {
        const { status } = await load({ email: 'a@gmail.com', name: 'A' });
        expect(status()).toBe('wrong-domain');
        expect(h.listeners).toHaveLength(0);
    });

    it('creates a missing record as an active User on a server answer', async () => {
        await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(null));
        expect(h.setDoc).toHaveBeenCalledWith(`members/${ASHA}`, {
            name: 'Asha R',
            email: ASHA,
            role: 'user',
            active: true,
            createdAt: 'server-timestamp',
            updatedAt: 'server-timestamp',
            updatedBy: ASHA,
        });
    });

    it('creates the Owner\'s missing record as owner', async () => {
        await load({ email: OWNER, name: 'Darshan T' });
        last().next(snap(null));
        expect(h.setDoc.mock.calls[0][1]).toMatchObject({ role: 'owner', active: true, email: OWNER });
    });

    it('is ready once the record arrives', async () => {
        const { status, state } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(record()));
        expect(status()).toBe('ready');
        expect(state().member).toMatchObject({ uid: ASHA, role: 'user', name: 'Asha R' });
    });

    it('keeps the Owner an active owner whatever the record says', async () => {
        const { status, state } = await load({ email: OWNER, name: 'Darshan T' });
        last().next(snap(record({ email: OWNER, role: 'user', active: false })));
        expect(status()).toBe('ready');
        expect(state().member?.role).toBe('owner');
    });

    it('is no-access when the record is turned off', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(record({ active: false })));
        expect(status()).toBe('no-access');
    });

    it('is no-access when a seen record is deleted, without recreating it', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(record()));
        last().next(snap(null));
        expect(status()).toBe('no-access');
        expect(h.setDoc).not.toHaveBeenCalled();
    });

    it('is error with no create when the miss comes only from the offline cache', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(null, true));
        expect(status()).toBe('error');
        expect(h.setDoc).not.toHaveBeenCalled();
    });

    it('ignores its own pending create echo', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(null));
        last().next(snap(record(), false, true));
        expect(status()).toBe('loading');
    });

    it('is db-setup when the database refuses to read the record (Review Focus 4)', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().error({ code: 'permission-denied' });
        expect(status()).toBe('db-setup');
    });

    it('is db-setup when the database refuses the create (Review Focus 4)', async () => {
        h.setDoc.mockRejectedValue({ code: 'permission-denied' });
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(null));
        await flush();
        expect(status()).toBe('db-setup');
    });

    it('is error for any other listener failure', async () => {
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().error({ code: 'unavailable' });
        expect(status()).toBe('error');
    });

    it('is error when the create fails for another reason and the record is still missing', async () => {
        h.setDoc.mockRejectedValue({ code: 'unavailable' });
        const { status } = await load({ email: ASHA, name: 'Asha R' });
        last().next(snap(null));
        await flush();
        expect(status()).toBe('error');
    });

    it('stops the member listener when the session stops', async () => {
        await load({ email: ASHA, name: 'Asha R' });
        const listener = last();
        stopSession?.();
        stopSession = null;
        expect(listener.unsub).toHaveBeenCalled();
    });
});

describe('signIn', () => {
    it('asks for both fields without calling the PM tool', async () => {
        const { session } = await load();
        expect(await session.signIn('', 'x')).toEqual({ error: 'Enter your email and password.' });
        expect(await session.signIn('a@medtrixhealthcare.com', '')).toEqual({ error: 'Enter your email and password.' });
        expect(h.pmLogin).not.toHaveBeenCalled();
    });

    it('refuses a non-MedTrix email without calling the PM tool', async () => {
        const { session } = await load();
        expect(await session.signIn('a@gmail.com', 'x')).toEqual({ error: 'Use your MedTrix email (@medtrixhealthcare.com).' });
        expect(h.pmLogin).not.toHaveBeenCalled();
    });

    it('trims and lowercases the email, remembers the person and follows their record (Review Focus 1)', async () => {
        const { session, state } = await load();
        const result = await session.signIn('  Asha.R@MedTrixHealthcare.com ', 'pw');
        expect(result).toEqual({ error: null });
        expect(h.pmLogin).toHaveBeenCalledWith(ASHA, 'pw');
        expect(JSON.parse(storage.getItem(KEY)!)).toEqual({ email: ASHA, name: 'Asha R' });
        expect(last().ref).toBe(`members/${ASHA}`);
        expect(state().status).toBe('loading');
    });

    it('uses the name the PM tool sends', async () => {
        h.pmLogin.mockResolvedValue({ ok: true, name: 'Asha Rao' });
        const { session } = await load();
        await session.signIn(ASHA, 'pw');
        expect(JSON.parse(storage.getItem(KEY)!).name).toBe('Asha Rao');
    });

    it('never stores the password', async () => {
        const { session } = await load();
        await session.signIn(ASHA, 'secret-pw-123');
        expect(storage.getItem(KEY)).not.toContain('secret-pw-123');
    });

    it.each([
        ['wrong-credentials', 'Wrong email or password.'],
        ['unreachable', "Couldn't reach the PM tool. Check your connection, or ask the PM team to allow this web address."],
        ['failed', 'Sign-in failed. Try again.'],
    ])('shows the message for %s and stays signed out', async (reason, message) => {
        h.pmLogin.mockResolvedValue({ ok: false, reason });
        const { session, status } = await load();
        expect(await session.signIn(ASHA, 'pw')).toEqual({ error: message });
        expect(storage.getItem(KEY)).toBeNull();
        expect(status()).toBe('signed-out');
    });
});

describe('retryAccess', () => {
    it('follows the record again for the signed-in person', async () => {
        const { session } = await load({ email: ASHA, name: 'Asha R' });
        const first = last();
        first.error({ code: 'unavailable' });
        session.retryAccess();
        expect(first.unsub).toHaveBeenCalled();
        expect(h.listeners).toHaveLength(2);
        expect(last().ref).toBe(`members/${ASHA}`);
    });

    it('does nothing when nobody is signed in', async () => {
        const { session, status } = await load();
        session.retryAccess();
        expect(h.listeners).toHaveLength(0);
        expect(status()).toBe('signed-out');
    });
});

describe('signOutNow', () => {
    it('forgets the person, stops the listener and shows the sign-in page', async () => {
        const { session, status } = await load({ email: ASHA, name: 'Asha R' });
        const listener = last();
        last().next(snap(record()));
        expect(await session.signOutNow()).toBe(true);
        expect(storage.getItem(KEY)).toBeNull();
        expect(listener.unsub).toHaveBeenCalled();
        expect(status()).toBe('signed-out');
    });

    it('ignores a late snapshot from the stopped listener', async () => {
        const { session, status } = await load({ email: ASHA, name: 'Asha R' });
        const listener = last();
        await session.signOutNow();
        listener.next(snap(record()));
        expect(status()).toBe('signed-out');
    });
});

describe('signOutSafely', () => {
    it('signs out without asking when the saves succeed, then clears the editor, clipboard and route', async () => {
        const { session, status } = await load({ email: ASHA, name: 'Asha R' });
        const confirm = vi.fn(() => true);
        expect(await session.signOutSafely(confirm)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
        expect(status()).toBe('signed-out');
        expect(sh.clearSaveFailure).toHaveBeenCalled();
        expect(sh.reset).toHaveBeenCalled();
        expect(sh.clearLayerClipboard).toHaveBeenCalled();
        expect(sh.navigate).toHaveBeenCalledWith('/');
    });

    it('stays signed in and returns false when saves fail and the person declines', async () => {
        sh.waitForPendingSaves.mockResolvedValue(false);
        const { session } = await load({ email: ASHA, name: 'Asha R' });
        const confirm = vi.fn(() => false);
        expect(await session.signOutSafely(confirm)).toBe(false);
        expect(confirm).toHaveBeenCalled();
        expect(storage.getItem(KEY)).not.toBeNull();
        expect(sh.reset).not.toHaveBeenCalled();
    });

    it('signs out when saves fail and the person confirms', async () => {
        sh.waitForPendingSaves.mockResolvedValue(false);
        const { session } = await load({ email: ASHA, name: 'Asha R' });
        expect(await session.signOutSafely(() => true)).toBe(true);
        expect(storage.getItem(KEY)).toBeNull();
    });
});
