/**
 * A write the app refused before sending it, because nobody with access is
 * signed in (for example, access was turned off while the editor stayed open).
 * It counts as a permission refusal, so auto-save stops instead of retrying.
 */
export class AccessRefusedError extends Error {
    constructor(message = 'Not signed in') {
        super(message);
        this.name = 'AccessRefusedError';
    }
}

/** True when Firestore or Storage (or the app itself) refused a request because the person lacks permission. */
export function isPermissionDenied(err: unknown): boolean {
    if (err instanceof AccessRefusedError) return true;
    if (typeof err !== 'object' || err === null) return false;
    const code = (err as { code?: unknown }).code;
    return code === 'permission-denied' || code === 'storage/unauthorized';
}
