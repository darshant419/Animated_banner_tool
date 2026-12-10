import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, SyntheticEvent } from 'react';
import { Crop, RotateCcw, X } from 'lucide-react';
import { useDesignStore, type DesignElement } from '../../store/designStore';
import {
    applyCrop,
    cropToPixels,
    fitAspect,
    getCrop,
    moveBox,
    normalizeCrop,
    pixelsToCrop,
    resizeBox,
    type CropHandle,
    type PixelBox,
} from '../../utils/imageCrop';
import { OPEN_IMAGE_CROP_EVENT } from './openImageCrop';


type AspectId = 'free' | 'original' | '1:1' | '4:3' | '3:4' | '16:9' | '9:16';

const ASPECTS: Array<{ id: AspectId; label: string; title: string }> = [
    { id: 'free', label: 'Free', title: 'Any shape (hold Shift on a corner to keep the current shape)' },
    { id: 'original', label: 'Original', title: 'Same shape as the original image' },
    { id: '1:1', label: '1:1', title: 'Square' },
    { id: '4:3', label: '4:3', title: 'Landscape 4:3' },
    { id: '3:4', label: '3:4', title: 'Portrait 3:4' },
    { id: '16:9', label: '16:9', title: 'Wide 16:9' },
    { id: '9:16', label: '9:16', title: 'Tall 9:16' },
];

const aspectRatio = (id: AspectId, nw: number, nh: number): number | undefined => {
    if (id === 'free') return undefined;
    if (id === 'original') return nw / nh;
    const [w, h] = id.split(':').map(Number);
    return w / h;
};

/** Largest preview of the image inside the dialog. */
const STAGE_MAX_W = 680;
const STAGE_MAX_H = 440;

const HANDLES: Array<{ id: CropHandle; style: CSSProperties; cursor: string }> = [
    { id: 'nw', style: { left: 0, top: 0 }, cursor: 'nwse-resize' },
    { id: 'n', style: { left: '50%', top: 0 }, cursor: 'ns-resize' },
    { id: 'ne', style: { left: '100%', top: 0 }, cursor: 'nesw-resize' },
    { id: 'e', style: { left: '100%', top: '50%' }, cursor: 'ew-resize' },
    { id: 'se', style: { left: '100%', top: '100%' }, cursor: 'nwse-resize' },
    { id: 's', style: { left: '50%', top: '100%' }, cursor: 'ns-resize' },
    { id: 'sw', style: { left: 0, top: '100%' }, cursor: 'nesw-resize' },
    { id: 'w', style: { left: 0, top: '50%' }, cursor: 'ew-resize' },
];

/**
 * Mounted once in the editor: opens the crop dialog for the image layer
 * named by an `open-image-crop` event.
 */
export function ImageCropHost() {
    const [id, setId] = useState<string | null>(null);
    const element = useDesignStore((s) => (id ? s.elements.find((el) => el.id === id) : undefined));

    useEffect(() => {
        const open = (event: Event) => {
            const next = (event as CustomEvent<{ id?: string }>).detail?.id;
            if (next) setId(next);
        };
        window.addEventListener(OPEN_IMAGE_CROP_EVENT, open);
        return () => window.removeEventListener(OPEN_IMAGE_CROP_EVENT, open);
    }, []);

    if (!element || element.type !== 'image' || !element.src) return null;
    return <ImageCropDialog key={element.id} element={element} onClose={() => setId(null)} />;
}

interface DragState {
    mode: 'move' | CropHandle;
    startX: number;
    startY: number;
    startBox: PixelBox;
}

