import React, { useMemo, useRef, useState } from 'react';
import {
    Search, X, Upload, Loader2, Type, Square, Circle, Slash, SeparatorHorizontal, ArrowRight, ChevronRight,
} from 'lucide-react';
import { useDesignStore, type DesignElement } from '../../store/designStore';
import { fitMediaToCanvas, getSafeElementPosition } from '../../utils/canvasPosition';
import { uploadAndSaveAsset } from '../../services/assetService';
import {
    ARROW_SHAPES, LINE_PRESETS, LINE_SHAPES, createLineElement, createShapeElement, shapePathMarkup,
    type LinePreset, type ShapePreset,
} from '../../utils/shapePaths';
import { getLineDash } from '../../utils/shapeFill';

interface InsertPanelProps {
    onClose: () => void;
}

type NewElement = Omit<DesignElement, 'id' | 'x' | 'y'> & { width: number; height: number };

/** A list of variants opened from its card (Lines, Arrows). */
type Category = 'lines' | 'arrows';

interface InsertItem {
    key: string;
    label: string;
    /** Extra words matched by the search box. */
    keywords: string;
    icon: React.ReactNode;
    /** Adds the element straight away... */
    create?: () => NewElement;
    /** ...or opens a list of variants to pick from. */
    opens?: Category;
}

const CATEGORY_TITLES: Record<Category, string> = { lines: 'Lines', arrows: 'Arrows' };
const CATEGORY_ICONS: Record<Category, React.ReactNode> = {
    lines: <Slash size={16} />,
    arrows: <ArrowRight size={16} />,
};

const INSERT_ITEMS: InsertItem[] = [
    {
        key: 'text',
        label: 'Text',
        keywords: 'text heading copy type font',
        icon: <Type size={20} />,
        create: () => ({ type: 'text', width: 200, height: 60, text: 'Double click to edit', fontSize: 24, fill: '#000000' }),
    },
    {
        key: 'rect',
        label: 'Rectangle',
        keywords: 'shape rectangle square box button background',
        icon: <Square size={20} />,
        create: () => ({ type: 'rect', width: 120, height: 80, fill: '#d1d5db' }),
    },
    {
        key: 'circle',
        label: 'Circle',
        keywords: 'shape circle ellipse round dot',
        icon: <Circle size={20} />,
        create: () => ({ type: 'circle', width: 100, height: 100, fill: '#d1d5db' }),
    },
    {
        key: 'lines',
        label: 'Lines',
        keywords: 'line lines divider rule separator stroke border dashed dotted wavy zigzag',
        icon: <Slash size={20} />,
        opens: 'lines',
    },
    {
        key: 'arrows',
        label: 'Arrows',
        keywords: 'arrow arrows chevron pointer direction play',
        icon: <ArrowRight size={20} />,
        opens: 'arrows',
    },
    {
        key: 'pi',
        label: 'PI Strip',
        keywords: 'pi strip prescribing information link bar',
        icon: <SeparatorHorizontal size={20} />,
        create: () => ({
            type: 'piStrip',
            width: 300,
            height: 20,
            text: 'Prescribing Information',
            fill: '#000000',
            fontSize: 10,
            fontWeight: 'bold',
            piBackground: '#E8FFF9',
        }),
    },
];

