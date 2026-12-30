import type { AppMode } from '../components/ModeSelect/ModeSelect';
import type { DesignState } from '../store/designStore';
import { isPermissionDenied } from './firebaseErrors';
import { buildProjectPayload, hasDesignChanged, type ProjectSavePayload } from './bannerProjects';

/**
 * Auto-save for the banner open in the editor.
 *
 * Every design edit (not selection, playhead or zoom changes) marks the banner
 * dirty and schedules a save after a short pause. Saves run one at a time, so a
 * slow network never writes an older version over a newer one. When the editor
 * switches to another banner, is reset, or closes, pending edits are written
 * right away from the state they were made in.
 */

export type ThumbnailMode = 'force' | 'auto' | 'skip';

export interface AutosaveDeps {
    getState: () => DesignState;
    setState: (patch: Partial<DesignState>) => void;
    subscribe: (listener: (state: DesignState, prev: DesignState) => void) => () => void;
    getMode: () => AppMode;
    save: (payload: ProjectSavePayload) => Promise<string>;
    /** Returns a PNG data URL of the canvas, or null. */
    captureThumbnail?: () => Promise<string | null>;
    uploadThumbnail?: (dataUrl: string, projectId: string) => Promise<string>;
    /** False while capturing would disturb the user (dragging, playing, typing). */
    canCaptureThumbnail?: () => boolean;
    /** False while a save would be refused for lack of access; the thumbnail is then skipped. */
    canWrite?: () => boolean;
    /** Pause after the last edit before saving. */
    delayMs?: number;
    /** Longest an edit waits while the user keeps editing without a pause. */
    maxWaitMs?: number;
    /** Wait before retrying a failed save. */
    retryMs?: number;
    /** Minimum time between automatic thumbnail refreshes. */
    thumbnailIntervalMs?: number;
    now?: () => number;
    /**
     * Records every queued save (including thumbnail work and the flush when the
     * editor closes) from the moment it is queued; a rejection means it failed.
     */
    track?: <T>(work: Promise<T>) => Promise<T>;
}

export interface ProjectAutosave {
    /** Starts listening to the store; returns a stop function that flushes pending edits. */
    start: () => () => void;
    /** Saves now (manual save / tab hidden). Resolves false when the save failed. */
    saveNow: (options?: { thumbnail?: ThumbnailMode }) => Promise<boolean>;
    /** True when there are edits that have not been written yet. */
    isDirty: () => boolean;
    /** True after a permission refusal, until a save succeeds. */
    isBlocked: () => boolean;
    /**
     * Access came back: saves pending edits if auto-save stopped on a refusal.
     * Resolves true when there was nothing to do.
     */
    resume: () => Promise<boolean>;
}

export const AUTOSAVE_DELAY_MS = 1500;
export const AUTOSAVE_MAX_WAIT_MS = 10000;
export const AUTOSAVE_RETRY_MS = 10000;
export const THUMBNAIL_INTERVAL_MS = 30000;
export const PERMISSION_LOST_MESSAGE =
    'You no longer have permission to save this banner. Your latest changes are not saved.';

