import { describe, expect, it } from 'vitest';
import {
    DEFAULT_CLIENTS,
    UNASSIGNED_KEY,
    countInFolder,
    folderPathLabel,
    isInFolder,
    listClients,
    normalizeClientName,
} from './projectFolders';

const p = (mode: 'emr' | 'animated', client?: string, brandType?: 'branded' | 'unbranded') => ({ mode, client, brandType });

describe('project folders', () => {
    it('always offers the default clients, then the others alphabetically, ignoring case', () => {
        const clients = listClients([p('emr', 'Zeta'), p('emr', 'orserdu'), p('animated', 'Alpha'), p('emr', 'alpha')]);
        expect(clients).toEqual([...DEFAULT_CLIENTS, 'Alpha', 'Zeta']);
    });

    it('tidies client names', () => {
        expect(normalizeClientName('  New   Client  ')).toBe('New Client');
    });

    it('matches projects by type, client (any case) and brand', () => {
        const project = p('emr', 'Orserdu', 'branded');
        expect(isInFolder(project, { type: 'emr' })).toBe(true);
        expect(isInFolder(project, { type: 'animated' })).toBe(false);
        expect(isInFolder(project, { type: 'emr', client: 'ORSERDU' })).toBe(true);
        expect(isInFolder(project, { type: 'emr', client: 'Elzonris' })).toBe(false);
        expect(isInFolder(project, { type: 'emr', client: 'Orserdu', brand: 'branded' })).toBe(true);
        expect(isInFolder(project, { type: 'emr', client: 'Orserdu', brand: 'unbranded' })).toBe(false);
    });

    it('puts projects without a client or brand in Unassigned', () => {
        const projects = [p('emr'), p('emr', 'Orserdu'), p('emr', 'Orserdu', 'branded'), p('animated')];
        expect(countInFolder(projects, { type: 'emr', client: UNASSIGNED_KEY })).toBe(1);
        expect(countInFolder(projects, { type: 'emr', client: 'Orserdu', brand: UNASSIGNED_KEY })).toBe(1);
        expect(folderPathLabel(p('emr'))).toBe('Unassigned · Unassigned');
        expect(folderPathLabel(p('emr', 'Elzonris', 'unbranded'))).toBe('Elzonris · Unbranded');
    });
});
