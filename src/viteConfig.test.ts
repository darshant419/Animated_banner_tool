import { describe, expect, it } from 'vitest';
import type { UserConfig, UserConfigFnObject } from 'vite';
import config from '../vite.config';

const resolve = (mode: string): UserConfig =>
    (config as UserConfigFnObject)({ mode, command: 'serve', isSsrBuild: false, isPreview: false });

describe('vite config', () => {
    it('serves the direct version only on this computer (final review)', () => {
        expect(resolve('direct').server?.host).toBe('localhost');
    });

    it('keeps the network address for the role-based version', () => {
        expect(resolve('development').server?.host).toBe(true);
    });

    it('keeps the PM sign-in proxy in both versions', () => {
        expect(resolve('direct').server?.proxy).toHaveProperty('/pm-auth');
        expect(resolve('development').server?.proxy).toHaveProperty('/pm-auth');
    });
});
