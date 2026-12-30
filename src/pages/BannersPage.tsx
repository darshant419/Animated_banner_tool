import React, { useEffect, useMemo, useState } from 'react';
import {
    ArrowUpRight,
    ChevronDown,
    ChevronRight,
    Clock,
    Copy,
    Eye,
    Folder,
    FolderInput,
    FolderOpen,
    Layout,
    Loader2,
    MonitorPlay,
    PenSquare,
    Plus,
    Search,
    Trash2,
} from 'lucide-react';
import { DashboardShell } from '../components/Shell/DashboardShell';
import { TemplateThumb } from '../components/Templates/TemplateThumb';
import { MoveProjectDialog } from '../components/Projects/MoveProjectDialog';
import { LoadError } from '../components/Projects/LoadError';
import { useAccess } from '../access/useAccess';
import {
    deleteProject,
    listProjects,
    loadProject,
    saveProjectToFirestore,
    type ProjectSummary,
} from '../services/projectService';
import {
    BANNER_TYPES,
    BRAND_TYPES,
    UNASSIGNED,
    UNASSIGNED_KEY,
    bannerTypeLabel,
    brandLabel,
    countInFolder,
    folderPathLabel,
    isBrandType,
    isInFolder,
    listClients,
    type BannerType,
    type BrandType,
} from '../services/projectFolders';
import { isFirebaseConfigured } from '../services/firebase';
import { navigate } from '../router/hashRouter';
import { useHashRoute } from '../router/useHashRoute';
import { formatRelativeTime } from '../utils/format';
import { CreatorBadge } from '../components/Projects/CreatorBadge';

/** Where the browser is: banner type → client → branded / unbranded. */
interface Scope {
    type?: BannerType;
    client?: string;
    brand?: BrandType | typeof UNASSIGNED_KEY;
}

const scopeFromQuery = (query: Record<string, string>): Scope => {
    const type = query.type === 'emr' || query.type === 'animated' ? query.type : undefined;
    const client = type && query.client ? query.client : undefined;
    const brand = client && (isBrandType(query.brand) || query.brand === UNASSIGNED_KEY) ? query.brand as Scope['brand'] : undefined;
    return { type, client, brand };
};

const scopeRoute = (scope: Scope) => {
    const params = new URLSearchParams();
    if (scope.type) params.set('type', scope.type);
    if (scope.type && scope.client) params.set('client', scope.client);
    if (scope.type && scope.client && scope.brand) params.set('brand', scope.brand);
    const query = params.toString();
    return query ? `/banners?${query}` : '/banners';
};

const clientName = (key: string) => (key === UNASSIGNED_KEY ? UNASSIGNED : key);
const brandName = (key: string) => (key === UNASSIGNED_KEY ? UNASSIGNED : brandLabel(key as BrandType));

/** "New banner" link that pre-selects the folder being browsed. */
const newProjectRoute = (scope: Scope) => {
    const params = new URLSearchParams();
    if (scope.type) params.set('mode', scope.type);
    if (scope.client && scope.client !== UNASSIGNED_KEY) params.set('client', scope.client);
    if (scope.brand && scope.brand !== UNASSIGNED_KEY) params.set('brand', scope.brand);
    const query = params.toString();
    return query ? `/new?${query}` : '/new';
};

/**
 * "My Banners" as a folder structure:
 * Banner type (EMR / Animated) → Client → Branded / Unbranded → Projects.
 * Each project opens its own page; "Edit" opens its canvas board.
 */
