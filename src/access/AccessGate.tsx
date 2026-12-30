import React, { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAccessStore } from './accessStore';
import { ACCESS_TEXT, gateStep } from './gateView';
import { SignInPage } from '../pages/SignInPage';
import { AccessMessagePage } from '../pages/AccessMessagePage';

interface AccessGateProps {
    /** Current route path. */
    path: string;
    children: React.ReactNode;
}

/**
 * Renders the routes only once the person's access is ready (or in local
 * mode). An editor that is open when access is turned off, or can no longer be
 * checked, stays mounted under a notice.
 */
export const AccessGate: React.FC<AccessGateProps> = ({ path, children }) => {
    const status = useAccessStore((s) => s.status);
    const uid = useAccessStore((s) => s.account?.uid ?? null);
    const [gate, setGate] = useState<{ wasReady: boolean; uid: string | null }>({ wasReady: false, uid });

    const step = gateStep(gate.wasReady, gate.uid, status, path, uid);
    // Adjust state during render: remember whether the routes are mounted for this account.
    if (step.wasReady !== gate.wasReady || uid !== gate.uid) setGate({ wasReady: step.wasReady, uid });

    const { view } = step;
    if (view === 'signed-out') return <SignInPage />;
    if (view !== 'app' && view !== 'app-access-lost' && view !== 'app-access-error') {
        return <AccessMessagePage view={view} />;
    }

    const notice =
        view === 'app-access-lost' ? ACCESS_TEXT.accessLost : view === 'app-access-error' ? ACCESS_TEXT.accessError : null;

    // Same tree shape for every app view, so the editor is not remounted when a notice appears.
    return (
        <>
            {children}
            {notice && (
                <div
                    role="alert"
                    className="fixed top-0 left-0 right-0 z-[100] bg-red-700 text-white text-sm font-medium px-4 py-2 flex items-center justify-center gap-2 shadow-lg"
                >
                    <AlertTriangle size={16} className="shrink-0" />
                    {notice}
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="ml-2 px-2.5 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition"
                    >
                        Reload
                    </button>
                </div>
            )}
        </>
    );
};
