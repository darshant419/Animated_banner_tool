# Microsoft Sign-in, Owner / Admin / User Roles, Creator Labels: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Only MedTrix staff can use Banner Studio, signing in with their Microsoft account. Each person is Owner, Admin or User. Firebase rules enforce the levels, and new banners show who made them and when.

**Architecture:** Firebase Authentication handles Microsoft sign-in. The levels live in Firestore `members/{uid}`: the app creates a person's record as a User the first time they sign in, and Firestore and Storage rules enforce what each level may do. In the app, one access store holds the signed-in member, and one permissions module answers every "can this person…?" question. The project service reads the same store to stamp the creator onto banners.

**Tech Stack:** React 19, TypeScript 5.9, Zustand 5, Firebase 12 (Auth, Firestore, Storage), Vitest 4. New dev dependencies: `firebase-tools` and `@firebase/rules-unit-testing`. The emulator needs Java; Eclipse Temurin 21 is installed.

**Spec:** `docs/superpowers/specs/2026-12-28-microsoft-signin-roles-design.md`

## Global Constraints

**App and data**
- No server code. The app stays a static build with hash routes.
- Levels are exactly `owner`, `admin` and `user`. Member records live at `members/{uid}`, keyed by the Firebase user ID.
- The only sign-in provider is `microsoft.com`.
- Allowed email: it must end in `@medtrixhealthcare.com`, compared in lowercase. Subdomains are not allowed.
- The app never writes `role: 'owner'`. The Owner record is set by hand in the Firebase console.
- Local mode (no Firebase settings, development build) acts as the Owner with no login. A production build without Firebase settings shows an error page.
- Banners made before release are not changed or backfilled.

**Safety and repository**
- Never run tests, scripts or rule deployments against the live Firebase project.
- Rules tests use the emulator with `--project demo-banner`. Never print or change `.env`.
- Never put the email of the Firebase managing account in repository files.
- Do not commit. The user commits; each task ends with a checkpoint report instead.

**Tooling**
- Run npm, npx, vitest, tsc and eslint from PowerShell in `D:\2026\Banner_tool\Animated_banner_tool`. Git Bash's lowercase `d:` path breaks vitest and vite.
- Keep each file's line endings when editing.
  - CRLF: `PropertiesPanel.tsx`, `ui.tsx`, `Timeline.tsx`, `MainLayout.tsx`, `richText.ts`, `designStore.ts`.
  - Check any other file before editing it.

**Tests and checks**
- Vitest runs `src/**/*.test.ts` in a node environment. Put logic in `.ts` files and test it there. Do not add a DOM testing library.
- Baseline before this work:
  - 963 tests pass and the build passes.
  - Lint shows 0 errors and 34 warnings. Add no new warnings.
- "Full check" means `npm test`, `npm run build` and `npm run lint`. All three must pass.
- Browser checks run with a placeholder key, which puts the app in local mode:
  - Start: `$env:VITE_FIREBASE_API_KEY='your_api_key_here'; npx vite --port 5199 --strictPort`.
  - Stop only the server you started, by its PID.

**Wording**

| Situation | Text shown |
|---|---|
| Sign-in page | Title "Banner Studio", line "Use your MedTrix Microsoft account.", one button "Sign in with Microsoft" |
| Popup blocked | "Allow pop-ups for this site, then try again." |
| Popup closed by the person | Nothing |
| Wrong or missing email | "Sign in with your MedTrix (@medtrixhealthcare.com) account." with a Sign out button |
| Turned off | "You don't have access. Ask the owner." with a Sign out button |
| Access check failed | "Could not check your access." with Retry and Sign out |
| Production build without Firebase settings | "Banner Studio is not set up: Firebase settings are missing from this build." |

## Review Focus

These failure modes follow from the spec but no spec test covers them. Each one gets a test in the task that owns the code.

1. **The member record cannot be read** (offline or a network error) while signed in.
   - Show "Could not check your access." with Retry.
   - Never show the no-access page, and never try to create the record.
   - Pinned in Task 3.
2. **A new person signs in from two tabs at the same moment.** The second record create is refused, because the record now exists and the write counts as an update.
   - The app reads the record again and carries on.
   - It does not show an error.
   - Pinned in Task 3.
3. **A person is turned off while the app is open.** The record listener flips them to the no-access page at once.
   - Exception: an editor they have open stays open with a notice. It is not torn down mid-save.
   - Pinned in Task 3.
4. **The Microsoft account has no display name.** The member name and the banner label use the part of the email before the `@`, never an empty badge.
   - Pinned in Tasks 3 and 4.
5. **A banner payload already carries creator fields.**
   - A User duplicates an old banner that has no creator: the copy's creator is the User, so the User can delete the copy.
   - Saving an existing banner never sends `createdById` or `createdByName`, even when the loaded project carried them.
   - Pinned in Task 4.

## File Structure

