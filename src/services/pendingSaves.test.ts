import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const deferred = <T>() => {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

describe('pending saves', () => {
    beforeEach(() => {
        vi.resetModules();
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    const load = () => import('./pendingSaves');

    it('trackSave passes the result and the rejection through', async () => {
        const { trackSave } = await load();
        await expect(trackSave(Promise.resolve('id'))).resolves.toBe('id');
        await expect(trackSave(Promise.reject(new Error('no')))).rejects.toThrow('no');
    });

    it('is true with nothing pending', async () => {
        const { waitForPendingSaves } = await load();
        await expect(waitForPendingSaves(10000)).resolves.toBe(true);
    });

    it('is true once a tracked save finishes', async () => {
        const { trackSave, waitForPendingSaves } = await load();
        const d = deferred<string>();
        void trackSave(d.promise);
        const result = waitForPendingSaves(10000);
        d.resolve('ok');
        await expect(result).resolves.toBe(true);
    });

    it('is false when a save fails', async () => {
        const { trackSave, waitForPendingSaves } = await load();
        const d = deferred<string>();
        trackSave(d.promise).catch(() => undefined);
        const result = waitForPendingSaves(10000);
        d.reject(new Error('refused'));
        await expect(result).resolves.toBe(false);
    });

    it('stays false after a save failed and settled, until a later save succeeds', async () => {
        const { trackSave, waitForPendingSaves } = await load();
        trackSave(Promise.reject(new Error('refused'))).catch(() => undefined);
        await vi.advanceTimersByTimeAsync(0);
        await expect(waitForPendingSaves(10000)).resolves.toBe(false);
        await expect(waitForPendingSaves(10000)).resolves.toBe(false);

        await trackSave(Promise.resolve('ok'));
        await expect(waitForPendingSaves(10000)).resolves.toBe(true);
    });

    it('clearSaveFailure forgets a settled failure (the next person on this tab is not warned)', async () => {
        const { trackSave, waitForPendingSaves, clearSaveFailure } = await load();
        trackSave(Promise.reject(new Error('refused'))).catch(() => undefined);
        await vi.advanceTimersByTimeAsync(0);
        await expect(waitForPendingSaves(10000)).resolves.toBe(false);

        clearSaveFailure();
        await expect(waitForPendingSaves(10000)).resolves.toBe(true);
    });

    it('is false when a save is still running at the timeout', async () => {
        const { trackSave, waitForPendingSaves } = await load();
        void trackSave(new Promise<string>(() => {}));
        const result = waitForPendingSaves(10000);
        await vi.advanceTimersByTimeAsync(10000);
        await expect(result).resolves.toBe(false);
    });

    it('also waits for a save that starts while it is waiting', async () => {
        const { trackSave, waitForPendingSaves } = await load();
        const first = deferred<string>();
        const second = deferred<string>();
        void trackSave(first.promise);
        let done = false;
        const result = waitForPendingSaves(10000).then((v) => {
            done = true;
            return v;
        });
        void trackSave(second.promise);
        first.resolve('a');
        await vi.advanceTimersByTimeAsync(0);
        expect(done).toBe(false);
        second.resolve('b');
        await expect(result).resolves.toBe(true);
    });
});
