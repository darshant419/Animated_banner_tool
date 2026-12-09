import React, { useState } from 'react';
import { FolderPlus, Loader2, X } from 'lucide-react';
import type { AppMode } from '../ModeSelect/ModeSelect';

interface NewBannerNameDialogProps {
    mode: AppMode;
    /** Pre-filled name (e.g. the template's name). */
    defaultName?: string;
    /** Shown under the title, e.g. "From template: EMR Static Banner". */
    subtitle?: string;
    onClose: () => void;
    /** Creates the project; reject to show the error and keep the dialog open. */
    onCreate: (name: string) => Promise<void>;
}

const MODE_LABEL: Record<AppMode, string> = {
    emr: 'EMR banner (static)',
    animated: 'Animated banner',
};

/**
 * Names a new banner before the editor opens. The banner is created as a
 * project straight away, so every change auto-saves into it and uploaded
 * images are stored in its own folder. Mount it fresh (with a key) per use.
 */
export const NewBannerNameDialog: React.FC<NewBannerNameDialogProps> = ({
    mode,
    defaultName = '',
    subtitle,
    onClose,
    onCreate,
}) => {
    const [name, setName] = useState(defaultName);
    const [isCreating, setIsCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const trimmed = name.trim();

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!trimmed || isCreating) return;
        setIsCreating(true);
        setError(null);
        try {
            await onCreate(trimmed);
        } catch (err) {
            console.error('Failed to create banner project:', err);
            setError('Could not create the project. Check your connection and try again.');
            setIsCreating(false);
        }
    };

    const handleClose = () => {
        if (!isCreating) onClose();
    };

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60" onClick={handleClose}>
            <form
                onSubmit={handleSubmit}
                onKeyDown={(e) => { if (e.key === 'Escape') handleClose(); }}
                className="bg-[#15151c] border border-[#2a2a35] rounded-xl shadow-2xl w-[440px] max-w-[92vw]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between px-5 py-4 border-b border-[#232330]">
                    <div className="flex items-center gap-2">
                        <FolderPlus size={16} className="text-red-500" />
                        <div>
                            <h3 className="font-semibold text-sm text-gray-50">Name your banner</h3>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                                {subtitle ?? MODE_LABEL[mode]} · changes save automatically to this project.
                            </p>
                        </div>
                    </div>
                    <button type="button" onClick={handleClose} disabled={isCreating} className="text-gray-400 hover:text-white disabled:opacity-40">
                        <X size={16} />
                    </button>
                </div>

                <div className="p-5">
                    <label htmlFor="new-banner-name" className="text-[11px] text-gray-400 mb-1 block">Project name</label>
                    <input
                        id="new-banner-name"
                        autoFocus
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        onFocus={(e) => e.currentTarget.select()}
                        maxLength={120}
                        placeholder="e.g. Spring HCP campaign"
                        disabled={isCreating}
                        className="w-full border border-[#2a2a35] rounded-md px-3 py-2 text-sm bg-[#1a1a21] text-gray-100 focus:border-red-500 focus:outline-none disabled:opacity-60"
                    />
                    {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
                </div>

                <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-[#232330]">
                    <button
                        type="button"
                        onClick={handleClose}
                        disabled={isCreating}
                        className="px-3 py-1.5 text-sm text-gray-400 hover:bg-[#26262f] rounded-md disabled:opacity-40"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={!trimmed || isCreating}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-40"
                    >
                        {isCreating && <Loader2 size={14} className="animate-spin" />}
                        {isCreating ? 'Creating…' : 'Create & open editor'}
                    </button>
                </div>
            </form>
        </div>
    );
};
