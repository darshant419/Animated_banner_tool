import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import type { FirebaseProject } from './projectService';
import { useAccessStore } from '../access/accessStore';
import { isPermissionDenied } from './firebaseErrors';

const getDocMock = vi.hoisted(() => vi.fn());
const setDocMock = vi.hoisted(() => vi.fn());
const serverTimestampMock = vi.hoisted(() => vi.fn(() => 'server-timestamp'));
const firebaseOn = vi.hoisted(() => ({ value: true }));

vi.mock('./firebase', () => ({
    isFirebaseConfigured: () => firebaseOn.value,
    get db() {
        return firebaseOn.value ? {} : null;
    },
}));

const setActor = () =>
    useAccessStore.setState({
        status: 'ready',
        account: { uid: 'u1', email: 'a@medtrixhealthcare.com', name: 'Asha K' },
        member: { uid: 'u1', name: 'Asha K', email: 'a@medtrixhealthcare.com', role: 'user', active: true },
        localMode: false,
    });

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(),
    doc: vi.fn(() => 'project-ref'),
    getDoc: getDocMock,
    getDocs: vi.fn(),
    setDoc: setDocMock,
    deleteDoc: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
    serverTimestamp: serverTimestampMock,
    deleteField: vi.fn(() => 'delete-field'),
}));

const makeProject = () => ({
    name: 'Launch Banner',
    mode: 'animated' as const,
    thumbnailUrl: undefined,
    canvasWidth: 300,
    canvasHeight: 250,
    totalDuration: 10,
    loop: true,
    version: 0,
    canvasBackground: '#ffffff',
    canvasBackgroundImage: undefined,
    artboards: [],
    activeArtboardId: 'art-1',
    elements: [
        {
            id: 'el-1',
            type: 'text' as const,
            x: 0,
            y: 0,
            text: 'Hello',
            anim: {
                keyframes: [
                    {
                        id: 'keyframe-1',
                        time: 0,
                        x: undefined,
                        easing: 'power2.out',
                    },
                ],
            },
        },
    ],
    imageUrls: ['https://cdn.example.com/hero.png'],
});

describe('projectService Firestore saves', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        firebaseOn.value = true;
        setActor();
        getDocMock.mockResolvedValue({ exists: () => false });
        setDocMock.mockResolvedValue(undefined);
    });

    it('omits undefined optional fields, including nested fields, before saving', async () => {
        const { saveProjectToFirestore } = await import('./projectService');
        const input: Omit<FirebaseProject, 'id' | 'createdAt' | 'updatedAt'> & { id?: string; version?: number } =
            makeProject();

        const id = await saveProjectToFirestore(input);
        const payload = setDocMock.mock.calls[0][1];

        expect(id).toBeTruthy();
        expect(payload).not.toHaveProperty('thumbnailUrl');
        expect(payload).not.toHaveProperty('canvasBackgroundImage');
        expect(payload.activeArtboardId).toBe('art-1');
        expect(payload.elements[0].anim.keyframes[0]).not.toHaveProperty('x');
        expect(payload.elements[0].anim.keyframes[0].easing).toBe('power2.out');
        expect(serverTimestampMock).toHaveBeenCalled();
    });
});

