import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cloud, HardDrive, Image as ImageIcon, Loader2, Plus, Replace, Search, Upload, Video, X } from 'lucide-react';
import { useDesignStore } from '../../store/designStore';
import { subscribeToAllAssets, uploadAndSaveAsset, type FirebaseAsset } from '../../services/assetService';
import { listProjects } from '../../services/projectService';
import { isFirebaseConfigured } from '../../services/firebase';
import { formatFileSize, formatRelativeTime } from '../../utils/format';
import {
    buildLibraryEntries,
    countBySource,
    filterLibraryEntries,
    isVideoAsset,
    type LibraryKindFilter,
    type LibrarySourceFilter,
} from '../../utils/imageLibrary';
import { addAssetsToCanvas, replaceLayerImage } from './placeAsset';

interface ImageLibraryModalProps {
    isOpen: boolean;
    onClose: () => void;
    /** Image layer whose picture "Replace" swaps (unset: no replace action). */
    replaceTargetId?: string | null;
}

const SOURCES: { id: LibrarySourceFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'this', label: 'This banner' },
    { id: 'banner', label: 'Other banners' },
    { id: 'library', label: 'Library uploads' },
];

/**
 * The image library inside the editor: every picture and video uploaded for
 * any banner (or straight to the library), ready to be reused in this one,
 * either as new layers or in place of the selected image. Mount it afresh
 * (a new `key`) for each opening so it starts with nothing picked.
 */
