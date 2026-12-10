import React, { useState } from 'react';
import { DashboardShell } from '../components/Shell/DashboardShell';
import { ModeSelect, type AppMode } from '../components/ModeSelect/ModeSelect';
import { NewBannerNameDialog } from '../components/Projects/NewBannerNameDialog';
import { applyStarterDesign, createBannerProject } from '../services/bannerProjects';
import { isBrandType, type ProjectFolder } from '../services/projectFolders';
import { navigate } from '../router/hashRouter';
import { useHashRoute } from '../router/useHashRoute';

/**
 * "New banner" step: choose the banner type (EMR static / animated), then the
 * client, branded / unbranded and the project name, then open its canvas
 * board (the editor). The project is created before the editor opens, so
 * every change auto-saves and uploads go to its own folder.
 *
 * `#/new?mode=emr&client=Orserdu&brand=branded` (from a folder on the
 * Banners page) skips the type step and pre-selects the folder.
 */
export const NewBannerPage: React.FC = () => {
    const { query } = useHashRoute();
    const queryMode: AppMode | null = query.mode === 'emr' || query.mode === 'animated' ? query.mode : null;
    const [pendingMode, setPendingMode] = useState<AppMode | null>(queryMode);
    const defaultFolder: ProjectFolder = {
        client: query.client || undefined,
        brandType: isBrandType(query.brand) ? query.brand : undefined,
    };

    const handleCreate = async (mode: AppMode, name: string, folder: ProjectFolder) => {
        applyStarterDesign(mode);
        const id = await createBannerProject(mode, name, folder);
        navigate(`/builder/${id}`);
    };

    return (
        <DashboardShell activePath="/new">
            <ModeSelect onSelect={setPendingMode} />
            {pendingMode && (
                <NewBannerNameDialog
                    key={pendingMode}
                    mode={pendingMode}
                    defaultFolder={pendingMode === queryMode ? defaultFolder : undefined}
                    onClose={() => setPendingMode(null)}
                    onCreate={(name, folder) => handleCreate(pendingMode, name, folder)}
                />
            )}
        </DashboardShell>
    );
};
