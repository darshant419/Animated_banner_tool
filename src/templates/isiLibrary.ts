import { EMR_ISI_TEXT } from './emrTemplates';
import { ELZONRIS_ISI } from './elzonrisIsi';
import { GERON_ISI } from './geronIsi';
import type { IsiLibraryEntry } from './isiContent';

export { ELZONRIS_ISI, GERON_ISI };

/** The standard ISI every new tray got before the library existed. */
export const ORSERDU_ISI: IsiLibraryEntry = {
    id: 'orserdu',
    name: 'Orserdu_ISI',
    client: 'Orserdu',
    description: 'ORSERDU (elacestrant), the standard ISI. Green headings, black copy.',
    content: {
        isiText: EMR_ISI_TEXT,
        fontSize: 12,
        fill: '#006937',
    },
};

/** The ISI contents offered by the ISI button and the ISI properties. */
export const ISI_LIBRARY: IsiLibraryEntry[] = [ELZONRIS_ISI, GERON_ISI, ORSERDU_ISI];

export const getIsiLibraryEntry = (id: string): IsiLibraryEntry | undefined => ISI_LIBRARY.find((e) => e.id === id);

/** The library entry a tray currently shows (same copy), if any. */
export const findIsiLibraryEntry = (el: { isiText?: string }): IsiLibraryEntry | undefined =>
    ISI_LIBRARY.find((e) => e.content.isiText === el.isiText);
