import {
    collection,
    doc,
    setDoc,
    getDoc,
    getDocs,
    deleteDoc,
    query,
    orderBy,
    serverTimestamp,
    deleteField,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { currentActor, LOCAL_OWNER } from '../access/accessStore';
import { removeUndefinedValues } from './firestoreUtils';
import { AccessRefusedError } from './firebaseErrors';
import type { Artboard, DesignElement } from '../store/designStore';
import { isBrandType, normalizeClientName, type BrandType, type ProjectFolder } from './projectFolders';

export interface FirebaseProject {
    id: string;
    name: string;
    mode: 'emr' | 'animated';
    /** Client folder, e.g. "Orserdu" (see projectFolders). Unset = Unassigned. */
    client?: string;
    /** Branded / unbranded folder inside the client. Unset = Unassigned. */
    brandType?: BrandType;
    thumbnailUrl?: string;
    canvasWidth: number;
    canvasHeight: number;
    totalDuration: number;
    loop: boolean;
    canvasBackground: string;
    canvasBackgroundImage?: string;
    artboards: Artboard[];
    activeArtboardId?: string;
    elements: DesignElement[];
    /**
     * Banner-level click tag ("Use as click tag" + URL + target): the exported
     * banner declares the standard `clickTag` variable and the whole banner
     * becomes the click area. Ad platforms may override it at serve time.
     */
    useAsClickTag?: boolean;
    clickTagUrl?: string;
    clickTagTarget?: '_blank' | '_self';
    /** Image/video URLs used by the banner (kept so each banner page can show its assets). */
    imageUrls?: string[];
    /** Who created the banner and who saved it last. Banners made before these were added have none. */
    createdById?: string;
    createdByName?: string;
    updatedById?: string;
    updatedByName?: string;
    createdAt: number;
    updatedAt: number;
    version: number;
}

export type ProjectSummary = Pick<
    FirebaseProject,
    'id' | 'name' | 'mode' | 'client' | 'brandType' | 'thumbnailUrl' | 'canvasWidth' | 'canvasHeight' | 'updatedAt' | 'createdAt' | 'createdById' | 'createdByName'
>;

/** The folder fields of a stored project, cleaned up (bad values are dropped). */
const readFolder = (data: { client?: unknown; brandType?: unknown }): ProjectFolder => ({
    client: typeof data.client === 'string' && normalizeClientName(data.client) ? normalizeClientName(data.client) : undefined,
    brandType: isBrandType(data.brandType) ? data.brandType : undefined,
});

/** The creator fields of a stored project; anything that is not a string is dropped. */
const readCreator = (data: { createdById?: unknown; createdByName?: unknown }): Pick<FirebaseProject, 'createdById' | 'createdByName'> => ({
    ...(typeof data.createdById === 'string' ? { createdById: data.createdById } : {}),
    ...(typeof data.createdByName === 'string' ? { createdByName: data.createdByName } : {}),
});

/**
 * Who is writing. Firebase mode needs a person whose access is ready; local mode acts as the
 * local owner when the access store has no actor yet.
 */
function actorOrNull(): { id: string; name: string } | null {
    const actor = currentActor();
    if (actor) return actor;
    if (isFirebaseConfigured() && db) return null;
    return { id: LOCAL_OWNER.uid, name: LOCAL_OWNER.name };
}

/**
 * Throws a permission refusal (see isPermissionDenied) when nobody with access is signed in,
 * so auto-save stops instead of retrying a write that cannot succeed.
 */
function requireActor(): { id: string; name: string } {
    const actor = actorOrNull();
    if (!actor) throw new AccessRefusedError();
    return actor;
}

/** False while a banner write would be refused for lack of access (Firebase mode, no actor). */
export function canWriteProjects(): boolean {
    return actorOrNull() !== null;
}

const STAMP_KEYS = ['createdById', 'createdByName', 'updatedById', 'updatedByName'] as const;

const LOCAL_PROJECTS_KEY = 'banner_tool_saved_projects';

/**
 * Fetch all projects as lightweight summaries.
 */
export async function listProjects(): Promise<ProjectSummary[]> {
    if (!isFirebaseConfigured() || !db) {
        try {
            const stored = localStorage.getItem(LOCAL_PROJECTS_KEY);
            if (!stored) return [];
            const list: FirebaseProject[] = JSON.parse(stored);
            return list.map((p) => ({
                id: p.id,
                name: p.name,
                mode: p.mode,
                ...readFolder(p),
                ...readCreator(p),
                thumbnailUrl: p.thumbnailUrl,
                canvasWidth: p.canvasWidth,
                canvasHeight: p.canvasHeight,
                updatedAt: p.updatedAt || Date.now(),
                createdAt: p.createdAt || Date.now(),
            }));
        } catch (e) {
            console.warn('Failed to load local projects:', e);
            return [];
        }
    }

    // A failure rejects, so callers can show an error instead of an empty list.
    const projectsCol = collection(db, 'projects');
    const q = query(projectsCol, orderBy('updatedAt', 'desc'));
    const snapshot = await getDocs(q);

    return snapshot.docs.map((d) => {
        const data = d.data();
        return {
            id: d.id,
            name: data.name || 'Untitled Banner',
            mode: data.mode || 'animated',
            ...readFolder(data),
            ...readCreator(data),
            thumbnailUrl: data.thumbnailUrl,
            canvasWidth: data.canvasWidth || 300,
            canvasHeight: data.canvasHeight || 250,
            updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : (data.updatedAt || Date.now()),
            createdAt: data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt || Date.now()),
        };
    });
}

