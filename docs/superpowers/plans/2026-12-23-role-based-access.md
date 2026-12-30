# Role-based Access Implementation Plan

> **Superseded on 2026-12-28.** The design changed (Owner / Admin / User, no per-client access). Do not implement this plan; see `docs/superpowers/specs/2026-12-28-microsoft-signin-roles-design.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** MedTrix staff sign in with Microsoft and can only do what their role allows, for their assigned clients.

**Architecture:** Role records live in Firestore `members/{email}`. Firestore and Storage rules enforce them. In the app, one access store holds the signed-in member and one `can()` function drives every screen; services read the same store to scope queries and stamp writes.

**Tech Stack:** React 19, TypeScript 5.9, Zustand 5, Firebase 12 (Auth, Firestore, Storage), Vitest 4. New dev tools: `firebase-tools`, `@firebase/rules-unit-testing`.

**Spec:** `docs/superpowers/specs/2026-12-23-role-based-access-design.md`

## Global Constraints

- No server code. Static app, hash routes.
- Roles are exactly `admin`, `designer`, `reviewer`. Member IDs are lowercase, trimmed emails.
- Sign-in provider is `microsoft.com` only.
- No-access copy: "You don't have access yet. Ask an admin." The page also shows the email received.
- Local mode (no Firebase settings) acts as Admin with no login in development. A production build without settings shows an error page.
- Never run tests, scripts or rule deployments against the live Firebase project. Never print or change `.env`.
- Baseline before this work: 963 tests pass, build passes, lint has 0 errors and 34 warnings. Add no new warnings.
- Vitest runs `src/**/*.test.ts` in a node environment. Put logic in `.ts` files and test it there; do not add a DOM test library.
- "Full check" means these three, run at the same time: `npm test`, `npm run build`, `npm run lint`.

## Review Focus

- The member record cannot be loaded (offline, network error): show "Could not check your access" with Retry, never the no-access page. Pinned in Task 3.
- An Admin types `  Asha.K@Example.com `: it is stored and matched as `asha.k@example.com`. Pinned in Task 4.
- A Designer with no assigned clients: sees "No clients assigned yet", not an error. Pinned in Task 5.
- One client's banner query fails while others succeed: show an error, never a silently shorter list. Pinned in Task 5.
- Someone's role is lowered while they are editing: the editor stays open and says changes are not saved. Pinned in Task 7.

## File Structure

| File | Responsibility |
|---|---|
| `src/access/permissions.ts` | Roles, member type, `can()` |
| `src/access/accessStore.ts` | Current session state |
| `src/access/session.ts` | Microsoft sign-in, member listener, sign-out |
| `src/access/AccessGate.tsx`, `useCan.ts` | Gate the app; permission hook |
| `src/services/memberService.ts`, `clientService.ts` | Read and write members and clients |
| `src/services/clientBackfill.ts` | Plan and apply client IDs to existing banners |
| `src/services/firebaseErrors.ts` | Recognise permission refusals |
| `src/services/pendingSaves.ts` | Lets sign-out wait for saves |
| `src/pages/{SignIn,NoAccess,People,Clients}Page.tsx` | New pages |
| `firestore.rules`, `storage.rules` | Final rules |
| `firestore.interim.rules` | Temporary release rules |
| `firebase.json`, `firestore.indexes.json`, `rules-tests/` | Emulator setup, index, rules tests |

---

### Task 1: Permission model

**Files:** Create `src/access/permissions.ts`, `src/access/permissions.test.ts`

**Interfaces — Produces:**

```ts
export type Role = 'admin' | 'designer' | 'reviewer';
export interface Member { email: string; name: string; role: Role; clientIds: string[]; active: boolean }
export type BannerAction = 'banner.view' | 'banner.edit' | 'banner.export' | 'banner.delete';
export type GlobalAction = 'access.manage' | 'banner.create' | 'library.view' | 'library.add' | 'library.delete';
export function can(member: Member | null, action: GlobalAction): boolean;
export function can(member: Member | null, action: BannerAction, clientId: string | undefined): boolean;
export function canMove(member: Member | null, from: string | undefined, to: string | undefined): boolean;
export function normalizeEmail(email: string): string; // trim + lowercase
```

`banner.edit` covers rename, duplicate and banner images. `library.*` covers templates and shared images.

- [ ] **Step 1: Write failing table tests.** Use an Admin, a Designer and a Reviewer, the last two with `clientIds: ['orserdu']`. Assert every row:

| Action | Admin | Designer | Reviewer |
|---|---|---|---|
| `banner.view` on `orserdu` | true | true | true |
| `banner.edit`, `banner.export` on `orserdu` | true | true | false |
| `banner.view`, `banner.edit` on `geron` and on `undefined` | true | false | false |
| `banner.delete` on `orserdu` | true | false | false |
| `banner.create`, `library.add` | true | true | false |
| `library.view` | true | true | true |
| `library.delete`, `access.manage` | true | false | false |

Also assert: a null member and an Admin with `active: false` are refused everything; a Designer with `['orserdu', 'geron']` can move between them, but not to `elzonris` or `undefined`; a Designer with no clients gets `banner.create` false; `normalizeEmail('  Asha.K@Example.com ')` is `'asha.k@example.com'`.

- [ ] **Step 2:** Run `npx vitest run src/access`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `permissions.ts`.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add role permission model`

