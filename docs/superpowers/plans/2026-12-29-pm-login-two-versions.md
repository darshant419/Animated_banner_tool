# PM Tool Login and Two Versions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace Firebase/Microsoft sign-in with the PM tool's login API, and add a no-login "direct" version for the Owner, from one codebase.

**Architecture:** `VITE_ACCESS_MODE` (`roles` default, `direct`) picks the version. `resolveAccess` turns session facts into one access state; direct mode resolves straight to the Owner (dev server only). The role-based session keeps `{ email, name }` in localStorage after a successful PM login and follows `members/{email}` in Firestore. Firebase Authentication is removed.

**Tech Stack:** React 19, Vite 7, TypeScript, zustand, Firebase 12 (Firestore, Storage only), vitest (node env, no DOM).

**Spec:** `docs/superpowers/specs/2026-12-29-pm-login-two-versions-design.md`

## Global Constraints

- Owner email: `darshan.t@medtrixhealthcare.com` (lowercase compare). Domain: `medtrixhealthcare.com`.
- PM login URL: `https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/api/v1/auth/login`; override `VITE_PM_LOGIN_URL`; dev server uses proxy path `/pm-auth/api/v1/auth/login` → target `https://projectmanagement.medtrixhealthcare.com`, path `/pm-auth` rewritten to `/pmtoolAPI_pub`.
- Request: `POST`, `Content-Type: application/json`, body `{ "email": ..., "password": ... }`.
- Stored session key: `bannerStudio.session`, value JSON `{ "email": string, "name": string }`. Never store or log the password or any token.
- Copy (exact):
  - not MedTrix: `Use your MedTrix email (@medtrixhealthcare.com).`
  - missing fields: `Enter your email and password.`
  - wrong: `Wrong email or password.`
  - unreachable: `Couldn't reach the PM tool. Check your connection, or ask the PM team to allow this web address.`
  - other: `Sign-in failed. Try again.`
  - db-setup page: `The database isn't set up for sign-in yet. The Owner needs to update the Firestore rules (see the release guide).`
  - direct-build page: `This version runs only on the Owner's computer.`
  - misconfigured page (unchanged): `Banner Studio is not set up: Firebase settings are missing from this build.`
- Member record id = lowercased email; `Member.uid` holds it; banner `createdById` = that email.
- Commands run from PowerShell in `D:\2026\Banner_tool\Animated_banner_tool` (Git Bash breaks vitest/vite). No commits: the Owner commits. Never read or change `.env`. Never contact live Firebase.

## Review Focus

1. Email typed with capitals or spaces (`  Darshan.T@MedTrixHealthcare.com `) → trimmed and lowercased before the PM request, the record id and the Owner check.
2. PM answers 200 with a plain-text or non-JSON body → success, name made from the email; never a crash.
3. Stored session in localStorage is corrupt JSON or a non-MedTrix email → treated as signed out (corrupt) / wrong-domain; the bad value is removed when corrupt.
4. Database rules not yet updated (`permission-denied` on the member read or create) → `db-setup` page, not "no access" and not an endless spinner.
5. Direct mode in a production build → `direct-build` page, never the tool.

---

### Task 1: Versions, Owner and access states

**Files:**
- Create: `src/access/owner.ts`, `src/access/owner.test.ts`, `src/utils/nameFromEmail.ts`, `src/utils/nameFromEmail.test.ts`, `.env.direct`
- Modify: `src/access/accessStore.ts` (+test), `src/access/gateView.ts` (+test), `src/access/useAccess.ts`, `src/components/Shell/DashboardShell.tsx`, `src/pages/PeoplePage.tsx`, `src/pages/AccessMessagePage.tsx`, `src/services/memberService.ts` (+test), `package.json`

