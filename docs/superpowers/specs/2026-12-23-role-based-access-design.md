# Role-based access for Banner Studio: design

Date: 2026-12-23. Status: superseded on 2026-12-28 by `2026-12-28-microsoft-signin-roles-design.md`.

"Decided" marks what the project owner said. "Proposed" marks calls made in this design, open to change on review.

## Intent

Today anyone who can reach the tool can open, change or delete every banner: there is no login, and `firestore.rules` allows all reads and writes. The goal is that each MedTrix employee signs in and can only do what their role allows, for the clients they work on.

## Goals

- Only MedTrix staff can sign in (decided).
- Three roles: Admin, Designer, Reviewer (proposed).
- Banner access per client (proposed).
- Firebase refuses anything a role does not allow, even if the screen is bypassed.
- Each banner shows who created it and who last edited it (proposed).

## Non-goals

- Logins for clients or other outside people.
- Approval workflow, comments, full audit history, or live co-editing.
- Different permissions for branded and unbranded banners.

## What would make this a failure

- Buttons are hidden but the database is still open.
- Staff are locked out of existing banners on release day.
- A refused request looks like an empty banner list.

## Permissions (proposed)

| Action | Admin | Designer | Reviewer |
|---|---|---|---|
| Manage people, roles, clients | Yes | No | No |
| View and preview a banner | All | Assigned clients | Assigned clients |
| Create, edit, rename, duplicate, export a banner | All | Assigned clients | No |
| Move a banner to another client | All | Only if assigned to both clients | No |
| Upload or delete images inside a banner | All | Assigned clients | No |
| Delete a banner | All | No | No |
| View templates and the shared image library | Yes | Yes | Yes |
| Save, duplicate or update a template; upload shared images | Yes | Yes | No |
| Delete a template or shared image | Yes | No | No |

- A person has one role, applied to all their assigned clients.
- Templates and shared images are not separated by client. Every signed-in member sees them, including templates made from a client's banner.
- Banners with no client are visible to Admins only until assigned.
- A signed-in person with no member record, or a disabled one, sees "You don't have access yet. Ask an admin." and nothing else.

## Constraints

- Static React app on Firebase, with hash routes and no server. Keep it that way.
- Export runs in the browser. Hiding it from Reviewers is a convenience, not protection: whoever can view a banner can extract its content.
- Existing Firebase download links work for anyone holding them. Rules do not revoke them. Accepted for this release.
- Local mode (no Firebase settings) stays for development, acting as Admin with no login. A production build without Firebase settings must show an error, not fall back to local mode.
- The live Firestore and Storage rules have not been checked. The repository has no Storage rules file, so export the live rules before replacing them.

## Approaches

1. **Role records in Firestore, checked by rules (recommended).** No server, and changes apply on the next request. Costs extra document reads for rule checks.
2. **Roles in the login token (custom claims).** Fewer reads, but needs server code to set them, and changes wait for a token refresh.
3. **Own backend API with a SQL database.** Most control, including server-side export, but means rebuilding storage, saving and hosting.

Approach 1 fits the existing app. Approved with this design on 2026-12-23.

## Design

### Login

Firebase Authentication with the Microsoft provider only. IT registers a **single-tenant** Entra ID app, which keeps outside organisations out. Guests invited into the MedTrix tenant could still sign in, but have no access without a member record. All other sign-in methods stay off. Rules also check that the sign-in provider is `microsoft.com`.

### Data

- `members/{email}` (lowercase email from the Microsoft sign-in as ID): `name`, `role` (`admin` | `designer` | `reviewer`), `clientIds` (list), `active` (boolean), `updatedAt`, `updatedBy`. Keying by email lets an Admin add someone before their first login. The sign-in email can differ from a person's usual address, so test a few real accounts before building the rules; if they are unreliable, switch the key to the Firebase user ID, linked at first login. The no-access page shows the email that was received, so an Admin can correct a mismatch.
- `clients/{clientId}`: `name`, `active`. Only Admins write. This replaces free-text client names when creating or moving a banner.
- `projects/{id}` gains `clientId`, `createdBy`, `updatedBy`. `client` stays as the display name. `createdBy` cannot change after creation.
- Client records can be renamed or deactivated, not deleted. A deactivated client accepts no new banners; its existing ones keep working. A rename also updates `client` on its banners.

