import React, { useState } from 'react';
import { Layout } from 'lucide-react';
import { signIn } from '../access/session';

const inputClass =
    'w-full px-3 py-2.5 rounded-lg bg-ui-750 border border-overlay/[0.08] text-sm text-gray-50 placeholder:text-gray-500 focus:outline-none focus:border-red-500 disabled:opacity-60';

/** The way in for the role-based version: MedTrix email and PM tool password. */
export const SignInPage: React.FC = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const result = await signIn(email, password);
        if (result.error) {
            setError(result.error);
            setPassword('');
        }
        setBusy(false);
    };

    return (
        <div className="min-h-screen bg-ui-750 text-gray-100 flex items-center justify-center p-6">
            <div className="w-full max-w-sm bg-ui-925 border border-overlay/[0.06] rounded-2xl p-8 flex flex-col items-center text-center shadow-xl">
                <div className="w-12 h-12 bg-gradient-to-br from-red-600 to-red-800 rounded-xl flex items-center justify-center text-white shadow-sm mb-4">
                    <Layout size={24} />
                </div>
                <h1 className="text-xl font-bold text-gray-50">Banner Studio</h1>
                <p className="text-sm text-gray-300 mt-2">Use your MedTrix email.</p>
                <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 w-full flex flex-col gap-3 text-left" noValidate>
                    <label className="flex flex-col gap-1 text-xs font-medium text-gray-300">
                        Email
                        <input
                            type="email"
                            autoComplete="username"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={busy}
                            placeholder="name@medtrixhealthcare.com"
                            className={inputClass}
                        />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-gray-300">
                        Password
                        <input
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            disabled={busy}
                            className={inputClass}
                        />
                    </label>
                    <button
                        type="submit"
                        disabled={busy}
                        className="mt-2 w-full px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-semibold transition shadow-[0_2px_10px_rgba(220,38,38,0.35)]"
                    >
                        {busy ? 'Signing in…' : 'Sign in'}
                    </button>
                </form>
                {error && (
                    <p role="alert" className="mt-4 text-xs text-red-400">
                        {error}
                    </p>
                )}
            </div>
        </div>
    );
};
