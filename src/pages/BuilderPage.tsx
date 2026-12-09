import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { MainLayout } from '../components/Layout/MainLayout';
import type { AppMode } from '../components/ModeSelect/ModeSelect';
import { loadProject } from '../services/projectService';
import { useDesignStore } from '../store/designStore';
import { navigate } from '../router/hashRouter';

interface BuilderPageProps {
    /** Project id from `#/builder/:id`. Without one the user is sent to name a new banner first. */
    projectId?: string;
}

/**
 * Hosts the editor for one saved banner project. Every banner is created (and
 * named) before the editor opens, so the editor always has a project to
 * auto-save into; `#/builder` without an id redirects to the "New banner" step.
 */
export const BuilderPage: React.FC<BuilderPageProps> = ({ projectId }) => {
    const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [mode, setMode] = useState<AppMode>('animated');

    const loadProjectState = useDesignStore((s) => s.loadProjectState);

    useEffect(() => {
        if (!projectId) {
            navigate('/new');
            return;
        }

        let cancelled = false;
        const load = async () => {
            try {
                const project = await loadProject(projectId);
                if (cancelled) return;
                if (!project) {
                    setStatus('error');
                    return;
                }
                loadProjectState(project);
                setMode(project.mode);
                setStatus('ready');
            } catch (err) {
                console.error('Failed to open banner in the editor:', err);
                if (!cancelled) setStatus('error');
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [projectId, loadProjectState]);

    if (status === 'loading') {
        return (
            <div className="h-screen bg-[#1e1e26] flex flex-col items-center justify-center gap-3 text-gray-400">
                <Loader2 size={24} className="animate-spin" />
                <span className="text-sm">Opening banner...</span>
            </div>
        );
    }

    if (status === 'error') {
        return (
            <div className="h-screen bg-[#1e1e26] flex flex-col items-center justify-center gap-3 text-center">
                <AlertTriangle size={26} className="text-amber-400" />
                <h2 className="text-lg font-semibold text-gray-100">Could not open this banner</h2>
                <p className="text-sm text-gray-400">It may have been deleted, or the storage is unreachable.</p>
                <button
                    onClick={() => navigate('/banners')}
                    className="mt-2 px-4 py-2 rounded-md text-sm font-medium bg-red-600 text-white hover:bg-red-700"
                >
                    Back to banners
                </button>
            </div>
        );
    }

    // "Change mode" starts a new banner; the current one is already auto-saved
    // (pending edits are written when the editor closes).
    return <MainLayout mode={mode} onChangeMode={() => navigate('/new')} />;
};
