import {
    collection,
    doc,
    setDoc,
    deleteDoc,
    getDocs,
    onSnapshot,
    query,
    orderBy,
    serverTimestamp,
    type DocumentData,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { uploadMediaAsset, deleteMediaAsset } from './storageService';
import { listProjects } from './projectService';

export interface FirebaseAsset {
    id: string;
    name: string;
    downloadUrl: string;
    storagePath: string;
    type: string;
    size: number;
    dimensions?: { width: number; height: number };
    /** Banner (project) the asset was uploaded for, when uploaded from the editor. */
    projectId?: string;
    createdAt: number;
}

const LOCAL_STORAGE_KEY = 'banner_tool_uploaded_assets';

/** Fired after a banner's own (project-wise) asset list changed. */
const PROJECT_ASSETS_EVENT = 'project-assets-updated';

const notifyProjectAssetsChanged = () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(PROJECT_ASSETS_EVENT));
};

const assetFromDoc = (id: string, data: DocumentData): FirebaseAsset => ({
    id,
    name: data.name,
    downloadUrl: data.downloadUrl,
    storagePath: data.storagePath,
    type: data.type,
    size: data.size,
    dimensions: data.dimensions,
    projectId: data.projectId,
    createdAt: data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt || Date.now()),
});

/**
 * Real-time listener for uploaded assets.
 *
 * When `projectId` is provided, listens to the project's asset subcollection
 * `projects/{projectId}/assets` so only that banner's assets are returned.
 * Otherwise listens to the general `assets` library collection.
 */
export function subscribeToAssets(
    callback: (assets: FirebaseAsset[]) => void,
    projectId?: string
): () => void {
    if (!isFirebaseConfigured() || !db) {
        // Fallback to localStorage
        const loadLocal = () => {
            try {
                const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
                const all = stored ? JSON.parse(stored) : [];
                // A banner's panel lists only that banner's uploads.
                const list = projectId ? all.filter((item: { projectId?: string }) => item.projectId === projectId) : all;
                callback(
                    list.map((item: any) => ({
                        id: item.id,
                        name: item.name,
                        downloadUrl: item.dataUrl || item.downloadUrl,
                        storagePath: item.storagePath || `local/${item.id}`,
                        type: item.type,
                        size: item.size || 0,
                        projectId: item.projectId,
                        createdAt: item.addedAt || item.createdAt || Date.now(),
                    }))
                );
            } catch (err) {
                console.warn('Failed to load local assets:', err);
                callback([]);
            }
        };

        loadLocal();
        const handleStorageChange = () => loadLocal();
        window.addEventListener('storage', handleStorageChange);
        window.addEventListener('local-assets-updated', handleStorageChange);

        return () => {
            window.removeEventListener('storage', handleStorageChange);
            window.removeEventListener('local-assets-updated', handleStorageChange);
        };
    }

    const assetsCol = projectId
        ? collection(db, `projects/${projectId}/assets`)
        : collection(db, 'assets');
    const q = query(assetsCol, orderBy('createdAt', 'desc'));

    return onSnapshot(
        q,
        (snapshot) => {
            callback(snapshot.docs.map((d) => assetFromDoc(d.id, d.data())));
        },
        (error) => {
            console.error('Firestore assets subscription error:', error);
        }
    );
}

/**
 * Every uploaded asset: the general library plus each banner's own folder
 * (`projects/{id}/assets`), newest first, each tagged with its banner id.
 * Used by the image library and the dashboard.
 */
