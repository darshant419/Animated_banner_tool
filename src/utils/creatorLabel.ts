/** The creator's display name, with a fallback for records that have an id but no name. */
export const creatorName = (p: { createdByName?: string }): string => p.createdByName?.trim() || 'Unknown';

/** Badge text for a banner: who created it and when. Null for banners made before creators were recorded. */
export function formatCreatorLabel(p: { createdById?: string; createdByName?: string; createdAt?: number }): string | null {
    if (!p.createdById) return null;
    const name = creatorName(p);
    if (!p.createdAt) return name;
    const when = new Date(p.createdAt).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
    return `${name} · ${when}`;
}