---

### Task 2: Database and file rules

Needs a Java JDK (21 or later) on this PC for the emulator. If it is missing, stop and ask the user to install it; do not skip the tests.

**Files:** Modify `firestore.rules`, `package.json`. Create `storage.rules`, `firestore.interim.rules`, `firebase.json`, `firestore.indexes.json`, `vitest.rules.config.ts`, `rules-tests/firestore.test.ts`, `rules-tests/interim.test.ts`, `rules-tests/storage.test.ts`

**Interfaces — Produces:** script `npm run test:rules`; the data shapes later tasks must write.

- [ ] **Step 1: Set up.** Install `firebase-tools` and `@firebase/rules-unit-testing` as dev dependencies. `firebase.json` points to the final rules, the index file and the Firestore and Storage emulators. Add no default project, so nothing can deploy by accident. The index is `projects`: `clientId` ascending, `updatedAt` descending. Script:

```json
"test:rules": "firebase emulators:exec --project demo-banner --only firestore,storage \"vitest run --config vitest.rules.config.ts\""
```

The config includes `rules-tests/**/*.test.ts` with `fileParallelism: false`, because the files share one emulator.

- [ ] **Step 2: Write failing Firestore tests.** Seed members (one per role, the last two on `orserdu`, plus a disabled Designer), clients `orserdu`, `geron` (active) and `closed` (inactive), and one banner each for `orserdu`, `geron` and no client. Tokens carry `email` and `firebase.sign_in_provider: 'microsoft.com'`. Assert:
  - Every row of the spec's permissions table, for each role.
  - Refused everything: signed out, no member record, disabled member, `sign_in_provider: 'password'`. Exception: a signed-in person can always read their own `members` record.
  - Token email `Designer@Example.com` matches `members/designer@example.com`.
  - A missing banner can be read by an active member (a save does this first).
  - Lists: Designer succeeds with `where('clientId','==','orserdu')` ordered by `updatedAt`; fails unfiltered and for `geron`. Admin succeeds unfiltered.
  - Designer cannot create a banner with no client, on `geron`, on `closed`, or with someone else as `createdBy`.
  - Designer cannot change `createdBy`, or move a banner to `geron`. Assigned to both, the move succeeds.
  - Designer can still edit an existing banner after its client becomes inactive.
  - Designer cannot change their own role or clients. Admin cannot demote, disable or delete themselves, but can change others.
  - Clients cannot be deleted by anyone. `templates/x` is refused to everyone.