function ImageCropDialog({ element, onClose }: { element: DesignElement; onClose: () => void }) {
    const updateElement = useDesignStore((s) => s.updateElement);
    const dialogRef = useRef<HTMLDivElement>(null);
    const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
    const [box, setBox] = useState<PixelBox | null>(null);
    const [aspect, setAspect] = useState<AspectId>('free');
    const [loadError, setLoadError] = useState(false);
    const dragRef = useRef<DragState | null>(null);

    useEffect(() => {
        dialogRef.current?.focus();
    }, []);

    const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
        const img = event.currentTarget;
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) { setLoadError(true); return; }
        setNatural({ w, h });
        setBox(cropToPixels(getCrop(element), w, h));
    };

    const scale = natural ? Math.min(STAGE_MAX_W / natural.w, STAGE_MAX_H / natural.h, 4) : 1;
    const ratio = natural ? aspectRatio(aspect, natural.w, natural.h) : undefined;

    const chooseAspect = (id: AspectId) => {
        setAspect(id);
        if (!natural || !box) return;
        const next = aspectRatio(id, natural.w, natural.h);
        if (next) setBox(fitAspect(box, next, natural.w, natural.h));
    };

    const startDrag = (mode: DragState['mode']) => (event: ReactPointerEvent) => {
        if (!box || event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        dragRef.current = { mode, startX: event.clientX, startY: event.clientY, startBox: box };
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    };

    const onDrag = (event: ReactPointerEvent) => {
        const drag = dragRef.current;
        if (!drag || !natural) return;
        const dx = (event.clientX - drag.startX) / scale;
        const dy = (event.clientY - drag.startY) / scale;
        if (drag.mode === 'move') {
            setBox(moveBox(drag.startBox, dx, dy, natural.w, natural.h));
        } else {
            // Shift keeps the current shape while the ratio is free.
            const keep = ratio ?? (event.shiftKey ? drag.startBox.width / drag.startBox.height : undefined);
            setBox(resizeBox(drag.startBox, drag.mode, dx, dy, natural.w, natural.h, keep));
        }
    };

    const endDrag = () => { dragRef.current = null; };

    const isFull = !box || !natural || !normalizeCrop(pixelsToCrop(box, natural.w, natural.h));

    const reset = () => {
        if (!natural) return;
        setAspect('free');
        setBox({ x: 0, y: 0, width: natural.w, height: natural.h });
    };

    const apply = () => {
        if (!box || !natural) return;
        const crop = normalizeCrop(pixelsToCrop(box, natural.w, natural.h));
        updateElement(element.id, {
            ...applyCrop(element, crop),
            naturalWidth: element.naturalWidth || natural.w,
            naturalHeight: element.naturalHeight || natural.h,
        });
        onClose();
    };

    const handleKeyDown = (event: ReactKeyboardEvent) => {
        // Keep editor shortcuts (delete layer, nudge, undo...) out of the dialog.
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
        } else if (event.key === 'Enter') {
            event.preventDefault();
            apply();
        } else if (event.key.startsWith('Arrow') && box && natural) {
            event.preventDefault();
            const step = (event.shiftKey ? 10 : 1) / scale;
            const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
            const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
            setBox(moveBox(box, dx, dy, natural.w, natural.h));
        }
    };

    const stageW = natural ? natural.w * scale : STAGE_MAX_W;
    const stageH = natural ? natural.h * scale : 240;

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60" onPointerDown={onClose}>
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label="Crop image"
                tabIndex={-1}
                data-crop-dialog
                className="bg-ui-850 border border-ui-600 rounded-xl shadow-2xl max-w-[94vw] outline-none flex flex-col"
                onPointerDown={(event) => event.stopPropagation()}
                onKeyDown={handleKeyDown}
            >
                <div className="flex items-center justify-between gap-6 px-5 py-3.5 border-b border-ui-700">
                    <div className="flex items-center gap-2">
                        <Crop size={16} className="text-red-500" />
                        <div>
                            <h3 className="font-semibold text-sm text-gray-50">Crop image</h3>
                            <p className="text-[11px] text-gray-400 mt-0.5">Drag the box or its handles. The original image is kept, so you can change this later.</p>
                        </div>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close" className="text-gray-400 hover:text-gray-50">
                        <X size={18} />
                    </button>
                </div>

                <div className="px-5 pt-4 flex justify-center">
                    {/* The crop box sits outside the clipped layer so handles on the image edge stay fully grabbable. */}
                    <div className="relative select-none touch-none" style={{ width: stageW, height: stageH }}>
                        <div
                            className="absolute inset-0 overflow-hidden rounded-md"
                            style={{
                                background: 'repeating-conic-gradient(rgb(var(--ui-700)) 0 25%, rgb(var(--ui-600)) 0 50%) 0 0 / 16px 16px',
                            }}
                        >
                            <img
                                src={element.src}
                                alt=""
                                draggable={false}
                                onLoad={handleLoad}
                                onError={() => setLoadError(true)}
                                className="absolute inset-0 w-full h-full pointer-events-none"
                                style={{ visibility: natural ? 'visible' : 'hidden' }}
                            />
                            {!natural && (
                                <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-400">
                                    {loadError ? 'This image could not be loaded.' : 'Loading image…'}
                                </div>
                            )}
                            {box && natural && (
                                // Dims everything outside the crop.
                                <div
                                    className="absolute pointer-events-none"
                                    style={{
                                        left: box.x * scale,
                                        top: box.y * scale,
                                        width: box.width * scale,
                                        height: box.height * scale,
                                        boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.55)',
                                    }}
                                />
                            )}
                        </div>
                        {box && natural && (
                            <div
                                data-crop-box
                                className="absolute cursor-move"
                                style={{
                                    left: box.x * scale,
                                    top: box.y * scale,
                                    width: box.width * scale,
                                    height: box.height * scale,
                                    outline: '1px solid rgba(255, 255, 255, 0.9)',
                                }}
                                onPointerDown={startDrag('move')}
                                onPointerMove={onDrag}
                                onPointerUp={endDrag}
                                onPointerCancel={endDrag}
                            >
                                {/* Rule-of-thirds guides */}
                                <div className="absolute inset-0 pointer-events-none">
                                    <div className="absolute top-0 bottom-0 w-px bg-white/35" style={{ left: '33.333%' }} />
                                    <div className="absolute top-0 bottom-0 w-px bg-white/35" style={{ left: '66.666%' }} />
                                    <div className="absolute left-0 right-0 h-px bg-white/35" style={{ top: '33.333%' }} />
                                    <div className="absolute left-0 right-0 h-px bg-white/35" style={{ top: '66.666%' }} />
                                </div>
                                {HANDLES.map((handle) => {
                                    const isCorner = handle.id.length === 2;
                                    const isSide = handle.id === 'e' || handle.id === 'w';
                                    return (
                                        <div
                                            key={handle.id}
                                            data-crop-handle={handle.id}
                                            className="absolute flex items-center justify-center"
                                            style={{
                                                ...handle.style,
                                                width: 18,
                                                height: 18,
                                                transform: 'translate(-50%, -50%)',
                                                cursor: handle.cursor,
                                            }}
                                            onPointerDown={startDrag(handle.id)}
                                            onPointerMove={onDrag}
                                            onPointerUp={endDrag}
                                            onPointerCancel={endDrag}
                                        >
                                            <span
                                                className="block bg-white rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                                                style={isCorner
                                                    ? { width: 10, height: 10 }
                                                    : isSide ? { width: 4, height: 14 } : { width: 14, height: 4 }}
                                            />
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                <div className="px-5 pt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-gray-400 mr-1">Ratio</span>
                    {ASPECTS.map((option) => {
                        const active = aspect === option.id;
                        return (
                            <button
                                key={option.id}
                                type="button"
                                title={option.title}
                                aria-pressed={active}
                                disabled={!natural}
                                onClick={() => chooseAspect(option.id)}
                                className={`h-7 px-2.5 rounded-md border text-xs font-medium transition disabled:opacity-40 ${active
                                    ? 'border-red-500/50 bg-red-500/10 text-red-400'
                                    : 'border-ui-600 text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.06]'}`}
                            >
                                {option.label}
                            </button>
                        );
                    })}
                    {box && (
                        <span className="ml-auto text-[11px] tabular-nums text-gray-400" data-crop-size>
                            {Math.round(box.width)} × {Math.round(box.height)} px
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 px-5 py-3.5 mt-3 border-t border-ui-700">
                    <button
                        type="button"
                        onClick={reset}
                        disabled={isFull}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-300 hover:text-gray-50 hover:bg-overlay/[0.06] rounded-md disabled:opacity-40 disabled:pointer-events-none"
                        title="Show the whole image again"
                    >
                        <RotateCcw size={13} /> Reset
                    </button>
                    <span className="mr-auto text-[11px] text-gray-500">Enter to apply · Esc to cancel</span>
                    <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-gray-400 hover:bg-ui-650 rounded-md">
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={apply}
                        disabled={!box}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-40"
                    >
                        <Crop size={14} /> Apply crop
                    </button>
                </div>
            </div>
        </div>
    );
}