| File | Responsibility |
|---|---|
| `src/access/permissions.ts` | Levels, `Member`, `can()`, banner/asset/member checks, the email-domain check |
| `src/access/accessStore.ts` | Session state, `resolveAccess`, `currentActor` |
| `src/access/session.ts` | Microsoft sign-in, the auth and member listeners, joining, safe sign-out |
| `src/access/gateView.ts` | Which screen the gate shows, given status, route and history |
| `src/access/AccessGate.tsx`, `src/access/useAccess.ts` | The gate around the routes; the permission hook for screens |
| `src/services/memberService.ts` | Parse member records; the Owner's member writes |
| `src/services/firebaseErrors.ts` | Recognise permission refusals |
| `src/services/pendingSaves.ts` | Lets sign-out wait for saves |
| `src/utils/creatorLabel.ts` | Badge text |
| `src/pages/SignInPage.tsx`, `src/pages/AccessMessagePage.tsx`, `src/pages/PeoplePage.tsx` | New pages |
| `firestore.rules`, `firestore.interim.rules`, `storage.rules` | Final rules and temporary release rules |
| `firebase.json`, `firebase.interim.json`, `firebase.rollback.json` | Emulator and deploy configs, with no default project |
| `vitest.rules.config.ts`, `rules-tests/` | Rules tests in the emulator |
| `docs/access-release-guide.md` | Release, rollback and hosting steps for the owner |

---

### Task 1: Permission model

**Files:**
- Create `src/access/permissions.ts`.
- Create `src/access/permissions.test.ts`.

**Interfaces — Produces:**

```ts
export type Role = 'owner' | 'admin' | 'user';
export interface Member { uid: string; name: string; email: string; role: Role; active: boolean; createdAt?: number }
export type Action = 'banner.deleteAny' | 'library.delete' | 'people.manage';
export const MEDTRIX_DOMAIN = 'medtrixhealthcare.com';
export function isMedtrixEmail(email: string | null | undefined): boolean;
export function can(member: Member | null, action: Action): boolean;
export function canDeleteBanner(member: Member | null, banner: { createdById?: string }): boolean;
export function canDeleteAsset(member: Member | null, asset: { projectId?: string }): boolean;
export function canChangeMember(actor: Member | null, target: Member): boolean;
```

- `banner.deleteAny` covers deleting banners that the person did not create, including banners with no creator.
- `library.delete` covers deleting templates and shared images (assets with no `projectId`).
- Viewing, editing, creating, duplicating and exporting are open to every active member, so they need no action.

- [ ] **Step 1: Write failing table tests.** Use an owner, an admin and a user, all active.

  | Check | Owner | Admin | User |
  |---|---|---|---|
  | `can(…, 'banner.deleteAny')`, `can(…, 'library.delete')` | true | true | false |
  | `can(…, 'people.manage')` | true | false | false |
  | `canDeleteBanner` on `{ createdById: <own uid> }` | true | true | true |
  | `canDeleteBanner` on `{ createdById: 'other' }` and on `{}` | true | true | false |
  | `canDeleteAsset` on `{ projectId: 'p1' }` | true | true | true |
  | `canDeleteAsset` on `{}` | true | true | false |

  Also assert:
  - A `null` member, and an owner with `active: false`, get false from every function.
  - `canChangeMember` for an active owner: true on an admin or a user; false on themselves and on another record whose `role` is `'owner'`.
  - `canChangeMember` with an admin as the actor: false.
  - `isMedtrixEmail` is true for `'darshan.t@medtrixhealthcare.com'`, for `'Name@MedTrixHealthcare.com'` and for `'  a@medtrixhealthcare.com '`.
  - `isMedtrixEmail` is false for `'a@gmail.com'`, `'a@evil.medtrixhealthcare.com'`, `'medtrixhealthcare.com'`, `''`, `null` and `undefined`.
- [ ] **Step 2:** Run `npx vitest run src/access`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `permissions.ts`.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Checkpoint.** Report to the user. Suggested commit message: `feat: add owner/admin/user permission model`.

---

### Task 2: Firestore and Storage rules, tested in the emulator

**Files:**
- Modify `firestore.rules` and `package.json`.
- Create:
  - `firestore.interim.rules`, `storage.rules`;
  - `firebase.json`, `firebase.interim.json`, `firebase.rollback.json`;
  - `vitest.rules.config.ts`;
  - `rules-tests/helpers.ts`, `rules-tests/firestore.test.ts`, `rules-tests/storage.test.ts`, `rules-tests/interim.test.ts`.

**Interfaces — Produces:**
- The script `npm run test:rules`.
- The data shapes that later tasks must write:
  - **Member create:** exactly `name` (string), `email` (the token email in lowercase), `role: 'user'`, `active: true`, `createdAt` and `updatedAt` (server time), `updatedBy` (own uid).
  - **Owner's member update:** changes only `role` (`'admin'` or `'user'`), `active`, `updatedAt` and `updatedBy` (Owner's uid).
  - **Banner create:**
    - `createdById` equals the person's uid; `createdByName` is a string.
    - `updatedById` equals the person's uid; `updatedByName` is a string.
  - **Banner update:**
    - `updatedById` equals the person's uid.
    - `createdById` and `createdByName` are unchanged, including staying absent.