- [ ] **Step 3: Write failing Storage tests.** `projects/{id}/assets/x.png`: Designer reads, writes and deletes on `orserdu`, and is refused on `geron`; Reviewer only reads on `orserdu`. `assets/x.png`: Designer uploads but cannot delete. `thumbnails/x.webp`: Designer writes, Reviewer only reads. Signed out is refused everywhere.
- [ ] **Step 4: Write failing interim tests** against `firestore.interim.rules`: signed-out read and write of `projects`, `projects/{id}/assets`, `assets`, `bannerTemplates` and `templates` succeed; `members` and `clients` behave exactly as in the final rules.
- [ ] **Step 5:** Run `npm run test:rules`. Expected: FAIL.
- [ ] **Step 6: Write `firestore.rules`:**

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() {
      return request.auth != null
        && request.auth.token.firebase.sign_in_provider == 'microsoft.com'
        && request.auth.token.email is string;
    }
    function myEmail() { return request.auth.token.email.lower(); }
    function me() { return get(/databases/$(database)/documents/members/$(myEmail())).data; }
    function isMember() { return signedIn() && me().active == true; }
    function isAdmin() { return isMember() && me().role == 'admin'; }
    function isEditor() { return isMember() && me().role in ['admin', 'designer']; }
    function hasClient(data) { return isAdmin() || (isMember() && data.clientId in me().clientIds); }
    function clientOpen(id) { return get(/databases/$(database)/documents/clients/$(id)).data.active == true; }
    function changed(field) {
      return request.resource.data.diff(resource.data).affectedKeys().hasAny([field]);
    }
    function validTarget() {
      return (isAdmin() && !('clientId' in request.resource.data))
        || (hasClient(request.resource.data) && clientOpen(request.resource.data.clientId));
    }
    function validMember(id) {
      let d = request.resource.data;
      return id == id.lower() && d.role in ['admin', 'designer', 'reviewer']
        && d.active is bool && d.name is string
        && d.clientIds is list && !('' in d.clientIds);
    }
    function validClient() {
      let d = request.resource.data;
      return d.name is string && d.name.size() > 0 && d.name.size() <= 60 && d.active is bool;
    }

    match /members/{id} {
      allow get: if signedIn() && (id == myEmail() || isAdmin());
      allow list: if isAdmin();
      allow create: if isAdmin() && validMember(id);
      allow update: if isAdmin() && validMember(id)
        && (id != myEmail() || (request.resource.data.role == 'admin' && request.resource.data.active == true));
      allow delete: if isAdmin() && id != myEmail();
    }
    match /clients/{id} {
      allow read: if isMember();
      allow create, update: if isAdmin() && validClient();
    }
    match /projects/{projectId} {
      allow get: if isMember() && (resource == null || hasClient(resource.data));
      allow list: if hasClient(resource.data);
      allow create: if isEditor() && validTarget()
        && request.resource.data.createdBy == myEmail()
        && request.resource.data.updatedBy == myEmail();
      allow update: if isEditor() && hasClient(resource.data)
        && (!changed('clientId') || validTarget())
        && !changed('createdBy')
        && (isAdmin() || request.resource.data.updatedBy == myEmail());
      allow delete: if isAdmin();

      match /assets/{assetId} {
        function parent() { return get(/databases/$(database)/documents/projects/$(projectId)).data; }
        allow read: if isAdmin() || hasClient(parent());
        allow write: if isAdmin() || (isEditor() && hasClient(parent()));
      }
    }
    match /assets/{id} {
      allow read: if isMember();
      allow create, update: if isEditor();
      allow delete: if isAdmin();
    }
    match /bannerTemplates/{id} {
      allow read: if isMember();
      allow create, update: if isEditor();
      allow delete: if isAdmin();
    }
  }
}
```

- [ ] **Step 7: Write `storage.rules`** with the same `signedIn`, `me`, `isMember`, `isAdmin` and `isEditor` logic, reading members through `firestore.get(/databases/(default)/documents/members/$(myEmail()))`. A banner image reads one more document, `projects/$(projectId)`. Storage allows at most two Firestore documents per check, so read no others.
- [ ] **Step 8: Write `firestore.interim.rules`:** the same functions and the same `members` and `clients` blocks. All five existing collections from today's rules stay `allow read, write: if true`.
- [ ] **Step 9:** Run `npm run test:rules`. Expected: PASS.
- [ ] **Step 10:** Commit: `feat: enforce roles in Firestore and Storage rules`

---

### Task 3: Sign-in and access gate

**Files:** Modify `src/services/firebase.ts`, `src/App.tsx`, `src/main.tsx`, `src/components/Shell/DashboardShell.tsx`, `.env.example`. Create `src/access/accessStore.ts`, `src/access/session.ts`, `src/access/session.test.ts`, `src/access/useCan.ts`, `src/access/AccessGate.tsx`, `src/pages/SignInPage.tsx`, `src/pages/NoAccessPage.tsx`

**Interfaces — Consumes:** `Member`, `can`, `normalizeEmail`. **Produces:**

```ts
export type AccessStatus = 'loading' | 'signed-out' | 'no-access' | 'ready' | 'error' | 'misconfigured';
export interface AccessState { status: AccessStatus; email: string | null; member: Member | null }
export const useAccessStore: UseBoundStore<StoreApi<AccessState>>;
export function resolveAccess(input: { configured: boolean; production: boolean; authReady: boolean;
  email: string | null; memberLoaded: boolean; member: Member | null; error: boolean }): AccessState;