export const ImageLibraryModal: React.FC<ImageLibraryModalProps> = ({ isOpen, onClose, replaceTargetId }) => {
    const projectId = useDesignStore((s) => s.projectId);
    const replaceTarget = useDesignStore((s) =>
        replaceTargetId ? s.elements.find((el) => el.id === replaceTargetId && el.type === 'image') ?? null : null,
    );

    const [assets, setAssets] = useState<FirebaseAsset[] | null>(null);
    const [bannerNames, setBannerNames] = useState<Record<string, string>>({});
    const [search, setSearch] = useState('');
    const [source, setSource] = useState<LibrarySourceFilter>('all');
    const [kind, setKind] = useState<LibraryKindFilter>('all');
    const [picked, setPicked] = useState<string[]>([]);
    const [busy, setBusy] = useState<'add' | 'replace' | null>(null);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        const unsubscribe = subscribeToAllAssets(setAssets);
        listProjects()
            .then((projects) => setBannerNames(Object.fromEntries(projects.map((p) => [p.id, p.name]))))
            .catch((err) => console.warn('Image library: could not load banner names', err));
        return () => unsubscribe();
    }, [isOpen]);

    const entries = useMemo(() => buildLibraryEntries(assets ?? [], projectId, bannerNames), [assets, projectId, bannerNames]);
    const counts = useMemo(() => countBySource(entries), [entries]);
    const shown = useMemo(() => filterLibraryEntries(entries, { search, source, kind }), [entries, search, source, kind]);
    const byId = useMemo(() => new Map(entries.map((e) => [e.asset.id, e])), [entries]);
    const pickedEntries = picked.map((id) => byId.get(id)).filter((e): e is NonNullable<typeof e> => !!e);
    const canReplace = !!replaceTarget && pickedEntries.length === 1 && !isVideoAsset(pickedEntries[0].asset);

    const togglePick = (id: string) =>
        setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

    const addToCanvas = async (list: FirebaseAsset[]) => {
        if (list.length === 0 || busy) return;
        setBusy('add');
        try {
            await addAssetsToCanvas(list);
            onClose();
        } finally {
            setBusy(null);
        }
    };

    const replace = async () => {
        if (!canReplace || !replaceTarget || busy) return;
        setBusy('replace');
        try {
            await replaceLayerImage(replaceTarget.id, pickedEntries[0].asset);
            onClose();
        } finally {
            setBusy(null);
        }
    };

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []).filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
        if (files.length === 0) return;
        setUploadProgress(0);
        const uploaded: string[] = [];
        try {
            for (let i = 0; i < files.length; i += 1) {
                const asset = await uploadAndSaveAsset(files[i], (pct) => {
                    setUploadProgress(Math.round(((i + pct / 100) / files.length) * 100));
                }, projectId || undefined);
                uploaded.push(asset.id);
            }
        } catch (err) {
            console.error('Image library upload failed:', err);
            alert('One or more files failed to upload.');
        } finally {
            setUploadProgress(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
            // Show (and pick) what was just uploaded.
            if (uploaded.length > 0) {
                setSource('all');
                setSearch('');
                setPicked(uploaded);
            }
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [isOpen, onClose]);

    if (!isOpen) return null;
    const isCloud = isFirebaseConfigured();

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-2 sm:p-6" onPointerDown={onClose}>
            <div
                data-image-library
                role="dialog"
                aria-modal="true"
                aria-label="Image library"
                className="w-full max-w-[1080px] h-full max-h-[760px] flex flex-col rounded-2xl border border-overlay/[0.08] bg-ui-900 shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden"
                onPointerDown={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-overlay/[0.06]">
                    <div className="w-9 h-9 rounded-xl bg-red-600/15 text-red-500 flex items-center justify-center shrink-0">
                        <ImageIcon size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[15px] font-semibold text-gray-50 leading-tight">Image library</h2>
                        <p className="text-[11.5px] text-ui-350 truncate">
                            {replaceTarget
                                ? `Pick a picture for “${replaceTarget.name || 'the selected image'}”, or add pictures as new layers`
                                : 'Reuse pictures from all your banners — pick one or more to add them to this size'}
                        </p>
                    </div>
                    <span
                        className={`hidden sm:flex items-center gap-1 text-[10px] px-2 py-1 rounded-full font-semibold border ${isCloud
                            ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'}`}
                    >
                        {isCloud ? <Cloud size={10} /> : <HardDrive size={10} />}
                        {isCloud ? 'Cloud' : 'Local'}
                    </span>
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadProgress !== null}
                        data-library-upload
                        className="h-8 inline-flex items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold bg-overlay/[0.06] text-gray-50 hover:bg-overlay/[0.1] disabled:opacity-50 transition"
                        title="Upload new pictures for this banner"
                    >
                        {uploadProgress !== null ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                        {uploadProgress !== null ? `${uploadProgress}%` : 'Upload'}
                    </button>
                    <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple className="hidden" onChange={handleUpload} />
                    <button onClick={onClose} className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-ui-300 hover:text-gray-50 hover:bg-overlay/[0.06]" title="Close (Esc)">
                        <X size={16} />
                    </button>
                </div>

                {/* Filters */}
                <div className="flex items-center gap-2 flex-wrap px-5 py-3 border-b border-overlay/[0.06]">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ui-400" />
                        <input
                            autoFocus
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search by file or banner name…"
                            data-library-search
                            className="w-full h-8 pl-9 pr-3 text-[12.5px] bg-overlay/[0.04] border border-overlay/[0.08] rounded-lg text-gray-100 placeholder-ui-400 focus:outline-none focus:border-red-500/60"
                        />
                    </div>
                    <div className="flex items-center gap-1 p-0.5 rounded-lg bg-overlay/[0.03] border border-overlay/[0.06]">
                        {SOURCES.map((s) => (
                            <button
                                key={s.id}
                                onClick={() => setSource(s.id)}
                                data-library-source={s.id}
                                className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium transition whitespace-nowrap ${source === s.id
                                    ? 'bg-red-600 text-white'
                                    : 'text-ui-300 hover:text-gray-50 hover:bg-overlay/[0.06]'}`}
                            >
                                {s.label}
                                <span className={`ml-1 tabular-nums ${source === s.id ? 'text-white/80' : 'text-ui-400'}`}>{counts[s.id]}</span>
                            </button>
                        ))}
                    </div>
                    <select
                        value={kind}
                        onChange={(e) => setKind(e.target.value as LibraryKindFilter)}
                        data-library-kind
                        aria-label="File type"
                        className="h-8 px-2 text-[12px] bg-overlay/[0.04] border border-overlay/[0.08] rounded-lg text-gray-100 focus:outline-none"
                    >
                        <option value="all">Images &amp; videos</option>
                        <option value="image">Images</option>
                        <option value="video">Videos</option>
                    </select>
                </div>

                {uploadProgress !== null && (
                    <div className="h-1 bg-overlay/[0.06]">
                        <div className="h-full bg-red-600 transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                )}

                {/* Grid */}
                <div className="flex-1 min-h-0 overflow-y-auto p-5">
                    {assets === null ? (
                        <div className="h-full flex items-center justify-center text-ui-350 text-sm gap-2">
                            <Loader2 size={16} className="animate-spin" /> Loading images…
                        </div>
                    ) : shown.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center gap-2">
                            <ImageIcon size={30} className="text-ui-500" />
                            <p className="text-sm font-semibold text-gray-200">
                                {entries.length === 0 ? 'No images yet' : 'No images match'}
                            </p>
                            <p className="text-[12px] text-ui-350 max-w-xs">
                                {entries.length === 0
                                    ? 'Upload a picture here or in any banner — it shows up in this library for every banner.'
                                    : 'Try another search or filter.'}
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                            {shown.map(({ asset, source: from, bannerName }) => {
                                const order = picked.indexOf(asset.id);
                                const isPicked = order >= 0;
                                const video = isVideoAsset(asset);
                                return (
                                    <button
                                        key={asset.id}
                                        type="button"
                                        data-library-item={asset.id}
                                        aria-pressed={isPicked}
                                        onClick={() => togglePick(asset.id)}
                                        onDoubleClick={() => void addToCanvas([asset])}
                                        title={`${asset.name} — double-click to add`}
                                        className={`group text-left rounded-xl overflow-hidden border transition flex flex-col bg-overlay/[0.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 ${isPicked
                                            ? 'border-red-500 ring-2 ring-red-500/40'
                                            : 'border-overlay/[0.08] hover:border-red-500/50'}`}
                                    >
                                        <div
                                            className="relative aspect-[4/3] flex items-center justify-center overflow-hidden"
                                            style={{ backgroundImage: 'repeating-conic-gradient(rgba(127,127,127,0.16) 0% 25%, transparent 0% 50%)', backgroundSize: '14px 14px' }}
                                        >
                                            {video ? (
                                                <video src={asset.downloadUrl} muted playsInline preload="metadata" className="max-w-full max-h-full object-contain" />
                                            ) : (
                                                <img src={asset.downloadUrl} alt={asset.name} loading="lazy" className="max-w-full max-h-full object-contain" />
                                            )}
                                            <span
                                                className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-md border flex items-center justify-center text-[10px] font-bold transition ${isPicked
                                                    ? 'bg-red-600 border-red-600 text-white'
                                                    : 'bg-black/50 border-white/70 text-transparent opacity-0 group-hover:opacity-100'}`}
                                            >
                                                {isPicked ? (picked.length > 1 ? order + 1 : <Check size={12} strokeWidth={3} />) : null}
                                            </span>
                                            <span className="absolute top-1.5 left-1.5 bg-black/70 rounded px-1.5 py-0.5 text-[9px] text-gray-200 flex items-center gap-1">
                                                {video ? <Video size={9} /> : <ImageIcon size={9} />}
                                                {formatFileSize(asset.size)}
                                            </span>
                                        </div>
                                        <div className="px-2.5 py-2 min-w-0">
                                            <p className="text-[11.5px] font-medium text-gray-100 truncate">{asset.name}</p>
                                            <p className="text-[10px] text-ui-350 truncate">
                                                {from === 'this'
                                                    ? 'This banner'
                                                    : from === 'library'
                                                        ? 'Library upload'
                                                        : bannerName || 'Another banner'}
                                                {' · '}
                                                {formatRelativeTime(asset.createdAt)}
                                            </p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="flex items-center gap-2 flex-wrap px-5 py-3 border-t border-overlay/[0.06] bg-overlay/[0.02]">
                    <span className="text-[12px] text-ui-300" data-library-picked={pickedEntries.length}>
                        {pickedEntries.length === 0
                            ? 'Click pictures to pick them · double-click adds one right away'
                            : `${pickedEntries.length} picked`}
                    </span>
                    {pickedEntries.length > 0 && (
                        <button onClick={() => setPicked([])} className="text-[12px] text-ui-400 hover:text-gray-100">Clear</button>
                    )}
                    <div className="flex-1" />
                    {replaceTarget && (
                        <button
                            onClick={() => void replace()}
                            disabled={!canReplace || busy !== null}
                            data-library-replace
                            title={canReplace ? 'Show this picture in the selected image layer' : 'Pick exactly one image to replace the selected one'}
                            className="h-8 inline-flex items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold border border-overlay/[0.14] text-gray-50 hover:bg-overlay/[0.06] disabled:opacity-40 transition"
                        >
                            {busy === 'replace' ? <Loader2 size={13} className="animate-spin" /> : <Replace size={13} />}
                            Replace selected image
                        </button>
                    )}
                    <button
                        onClick={() => void addToCanvas(pickedEntries.map((e) => e.asset))}
                        disabled={pickedEntries.length === 0 || busy !== null}
                        data-library-add
                        className="h-8 inline-flex items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-40 transition"
                    >
                        {busy === 'add' ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                        {pickedEntries.length > 1 ? `Add ${pickedEntries.length} to canvas` : 'Add to canvas'}
                    </button>
                </div>
            </div>
        </div>
    );
};
