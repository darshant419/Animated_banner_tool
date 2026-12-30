/** A readable name from an email: `darshan.t@x.com` → "Darshan T". Empty when there is no email. */
export function nameFromEmail(email: string | null | undefined): string {
    const local = (email ?? '').trim().split('@')[0];
    return local
        .split(/[._-]+/)
        .filter(Boolean)
        .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
        .join(' ');
}