**Interfaces:**
- Produces:
  - `nameFromEmail(email: string | null | undefined): string` — part before `@`, split on `.`, `_`, `-`, each piece capitalised, joined by spaces; `''` when empty.
  - `OWNER_EMAIL: string`, `isOwnerEmail(email: string | null | undefined): boolean`, `DIRECT_OWNER: Member` (`uid` and `email` = `OWNER_EMAIL`, `name` = `nameFromEmail(OWNER_EMAIL)`, role `owner`, active `true`), `withOwnerRule(member: Member): Member` (Owner email → role `owner`, active `true`; others unchanged).
  - `type AccessMode = 'roles' | 'direct'`; `accessMode(): AccessMode` reads `cleanEnv(import.meta.env.VITE_ACCESS_MODE)`, anything but `direct` → `roles`.
  - `AccessStatus` = `'loading' | 'signed-out' | 'wrong-domain' | 'no-access' | 'ready' | 'error' | 'db-setup' | 'misconfigured' | 'direct-build'` (`tenant-missing` removed).
  - `Account = { uid: string; email: string; name: string }` (uid = lowercased email).
  - `AccessState` gains `direct: boolean`.
  - `AccessInput = { configured; production; mode: AccessMode; started: boolean; account: Account | null; memberLoaded; member; error: boolean; dbSetup: boolean }`.

- [ ] **Step 1: Write failing tests**
  - `nameFromEmail.test.ts`: `'darshan.t@medtrixhealthcare.com'` → `'Darshan T'`; `'mary_jane-ross@x.com'` → `'Mary Jane Ross'`; `null` → `''`; `'  A.B@x.com '` → `'A B'`.
  - `owner.test.ts`: `isOwnerEmail(' Darshan.T@MedtrixHealthcare.com ')` true; other email false; `withOwnerRule` turns `{role:'user',active:false}` for the Owner email into `owner`/`true`, leaves others untouched; `DIRECT_OWNER.name === 'Darshan T'`.
  - `accessStore.test.ts` (replace tenant cases): direct + dev → ready, member `DIRECT_OWNER`, `direct: true`, `localMode: false`; direct + production → `direct-build`; unconfigured wins over direct (dev → local ready, prod → misconfigured); roles: `started:false` → loading; no account → signed-out; non-MedTrix → wrong-domain; `dbSetup` → db-setup (even with `error` true); `error` → error; not loaded → loading; inactive → no-access; active → ready with `direct:false`. `currentActor()` returns `{ id: member.uid, name }` in direct mode.
  - `gateView.test.ts`: `messageButtons('db-setup', true)` → retry true, signOut true; `messageButtons('direct-build', false)` → both false; tenant cases removed.
- [ ] **Step 2: Run** `npx vitest run src/access src/utils/nameFromEmail.test.ts` — expect FAIL.
- [ ] **Step 3: Implement.** In `gateView.ts`: `ACCESS_TEXT` drops `tenant-missing`, adds `'db-setup'` and `'direct-build'` with the exact copy; `messageButtons` view type gains both (`direct-build` like `misconfigured`; `db-setup` like `error`). `useAccess` also returns `direct`. `DashboardShell`: People link when `can('people.manage') && !localMode`; name shown when `!localMode && member`; Sign out button only when additionally `!direct`. `PeoplePage` unchanged except it keeps working in direct mode (allowed = `can('people.manage') && !localMode`). `AccessMessagePage` prop type follows the new statuses. `memberService.displayNameFor` fallback uses `nameFromEmail` instead of the raw email part (update its test expectation). `.env.direct` contains `VITE_ACCESS_MODE=direct`; `package.json` adds `"dev:direct": "vite --mode direct"`.
- [ ] **Step 4: Run** `npx vitest run src/access src/utils src/services/memberService.test.ts` — expect PASS. `session.ts` may not type-check yet; Task 3 replaces it.

### Task 2: PM login client and dev proxy

**Files:**
- Create: `src/services/pmAuth.ts`, `src/services/pmAuth.test.ts`
- Modify: `vite.config.ts`

**Interfaces:**
- Produces:
  - `type PmLoginResult = { ok: true; name: string | null } | { ok: false; reason: 'wrong-credentials' | 'unreachable' | 'failed' }`
  - `pmLoginUrl(): string` — `VITE_PM_LOGIN_URL` (cleaned) if set; else dev → `/pm-auth/api/v1/auth/login`; else the production URL.
  - `nameFromPmResponse(body: unknown): string | null` — first non-empty trimmed string among `name`, `fullName`, `displayName`, `userName`, else `firstName` + `lastName`, looked up on the body, then `body.data`, then `body.user`.
  - `pmLogin(email: string, password: string, fetchImpl?: typeof fetch): Promise<PmLoginResult>`