describe('creator stamps', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        firebaseOn.value = true;
        setActor();
        getDocMock.mockResolvedValue({ exists: () => false });
        setDocMock.mockResolvedValue(undefined);
    });

    it('stamps creator and updater when creating', async () => {
        const { saveProjectToFirestore } = await import('./projectService');
        await saveProjectToFirestore(makeProject());
        expect(setDocMock.mock.calls[0][1]).toMatchObject({
            createdById: 'u1',
            createdByName: 'Asha K',
            updatedById: 'u1',
            updatedByName: 'Asha K',
        });
    });

    it('stamps the current actor when duplicating a banner that carries another creator', async () => {
        const { saveProjectToFirestore } = await import('./projectService');
        await saveProjectToFirestore({ ...makeProject(), createdById: 'u9', createdByName: 'Old' });
        expect(setDocMock.mock.calls[0][1]).toMatchObject({ createdById: 'u1', createdByName: 'Asha K' });
    });

    it('never sends creator fields when updating, but stamps the updater', async () => {
        getDocMock.mockResolvedValue({ exists: () => true });
        const { saveProjectToFirestore } = await import('./projectService');
        await saveProjectToFirestore({ ...makeProject(), id: 'proj_1', createdById: 'u9', createdByName: 'Old' });
        const payload = setDocMock.mock.calls[0][1];
        expect(setDocMock.mock.calls[0][2]).toEqual({ merge: true });
        expect(payload).not.toHaveProperty('createdById');
        expect(payload).not.toHaveProperty('createdByName');
        expect(payload).toMatchObject({ updatedById: 'u1', updatedByName: 'Asha K' });
    });

    it.each(['signed-out', 'no-access', 'error'] as const)(
        'rejects with a permission refusal when the status is %s (no actor)',
        async (status) => {
            useAccessStore.setState({ status, member: null });
            const { saveProjectToFirestore } = await import('./projectService');
            const err = await saveProjectToFirestore(makeProject()).catch((e: unknown) => e);
            expect(err).toBeInstanceOf(Error);
            expect((err as Error).message).toBe('Not signed in');
            expect(isPermissionDenied(err)).toBe(true);
            expect(setDocMock).not.toHaveBeenCalled();
            expect(getDocMock).not.toHaveBeenCalled();
        },
    );

    it('rejects a folder move with no actor, as a permission refusal', async () => {
        useAccessStore.setState({ status: 'no-access', member: null });
        const { moveProjectToFolder } = await import('./projectService');
        const err = await moveProjectToFolder('proj_1', {}).catch((e: unknown) => e);
        expect(isPermissionDenied(err)).toBe(true);
        expect(setDocMock).not.toHaveBeenCalled();
    });

    it('canWriteProjects is true only with an actor in Firebase mode', async () => {
        const { canWriteProjects } = await import('./projectService');
        expect(canWriteProjects()).toBe(true);
        useAccessStore.setState({ status: 'no-access', member: null });
        expect(canWriteProjects()).toBe(false);
        firebaseOn.value = false;
        expect(canWriteProjects()).toBe(true);
    });

    describe('reading', () => {
        const data = (extra: object) => ({
            exists: () => true,
            id: 'proj_1',
            data: () => ({ name: 'B', canvasWidth: 1, canvasHeight: 1, ...extra }),
        });

        it('loadProject returns string creator fields and leaves others out', async () => {
            const { loadProject } = await import('./projectService');
            getDocMock.mockResolvedValue(data({ createdById: 'u1', createdByName: 'Asha K' }));
            expect(await loadProject('proj_1')).toMatchObject({ createdById: 'u1', createdByName: 'Asha K' });
            getDocMock.mockResolvedValue(data({ createdById: 5 }));
            const old = await loadProject('proj_1');
            expect(old).not.toHaveProperty('createdById');
            expect(old).not.toHaveProperty('createdByName');
        });

        it('listProjects returns string creator fields and leaves others out', async () => {
            const { listProjects } = await import('./projectService');
            const { getDocs } = await import('firebase/firestore');
            vi.mocked(getDocs).mockResolvedValue({
                docs: [
                    { id: 'a', data: () => ({ createdById: 'u1', createdByName: 'Asha K' }) },
                    { id: 'b', data: () => ({}) },
                ],
            } as never);
            const [a, b] = await listProjects();
            expect(a).toMatchObject({ createdById: 'u1', createdByName: 'Asha K' });
            expect(b).not.toHaveProperty('createdById');
            expect(b).not.toHaveProperty('createdByName');
        });
    });

    describe('listing errors', () => {
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('rejects in Firebase mode when Firestore fails, instead of returning an empty list', async () => {
            const { listProjects } = await import('./projectService');
            const { getDocs } = await import('firebase/firestore');
            vi.spyOn(console, 'error').mockImplementation(() => {});
            vi.mocked(getDocs).mockRejectedValue({ code: 'permission-denied' });
            await expect(listProjects()).rejects.toMatchObject({ code: 'permission-denied' });
        });

        it('still returns [] in local mode when the stored data is bad', async () => {
            firebaseOn.value = false;
            vi.stubGlobal('localStorage', { getItem: () => '{not json' });
            vi.spyOn(console, 'warn').mockImplementation(() => {});
            const { listProjects } = await import('./projectService');
            await expect(listProjects()).resolves.toEqual([]);
        });
    });

    describe('local mode', () => {
        const store: Record<string, string> = {};
        beforeEach(() => {
            firebaseOn.value = false;
            for (const k of Object.keys(store)) delete store[k];
            vi.stubGlobal('localStorage', {
                getItem: (k: string) => store[k] ?? null,
                setItem: (k: string, v: string) => {
                    store[k] = v;
                },
            });
        });
        afterEach(() => {
            vi.unstubAllGlobals();
        });

        it('stamps the local owner when there is no actor (save and move)', async () => {
            useAccessStore.setState({ status: 'loading', member: null });
            const { saveProjectToFirestore, moveProjectToFolder, loadProject } = await import('./projectService');
            const id = await saveProjectToFirestore(makeProject());
            expect(await loadProject(id)).toMatchObject({ createdById: 'local', createdByName: 'Local', updatedById: 'local', updatedByName: 'Local' });
            useAccessStore.setState({
                status: 'ready',
                member: { uid: 'u2', name: 'Bo', email: 'b@medtrixhealthcare.com', role: 'user', active: true },
            });
            await moveProjectToFolder(id, { client: 'Orserdu' });
            expect(await loadProject(id)).toMatchObject({ updatedById: 'u2', updatedByName: 'Bo' });
            useAccessStore.setState({ status: 'loading', member: null });
            await moveProjectToFolder(id, { client: 'Orserdu' });
            expect(await loadProject(id)).toMatchObject({ updatedById: 'local', updatedByName: 'Local' });
        });

        it('keeps the stored creator on update and stamps the updater', async () => {
            const { saveProjectToFirestore, loadProject } = await import('./projectService');
            const id = await saveProjectToFirestore(makeProject());
            expect(await loadProject(id)).toMatchObject({ createdById: 'u1', createdByName: 'Asha K' });
            useAccessStore.setState({
                member: { uid: 'u2', name: 'Bo', email: 'b@medtrixhealthcare.com', role: 'user', active: true },
            });
            await saveProjectToFirestore({ ...makeProject(), id, createdById: 'u9', createdByName: 'Old' });
            expect(await loadProject(id)).toMatchObject({
                createdById: 'u1',
                createdByName: 'Asha K',
                updatedById: 'u2',
                updatedByName: 'Bo',
            });
        });
    });
});

describe('moving a project to another folder', () => {
    beforeEach(() => {
        setDocMock.mockReset();
        firebaseOn.value = true;
        setActor();
    });

    it('writes only the client / brand fields, merged into the project', async () => {
        const { moveProjectToFolder } = await import('./projectService');
        await moveProjectToFolder('proj_1', { client: '  Orserdu ', brandType: 'unbranded' });
        expect(setDocMock).toHaveBeenCalledWith(
            'project-ref',
            {
                client: 'Orserdu',
                brandType: 'unbranded',
                updatedAt: 'server-timestamp',
                updatedById: 'u1',
                updatedByName: 'Asha K',
            },
            { merge: true },
        );
    });

    it('clears the folder when no client is given', async () => {
        const { moveProjectToFolder } = await import('./projectService');
        await moveProjectToFolder('proj_1', {});
        expect(setDocMock.mock.calls[0][1]).toMatchObject({ client: 'delete-field', brandType: 'delete-field' });
    });
});