export function startSession(): () => void;
export function signIn(): Promise<void>;
export function retryAccess(): void;
export function useCan(): { member: Member | null; can: (action, clientId?) => boolean };
export const getAuthInstance: () => Auth | null; // firebase.ts
```

- [ ] **Step 1: Write failing `resolveAccess` tests:**
  - Not configured, development: `ready`, member role `admin`, email `local`.
  - Not configured, production: `misconfigured`.
  - Auth not ready, or signed in with the member not loaded: `loading`.
  - Auth ready with no email: `signed-out`.
  - Member null, or `active: false`: `no-access`, keeping the email.
  - `error: true` while signed in: `error`, not `no-access`.
  - Active member: `ready`.
- [ ] **Step 2: Write failing `startSession` tests** with mocked Firebase modules: it listens to `members/asha.k@example.com` when the account email is `Asha.K@Example.com`; a later snapshot with a new role updates the store; changing account stops the old listener.
- [ ] **Step 3:** Run `npx vitest run src/access`. Expected: FAIL.
- [ ] **Step 4: Implement the session.** Use `OAuthProvider('microsoft.com')` with `prompt: 'select_account'` and `tenant` from `VITE_MICROSOFT_TENANT_ID`, through `signInWithPopup`. Add that name with an empty value to `.env.example`. A blocked popup shows "Allow pop-ups for this site, then try again."; a closed popup shows nothing.
- [ ] **Step 5: Implement the gate.** `AccessGate` wraps the routes in `App` and picks the page from `status`. No page mounts and no data loads until `ready`. The error page says "Could not check your access" and calls `retryAccess`. The shell header shows the member's name and a Sign out button, both hidden in local mode; until Task 7 the button calls Firebase `signOut` directly.
- [ ] **Step 6:** Full check. Expected: all pass, no new warnings.
- [ ] **Step 7:** Start the app without Firebase settings, by overriding the variables for that process only. Confirm it opens as before in local mode.
- [ ] **Step 8:** Commit: `feat: add Microsoft sign-in and access gate`

---

### Task 4: Members and clients data

**Files:** Create `src/services/memberService.ts`, `src/services/clientService.ts` and a `.test.ts` for each

**Interfaces — Consumes:** `Member`, `normalizeEmail`, `useAccessStore`, `normalizeClientName`, `sameClient`. **Produces:**

```ts
export interface Client { id: string; name: string; active: boolean }
export function subscribeToMembers(onChange: (m: Member[]) => void, onError: (e: unknown) => void): () => void;
export function saveMember(member: Member): Promise<void>;
export function subscribeToClients(onChange: (c: Client[]) => void, onError: (e: unknown) => void): () => void;
export function clientIdFor(name: string, existing: Client[]): string;
export function createClient(name: string, existing: Client[]): Promise<Client>;
export function renameClient(id: string, name: string, existing: Client[]): Promise<void>;
export function setClientActive(id: string, active: boolean): Promise<void>;
```

- [ ] **Step 1: Write failing tests:**
  - `saveMember` with `  Asha.K@Example.com ` writes `members/asha.k@example.com`, with `updatedAt` and `updatedBy`. An empty email or one without `@` throws "Enter a valid email." and writes nothing.
  - `clientIdFor('Orserdu', [])` is `orserdu`; `'New  Client & Co'` is `new-client-co`; a taken ID gets `-2`; a name with no Latin letters or digits gets `client`.
  - `createClient` and `renameClient` with a name that differs only by case or spaces from another client throw "This client already exists."
  - `renameClient` on 501 banners writes in batches of at most 500, changes only `client` on banners, and leaves `updatedAt` and `updatedBy` alone.
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3: Implement.** In local mode `subscribeToClients` returns `DEFAULT_CLIENTS` plus clients used by local projects; member functions are unavailable. Update the banners first and the client record last, so a failed rename can simply be run again.
- [ ] **Step 4:** Run both files. Expected: PASS.
- [ ] **Step 5:** Commit: `feat: add member and client services`

---

### Task 5: Banners know their client and author

**Files:** Modify `src/services/projectService.ts` and its test, `src/services/projectFolders.ts` and its test, `src/services/bannerProjects.ts`, `src/pages/BannersPage.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/BannerDetailPage.tsx`, `src/components/Projects/ProjectsModal.tsx`. Create `src/services/firebaseErrors.ts` and its test

**Interfaces — Consumes:** `useAccessStore`. **Produces:** `clientId?: string`, `createdBy?: string`, `updatedBy?: string` on `FirebaseProject`; `clientId` on `ProjectSummary` and `ProjectFolder`; `isPermissionDenied(err: unknown): boolean`.

- [ ] **Step 1: Write failing tests:**
  - Admin: `listProjects` runs one unfiltered query.
  - Designer with two clients: one `where('clientId','==',id)` query each, merged newest first.
  - Designer with no clients: returns `[]` and runs no query.
  - One of two queries rejects: `listProjects` rejects. Existing behaviour of returning `[]` on error is removed.
  - Creating stamps `createdBy` and `updatedBy` with the current email, even when the input is a copy carrying another author.
  - Updating stamps only `updatedBy`; the payload has no `createdBy`.
  - `loadProject` returns `clientId`, `createdBy` and `updatedBy`.
  - `moveProjectToFolder` writes `clientId`, `client`, `brandType`, `updatedBy` and `updatedAt`, and clears `clientId` and `client` together.
  - `isPermissionDenied` is true for codes `permission-denied` and `storage/unauthorized`, false for `unavailable` and plain errors.
- [ ] **Step 2:** Run `npx vitest run src/services`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement the services.** `createBannerProject` passes `clientId` from the folder. In local mode, saving works as today without stamps.
- [ ] **Step 4: Show load problems.** Banner lists show "Could not load banners" with Retry on failure. A Designer or Reviewer with no clients sees "No clients assigned yet. Ask an admin." A refused direct link shows "You don't have access to this banner." The banner page shows "Created by" and "Last edited by", using "Unknown" for older banners.
- [ ] **Step 5:** Full check. Expected: all pass.
- [ ] **Step 6:** Commit: `feat: scope banners by client and record authors`

---

### Task 6: Client pickers

**Files:** Modify `src/components/Projects/useClientList.ts`, `ProjectFolderFields.tsx`, `NewBannerNameDialog.tsx`, `MoveProjectDialog.tsx`, `useTemplateBannerStarter.tsx`, `src/pages/NewBannerPage.tsx`, `src/pages/BannersPage.tsx`, `src/services/projectFolders.ts` and its test

**Interfaces — Consumes:** `subscribeToClients`, `Client`, `Member`. **Produces:**

```ts
export function selectableClients(clients: Client[], member: Member | null): Client[]; // projectFolders.ts
export function clientByName(clients: Client[], name?: string): Client | undefined;     // projectFolders.ts
export function useClientList(): { clients: Client[]; loading: boolean; error: boolean };
```

`ProjectFolderFields` takes `clients: Client[]`, `clientId: string` and `onClientChange(client: Client)`.

- [ ] **Step 1: Write failing tests:** `selectableClients` returns active clients only, sorted by name; all of them for an Admin, only assigned ones for a Designer. `clientByName` ignores case and extra spaces.
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3: Implement.** Remove the free-text "New client" option; Admins see a link to the Clients page instead. Local mode keeps the free-text option. Client folders on the Banners page come from the person's clients plus clients of visible banners, no longer from `DEFAULT_CLIENTS` when Firebase is on. A built-in template or link naming a client the person cannot use opens with no client selected, and Create stays disabled until one is chosen.
- [ ] **Step 4:** Full check. Expected: all pass.
- [ ] **Step 5:** Commit: `feat: choose clients from managed list`

---

### Task 7: Saving after access changes, and sign-out

**Files:** Modify `src/services/projectAutosave.ts` and its test, `src/hooks/useProjectAutosave.ts`, `src/access/session.ts` and its test, `src/pages/BuilderPage.tsx`, `src/components/Layout/EditorHeader.tsx`, `src/components/Shell/DashboardShell.tsx`. Create `src/services/pendingSaves.ts` and its test

**Interfaces — Consumes:** `isPermissionDenied`. **Produces:**

```ts
export function trackSave<T>(save: Promise<T>): Promise<T>;
export function waitForPendingSaves(timeoutMs: number): Promise<boolean>; // false if any failed or timed out
export function signOutSafely(confirmLoss: () => boolean): Promise<boolean>; // session.ts
```

- [ ] **Step 1: Write failing tests:**
  - Auto-save: when `save` rejects with code `permission-denied`, `saveError` is "You no longer have permission to edit this banner. Your latest changes are not saved.", `hasUnsavedChanges` stays true, and no retry runs in the next 60 seconds, even after another edit. A manual `saveNow` tries again, and success resumes auto-save.
  - Auto-save: code `unavailable` still retries as today.
  - `waitForPendingSaves(10000)` is true with nothing pending, true once a tracked save finishes, and false when one fails or takes too long. It also waits for a save that starts while it is waiting.
  - `signOutSafely`: saves succeed, so it signs out without asking. Saves fail and `confirmLoss` is false, so it stays signed in. After sign-out the design store is reset and the copied-layers clipboard is cleared, so the next person on that PC does not see them.
- [ ] **Step 2:** Run the affected files. Expected: FAIL.
- [ ] **Step 3: Implement.** Wrap `save` in `useProjectAutosave` with `trackSave`. Sign-out waits up to 10 seconds, then asks "Some changes are not saved. Sign out anyway?".
- [ ] **Step 4: Guard the editor route.** `BuilderPage` checks `banner.edit` once, after the banner loads; a Reviewer goes to `#/banners/:id/preview`. A role lowered later does not close the open editor. A disabled member is still sent to the no-access page at once.
- [ ] **Step 5:** Full check. Expected: all pass.
- [ ] **Step 6:** Commit: `feat: handle lost permission and safe sign-out`

