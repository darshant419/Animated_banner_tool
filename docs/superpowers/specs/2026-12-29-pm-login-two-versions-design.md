# PM Tool Login and Two Versions — Design

Date: 2026-12-29. Replaces the sign-in part of `2026-12-28-microsoft-signin-roles-design.md`; everything else in that design (levels, People page, creator labels, save protections) stands.

## Why

The Owner could not finish the Firebase/Microsoft console setup that Microsoft sign-in needs. Staff already have PM tool accounts, so the banner tool signs people in with the PM tool's login API instead. The Owner also wants a version for their own use that opens without any sign-in.

## Goals

- **Role-based version** (for staff): sign in with MedTrix email + password, checked by the PM tool. Owner / Admin / User levels, People page, creator labels — as built.
- **Direct version** (for the Owner only): opens straight into the tool, acting as the Owner. Same database, so the same banners.
- No Firebase Authentication and no Microsoft setup.

## Non-goals and anti-goals

- No database-level enforcement of levels (impossible without Firebase Authentication). The app's screens enforce them; someone using browser developer tools could get around them. Accepted by the Owner for ~50–60 internal staff.
- The direct version must never be uploaded to a website: anyone reaching it would have full Owner powers.
- The banner tool never stores or logs a password.

## Approaches considered

1. **One codebase, a setting picks the version** (chosen): `VITE_ACCESS_MODE` = `roles` (default) or `direct`. Every editor change reaches both versions.
2. Two git branches: every fix done twice; they drift. Rejected.
3. For identity, Firebase custom tokens from the PM login: needs a server (Cloud Function, paid plan) the Owner can't maintain. Rejected; the open-rules trade-off was accepted instead.

## Decisions

**Versions.**
- `npm run dev` → role-based. `npm run dev:direct` → direct (`vite --mode direct`, reading `.env.direct` which sets `VITE_ACCESS_MODE=direct`). `npm run build` → role-based.
- The direct version works only on the dev server. A production build made in direct mode shows a full-page "This version runs only on the Owner's computer" message instead of the tool.
- Direct mode acts as the Owner: name and label show the Owner's name, People page available, no Sign out button.
- Local mode (no Firebase config, dev build) is unchanged: acts as "Local".

**Owner.** Fixed in code by email: `darshan.t@medtrixhealthcare.com`. That email always resolves to Owner and active, whatever its record says; its record is created with role `owner`.

**Sign-in (role-based version).**
- Page: email box, password box, "Sign in" button; Enter submits.
- A non-MedTrix email is refused before any request: "Use your MedTrix email (@medtrixhealthcare.com)."
- `POST` JSON `{ email, password }` to the PM login API: `https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/api/v1/auth/login` (override with `VITE_PM_LOGIN_URL`). On the dev server the request goes through a Vite proxy at `/pm-auth/...` so it works on `localhost` before the PM team allows that address.
- Outcomes:
  - 2xx is success unless the JSON body says `success`, `isSuccess` or `status` is `false`.
  - 400/401/403, or a 2xx that says false: "Wrong email or password."
  - Network failure (including the browser refusing a non-allowed address): "Couldn't reach the PM tool. Check your connection, or ask the PM team to allow this web address."
  - Anything else: "Sign-in failed. Try again."
- Name: taken from the response if present (`name`, `fullName`, `displayName`, `userName`, or `firstName`+`lastName`, at the top level or under `data` or `user`); otherwise made from the email (`darshan.t` → "Darshan T"). **The PM response shape is unconfirmed**; the parser is finalised when the PM team sends a sample.
- Staying signed in: `{ email, name }` saved in the browser's localStorage until Sign out. The PM login code (token) is not kept — nothing else calls the PM tool.

**Members.** Record id is the lowercased email (`members/{email}`); `Member.uid` keeps its name but holds that email, and banners' `createdById` is the email. First sign-in creates the record (role `user`, active `true`). Turning someone off on the People page blocks them at their next check (live, through the record listener).

**Database rules.** `firestore.rules` returns to the original open rules plus an open `members` block. The Owner pastes it once into Firebase console → Firestore Database → Rules → Publish. Until then the role-based version shows: "The database isn't set up for sign-in yet. The Owner needs to update the Firestore rules (see the release guide)." The direct version needs no rule change.

**Removed.** Firebase Authentication code, the tenant setting, Microsoft wording, the strict/interim/rollback rule files, storage rules, the rules emulator tests and their packages (`firebase-tools`, `@firebase/rules-unit-testing`), the `test:rules` script and `rules-backup/`.

## What the PM team must do (before the role-based version goes live)

1. Add the banner tool's hosted web address to the login API's allowed origins (only `http://localhost:3000` is allowed today).
2. Send a sample successful login response, token blanked.

## Left to the builder

File layout, test structure, exact styling of the sign-in form (match the existing sign-in card).
