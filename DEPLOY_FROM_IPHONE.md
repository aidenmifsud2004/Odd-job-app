# Put Odd Job online — from your iPhone

Everything here is done in **Safari on your iPhone**. No computer and no paid plans are needed:

- **GitHub Pages** hosts the web app for free (this repository is public).
- **GitHub Actions** builds it automatically whenever `main` changes.
- **Supabase** (free plan) stores the shared data.
- Payments stay **simulated**. No card details are ever entered anywhere.

Your app address will be:

> **https://aidenmifsud2004.github.io/Odd-job-app/**

It isn't listed or searchable (search engines are told not to index it), so only people you send it to will find it. Anyone with the link can open the sign-up screen, so share it privately.

> **Tip:** GitHub's website works better than the GitHub app for settings. In Safari, if a page looks squashed, tap **aA** in the address bar → **Request Desktop Website**.

---

## Part A — Get the app online (demo mode)

### Step 1 · Turn on GitHub Pages

1. Open **github.com/aidenmifsud2004/Odd-job-app** in Safari and sign in.
2. Tap **Settings** (the tab with the gear; you may need to scroll the tab row sideways).
3. In the left menu (or the menu at the top on a narrow screen), tap **Pages**.
4. Under **Build and deployment → Source**, choose **GitHub Actions**.

That's it — nothing else on that page needs changing.

### Step 2 · Merge the web-app update into `main`

1. Open **Pull requests → New pull request**.
2. Set **base: main** and **compare: claude/odd-job-beta-dev-ncs0ge**.
3. Tap **Create pull request**, then **Merge pull request → Confirm merge**.

Merging starts the deployment automatically.

### Step 3 · Watch it deploy (about 4 minutes)

1. Open the **Actions** tab → **Deploy web app**.
2. Wait for the green tick ✅. A yellow warning saying "DEMO MODE" is expected for now.
3. If you see a red ✖, tap it and send me a screenshot of the red step.

### Step 4 · Install it on your home screen

1. Open **https://aidenmifsud2004.github.io/Odd-job-app/** in **Safari**.
2. Tap the **Share** button (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open **Odd Job** from your home screen. It opens full-screen like a normal app.

At this point the app works in **demo mode**: your data stays on your phone, and you interact with fictional demo users. Part B connects everyone together.

---

## Part B — Connect Supabase (shared beta)

### Step 5 · Create the database

1. Open **https://github.com/aidenmifsud2004/Odd-job-app/blob/main/supabase/setup.sql**
2. Tap the **Copy raw file** button (two overlapping squares, top-right of the file). If you can't see it, tap **Raw**, then press and hold on the text → **Select All** → **Copy**.
3. Open **supabase.com/dashboard** → your project → **SQL Editor** → **New query** (the **+** button).
4. Tap inside the editor, press and hold → **Paste**.
5. Tap **Run**. You should see **"Success. No rows returned"**. It may also show a few harmless notices.

> **Already ran `setup.sql` before?** Don't run it again. Instead, add only the updates you're missing, **one at a time, in this order**. For each file: open it on GitHub in the same way, copy it, paste it into a **new query** in the SQL Editor and tap **Run**. Wait for "Success" before the next one.
>
> 1. `supabase/migrations/20261206000004_job_photos_demo_refresh.sql`: job pictures and the Explore refresh (skip it if you ran `setup.sql` after 6 December).
> 2. `supabase/migrations/20261207000005_beta2_calendar_archive_durations.sql`: Beta 2.0 calendar, chat archive and multi-day jobs.
> 3. `supabase/migrations/20261207000006_beta2_start_reviews_safety.sql`: Beta 2.0 Start job, review tags and disputes, and safety reports.
> 4. `supabase/migrations/20261207000007_beta2_asap_bonus.sql`: Beta 2.0 ASAP completion bonus.
>
> These only *add* things. Existing accounts, jobs, bookings, messages and reviews are kept and keep working. Running a file twice is harmless, so if you're not sure whether you ran one, just run it again. **Run them before merging Beta 2.0** (or straight after), otherwise the new version can't save the new features and shows an error until you do.

If you don't have a project yet: **New project** → name `odd-job-beta` → create a strong database password (save it in your Passwords app; you won't need to share it) → Region **Central EU (Frankfurt)** → **Free** plan → Create, then wait about 2 minutes.