/** "Insert" side panel: search, a large Upload card and a grid of elements. */
export const InsertPanel: React.FC<InsertPanelProps> = ({ onClose }) => {
    const { addElement, projectId, canvasWidth, canvasHeight } = useDesignStore();
    const [search, setSearch] = useState('');
    const [isUploading, setIsUploading] = useState(false);
    const [category, setCategory] = useState<Category | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const query = search.trim().toLowerCase();
    const items = useMemo(
        () => (query ? INSERT_ITEMS.filter((i) => `${i.label} ${i.keywords}`.toLowerCase().includes(query)) : INSERT_ITEMS),
        [query],
    );
    const showUpload = !query || 'upload image photo picture logo'.includes(query);
    // While searching, matching variants show straight in the results.
    const arrowMatches = useMemo(
        () => (query ? ARROW_SHAPES.filter((a) => `${a.label} arrow arrows`.toLowerCase().includes(query)) : []),
        [query],
    );
    const lineMatches = useMemo(
        () => query
            ? {
                plain: LINE_PRESETS.filter((l) => `${l.label} ${l.lineStyle} line lines divider rule`.toLowerCase().includes(query)),
                shapes: LINE_SHAPES.filter((l) => `${l.label} line lines divider`.toLowerCase().includes(query)),
            }
            : { plain: [], shapes: [] },
        [query],
    );
    const hasVariantMatches = arrowMatches.length + lineMatches.plain.length + lineMatches.shapes.length > 0;

    const insert = (item: InsertItem) => {
        if (item.opens) {
            setCategory(item.opens);
            return;
        }
        if (!item.create) return;
        const preset = item.create();
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, {
            type: preset.type,
            width: preset.width,
            height: preset.height,
            transformOrigin: preset.transformOrigin,
        });
        addElement({ id: Date.now().toString(), ...preset, x, y });
    };

    const insertShape = (shape: ShapePreset) => {
        // 64px on its longer side, smaller on a banner too small for that.
        const preset = createShapeElement(shape, Math.max(16, Math.min(64, canvasWidth * 0.8, canvasHeight * 0.8)));
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, preset);
        addElement({ id: Date.now().toString(), ...preset, x, y });
    };

    const insertLine = (line: LinePreset) => {
        const preset = createLineElement(line, Math.max(20, Math.min(200, canvasWidth * 0.8)));
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, preset);
        addElement({ id: Date.now().toString(), ...preset, x, y });
    };

    const insertLineShape = (shape: ShapePreset) => {
        const preset = createShapeElement(shape, Math.max(20, Math.min(160, canvasWidth * 0.8)));
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, preset);
        addElement({ id: Date.now().toString(), ...preset, x, y });
    };

    const arrowGrid = (list: ShapePreset[]) => (
        <div className="grid grid-cols-4 gap-1.5">
            {list.map((shape) => (
                <button
                    key={shape.key}
                    data-arrow={shape.key}
                    onClick={() => insertShape(shape)}
                    className={variantClass + ' h-14'}
                    title={`Add ${shape.label}`}
                    aria-label={`Add ${shape.label}`}
                >
                    <ShapeIcon shape={shape} />
                </button>
            ))}
        </div>
    );

    const lineGrid = (plain: LinePreset[], shapes: ShapePreset[]) => (
        <div className="grid grid-cols-2 gap-1.5">
            {plain.map((line) => (
                <button
                    key={line.key}
                    data-line={line.key}
                    onClick={() => insertLine(line)}
                    className={variantClass + ' h-12 px-3'}
                    title={`Add ${line.label}`}
                    aria-label={`Add ${line.label}`}
                >
                    <LineIcon line={line} />
                </button>
            ))}
            {shapes.map((shape) => (
                <button
                    key={shape.key}
                    data-line={shape.key}
                    onClick={() => insertLineShape(shape)}
                    className={variantClass + ' h-12 px-3'}
                    title={`Add ${shape.label}`}
                    aria-label={`Add ${shape.label}`}
                >
                    <ShapeIcon shape={shape} width={110} height={14} />
                </button>
            ))}
        </div>
    );

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            setIsUploading(true);
            const savedAsset = await uploadAndSaveAsset(file, undefined, projectId || undefined);
            const img = new Image();
            img.onload = () => {
                const naturalWidth = img.naturalWidth || img.width || 300;
                const naturalHeight = img.naturalHeight || img.height || 200;
                const { width, height } = fitMediaToCanvas(naturalWidth, naturalHeight, canvasWidth, canvasHeight);
                const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, { type: 'image', width, height });
                addElement({
                    id: Date.now().toString(),
                    type: 'image',
                    name: file.name,
                    x,
                    y,
                    width,
                    height,
                    naturalWidth,
                    naturalHeight,
                    src: savedAsset.downloadUrl,
                });
            };
            img.src = savedAsset.downloadUrl;
        } catch (err) {
            console.error('Failed to upload image:', err);
            alert('Failed to upload image to Storage.');
        } finally {
            setIsUploading(false);
            e.target.value = '';
        }
    };

    const variantClass =
        'flex items-center justify-center rounded-xl bg-overlay/[0.05] text-gray-100 hover:bg-overlay/[0.1] ' +
        'hover:text-gray-50 active:scale-[0.96] transition';

    const cardBase =
        'flex flex-col items-center justify-center gap-2 rounded-2xl bg-overlay/[0.05] text-gray-200 ' +
        'hover:bg-overlay/[0.09] hover:text-gray-50 active:scale-[0.98] transition disabled:opacity-60 disabled:cursor-wait';

    return (
        <div className="w-80 bg-ui-850 border-r border-ui-600 flex flex-col h-full z-10">
            {/* Header */}
            <div className="relative flex items-center justify-center h-14 shrink-0">
                <h2 className="text-sm font-semibold text-gray-100">Insert</h2>
                <button
                    onClick={onClose}
                    className="absolute right-3 p-1.5 rounded-md text-gray-400 hover:text-gray-50 hover:bg-overlay/10 transition"
                    title="Close"
                    aria-label="Close insert panel"
                >
                    <X size={16} />
                </button>
            </div>

            {category ? (
                <div data-insert-category={category} className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
                    {/* The list opened from a card: header with a × back to all elements */}
                    <div className="flex items-center gap-2 h-10 px-3 rounded-xl bg-red-500/10 text-gray-100">
                        <span className="text-red-400">{CATEGORY_ICONS[category]}</span>
                        <h3 className="flex-1 text-sm font-semibold">{CATEGORY_TITLES[category]}</h3>
                        <button
                            onClick={() => setCategory(null)}
                            className="p-1 rounded-md text-gray-400 hover:text-gray-50 hover:bg-overlay/10 transition"
                            title="Back to all elements"
                            aria-label={`Close ${CATEGORY_TITLES[category]}`}
                        >
                            <X size={15} />
                        </button>
                    </div>
                    {category === 'arrows' ? arrowGrid(ARROW_SHAPES) : lineGrid(LINE_PRESETS, LINE_SHAPES)}
                </div>
            ) : (
            <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
                {/* Search */}
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={16} />
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search elements"
                        className="w-full h-11 pl-9 pr-3 rounded-xl border border-ui-600 bg-ui-800 text-sm text-gray-100 placeholder:text-gray-500 focus:border-red-500 focus:outline-none transition"
                    />
                </div>

                {/* Upload */}
                {showUpload && (
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        disabled={isUploading}
                        className={`${cardBase} w-full h-24`}
                    >
                        {isUploading ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
                        <span className="text-xs font-semibold">{isUploading ? 'Uploading…' : 'Upload'}</span>
                    </button>
                )}

                {/* Elements; Lines and Arrows open their list */}
                {items.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2">
                        {items.map((item) => (
                            <button
                                key={item.key}
                                data-insert-item={item.key}
                                onClick={() => insert(item)}
                                className={`${cardBase} h-20 relative`}
                                title={item.opens ? `Show ${item.label.toLowerCase()}` : `Add ${item.label}`}
                            >
                                {item.icon}
                                <span className="text-[11px] font-semibold">{item.label}</span>
                                {item.opens && <ChevronRight size={12} className="absolute right-1.5 top-1.5 text-gray-500" aria-hidden="true" />}
                            </button>
                        ))}
                    </div>
                ) : (
                    !showUpload && !hasVariantMatches && <p className="text-xs text-gray-500 text-center py-6">No elements match “{search}”.</p>
                )}

                {/* Search results among the variants */}
                {lineMatches.plain.length + lineMatches.shapes.length > 0 && (
                    <section className="pt-1">
                        <h3 className="text-xs font-semibold text-gray-300 mb-2">Lines</h3>
                        {lineGrid(lineMatches.plain, lineMatches.shapes)}
                    </section>
                )}
                {arrowMatches.length > 0 && (
                    <section className="pt-1">
                        <h3 className="text-xs font-semibold text-gray-300 mb-2">Arrows</h3>
                        {arrowGrid(arrowMatches)}
                    </section>
                )}
            </div>
            )}

            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />
        </div>
    );
};

