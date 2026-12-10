import type { DesignElement } from '../store/designStore';
import { EMR_ISI_TEXT } from '../templates/emrTemplates';

/** A new ISI scroll tray with sample copy: 300px wide, or the banner width when narrower. */
export const createIsiPreset = (canvasWidth: number): Omit<DesignElement, 'id' | 'x' | 'y'> & { width: number; height: number } => ({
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
});
