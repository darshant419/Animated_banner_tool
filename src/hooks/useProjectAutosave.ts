import { useCallback, useEffect, useRef } from 'react';
import type { AppMode } from '../components/ModeSelect/ModeSelect';
import { useDesignStore } from '../store/designStore';
import { createProjectAutosave, type ProjectAutosave, type ThumbnailMode } from '../services/projectAutosave';
import { canWriteProjects, saveProjectToFirestore } from '../services/projectService';
import { useAccessStore } from '../access/accessStore';
import { trackSave } from '../services/pendingSaves';
import { uploadProjectThumbnail } from '../services/storageService';

const isTypingInField = (): boolean => {
    const active = document.activeElement as HTMLElement | null;
    if (!active) return false;
    return active.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
};

/**
 * Auto-saves the banner open in the editor (see createProjectAutosave) and
 * returns `saveNow` for the Save button / Ctrl+S. Pending edits are also
 * written when the tab is hidden and when the editor closes, and the browser
 * asks before closing the tab while a save is still outstanding.
 */
export const useProjectAutosave = (
    mode: AppMode,
    captureThumbnail: () => Promise<string | null>,
): ((options?: { thumbnail?: ThumbnailMode }) => Promise<boolean>) => {
    const modeRef = useRef(mode);
    const captureRef = useRef(captureThumbnail);
    const controllerRef = useRef<ProjectAutosave | null>(null);

    useEffect(() => {
        modeRef.current = mode;
        captureRef.current = captureThumbnail;
    });

    useEffect(() => {
        let pointerDown = false;
        const onPointerDown = () => { pointerDown = true; };
        const onPointerUp = () => { pointerDown = false; };

        const controller = createProjectAutosave({
            getState: useDesignStore.getState,
            setState: (patch) => useDesignStore.setState(patch),
            subscribe: (listener) => useDesignStore.subscribe(listener),
            getMode: () => modeRef.current,
            save: saveProjectToFirestore,
            track: trackSave,
            captureThumbnail: () => captureRef.current(),
            uploadThumbnail: uploadProjectThumbnail,
            canWrite: canWriteProjects,
            // Capturing briefly resizes the stage, so wait for a quiet moment.
            canCaptureThumbnail: () =>
                !pointerDown && !useDesignStore.getState().isPlaying && !isTypingInField() && document.visibilityState === 'visible',
        });
        controllerRef.current = controller;
        const stop = controller.start();

        // Access came back (e.g. the Owner turned the person on again): save what auto-save held back.
        const stopAccess = useAccessStore.subscribe((access, prev) => {
            if (access.status === 'ready' && prev.status !== 'ready') void controller.resume();
        });

        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden' && controller.isDirty()) {
                void controller.saveNow({ thumbnail: 'skip' });
            }
        };
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            if (controller.isDirty() || useDesignStore.getState().isSaving) {
                e.preventDefault();
                e.returnValue = '';
            }
        };

        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('pointerup', onPointerUp, true);
        window.addEventListener('pointercancel', onPointerUp, true);
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('beforeunload', onBeforeUnload);

        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('pointerup', onPointerUp, true);
            window.removeEventListener('pointercancel', onPointerUp, true);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('beforeunload', onBeforeUnload);
            stopAccess();
            stop();
            controllerRef.current = null;
        };
    }, []);

    return useCallback(
        (options?: { thumbnail?: ThumbnailMode }) => controllerRef.current?.saveNow(options) ?? Promise.resolve(false),
        [],
    );
};
