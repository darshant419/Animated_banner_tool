import { cleanEnv } from './env';

/**
 * Sign-in through the PM tool's login API. The banner tool only learns whether
 * the email and password are right (and the person's name, if sent); it never
 * stores or logs the password or the PM tool's login code.
 *
 * Request and reply follow the PM tool's own login page
 * (https://medtrixhealthcarepmtool.netlify.app/login): it posts `{ emailId, password }`
 * and reads `accessToken`/`token` and `employee_Name` from the reply, at the top
 * level or under `data`. A reply without a login token is never a yes.
 */

const PM_LOGIN_URL = 'https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/api/v1/auth/login';
/** On the dev server, Vite proxies this path to the PM tool (see vite.config.ts). */
const DEV_PROXY_URL = '/pm-auth/api/v1/auth/login';

export type PmLoginResult =
    | { ok: true; name: string | null }
    | { ok: false; reason: 'wrong-credentials' | 'unreachable' | 'failed' };

export function pmLoginUrl(): string {
    const override = cleanEnv(import.meta.env.VITE_PM_LOGIN_URL);
    if (override) return override;
    return import.meta.env.DEV ? DEV_PROXY_URL : PM_LOGIN_URL;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const nameIn = (obj: Record<string, unknown>): string | null => {
    for (const key of ['employee_Name', 'employeeName', 'name', 'fullName', 'displayName', 'userName']) {
        const value = text(obj[key]);
        if (value) return value;
    }
    const joined = [text(obj.firstName), text(obj.lastName)].filter(Boolean).join(' ');
    return joined || null;
};

/** The person's name from a login response, or null when it has none. */
export function nameFromPmResponse(body: unknown): string | null {
    if (!isObject(body)) return null;
    for (const candidate of [body, body.data, body.user]) {
        if (isObject(candidate)) {
            const name = nameIn(candidate);
            if (name) return name;
        }
    }
    return null;
}

const TOKEN_KEYS = ['accessToken', 'access_token', 'token', 'jwt'];

/** True when the reply carries a login token, the PM tool's sign that the password was right. */
const hasToken = (body: unknown): boolean => {
    if (!isObject(body)) return false;
    return [body, body.data].some((candidate) => isObject(candidate) && TOKEN_KEYS.some((key) => text(candidate[key]) !== ''));
};

const FAILURE_WORDS = ['false', 'error', 'failed', 'fail', 'failure', 'unauthorized', 'invalid'];

const failureValue = (value: unknown): boolean => {
    if (value === false) return true;
    if (typeof value === 'number') return value >= 400;
    if (typeof value === 'string') return FAILURE_WORDS.includes(value.trim().toLowerCase());
    return false;
};

/**
 * True when a 2xx body still says the sign-in failed. Errs on the side of
 * refusing: an unclear "no" must never let someone in.
 */
const saysNo = (body: unknown): boolean => {
    if (!isObject(body)) return false;
    if (['success', 'isSuccess', 'status', 'statusCode'].some((key) => failureValue(body[key]))) return true;
    const error = body.error;
    return error === true || (typeof error === 'string' && error.trim() !== '') || isObject(error);
};

export async function pmLogin(email: string, password: string, fetchImpl: typeof fetch = fetch): Promise<PmLoginResult> {
    let response: Response;
    try {
        response = await fetchImpl(pmLoginUrl(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ emailId: email, password }),
        });
    } catch {
        // Network down, or the browser refused because this web address is not on the PM tool's list.
        return { ok: false, reason: 'unreachable' };
    }

    if (response.status === 400 || response.status === 401 || response.status === 403) {
        return { ok: false, reason: 'wrong-credentials' };
    }
    if (!response.ok) return { ok: false, reason: 'failed' };

    // A web page instead of an API answer (a redirect to a login page, an error page) is not a yes.
    if ((response.headers?.get('content-type') ?? '').toLowerCase().includes('text/html')) {
        return { ok: false, reason: 'failed' };
    }

    let raw: string;
    try {
        raw = await response.text();
    } catch {
        return { ok: false, reason: 'failed' };
    }
    let body: unknown = null;
    try {
        body = JSON.parse(raw);
    } catch {
        body = null;
    }
    if (saysNo(body)) return { ok: false, reason: 'wrong-credentials' };
    if (!hasToken(body)) return { ok: false, reason: 'failed' };
    return { ok: true, name: nameFromPmResponse(body) };
}