export function subscribeToAllAssets(callback: (assets: FirebaseAsset[]) => void): () => void {
    // Local mode keeps every upload in one list, already tagged with projectId.
    if (!isFirebaseConfigured() || !db) return subscribeToAssets(callback);
    const firestore = db;

    let general: FirebaseAsset[] = [];
    let perProject: FirebaseAsset[] = [];
    let stopped = false;
    let loadId = 0;

    const emit = () => {
        if (stopped) return;
        callback([...general, ...perProject].sort((a, b) => b.createdAt - a.createdAt));
    };

    const loadProjectAssets = async () => {
        const current = ++loadId;
        try {
            const projects = await listProjects();
            const lists = await Promise.all(
                projects.map((p) =>
                    getDocs(query(collection(firestore, `projects/${p.id}/assets`), orderBy('createdAt', 'desc')))
                        .then((snap) => snap.docs.map((d) => ({ ...assetFromDoc(d.id, d.data()), projectId: p.id })))
                        .catch((err) => {
                            console.warn(`Could not load images of banner ${p.id}:`, err);
                            return [] as FirebaseAsset[];
                        }),
                ),
            );
            if (current !== loadId) return;
            perProject = lists.flat();
            emit();
        } catch (err) {
            console.error('Failed to load banner images:', err);
        }
    };

    const unsubscribeGeneral = subscribeToAssets((list) => {
        general = list;
        emit();
    });
    void loadProjectAssets();
    const onProjectAssetsChanged = () => void loadProjectAssets();
    window.addEventListener(PROJECT_ASSETS_EVENT, onProjectAssetsChanged);

    return () => {
        stopped = true;
        unsubscribeGeneral();
        window.removeEventListener(PROJECT_ASSETS_EVENT, onProjectAssetsChanged);
    };
}

/**
 * Upload an asset file and persist its metadata in Firestore.
 *
 * When `projectId` is provided the file is stored under
 * `projects/{projectId}/assets/` in Storage and its metadata is written to the
 * `projects/{projectId}/assets` Firestore subcollection. Otherwise both go to
 * the general `assets` library.
 */
export async function uploadAndSaveAsset(
    file: File,
    onProgress?: (pct: number) => void,
    projectId?: string
): Promise<FirebaseAsset> {
    const { downloadUrl, storagePath } = await uploadMediaAsset(file, onProgress, projectId);
    const assetId = `asset_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

    const newAsset: FirebaseAsset = {
        id: assetId,
        name: file.name,
        downloadUrl,
        storagePath,
        type: file.type,
        size: file.size,
        ...(projectId ? { projectId } : {}),
        createdAt: Date.now(),
    };

    if (!isFirebaseConfigured() || !db) {
        // Save to localStorage
        try {
            const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
            const list = stored ? JSON.parse(stored) : [];
            list.unshift(newAsset);
            localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
            window.dispatchEvent(new Event('local-assets-updated'));
        } catch (e) {
            console.warn('Could not save to localStorage:', e);
        }
        return newAsset;
    }

    const assetRef = projectId
        ? doc(db, `projects/${projectId}/assets`, assetId)
        : doc(db, 'assets', assetId);
    await setDoc(assetRef, {
        ...newAsset,
        createdAt: serverTimestamp(),
    });
    if (projectId) notifyProjectAssetsChanged();

    return newAsset;
}

/**
 * Delete an asset from both Firestore and Firebase Storage.
 */
export async function deleteAsset(asset: FirebaseAsset): Promise<void> {
    if (asset.storagePath) {
        await deleteMediaAsset(asset.storagePath);
    }

    if (!isFirebaseConfigured() || !db) {
        try {
            const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
            if (stored) {
                const list = JSON.parse(stored).filter((a: any) => a.id !== asset.id);
                localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
                window.dispatchEvent(new Event('local-assets-updated'));
            }
        } catch (e) {
            console.warn('Could not delete from localStorage:', e);
        }
        return;
    }

    const assetRef = asset.projectId
        ? doc(db, `projects/${asset.projectId}/assets`, asset.id)
        : doc(db, 'assets', asset.id);
    await deleteDoc(assetRef);
    if (asset.projectId) notifyProjectAssetsChanged();
}

/**
 * Deletes several assets one after another (the local library is a single
 * localStorage list, so they must not race). One failure does not stop the
 * rest: the result says which ones were deleted and which failed.
 */
export async function deleteAssets(
    assets: FirebaseAsset[],
    onProgress?: (done: number, total: number) => void,
): Promise<{ deleted: FirebaseAsset[]; failed: FirebaseAsset[] }> {
    const deleted: FirebaseAsset[] = [];
    const failed: FirebaseAsset[] = [];
    for (const asset of assets) {
        try {
            await deleteAsset(asset);
            deleted.push(asset);
        } catch (err) {
            console.error(`Delete failed for ${asset.name}:`, err);
            failed.push(asset);
        }
        onProgress?.(deleted.length + failed.length, assets.length);
    }
    return { deleted, failed };
}