export const createProjectAutosave = (deps: AutosaveDeps): ProjectAutosave => {
    const delayMs = deps.delayMs ?? AUTOSAVE_DELAY_MS;
    const maxWaitMs = deps.maxWaitMs ?? AUTOSAVE_MAX_WAIT_MS;
    const retryMs = deps.retryMs ?? AUTOSAVE_RETRY_MS;
    const thumbnailIntervalMs = deps.thumbnailIntervalMs ?? THUMBNAIL_INTERVAL_MS;
    const now = deps.now ?? Date.now;

    /** Bumped on every design edit of the current banner. */
    let revision = 0;
    /** Highest revision known to be written. */
    let savedRevision = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let firstPendingAt: number | null = null;
    let queue: Promise<unknown> = Promise.resolve();
    let running = 0;
    let lastThumbnailAt = 0;
    /** Firebase refused a save for lack of permission: no automatic saves until a manual one works. */
    let blocked = false;

    const isDirty = () => revision > savedRevision;

    const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
        const run = queue.then(task);
        queue = run.then(() => undefined, () => undefined);
        // A save that resolves false failed; report it to the tracker as a rejection.
        deps.track?.(
            run.then((result) => {
                if (result === false) throw new Error('Save failed');
                return result;
            }),
        );
        return run;
    };

    const clearTimer = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
    };

    const schedule = (delay: number) => {
        clearTimer();
        if (blocked) return;
        const t = now();
        if (firstPendingAt === null) firstPendingAt = t;
        const wait = Math.max(0, Math.min(delay, firstPendingAt + maxWaitMs - t));
        timer = setTimeout(() => {
            timer = null;
            void save();
        }, wait);
    };

    /** Writes a banner's state captured earlier (used when leaving it). */
    const flushState = (state: DesignState) => {
        if (!state.projectId) return;
        const payload = buildProjectPayload(state, deps.getMode());
        enqueue(() => deps.save(payload)).catch((err) => {
            console.error('Could not save the banner before leaving it:', err);
        });
    };

    const shouldCaptureThumbnail = (mode: ThumbnailMode): boolean => {
        if (mode === 'skip' || !deps.captureThumbnail || !deps.uploadThumbnail) return false;
        // A refused save would leave an uploaded thumbnail unused (and Storage refuses it too).
        if (blocked || (deps.canWrite && !deps.canWrite())) return false;
        if (mode === 'force') return true;
        if (now() - lastThumbnailAt < thumbnailIntervalMs) return false;
        return deps.canCaptureThumbnail ? deps.canCaptureThumbnail() : true;
    };

    const save = ({ thumbnail = 'auto' }: { thumbnail?: ThumbnailMode } = {}): Promise<boolean> => {
        clearTimer();
        firstPendingAt = null;
        const projectId = deps.getState().projectId;

        return enqueue(async () => {
            // Switched to another banner (or reset) while waiting: its edits
            // were already written when the switch happened.
            if (deps.getState().projectId !== projectId) return true;

            const rev = revision;
            running += 1;
            deps.setState({ isSaving: true });
            try {
                let thumbnailUrl: string | undefined;
                if (projectId && shouldCaptureThumbnail(thumbnail)) {
                    try {
                        const dataUrl = await deps.captureThumbnail!();
                        if (dataUrl) {
                            thumbnailUrl = await deps.uploadThumbnail!(dataUrl, projectId);
                            lastThumbnailAt = now();
                        }
                    } catch (err) {
                        console.warn('Could not update the banner thumbnail:', err);
                    }
                }

                const state = deps.getState();
                if (state.projectId !== projectId) return true;

                const savedId = await deps.save(buildProjectPayload(state, deps.getMode(), { thumbnailUrl }));
                savedRevision = Math.max(savedRevision, rev);
                blocked = false;

                const patch: Partial<DesignState> = { lastSavedAt: now(), saveError: null };
                if (!projectId && deps.getState().projectId === null) patch.projectId = savedId;
                if (isDirty()) schedule(delayMs);
                else patch.hasUnsavedChanges = false;
                deps.setState(patch);
                return true;
            } catch (err) {
                console.error('Failed to save the banner:', err);
                if (deps.getState().projectId === projectId) {
                    if (isPermissionDenied(err)) {
                        blocked = true;
                        clearTimer();
                        deps.setState({ saveError: PERMISSION_LOST_MESSAGE });
                    } else {
                        deps.setState({ saveError: 'Save failed. Retrying…' });
                        if (isDirty()) schedule(retryMs);
                    }
                }
                return false;
            } finally {
                running -= 1;
                deps.setState({ isSaving: running > 0 });
            }
        });
    };

    const saveNow = (options: { thumbnail?: ThumbnailMode } = {}): Promise<boolean> => {
        // An explicit save is a fresh attempt, even after permission was refused.
        blocked = false;
        return save(options);
    };

    const resume = (): Promise<boolean> => {
        if (!blocked || !isDirty()) return Promise.resolve(true);
        return saveNow();
    };

    const start = () => {
        const unsubscribe = deps.subscribe((state, prev) => {
            if (state.projectId !== prev.projectId) {
                // Another banner was opened, or the editor was reset: write the
                // previous banner's pending edits from its own state.
                if (prev.projectId && isDirty()) flushState(prev);
                clearTimer();
                firstPendingAt = null;
                blocked = false;
                revision = 0;
                savedRevision = 0;
                return;
            }
            if (!state.projectId || !hasDesignChanged(state, prev)) return;

            revision += 1;
            if (!state.hasUnsavedChanges) deps.setState({ hasUnsavedChanges: true });
            schedule(delayMs);
        });

        return () => {
            unsubscribe();
            clearTimer();
            firstPendingAt = null;
            if (isDirty()) {
                flushState(deps.getState());
                savedRevision = revision;
            }
        };
    };

    return { start, saveNow, isDirty, isBlocked: () => blocked, resume };
};
