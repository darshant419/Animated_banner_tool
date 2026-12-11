import type { DesignElement } from '../store/designStore';
import { EMR_ISI_TEXT } from '../templates/emrTemplates';
import type { IsiLibraryEntry } from '../templates/isiContent';

/**
 * A new ISI scroll tray: 300px wide, or the banner width when narrower. With
 * a library entry (e.g. Elzonris_ISI) it carries that entry's name, copy and
 * look; without one it gets the standard sample copy.
 */
export const createIsiPreset = (
    canvasWidth: number,
    entry?: IsiLibraryEntry,
): Omit<DesignElement, 'id' | 'x' | 'y'> & { width: number; height: number } => ({
    type: 'isiScroll',
    name: 'ISI',
    width: Math.min(300, Math.max(60, Math.round(canvasWidth) || 300)),
    height: 88,
    isiText: EMR_ISI_TEXT,
    isiScrollSpeed: 30,
    isiAutoStart: true,
    isiStartDelay: 2,
    fontSize: 12,
    fill: '#006937',
    ...(entry ? { name: entry.name, ...entry.content } : {}),
});
