# Banner Studio — Sign-in and Release Guide

For the Owner. No backend knowledge needed: follow the steps in order.

Banner Studio comes in two versions, built from the same code:

| Version | Who it's for | How to start it | Sign-in |
|---|---|---|---|
| **Direct** | You only | `npm run dev:direct` on your computer | None. You are the Owner. |
| **Role-based** | Staff | `npm run build`, then upload | MedTrix email + PM tool password |

Both use the same database, so they show the same banners.

---

## 1. Using the direct version (works today)

1. Open a terminal in the project folder.
2. Run `npm run dev:direct`.
3. Open **http://localhost:5173** in your browser.

You go straight into the tool as the Owner. It only opens on your own computer; other computers on the office network can't reach it. New banners get your name and time label. The **People** link is in the top bar.

**Never upload the direct version to a website.** Anyone who reached it would have full Owner powers. If someone builds it for a website by mistake, it refuses to open and says "This version runs only on the Owner's computer."

---

## 2. Turning on the role-based version

### Step A — Update the database rules (once, about 2 minutes)

The People list needs one new rule in the database. Until you add it, staff see: "The database isn't set up for sign-in yet."

1. Go to **console.firebase.google.com** and open the Banner Studio project.
2. In the left menu click **Build → Firestore Database**.
3. Click the **Rules** tab at the top.
4. **Keep a copy of what's there now:** select all the text (Ctrl+A), copy it (Ctrl+C), and paste it into a text file on your computer. This is your way back.
5. Open the file `firestore.rules` from the project folder, select all its text and copy it.
6. Back in the Firebase Rules tab, select all the text and paste over it (Ctrl+V).
7. Click **Publish**.

If the rules you copied in step 4 have sections that `firestore.rules` doesn't, such as for another app, **stop and ask before publishing**. Publishing would remove them.

### Step B — Sign-in on the website (nothing to do on Netlify)

The PM tool only answers browser calls from web addresses on its allowed list, and your site isn't on it. So the website sends sign-in to its own address, `/pm-auth`, and the host passes it on to the PM tool. On **Netlify** this is already set up: the rule is in `public/_redirects` and goes into every build. You don't need anything from the PM team.

**Hosting somewhere other than Netlify?** That host needs the same forwarding (`/pm-auth/...` to `https://projectmanagement.medtrixhealthcare.com/pmtoolAPI_pub/...`). If it can't do that, ask the PM team to add the site's address to the login API's allowed origins (CORS), then change `VITE_PM_LOGIN_URL` in `.env.production` to the PM tool's full login address before building.

The sign-in code matches the PM tool's own login page (https://medtrixhealthcarepmtool.netlify.app/login): it sends `emailId` and `password`, lets someone in only when the reply carries a login token, and takes the name from `employee_Name`. If the PM team ever changes their login API, the code must be checked again.

**Test before uploading:** run `npm run dev` and open **http://localhost:5173**, or run `npm run build` then `npm run preview` and open **http://localhost:4173**. Sign in, then try a wrong password once: it must say "Wrong email or password." If it lets you in, tell whoever maintains the code before going any further.

### Step C — Build and upload

1. Do Step A first, so staff don't hit the database message.
2. **If Netlify builds from your git repository:** commit and push; Netlify builds it. Check that the site's build command is `npm run build` and its publish folder is `dist`.
3. **If you upload by hand:** keep a copy of the files on the site (your way back), run `npm run build`, then drag the whole `dist` folder onto the site's **Deploys** page in Netlify.

### Step D — First sign-in

1. Open the website and sign in with your MedTrix email and PM tool password.
2. You become the **Owner** automatically, because of your email address.
3. Everyone else becomes a **User** the first time they sign in.

---

## 3. Managing people (Owner only)

Click **People** in the top bar. For each person you can:

- **Make Admin / Remove Admin.** Admins can also delete any banner and delete images from the shared library.
- **Turn off / Turn on.** A turned-off person can't use the tool; if they have an editor open, it shows a red bar.
- **Delete.** Removes the person. If they sign in again, they come back as a User.

Your own row can't be changed.

---

## 4. What the messages mean

| Message | Meaning | What to do |
|---|---|---|
| Enter your email and password. | A box was left empty. | Fill in both. |
| Use your MedTrix email (@medtrixhealthcare.com). | Not a MedTrix email. | Use the MedTrix email. |
| Wrong email or password. | The PM tool said no. | Check the PM tool password. |
| Couldn't reach the PM tool… | No internet, or the PM tool hasn't allowed this web address yet. | Check the connection; see Step B. |
| Sign-in failed. Try again. | The PM tool had a problem. | Try again later. |
| You don't have access. Ask the owner. | The person was turned off. | Turn them on in People. |
| The database isn't set up for sign-in yet… | Step A hasn't been done. | Do Step A. |
| Could not check your access. | Network problem. | Press Retry. |
| This version runs only on the Owner's computer. | The direct version was uploaded. | Upload a `npm run build` build instead. |

---

## 5. Going back

- **Website:** upload the copy of the old site files you kept in Step C.
- **Database rules:** paste the copy you kept in Step A into the Rules tab and click **Publish**.

---

## Good to know

- Sign-in is checked by the PM tool. Banner Studio never stores passwords.
- People stay signed in on their browser until they click **Sign out**.
- The levels (Owner, Admin, User) are enforced by Banner Studio's screens. The database itself is open, because Firebase can't tell who signed in through the PM tool. Normal staff can't get around the levels, but someone technical using browser developer tools could.
