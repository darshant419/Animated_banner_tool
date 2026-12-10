import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    Check,
    ChevronDown,
    Loader2,
    Maximize2,
    Minimize2,
    Pause,
    PenSquare,
    Play,
    RotateCcw,
    SkipBack,
    SlidersHorizontal,
} from 'lucide-react';
import { loadProject, type FirebaseProject } from '../services/projectService';
import type { Artboard } from '../store/designStore';
import { buildBannerPackage, buildPreviewHtml } from '../utils/bannerPackage';
import { sendPreviewCommand, withPreviewControls } from '../utils/previewClock';
import { bannerTypeLabel } from '../services/projectFolders';
import { navigate } from '../router/hashRouter';

interface BannerPreviewPageProps {
    /** Project id from the `#/banners/:id/preview` route. */
    id: string;
}

/** Height of every preview stage; banners are scaled down to fit it. */
const STAGE_HEIGHT = 550;
const STAGE_PADDING = 24;
const STAGE_MIN_WIDTH = 360;
const STAGE_MAX_BANNER_WIDTH = 1100;

/** Every size of the project; old projects without artboards have one size. */
const getBoards = (project: FirebaseProject): Artboard[] =>
    project.artboards.length > 0
        ? project.artboards
        : [{ id: 'art-1', label: `${project.canvasWidth}x${project.canvasHeight}`, width: project.canvasWidth, height: project.canvasHeight, elements: project.elements }];

const isTypingTarget = (target: EventTarget | null): boolean => {
    const el = target as HTMLElement | null;
    return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
};

/**
 * Review page for a banner: every size plays side by side, built from the
 * same export pipeline as the ZIP. Sizes can be filtered, and all of them
 * restarted together or paused / resumed together (or one at a time).
 */
