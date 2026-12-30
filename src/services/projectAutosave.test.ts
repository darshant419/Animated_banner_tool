import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesignStore, type DesignElement } from '../store/designStore';
import { createProjectAutosave, type AutosaveDeps } from './projectAutosave';
import { buildProjectPayload } from './bannerProjects';
import type { ProjectSavePayload } from './bannerProjects';

vi.mock('./projectService', () => ({ saveProjectToFirestore: vi.fn() }));

const rect = (id: string, extra: Partial<DesignElement> = {}): DesignElement =>
    ({ id, type: 'rect', x: 0, y: 0, width: 10, height: 10, ...extra }) as DesignElement;

const openProject = (id: string, elements: DesignElement[] = []) =>
    useDesignStore.getState().loadProjectState({
        id,
        name: `Banner ${id}`,
        canvasWidth: 300,
        canvasHeight: 250,
        totalDuration: 10,
        loop: true,
        canvasBackground: '#ffffff',
        artboards: [{ id: 'art-1', label: '300x250', width: 300, height: 250, elements }],
        activeArtboardId: 'art-1',
        elements,
    } as Parameters<ReturnType<typeof useDesignStore.getState>['loadProjectState']>[0]);

const setup = (overrides: Partial<AutosaveDeps> = {}) => {
    const save = vi.fn(async (payload: ProjectSavePayload) => payload.id || 'new-id');
    const controller = createProjectAutosave({
        getState: useDesignStore.getState,
        setState: (patch) => useDesignStore.setState(patch),
        subscribe: (listener) => useDesignStore.subscribe(listener),
        getMode: () => 'animated',
        save,
        delayMs: 1000,
        maxWaitMs: 5000,
        retryMs: 3000,
        ...overrides,
    });
    const stop = controller.start();
    return { controller, stop, save: (overrides.save as typeof save | undefined) ?? save };
};

