import { useEffect, useState } from 'react';
import { listProjects } from '../../services/projectService';
import { listClients } from '../../services/projectFolders';

/**
 * Clients to offer in pickers: the default clients plus every client already
 * used by a project (so a client added on one machine shows up everywhere
 * once it has a project).
 */
export const useClientList = (extra: string[] = []): string[] => {
    const [projectClients, setProjectClients] = useState<string[]>([]);

    useEffect(() => {
        let cancelled = false;
        listProjects()
            .then((projects) => {
                if (!cancelled) setProjectClients(projects.map((p) => p.client || '').filter(Boolean));
            })
            .catch((err) => console.warn('Could not load the clients used by banners:', err));
        return () => {
            cancelled = true;
        };
    }, []);

    return listClients(projectClients.map((client) => ({ client })), extra);
};
