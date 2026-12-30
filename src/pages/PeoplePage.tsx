import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DashboardShell } from '../components/Shell/DashboardShell';
import { useAccess } from '../access/useAccess';
import { canChangeMember, type Member } from '../access/permissions';
import { navigate } from '../router/hashRouter';
import { deleteMember, setMemberActive, setMemberRole, subscribeToMembers } from '../services/memberService';
import { formatDateTime } from '../utils/format';

const ROLE_LABEL = { owner: 'Owner', admin: 'Admin', user: 'User' } as const;

const rowButton =
    'px-2.5 py-1 rounded-md text-xs font-semibold bg-overlay/[0.06] text-gray-200 hover:bg-overlay/[0.12] hover:text-gray-50 transition disabled:opacity-50 disabled:cursor-not-allowed';

/** The Owner's page for managing who is an Admin, who is turned off, and who is removed. */
export const PeoplePage: React.FC = () => {
    const { member: actor, localMode, can } = useAccess();
    const allowed = can('people.manage') && !localMode;
    const [members, setMembers] = useState<Member[] | null>(null);
    const [loadFailed, setLoadFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [busyUid, setBusyUid] = useState<string | null>(null);
    const [rowErrors, setRowErrors] = useState<Record<string, boolean>>({});

    // Anyone else who opens #/people goes to the dashboard.
    useEffect(() => {
        if (!allowed) navigate('/');
    }, [allowed]);

    useEffect(() => {
        if (!allowed) return;
        return subscribeToMembers(
            (list) => {
                setMembers(list);
                setLoadFailed(false);
            },
            (err) => {
                console.error('Failed to load people:', err);
                setLoadFailed(true);
            },
        );
    }, [allowed, attempt]);

    if (!allowed) return null;

    const retry = () => {
        setLoadFailed(false);
        setMembers(null);
        setAttempt((n) => n + 1);
    };

    const run = async (uid: string, action: () => Promise<void>) => {
        setBusyUid(uid);
        setRowErrors((prev) => ({ ...prev, [uid]: false }));
        try {
            await action();
        } catch (err) {
            console.error('Failed to save member change:', err);
            setRowErrors((prev) => ({ ...prev, [uid]: true }));
        } finally {
            setBusyUid(null);
        }
    };

    const handleDelete = (m: Member) => {
        if (!window.confirm(`Delete ${m.name}? They will join again as a User if they sign in. To keep someone out, use Turn off instead.`)) return;
        void run(m.uid, () => deleteMember(m.uid));
    };

    return (
        <DashboardShell activePath="/people">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-6 sm:py-8">
                <h1 className="text-2xl font-bold tracking-tight text-gray-50">People</h1>
                <p className="mt-1 text-sm text-gray-400">Choose who is an Admin and who can use Banner Studio.</p>

                <div className="mt-6">
                    {loadFailed ? (
                        <div role="alert" className="flex flex-col items-center gap-3 text-center py-16">
                            <p className="text-sm text-red-400">Couldn&apos;t load people.</p>
                            <button
                                type="button"
                                onClick={retry}
                                className="px-3 py-1.5 rounded-md text-xs font-semibold bg-red-600 text-white hover:bg-red-700"
                            >
                                Retry
                            </button>
                        </div>
                    ) : members === null ? (
                        <div className="flex justify-center py-16 text-gray-400">
                            <Loader2 size={20} className="animate-spin" />
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-xl bg-ui-850 border border-ui-600">
                            <table className="w-full text-sm text-left">
                                <thead className="text-xs uppercase tracking-wide text-gray-400 border-b border-ui-600">
                                    <tr>
                                        <th className="px-4 py-3 font-semibold">Name</th>
                                        <th className="px-4 py-3 font-semibold">Email</th>
                                        <th className="px-4 py-3 font-semibold">Level</th>
                                        <th className="px-4 py-3 font-semibold">Status</th>
                                        <th className="px-4 py-3 font-semibold">First sign-in</th>
                                        <th className="px-4 py-3 font-semibold text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {members.map((m) => {
                                        const editable = canChangeMember(actor, m);
                                        const busy = busyUid === m.uid;
                                        return (
                                            <tr key={m.uid} className="border-b border-ui-600/60 last:border-0">
                                                <td className="px-4 py-3 font-medium text-gray-50">{m.name}</td>
                                                <td className="px-4 py-3 text-gray-300">{m.email}</td>
                                                <td className="px-4 py-3 text-gray-300">{ROLE_LABEL[m.role]}</td>
                                                <td className="px-4 py-3">
                                                    <span className={m.active ? 'text-emerald-400' : 'text-amber-400'}>
                                                        {m.active ? 'Active' : 'Off'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-gray-400">{m.createdAt ? formatDateTime(m.createdAt) : '—'}</td>
                                                <td className="px-4 py-3">
                                                    {editable && (
                                                        <div className="flex flex-wrap items-center justify-end gap-2">
                                                            {rowErrors[m.uid] && (
                                                                <span role="alert" className="text-xs text-red-400">
                                                                    Could not save. Try again.
                                                                </span>
                                                            )}
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                className={rowButton}
                                                                onClick={() =>
                                                                    void run(m.uid, () =>
                                                                        setMemberRole(m.uid, m.role === 'admin' ? 'user' : 'admin'),
                                                                    )
                                                                }
                                                            >
                                                                {m.role === 'admin' ? 'Remove Admin' : 'Make Admin'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                className={rowButton}
                                                                onClick={() => void run(m.uid, () => setMemberActive(m.uid, !m.active))}
                                                            >
                                                                {m.active ? 'Turn off' : 'Turn on'}
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={busy}
                                                                className={`${rowButton} !text-red-400 hover:!text-red-300`}
                                                                onClick={() => handleDelete(m)}
                                                            >
                                                                Delete
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>
        </DashboardShell>
    );
};