- [ ] **Step 1: Set up the emulator.**
  - Install `firebase-tools` and `@firebase/rules-unit-testing` as dev dependencies.
  - `firebase.json`:
    - Firestore rules point to `firestore.rules`; Storage rules point to `storage.rules`.
    - It declares the Firestore and Storage emulators.
    - It has no `.firebaserc` and no default project.
  - `firebase.interim.json`: Firestore rules only, pointing to `firestore.interim.rules`.
  - `firebase.rollback.json`:
    - Firestore points to `firestore.interim.rules`.
    - Storage points to `rules-backup/storage.live.rules`. The owner fills that file in at release (Task 8).
  - Add this script:

    ```json
    "test:rules": "firebase emulators:exec --project demo-banner --only firestore,storage \"vitest run --config vitest.rules.config.ts\""
    ```

  - `vitest.rules.config.ts`:
    - It includes `rules-tests/**/*.test.ts` with `fileParallelism: false`, because the files share one emulator.
    - It sets `testTimeout: 20000`.
  - If `java -version` fails in the shell, first run `$env:JAVA_HOME='C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot'; $env:Path="$env:JAVA_HOME\bin;$env:Path"`.
- [ ] **Step 2: Write the shared test helpers.** In `rules-tests/helpers.ts`, `contextFor(env, who)` returns `authenticatedContext(uid, { email, firebase: { sign_in_provider } })`.
  - **Seeded members** (written with rules disabled):
    - `owner1` (role `owner`)
    - `admin1` (role `admin`)
    - `user1` and `user2` (role `user`)
    - `off1` (role `user`, `active: false`)
  - **Seeded banners:**
    - `mine`, created by `user1`
    - `theirs`, created by `user2`
    - `old`, with no creator fields
- [ ] **Step 3: Write failing Firestore tests** in `rules-tests/firestore.test.ts`. Assert:
  - **Permissions table.** Test every row of the spec's table for each level.
    - Read, list, create and update on `projects`, `projects/old/assets/a1`, `assets` and `bannerTemplates`.
    - Delete a banner: `user1` deletes `mine`, but not `theirs` or `old`. `admin1` and `owner1` delete both.
    - Delete an asset in `projects/{id}/assets`: allowed for every level.
    - Delete in `assets` or `bannerTemplates`: only `admin1` and `owner1`.
  - **Refused everything:**
    - signed out;
    - sign-in provider `password`;
    - email `guest@gmail.com`;
    - a signed-in account with no member record;
    - `off1`.
  - **Allowed:** email `User1@MedTrixHealthcare.com` (other letter case) reaching `user1`'s data.
  - **Reading a missing banner** `projects/new1`: allowed for an active member, because saving reads first.
  - **Banner creates:**
    - Refused with `createdById: 'user2'` written by `user1`.
    - Refused without `createdByName`.
  - **Banner updates:**
    - Refused when they change `createdById`, add `createdById` to `old`, or set `updatedById` to someone else.
    - Allowed when an update to `old` leaves creator fields absent.
  - **Members, self-join:**
    - `newbie` (no record) can read their own missing record.
    - `newbie` can create it with the exact create shape.
    - Refused: creating with `role: 'admin'` or `'owner'`, with `active: false`, with an email that differs from the token's, with an extra field, or creating `members/someoneElse`.
  - **Members, reading:**
    - Every person reads their own record, including `off1`.
    - Only `owner1` reads other records and lists the collection.
  - **Members, Owner's writes:**
    - `owner1` changes `user1` to `admin` and back.
    - `owner1` turns `user1` off and on, and deletes `user2`.
    - `owner1` cannot set anyone's role to `owner`.
    - `owner1` cannot change, turn off or delete their own record, or another record with `role: 'owner'`.
    - `owner1` cannot change `name` or `email`.
  - **Members, others:** `admin1` and `user1` cannot update or delete any member record, including their own.
  - **Unused collection:** `templates/x` is refused to everyone.
- [ ] **Step 4: Write failing Storage tests** in `rules-tests/storage.test.ts`.
  - Every active level can read, write and delete `projects/p1/assets/x.png`.
  - Every active level can read and write `thumbnails/p1.webp`.
  - `assets/x.png` can be uploaded by `user1`, but only `admin1` and `owner1` can delete it.
  - Signed out, `off1` and `guest@gmail.com` are refused everywhere.
- [ ] **Step 5: Write failing interim tests** in `rules-tests/interim.test.ts`, against `firestore.interim.rules`.
  - Signed out, reading and writing succeed on `projects`, `projects/p1/assets`, `assets`, `bannerTemplates` and `templates`.
  - The `members` cases from Step 3 behave exactly as they do in the final rules.
