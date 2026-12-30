import { afterEach, describe, expect, it, vi } from 'vitest';
import { nameFromPmResponse, pmLogin, pmLoginUrl } from './pmAuth';

const respond = (status: number, body: string) =>
    vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

describe('pmLoginUrl', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('uses the dev-server proxy path in development', () => {
        vi.stubEnv('VITE_PM_LOGIN_URL', '');
        vi.stubEnv('DEV', true);
        expect(pmLoginUrl()).toBe('/pm-auth/api/v1/auth/login');
    });

    it('uses the PM tool address in a production build', () => {
        vi.stubEnv('VITE_PM_LOGIN_URL', '');
        vi.stubEnv('DEV', false);
        expect(pmLoginUrl()).toBe('https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/api/v1/auth/login');
    });

    it('prefers VITE_PM_LOGIN_URL when set', () => {
        vi.stubEnv('VITE_PM_LOGIN_URL', ' "https://example.test/login" ');
        expect(pmLoginUrl()).toBe('https://example.test/login');
    });
});

describe('pmLogin', () => {
    it('posts the email (as emailId, like the PM tool own login page) and password as JSON', async () => {
        const fetchImpl = respond(200, '{}');
        await pmLogin('a@medtrixhealthcare.com', 'pw', fetchImpl);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
        expect(url).toBe(pmLoginUrl());
        expect(init.method).toBe('POST');
        expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
        expect(init.body).toBe('{"emailId":"a@medtrixhealthcare.com","password":"pw"}');
    });

    it('succeeds with the name from the response', async () => {
        expect(await pmLogin('a@x', 'pw', respond(200, '{"data":{"token":"t","fullName":"Asha R"}}'))).toEqual({ ok: true, name: 'Asha R' });
    });

    it('succeeds on the PM tool reply shape, wrapped in data or not', async () => {
        const reply = { accessToken: 't', refreshToken: 'r', empId: 7, user_Type: 'E', employee_Name: 'Asha R', emailId: 'a@x' };
        expect(await pmLogin('a@x', 'pw', respond(200, JSON.stringify({ data: reply })))).toEqual({ ok: true, name: 'Asha R' });
        expect(await pmLogin('a@x', 'pw', respond(200, JSON.stringify(reply)))).toEqual({ ok: true, name: 'Asha R' });
    });

    it.each(['OK', '{}', '{"success":true}', '{"data":{"employee_Name":"Asha R"}}', '{"accessToken":"  "}'])(
        'treats a 200 with no login token (%s) as a failed sign-in',
        async (body) => {
            expect(await pmLogin('a@x', 'pw', respond(200, body))).toEqual({ ok: false, reason: 'failed' });
        },
    );

    it.each(['{"success":false}', '{"isSuccess":false}', '{"status":false}'])(
        'treats a 200 that says %s as wrong credentials',
        async (body) => {
            expect(await pmLogin('a@x', 'pw', respond(200, body))).toEqual({ ok: false, reason: 'wrong-credentials' });
        },
    );

    it.each([400, 401, 403])('treats HTTP %i as wrong credentials', async (status) => {
        expect(await pmLogin('a@x', 'pw', respond(status, 'Invalid'))).toEqual({ ok: false, reason: 'wrong-credentials' });
    });

    it('treats a server error as a failed sign-in', async () => {
        expect(await pmLogin('a@x', 'pw', respond(500, 'boom'))).toEqual({ ok: false, reason: 'failed' });
    });

    it('treats a network failure as unreachable', async () => {
        const fetchImpl = vi.fn(async () => {
            throw new TypeError('Failed to fetch');
        }) as unknown as typeof fetch;
        expect(await pmLogin('a@x', 'pw', fetchImpl)).toEqual({ ok: false, reason: 'unreachable' });
    });
});

describe('nameFromPmResponse', () => {
    it('reads the PM tool employee_Name field', () => {
        expect(nameFromPmResponse({ data: { employee_Name: ' Asha R ' } })).toBe('Asha R');
        expect(nameFromPmResponse({ employeeName: 'Asha R' })).toBe('Asha R');
    });

    it('joins first and last name', () => {
        expect(nameFromPmResponse({ firstName: 'Asha', lastName: 'R' })).toBe('Asha R');
    });

    it('looks at the top level, then data, then user', () => {
        expect(nameFromPmResponse({ name: ' Top ' })).toBe('Top');
        expect(nameFromPmResponse({ data: { displayName: 'In Data' } })).toBe('In Data');
        expect(nameFromPmResponse({ user: { userName: 'In User' } })).toBe('In User');
    });

    it('returns null when there is no usable name', () => {
        expect(nameFromPmResponse(null)).toBeNull();
        expect(nameFromPmResponse('text')).toBeNull();
        expect(nameFromPmResponse({ user: { name: '  ' } })).toBeNull();
    });
});

describe('pmLogin refuses unclear answers (final review)', () => {
    it.each([
        '{"statusCode":401}',
        '{"status":401}',
        '{"success":"false"}',
        '{"status":"error"}',
        '{"status":"failed"}',
        '{"error":"Invalid credentials"}',
        '{"isSuccess":"False"}',
    ])('treats a 200 with %s as wrong credentials', async (body) => {
        expect(await pmLogin('a@x', 'pw', respond(200, body))).toEqual({ ok: false, reason: 'wrong-credentials' });
    });

    it('treats a 200 web page (HTML) as a failed sign-in', async () => {
        const fetchImpl = vi.fn(
            async () => new Response('<html><body>Login</body></html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
        ) as unknown as typeof fetch;
        expect(await pmLogin('a@x', 'pw', fetchImpl)).toEqual({ ok: false, reason: 'failed' });
    });

    it('treats a 2xx whose body cannot be read as a failed sign-in', async () => {
        const broken = { status: 200, ok: true, headers: new Headers(), text: async () => { throw new Error('cut off'); } };
        const fetchImpl = vi.fn(async () => broken) as unknown as typeof fetch;
        expect(await pmLogin('a@x', 'pw', fetchImpl)).toEqual({ ok: false, reason: 'failed' });
    });

    it('still accepts a plain success answer', async () => {
        expect(await pmLogin('a@x', 'pw', respond(200, '{"success":true,"token":"t"}'))).toEqual({ ok: true, name: null });
        expect(await pmLogin('a@x', 'pw', respond(200, '{"status":200,"data":{"accessToken":"t","name":"Asha R"}}'))).toEqual({ ok: true, name: 'Asha R' });
    });
});