export const BannerPreviewPage: React.FC<BannerPreviewPageProps> = ({ id }) => {
    const [project, setProject] = useState<FirebaseProject | null>(null);
    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [htmlByBoard, setHtmlByBoard] = useState<Record<string, string>>({});
    const [hidden, setHidden] = useState<Set<string>>(new Set());
    const [paused, setPaused] = useState<Set<string>>(new Set());
    const [runKey, setRunKey] = useState(0);
    const [cardRuns, setCardRuns] = useState<Record<string, number>>({});
    const [actualSize, setActualSize] = useState(false);
    const [filterOpen, setFilterOpen] = useState(false);
    const frames = useRef<Map<string, HTMLIFrameElement>>(new Map());
    const filterRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const loaded = await loadProject(id);
                if (cancelled) return;
                if (loaded) setProject(loaded);
                else setNotFound(true);
            } catch (err) {
                console.error('Failed to load banner:', err);
                if (!cancelled) setNotFound(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [id]);

    const boards = useMemo(() => (project ? getBoards(project) : []), [project]);

    // Build every size's exported HTML (images inlined so the sandboxed frame can show them).
    useEffect(() => {
        if (!project) return;
        let cancelled = false;
        boards.forEach(async (board) => {
            try {
                const pkg = await buildBannerPackage({
                    canvasWidth: board.width,
                    canvasHeight: board.height,
                    canvasBackground: project.canvasBackground,
                    canvasBackgroundImage: project.canvasBackgroundImage,
                    totalDuration: project.totalDuration,
                    loop: project.loop,
                    elements: board.elements,
                    useAsClickTag: project.useAsClickTag,
                    clickTagUrl: project.clickTagUrl,
                    clickTagTarget: project.clickTagTarget,
                    inlineRemoteImages: true,
                });
                if (cancelled) return;
                const html = withPreviewControls(buildPreviewHtml(pkg));
                setHtmlByBoard((prev) => ({ ...prev, [board.id]: html }));
            } catch (err) {
                console.error(`Failed to build preview for ${board.label}:`, err);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [project, boards]);

    const visibleBoards = boards.filter((b) => !hidden.has(b.id));
    const allPaused = visibleBoards.length > 0 && visibleBoards.every((b) => paused.has(b.id));

    // Restarting reloads every frame at once, so all sizes start in sync.
    const restartAll = useCallback(() => {
        setPaused(new Set());
        setCardRuns({});
        setRunKey((k) => k + 1);
    }, []);

    const setAllPaused = useCallback(
        (pause: boolean) => {
            visibleBoards.forEach((b) => sendPreviewCommand(frames.current.get(b.id), pause ? 'pause' : 'play'));
            setPaused(pause ? new Set(boards.map((b) => b.id)) : new Set());
        },
        [visibleBoards, boards],
    );

    const togglePaused = (boardId: string) => {
        const pause = !paused.has(boardId);
        sendPreviewCommand(frames.current.get(boardId), pause ? 'pause' : 'play');
        setPaused((prev) => {
            const next = new Set(prev);
            if (pause) next.add(boardId);
            else next.delete(boardId);
            return next;
        });
    };

    const restartOne = (boardId: string) => {
        setPaused((prev) => {
            const next = new Set(prev);
            next.delete(boardId);
            return next;
        });
        setCardRuns((prev) => ({ ...prev, [boardId]: (prev[boardId] || 0) + 1 }));
    };

    const toggleHidden = (boardId: string) =>
        setHidden((prev) => {
            const next = new Set(prev);
            if (next.has(boardId)) next.delete(boardId);
            else if (boards.length - next.size > 1) next.add(boardId); // keep at least one size
            return next;
        });

    // Space: pause / play all · R: restart all.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.code === 'Space') {
                e.preventDefault();
                setAllPaused(!allPaused);
            } else if (e.key === 'r' || e.key === 'R') {
                restartAll();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [allPaused, setAllPaused, restartAll]);

    useEffect(() => {
        if (!filterOpen) return;
        const onDown = (e: MouseEvent) => {
            if (!filterRef.current?.contains(e.target as Node)) setFilterOpen(false);
        };
        window.addEventListener('mousedown', onDown);
        return () => window.removeEventListener('mousedown', onDown);
    }, [filterOpen]);

    if (loading || notFound || !project) {
        return (
            <div className="min-h-screen bg-ui-750 text-gray-100 flex flex-col items-center justify-center gap-3">
                {loading ? (
                    <>
                        <Loader2 size={24} className="animate-spin text-gray-400" />
                        <span className="text-sm text-gray-400">Loading preview...</span>
                    </>
                ) : (
                    <>
                        <h2 className="text-lg font-semibold text-gray-100">Banner not found</h2>
                        <p className="text-sm text-gray-400">It may have been deleted or the link is incorrect.</p>
                        <button onClick={() => navigate('/banners')} className="mt-2 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700">
                            Back to banners
                        </button>
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-ui-750 text-gray-100 flex flex-col" data-preview-page>
            {/* Header: back · where it lives / name · Preview · Edit */}
            <header className="h-14 bg-ui-925/95 backdrop-blur-xl border-b border-overlay/[0.06] grid grid-cols-[1fr_auto_1fr] items-center px-3 sm:px-4 gap-3 sticky top-0 z-30">
                <div className="flex items-center gap-3 min-w-0">
                    <button
                        onClick={() => navigate(`/banners/${project.id}`)}
                        className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg border border-ui-600 text-gray-300 hover:text-gray-50 hover:border-gray-400 transition"
                        title="Back to banner page"
                        aria-label="Back to banner page"
                    >
                        <ArrowLeft size={16} />
                    </button>
                    <div className="min-w-0 text-[13px] truncate" data-preview-title>
                        <span className="text-gray-400">{project.client || bannerTypeLabel(project.mode)} / </span>
                        <span className="text-gray-100 font-medium">{project.name}</span>
                    </div>
                </div>
                <h1 className="text-base font-semibold text-gray-50">Preview</h1>
                <div className="flex justify-end">
                    <button
                        onClick={() => navigate(`/builder/${project.id}`)}
                        className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[13px] font-medium border border-red-500/70 text-red-500 hover:bg-red-500/10 transition"
                    >
                        <PenSquare size={14} /> Edit
                    </button>
                </div>
            </header>

            {/* Toolbar: size filter · fit / actual size · restart all · pause all */}
            <div className="flex items-center gap-3 px-3 sm:px-4 py-3 border-b border-overlay/[0.06] bg-ui-850/60 flex-wrap">
                <span className="text-[13px] text-gray-400">Filter</span>
                <div className="relative" ref={filterRef}>
                    <button
                        onClick={() => setFilterOpen((v) => !v)}
                        className="flex items-center gap-2 pl-3 pr-2 h-9 min-w-[190px] rounded-md bg-ui-800 border border-ui-650 text-[13px] text-gray-200 hover:border-gray-400 transition"
                        aria-haspopup="listbox"
                        aria-expanded={filterOpen}
                        data-size-filter
                    >
                        <SlidersHorizontal size={14} className="text-gray-400" />
                        <span>Sizes ({visibleBoards.length}{hidden.size ? ` of ${boards.length}` : ''})</span>
                        <ChevronDown size={14} className="ml-auto text-gray-400" />
                    </button>
                    {filterOpen && (
                        <div className="absolute left-0 top-full mt-1 z-40 w-64 rounded-lg bg-ui-850 border border-ui-600 shadow-xl p-1" role="listbox" aria-multiselectable="true">
                            <button
                                onClick={() => setHidden(new Set())}
                                className="w-full text-left px-3 py-2 text-[12px] text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.06] rounded-md"
                            >
                                Show all sizes
                            </button>
                            <div className="my-1 h-px bg-overlay/[0.06]" />
                            {boards.map((board) => {
                                const shown = !hidden.has(board.id);
                                return (
                                    <button
                                        key={board.id}
                                        role="option"
                                        aria-selected={shown}
                                        onClick={() => toggleHidden(board.id)}
                                        className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-gray-200 hover:bg-overlay/[0.06] rounded-md"
                                    >
                                        <span className={`w-4 h-4 rounded border flex items-center justify-center ${shown ? 'bg-red-600 border-red-600 text-white' : 'border-ui-500'}`}>
                                            {shown && <Check size={11} strokeWidth={3} />}
                                        </span>
                                        <span className="truncate">{board.label}</span>
                                        <span className="ml-auto text-[11px] text-gray-500 shrink-0">{board.width}×{board.height}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
                <span className="text-[12px] text-gray-500 hidden sm:inline">
                    {project.totalDuration}s · {project.loop ? 'loops' : 'plays once'}
                </span>

                <div className="ml-auto flex items-center gap-2">
                    <button
                        onClick={() => setActualSize((v) => !v)}
                        className="flex items-center gap-1.5 h-9 px-3 rounded-full border border-ui-600 text-[12px] text-gray-300 hover:text-gray-50 hover:border-gray-400 transition"
                        title={actualSize ? 'Scale banners to fit' : 'Show banners at 100%'}
                    >
                        {actualSize ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                        {actualSize ? 'Fit' : '100%'}
                    </button>
                    <button
                        onClick={restartAll}
                        className="w-9 h-9 flex items-center justify-center rounded-full text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.08] transition"
                        title="Restart all (R)"
                        aria-label="Restart all"
                        data-restart-all
                    >
                        <SkipBack size={16} />
                    </button>
                    <button
                        onClick={() => setAllPaused(!allPaused)}
                        className="flex items-center gap-1.5 h-9 px-4 rounded-full border border-ui-600 text-[13px] font-medium text-gray-100 hover:border-gray-400 transition"
                        title={allPaused ? 'Play all (Space)' : 'Pause all (Space)'}
                        data-pause-all
                    >
                        {allPaused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
                        {allPaused ? 'Play all' : 'Pause all'}
                    </button>
                </div>
            </div>

            {/* One card per size */}
            <main className="flex-1 p-3 sm:p-4">
                <div className="flex flex-wrap gap-1 items-start">
                    {visibleBoards.map((board) => {
                        const scale = actualSize
                            ? 1
                            : Math.min(1, (STAGE_HEIGHT - STAGE_PADDING * 2) / board.height, STAGE_MAX_BANNER_WIDTH / board.width);
                        const w = Math.round(board.width * scale);
                        const h = Math.round(board.height * scale);
                        const stageHeight = Math.max(STAGE_HEIGHT, h + STAGE_PADDING * 2);
                        const stageWidth = Math.max(STAGE_MIN_WIDTH, w + STAGE_PADDING * 2);
                        const html = htmlByBoard[board.id];
                        const isPaused = paused.has(board.id);
                        return (
                            <section key={board.id} className="bg-ui-850 p-2 sm:p-3 rounded-sm" data-preview-card={board.label}>
                                <div
                                    className="group relative bg-ui-800 flex items-center justify-center overflow-hidden"
                                    style={{ width: stageWidth, height: stageHeight }}
                                >
                                    {html ? (
                                        <div className="relative overflow-hidden bg-white shadow-sm" style={{ width: w, height: h }}>
                                            <iframe
                                                key={`${runKey}-${cardRuns[board.id] || 0}`}
                                                ref={(node) => {
                                                    if (node) frames.current.set(board.id, node);
                                                    else frames.current.delete(board.id);
                                                }}
                                                onLoad={(e) => {
                                                    // A frame (re)loaded while its card is paused starts paused too.
                                                    if (paused.has(board.id)) sendPreviewCommand(e.currentTarget, 'pause');
                                                }}
                                                title={`${board.label} preview`}
                                                srcDoc={html}
                                                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                                                scrolling="no"
                                                style={{
                                                    width: board.width,
                                                    height: board.height,
                                                    border: 0,
                                                    display: 'block',
                                                    transform: `scale(${scale})`,
                                                    transformOrigin: '0 0',
                                                }}
                                            />
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center gap-2 text-gray-500">
                                            <Loader2 size={18} className="animate-spin" />
                                            <span className="text-[11px]">Building {board.width}×{board.height}...</span>
                                        </div>
                                    )}

                                    {html && (
                                        <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                                            <button
                                                onClick={() => restartOne(board.id)}
                                                className="w-8 h-8 flex items-center justify-center rounded-full bg-ui-925/90 border border-ui-600 text-gray-200 hover:text-gray-50 shadow"
                                                title="Restart this size"
                                                aria-label={`Restart ${board.label}`}
                                            >
                                                <RotateCcw size={13} />
                                            </button>
                                            <button
                                                onClick={() => togglePaused(board.id)}
                                                className="w-8 h-8 flex items-center justify-center rounded-full bg-ui-925/90 border border-ui-600 text-gray-200 hover:text-gray-50 shadow"
                                                title={isPaused ? 'Play this size' : 'Pause this size'}
                                                aria-label={`${isPaused ? 'Play' : 'Pause'} ${board.label}`}
                                            >
                                                {isPaused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
                                            </button>
                                        </div>
                                    )}
                                    {isPaused && (
                                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-ui-925/90 border border-ui-600 text-[10px] font-semibold text-gray-300">
                                            Paused
                                        </span>
                                    )}
                                </div>
                                <div className="mt-3 mb-1 text-[13px]">
                                    <span className="text-gray-100">{board.label}</span>
                                    <span className="text-gray-500"> - {board.width} x {board.height} px</span>
                                    {scale < 1 && <span className="text-gray-600 text-[11px]"> · {Math.round(scale * 100)}%</span>}
                                </div>
                            </section>
                        );
                    })}
                </div>
            </main>
        </div>
    );
};