- [ ] **Step 6:** Run `npm run test:rules`. Expected: FAIL.
- [ ] **Step 7: Write `firestore.rules`.**

  ```
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      function signedIn() {
        return request.auth != null
          && request.auth.token.firebase.sign_in_provider == 'microsoft.com'
          && request.auth.token.email is string
          && request.auth.token.email.lower().matches('^[^@]+@medtrixhealthcare[.]com$');
      }
      function meDoc() { return get(/databases/$(database)/documents/members/$(request.auth.uid)); }
      function isMember() { return signedIn() && exists(/databases/$(database)/documents/members/$(request.auth.uid)) && meDoc().data.active == true; }
      function isAdmin() { return isMember() && meDoc().data.role in ['admin', 'owner']; }
      function isOwner() { return isMember() && meDoc().data.role == 'owner'; }
      function same(field) { return request.resource.data.get(field, null) == resource.data.get(field, null); }

      match /members/{uid} {
        allow get: if signedIn() && (uid == request.auth.uid || isOwner());
        allow list: if isOwner();
        allow create: if signedIn() && uid == request.auth.uid
          && request.resource.data.keys().hasOnly(['name', 'email', 'role', 'active', 'createdAt', 'updatedAt', 'updatedBy'])
          && request.resource.data.name is string
          && request.resource.data.email == request.auth.token.email.lower()
          && request.resource.data.role == 'user' && request.resource.data.active == true
          && request.resource.data.createdAt == request.time && request.resource.data.updatedAt == request.time
          && request.resource.data.updatedBy == request.auth.uid;
        allow update: if isOwner() && uid != request.auth.uid && resource.data.role != 'owner'
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['role', 'active', 'updatedAt', 'updatedBy'])
          && request.resource.data.role in ['admin', 'user'] && request.resource.data.active is bool
          && request.resource.data.updatedBy == request.auth.uid;
        allow delete: if isOwner() && uid != request.auth.uid && resource.data.role != 'owner';
      }
      match /projects/{projectId} {
        allow read: if isMember();
        allow create: if isMember()
          && request.resource.data.createdById == request.auth.uid && request.resource.data.createdByName is string
          && request.resource.data.updatedById == request.auth.uid && request.resource.data.updatedByName is string;
        allow update: if isMember() && same('createdById') && same('createdByName')
          && request.resource.data.updatedById == request.auth.uid;
        allow delete: if isAdmin() || (isMember() && resource.data.get('createdById', null) == request.auth.uid);

        match /assets/{assetId} {
          allow read, write: if isMember();
        }
      }
      match /assets/{id} {
        allow read, create, update: if isMember();
        allow delete: if isAdmin();
      }
      match /bannerTemplates/{id} {
        allow read, create, update: if isMember();
        allow delete: if isAdmin();
      }
    }
  }
  ```

- [ ] **Step 8: Write `storage.rules`.**
  - Use the same `signedIn` check.
  - Read the member record with `firestore.get(/databases/(default)/documents/members/$(request.auth.uid))`, at most once per check.
  - Paths:
    - `thumbnails/{file}` and `projects/{projectId}/assets/{file}`: read and write for active members.
    - `assets/{file}`: read, create and update for active members; delete for `admin` or `owner`.
    - Everything else is denied.
- [ ] **Step 9: Write `firestore.interim.rules`.**
  - Include the same functions and the same `members` block.
  - `projects`, `projects/{id}/assets`, `assets`, `bannerTemplates` and `templates` stay `allow read, write: if true`, as in today's file.
- [ ] **Step 10:** Run `npm run test:rules`. Expected: PASS. Then run the full check. Expected: PASS.
- [ ] **Step 11: Checkpoint.** Suggested commit message: `feat: enforce levels in Firestore and Storage rules`.

---

### Task 3: Sign-in, member record and access gate

**Files:**
- Modify:
  - `src/services/firebase.ts`, `src/App.tsx`, `src/main.tsx`;
  - `src/components/Shell/DashboardShell.tsx`, `.env.example`.
- Create:
  - `src/access/accessStore.ts`, `src/access/accessStore.test.ts`;
  - `src/access/session.ts`, `src/access/session.test.ts`;
  - `src/access/gateView.ts`, `src/access/gateView.test.ts`;
  - `src/access/AccessGate.tsx`, `src/access/useAccess.ts`;
  - `src/services/memberService.ts`, `src/services/memberService.test.ts`;
  - `src/pages/SignInPage.tsx`, `src/pages/AccessMessagePage.tsx`.

**Interfaces:**
- **Consumes:** `Member`, `Role`, `isMedtrixEmail` and `can` from Task 1.
- **Produces:**

```ts
// accessStore.ts
export type AccessStatus = 'loading' | 'signed-out' | 'wrong-domain' | 'no-access' | 'ready' | 'error' | 'misconfigured';
export interface Account { uid: string; email: string | null; name: string }
export interface AccessState { status: AccessStatus; account: Account | null; member: Member | null; localMode: boolean }
export const useAccessStore: UseBoundStore<StoreApi<AccessState>>;
export const LOCAL_OWNER: Member; // { uid: 'local', name: 'Local', email: 'local', role: 'owner', active: true }
export function resolveAccess(input: { configured: boolean; production: boolean; authReady: boolean;
  account: Account | null; memberLoaded: boolean; member: Member | null; error: boolean }): AccessState;
export function currentActor(): { id: string; name: string } | null; // from member when status is 'ready'
// memberService.ts
export function memberFromDoc(uid: string, data: Record<string, unknown> | undefined): Member | null;
export function displayNameFor(user: { displayName: string | null; email: string | null }): string;
// session.ts
export function startSession(): () => void;
export function signIn(): Promise<{ error: string | null }>;
export function retryAccess(): void;
export function signOutNow(): Promise<void>; // replaced by signOutSafely in Task 5
// gateView.ts
export type GateView = 'app' | 'app-access-lost' | Exclude<AccessStatus, 'ready'>;
export function gateView(status: AccessStatus, path: string, wasReadyThisSession: boolean): GateView;
// useAccess.ts
export function useAccess(): { member: Member | null; localMode: boolean; can: (a: Action) => boolean;
  canDeleteBanner: (b: { createdById?: string }) => boolean; canDeleteAsset: (a: { projectId?: string }) => boolean };
// firebase.ts
export const getAuthInstance: () => Auth | null;
```

