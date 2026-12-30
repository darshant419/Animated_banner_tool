import React, { useState } from 'react';
import { Layout } from 'lucide-react';
import { ACCESS_TEXT, messageButtons, type MessageView } from '../access/gateView';
import { useAccessStore } from '../access/accessStore';
import { confirmSignOutAnyway, retryAccess, signOutSafely } from '../access/session';

interface AccessMessagePageProps {
    view: 'loading' | MessageView;
}

const buttonClass = 'px-4 py-2 rounded-lg text-sm font-semibold transition';

/** Full-page message for every gate state but sign-in: a spinner while loading. */
export const AccessMessagePage: React.FC<AccessMessagePageProps> = ({ view }) => {
    const hasAccount = useAccessStore((s) => s.account !== null);
    const [signingOut, setSigningOut] = useState(false);
    const handleSignOut = async () => {
        setSigningOut(true);
        try {
            await signOutSafely(confirmSignOutAnyway);
        } finally {
            setSigningOut(false);
        }
    };

    if (view === 'loading') {
        return (
            <div className="min-h-screen bg-ui-750 flex items-center justify-center" aria-busy="true" aria-label="Loading">
                <div className="w-8 h-8 border-2 border-red-600 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    const buttons = messageButtons(view, hasAccount);

    return (
        <div className="min-h-screen bg-ui-750 text-gray-100 flex items-center justify-center p-6">
            <div className="w-full max-w-sm bg-ui-925 border border-overlay/[0.06] rounded-2xl p-8 flex flex-col items-center text-center shadow-xl">
                <div className="w-12 h-12 bg-gradient-to-br from-red-600 to-red-800 rounded-xl flex items-center justify-center text-white shadow-sm mb-4">
                    <Layout size={24} />
                </div>
                <h1 className="text-xl font-bold text-gray-50">Banner Studio</h1>
                <p role="alert" className="text-sm text-gray-300 mt-2">
                    {ACCESS_TEXT[view]}
                </p>
                {(buttons.retry || buttons.signOut) && (
                    <div className="mt-6 flex items-center gap-2">
                        {buttons.retry && (
                            <button
                                type="button"
                                onClick={retryAccess}
                                className={`${buttonClass} bg-red-600 hover:bg-red-500 text-white`}
                            >
                                Retry
                            </button>
                        )}
                        {buttons.signOut && (
                            <button
                                type="button"
                                onClick={() => void handleSignOut()}
                                disabled={signingOut}
                                className={`${buttonClass} text-gray-300 bg-overlay/[0.06] hover:bg-overlay/[0.1] hover:text-gray-50 disabled:opacity-50 disabled:cursor-not-allowed`}
                            >
                                {signingOut ? 'Signing out…' : 'Sign out'}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
