import React, { useMemo, useRef, useState } from 'react';
import {
    Search, X, Upload, Loader2, Type, Square, Circle, Slash, ScrollText, SeparatorHorizontal,
} from 'lucide-react';
import { useDesignStore, type DesignElement } from '../../store/designStore';
import { EMR_ISI_TEXT } from '../../templates/emrTemplates';
import { fitMediaToCanvas, getSafeElementPosition } from '../../utils/canvasPosition';
import { uploadAndSaveAsset } from '../../services/assetService';

interface InsertPanelProps {
    onClose: () => void;
}

type NewElement = Omit<DesignElement, 'id' | 'x' | 'y'> & { width: number; height: number };

interface InsertItem {
    key: string;
    label: string;
    /** Extra words matched by the search box. */
    keywords: string;
    icon: React.ReactNode;
    create: () => NewElement;
}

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
        key: 'line',
        label: 'Line',
        keywords: 'line divider rule separator stroke border',
        icon: <Slash size={20} />,
        // The box height equals the thickness, so the line sits on the element.
        create: () => ({ type: 'line', width: 200, height: 2, stroke: '#000000', strokeWidth: 2, lineStyle: 'solid' }),
    },
    {
        key: 'isi',
        label: 'ISI',
        keywords: 'isi safety information scroll tray',
        icon: <ScrollText size={20} />,
        create: () => ({
            type: 'isiScroll',
            width: 300,
            height: 88,
            isiText: EMR_ISI_TEXT,
            isiScrollSpeed: 30,
            isiAutoStart: true,
            isiStartDelay: 2,
            fontSize: 12,
            fill: '#006937',
        }),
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
    const fileInputRef = useRef<HTMLInputElement>(null);

    const query = search.trim().toLowerCase();
    const items = useMemo(
        () => (query ? INSERT_ITEMS.filter((i) => `${i.label} ${i.keywords}`.toLowerCase().includes(query)) : INSERT_ITEMS),
        [query],
    );
    const showUpload = !query || 'upload image photo picture logo'.includes(query);

    const insert = (item: InsertItem) => {
        const preset = item.create();
        const { x, y } = getSafeElementPosition(canvasWidth, canvasHeight, {
            type: preset.type,
            width: preset.width,
            height: preset.height,
            transformOrigin: preset.transformOrigin,
        });
        addElement({ id: Date.now().toString(), ...preset, x, y });
    };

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

                {/* Elements */}
                {items.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2">
                        {items.map((item) => (
                            <button
                                key={item.key}
                                onClick={() => insert(item)}
                                className={`${cardBase} h-20`}
                                title={`Add ${item.label}`}
                            >
                                {item.icon}
                                <span className="text-[11px] font-semibold">{item.label}</span>
                            </button>
                        ))}
                    </div>
                ) : (
                    !showUpload && <p className="text-xs text-gray-500 text-center py-6">No elements match “{search}”.</p>
                )}
            </div>

            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleFileChange} />
        </div>
    );
};