/** Preview of a shape preset, drawn in the text colour and fitted into width × height (30×30). */
const ShapeIcon: React.FC<{ shape: ShapePreset; width?: number; height?: number }> = ({ shape, width = 30, height = 30 }) => {
    const [bw, bh] = shape.box;
    const k = Math.min(width / bw, height / bh);
    const markup = shapePathMarkup({ path: shape.path, pathStrokeWidth: shape.strokeWidth, pathRound: shape.round }, 'currentColor');
    return (
        <svg
            width={Math.round(bw * k)}
            height={Math.round(bh * k)}
            viewBox={`0 0 ${bw} ${bh}`}
            overflow="visible"
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: markup }}
        />
    );
};

/** Preview of a plain line at its real thickness and style. */
const LineIcon: React.FC<{ line: LinePreset }> = ({ line }) => {
    const t = line.strokeWidth;
    const dash = getLineDash(line.lineStyle, t);
    return (
        <svg width="110" height={Math.max(t, 2)} viewBox={`0 0 110 ${Math.max(t, 2)}`} aria-hidden="true" overflow="visible">
            <line
                x1={line.lineStyle === 'dotted' ? t / 2 : 0}
                x2={line.lineStyle === 'dotted' ? 110 - t / 2 : 110}
                y1={Math.max(t, 2) / 2}
                y2={Math.max(t, 2) / 2}
                stroke="currentColor"
                strokeWidth={t}
                strokeDasharray={dash?.join(' ')}
                strokeLinecap={line.lineStyle === 'dotted' ? 'round' : 'butt'}
            />
        </svg>
    );
};
