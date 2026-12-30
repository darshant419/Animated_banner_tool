import { User } from 'lucide-react';
import { formatCreatorLabel } from '../../utils/creatorLabel';

/** Small "who made this, and when" pill. Renders nothing for banners made before creators were recorded. */
export const CreatorBadge: React.FC<{
    project: { createdById?: string; createdByName?: string; createdAt?: number };
    className?: string;
}> = ({ project, className = '' }) => {
    const label = formatCreatorLabel(project);
    if (!label) return null;
    return (
        <span
            title={label}
            className={`inline-flex max-w-full items-center gap-1 rounded-full bg-overlay/[0.06] px-2 py-0.5 text-[10px] text-gray-300 ${className}`}
        >
            <User size={10} className="shrink-0" />
            <span className="truncate">{label}</span>
        </span>
    );
};