---

### Task 8: Hide actions a role does not have

**Files:** Modify `src/pages/BannersPage.tsx`, `BannerDetailPage.tsx`, `BannerPreviewPage.tsx`, `DashboardPage.tsx`, `TemplatesPage.tsx`, `ImagesPage.tsx`, `NewBannerPage.tsx`, `src/components/Projects/ProjectsModal.tsx`, `src/components/ImageLibrary/ImageLibraryModal.tsx`. Create `src/access/assetPermissions.ts` and its test

**Interfaces — Consumes:** `useCan`, `can`. **Produces:** `canDeleteAsset(member: Member | null, asset: { projectId?: string }, clientIdByProject: Record<string, string | undefined>): boolean`

- [ ] **Step 1: Write failing `canDeleteAsset` tests:** Designer true for an image in an assigned banner; false for a shared image, another client's banner, or an unknown banner. Admin always true. Reviewer always false.
- [ ] **Step 2:** Run it. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3: Apply to screens:**

| Control | Shown when |
|---|---|
| New banner, use template | `banner.create` |
| Edit, duplicate, move | `banner.edit` on the banner's client |
| Download package | `banner.export` on the banner's client |
| Delete banner | `banner.delete` |
| Save as template, duplicate or edit template, upload shared image | `library.add` |
| Delete template | `library.delete` |
| Delete image; select for bulk delete | `canDeleteAsset` |