- [ ] **Step 1: Write failing `resolveAccess` tests.**
  - Not configured in development: `ready`, `localMode: true`, member `LOCAL_OWNER`.
  - Not configured in production: `misconfigured`.
  - Auth not ready: `loading`. Signed in with a MedTrix email but the member not loaded: `loading`.
  - Auth ready with no account: `signed-out`.
  - Account email `a@gmail.com`, or `null`: `wrong-domain`, whatever the member state is.
  - Member `null` after loading, or `active: false`: `no-access`, keeping the account.
  - `error: true` while signed in with a MedTrix email: `error`, never `no-access`. This is Review Focus 1.
  - An active member: `ready`.
  - `currentActor()` returns `{ id, name }` of the member only when the status is `ready`.
- [ ] **Step 2: Write failing `memberService` tests.**
  - `memberFromDoc('u1', { name: 'A', email: 'a@x', role: 'admin', active: true })` returns that member.
  - An unknown role, or a missing `active`, returns `null`.
  - `displayNameFor({ displayName: '  ', email: 'darshan.t@medtrixhealthcare.com' })` is `'darshan.t'`. This is Review Focus 4.
  - `displayNameFor` with a display name returns it trimmed.
- [ ] **Step 3: Write failing `gateView` tests.**
  - `ready` gives `app`.
  - `no-access` gives `no-access` on `/banners`.
  - `no-access` on `/builder/p1` gives `app-access-lost` when `wasReadyThisSession` is true, and `no-access` when it is false. This is Review Focus 3.
  - Every other status maps to itself.
- [ ] **Step 4: Write failing `startSession` tests.** Use `vi.mock` for `firebase/auth`, `firebase/firestore` and `../services/firebase`, in the style of `projectService.test.ts`.
  - An account with email `Darshan.T@MedTrixHealthcare.com` listens to `members/<uid>`.
  - A snapshot with no record:
    - creates it once with `setDoc`, holding `{ name, email: 'darshan.t@medtrixhealthcare.com', role: 'user', active: true, createdAt, updatedAt, updatedBy: uid }`;
    - the next snapshot makes the status `ready`.
  - **Two tabs (Review Focus 2):** the create rejects with `permission-denied`, and a fresh `getDoc` finds the record. The status becomes `ready`, not `error`.
  - The create rejects and the record is still missing: the status is `error`.
  - The listener errors (`unavailable`): the status is `error`, and no create is attempted.
  - `retryAccess()` subscribes again.
  - A later snapshot with `active: false` makes the status `no-access`. A later snapshot with `role: 'admin'` updates the member.
  - An account with email `a@gmail.com`: `wrong-domain`, with no listener and no create.
  - Changing account stops the old listener.
- [ ] **Step 5:** Run `npx vitest run src/access src/services/memberService.test.ts`. Expected: FAIL.
- [ ] **Step 6: Implement the store, the member parsing and the session.**
  - `firebase.ts` creates Auth with `getAuth(app)` in `initFirebase`, using the default persistence, so people stay signed in on that PC.
  - `signIn` uses:
    - `new OAuthProvider('microsoft.com')`;
    - `setCustomParameters({ prompt: 'select_account', tenant: import.meta.env.VITE_MICROSOFT_TENANT_ID })`;
    - `signInWithPopup`.
  - `signIn` errors:
    - `auth/popup-blocked` returns the "Allow pop-ups…" text.
    - `auth/popup-closed-by-user` and `auth/cancelled-popup-request` return `null`.
    - Any other error returns "Sign-in failed. Try again."
  - Add `VITE_MICROSOFT_TENANT_ID=` to `.env.example`.
  - Do not require `email_verified`: Microsoft accounts often arrive unverified.
- [ ] **Step 7: Implement the gate.**
  - `main.tsx` calls `startSession()` after `initFirebase()`.
  - `AccessGate` wraps the routes in `App`:
    - It renders children only for `app` and `app-access-lost`. No page mounts and no data loads before `ready`.
    - For `app-access-lost` it also shows a fixed red bar: "Your access was turned off. Your latest changes may not be saved."
  - `SignInPage` covers `signed-out`. `AccessMessagePage` shows the wording table's text for `wrong-domain`, `no-access`, `error` and `misconfigured`, and a spinner for `loading`.
  - The header in `DashboardShell` shows the member's name and a Sign out button that calls `signOutNow`. Both are hidden in local mode.
