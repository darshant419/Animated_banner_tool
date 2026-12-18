import { describe, it, expect } from 'vitest';
import { buildLibraryEntries, countBySource, filterLibraryEntries, replaceImagePatch } from './imageLibrary';
import type { FirebaseAsset } from '../services/assetService';
import type { DesignElement } from '../store/designStore';

const asset = (id: string, over: Partial<FirebaseAsset> = {}): FirebaseAsset => ({
    id,
    name: `${id}.png`,
    downloadUrl: `https://cdn.test/${id}.png`,
    storagePath: `assets/${id}.png`,
    type: 'image/png',
    size: 1000,
    createdAt: 1,
    ...over,
});

const names = { b1: 'Spring promo', b2: 'Summer sale' };

describe('buildLibraryEntries', () => {
    it('lists every file newest first, tagged with where it comes from', () => {
        const entries = buildLibraryEntries(
            [
                asset('old', { createdAt: 1 }),
                asset('mine', { projectId: 'b1', createdAt: 3 }),
                asset('theirs', { projectId: 'b2', createdAt: 2 }),
            ],
            'b1',
            names,
        );
        expect(entries.map((e) => [e.asset.id, e.source, e.bannerName])).toEqual([
            ['mine', 'this', 'Spring promo'],
            ['theirs', 'banner', 'Summer sale'],
            ['old', 'library', undefined],
        ]);
    });

    it('lists the same picture once, preferring this banner\'s copy', () => {
        const url = 'https://cdn.test/logo.png';
        const entries = buildLibraryEntries(
            [
                asset('a', { downloadUrl: url, projectId: 'b2', createdAt: 5 }),
                asset('b', { downloadUrl: url, projectId: 'b1', createdAt: 2 }),
                asset('c', { downloadUrl: '' }),
            ],
            'b1',
            names,
        );
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ source: 'this', asset: { id: 'b', createdAt: 5 } });
    });
});

describe('filterLibraryEntries', () => {
    const entries = buildLibraryEntries(
        [
            asset('hero', { projectId: 'b2' }),
            asset('clip', { type: 'video/mp4', name: 'clip.mp4' }),
            asset('badge', { projectId: 'b1' }),
        ],
        'b1',
        names,
    );

    it('searches file and banner names', () => {
        expect(filterLibraryEntries(entries, { search: 'HERO' }).map((e) => e.asset.id)).toEqual(['hero']);
        expect(filterLibraryEntries(entries, { search: 'summer' }).map((e) => e.asset.id)).toEqual(['hero']);
    });

    it('filters by source and by kind', () => {
        expect(filterLibraryEntries(entries, { source: 'banner' }).map((e) => e.asset.id)).toEqual(['hero']);
        expect(filterLibraryEntries(entries, { source: 'this' }).map((e) => e.asset.id)).toEqual(['badge']);
        expect(filterLibraryEntries(entries, { kind: 'video' }).map((e) => e.asset.id)).toEqual(['clip']);
        expect(filterLibraryEntries(entries, { kind: 'image' })).toHaveLength(2);
    });

    it('counts per source', () => {
        expect(countBySource(entries)).toEqual({ all: 3, this: 1, banner: 1, library: 1 });
    });
});

describe('replaceImagePatch', () => {
    const layer = (over: Partial<DesignElement> = {}): DesignElement => ({
        id: 'img',
        type: 'image',
        x: 150,
        y: 100,
        width: 200,
        height: 100,
        naturalWidth: 400,
        naturalHeight: 200,
        src: 'https://cdn.test/old.png',
        name: 'old.png',
        crop: { x: 0.1, y: 0, width: 0.5, height: 1 },
        ...over,
    });

    it('fits the new picture inside the old box around the same pivot and drops the crop', () => {
        const patch = replaceImagePatch(layer(), { downloadUrl: 'https://cdn.test/new.png', name: 'new.png' }, { width: 300, height: 300 });
        expect(patch).toEqual({
            src: 'https://cdn.test/new.png',
            naturalWidth: 300,
            naturalHeight: 300,
            width: 100,
            height: 100,
            crop: undefined,
            name: 'new.png',
        });
        // A wider picture is limited by the box width instead.
        expect(replaceImagePatch(layer(), { downloadUrl: 'u', name: 'n.png' }, { width: 800, height: 100 }))
            .toMatchObject({ width: 200, height: 25 });
    });

    it('keeps a name the user typed and the size when the picture cannot be measured', () => {
        const patch = replaceImagePatch(layer({ name: 'Hero shot' }), { downloadUrl: 'u', name: 'new.png' }, null);
        expect(patch).toEqual({ src: 'u', crop: undefined });
    });
});