- [ ] **Step 1: Write failing tests** in `pmAuth.test.ts` with a stub `fetchImpl`:
  - posts to `pmLoginUrl()` with method `POST`, JSON header, body `{"email":"a@medtrixhealthcare.com","password":"pw"}`.
  - 200 + `{"data":{"fullName":"Asha R"}}` → `{ ok: true, name: 'Asha R' }`.
  - 200 + plain text `OK` → `{ ok: true, name: null }`.
  - 200 + `{"success":false}` / `{"isSuccess":false}` / `{"status":false}` → `wrong-credentials`.
  - 400, 401, 403 → `wrong-credentials`; 500 → `failed`.
  - `fetchImpl` rejects with `TypeError('Failed to fetch')` → `unreachable`.
  - `nameFromPmResponse({firstName:'Asha', lastName:'R'})` → `'Asha R'`; `null` → `null`; `{user:{name:'  '}}` → `null`.
- [ ] **Step 2: Run** `npx vitest run src/services/pmAuth.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** `pmAuth.ts`: read the body as text once, `JSON.parse` in a try. Never log the request body. In `vite.config.ts` add `server.proxy['/pm-auth']` = `{ target: 'https://projectmanagement.medtrixhealthcare.com', changeOrigin: true, secure: true, rewrite: p => p.replace(/^\/pm-auth/, '/pmtoolAPI_pub'), configure: proxy => proxy.on('proxyReq', req => req.removeHeader('origin')) }`.
- [ ] **Step 4: Run** the test — expect PASS.

### Task 3: Session on the PM login, sign-in form, Firebase Auth removed

**Files:**
- Modify: `src/access/session.ts`, `src/access/session.test.ts` (rewrite), `src/pages/SignInPage.tsx`, `src/services/firebase.ts`, `src/main.tsx` (comment only)

**Interfaces:**
- Consumes: Task 1 (`resolveAccess`, `accessMode`, `withOwnerRule`, `isOwnerEmail`, `nameFromEmail`, `Account`), Task 2 (`pmLogin`), existing `memberFromDoc`, `isPermissionDenied` (`services/firebaseErrors`), `waitForPendingSaves`, `clearSaveFailure`.
- Produces (same names screens already import):
  - `SIGN_IN_TEXT = { missing, notMedtrix, wrongCredentials, unreachable, failed }` with the Global Constraints copy.
  - `interface SessionStorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }`, `SESSION_KEY = 'bannerStudio.session'`.
  - `startSession(storage?: SessionStorageLike | null): () => void` — default `window.localStorage` when present (guard access in try), else an in-memory store.
  - `signIn(email: string, password: string): Promise<{ error: string | null }>`
  - `retryAccess(): void`, `signOutNow(): Promise<boolean>`, `confirmSignOutAnyway`, `signOutSafely(confirmLoss): Promise<boolean>` (behaviour unchanged).

- [ ] **Step 1: Write failing tests** (rewrite `session.test.ts`; keep its Firestore `onSnapshot`/`setDoc`/`getDoc` mocks and the sign-out mocks; drop `firebase/auth`; mock `../services/pmAuth`; pass an in-memory storage):
  - direct mode (`vi.stubEnv('VITE_ACCESS_MODE','direct')`): status ready as `DIRECT_OWNER`, no Firestore listener started.
  - no stored session → `signed-out`, no listener.
  - stored `{email:'a@medtrixhealthcare.com',name:'A'}` → listener on `members/a@medtrixhealthcare.com`, status loading.
  - corrupt stored value → signed-out and the key removed.
  - stored non-MedTrix email → `wrong-domain`, no listener.
  - server snapshot without record → `setDoc` with `{ name, email, role: 'user', active: true, createdAt, updatedAt, updatedBy: email }`; for the Owner email `role: 'owner'`.
  - snapshot with record → ready; Owner email with `role:'user', active:false` still ready as owner.
  - record `active:false` → no-access; record seen then deleted → no-access.
  - cache-only miss → error, no create.
  - listener error `{code:'permission-denied'}` → db-setup; `setDoc` rejecting with permission-denied → db-setup; other error → error.
  - `signIn('', 'x')` → `missing`, no `pmLogin` call; `signIn('a@gmail.com','x')` → `notMedtrix`, no call.
  - `signIn('  A@MedTrixHealthcare.com ', 'pw')`: `pmLogin` called with `'a@medtrixhealthcare.com'`; on `{ok:true,name:null}` storage holds `{"email":"a@medtrixhealthcare.com","name":"A"}` and the listener starts; returns `{error:null}`.
  - `pmLogin` results `wrong-credentials` / `unreachable` / `failed` map to their copy; storage untouched.
  - storage never contains the password (assert the stored string lacks it).
  - `signOutNow()` removes the key, stops the listener, status signed-out, returns true.
  - `signOutSafely`: existing cases (waits, asks on unsaved, clears editor/clipboard/route, `clearSaveFailure`).
  - `retryAccess()` with an account re-subscribes; without one does nothing harmful.
- [ ] **Step 2: Run** `npx vitest run src/access/session.test.ts` — expect FAIL.
- [ ] **Step 3: Implement** `session.ts`. Facts: `{ configured, started, account, memberLoaded, member, error, dbSetup }`; `publish()` passes `mode: accessMode()` and `production: import.meta.env.PROD`. Keep the `generation` guard against late callbacks and `includeMetadataChanges` + ignoring `hasPendingWrites`. Apply `withOwnerRule` to every parsed record. Remove all tenant/popup code. `SignInPage`: a `<form>` with email (`type="email"`, `autoComplete="username"`) and password (`type="password"`, `autoComplete="current-password"`) inputs, "Sign in" submit button (disabled and showing `Signing in…` while busy), subtitle `Use your MedTrix email and PM tool password.`, error under the button with `role="alert"`; password state cleared after a failed attempt. `firebase.ts`: remove `firebase/auth` import, `auth`, `getAuthInstance`.
- [ ] **Step 4: Run** `npx vitest run` and `npx tsc -b` — expect all PASS, no type errors. Grep `src` for `firebase/auth`, `TENANT`, `Microsoft` — expect no hits outside comments being removed.

### Task 4: Clean-up, rules and the release guide

**Files:**
- Delete: `firestore.interim.rules`, `storage.rules`, `firebase.json`, `firebase.interim.json`, `firebase.rollback.json`, `rules-backup/`, `rules-tests/`, `vitest.rules.config.ts`
- Modify: `firestore.rules`, `package.json`/`package-lock.json`, `.env.example`, `ARCHITECTURE.md` (CRLF: edit with Python `newline=''`), `docs/access-release-guide.md` (rewrite)

- [ ] **Step 1:** `firestore.rules` = the `git show HEAD:firestore.rules` content plus `match /members/{memberId} { allow read, write: if true; }` with a comment that levels are enforced by the app.
- [ ] **Step 2:** `npm uninstall firebase-tools @firebase/rules-unit-testing`; remove the `test:rules` script.
- [ ] **Step 3:** `.env.example`: drop the tenant lines; add commented `# VITE_PM_LOGIN_URL=` (optional override) and a note that `npm run dev:direct` uses `.env.direct`.
- [ ] **Step 4:** `ARCHITECTURE.md` Access Layer section: PM login, `members/{email}`, Owner by email, the two versions, open rules; replace the rules table with `firestore.rules` only.
- [ ] **Step 5:** Rewrite `docs/access-release-guide.md` for the Owner (no backend knowledge, click-by-click): using the direct version (`npm run dev:direct`, never upload); one-time Firestore rules paste (Firebase console → Firestore Database → Rules → select all, paste `firestore.rules`, Publish); what to ask the PM team (allow the hosted address; sample response); build and upload (`npm run build`, upload `dist/`, keep a copy of the old site); first sign-in makes the Owner automatically; People page; meaning of each sign-in and access message; going back (re-upload the old copy).
- [ ] **Step 6: Verify** `npx vitest run` (all pass), `npm run build` (passes), `npx eslint .` (0 errors). Browser check on port 5199 with `$env:VITE_FIREBASE_API_KEY='your_api_key_here'` (local mode loads the dashboard), and `npx vite --mode direct --port 5199 --strictPort` with the same placeholder (local mode still wins: dashboard loads). Stop only that server by PID.