A Reviewer opening `#/new` is sent to the dashboard.

- [ ] **Step 4:** Search `src/pages` and `src/components` for `deleteProject(`, `saveProjectToFirestore(`, `moveProjectToFolder(`, `saveBannerTemplate(`, `duplicateBannerTemplate(`, `deleteBannerTemplate(`, `uploadAndSaveAsset(`, `deleteAsset(`, `deleteAssets(` and `zipBannerPackage(`. Every call outside the editor must sit behind a control from the table.
- [ ] **Step 5:** Full check. Expected: all pass.
- [ ] **Step 6:** Commit: `feat: show only permitted actions`

---

### Task 9: People and Clients pages

**Files:** Create `src/pages/PeoplePage.tsx`, `src/pages/ClientsPage.tsx`, `src/access/memberForm.ts` and its test. Modify `src/App.tsx`, `src/components/Shell/DashboardShell.tsx`

**Interfaces — Consumes:** Task 4 services. **Produces:** `validateMember(draft: Member, currentEmail: string, existing: Member[], isNew: boolean): string | null`; routes `#/people` and `#/clients`.

- [ ] **Step 1: Write failing `validateMember` tests:** a valid draft gives null; a bad email gives "Enter a valid email."; a new draft whose email already exists, ignoring case, gives "This person is already added."; demoting or disabling yourself gives "You can't remove your own admin access."
- [ ] **Step 2:** Run it. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3: Build the People page:** list with name, email, role, clients and status; add and edit form. Email is fixed after adding. Client choices are hidden for Admins, who see all. People are disabled, not deleted.
- [ ] **Step 4: Build the Clients page:** list with banner count and status; add, rename, deactivate, reactivate.
- [ ] **Step 5: Add navigation.** Both links and routes need `access.manage`; others are sent to the dashboard. Hide both in local mode.
- [ ] **Step 6:** Full check. Expected: all pass.
- [ ] **Step 7:** Commit: `feat: add people and clients pages`

