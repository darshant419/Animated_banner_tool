import React, { useState, useEffect } from 'react';
import { Toolbar, type ToolType } from '../Toolbar/Toolbar';
import { InsertPanel } from '../InsertPanel/InsertPanel';
import { PropertiesPanel } from '../PropertiesPanel/PropertiesPanel';
import { DesignCanvas } from '../Canvas/DesignCanvas';
import { useShallow } from 'zustand/react/shallow';
import { useDesignStore, getArtboardPresets, getSelectedIds } from '../../store/designStore';
import { VariationsPanel } from '../Variations/VariationsPanel';
import { TemplatesPanel } from '../TemplatesPanel/TemplatesPanel';
import { AssetsPanel } from '../AssetsPanel/AssetsPanel';
import { LayersPanel } from '../LayersPanel/LayersPanel';
import { SidePanelSlot, PANEL_SLIDE_EASE, PANEL_SLIDE_MS } from './SidePanelSlot';
import { Timeline } from '../Timeline/Timeline';
import { AnimationDialog, type AnimationStudioTab } from '../AnimationDialog/AnimationDialog';
import { ImageCropHost } from '../ImageCrop/ImageCropDialog';
import { ImageLibraryModal } from '../ImageLibrary/ImageLibraryModal';
import { OPEN_IMAGE_LIBRARY_EVENT, openImageLibrary } from '../ImageLibrary/events';
import type { AppMode } from '../ModeSelect/ModeSelect';
import { uploadProjectThumbnail } from '../../services/storageService';
import { saveBannerTemplate } from '../../services/templateService';
import { collectBannerImageUrls } from '../../utils/bannerImages';
import { SaveTemplateDialog, type SaveTemplateValues } from '../Templates/SaveTemplateDialog';
import { EditorHeader } from './EditorHeader';
import { useMediaQuery, BREAKPOINTS } from '../../hooks/useMediaQuery';
import { useProjectAutosave } from '../../hooks/useProjectAutosave';
import { navigate } from '../../router/hashRouter';
import { hasLayerClipboard, readLayerClipboard } from '../../utils/layerClipboard';

/** Longest the Preview button waits for the save before opening the preview anyway. */
const PREVIEW_SAVE_WAIT_MS = 8000;

type MainLayoutProps = {
    mode: AppMode;
    onChangeMode?: () => void;
};

