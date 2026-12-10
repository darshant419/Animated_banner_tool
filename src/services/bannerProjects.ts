import type { AppMode } from '../components/ModeSelect/ModeSelect';
import { useDesignStore, type DesignState } from '../store/designStore';
import { getTemplateById } from '../templates/emrTemplates';
import { collectBannerImageUrls } from '../utils/bannerImages';
import { saveProjectToFirestore, type FirebaseProject } from './projectService';
import { isBrandType, normalizeClientName, type ProjectFolder } from './projectFolders';

export type ProjectSavePayload = Omit<FirebaseProject, 'id' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    version?: number;
};

/** Store fields that make up the saved banner (anything else is UI state). */
const DESIGN_KEYS = [
    'elements',
    'artboards',
    'canvasWidth',
    'canvasHeight',
    'totalDuration',
    'loop',
    'canvasBackground',
    'canvasBackgroundImage',
    'useAsClickTag',
    'clickTagUrl',
    'clickTagTarget',
    'projectName',
] as const satisfies ReadonlyArray<keyof DesignState>;

/**
 * True when an edit changed the saved design. Selection, playhead, zoom,
 * playback and save-status updates return false, so they never trigger an
 * auto-save. The store replaces arrays/objects on every edit, so a reference
 * check is enough.
 */
export const hasDesignChanged = (next: DesignState, prev: DesignState): boolean =>
    DESIGN_KEYS.some((key) => next[key] !== prev[key]);

/** Builds the Firestore document for the design currently held in `state`. */
export const buildProjectPayload = (
    state: DesignState,
    mode: AppMode,
    extra: { thumbnailUrl?: string } = {},
): ProjectSavePayload => ({
    id: state.projectId || undefined,
    name: state.projectName.trim() || 'Untitled Banner',
    mode,
    thumbnailUrl: extra.thumbnailUrl,
    canvasWidth: state.canvasWidth,
    canvasHeight: state.canvasHeight,
    totalDuration: state.totalDuration,
    loop: state.loop,
    canvasBackground: state.canvasBackground,
    canvasBackgroundImage: state.canvasBackgroundImage,
    useAsClickTag: state.useAsClickTag,
    clickTagUrl: state.clickTagUrl,
    clickTagTarget: state.clickTagTarget,
    // Keep the active size's latest elements in its artboard record too.
    artboards: state.artboards.map((a) => (a.id === state.activeArtboardId ? { ...a, elements: state.elements } : a)),
    activeArtboardId: state.activeArtboardId,
    elements: state.elements,
    // Images from every size of the banner, not just the one on screen.
    imageUrls: collectBannerImageUrls(
        [...state.elements, ...state.artboards.filter((a) => a.id !== state.activeArtboardId).flatMap((a) => a.elements || [])],
        state.canvasBackgroundImage,
    ),
    version: 1,
});

/**
 * Resets the editor to the starting design of a workflow: a blank canvas for
 * animated banners, the EMR standard layout (with ISI) for EMR banners.
 */
export const applyStarterDesign = (mode: AppMode): void => {
    const store = useDesignStore.getState();
    store.reset();
    if (mode === 'emr') {
        const template = getTemplateById('emr-static-300x250');
        if (template && 'elements' in template) {
            store.loadTemplate(template.elements, template.width, template.height);
        }
    }
    useDesignStore.getState().clearHistory();
};

/**
 * Saves whatever design is in the editor store as a brand-new banner project
 * named `name`, and points the store at it. From then on every edit auto-saves
 * into this project and uploaded images go to its own folder.
 */
export const createBannerProject = async (mode: AppMode, name: string, folder: ProjectFolder = {}): Promise<string> => {
    const store = useDesignStore.getState();
    store.setProjectName(name.trim() || 'Untitled Banner');
    const payload: ProjectSavePayload = {
        ...buildProjectPayload({ ...useDesignStore.getState(), projectId: null }, mode),
        // Where the project lives: client → branded / unbranded (see projectFolders).
        client: folder.client ? normalizeClientName(folder.client) || undefined : undefined,
        brandType: isBrandType(folder.brandType) ? folder.brandType : undefined,
    };
    const id = await saveProjectToFirestore(payload);
    const now = Date.now();
    useDesignStore.setState({ projectId: id, lastSavedAt: now, hasUnsavedChanges: false, saveError: null });
    return id;
};