describe('project auto-save', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        useDesignStore.getState().reset();
        openProject('p1');
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('saves an edit after a short pause and marks the banner saved', async () => {
        const { save, stop } = setup();
        useDesignStore.getState().addElement(rect('a'));
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(true);

        await vi.advanceTimersByTimeAsync(999);
        expect(save).not.toHaveBeenCalled();

        await vi.advanceTimersByTimeAsync(1);
        expect(save).toHaveBeenCalledTimes(1);
        const payload = save.mock.calls[0][0];
        expect(payload.id).toBe('p1');
        expect(payload.elements.map((e) => e.id)).toEqual(['a']);
        expect(payload.artboards[0].elements.map((e) => e.id)).toEqual(['a']);

        const state = useDesignStore.getState();
        expect(state.hasUnsavedChanges).toBe(false);
        expect(state.isSaving).toBe(false);
        expect(state.lastSavedAt).not.toBeNull();
        stop();
    });

    it('ignores selection and playhead changes', async () => {
        useDesignStore.getState().addElement(rect('a'));
        const { save, stop } = setup();
        useDesignStore.getState().setSelection(['a']);
        useDesignStore.getState().setPlayheadTime(2);
        useDesignStore.getState().setIsPlaying(true);
        await vi.advanceTimersByTimeAsync(10000);
        expect(save).not.toHaveBeenCalled();
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);
        stop();
    });

    it('saves a renamed banner', async () => {
        const { save, stop } = setup();
        useDesignStore.getState().setProjectName('Spring launch');
        await vi.advanceTimersByTimeAsync(1000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[0][0].name).toBe('Spring launch');
        stop();
    });

    it('coalesces rapid edits, but saves at least every maxWait while editing continues', async () => {
        const { save, stop } = setup();
        for (let i = 0; i < 4; i += 1) {
            useDesignStore.getState().addElement(rect(`e${i}`));
            await vi.advanceTimersByTimeAsync(500);
        }
        expect(save).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[0][0].elements).toHaveLength(4);

        save.mockClear();
        for (let i = 0; i < 12; i += 1) {
            useDesignStore.getState().updateElement('e0', { x: i });
            await vi.advanceTimersByTimeAsync(500);
        }
        expect(save).toHaveBeenCalledTimes(1);
        stop();
    });

    it('writes pending edits of the previous banner when another banner is opened', async () => {
        const { save, stop } = setup();
        useDesignStore.getState().addElement(rect('unsaved'));
        openProject('p2', [rect('other')]);
        await vi.advanceTimersByTimeAsync(0);

        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[0][0].id).toBe('p1');
        expect(save.mock.calls[0][0].elements.map((e) => e.id)).toEqual(['unsaved']);

        // Nothing else is written for p2 until it is edited.
        await vi.advanceTimersByTimeAsync(10000);
        expect(save).toHaveBeenCalledTimes(1);
        stop();
    });

    it('writes pending edits from the state before a reset', async () => {
        const { save, stop } = setup();
        useDesignStore.getState().addElement(rect('unsaved'));
        useDesignStore.getState().reset();
        await vi.advanceTimersByTimeAsync(0);
        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[0][0]).toMatchObject({ id: 'p1' });
        expect(save.mock.calls[0][0].elements.map((e) => e.id)).toEqual(['unsaved']);
        stop();
    });

    it('flushes pending edits when the editor closes', async () => {
        const { save, stop } = setup();
        useDesignStore.getState().addElement(rect('a'));
        stop();
        await vi.advanceTimersByTimeAsync(0);
        expect(save).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[0][0].id).toBe('p1');

        await vi.advanceTimersByTimeAsync(5000);
        expect(save).toHaveBeenCalledTimes(1);
    });

    describe('tracking for sign-out', () => {
        const deferred = <T,>() => {
            let resolve!: (v: T) => void;
            const promise = new Promise<T>((res) => {
                resolve = res;
            });
            return { promise, resolve };
        };

        it('keeps the flush queued by stop() pending until it settles', async () => {
            vi.resetModules();
            const { trackSave, waitForPendingSaves } = await import('./pendingSaves');
            const first = deferred<string>();
            const second = deferred<string>();
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockReturnValueOnce(first.promise)
                .mockReturnValueOnce(second.promise);
            const { stop } = setup({ save, track: trackSave });

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(1);
            useDesignStore.getState().addElement(rect('b'));
            stop();

            let done = false;
            const wait = waitForPendingSaves(10000).then((v) => {
                done = v;
                return v;
            });
            first.resolve('p1');
            await vi.advanceTimersByTimeAsync(0);
            expect(save).toHaveBeenCalledTimes(2);
            expect(done).toBe(false);
            second.resolve('p1');
            await expect(wait).resolves.toBe(true);
        });

        it('keeps a save pending while its thumbnail is still being captured', async () => {
            vi.resetModules();
            const { trackSave, waitForPendingSaves } = await import('./pendingSaves');
            const capture = deferred<string | null>();
            const { controller, save, stop } = setup({
                track: trackSave,
                captureThumbnail: () => capture.promise,
                uploadThumbnail: async () => 'https://thumb',
            });

            void controller.saveNow({ thumbnail: 'force' });
            let finished = false;
            const wait = waitForPendingSaves(10000).then((v) => {
                finished = true;
                return v;
            });
            await vi.advanceTimersByTimeAsync(0);
            expect(finished).toBe(false);
            expect(save).not.toHaveBeenCalled();

            capture.resolve('data:image/png;base64,AAA');
            await expect(wait).resolves.toBe(true);
            expect(save).toHaveBeenCalledTimes(1);
            stop();
        });

        it('reports a refused flush after it has settled', async () => {
            vi.resetModules();
            const { trackSave, waitForPendingSaves } = await import('./pendingSaves');
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockRejectedValue(Object.assign(new Error('denied'), { code: 'permission-denied' }));
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { stop } = setup({ save, track: trackSave });
            useDesignStore.getState().addElement(rect('a'));
            stop();
            await vi.advanceTimersByTimeAsync(0);
            expect(save).toHaveBeenCalledTimes(1);
            await expect(waitForPendingSaves(10000)).resolves.toBe(false);
            errorSpy.mockRestore();
        });
    });

    describe('lost permission', () => {
        it('lets the next banner auto-save after one was refused', async () => {
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'permission-denied' }))
                .mockResolvedValue('ok');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { stop } = setup({ save });
            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(1);

            openProject('p2');
            await vi.advanceTimersByTimeAsync(0);
            const before = save.mock.calls.length;
            useDesignStore.getState().addElement(rect('x'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save.mock.calls.length).toBe(before + 1);
            expect(save.mock.calls[before][0].id).toBe('p2');
            errorSpy.mockRestore();
            stop();
        });

        const DENIED = 'You no longer have permission to save this banner. Your latest changes are not saved.';
        const denied = () => Object.assign(new Error('denied'), { code: 'permission-denied' });

        it('stops with a clear message, keeps the edits unsaved and does not retry', async () => {
            const save = vi.fn<(payload: ProjectSavePayload) => Promise<string>>().mockRejectedValue(denied());
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { stop } = setup({ save });

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(1);
            expect(useDesignStore.getState().saveError).toBe(DENIED);
            expect(useDesignStore.getState().hasUnsavedChanges).toBe(true);

            useDesignStore.getState().addElement(rect('b'));
            await vi.advanceTimersByTimeAsync(60000);
            expect(save).toHaveBeenCalledTimes(1);
            expect(useDesignStore.getState().saveError).toBe(DENIED);
            expect(useDesignStore.getState().hasUnsavedChanges).toBe(true);
            errorSpy.mockRestore();
            stop();
        });

        it('recovers on a manual save, after which edits auto-save again', async () => {
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockRejectedValueOnce(denied())
                .mockResolvedValue('p1');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { controller, stop } = setup({ save });

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(1);

            await expect(controller.saveNow()).resolves.toBe(true);
            expect(save).toHaveBeenCalledTimes(2);
            expect(useDesignStore.getState().saveError).toBeNull();
            expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);

            useDesignStore.getState().addElement(rect('b'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(3);
            errorSpy.mockRestore();
            stop();
        });

        it('resume() saves pending edits after a refusal, and does nothing otherwise', async () => {
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockRejectedValueOnce(denied())
                .mockResolvedValue('p1');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { controller, stop } = setup({ save });

            await expect(controller.resume()).resolves.toBe(true);
            expect(save).not.toHaveBeenCalled();

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(controller.isBlocked()).toBe(true);

            await expect(controller.resume()).resolves.toBe(true);
            expect(save).toHaveBeenCalledTimes(2);
            expect(controller.isBlocked()).toBe(false);
            expect(useDesignStore.getState().saveError).toBeNull();
            expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);

            await expect(controller.resume()).resolves.toBe(true);
            expect(save).toHaveBeenCalledTimes(2);
            errorSpy.mockRestore();
            stop();
        });

        it('skips the thumbnail when the person cannot write', async () => {
            const captureThumbnail = vi.fn(async () => 'data:image/png;base64,AAA');
            const uploadThumbnail = vi.fn(async () => 'https://cdn.example.com/thumb.webp');
            const save = vi.fn<(payload: ProjectSavePayload) => Promise<string>>().mockRejectedValue(denied());
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { controller, stop } = setup({ save, captureThumbnail, uploadThumbnail, canWrite: () => false });

            await expect(controller.saveNow({ thumbnail: 'force' })).resolves.toBe(false);
            expect(captureThumbnail).not.toHaveBeenCalled();
            expect(uploadThumbnail).not.toHaveBeenCalled();
            expect(save).toHaveBeenCalledTimes(1);
            errorSpy.mockRestore();
            stop();
        });

        it('still retries a network error as before', async () => {
            const save = vi
                .fn<(payload: ProjectSavePayload) => Promise<string>>()
                .mockRejectedValueOnce(Object.assign(new Error('offline'), { code: 'unavailable' }))
                .mockResolvedValue('p1');
            const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
            const { stop } = setup({ save });

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(useDesignStore.getState().saveError).toMatch(/failed/i);
            await vi.advanceTimersByTimeAsync(3000);
            expect(save).toHaveBeenCalledTimes(2);
            errorSpy.mockRestore();
            stop();
        });
    });

    it('shows an error and retries a failed save', async () => {
        const save = vi
            .fn<(payload: ProjectSavePayload) => Promise<string>>()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValue('p1');
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { stop } = setup({ save });

        useDesignStore.getState().addElement(rect('a'));
        await vi.advanceTimersByTimeAsync(1000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(useDesignStore.getState().saveError).toMatch(/failed/i);
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(true);

        await vi.advanceTimersByTimeAsync(3000);
        expect(save).toHaveBeenCalledTimes(2);
        expect(useDesignStore.getState().saveError).toBeNull();
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);
        errorSpy.mockRestore();
        stop();
    });

    it('runs saves one at a time and saves again for edits made during a save', async () => {
        let release!: () => void;
        const save = vi
            .fn<(payload: ProjectSavePayload) => Promise<string>>()
            .mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve('p1'); }))
            .mockResolvedValue('p1');
        const { stop } = setup({ save });

        useDesignStore.getState().addElement(rect('a'));
        await vi.advanceTimersByTimeAsync(1000);
        expect(save).toHaveBeenCalledTimes(1);
        expect(useDesignStore.getState().isSaving).toBe(true);

        useDesignStore.getState().addElement(rect('b'));
        await vi.advanceTimersByTimeAsync(1000);
        // Second save queued behind the slow first one.
        expect(save).toHaveBeenCalledTimes(1);

        release();
        await vi.advanceTimersByTimeAsync(0);
        expect(save).toHaveBeenCalledTimes(2);
        expect(save.mock.calls[1][0].elements.map((e) => e.id)).toEqual(['a', 'b']);
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);
        expect(useDesignStore.getState().isSaving).toBe(false);
        stop();
    });

    it('refreshes the thumbnail on a manual save', async () => {
        const captureThumbnail = vi.fn(async () => 'data:image/png;base64,AAA');
        const uploadThumbnail = vi.fn(async () => 'https://cdn.example.com/thumb.webp');
        const { save, controller, stop } = setup({ captureThumbnail, uploadThumbnail, canCaptureThumbnail: () => false });

        expect(await controller.saveNow({ thumbnail: 'force' })).toBe(true);
        expect(uploadThumbnail).toHaveBeenCalledWith('data:image/png;base64,AAA', 'p1');
        expect(save.mock.calls[0][0].thumbnailUrl).toBe('https://cdn.example.com/thumb.webp');

        // Auto-saves skip the thumbnail while capturing would disturb the user.
        useDesignStore.getState().addElement(rect('a'));
        await vi.advanceTimersByTimeAsync(1000);
        expect(captureThumbnail).toHaveBeenCalledTimes(1);
        expect(save.mock.calls[1][0].thumbnailUrl).toBeUndefined();
        stop();
    });
});

describe('buildProjectPayload', () => {
    it('lists images from every banner size', () => {
        useDesignStore.getState().reset();
        const state = {
            ...useDesignStore.getState(),
            projectId: 'p1',
            activeArtboardId: 'art-1',
            elements: [rect('img1', { type: 'image', src: 'https://cdn.example.com/a.png' } as Partial<DesignElement>)],
            artboards: [
                { id: 'art-1', label: '300x250', width: 300, height: 250, elements: [] },
                {
                    id: 'art-2',
                    label: '728x90',
                    width: 728,
                    height: 90,
                    elements: [rect('img2', { type: 'image', src: 'https://cdn.example.com/b.png' } as Partial<DesignElement>)],
                },
            ],
        };
        const payload = buildProjectPayload(state, 'emr');
        expect(payload.mode).toBe('emr');
        expect(payload.imageUrls).toEqual(['https://cdn.example.com/a.png', 'https://cdn.example.com/b.png']);
        expect(payload.artboards[0].elements.map((e) => e.id)).toEqual(['img1']);
    });
});
