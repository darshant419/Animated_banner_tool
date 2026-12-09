import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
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
 * Firestore's default streaming transport uses fetch(); every time a listener
 * is torn down (panel unmount, idle tab, React StrictMode double-mount in dev)
 * it aborts that fetch and logs "Fetch request failed: AbortError" from
 * webchannel_blob_es2018.js. It's harmless but noisy. Long-polling uses XHR
 * instead, which closes quietly and also works better behind proxies/VPNs.
 */
const createFirestore = (firebaseApp: FirebaseApp): Firestore => {
    try {
        return initializeFirestore(firebaseApp, { experimentalForceLongPolling: true });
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