- [ ] **Step 8:** Run the affected tests. Expected: PASS. Then run the full check. Expected: PASS, with no new warnings.
- [ ] **Step 9: Browser check in local mode.**
  - Expected: the app opens straight onto the dashboard as before.
  - Expected: no name and no Sign out button in the header.
- [ ] **Step 10: Checkpoint.** Suggested commit message: `feat: add Microsoft sign-in, member records and access gate`.

---

### Task 4: Creator stamps and banner labels

**Files:**
- Modify:
  - `src/services/projectService.ts` and its test;
  - `src/pages/BannersPage.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/BannerDetailPage.tsx`;
  - `src/components/Projects/ProjectsModal.tsx`.
- Create `src/utils/creatorLabel.ts` and `src/utils/creatorLabel.test.ts`.

**Interfaces:**
- **Consumes:** `currentActor()` from Task 3.
- **Produces:**
  - Optional fields on `FirebaseProject`: `createdById?`, `createdByName?`, `updatedById?`, `updatedByName?` (all strings).
  - `ProjectSummary` gains `createdById` and `createdByName`.
  - New function:

```ts
export function formatCreatorLabel(p: { createdById?: string; createdByName?: string; createdAt?: number }): string | null;
```

- [ ] **Step 1: Write failing label tests.**
  - `formatCreatorLabel({ createdById: 'u1', createdByName: 'Darshan T', createdAt: new Date(2026, 11, 28, 12, 40).getTime() })` is `'Darshan T · 28 Dec 2026, 12:40'`.
  - Use `'en-GB'` with `day: 'numeric'`, `month: 'short'`, `year: 'numeric'`, `hour: '2-digit'`, `minute: '2-digit'`, `hour12: false`.
  - No `createdById`: `null`, even when a name is present.
  - A `createdById` with an empty name gives `'Unknown · …'`.
- [ ] **Step 2: Write failing save tests** in `projectService.test.ts`. Set the access store to an active member `{ uid: 'u1', name: 'Asha K' }`.
  - **Creating** (`getDoc` reports missing): `setDoc` receives `createdById: 'u1'`, `createdByName: 'Asha K'`, `updatedById: 'u1'` and `updatedByName: 'Asha K'`.
  - **Duplicating** (create with a payload carrying `createdById: 'u9'`, `createdByName: 'Old'`): the stamps are `u1` / `Asha K`. This is Review Focus 5.
  - **Updating** (`getDoc` reports existing) with a payload carrying `createdById: 'u9'`:
    - the merged write has no `createdById` and no `createdByName`;
    - it has `updatedById: 'u1'`. This is Review Focus 5.
  - **Moving to a folder:** `moveProjectToFolder` also writes `updatedById` and `updatedByName`. Update the existing "writes only the client / brand fields" test to expect them.
  - **No actor** in Firebase mode: `saveProjectToFirestore` rejects with "Not signed in".
  - **Local mode:** an update keeps the stored `createdById`.
  - **Reading:** `listProjects` and `loadProject` return `createdById` and `createdByName` when they are strings, and leave them out otherwise.
