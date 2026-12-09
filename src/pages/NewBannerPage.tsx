import React, { useState } from 'react';
import { DashboardShell } from '../components/Shell/DashboardShell';
import { ModeSelect, type AppMode } from '../components/ModeSelect/ModeSelect';
import { NewBannerNameDialog } from '../components/Projects/NewBannerNameDialog';
import { applyStarterDesign, createBannerProject } from '../services/bannerProjects';
import { navigate } from '../router/hashRouter';

/**
 * "New banner" step: choose the workflow (EMR static / animated), name the
 * banner, then open it in the editor. The project is created before the
 * editor opens, so every change auto-saves and uploads go to its own folder.
 */
export const NewBannerPage: React.FC = () => {
    const [pendingMode, setPendingMode] = useState<AppMode | null>(null);

    const handleCreate = async (mode: AppMode, name: string) => {
        applyStarterDesign(mode);
        const id = await createBannerProject(mode, name);
        navigate(`/builder/${id}`);
    };

    return (
        <DashboardShell activePath="/new">
            <ModeSelect onSelect={setPendingMode} />
            {pendingMode && (
                <NewBannerNameDialog
                    key={pendingMode}
                    mode={pendingMode}
                    onClose={() => setPendingMode(null)}
                    onCreate={(name) => handleCreate(pendingMode, name)}
                />
            )}
        </DashboardShell>
    );
};
