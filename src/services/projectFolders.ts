/**
 * Project structure of the banner tool:
 *
 *   Banner builder
 *     └─ banner type      EMR banner | Animated banner      (project.mode)
 *         └─ client       Orserdu, Elzonris, …               (project.client)
 *             └─ brand    Branded | Unbranded                (project.brandType)
 *                 └─ project name → its canvas board (the editor)
 *
 * Projects saved before folders existed have no client / brand and are shown
 * in an "Unassigned" folder until they are moved.
 */

export type BannerType = 'emr' | 'animated';
export type BrandType = 'branded' | 'unbranded';

export const BANNER_TYPES: Array<{ id: BannerType; label: string; short: string }> = [
    { id: 'emr', label: 'EMR Banner', short: 'EMR' },
    { id: 'animated', label: 'Animated Banner', short: 'Animated' },
];

export const BRAND_TYPES: Array<{ id: BrandType; label: string }> = [
    { id: 'branded', label: 'Branded' },
    { id: 'unbranded', label: 'Unbranded' },
];

/** Clients that are always offered, even before they have a project. */
export const DEFAULT_CLIENTS = ['Orserdu', 'Elzonris', 'Geron'];

/** Folder name for projects without a client / brand (older projects). */
export const UNASSIGNED = 'Unassigned';
/** URL value for the unassigned folder (a real client could be called "Unassigned"). */
export const UNASSIGNED_KEY = '__unassigned';

export interface ProjectFolder {
    client?: string;
    brandType?: BrandType;
}

interface FolderedProject extends ProjectFolder {
    mode: BannerType;
}

export const bannerTypeLabel = (mode: BannerType) => BANNER_TYPES.find((t) => t.id === mode)?.label ?? mode;
export const brandLabel = (brand?: BrandType) => BRAND_TYPES.find((b) => b.id === brand)?.label ?? UNASSIGNED;

/** Tidy client name: trimmed, single spaces, at most 60 characters. */
export const normalizeClientName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 60);

export const isBrandType = (value: unknown): value is BrandType => value === 'branded' || value === 'unbranded';

/** Same client regardless of letter case ("orserdu" = "Orserdu"). */
export const sameClient = (a?: string, b?: string) =>
    !!a && !!b && normalizeClientName(a).toLowerCase() === normalizeClientName(b).toLowerCase();

/**
 * Every client to offer: the defaults, then clients used by projects (in the
 * spelling first seen), alphabetically after the defaults. Case-insensitive.
 */
export const listClients = (projects: Array<{ client?: string }>, extra: string[] = []): string[] => {
    const clients: string[] = [...DEFAULT_CLIENTS];
    const add = (name?: string) => {
        const clean = name ? normalizeClientName(name) : '';
        if (clean && !clients.some((c) => sameClient(c, clean))) clients.push(clean);
    };
    const others: string[] = [];
    [...projects.map((p) => p.client), ...extra].forEach((name) => {
        const clean = name ? normalizeClientName(name) : '';
        if (clean && !clients.some((c) => sameClient(c, clean)) && !others.some((c) => sameClient(c, clean))) others.push(clean);
    });
    others.sort((a, b) => a.localeCompare(b)).forEach(add);
    return clients;
};

/** The client folder a project lives in (its client, or Unassigned). */
export const clientKeyOf = (project: ProjectFolder) =>
    project.client && normalizeClientName(project.client) ? normalizeClientName(project.client) : UNASSIGNED_KEY;

/** True when the project is in the given folder level (unset levels match anything). */
export const isInFolder = (
    project: FolderedProject,
    folder: { type?: BannerType; client?: string; brand?: BrandType | typeof UNASSIGNED_KEY },
): boolean => {
    if (folder.type && project.mode !== folder.type) return false;
    if (folder.client) {
        if (folder.client === UNASSIGNED_KEY ? clientKeyOf(project) !== UNASSIGNED_KEY : !sameClient(project.client, folder.client)) return false;
    }
    if (folder.brand) {
        if (folder.brand === UNASSIGNED_KEY ? isBrandType(project.brandType) : project.brandType !== folder.brand) return false;
    }
    return true;
};

/** Number of projects in a folder. */
export const countInFolder = (
    projects: FolderedProject[],
    folder: Parameters<typeof isInFolder>[1],
) => projects.filter((p) => isInFolder(p, folder)).length;

/** "Orserdu · Branded" style path of a project (without the banner type). */
export const folderPathLabel = (project: ProjectFolder) =>
    `${project.client ? normalizeClientName(project.client) : UNASSIGNED} · ${brandLabel(project.brandType)}`;
