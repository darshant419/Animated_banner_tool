import { describe, it, expect, vi, beforeEach } from 'vitest';

const uploadMediaAssetMock = vi.hoisted(() => vi.fn());
const setDocMock = vi.hoisted(() => vi.fn());
const serverTimestampMock = vi.hoisted(() => vi.fn(() => 'server-timestamp'));
const docMock = vi.hoisted(() => vi.fn(() => 'asset-ref'));
const deleteDocMock = vi.hoisted(() => vi.fn());
const deleteMediaAssetMock = vi.hoisted(() => vi.fn());

vi.mock('../services/firebase', () => ({
    isFirebaseConfigured: () => true,
    db: {},
}));

vi.mock('../services/storageService', () => ({
    uploadMediaAsset: uploadMediaAssetMock,
    deleteMediaAsset: deleteMediaAssetMock,
}));

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(),
    doc: docMock,
    setDoc: setDocMock,
    deleteDoc: deleteDocMock,
    onSnapshot: vi.fn(),
    query: vi.fn(),
    orderBy: vi.fn(),
    serverTimestamp: serverTimestampMock,
}));

const makeFile = (): File => ({
    name: 'hero.png',
    type: 'image/png',
    size: 1234,
} as File);

describe('assetService upload metadata', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        uploadMediaAssetMock.mockResolvedValue({
            downloadUrl: 'https://cdn.example.com/hero.png',
            storagePath: 'assets/hero.png',
        });
    });

    it('omits projectId for an unlinked library upload', async () => {
        const { uploadAndSaveAsset } = await import('./assetService');

        await uploadAndSaveAsset(makeFile());

        expect(uploadMediaAssetMock).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'hero.png', type: 'image/png', size: 1234 }),
            undefined,
            undefined
        );
        const payload = setDocMock.mock.calls[0][1];
        expect(payload).toMatchObject({
            name: 'hero.png',
            downloadUrl: 'https://cdn.example.com/hero.png',
            storagePath: 'assets/hero.png',
        });
        expect(payload).not.toHaveProperty('projectId');
        expect(serverTimestampMock).toHaveBeenCalledOnce();
        expect(docMock).toHaveBeenCalledWith(expect.anything(), 'assets', expect.stringContaining('asset_'));
    });

    it('keeps projectId for an asset uploaded from a banner editor', async () => {
        const { uploadAndSaveAsset } = await import('./assetService');

        await uploadAndSaveAsset(makeFile(), undefined, 'proj_123');

        expect(uploadMediaAssetMock).toHaveBeenCalledWith(
            expect.objectContaining({ name: 'hero.png', type: 'image/png', size: 1234 }),
            undefined,
            'proj_123'
        );
        expect(setDocMock.mock.calls[0][1]).toHaveProperty('projectId', 'proj_123');
        expect(docMock).toHaveBeenCalledWith(
            expect.anything(),
            'projects/proj_123/assets',
            expect.stringContaining('asset_')
        );
    });

    it('stores project upload under projects/{projectId}/assets in Storage', async () => {
        const { uploadAndSaveAsset } = await import('./assetService');

        uploadMediaAssetMock.mockResolvedValue({
            downloadUrl: 'https://cdn.example.com/hero.png',
            storagePath: 'projects/proj_123/assets/1234567890_hero.png',
        });

        await uploadAndSaveAsset(makeFile(), undefined, 'proj_123');

        const [, , projId] = uploadMediaAssetMock.mock.calls[0];
        expect(projId).toBe('proj_123');
        const payload = setDocMock.mock.calls[0][1];
        expect(payload.storagePath).toBe('projects/proj_123/assets/1234567890_hero.png');
    });
});

describe('assetService bulk delete', () => {
    const asset = (id: string, projectId?: string) => ({
        id, name: `${id}.png`, type: 'image/png', size: 1, downloadUrl: `https://cdn/${id}.png`,
        storagePath: `assets/${id}.png`, createdAt: 0, ...(projectId ? { projectId } : {}),
    });

    beforeEach(() => {
        vi.clearAllMocks();
        deleteDocMock.mockResolvedValue(undefined);
        deleteMediaAssetMock.mockResolvedValue(undefined);
    });

    it('deletes every asset (file and record) and reports progress', async () => {
        const { deleteAssets } = await import('./assetService');
        const progress: string[] = [];
        const result = await deleteAssets([asset('a'), asset('b', 'proj_1')], (done, total) => progress.push(`${done}/${total}`));

        expect(result.deleted.map((a) => a.id)).toEqual(['a', 'b']);
        expect(result.failed).toEqual([]);
        expect(progress).toEqual(['1/2', '2/2']);
        expect(deleteMediaAssetMock).toHaveBeenCalledTimes(2);
        expect(deleteDocMock).toHaveBeenCalledTimes(2);
        expect(docMock).toHaveBeenCalledWith(expect.anything(), 'projects/proj_1/assets', 'b');
    });

    it('keeps going past a failure and says which ones failed', async () => {
        const { deleteAssets } = await import('./assetService');
        deleteDocMock.mockRejectedValueOnce(new Error('permission denied'));
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = await deleteAssets([asset('a'), asset('b'), asset('c')]);

        expect(result.failed.map((a) => a.id)).toEqual(['a']);
        expect(result.deleted.map((a) => a.id)).toEqual(['b', 'c']);
        errorSpy.mockRestore();
    });
});
