import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowLeft,
    ChevronRight,
    Bookmark,
    Copy,
    Download,
    ExternalLink,
    Image as ImageIcon,
    Layers,
    Link2,
    Loader2,
    PenSquare,
    RefreshCw,
    Trash2,
    Film,
    Clock,
    MonitorPlay,
} from 'lucide-react';
import { DashboardShell } from '../components/Shell/DashboardShell';
import { useAccess } from '../access/useAccess';
import { SaveTemplateDialog, type SaveTemplateValues } from '../components/Templates/SaveTemplateDialog';
import {
    deleteProject,
    loadProject,
    saveProjectToFirestore,
    type FirebaseProject,
} from '../services/projectService';
import { saveBannerTemplate } from '../services/templateService';
import { uploadProjectThumbnail } from '../services/storageService';
import { subscribeToAssets, type FirebaseAsset } from '../services/assetService';
import { buildBannerPackage, buildPreviewHtml, zipBannerPackage } from '../utils/bannerPackage';
import { buildClickTagPlan, collectLinkSources, isSafeLinkUrl, linkKey, normalizeLinkUrl, type LinkSlot } from '../utils/bannerExport';
import { navigate } from '../router/hashRouter';
import { UNASSIGNED, UNASSIGNED_KEY, bannerTypeLabel, brandLabel } from '../services/projectFolders';
import { formatDateTime } from '../utils/format';
import { creatorName } from '../utils/creatorLabel';

interface BannerDetailPageProps {
    /** Project id from the `#/banners/:id` route. */
    id: string;
}

/**
 * The dedicated page for one created banner: live animated preview (built from
 * the same export pipeline used for the ZIP), metadata, size list and the
 * images that belong to it.
 */