export const MainLayout: React.FC<MainLayoutProps> = ({ mode, onChangeMode }) => {
    const {
        selectedId,
        undo,
        redo,
        removeElement,
        duplicateElement,
        artboards,
        addCampaignSizes,
        projectId,
        projectName,
        canvasWidth,
        canvasHeight,
        totalDuration,
        loop,
        canvasBackground,
        canvasBackgroundImage,
        useAsClickTag,
        clickTagUrl,
        clickTagTarget,
        elements,
    } = useDesignStore(useShallow((s) => ({
        selectedId: s.selectedId,
        undo: s.undo,
        redo: s.redo,
        removeElement: s.removeElement,
        duplicateElement: s.duplicateElement,
        artboards: s.artboards,
        addCampaignSizes: s.addCampaignSizes,
        projectId: s.projectId,
        projectName: s.projectName,
        canvasWidth: s.canvasWidth,
        canvasHeight: s.canvasHeight,
        totalDuration: s.totalDuration,
        loop: s.loop,
        canvasBackground: s.canvasBackground,
        canvasBackgroundImage: s.canvasBackgroundImage,
        useAsClickTag: s.useAsClickTag,
        clickTagUrl: s.clickTagUrl,
        clickTagTarget: s.clickTagTarget,
        elements: s.elements,
    })));

    const [activeTool, setActiveTool] = useState<ToolType>('select');
    const [showCampaign, setShowCampaign] = useState(false);
    // Image library: each opening remounts it (fresh pick); `replaceId` is the
    // image layer its "Replace" swaps (the one selected when it opened).
    const [imageLibrary, setImageLibrary] = useState<{ opening: number; replaceId: string | null } | null>(null);
    const [campaignSelection, setCampaignSelection] = useState<Set<string>>(new Set());
    const [isAnimationStudioOpen, setIsAnimationStudioOpen] = useState(false);
    const [animationStudioTab, setAnimationStudioTab] = useState<AnimationStudioTab>('in');
    // The playhead (or the double-clicked second) when the Studio opened: new
    // animations start there. Each opening remounts the Studio (fresh toggle).
    const [studioPin, setStudioPin] = useState({ time: 0, opening: 0 });
    const [saveSuccess, setSaveSuccess] = useState(false);
    const [showTemplateDialog, setShowTemplateDialog] = useState(false);
    const [savingTemplate, setSavingTemplate] = useState(false);
    const [templateSaved, setTemplateSaved] = useState(false);

    useEffect(() => {
        const onOpen = (e: Event) => {
            const replaceId = (e as CustomEvent<{ replaceId?: string }>).detail?.replaceId;
            const store = useDesignStore.getState();
            const ids = getSelectedIds(store);
            const selectedImage = ids.length === 1 && store.elements.find((el) => el.id === ids[0])?.type === 'image' ? ids[0] : null;
            setImageLibrary((prev) => ({ opening: (prev?.opening ?? 0) + 1, replaceId: replaceId ?? selectedImage }));
        };
        window.addEventListener(OPEN_IMAGE_LIBRARY_EVENT, onOpen);
        return () => window.removeEventListener(OPEN_IMAGE_LIBRARY_EVENT, onOpen);
    }, []);

    useEffect(() => {
        const handleOpenStudio = (e: Event) => {
            const customEvent = e as CustomEvent;
            if (customEvent.detail?.tab) {
                setAnimationStudioTab(customEvent.detail.tab);
            }
            const time = typeof customEvent.detail?.time === 'number'
                ? customEvent.detail.time
                : useDesignStore.getState().playheadTime;
            setStudioPin((prev) => ({ time, opening: prev.opening + 1 }));
            setIsAnimationStudioOpen(true);
        };
        window.addEventListener('open-animation-studio', handleOpenStudio as EventListener);
        return () => window.removeEventListener('open-animation-studio', handleOpenStudio as EventListener);
    }, []);

    const campaignPresets = getArtboardPresets();
    const toggleCampaignSize = (label: string) =>
        setCampaignSelection((prev) => {
            const next = new Set(prev);
            if (next.has(label)) next.delete(label);
            else next.add(label);
            return next;
        });
    const generateCampaign = () => {
        const sizes = campaignPresets.filter((p) => campaignSelection.has(p.label));
        if (sizes.length > 0) addCampaignSizes(sizes);
        setShowCampaign(false);
        setCampaignSelection(new Set());
    };

    /**
     * Asks the canvas for a snapshot (the same helper PNG export uses) so both
     * "Save" and "Save as template" can store a thumbnail.
     */
    const captureCanvasThumbnail = (): Promise<string | null> =>
        new Promise((resolve) => {
            const timeout = setTimeout(() => resolve(null), 500);
            window.dispatchEvent(
                new CustomEvent('get-canvas-thumbnail', {
                    detail: {
                        callback: (dataUrl: string | null) => {
                            clearTimeout(timeout);
                            resolve(dataUrl);
                        },
                    },
                })
            );
        });

    /**
     * Every edit auto-saves into this banner's project. The Save button /
     * Ctrl+S just saves immediately and refreshes the thumbnail.
     */
    const saveNow = useProjectAutosave(mode, captureCanvasThumbnail);

    const handleSaveProject = async () => {
        setSaveSuccess(false);
        const ok = await saveNow({ thumbnail: 'force' });
        if (ok) {
            setSaveSuccess(true);
            setTimeout(() => setSaveSuccess(false), 2500);
        } else {
            alert('Could not save the banner. Auto-save will keep retrying — check your connection.');
        }
    };

    /**
     * Opens the preview page in its own browser window. The window is opened
     * synchronously (inside the click) so popup blockers allow it, then pointed
     * at the preview once the save finishes, so it shows the latest edits of
     * every size. Falls back to navigating this tab if popups are blocked.
     */
    const handleOpenPreview = async () => {
        const id = useDesignStore.getState().projectId;
        if (!id) return;
        useDesignStore.getState().setIsPlaying(false);
        const url = `${window.location.origin}${window.location.pathname}${window.location.search}#/banners/${id}/preview`;
        const previewWindow = window.open('', `banner-preview-${id}`);
        // The named window may be a preview opened earlier: it keeps showing
        // the app until it reloads below. Only a brand-new blank window gets
        // the "saving" placeholder (writing into the app's page would wipe it).
        const isBlank = (() => {
            try { return !!previewWindow && previewWindow.location.href === 'about:blank'; } catch { return false; }
        })();
        if (previewWindow && isBlank) {
            previewWindow.document.title = 'Preparing preview…';
            previewWindow.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;font:13px system-ui,sans-serif;color:#888;background:#111';
            previewWindow.document.body.textContent = 'Saving the latest changes…';
        }
        try {
            // A save waits for the server to confirm; on a slow or dropped
            // connection that can take forever, so don't hold the preview hostage.
            let timer: ReturnType<typeof setTimeout> | undefined;
            const timeout = new Promise<'timeout'>((resolve) => { timer = setTimeout(() => resolve('timeout'), PREVIEW_SAVE_WAIT_MS); });
            const result = await Promise.race([saveNow({ thumbnail: 'skip' }), timeout]);
            clearTimeout(timer);
            if (result === 'timeout') console.warn('Preview: save still running, opening the last saved version');
        } catch (err) {
            // Open the preview anyway: it shows the last saved version.
            console.warn('Preview: save before opening failed', err);
        }
        if (previewWindow && !previewWindow.closed) {
            let sameUrl = false;
            try { sameUrl = previewWindow.location.href === url; } catch { /* other origin: just navigate */ }
            // Setting the same URL only changes the #hash (no reload), so an
            // already-open preview must be reloaded to pick up the new save.
            if (sameUrl) previewWindow.location.reload();
            else previewWindow.location.href = url;
            previewWindow.focus();
        } else {
            navigate(`/banners/${id}/preview`);
        }
    };

    /** Stores the current design (all sizes + images) in the template library. */
    const handleSaveAsTemplate = async (values: SaveTemplateValues) => {
        setSavingTemplate(true);
        try {
            const templateId = `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            let thumbnailUrl: string | undefined = undefined;

            const thumbnailDataUrl = await captureCanvasThumbnail();
            if (thumbnailDataUrl) {
                try {
                    thumbnailUrl = await uploadProjectThumbnail(thumbnailDataUrl, templateId);
                } catch (e) {
                    console.warn('Could not upload template thumbnail:', e);
                }
            }

            await saveBannerTemplate({
                id: templateId,
                name: values.name,
                description: values.description,
                category: values.category,
                mode,
                thumbnailUrl,
                canvasWidth,
                canvasHeight,
                totalDuration,
                loop,
                canvasBackground,
                canvasBackgroundImage,
                useAsClickTag,
                clickTagUrl,
                clickTagTarget,
                artboards,
                elements,
                imageUrls: collectBannerImageUrls(elements, canvasBackgroundImage),
                sourceProjectId: projectId || undefined,
            });

            setShowTemplateDialog(false);
            setTemplateSaved(true);
            setTimeout(() => setTemplateSaved(false), 2500);
        } catch (err) {
            console.error('Failed to save template:', err);
            alert('Failed to save template. Check console for details.');
        } finally {
            setSavingTemplate(false);
        }
    };

    // Layers copied in another editor tab can be pasted here too.
    useEffect(() => {
        const sync = () => useDesignStore.setState({ clipboardLayers: readLayerClipboard()?.elements.length ?? 0 });
        window.addEventListener('storage', sync);
        return () => window.removeEventListener('storage', sync);
    }, []);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const isCtrlOrCmd = e.ctrlKey || e.metaKey;

            if (isCtrlOrCmd && e.key === 's') {
                e.preventDefault();
                handleSaveProject();
            } else if (isCtrlOrCmd && e.key === 'z') {
                e.preventDefault();
                if (e.shiftKey) redo();
                else undo();
            } else if (isCtrlOrCmd && e.key === 'y') {
                e.preventDefault();
                redo();
            } else {
                // Selection shortcuts — ignored while typing in a field / text editor.
                const target = e.target as HTMLElement;
                if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
                const store = useDesignStore.getState();
                const ids = getSelectedIds(store);

                if (isCtrlOrCmd && e.key.toLowerCase() === 'd' && !e.shiftKey) {
                    // Ctrl/Cmd + D duplicates (instead of the browser's "bookmark page").
                    if (ids.length === 0) return;
                    e.preventDefault();
                    if (ids.length === 1) duplicateElement(ids[0]);
                    else store.duplicateElements(ids);
                } else if (isCtrlOrCmd && !e.shiftKey && (e.key.toLowerCase() === 'c' || e.key.toLowerCase() === 'x')) {
                    // Copy / cut whole layers (with their animations) — they
                    // paste into any size or banner. Selected page text keeps
                    // the browser's own copy.
                    if (ids.length === 0 || window.getSelection()?.toString()) return;
                    e.preventDefault();
                    if (e.key.toLowerCase() === 'x') store.cutElements(ids);
                    else store.copyElements(ids);
                } else if (isCtrlOrCmd && !e.shiftKey && e.key.toLowerCase() === 'v') {
                    if (!hasLayerClipboard()) return;
                    e.preventDefault();
                    store.pasteElements();
                } else if (isCtrlOrCmd && e.key.toLowerCase() === 'g') {
                    // Ctrl/Cmd + G groups the selection, + Shift ungroups it.
                    e.preventDefault();
                    if (ids.length === 0) return;
                    if (e.shiftKey) {
                        const groupIds = new Set(store.elements.filter((el) => ids.includes(el.id) && el.groupId).map((el) => el.groupId as string));
                        groupIds.forEach((groupId) => useDesignStore.getState().ungroup(groupId));
                    } else {
                        store.groupElements(ids);
                    }
                } else if (isCtrlOrCmd && e.key.toLowerCase() === 'a') {
                    // Ctrl/Cmd + A selects every visible, unlocked element.
                    e.preventDefault();
                    store.setSelection(store.elements.filter((el) => el.visible !== false && !el.locked).map((el) => el.id));
                } else if (e.key === 'Escape' && ids.length > 0) {
                    store.setSelection([]);
                } else if ((e.key === 'Delete' || e.key === 'Backspace') && ids.length > 0) {
                    e.preventDefault();
                    // A picked keyframe (timeline diamond or motion-path dot) is
                    // what Delete removes; the layer goes on the next press.
                    const kf = store.selectedKeyframe;
                    if (kf && ids.includes(kf.elementId)) store.removeKeyframe(kf.elementId, kf.keyframeId);
                    else if (ids.length === 1) removeElement(ids[0]);
                    else store.removeElements(ids);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleSaveProject, undo, redo, removeElement, duplicateElement, selectedId, projectId, projectName, canvasWidth, canvasHeight, elements, artboards]);

    const isLg = useMediaQuery(BREAKPOINTS.lg);
    const isMd = useMediaQuery(BREAKPOINTS.md);
    const isXl = useMediaQuery(BREAKPOINTS.xl);
    const [propsOpen, setPropsOpen] = useState(false);

    // Tablet widths: selecting a layer slides the Properties drawer in (phones
    // keep the canvas clear and use the header toggle instead).
    useEffect(() => {
        if (selectedId && isMd && !isXl) setPropsOpen(true);
    }, [selectedId, isMd, isXl]);

    const PANEL_TOOLS = ['insert', 'layers', 'assets', 'templates', 'variations'] as const;
    type PanelTool = (typeof PANEL_TOOLS)[number];
    const panelTool = (PANEL_TOOLS as readonly string[]).includes(activeTool) ? (activeTool as PanelTool) : null;
    const renderSidePanel = (tool: PanelTool) =>
        tool === 'insert' ? <InsertPanel onClose={() => setActiveTool('select')} /> :
        tool === 'layers' ? <LayersPanel /> :
        tool === 'assets' ? <AssetsPanel /> :
        tool === 'templates' ? <TemplatesPanel /> :
        <VariationsPanel />;

    return (
        <div className="flex flex-col h-screen overflow-hidden bg-ui-950">
            <EditorHeader
                mode={mode}
                onChangeMode={onChangeMode}
                onSave={handleSaveProject}
                saveSuccess={saveSuccess}
                onOpenImageLibrary={() => openImageLibrary()}
                onSaveTemplate={() => setShowTemplateDialog(true)}
                templateSaved={templateSaved}
                onOpenCampaign={() => setShowCampaign(true)}
                onOpenPreview={handleOpenPreview}
                propertiesToggle={isXl ? undefined : { open: propsOpen, onToggle: () => setPropsOpen((v) => !v) }}
            />

            {/* Main Content — panels dock on wide screens and become overlays /
                drawers on narrower ones so the canvas always keeps its space. */}
            <div className="flex flex-1 overflow-hidden relative">
                <Toolbar activeTool={activeTool} onToolChange={setActiveTool} />
                <div className="flex-1 flex flex-col min-w-0 bg-ui-800">
                    <div className="flex-1 flex min-h-0 relative">
                        <SidePanelSlot
                            panelKey={panelTool}
                            docked={isLg}
                            onDismiss={() => setActiveTool('select')}
                            render={renderSidePanel}
                        />
                        <DesignCanvas />
                    </div>
                    <Timeline />
                </div>
                {isXl ? (
                    <PropertiesPanel />
                ) : (
                    <>
                        <div
                            className={`absolute inset-0 z-[55] bg-black/40 backdrop-blur-[1px] transition-opacity motion-reduce:transition-none ${propsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
                            style={{ transitionDuration: `${PANEL_SLIDE_MS}ms` }}
                            onClick={() => setPropsOpen(false)}
                        />
                        <div
                            className={`absolute top-0 right-0 bottom-0 z-[56] flex max-w-[92vw] transition-transform motion-reduce:transition-none shadow-[-8px_0_30px_rgba(0,0,0,0.5)] ${propsOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'}`}
                            style={{ transitionDuration: `${PANEL_SLIDE_MS}ms`, transitionTimingFunction: PANEL_SLIDE_EASE }}
                            aria-hidden={!propsOpen}
                        >
                            <PropertiesPanel docked={false} />
                        </div>
                    </>
                )}
            </div>

            {/* Multi-size campaign modal */}
            {showCampaign && (
                <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/40" onClick={() => setShowCampaign(false)}>
                    <div className="bg-ui-850 rounded-xl shadow-2xl w-full max-w-[560px] sm:max-w-[720px] mx-2 sm:mx-0 max-h-[85vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-5 py-4 border-b border-ui-600">
                            <div>
                                <h3 className="font-bold text-gray-50">Multi-size campaign</h3>
                                <p className="text-xs text-gray-400 mt-0.5">Generate all sizes from your current design</p>
                            </div>
                            <button onClick={() => setShowCampaign(false)} className="text-gray-400 hover:text-gray-50 text-xl leading-none">&times;</button>
                        </div>
                        <div className="p-5 overflow-auto">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs font-medium text-gray-400 uppercase">Standard IAB sizes</span>
                                <button
                                    onClick={() => {
                                        const all = campaignSelection.size === campaignPresets.length
                                            ? new Set<string>()
                                            : new Set(campaignPresets.map((p) => p.label));
                                        setCampaignSelection(all);
                                    }}
                                    className="text-xs text-red-500 font-medium hover:underline"
                                >
                                    {campaignSelection.size === campaignPresets.length ? 'Clear all' : 'Select all'}
                                </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                {campaignPresets.map((p) => {
                                    const exists = artboards.some((a) => a.width === p.width && a.height === p.height);
                                    const checked = campaignSelection.has(p.label);
                                    return (
                                        <label
                                            key={p.label}
                                            className={`flex items-center gap-2.5 border rounded-lg px-3 py-2.5 cursor-pointer transition ${checked ? 'border-red-500 bg-red-500/10' : 'border-ui-600 hover:border-red-500/40'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                disabled={exists}
                                                onChange={() => toggleCampaignSize(p.label)}
                                                className="rounded border-ui-550 text-red-500 focus:ring-red-500"
                                            />
                                            <span className="flex-1">
                                                <span className="block text-sm font-medium text-gray-100">{p.label}</span>
                                                <span className="block text-[11px] text-gray-500">{p.width}×{p.height}</span>
                                            </span>
                                            {exists && <span className="text-[10px] text-emerald-600 font-medium">added</span>}
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-ui-600">
                            <button onClick={() => setShowCampaign(false)} className="px-3 py-1.5 text-sm text-gray-400 hover:bg-ui-650 rounded-md">Cancel</button>
                            <button
                                onClick={generateCampaign}
                                disabled={campaignSelection.size === 0}
                                className="px-4 py-1.5 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-40"
                            >
                                Generate {campaignSelection.size > 0 ? `${campaignSelection.size} size${campaignSelection.size > 1 ? 's' : ''}` : 'sizes'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Animation Studio Modal Dialogue */}
            <AnimationDialog
                key={`${animationStudioTab}-${studioPin.opening}`}
                isOpen={isAnimationStudioOpen}
                onClose={() => setIsAnimationStudioOpen(false)}
                initialTab={animationStudioTab}
                pinTime={studioPin.time}
            />

            {/* Image library: reuse pictures from every banner */}
            {imageLibrary && (
                <ImageLibraryModal
                    key={imageLibrary.opening}
                    isOpen
                    replaceTargetId={imageLibrary.replaceId}
                    onClose={() => setImageLibrary(null)}
                />
            )}

            <SaveTemplateDialog
                isOpen={showTemplateDialog}
                defaultName={projectName ? `${projectName} Template` : 'Untitled Template'}
                isSaving={savingTemplate}
                onClose={() => setShowTemplateDialog(false)}
                onSubmit={handleSaveAsTemplate}
            />

            {/* Image crop dialog (opened from Properties or by double-clicking an image) */}
            <ImageCropHost />

        </div>
    );
};