---

### Task 10: Assign clients to existing banners

**Files:** Create `src/services/clientBackfill.ts` and its test. Modify `src/pages/ClientsPage.tsx`

**Interfaces — Consumes:** `clientIdFor`, `Client`, `ProjectSummary`. **Produces:**

```ts
export interface BackfillPlan {
  newClients: Client[];
  assignments: { projectId: string; projectName: string; clientId: string; client: string }[];
  unassigned: { projectId: string; projectName: string }[];
}
export function planBackfill(projects: ProjectSummary[], clients: Client[]): BackfillPlan;
export function applyBackfill(plan: BackfillPlan): Promise<void>;
```

This runs in the browser as a signed-in Admin, so it needs no service account key.

- [ ] **Step 1: Write failing tests:** `Orserdu`, ` orserdu ` and `ORSERDU` become one client; an existing client is reused; banners that already have `clientId` are skipped; banners with no client, or whose matching client is inactive, go to `unassigned`; planning again after applying gives no new clients or assignments; `applyBackfill` writes clients first, then banners in batches of at most 500, changing only `clientId` and `client`. Each batch holds one client's banners, because Firestore limits how many different documents the rules may read per batch.
- [ ] **Step 2:** Run it. Expected: FAIL. Implement, then run again. Expected: PASS.
- [ ] **Step 3: Add "Set up existing banners"** to the Clients page. It shows the full plan first and writes nothing until the Admin confirms. Unassigned banners link to the move dialog.
- [ ] **Step 4:** Full check. Expected: all pass.
- [ ] **Step 5:** Commit: `feat: assign clients to existing banners`

---

### Task 11: Release guide and final check

**Files:** Create `docs/role-based-access-release.md`. Modify `ARCHITECTURE.md`

- [ ] **Step 1: Write the release guide** following the spec's Release order, with these details:
  - Base the interim rules on the exported live rules. If those differ from the repository, or another app uses this Firebase project, carry its paths into both the interim and final rules and rerun the rules tests.
  - Add the live web address, and `localhost` for setup, to Firebase's authorized domains.
  - Try sign-in with several real staff accounts on the test project and compare the email received with the staff list. If they are unreliable, stop: the member key must change before release.
  - The first Admin record: document ID is the lowercase email, with `name`, `role: "admin"`, `clientIds: []`, `active: true`.
  - Run "Set up existing banners" from a local copy of the new app connected to the live project, after the interim rules are on.
  - Deploying Storage rules asks for permission to read Firestore; the Firebase owner must accept it.
  - Rollback uses the interim Firestore rules and the exported Storage rules.
- [ ] **Step 2: Update `ARCHITECTURE.md`** with the access layer, collections and rules files.
- [ ] **Step 3:** Run the full check and `npm run test:rules`. Expected: all pass.
- [ ] **Step 4: Manual pass on the Firebase test project** as Admin, Designer, Reviewer, disabled and unknown. For each, sign in, open a direct link to an allowed and a refused banner, and try each control. Record results in the release guide. If the test project or Microsoft registration is not ready, report this step as not done.
- [ ] **Step 5:** Commit: `docs: add role-based access release guide`

Going live is not part of this plan. It needs the user's explicit go-ahead.
