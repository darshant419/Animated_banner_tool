import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, initializeFirestore, type Firestore, type FirestoreSettings } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';

const cleanEnv = (val?: string) => {
    if (!val) return '';
    return val.trim().replace(/^["']|["',]+$/g, '').trim();
};

const firebaseConfig = {
    apiKey: cleanEnv(import.meta.env.VITE_FIREBASE_API_KEY),
    authDomain: cleanEnv(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: cleanEnv(import.meta.env.VITE_FIREBASE_PROJECT_ID),
    storageBucket: cleanEnv(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: cleanEnv(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: cleanEnv(import.meta.env.VITE_FIREBASE_APP_ID),
};

export const isFirebaseConfigured = (): boolean => {
    return Boolean(
        firebaseConfig.apiKey &&
        firebaseConfig.projectId &&
        firebaseConfig.storageBucket &&
        firebaseConfig.apiKey !== 'your_api_key_here'
    );
};

let app: FirebaseApp | null = null;
let db: Firestore | null = null;
let storage: FirebaseStorage | null = null;

/**
 * Firestore's browser build turns on `useFetchStreams` by default, so its
 * WebChannel transport (even in long-polling mode) runs on fetch(). Each time a
 * listen stream is closed (a listener unsubscribing on page change, an idle
 * tab, the preview window closing, React StrictMode double-mounting in dev) it
 * aborts that fetch and logs "Error processing response text: AbortError:
 * signal is aborted without reason" / "Fetch request failed: AbortError" from
 * webchannel_blob_es2018.js. Harmless, but noisy and alarming.
 *
 * Long-polling over real XHR closes quietly and also works better behind
 * proxies / VPNs, so force long-polling AND switch fetch streams off.
 * `useFetchStreams` is an internal setting the SDK still honours (it is merged
 * over its default `true`), hence the widened type.
 */
const FIRESTORE_SETTINGS: FirestoreSettings & { useFetchStreams?: boolean } = {
    experimentalForceLongPolling: true,
    useFetchStreams: false,
};

const createFirestore = (firebaseApp: FirebaseApp): Firestore => {
    try {
        return initializeFirestore(firebaseApp, FIRESTORE_SETTINGS);
    } catch {
        // Already initialized (e.g. after a Vite hot reload) — reuse it.
        return getFirestore(firebaseApp);
    }
};

let firebaseInitAttempted = false;

/** Lazily initializes Firebase on first use. Prevents the web channel transport
 *  from being established at module load time (which can surface AbortError
 *  from webchannel_blob_es2018.js when Firebase config is partially invalid). */
export const initFirebase = (): boolean => {
    if (firebaseInitAttempted) return isFirebaseConfigured() && app !== null;
    firebaseInitAttempted = true;

    if (!isFirebaseConfigured()) {
        console.info('Firebase environment variables not set or incomplete. Running in fallback/local mode.');
        return false;
    }

    try {
        app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
        db = createFirestore(app);
        storage = getStorage(app);
        return true;
    } catch (err) {
        console.error('Failed to initialize Firebase:', err);
        app = null;
        db = null;
        storage = null;
        return false;
    }
};

/** Ensures Firebase is initialized before use. Returns the Firestore instance or null. */
export const getDb = (): Firestore | null => {
    if (!db) initFirebase();
    return db;
};

/** Returns the Firebase Storage instance or null. */
export const getStorageInstance = (): FirebaseStorage | null => {
    if (!storage) initFirebase();
    return storage;
};

// Export the app reference (may be null until initFirebase is called)
export { app, db, storage };
