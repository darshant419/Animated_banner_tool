# Microsoft sign-in, Owner / Admin / User roles, creator labels: design

Date: 2026-12-28. Status: draft for the owner's approval.

Replaces `2026-12-23-role-based-access-design.md` (Admin / Designer / Reviewer with per-client access). That design and its plan are superseded.

"Decided" marks what the project owner said. "Proposed" marks calls made in this design, open to change on review.

## Intent

Today anyone who can reach Banner Studio can open, change or delete every banner: there is no login, and `firestore.rules` allows all reads and writes. MedTrix is small (about 50–60 people will use the tool) and every employee already has a company Microsoft account. The goal is that only MedTrix staff get in, that each banner shows who made it and when, and that a few powers (deleting other people's work, managing people) are held by fewer people.

## Goals

- Only MedTrix staff can sign in, with their company Microsoft account and a `@medtrixhealthcare.com` email address. Guest accounts in the MedTrix Microsoft tenant are not allowed (decided 2026-12-28).
- Three levels: Owner, Admin, User (decided: Owner and Admin; User is everyone else).
- The project owner (darshan.t@medtrixhealthcare.com) is the Owner. Only the Owner can make someone an Admin, remove Admin, or delete a person's account (decided).
- Several Admins are possible (decided).
- New banners show a label on their card with the creator's name and the date and time it was created (decided).
- Banners that exist today stay exactly as they are, with no label (decided).
- Firebase itself refuses anyone not signed in, and anything a level does not allow, even if the screens are bypassed (proposed; carried over from the approved 2026-12-23 design).

## Non-goals

- The PM-tool login API (`pmtoolAPI_pub/api/v1/auth/login`). Considered and dropped in favour of Microsoft sign-in (decided).
- Per-client access. Every signed-in member sees all banners (proposed, follows from "everyone else is a User").
- Version history. Wanted as a separate, later project, built on the creator stamps added here (decided: second step).
- Logins for outside people, approval workflow, comments, live co-editing.

## What would make this a failure

- Buttons are hidden but the database is still open.
- Staff are locked out on release day.
- A refused request looks like an empty banner list.
- The Owner loses Owner powers through a click in the app.

## Levels and permissions (proposed unless marked)

| Action | Owner | Admin | User |
|---|---|---|---|
| View, preview, create, edit, rename, duplicate, export any banner | Yes | Yes | Yes |
| Upload or delete images inside a banner | Yes | Yes | Yes |
| Delete a banner they created | Yes | Yes | Yes |
| Delete any banner, including existing ones with no creator | Yes | Yes | No |
| View templates and the shared image library; save, duplicate, update a template; upload shared images | Yes | Yes | Yes |
| Delete a template or shared image | Yes | Yes | No |
| Open the People page | Yes | No | No |
| Make someone Admin / remove Admin (decided) | Yes | No | No |
| Turn a person off / on | Yes | No | No |
| Delete a person's account (decided) | Yes | No | No |

- There is exactly one Owner. The Owner cannot change their own level or turn themselves off in the app. Transferring ownership is done by hand in the Firebase console.
- A turned-off person sees "You don't have access. Ask the owner." and nothing else.

## Constraints

- Static React app on Firebase, hash routes, no server. Keep it that way.
- **Hosting (owner asked 2026-12-28):** the built app is a folder of static files that can be uploaded to any web server or hosting (the owner's own server, or Firebase Hosting). The data stays in Firebase wherever it is hosted. Requirements: the site is served over HTTPS; its address is added to Firebase Authentication's allowed domains; sign-in uses a popup (works on any host); if the app lives in a subfolder (for example `/banner-studio/`), the build's base path is set to match. Hash routes mean the server needs no special page-routing setup.
- Export runs in the browser; whoever can view a banner can extract it. Accepted.
- Existing Firebase download links work for anyone holding them; rules do not revoke them. Accepted.
- Local mode (no Firebase settings) stays for development, acting as Owner with no login. A production build without Firebase settings shows an error, not local mode.
- The live Firestore and Storage rules have not been checked, and the repository has no Storage rules file: export the live rules before replacing them.
- Firestore collections in use: `projects`, `projects/{id}/assets`, `assets`, `bannerTemplates`. `templates` appears in today's rules but this app does not use it; confirm no other app (such as the email builder) uses this Firebase project before denying it.

## Approaches

1. **Microsoft sign-in through Firebase Authentication; levels in Firestore member records, enforced by rules (chosen).** No server, no paid plan, the tool never sees passwords, and rules can enforce levels.
2. **PM-tool login API plus a relay server function.** The API cannot be called from another website (it sends no cross-site permission headers), and Firebase cannot know who signed in without a relay. Needs a server and Firebase's pay-as-you-go plan. Dropped by the owner on 2026-12-28.
3. **PM-tool login API called from the page, no relay.** Blocked by the browser unless the PM team allows the tool's address, and protects screens only; the database stays open. Dropped.

## Design

### Sign-in

- Firebase Authentication with the Microsoft provider only. IT registers a single-tenant Entra ID app for MedTrix, so only accounts in the MedTrix tenant can sign in. All other sign-in methods stay off.
- **Email domain (decided):** only accounts whose email ends in `@medtrixhealthcare.com` (compared in lowercase) get in. This shuts out guest accounts invited into the tenant. A signed-in account with another email, or none, sees "Sign in with your MedTrix (@medtrixhealthcare.com) account." with a Sign out button, and no member record is created. The domain is one setting in the app and one function in the rules.
- Before release, sign in with a few real staff accounts on the test project and check the email Firebase receives ends in the MedTrix domain. If some accounts arrive without an email, stop and decide before release.
- The sign-in page has one button, "Sign in with Microsoft". People stay signed in on that PC until they click Sign out (Firebase keeps the session).
- Rules also require the sign-in provider to be `microsoft.com`.
- The header shows the person's name and a Sign out button (hidden in local mode).

### People records

- `members/{uid}`, keyed by the Firebase user ID (proposed: with no adding-ahead, the ID never has to match a typed email): `name`, `email`, `role` (`owner` | `admin` | `user`), `active` (boolean), `createdAt`, `updatedAt`, `updatedBy`.
- **Joining:** the first time someone signs in, the app creates their record as `role: 'user'`, `active: true`, with the name and email from Microsoft. Rules allow a person to create only their own record, and only as an active User. Nobody needs to be added by hand (proposed; answers "how do I add people").
- **The Owner record:** the Owner signs in once (getting a User record), then the record's `role` is changed to `owner` by hand in the Firebase console. The app can never write `role: 'owner'`.
- **People page (Owner only):** list of everyone who has signed in, with name, email, level, status and first sign-in date. The Owner can change a person between User and Admin, turn them off and on, and delete their record.
- **Deleting a person (decided, with a proposed caution):** deleting removes the record. Because joining is automatic, that person becomes a new User if they sign in again. The confirm dialog says so and points to "Turn off" for anyone who must be kept out (for example a leaver). Their banners stay, with their name still on the label.

### Banner labels

- New banners store `createdById`, `createdByName` and keep the existing `createdAt`. Saves also stamp `updatedById` and `updatedByName` (proposed: version history will need them, and it costs nothing now).
- The name is copied onto the banner when it is made, so cards never look up people records, and a later rename or deletion of the person does not change existing labels (proposed).
- Banner cards (Banners page, dashboard, projects modal) show a small badge: the creator's name and the creation date and time, for example "Darshan T · 28 Dec 2026, 12:40". Banners without `createdById` (everything made before release) show no badge (decided).
- Duplicating a banner makes the person who duplicates it the creator of the copy (proposed).

### Rules

Firestore and Storage rules implement the permissions table:

- Every read and write requires a signed-in Microsoft account whose token email ends in `@medtrixhealthcare.com` and an active member record, except that such a person may read their own record and create it as described above.
- `projects`: any active member reads and writes. Create requires `createdById == request.auth.uid`. Updates cannot change `createdById` or `createdByName`. Delete: Admin, Owner, or the banner's creator.
- Saving reads the banner before it exists, so reading a missing banner is allowed for active members.
- `projects/{id}/assets` and `bannerTemplates` and `assets`: any active member reads and writes; deleting templates and shared images needs Admin or Owner.
- `members`: a person reads their own record; the Owner reads all and changes `role` between `admin` and `user`, `active`, and deletes. No one writes `role: 'owner'`; the Owner's own record cannot be changed in level or turned off through the app.
- Storage: thumbnails and images follow the same rules (any active member reads and writes; shared images deleted by Admin or Owner).
- Everything not listed is denied.

### App

- One access layer loads the signed-in member, listens for changes, and answers "can this person do X?" in one place. Screens use it instead of comparing levels.
- New pages: sign-in, no access, and the Owner-only People page.
- Controls a level never has are hidden: Delete on banners the person did not create (for Users), Delete on templates and shared images (for Users), the People link (for everyone but the Owner).
- Banner lists report load errors with a Retry instead of showing an empty list (today `listProjects` turns errors into an empty list).
- If a person is turned off while editing, auto-save stops on the refusal, the editor stays open and says the latest changes are not saved; it does not retry in a loop.
- Sign-out waits for pending saves and warns if they cannot be saved.

### Existing banners

- Nothing is changed or backfilled. They have no creator, so they show no label, and only Admins and the Owner can delete them (decided: keep them as is).

### Putting rules live (decided)

The owner has access to the Firebase project and deploys the rules from this repository with the Firebase command-line tool, signed in with the account that manages the project. The repository gets `firebase.json`, `firestore.rules` (final), `firestore.interim.rules`, `storage.rules` and the exported live rules for reference. It has no default project, so every deploy names the project explicitly and nothing deploys by accident. Switching between interim and final rules, and rolling back, is one command each, written out in a release guide.

### Release order

The current rules have no entry for `members`, so Firestore refuses it. The app needs interim rules before it can show a login.

1. Back up Firestore, export the live Firestore and Storage rules.
2. Prove the final rules on a Firebase test project with one person per level, plus turned off and signed out.
3. Deploy interim rules: today's open access to existing data, plus the final rules for `members`.
4. Release the app with sign-in. The Owner signs in, then sets their own record to `owner` in the console. Staff sign in and appear on the People page.
5. Switch on the final Firestore and Storage rules.
6. If something breaks, go back to the interim rules (not the originally exported ones, which would refuse `members` and lock everyone out of the new app).

## Testing

- Rules tests in the Firebase emulator for every row of the table and each level, plus: signed out, non-Microsoft provider, a non-MedTrix email (for example a guest's `@gmail.com`), an email in other letter case (`Name@MedTrixHealthcare.com`, allowed), no member record, turned off, creating someone else's record, creating yourself as Admin or Owner, the Owner demoting themselves, a User deleting another person's banner, changing `createdById`. Java (Eclipse Temurin 21) is installed on this PC for the emulator (owner approved 2026-12-28). The rules tests are required; they are not skipped.
- Unit tests for the access layer, the label formatting, and auto-save stopping on a refusal.
- A manual pass as Owner, Admin, User and turned-off on the test project before the final rules go live.

## Needed from others

- IT: a single-tenant Entra ID app registration for MedTrix, its tenant ID, and approval for staff to use it.
- The owner (who manages the Firebase project): a backup, a test project, and whether any other app uses the same Firebase project.
- Whoever hosts the app: its live web address (it must be added to Firebase's allowed sign-in domains), and someone who can release and roll back.

## Left to the builder

File layout, component structure, wording, page and badge styling within the existing look, how the access layer is organised, and which parts of the superseded plan's code tasks are reused.