- [ ] **Step 3:** Run `npx vitest run src/services/projectService.test.ts src/utils/creatorLabel.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement the stamps and the label.**
- [ ] **Step 5: Show the badge.**
  - Show `formatCreatorLabel(project)` as a small pill: lucide `User` icon at size 10, `text-[10px]`, `bg-overlay/[0.06]`, `text-gray-300`, truncated, with the full text as `title`.
  - Places:
    - the `ProjectCard` on the Banners page, under the updated time;
    - the recent banners on the dashboard;
    - the rows in `ProjectsModal`;
    - a "Created by" row on the banner detail page, next to the existing "Created" row.
  - Render nothing when the label is `null`, so old banners look exactly as today.
- [ ] **Step 6:** Run the full check. Expected: PASS.
- [ ] **Step 7: Browser check in local mode.**
  - A new banner shows "Local · <date, time>".
  - A banner saved before this change shows no badge.
- [ ] **Step 8: Checkpoint.** Suggested commit message: `feat: stamp banner creators and show creator labels`.

---

### Task 5: Load errors, lost permission while saving, and safe sign-out

**Files:**
- Modify:
  - `src/services/projectService.ts` and its test;
  - `src/services/projectAutosave.ts` and its test;
  - `src/hooks/useProjectAutosave.ts`;
  - `src/access/session.ts` and its test;
  - `src/components/Shell/DashboardShell.tsx`;
  - `src/pages/BannersPage.tsx`, `src/pages/DashboardPage.tsx`;
  - `src/components/Projects/ProjectsModal.tsx`, `src/components/Projects/useClientList.ts`;
  - `src/components/ImageLibrary/ImageLibraryModal.tsx`, `src/pages/ImagesPage.tsx`.
- Create:
  - `src/services/firebaseErrors.ts` and its test;
  - `src/services/pendingSaves.ts` and its test.

**Interfaces:**
- **Consumes:** `useAccessStore` and `signOutNow` from Task 3.
- **Produces:**

```ts
export function isPermissionDenied(err: unknown): boolean; // code 'permission-denied' or 'storage/unauthorized'
export function trackSave<T>(save: Promise<T>): Promise<T>;
export function waitForPendingSaves(timeoutMs: number): Promise<boolean>; // false if any failed or timed out
export function signOutSafely(confirmLoss: () => boolean): Promise<boolean>; // session.ts; replaces signOutNow at call sites
```

- [ ] **Step 1: Write failing tests.**
  - **Error codes:** `isPermissionDenied` is true for `{ code: 'permission-denied' }` and `{ code: 'storage/unauthorized' }`, and false for `{ code: 'unavailable' }`, `null` and `'x'`.
  - **Listing:** in Firebase mode, `listProjects` rejects when `getDocs` rejects. Local mode still returns `[]` on bad stored data.
  - **Auto-save refused:** when `save` rejects with `permission-denied`:
    - `saveError` is "You no longer have permission to save this banner. Your latest changes are not saved.";
    - `hasUnsavedChanges` stays true;
    - no save runs in the next 60 seconds, even after another edit.
  - **Auto-save recovers:** a manual `saveNow` tries again, and after a success, edits auto-save again.
  - **Auto-save, network error:** `unavailable` still retries as today.
  - **Waiting for saves:** `waitForPendingSaves(10000)`:
    - is true with nothing pending, and true once a tracked save finishes;
    - is false when a save fails or is still running at the timeout;
    - also waits for a save that starts while it is waiting.
  - **Safe sign-out:**
    - Saves succeed: it signs out without asking.
    - Saves fail and `confirmLoss` returns false: it stays signed in and returns false.
    - After signing out: `useDesignStore` is reset, `clearLayerClipboard()` from `src/utils/layerClipboard.ts` has run, and the route is `/`.
- [ ] **Step 2:** Run the affected test files. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Wrap `save` in `useProjectAutosave` with `trackSave`.
  - Sign-out waits up to 10 seconds, then asks with `window.confirm("Some changes are not saved. Sign out anyway?")`.
  - The header's Sign out button calls `signOutSafely`.
- [ ] **Step 4: Handle list errors.**
  - The Banners page, the dashboard's banner list and `ProjectsModal` show "Couldn't load banners." with a Retry button that loads again. They no longer show an empty list.
  - `useClientList`, `ImageLibraryModal` and `ImagesPage` catch the rejection and keep their current empty fallback, with a `console.warn`.
- [ ] **Step 5:** Run the full check. Expected: PASS.
- [ ] **Step 6: Checkpoint.** Suggested commit message: `feat: report load errors, stop saving on lost permission, safe sign-out`.

---

### Task 6: Hide controls a level does not have

**Files:**
- Modify:
  - `src/pages/BannersPage.tsx`, `src/pages/BannerDetailPage.tsx`;
  - `src/components/Projects/ProjectsModal.tsx`;
  - `src/pages/TemplatesPage.tsx`, `src/pages/ImagesPage.tsx`;
  - `src/components/AssetsPanel/AssetsPanel.tsx`.

**Interfaces:** Consumes `useAccess()` from Task 3.

- [ ] **Step 1: Apply the checks to each screen.**

  | Control | Shown when |
  |---|---|
  | Delete banner (Banners card, detail page, projects modal) | `canDeleteBanner(project)` |
  | Delete template | `can('library.delete')` |
  | Delete image, and its bulk-select checkbox (Images page) | `canDeleteAsset(asset)` |
  | Select all (Images page) | Selects only images that `canDeleteAsset` allows |
  | Delete in the editor's Assets panel | `canDeleteAsset({ projectId: asset.projectId ?? projectId ?? undefined })` |

  Leave everything else as it is: create, edit, duplicate, move, export, save or update a template, and upload.
- [ ] **Step 2: Check every delete call.** Search `src/pages` and `src/components` for `deleteProject(`, `deleteBannerTemplate(`, `deleteAsset(` and `deleteAssets(`. Each call must sit behind a control from the table.
- [ ] **Step 3:** Run the full check. Expected: PASS.
- [ ] **Step 4: Browser check in local mode (Owner).** Expected: every Delete control is still visible.
- [ ] **Step 5: Checkpoint.** Suggested commit message: `feat: hide delete controls a level does not have`.

---

### Task 7: The Owner's People page

**Files:**
- Modify:
  - `src/services/memberService.ts` and its test;
  - `src/App.tsx`, `src/components/Shell/DashboardShell.tsx`.
- Create `src/pages/PeoplePage.tsx`.

**Interfaces:**
- **Consumes:** `memberFromDoc`, `canChangeMember`, `currentActor` and `useAccess`.
- **Produces:**
  - The route `#/people`.
  - These functions:

```ts
export function subscribeToMembers(onChange: (m: Member[]) => void, onError: (e: unknown) => void): () => void;
export function setMemberRole(uid: string, role: 'admin' | 'user'): Promise<void>;
export function setMemberActive(uid: string, active: boolean): Promise<void>;
export function deleteMember(uid: string): Promise<void>;
```

- [ ] **Step 1: Write failing tests** with mocked Firestore.
  - **Writes:**
    - `setMemberRole('u2', 'admin')` calls `updateDoc` with exactly `{ role: 'admin', updatedAt: <server time>, updatedBy: <actor id> }`.
    - `setMemberActive` writes exactly `active`, `updatedAt` and `updatedBy`.
    - `deleteMember` calls `deleteDoc` on `members/u2`.
  - **Refusals before writing:** `setMemberRole` with `'owner'` throws (guard the type at runtime too), and so does any write with no actor.
  - **Listing:** `subscribeToMembers` skips records that `memberFromDoc` rejects, and sorts by name.
- [ ] **Step 2:** Run it. Expected: FAIL. Implement, then run it again. Expected: PASS.
- [ ] **Step 3: Build the People page.**
  - **The list:** a table with name, email, level, status and first sign-in date (`createdAt`).
  - **Controls:** rows that `canChangeMember` refuses (the Owner's own row, and any `owner`) show the level as plain text and have no actions.
  - **Actions for every other row:**
    - "Make Admin" / "Remove Admin";
    - "Turn off" / "Turn on";
    - "Delete".
  - **Delete confirmation:** "Delete {name}? They will join again as a User if they sign in. To keep someone out, use Turn off instead."
  - **Errors:** a failed write shows "Could not save. Try again." on that row. A listener error shows "Couldn't load people." with Retry.
- [ ] **Step 4: Add navigation.**
  - Add a "People" nav item with the lucide `Users` icon.
  - The item and the route need `can('people.manage')`, and both are hidden in local mode.
  - Others opening `#/people` are sent to the dashboard.
- [ ] **Step 5:** Run the full check. Expected: PASS.
- [ ] **Step 6: Browser check in local mode.** Expected: no People link, and `#/people` goes to the dashboard.
- [ ] **Step 7: Checkpoint.** Suggested commit message: `feat: add owner-only People page`.

---

### Task 8: Release guide, hosting notes, final check

**Files:**
- Create `docs/access-release-guide.md` and `rules-backup/README.md`.
- Modify `ARCHITECTURE.md`.

- [ ] **Step 1: Write the release guide.** It follows the spec's release order. Every command names the project explicitly, with `<PROJECT_ID>` as the placeholder. The guide covers these topics.
  - **Setup:**
    - Run `npx firebase login` with the account that manages the project.
    - Microsoft provider:
      - IT's Entra app needs the redirect URI `https://<authDomain>/__/auth/handler`.
      - Enter its client ID and secret in Firebase Authentication → Sign-in method → Microsoft.
      - Put the tenant ID in `VITE_MICROSOFT_TENANT_ID`.
      - Leave every other provider off.
    - Authorized domains: the live web address, plus `localhost` for setup.
  - **Before you start:**
    - **Backup:** managed Firestore export needs the pay-as-you-go plan. If the project is on the free plan, the owner decides whether to upgrade briefly or go ahead without one. Rules changes never change data.
    - **Live rules:** copy the live Firestore and Storage rules from the console into `rules-backup/firestore.live.rules` and `rules-backup/storage.live.rules`.
    - **Other apps:** if the live rules differ from the repository, or another app uses this project (check `templates`), carry its paths into both the interim and the final rules and rerun `npm run test:rules`.
    - **Email check:** on the test project, sign in with several real staff accounts and confirm each email ends in `@medtrixhealthcare.com`. If any arrive without one, stop and decide before release.
  - **Deploy commands:**
    - Interim: `npx firebase deploy --config firebase.interim.json --only firestore:rules --project <PROJECT_ID>`.
    - Final: `npx firebase deploy --only firestore:rules,storage --project <PROJECT_ID>`.
    - Deploying Storage rules asks permission to read Firestore; accept it.
    - Rollback: `npx firebase deploy --config firebase.rollback.json --only firestore:rules,storage --project <PROJECT_ID>`. This restores the interim Firestore rules and the exported Storage rules, never the exported Firestore rules.
  - **The Owner record:**
    - After the app is released, sign in once.
    - In Firestore → `members`, open the record whose `email` is yours and set `role` to `owner`.
    - Ownership can be transferred only the same way.
  - **Hosting:**
    - `npm run build` with the production `.env`, then upload the contents of `dist/`.
    - The site must use HTTPS.
    - Add its address to the authorized domains.
    - If the app is served from a subfolder, set `base: '/<folder>/'` in `vite.config.ts` before building.
    - Hash routes need no server routing setup.
  - **Manual pass:** sign in on the test project as Owner, Admin, User and a turned-off person, and record a table of results.
- [ ] **Step 2: Write `rules-backup/README.md`.** It explains which files the owner pastes there, and that `firebase.rollback.json` reads `storage.live.rules`.
- [ ] **Step 3: Update `ARCHITECTURE.md`.** Cover the access layer, `members`, the creator fields and the rules files.
- [ ] **Step 4:** Run the full check and `npm run test:rules`. Expected: all pass.
- [ ] **Step 5: Manual pass.** Do it only if the test project and the Microsoft registration are ready. Otherwise report this step as not done.
- [ ] **Step 6: Checkpoint.** Suggested commit message: `docs: add access release and hosting guide`.

Going live is not part of this plan. It needs the owner's explicit go-ahead.