/**
 * Load a full project document by ID.
 */
export async function loadProject(id: string): Promise<FirebaseProject | null> {
    if (!isFirebaseConfigured() || !db) {
        try {
            const stored = localStorage.getItem(LOCAL_PROJECTS_KEY);
            if (!stored) return null;
            const list: FirebaseProject[] = JSON.parse(stored);
            return list.find((p) => p.id === id) || null;
        } catch (e) {
            console.warn('Failed to load local project:', e);
            return null;
        }
    }

    try {
        const projectRef = doc(db, 'projects', id);
        const snap = await getDoc(projectRef);
        if (!snap.exists()) return null;

        const data = snap.data();
        return {
            id: snap.id,
            name: data.name || 'Untitled Banner',
            mode: data.mode || 'animated',
            ...readFolder(data),
            ...readCreator(data),
            ...(typeof data.updatedById === 'string' ? { updatedById: data.updatedById } : {}),
            ...(typeof data.updatedByName === 'string' ? { updatedByName: data.updatedByName } : {}),
            thumbnailUrl: data.thumbnailUrl,
            canvasWidth: data.canvasWidth,
            canvasHeight: data.canvasHeight,
            totalDuration: data.totalDuration || 10,
            loop: data.loop ?? true,
            canvasBackground: data.canvasBackground || '#ffffff',
            canvasBackgroundImage: data.canvasBackgroundImage,
            artboards: data.artboards || [],
            activeArtboardId: data.activeArtboardId,
            elements: data.elements || [],
            useAsClickTag: data.useAsClickTag ?? false,
            clickTagUrl: data.clickTagUrl || '',
            clickTagTarget: data.clickTagTarget === '_self' ? '_self' : '_blank',
            imageUrls: data.imageUrls || [],
            createdAt: data.createdAt?.toMillis ? data.createdAt.toMillis() : (data.createdAt || Date.now()),
            updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : (data.updatedAt || Date.now()),
            version: data.version || 1,
        };
    } catch (err) {
        console.error('Failed to load project from Firestore:', err);
        throw err;
    }
}

/**
 * Save or update a project in Firestore.
 */
