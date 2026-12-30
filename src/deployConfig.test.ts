import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { UserConfig, UserConfigFnObject } from 'vite';
import config from '../vite.config';

// A hosted build cannot call the PM tool straight from the browser (it only allows
// pages on its own list), so hosting forwards /pm-auth to it, as the dev server does.

const repoFile = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

describe('hosted sign-in forwarding', () => {
    it('Netlify forwards /pm-auth to the PM tool API without redirecting the browser', () => {
        const rules = repoFile('public/_redirects').split(/\r?\n/).map((line) => line.trim().split(/\s+/));
        expect(rules).toContainEqual(['/pm-auth/*', 'https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/:splat', '200']);
    });

    it('production builds sign in through the forwarding path', () => {
        expect(repoFile('.env.production')).toMatch(/^VITE_PM_LOGIN_URL=\/pm-auth\/api\/v1\/auth\/login\s*$/m);
    });

    it('npm run preview forwards /pm-auth like the dev server', () => {
        const preview = (config as UserConfigFnObject)({ mode: 'production', command: 'serve', isSsrBuild: false, isPreview: true }) as UserConfig;
        expect(preview.preview?.proxy).toHaveProperty('/pm-auth');
        expect(preview.preview?.proxy).toEqual(preview.server?.proxy);
    });
});
