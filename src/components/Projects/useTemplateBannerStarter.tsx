import { useState } from 'react';
import type { AppMode } from '../ModeSelect/ModeSelect';
import { NewBannerNameDialog } from './NewBannerNameDialog';
import { useDesignStore } from '../../store/designStore';
import { createBannerProject } from '../../services/bannerProjects';
import type { BannerTemplateDoc } from '../../services/templateService';
import type { BannerTemplate } from '../../templates/emrTemplates';
import { navigate } from '../../router/hashRouter';
import type { ProjectFolder } from '../../services/projectFolders';

interface PendingStart {
    key: string;
    mode: AppMode;
    templateName: string;
    /** Folder pre-selected in the name dialog (a client template's own client). */
    folder?: ProjectFolder;
    /** Puts the template's design into the editor store. */
    prepare: () => void;
}

/**
 * "Use template" flow shared by the dashboard and the templates page: asks for
 * the banner name, creates the project from the template, then opens it in the
 * editor (where it auto-saves).
 */
export const useTemplateBannerStarter = () => {
    const [pending, setPending] = useState<PendingStart | null>(null);

    const startFromBuiltIn = (template: BannerTemplate) =>
        setPending({
            key: `builtin-${template.id}`,
            mode: template.mode,
            templateName: template.name,
            folder: template.client ? { client: template.client, brandType: template.brandType } : undefined,
            prepare: () => {
                const store = useDesignStore.getState();
                store.reset();
                store.loadTemplate(template.elements, template.width, template.height, template.totalDuration);
                if (template.loop === false) useDesignStore.getState().setLoop(false);
                useDesignStore.getState().clearHistory();
            },
        });

    const startFromSaved = (template: BannerTemplateDoc) =>
        setPending({
            key: `saved-${template.id}`,
            mode: template.mode,
            templateName: template.name,
            prepare: () => {
                useDesignStore.getState().reset();
                useDesignStore.getState().loadTemplateState(template);
            },
        });

    const dialog = pending ? (
        <NewBannerNameDialog
            key={pending.key}
            mode={pending.mode}
            defaultName={pending.templateName}
            defaultFolder={pending.folder}
            subtitle={`From template: ${pending.templateName}`}
            onClose={() => setPending(null)}
            onCreate={async (name, folder) => {
                pending.prepare();
                const id = await createBannerProject(pending.mode, name, folder);
                navigate(`/builder/${id}`);
            }}
        />
    ) : null;

    return { dialog, startFromBuiltIn, startFromSaved };
};