export async function saveProjectToFirestore(
    project: Omit<FirebaseProject, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; version?: number }
): Promise<string> {
    const projectId = project.id || `proj_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const now = Date.now();

    const actor = requireActor();

    // Creator fields are only ever set here, from the signed-in person, never taken from the payload
    // (a duplicate of someone else's banner is created by whoever duplicates it).
    const rest: Record<string, unknown> = { ...project };
    for (const key of STAMP_KEYS) delete rest[key];
    const cleanProject = removeUndefinedValues(rest);
    const updater = { updatedById: actor.id, updatedByName: actor.name };
    const creator = { createdById: actor.id, createdByName: actor.name };
    const payload = {
        ...cleanProject,
        ...updater,
        id: projectId,
        updatedAt: isFirebaseConfigured() && db ? serverTimestamp() : now,
        version: (project.version || 0) + 1,
    };

    if (!isFirebaseConfigured() || !db) {
        try {
            const stored = localStorage.getItem(LOCAL_PROJECTS_KEY);
            const list: FirebaseProject[] = stored ? JSON.parse(stored) : [];
            const index = list.findIndex((p) => p.id === projectId);
            const projectObj: FirebaseProject = {
                // Merge like Firestore does, so a save without a new thumbnail keeps the old one.
                ...(index >= 0 ? list[index] : {}),
                ...payload,
                ...(index >= 0 ? {} : creator),
                updatedAt: now,
                createdAt: index >= 0 ? list[index].createdAt : now,
            } as FirebaseProject;

            if (index >= 0) {
                list[index] = projectObj;
            } else {
                list.unshift(projectObj);
            }
            localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(list));
        } catch (e) {
            console.warn('Failed to save local project:', e);
        }
        return projectId;
    }

    try {
        const projectRef = doc(db, 'projects', projectId);
        const existing = await getDoc(projectRef);

        if (existing.exists()) {
            await setDoc(projectRef, payload, { merge: true });
        } else {
            await setDoc(projectRef, {
                ...payload,
                ...creator,
                createdAt: serverTimestamp(),
            });
        }
        return projectId;
    } catch (err) {
        console.error('Failed to save project to Firestore:', err);
        throw err;
    }
}

/**
 * Moves a project to another client / brand folder. Only the folder fields
 * change; the design and its version are untouched.
 */
export async function moveProjectToFolder(id: string, folder: ProjectFolder): Promise<void> {
    const actor = requireActor();
    const client = folder.client ? normalizeClientName(folder.client) : '';
    const brandType = isBrandType(folder.brandType) ? folder.brandType : undefined;

    if (!isFirebaseConfigured() || !db) {
        const stored = localStorage.getItem(LOCAL_PROJECTS_KEY);
        const list: FirebaseProject[] = stored ? JSON.parse(stored) : [];
        const index = list.findIndex((p) => p.id === id);
        if (index < 0) throw new Error('Project not found');
        const next: FirebaseProject = { ...list[index], updatedAt: Date.now() };
        next.updatedById = actor.id;
        next.updatedByName = actor.name;
        if (client) next.client = client; else delete next.client;
        if (brandType) next.brandType = brandType; else delete next.brandType;
        list[index] = next;
        localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(list));
        return;
    }

    const projectRef = doc(db, 'projects', id);
    await setDoc(
        projectRef,
        {
            client: client || deleteField(),
            brandType: brandType || deleteField(),
            updatedAt: serverTimestamp(),
            updatedById: actor.id,
            updatedByName: actor.name,
        },
        { merge: true },
    );
}

/**
 * Delete a project by ID.
 */
export async function deleteProject(id: string): Promise<void> {
    if (!isFirebaseConfigured() || !db) {
        try {
            const stored = localStorage.getItem(LOCAL_PROJECTS_KEY);
            if (stored) {
                const list: FirebaseProject[] = JSON.parse(stored).filter((p: FirebaseProject) => p.id !== id);
                localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(list));
            }
        } catch (e) {
            console.warn('Failed to delete local project:', e);
        }
        return;
    }

    try {
        const projectRef = doc(db, 'projects', id);
        await deleteDoc(projectRef);
    } catch (err) {
        console.error('Failed to delete project from Firestore:', err);
        throw err;
    }
}
