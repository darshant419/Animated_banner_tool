import React, { useState } from 'react';
import { FolderInput, Loader2, X } from 'lucide-react';
import { moveProjectToFolder, type ProjectSummary } from '../../services/projectService';
import { bannerTypeLabel, type BrandType } from '../../services/projectFolders';
import { ProjectFolderFields } from './ProjectFolderFields';
import { useClientList } from './useClientList';

interface MoveProjectDialogProps {
    project: ProjectSummary;
    onClose: () => void;
    /** Called after the project was moved. */
    onMoved: () => void;
}

/** Moves a banner project to another client / branded-unbranded folder. */
export const MoveProjectDialog: React.FC<MoveProjectDialogProps> = ({ project, onClose, onMoved }) => {
    const [client, setClient] = useState(project.client || '');
    const [brandType, setBrandType] = useState<BrandType>(project.brandType || 'branded');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const clients = useClientList(project.client ? [project.client] : []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!client || saving) return;
        setSaving(true);
        setError(null);
        try {
            await moveProjectToFolder(project.id, { client, brandType });
            onMoved();
        } catch (err) {
            console.error('Failed to move project:', err);
            setError('Could not move the project. Check your connection and try again.');
            setSaving(false);
        }
    };

    const close = () => { if (!saving) onClose(); };

    return (
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60" onClick={close}>
            <form
                onSubmit={handleSubmit}
                onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
                onClick={(e) => e.stopPropagation()}
                className="bg-ui-850 border border-ui-600 rounded-xl shadow-2xl w-[480px] max-w-[92vw]"
                aria-label="Move project"
            >
                <div className="flex items-center justify-between px-5 py-4 border-b border-ui-700">
                    <div className="flex items-center gap-2">
                        <FolderInput size={16} className="text-red-500" />
                        <div>
                            <h3 className="font-semibold text-sm text-gray-50">Move “{project.name}”</h3>
                            <p className="text-[11px] text-gray-400 mt-0.5">{bannerTypeLabel(project.mode)} · choose its client and type.</p>
                        </div>
                    </div>
                    <button type="button" onClick={close} disabled={saving} aria-label="Close" className="text-gray-400 hover:text-gray-50 disabled:opacity-40">
                        <X size={16} />
                    </button>
                </div>
                <div className="p-5">
                    <ProjectFolderFields
                        clients={clients}
                        client={client}
                        brandType={brandType}
                        onClientChange={setClient}
                        onBrandChange={setBrandType}
                        disabled={saving}
                    />
                    {error && <p className="mt-3 text-[11px] text-red-400">{error}</p>}
                </div>
                <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-ui-700">
                    <button type="button" onClick={close} disabled={saving} className="px-3 py-1.5 text-sm text-gray-400 hover:bg-ui-650 rounded-md disabled:opacity-40">
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={!client || saving}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-sm font-medium bg-red-600 text-white rounded-md hover:bg-red-700 disabled:opacity-40"
                    >
                        {saving && <Loader2 size={14} className="animate-spin" />}
                        Move
                    </button>
                </div>
            </form>
        </div>
    );
};
