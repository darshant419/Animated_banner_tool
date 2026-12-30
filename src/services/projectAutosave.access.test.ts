import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDesignStore, type DesignElement } from '../store/designStore';
import { useAccessStore } from '../access/accessStore';
import { createProjectAutosave, PERMISSION_LOST_MESSAGE } from './projectAutosave';
import { canWriteProjects, saveProjectToFirestore } from './projectService';

/**
 * Auto-save wired to the real saveProjectToFirestore (Firestore mocked), for a
 * person whose access was turned off or could not be checked while the editor
 * stays open.
 */

const fs = vi.hoisted(() => ({
    getDoc: vi.fn(),
    setDoc: vi.fn(),
}));

vi.mock('./firebase', () => ({
    isFirebaseConfigured: () => true,
    db: {},
}));

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(),
    doc: vi.fn(() => 'project-ref'),
    getDoc: fs.getDoc,
    getDocs: vi.fn(),
    setDoc: fs.setDoc,
    deleteDoc: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    deleteField: vi.fn(() => 'delete-field'),
}));

const rect = (id: string): DesignElement =>
    ({ id, type: 'rect', x: 0, y: 0, width: 10, height: 10 }) as DesignElement;

const openProject = (id: string) =>
    useDesignStore.getState().loadProjectState({
        id,
        name: `Banner ${id}`,
        canvasWidth: 300,
        canvasHeight: 250,
        totalDuration: 10,
        loop: true,
        canvasBackground: '#ffffff',
        artboards: [{ id: 'art-1', label: '300x250', width: 300, height: 250, elements: [] }],
        activeArtboardId: 'art-1',
        elements: [],
    } as Parameters<ReturnType<typeof useDesignStore.getState>['loadProjectState']>[0]);

const member = { uid: 'u1', name: 'Asha K', email: 'a@medtrixhealthcare.com', role: 'user' as const, active: true };

const setup = () => {
    const save = vi.fn(saveProjectToFirestore);
    const captureThumbnail = vi.fn(async () => 'data:image/png;base64,AAA');
    const uploadThumbnail = vi.fn(async () => 'https://cdn.example.com/thumb.webp');
    const controller = createProjectAutosave({
        getState: useDesignStore.getState,
        setState: (patch) => useDesignStore.setState(patch),
        subscribe: (listener) => useDesignStore.subscribe(listener),
        getMode: () => 'animated',
        save,
        captureThumbnail,
        uploadThumbnail,
        canCaptureThumbnail: () => true,
        canWrite: canWriteProjects,
        delayMs: 1000,
        maxWaitMs: 5000,
        retryMs: 3000,
        thumbnailIntervalMs: 0,
    });
    const stop = controller.start();
    return { controller, stop, save, captureThumbnail, uploadThumbnail };
};

describe('auto-save when access is lost', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        vi.spyOn(console, 'error').mockImplementation(() => {});
        fs.getDoc.mockResolvedValue({ exists: () => true });
        fs.setDoc.mockResolvedValue(undefined);
        useDesignStore.getState().reset();
        openProject('p1');
        useAccessStore.setState({ status: 'ready', account: null, member, localMode: false });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.each(['no-access', 'error'] as const)(
        'stops on the refusal with status %s: no retry loop, no thumbnail, no Firestore call',
        async (status) => {
            const { controller, stop, save, captureThumbnail, uploadThumbnail } = setup();
            useAccessStore.setState({ status, member: null });

            useDesignStore.getState().addElement(rect('a'));
            await vi.advanceTimersByTimeAsync(1000);
            expect(save).toHaveBeenCalledTimes(1);
            expect(useDesignStore.getState().saveError).toBe(PERMISSION_LOST_MESSAGE);
            expect(controller.isBlocked()).toBe(true);
            expect(controller.isDirty()).toBe(true);

            useDesignStore.getState().addElement(rect('b'));
            await vi.advanceTimersByTimeAsync(60000);
            expect(save).toHaveBeenCalledTimes(1);
            expect(useDesignStore.getState().saveError).toBe(PERMISSION_LOST_MESSAGE);
            expect(useDesignStore.getState().hasUnsavedChanges).toBe(true);
            expect(captureThumbnail).not.toHaveBeenCalled();
            expect(uploadThumbnail).not.toHaveBeenCalled();
            expect(fs.getDoc).not.toHaveBeenCalled();
            expect(fs.setDoc).not.toHaveBeenCalled();
            stop();
        },
    );

    it('saves the pending edits when access comes back', async () => {
        const { controller, stop, save } = setup();
        useAccessStore.setState({ status: 'no-access', member: null });
        useDesignStore.getState().addElement(rect('a'));
        await vi.advanceTimersByTimeAsync(1000);
        expect(controller.isBlocked()).toBe(true);

        useAccessStore.setState({ status: 'ready', member });
        await expect(controller.resume()).resolves.toBe(true);
        expect(save).toHaveBeenCalledTimes(2);
        expect(fs.setDoc).toHaveBeenCalledTimes(1);
        expect(fs.setDoc.mock.calls[0][1].elements.map((e: DesignElement) => e.id)).toEqual(['a']);
        expect(controller.isBlocked()).toBe(false);
        expect(useDesignStore.getState().saveError).toBeNull();
        expect(useDesignStore.getState().hasUnsavedChanges).toBe(false);
        stop();
    });
});