The first Admin record is created by hand in the Firebase console.

### Rules

Firestore and Storage rules implement the permissions table. Points the current code forces:

- Saving reads the banner before it exists, so reading a missing banner must be allowed for active members.
- Rules do not filter lists. Non-admins load banners with one query per assigned client and merge the results by last update. This needs a composite index on `clientId` and `updatedAt`.
- Designers must choose an assigned client when creating or duplicating a banner. Only Admins can leave it empty.
- A change of `clientId` is checked against both the old and new client.
- Images under `projects/{id}/assets` take their access from the parent banner, in both Firestore and Storage.
- Thumbnails (`thumbnails/{id}.webp`) are shared by banners and templates, so any active member can read them and any Admin or Designer can write them.
- An Admin cannot disable or demote themselves, so one Admin always remains.
- Everything not listed is denied, including `templates`, which this app does not use. First confirm that no other app uses this Firebase project; if one does, keep its paths.

### App

- An access layer loads the signed-in member, listens for changes, and answers "can this person do X for this client?" in one place. Screens use that instead of comparing roles.
- New pages: sign-in, no access, and Admin-only People and Clients pages.
- Reviewers cannot open the editor route; they are sent to the preview.
- Hide actions a role never has. A direct link to a banner outside a person's clients shows the no-access message.
- The image library shows shared images plus images from banners the person can access.
- `listProjects` currently turns errors into an empty list. It must report them so the page can show a real message.
- Auto-save currently retries every failure. On a permission refusal it must stop, keep the editor open, and tell the person their changes are not saved.
- Sign-out waits for pending edits to save, and warns if they cannot be.

### Existing banners

A one-time script, run by an Admin with a dry run first, creates client records from existing names (ignoring case and extra spaces), sets `clientId`, and lists banners with no client. Existing banners keep an unknown creator. Back up Firestore first.

### Release order

The current rules have no entry for `members` or `clients`, so Firestore refuses them. The app therefore needs interim rules before it can show a login.

1. Back up data and export the live rules.
2. Prove the final rules on the test project with one person per role.
3. Deploy the `clientId` + `updatedAt` index and the **interim rules**: today's access to existing data, plus the final rules for `members` and `clients`.
4. Create the first Admin, run the script, and add staff.
5. Release the app with login. Confirm each person can sign in and sees the right role and clients. The database is still open at this stage.
6. Rerun the script for banners created since step 4, then switch on the final Firestore and Storage rules.
7. If something breaks, go back to the interim rules, not the originally exported ones, which would lock everyone out of the new app. This reopens public access to banners, so keep it brief.

## Testing

- Rules tests in the Firebase emulator for every row of the table and each role, plus: signed out, no member record, disabled, wrong client, and self-promotion. The emulator needs Java, which was not found on this PC.
- Unit tests for the access layer, merged banner lists, and auto-save stopping on refusal.
- A manual pass as each role on a separate Firebase test project before the final rules go live.

## Needed from others

- IT: single-tenant Entra ID app registration, and approval for staff to use it.
- Firebase project owner: console access, a backup, a test project, and whether any other app (such as the email builder) uses the same Firebase project.
- Whoever hosts the app: its live web address, which must be allowed for sign-in and decides popup or redirect login, and someone who can release and roll back.
- Project owner: the first Admin's identity, and the staff list with roles and clients. Needed at setup, not for building.

## Left to the builder

File layout, component structure, wording, page styling within the existing look, and how the script is packaged.