### Step 6 · Turn off email confirmation

The beta has no email verification.

1. In Supabase, open **Authentication → Sign In / Providers** (on some dashboards: **Providers → Email**).
2. Turn **off** **Confirm email** and tap **Save**.

### Step 7 · Copy your two public connection values

1. In Supabase, open **Project Settings** (gear icon).
2. **Data API** (or **API**): copy the **Project URL**. It looks like `https://abcdefgh.supabase.co`.
3. **API Keys**: copy the **Publishable key** (starts with `sb_publishable_`). On older projects, use the key labelled **anon public** instead.

⚠️ **Never** copy the **Secret** key or the **service_role** key anywhere. The app doesn't need them, and the build refuses them if pasted by mistake.

### Step 8 · Give the values to GitHub

1. Back in GitHub: **Settings → Secrets and variables → Actions → New repository secret**.
2. Name: `EXPO_PUBLIC_SUPABASE_URL`. Secret: paste the Project URL (no slash at the end). Tap **Add secret**.
3. **New repository secret** again. Name: `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Secret: paste the Publishable key. Tap **Add secret**.

You don't need to send these values to me or to anyone else.

### Step 9 · Rebuild the app

1. **Actions → Deploy web app → Run workflow → Run workflow**.
2. Wait for the green tick (about 4 minutes). This time there's no "DEMO MODE" warning.
3. Open Odd Job from your home screen. Pull to refresh or close and reopen it. The welcome screen no longer says "Demo mode".
4. Create your real account.

### Step 10 · Make yourself the founder admin

1. In Supabase → **SQL Editor → New query**, paste the following. Replace the email with the one you signed up with:
   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```
2. Tap **Run**. You should see "Success. 1 rows affected".
3. In Odd Job, log out and log in again. **Profile → Settings → Founder admin** now appears.

### Step 11 · Check the automatic timers (optional)

In Supabase open **Integrations → Cron** (or **Database → Cron Jobs**) and check `oddjob-due-tasks` is listed. If it isn't, open **Database → Extensions**, enable **pg_cron**, then run this in the SQL Editor:

```sql
select cron.schedule('oddjob-due-tasks', '* * * * *', 'select public.run_due_tasks()');
```

Even without it, the 48-hour release and review timers are processed whenever someone has the app open.

### Step 12 · Invite friends

Send them the link and these instructions:

> Open **https://aidenmifsud2004.github.io/Odd-job-app/** in Safari (iPhone) or Chrome (Android) → Share → **Add to Home Screen** → open Odd Job → Create an account. All payments are pretend — no card needed.

Also send them [BETA_TESTING.md](BETA_TESTING.md).

---

## Good to know

- **Updates (no reinstalling):** every time new code is merged into `main`, the app rebuilds itself (about 4 minutes). From Beta 2.0 on, the app checks for a new version whenever it's opened or brought back to the screen. If it's just been opened (or was in the background for 5+ minutes), it updates by itself. Otherwise a small **"A new version is ready"** banner appears: tap it. Accounts, drafts, settings and demo data on the phone are kept. You never need to delete the home-screen icon.
  - **The very first time after merging Beta 2.0**, phones still have the old version, which can't check for updates yet. Open Odd Job, then fully close it (swipe up from the bottom and hold, then swipe Odd Job away) and open it again. If it still looks old, wait 10 minutes (GitHub keeps the old page for up to 10 minutes) and try again. After that, updates arrive automatically.
  - To check which version you have, open **Profile**, tap the gear (Settings) at the top, and scroll to the bottom ("v2.0.0").
- **Cost:** GitHub Pages and Actions are free for public repositories, and the Supabase Free plan needs no card. Nothing here can charge you.
- **Supabase free projects pause after about a week with no activity.** If the app suddenly can't connect, open the Supabase dashboard and tap **Restore project**.
- **The code is public** because the repository is public (that's what keeps Pages free). It contains no secrets — the two values in Step 8 are designed to be public, and all data is protected by the database's security rules. If you later make the repository private, GitHub Pages needs a paid plan. Ask me and I'll move hosting to another free service.
- **Home-screen app and Safari are separate.** If you sign up in Safari, you'll need to log in again in the home-screen app.
- **Reset everything:** see README → "Reset the database". Afterwards, re-do Step 5.
