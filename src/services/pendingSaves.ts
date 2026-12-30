/**
 * Keeps track of banner saves that are queued or running, so sign-out can wait
 * for them instead of dropping the person's latest changes. A save that failed
 * stays remembered until a later save succeeds, so a refusal that settled
 * before Sign out is still warned about.
 */

const pending = new Set<Promise<boolean>>();
let failed = false;

/** Passes a save through unchanged while recording it until it settles. */
export function trackSave<T>(save: Promise<T>): Promise<T> {
    const settled: Promise<boolean> = save.then(
        () => {
            failed = false;
            return true;
        },
        () => {
            failed = true;
            return false;
        },
    );
    pending.add(settled);
    void settled.then(() => pending.delete(settled));
    return save;
}

/** Forgets a failed save, e.g. after sign-out, so the next person on this tab is not warned about it. */
export function clearSaveFailure(): void {
    failed = false;
}

/**
 * Waits until no tracked save is running (including saves that start while
 * waiting). False if the latest save failed or the time ran out.
 */
export async function waitForPendingSaves(timeoutMs: number): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });
    try {
        while (pending.size > 0) {
            const outcome = await Promise.race([Promise.all([...pending]), timeout]);
            if (outcome === 'timeout') return false;
        }
        return !failed;
    } finally {
        clearTimeout(timer);
    }
}