export const BannerDetailPage: React.FC<BannerDetailPageProps> = ({ id }) => {
    const { canDeleteBanner } = useAccess();
    const [project, setProject] = useState<FirebaseProject | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [previewHtml, setPreviewHtml] = useState<string | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewKey, setPreviewKey] = useState(0);
    const [downloading, setDownloading] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);
    const [showTemplateDialog, setShowTemplateDialog] = useState(false);
    const [savingTemplate, setSavingTemplate] = useState(false);
    const [assets, setAssets] = useState<FirebaseAsset[]>([]);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setLoading(true);
            setNotFound(false);
            try {
                const loaded = await loadProject(id);
                if (cancelled) return;
                if (!loaded) {
                    setNotFound(true);
                } else {
                    setProject(loaded);
                }
            } catch (err) {
                console.error('Failed to load banner:', err);
                if (!cancelled) setNotFound(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [id]);

    // Assets uploaded for this banner — stored project-wise in Firestore/Storage.
    useEffect(() => {
        const unsubscribe = subscribeToAssets((loadedAssets) => {
            setAssets(loadedAssets);
        }, id);
        return () => unsubscribe();
    }, [id]);

    const buildPreview = async (target: FirebaseProject) => {
        setPreviewLoading(true);
        try {
            const pkg = await buildBannerPackage({
                canvasWidth: target.canvasWidth,
                canvasHeight: target.canvasHeight,
                canvasBackground: target.canvasBackground,
                canvasBackgroundImage: target.canvasBackgroundImage,
                totalDuration: target.totalDuration,
                loop: target.loop,
                elements: target.elements,
                useAsClickTag: target.useAsClickTag,
                clickTagUrl: target.clickTagUrl,
                clickTagTarget: target.clickTagTarget,
                inlineRemoteImages: true,
            });
            setPreviewHtml(buildPreviewHtml(pkg));
            setPreviewKey((k) => k + 1);
        } catch (err) {
            console.error('Failed to build banner preview:', err);
        } finally {
            setPreviewLoading(false);
        }
    };

    useEffect(() => {
        if (project) buildPreview(project);
    }, [project]);

    const handleDownloadHtml = async () => {
        if (!project) return;
        setDownloading(true);
        try {
            const pkg = await buildBannerPackage({
                canvasWidth: project.canvasWidth,
                canvasHeight: project.canvasHeight,
                canvasBackground: project.canvasBackground,
                canvasBackgroundImage: project.canvasBackgroundImage,
                totalDuration: project.totalDuration,
                loop: project.loop,
                elements: project.elements,
                useAsClickTag: project.useAsClickTag,
                clickTagUrl: project.clickTagUrl,
                clickTagTarget: project.clickTagTarget,
            });
            const blob = await zipBannerPackage(pkg);
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `banner-package-${project.canvasWidth}x${project.canvasHeight}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(link.href);
        } catch (err) {
            console.error('Failed to download banner package:', err);
            alert('Failed to download the banner package.');
        } finally {
            setDownloading(false);
        }
    };

    const handleDuplicate = async () => {
        if (!project) return;
        setActionLoading(true);
        try {
            const newId = await saveProjectToFirestore({
                ...project,
                id: undefined,
                name: `${project.name} (Copy)`,
            });
            navigate(`/banners/${newId}`);
        } catch (err) {
            console.error('Failed to duplicate banner:', err);
            alert('Failed to duplicate banner.');
        } finally {
            setActionLoading(false);
        }
    };

    const handleDelete = async () => {
        if (!project) return;
        if (!confirm(`Delete "${project.name}"? This cannot be undone.`)) return;

        setActionLoading(true);
        try {
            await deleteProject(project.id);
            navigate('/banners');
        } catch (err) {
            console.error('Failed to delete banner:', err);
            alert('Failed to delete banner.');
        } finally {
            setActionLoading(false);
        }
    };

    const handleSaveTemplate = async (values: SaveTemplateValues) => {
        if (!project) return;
        setSavingTemplate(true);
        try {
            const templateId = `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            let thumbnailUrl = project.thumbnailUrl;

            if (project.thumbnailUrl) {
                try {
                    thumbnailUrl = await uploadProjectThumbnail(project.thumbnailUrl, templateId);
                } catch (err) {
                    console.warn('Could not copy thumbnail for template:', err);
                }
            }

            await saveBannerTemplate({
                id: templateId,
                name: values.name,
                description: values.description,
                category: values.category,
                mode: project.mode,
                thumbnailUrl,
                canvasWidth: project.canvasWidth,
                canvasHeight: project.canvasHeight,
                totalDuration: project.totalDuration,
                loop: project.loop,
                canvasBackground: project.canvasBackground,
                canvasBackgroundImage: project.canvasBackgroundImage,
                artboards: project.artboards,
                elements: project.elements,
                imageUrls: project.imageUrls,
                useAsClickTag: project.useAsClickTag,
                clickTagUrl: project.clickTagUrl,
                clickTagTarget: project.clickTagTarget,
                sourceProjectId: project.id,
            });

            setShowTemplateDialog(false);
        } catch (err) {
            console.error('Failed to save template:', err);
            alert('Failed to save template.');
        } finally {
            setSavingTemplate(false);
        }
    };

    const bannerClickTags = useMemo(() => {
        if (!project) return [] as Array<{
            boardId: string;
            boardLabel: string;
            elementId: string;
            elementName: string;
            slot: LinkSlot;
            /** Position of the link in the ISI copy (several links share the `isiText` slot). */
            index?: number;
            url: string;
            target: '_blank' | '_self';
            name?: 'clickTag' | 'clickTag1' | 'clickTag2' | 'clickTag3' | 'clickTag4';
        }>;

        // The banner-level click tag ships once for every size, listed first.
        const bannerUrl = normalizeLinkUrl(project.clickTagUrl);
        const bannerRow = project.useAsClickTag && isSafeLinkUrl(bannerUrl)
            ? [{
                boardId: 'banner',
                boardLabel: 'all sizes',
                elementId: 'banner',
                elementName: 'Whole banner',
                slot: 'box' as const,
                index: undefined as number | undefined,
                url: bannerUrl,
                target: (project.clickTagTarget === '_self' ? '_self' : '_blank') as '_blank' | '_self',
                name: 'clickTag' as const,
            }]
            : [];

        // Legacy projects predate per-size `artboards`; fall back to the flat
        // element list using the project's canvas size as its label.
        const boards = project.artboards.length > 0
            ? project.artboards
            : [{
                id: 'art-1',
                label: `${project.canvasWidth}x${project.canvasHeight}`,
                width: project.canvasWidth,
                height: project.canvasHeight,
                elements: project.elements,
            }];

        return [
            ...bannerRow,
            ...boards.flatMap((board) => {
                const sources = collectLinkSources(board.elements);
                const plan = buildClickTagPlan(sources);
                return sources.map((source) => {
                    const owner = board.elements.find((el) => el.id === source.elementId);
                    const assignment = plan.byElementSlot[linkKey(source.elementId, source.slot, source.index)];
                    return {
                        boardId: board.id,
                        boardLabel: board.label,
                        elementId: source.elementId,
                        elementName: owner?.name || owner?.type || source.elementId,
                        slot: source.slot,
                        index: source.index,
                        url: source.url,
                        target: source.target,
                        name: assignment?.name,
                    };
                });
            }),
        ];
    }, [project]);

    const bannerImages = useMemo(() => {
        if (!project) return [] as Array<{ url: string; name: string; fromLibrary: boolean }>;
        const seen = new Set<string>();
        const list: Array<{ url: string; name: string; fromLibrary: boolean }> = [];

        for (const asset of assets) {
            if (seen.has(asset.downloadUrl)) continue;
            seen.add(asset.downloadUrl);
            list.push({ url: asset.downloadUrl, name: asset.name, fromLibrary: true });
        }

        for (const url of project.imageUrls || []) {
            if (seen.has(url)) continue;
            seen.add(url);
            const name = url.startsWith('data:') ? 'Inline image' : url.split('/').pop()?.split('?')[0] || 'Image';
            list.push({ url, name, fromLibrary: false });
        }

        return list;
    }, [project, assets]);

    if (loading) {
        return (
            <DashboardShell activePath="/banners">
                <div className="flex flex-col items-center justify-center py-32 text-gray-400 gap-3">
                    <Loader2 size={24} className="animate-spin" />
                    <span className="text-sm">Loading banner...</span>
                </div>
            </DashboardShell>
        );
    }

    if (notFound || !project) {
        return (
            <DashboardShell activePath="/banners">
                <div className="flex flex-col items-center justify-center py-32 text-center gap-2">
                    <h2 className="text-lg font-semibold text-gray-100">Banner not found</h2>
                    <p className="text-sm text-gray-400">It may have been deleted or the link is incorrect.</p>
                    <button
                        onClick={() => navigate('/banners')}
                        className="mt-2 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700"
                    >
                        Back to banners
                    </button>
                </div>
            </DashboardShell>
        );
    }

    const previewScale = Math.min(1, 760 / project.canvasWidth, 460 / project.canvasHeight);

    return (
        <DashboardShell activePath="/banners">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
                {/* Where this project lives: banner type › client › branded / unbranded */}
                <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-gray-400 flex-wrap" data-breadcrumb>
                    <button onClick={() => navigate('/banners')} className="flex items-center gap-1.5 hover:text-gray-50 transition">
                        <ArrowLeft size={13} /> All banners
                    </button>
                    {[
                        { label: bannerTypeLabel(project.mode), route: `/banners?type=${project.mode}` },
                        {
                            label: project.client || UNASSIGNED,
                            route: `/banners?type=${project.mode}&client=${encodeURIComponent(project.client || UNASSIGNED_KEY)}`,
                        },
                        ...(project.client
                            ? [{
                                label: brandLabel(project.brandType),
                                route: `/banners?type=${project.mode}&client=${encodeURIComponent(project.client)}&brand=${project.brandType || UNASSIGNED_KEY}`,
                            }]
                            : []),
                    ].map((crumb) => (
                        <React.Fragment key={crumb.route}>
                            <ChevronRight size={12} className="text-gray-600" />
                            <button onClick={() => navigate(crumb.route)} className="hover:text-gray-50 transition">{crumb.label}</button>
                        </React.Fragment>
                    ))}
                </nav>

                <div className="mt-3 flex items-start justify-between gap-4 flex-wrap">
                    <div>
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-2xl font-bold tracking-tight text-gray-50">{project.name}</h1>
                            <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                                    project.mode === 'animated'
                                        ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                }`}
                            >
                                {project.mode === 'animated' ? 'ANIMATED' : 'EMR'}
                            </span>
                        </div>
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-gray-400 flex-wrap">
                            <span>{project.canvasWidth}×{project.canvasHeight}px</span>
                            <span>·</span>
                            <span>{project.artboards.length} size{project.artboards.length !== 1 ? 's' : ''}</span>
                            <span>·</span>
                            <span>{project.totalDuration}s {project.loop ? 'loop' : 'once'}</span>
                            <span>·</span>
                            <span className="flex items-center gap-1">
                                <Clock size={10} /> updated {formatDateTime(project.updatedAt)}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                        <button
                            onClick={() => navigate(`/builder/${project.id}`)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition"
                        >
                            <PenSquare size={13} /> Open in editor
                        </button>
                        <button
                            onClick={() => navigate(`/banners/${project.id}/preview`)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-ui-600 text-gray-300 hover:border-red-500/60 hover:text-gray-50 transition"
                            data-open-preview
                        >
                            <MonitorPlay size={13} /> Preview all sizes
                        </button>
                        <button
                            onClick={() => setShowTemplateDialog(true)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-ui-600 text-gray-300 hover:border-red-500/60 hover:text-gray-50 transition"
                        >
                            <Bookmark size={13} /> Save as template
                        </button>
                        <button
                            onClick={handleDownloadHtml}
                            disabled={downloading}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-ui-600 text-gray-300 hover:border-red-500/60 hover:text-gray-50 transition disabled:opacity-40"
                        >
                            {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Download HTML
                        </button>
                        <button
                            onClick={handleDuplicate}
                            disabled={actionLoading}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-ui-600 text-gray-300 hover:border-red-500/60 hover:text-gray-50 transition disabled:opacity-40"
                        >
                            <Copy size={13} /> Duplicate
                        </button>
                        {canDeleteBanner(project) && (
                            <button
                                onClick={handleDelete}
                                disabled={actionLoading}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-ui-600 text-gray-300 hover:border-red-500/60 hover:text-red-400 transition disabled:opacity-40"
                            >
                                <Trash2 size={13} /> Delete
                            </button>
                        )}
                    </div>
                </div>

                <div className="mt-7 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6">

                    {/* Live preview built from the exported banner package */}
                    <div className="bg-ui-850 border border-ui-600 rounded-xl p-5 flex flex-col">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <Film size={15} className="text-red-500" />
                                <h2 className="text-sm font-semibold text-gray-100">Live preview</h2>
                                <span className="text-[10px] text-gray-500">exported HTML · animated</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => buildPreview(project)}
                                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] text-gray-300 border border-ui-600 hover:text-gray-50 hover:border-red-500/60 transition"
                                >
                                    <RefreshCw size={11} className={previewLoading ? 'animate-spin' : ''} /> Replay
                                </button>
                                <button
                                    onClick={() => navigate(`/builder/${project.id}`)}
                                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] text-gray-300 border border-ui-600 hover:text-gray-50 hover:border-red-500/60 transition"
                                >
                                    <ExternalLink size={11} /> Edit
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 flex items-center justify-center bg-ui-900 border border-ui-700 rounded-lg p-4 overflow-auto">
                            {previewHtml ? (
                                <div
                                    className="relative overflow-hidden rounded-md bg-white shadow-lg"
                                    style={{ width: project.canvasWidth * previewScale, height: project.canvasHeight * previewScale }}
                                >
                                    <iframe
                                        key={previewKey}
                                        title={`${project.name} preview`}
                                        srcDoc={previewHtml}
                                        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                                        scrolling="no"
                                        style={{
                                            width: project.canvasWidth,
                                            height: project.canvasHeight,
                                            border: '0',
                                            transform: `scale(${previewScale})`,
                                            transformOrigin: '50% 50%',
                                        }}
                                    />
                                </div>
                            ) : (
                                <div className="py-20 flex flex-col items-center gap-2 text-gray-500">
                                    <Loader2 size={20} className="animate-spin" />
                                    <span className="text-xs">Building preview...</span>
                                </div>
                            )}
                        </div>
                        <p className="mt-3 text-[11px] text-gray-500">
                            This is the real exported banner (index.html + css + js) rendered in an isolated frame.
                        </p>
                    </div>

                    <div className="space-y-6">
                        {/* Details */}
                        <div className="bg-ui-850 border border-ui-600 rounded-xl p-5">
                            <h2 className="text-sm font-semibold text-gray-100">Banner details</h2>
                            <dl className="mt-3 space-y-2 text-[12px]">
                                {[
                                    ['Mode', project.mode === 'animated' ? 'Animated banner' : 'EMR static banner'],
                                    ['Canvas', `${project.canvasWidth} × ${project.canvasHeight}px`],
                                    ['Duration', `${project.totalDuration}s (${project.loop ? 'loops' : 'plays once'})`],
                                    ['Background', project.canvasBackground],
                                    ...(project.createdById ? [['Created by', creatorName(project)]] : []),
                                    ['Created', formatDateTime(project.createdAt)],
                                    ['Updated', formatDateTime(project.updatedAt)],
                                    ['Version', `v${project.version}`],
                                ].map(([label, value]) => (
                                    <div key={label} className="flex items-center justify-between gap-3">
                                        <dt className="text-gray-500">{label}</dt>
                                        <dd className="text-gray-200 truncate max-w-[180px]" title={String(value)}>{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>

                        {/* Sizes */}
                        <div className="bg-ui-850 border border-ui-600 rounded-xl p-5">
                            <div className="flex items-center gap-2">
                                <Layers size={14} className="text-red-500" />
                                <h2 className="text-sm font-semibold text-gray-100">Sizes in this banner</h2>
                            </div>
                            <ul className="mt-3 space-y-2">
                                {project.artboards.map((board) => (
                                    <li
                                        key={board.id}
                                        className="flex items-center justify-between px-3 py-2 bg-ui-800 border border-ui-700 rounded-lg text-[12px]"
                                    >
                                        <span className="text-gray-200 truncate">{board.label}</span>
                                        <span className="text-gray-500 shrink-0 ml-3">
                                            {board.width}×{board.height} · {board.elements.length} layers
                                        </span>
                                    </li>
                                ))}
                                {project.artboards.length === 0 && (
                                    <li className="text-[12px] text-gray-500">{project.canvasWidth}×{project.canvasHeight} (single size)</li>
                                )}
                            </ul>
                        </div>

                        {/* Click tags & links on every size */}
                        <div className="bg-ui-850 border border-ui-600 rounded-xl p-5">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Link2 size={14} className="text-red-500" />
                                    <h2 className="text-sm font-semibold text-gray-100">Click tags & links</h2>
                                </div>
                                <span className="text-[11px] text-gray-500">{bannerClickTags.length}</span>
                            </div>

                            {bannerClickTags.length === 0 ? (
                                <p className="mt-3 text-[12px] text-gray-500">
                                    No links yet — open the banner in the editor, select an element and set its link URL under “Click Tag / Link”.
                                </p>
                            ) : (
                                <ul className="mt-3 space-y-2">
                                    {bannerClickTags.map((clickTag) => (
                                        <li
                                            key={`${clickTag.boardId}:${linkKey(clickTag.elementId, clickTag.slot, clickTag.index)}`}
                                            className="px-3 py-2 bg-ui-800 border border-ui-700 rounded-lg text-[12px]"
                                        >
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <Link2 size={11} className="text-emerald-400 shrink-0" />
                                                <span className="text-gray-200 truncate">{clickTag.elementName}</span>
                                                <span className="ml-auto text-[9px] uppercase tracking-wide text-gray-500 shrink-0">
                                                    {clickTag.elementId === 'banner' ? 'banner' : clickTag.slot === 'box' ? 'element' : clickTag.slot === 'isiLogo' ? 'ISI logo' : 'ISI link'}
                                                    {project.artboards.length > 0 && clickTag.elementId !== 'banner' ? ` · ${clickTag.boardLabel}` : ''}
                                                </span>
                                            </div>
                                            <div className="mt-0.5 text-[10px] text-gray-400 truncate" title={clickTag.url}>
                                                {clickTag.url}
                                            </div>
                                            <div className="mt-0.5 text-[10px]">
                                                {clickTag.name
                                                    ? <span className="text-emerald-400 font-mono">window.{clickTag.name}</span>
                                                    : <span className="text-gray-500">direct href</span>}
                                                <span className="text-gray-600"> · {clickTag.target === '_self' ? 'same window' : 'new tab'}</span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        {/* Images belonging to this banner */}
                        <div className="bg-ui-850 border border-ui-600 rounded-xl p-5">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <ImageIcon size={14} className="text-red-500" />
                                    <h2 className="text-sm font-semibold text-gray-100">Images in this banner</h2>
                                </div>
                                <span className="text-[11px] text-gray-500">{bannerImages.length}</span>
                            </div>

                            {bannerImages.length === 0 ? (
                                <p className="mt-3 text-[12px] text-gray-500">
                                    No images stored yet — upload images from the editor and save the banner to keep them here.
                                </p>
                            ) : (
                                <div className="mt-3 grid grid-cols-3 gap-2">
                                    {bannerImages.map((image) => (
                                        <a
                                            key={image.url}
                                            href={image.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="group relative aspect-square rounded-lg overflow-hidden border border-ui-700 bg-ui-900"
                                            title={`${image.name}${image.fromLibrary ? ' (asset library)' : ''}`}
                                        >
                                            <img src={image.url} alt={image.name} className="w-full h-full object-cover" loading="lazy" />
                                            <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[9px] text-gray-300 px-1.5 py-1 truncate opacity-0 group-hover:opacity-100 transition">
                                                {image.name}
                                            </span>
                                        </a>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <SaveTemplateDialog
                isOpen={showTemplateDialog}
                defaultName={`${project.name} Template`}
                isSaving={savingTemplate}
                onClose={() => setShowTemplateDialog(false)}
                onSubmit={handleSaveTemplate}
            />
        </DashboardShell>
    );
};