export const BannersPage: React.FC = () => {
    const { canDeleteBanner } = useAccess();
    const { query } = useHashRoute();
    const scope = scopeFromQuery(query);
    const [projects, setProjects] = useState<ProjectSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [search, setSearch] = useState('');
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    const [moving, setMoving] = useState<ProjectSummary | null>(null);
    /** Tree nodes opened by hand (the current path is always open). */
    const [expanded, setExpanded] = useState<Set<string>>(new Set());

    const isCloud = isFirebaseConfigured();

    const fetchProjects = async () => {
        setLoading(true);
        setLoadFailed(false);
        try {
            setProjects(await listProjects());
        } catch (err) {
            console.error('Failed to load banners:', err);
            setLoadFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchProjects();
    }, []);

    const clients = useMemo(() => listClients(projects), [projects]);

    /** Client folders of a banner type: every known client, plus Unassigned when used. */
    const clientKeys = (type: BannerType) => {
        const keys = [...clients];
        if (countInFolder(projects, { type, client: UNASSIGNED_KEY }) > 0) keys.push(UNASSIGNED_KEY);
        return keys;
    };
    /** Brand folders of a client: Branded, Unbranded, plus Unassigned when used. */
    const brandKeys = (type: BannerType, client: string): string[] => {
        const keys: string[] = BRAND_TYPES.map((b) => b.id);
        if (countInFolder(projects, { type, client, brand: UNASSIGNED_KEY }) > 0) keys.push(UNASSIGNED_KEY);
        return keys;
    };

    const level: 'types' | 'clients' | 'brands' | 'projects' = !scope.type
        ? 'types'
        : !scope.client
            ? 'clients'
            : scope.brand
                ? 'projects'
                : 'brands';

    const searchTerm = search.trim().toLowerCase();
    const inScope = projects.filter((p) => isInFolder(p, scope));
    const searchResults = searchTerm ? inScope.filter((p) => p.name.toLowerCase().includes(searchTerm)) : [];

    const handleDuplicate = async (e: React.MouseEvent, project: ProjectSummary) => {
        e.stopPropagation();
        setActionLoading(project.id);
        try {
            const full = await loadProject(project.id);
            if (!full) return;
            await saveProjectToFirestore({ ...full, id: undefined, name: `${full.name} (Copy)` });
            await fetchProjects();
        } catch (err) {
            console.error('Failed to duplicate banner:', err);
            alert('Failed to duplicate banner.');
        } finally {
            setActionLoading(null);
        }
    };

    const handleDelete = async (e: React.MouseEvent, project: ProjectSummary) => {
        e.stopPropagation();
        if (!confirm(`Delete "${project.name}"? This cannot be undone.`)) return;
        setActionLoading(project.id);
        try {
            await deleteProject(project.id);
            await fetchProjects();
        } catch (err) {
            console.error('Failed to delete banner:', err);
            alert('Failed to delete banner.');
        } finally {
            setActionLoading(null);
        }
    };

    // ── Breadcrumb ────────────────────────────────────────────────────────
    const crumbs: Array<{ label: string; scope: Scope }> = [{ label: 'All banners', scope: {} }];
    if (scope.type) crumbs.push({ label: bannerTypeLabel(scope.type), scope: { type: scope.type } });
    if (scope.type && scope.client) crumbs.push({ label: clientName(scope.client), scope: { type: scope.type, client: scope.client } });
    if (scope.type && scope.client && scope.brand) crumbs.push({ label: brandName(scope.brand), scope });

    // ── Folder cards for the current level ────────────────────────────────
    const folders: Array<{ key: string; label: string; detail: string; count: number; scope: Scope; muted?: boolean }> = [];
    if (level === 'types') {
        BANNER_TYPES.forEach((t) => {
            const count = countInFolder(projects, { type: t.id });
            folders.push({ key: t.id, label: t.label, detail: `${clients.length} clients`, count, scope: { type: t.id } });
        });
    } else if (level === 'clients' && scope.type) {
        const type = scope.type;
        clientKeys(type).forEach((key) => {
            folders.push({
                key,
                label: clientName(key),
                detail: key === UNASSIGNED_KEY ? 'Projects saved before folders' : 'Branded · Unbranded',
                count: countInFolder(projects, { type, client: key }),
                scope: { type, client: key },
                muted: key === UNASSIGNED_KEY,
            });
        });
    } else if (level === 'brands' && scope.type && scope.client) {
        const { type, client } = scope;
        brandKeys(type, client).forEach((key) => {
            folders.push({
                key,
                label: brandName(key),
                detail: clientName(client),
                count: countInFolder(projects, { type, client, brand: key as Scope['brand'] }),
                scope: { type, client, brand: key as Scope['brand'] },
                muted: key === UNASSIGNED_KEY,
            });
        });
    }

    const toggle = (key: string) =>
        setExpanded((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    // ── Tree (left) ───────────────────────────────────────────────────────
    const treeRow = (opts: {
        id: string;
        depth: number;
        label: string;
        count: number;
        target: Scope;
        expandable: boolean;
        open: boolean;
        active: boolean;
        muted?: boolean;
    }) => (
        <div
            key={opts.id}
            className={`group flex items-center gap-1 h-8 rounded-md pr-2 text-[13px] cursor-pointer transition ${opts.active
                ? 'bg-red-500/10 text-red-400'
                : 'text-gray-300 hover:bg-overlay/[0.05] hover:text-gray-50'}`}
            style={{ paddingLeft: 6 + opts.depth * 14 }}
            onClick={() => navigate(scopeRoute(opts.target))}
            data-tree-node={opts.id}
        >
            {opts.expandable ? (
                <button
                    type="button"
                    aria-label={opts.open ? `Collapse ${opts.label}` : `Expand ${opts.label}`}
                    aria-expanded={opts.open}
                    onClick={(e) => { e.stopPropagation(); toggle(opts.id); }}
                    className="h-5 w-5 shrink-0 flex items-center justify-center rounded text-gray-500 hover:text-gray-200"
                >
                    {opts.open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
            ) : (
                <span className="w-5 shrink-0" />
            )}
            {opts.open ? <FolderOpen size={14} className="shrink-0" /> : <Folder size={14} className="shrink-0" />}
            <span className={`truncate ${opts.muted ? 'italic text-gray-500' : ''}`}>{opts.label}</span>
            <span className="ml-auto text-[11px] tabular-nums text-gray-500">{opts.count}</span>
        </div>
    );

    const tree = (
        <nav aria-label="Banner folders" className="space-y-0.5">
            {treeRow({ id: 'root', depth: 0, label: 'All banners', count: projects.length, target: {}, expandable: false, open: true, active: level === 'types' })}
            {BANNER_TYPES.map((t) => {
                const typeOpen = scope.type === t.id || expanded.has(t.id);
                return (
                    <React.Fragment key={t.id}>
                        {treeRow({
                            id: t.id, depth: 1, label: t.label, count: countInFolder(projects, { type: t.id }),
                            target: { type: t.id }, expandable: true, open: typeOpen, active: level === 'clients' && scope.type === t.id,
                        })}
                        {typeOpen && clientKeys(t.id).map((client) => {
                            const clientId = `${t.id}/${client}`;
                            const isUnassigned = client === UNASSIGNED_KEY;
                            const clientOpen = !isUnassigned && ((scope.type === t.id && scope.client === client) || expanded.has(clientId));
                            return (
                                <React.Fragment key={clientId}>
                                    {treeRow({
                                        id: clientId, depth: 2, label: clientName(client), count: countInFolder(projects, { type: t.id, client }),
                                        target: { type: t.id, client },
                                        expandable: !isUnassigned, open: clientOpen, muted: isUnassigned,
                                        active: scope.type === t.id && scope.client === client && (isUnassigned || !scope.brand),
                                    })}
                                    {clientOpen && brandKeys(t.id, client).map((brand) => treeRow({
                                        id: `${clientId}/${brand}`, depth: 3, label: brandName(brand),
                                        count: countInFolder(projects, { type: t.id, client, brand: brand as Scope['brand'] }),
                                        target: { type: t.id, client, brand: brand as Scope['brand'] }, expandable: false, open: false,
                                        muted: brand === UNASSIGNED_KEY,
                                        active: scope.type === t.id && scope.client === client && scope.brand === brand,
                                    }))}
                                </React.Fragment>
                            );
                        })}
                    </React.Fragment>
                );
            })}
        </nav>
    );

    // The Unassigned client has no brand level: show its projects directly.
    const showProjects = level === 'projects' || (level === 'brands' && scope.client === UNASSIGNED_KEY);
    const listed = searchTerm ? searchResults : showProjects ? inScope : [];
    const scopeTitle = crumbs[crumbs.length - 1].label;

    return (
        <DashboardShell activePath="/banners">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-gray-50">My Banners</h1>
                        <p className="mt-1 text-sm text-gray-400">
                            Banner type › Client › Branded / Unbranded › Project. {projects.length} project{projects.length !== 1 ? 's' : ''} in total.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <span
                            className={`text-[10px] px-2 py-1 rounded-full font-bold border ${isCloud
                                ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'}`}
                        >
                            {isCloud ? 'Firestore synced' : 'Local storage'}
                        </span>
                        <button
                            onClick={() => navigate(newProjectRoute(scope))}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700 transition"
                            data-new-project
                        >
                            <Plus size={13} />
                            {scope.type ? `New project in ${scopeTitle}` : 'Create banner'}
                        </button>
                    </div>
                </div>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6">
                    <aside className="hidden md:block rounded-xl border border-ui-600 bg-ui-850 p-2 self-start sticky top-4 max-h-[calc(100vh-120px)] overflow-y-auto">
                        {tree}
                    </aside>

                    <section className="min-w-0">
                        <div className="flex items-center gap-3 flex-wrap">
                            <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm flex-wrap min-w-0" data-breadcrumb>
                                {crumbs.map((crumb, i) => {
                                    const last = i === crumbs.length - 1;
                                    return (
                                        <React.Fragment key={crumb.label + i}>
                                            {i > 0 && <ChevronRight size={14} className="text-gray-600" />}
                                            {last ? (
                                                <span className="font-semibold text-gray-50">{crumb.label}</span>
                                            ) : (
                                                <button type="button" onClick={() => navigate(scopeRoute(crumb.scope))} className="text-gray-400 hover:text-gray-50">
                                                    {crumb.label}
                                                </button>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </nav>
                            <div className="relative ml-auto w-full sm:w-64">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder={scope.type ? `Search in ${scopeTitle}…` : 'Search all banners…'}
                                    className="w-full pl-9 pr-3 py-2 text-sm bg-ui-850 border border-ui-600 rounded-md text-gray-100 focus:border-red-500 focus:outline-none"
                                />
                            </div>
                        </div>

                        {loading ? (
                            <div className="mt-16 flex flex-col items-center text-gray-400 gap-3">
                                <Loader2 size={22} className="animate-spin" />
                                <span className="text-sm">Loading banners...</span>
                            </div>
                        ) : loadFailed ? (
                            <LoadError onRetry={fetchProjects} className="mt-16" />
                        ) : (
                            <>
                                {!searchTerm && folders.length > 0 && !showProjects && (
                                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4" data-folder-grid>
                                        {folders.map((folder) => (
                                            <button
                                                key={folder.key}
                                                type="button"
                                                onClick={() => navigate(scopeRoute(folder.scope))}
                                                className="group text-left rounded-xl border border-ui-600 bg-ui-850 p-4 hover:border-red-500/60 hover:bg-ui-800 transition flex items-center gap-3"
                                                data-folder={folder.label}
                                            >
                                                <span className={`h-11 w-11 shrink-0 rounded-lg flex items-center justify-center ${folder.muted
                                                    ? 'bg-ui-700 text-gray-400'
                                                    : 'bg-red-500/10 text-red-400 group-hover:bg-red-500/20'}`}>
                                                    <Folder size={20} />
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className={`block font-semibold text-sm truncate ${folder.muted ? 'text-gray-400 italic' : 'text-gray-100'}`}>{folder.label}</span>
                                                    <span className="block text-[11px] text-gray-500 truncate">{folder.detail}</span>
                                                </span>
                                                <span className="text-[11px] text-gray-400 tabular-nums whitespace-nowrap">
                                                    {folder.count} project{folder.count !== 1 ? 's' : ''}
                                                </span>
                                                <ChevronRight size={16} className="text-gray-600 group-hover:text-red-400" />
                                            </button>
                                        ))}
                                    </div>
                                )}

                                {(searchTerm || showProjects) && (listed.length === 0 ? (
                                    <div className="mt-16 flex flex-col items-center text-center gap-2">
                                        <FolderOpen size={30} className="text-gray-600" />
                                        <h3 className="text-gray-200 font-semibold">
                                            {searchTerm ? 'No banners match your search' : `No projects in ${crumbs.slice(1).map((c) => c.label).join(' › ')} yet`}
                                        </h3>
                                        {!searchTerm && (
                                            <button
                                                onClick={() => navigate(newProjectRoute(scope))}
                                                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700"
                                            >
                                                <Layout size={14} /> Create a project here
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                                        {listed.map((project) => (
                                            <ProjectCard
                                                key={project.id}
                                                project={project}
                                                busy={actionLoading === project.id}
                                                showPath={!!searchTerm || scope.client === UNASSIGNED_KEY}
                                                onDuplicate={(e) => handleDuplicate(e, project)}
                                                onDelete={canDeleteBanner(project) ? (e) => handleDelete(e, project) : undefined}
                                                onMove={(e) => { e.stopPropagation(); setMoving(project); }}
                                            />
                                        ))}
                                    </div>
                                ))}
                            </>
                        )}
                    </section>
                </div>
            </div>
            {moving && (
                <MoveProjectDialog
                    key={moving.id}
                    project={moving}
                    onClose={() => setMoving(null)}
                    onMoved={() => { setMoving(null); fetchProjects(); }}
                />
            )}
        </DashboardShell>
    );
};

interface ProjectCardProps {
    project: ProjectSummary;
    busy: boolean;
    /** Show "Client · Branded" (search results, unassigned list). */
    showPath: boolean;
    onDuplicate: (e: React.MouseEvent) => void;
    /** Omitted when this person may not delete the banner. */
    onDelete?: (e: React.MouseEvent) => void;
    onMove: (e: React.MouseEvent) => void;
}

const ProjectCard: React.FC<ProjectCardProps> = ({ project, busy, showPath, onDuplicate, onDelete, onMove }) => (
    <div
        onClick={() => navigate(`/banners/${project.id}`)}
        className="group bg-ui-850 border border-ui-600 rounded-xl overflow-hidden hover:border-red-500/60 cursor-pointer transition flex flex-col"
        data-project-card={project.name}
    >
        <div className="h-36 bg-ui-900 flex items-center justify-center overflow-hidden relative">
            <TemplateThumb
                width={project.canvasWidth}
                height={project.canvasHeight}
                thumbnailUrl={project.thumbnailUrl}
                animated={project.mode === 'animated'}
                maxHeight={120}
            />
            <span
                className={`absolute top-2 left-2 text-[9px] px-1.5 py-0.5 rounded font-bold ${project.mode === 'animated'
                    ? 'bg-red-500/15 text-red-400'
                    : 'bg-emerald-500/15 text-emerald-400'}`}
            >
                {project.mode === 'animated' ? 'ANIMATED' : 'EMR'}
            </span>
        </div>

        <div className="p-3.5 flex-1 flex flex-col justify-between">
            <div>
                <h3 className="font-semibold text-sm text-gray-100 group-hover:text-red-400 transition truncate">{project.name}</h3>
                {showPath && <p className="mt-0.5 text-[11px] text-gray-400 truncate">{folderPathLabel(project)}</p>}
                <div className="flex items-center gap-2 mt-1 text-[11px] text-gray-400">
                    <span>{project.canvasWidth}×{project.canvasHeight}px</span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                        <Clock size={10} /> {formatRelativeTime(project.updatedAt)}
                    </span>
                </div>
                <CreatorBadge project={project} className="mt-1.5" />
            </div>

            <div className="flex items-center gap-1 mt-3 pt-2 border-t border-overlay/5">
                <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/builder/${project.id}`); }}
                    className="flex items-center gap-1 px-2 py-1 text-[11px] text-gray-300 hover:text-gray-50 hover:bg-overlay/10 rounded"
                    title="Open the canvas board"
                >
                    <PenSquare size={12} /> Edit
                </button>
                <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/banners/${project.id}`); }}
                    className="flex items-center gap-1 px-2 py-1 text-[11px] text-gray-300 hover:text-gray-50 hover:bg-overlay/10 rounded"
                    title="Open banner page"
                >
                    <Eye size={12} /> Page
                </button>
                <button
                    onClick={(e) => { e.stopPropagation(); navigate(`/banners/${project.id}/preview`); }}
                    className="flex items-center gap-1 px-2 py-1 text-[11px] text-gray-300 hover:text-gray-50 hover:bg-overlay/10 rounded"
                    title="Preview every size side by side"
                >
                    <MonitorPlay size={12} /> Preview
                </button>
                <div className="flex-1" />
                <button onClick={onMove} className="p-1.5 text-gray-400 hover:text-gray-50 hover:bg-overlay/10 rounded" title="Move to another client / type" aria-label="Move project">
                    <FolderInput size={13} />
                </button>
                <button onClick={onDuplicate} className="p-1.5 text-gray-400 hover:text-gray-50 hover:bg-overlay/10 rounded" title="Duplicate banner">
                    {busy ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />}
                </button>
                {onDelete && (
                    <button onClick={onDelete} className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded" title="Delete banner">
                        <Trash2 size={13} />
                    </button>
                )}
                <ArrowUpRight size={13} className="text-gray-600 group-hover:text-red-400 ml-1" />
            </div>
        </div>
    </div>
);
