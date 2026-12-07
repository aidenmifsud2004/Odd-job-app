# odd job.

**A little help. A little extra.**

Odd Job is a Malta marketplace for small everyday jobs. One account can both **post jobs** and **apply for jobs** — in person or remote. This repository contains the **private beta**: a working iPhone/Android app (one shared codebase) with simulated payments, a demo system with fictional users, and a founder admin area.

> **Beta rules:** no real money moves, ever. Payments, refunds and payouts are simulated. There is no ID, email or SMS verification, and no bank details are collected.

> **Version: Beta 2.0** — see [CHANGELOG.md](CHANGELOG.md) for what's new (themes and text sizes, calendar, multi-day jobs, Start job and the on-job screen, safety tools, review tags and disputes, the ASAP completion bonus, and updates that arrive without reinstalling).

> 📱 **Working only from an iPhone?** Follow **[DEPLOY_FROM_IPHONE.md](DEPLOY_FROM_IPHONE.md)** instead. It puts Odd Job online as a free web app at **https://aidenmifsud2004.github.io/Odd-job-app/** that you and your friends can add to the home screen. No computer needed.

---

## Contents

1. [Two ways to run Odd Job](#two-ways-to-run-odd-job)
2. [Try it on your phone in 10 minutes (demo mode)](#try-it-on-your-phone-in-10-minutes-demo-mode)
3. [Set up the shared beta (Supabase)](#set-up-the-shared-beta-supabase)
4. [Make yourself the founder admin](#make-yourself-the-founder-admin)
5. [Invite testers](#invite-testers)
6. [Reset the database](#reset-the-database)
7. [Everyday commands](#everyday-commands)
8. [Project documents](#project-documents)

---

## Two ways to run Odd Job

| | **Demo mode** (default) | **Shared beta** |
|---|---|---|
| What it is | Everything is stored on your phone only | All testers share one online database |
| Needs an account anywhere? | No | A free Supabase account |
| Testers can interact with each other? | No — only with fictional demo users | Yes, plus demo users |
| How to switch | Nothing to do | Add two settings: GitHub secrets for the web app ([guide](DEPLOY_FROM_IPHONE.md)), or a `.env` file when running from a computer (below) |

The app shows which mode it is in on the welcome screen and in **Profile → Settings**.

---

## Try it on your phone in 10 minutes (demo mode)

You need a computer (Mac, Windows or Linux) and your phone on the **same Wi-Fi**.

1. **Install Node.js** (the "LTS" version) from <https://nodejs.org>.
2. **Install Expo Go** on your phone from the App Store or Google Play.
3. **Download this project.** On GitHub press **Code → Download ZIP** and unzip it, or with Git:
   ```bash
   git clone https://github.com/aidenmifsud2004/Odd-job-app.git
   cd Odd-job-app
   git checkout claude/odd-job-beta-dev-ncs0ge
   ```
4. **Open a terminal in the project folder** and install everything (takes a few minutes the first time):
   ```bash
   npm install
   ```
5. **Start the app:**
   ```bash
   npx expo start
   ```
6. A QR code appears. **iPhone:** open the Camera app and point it at the QR code. **Android:** open Expo Go and tap **Scan QR code**.
7. Odd Job opens. Tap **Create an account** — any name, email and password work (nothing is sent anywhere in demo mode).

Within a few seconds you will see three demo jobs in **Explore**. Post your own job and three fictional applicants will apply within about 20 seconds.

> **Tip:** if the QR code does not connect (common on office or university Wi-Fi), stop the app with `Ctrl + C` and run `npx expo start --tunnel` instead.

You can also open the app in a web browser with `npx expo start --web`.

---

## Set up the shared beta (Supabase)

This lets several testers use Odd Job together. Supabase's free plan is enough for a private beta — you do **not** need to enter card details.

### 1. Create the project

1. Go to <https://supabase.com> and sign up (free).
2. Click **New project**. Name it `odd-job-beta`. Choose a strong database password (save it in your password manager — you will not need to share it with anyone). For **Region**, choose **Central EU (Frankfurt)** or another EU region.
3. Wait about two minutes for the project to be ready.

### 2. Create the database

1. In your project, open **SQL Editor** (left menu) → **New query**.
2. Open the file [`supabase/setup.sql`](supabase/setup.sql) from this project, copy **all** of it, paste it into the editor and press **Run**.
3. You should see "Success. No rows returned". This creates all tables, security rules, business rules, file storage and the fictional demo users.

### 3. Switch off email confirmation (beta has no email verification)

1. Open **Authentication → Sign In / Providers → Email** (the menu name may be **Providers** on older dashboards).
2. Turn **off** "Confirm email" and save.

### 4. Check the 48-hour timer (recommended)

Odd Job releases simulated payments automatically 48 hours after a worker requests completion, and closes review windows after 7 days. The setup script schedules this every minute using Supabase's **pg_cron** extension. To check it worked, open **Integrations → Cron** (on older dashboards: **Database → Cron Jobs**) and look for `oddjob-due-tasks`.

If it is missing, open **Database → Extensions**, enable **pg_cron**, then run this one line in the SQL Editor:

```sql
select cron.schedule('oddjob-due-tasks', '* * * * *', 'select public.run_due_tasks()');
```

Even without it, timers are processed whenever any tester has the app open.

### 5. Connect the app

1. In Supabase open **Project Settings → Data API** and copy the **Project URL**, then **API Keys** and copy the **Publishable key** (`sb_publishable_…`; older projects call it **anon public**). These two values are designed to be inside apps — they are safe to use here.
   **Never copy the Secret key or the `service_role` key anywhere in this project.** The app does not need them.
3. In the project folder, copy `.env.example` to a new file called `.env` and fill in the two values:
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key
   ```
4. Restart the app with `npx expo start --clear`. The welcome screen no longer says "Demo mode".

You never need to send these values to anyone — testers receive the app with them built in (see below).

---

## Make yourself the founder admin

1. Create your account in the app.
2. In Supabase → **SQL Editor**, run (with your own email):
   ```sql
   update public.profiles set is_admin = true
   where id = (select id from auth.users where email = 'you@example.com');
   ```
3. Log out and in again. **Profile → Settings → Founder admin** now appears.

In demo mode, the first account created on a device is automatically the founder.

---

## Invite testers

**Recommended: the web app.** Once deployed ([DEPLOY_FROM_IPHONE.md](DEPLOY_FROM_IPHONE.md)), send friends the link **https://aidenmifsud2004.github.io/Odd-job-app/**. They open it in Safari (or Chrome on Android) and tap **Share → Add to Home Screen**. It's free and always available, and it updates automatically whenever `main` changes.

Alternatives:
- **Expo Go:** you run `npx expo start --tunnel` on a computer and share the QR code. This only works while that computer is running it.
- **Native app builds** with EAS (`npx eas-cli@latest build --profile preview`). Building for iPhone requires a paid Apple Developer account, so this hasn't been set up.

Ask testers to read [BETA_TESTING.md](BETA_TESTING.md).

---

## Reset the database

To wipe everything and start fresh on Supabase, run this in the SQL Editor, then run `supabase/setup.sql` again:

```sql
drop schema public cascade;
create schema public;
grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to postgres, service_role;
delete from storage.objects where bucket_id in ('public-media', 'private-media');
delete from storage.buckets where id in ('public-media', 'private-media');
delete from auth.users;
select cron.unschedule('oddjob-due-tasks');  -- only if you scheduled it
```

To reset only **your own** demo data, use **Profile → Settings → Beta testing tools → Reset my demo data** in the app (other testers are not affected).

In demo mode, **Profile → Settings → Erase all demo-mode data on this device** removes every local account and all local data.

---

## Everyday commands

```bash
npm install            # install or update dependencies
npx expo start         # run the app (scan the QR code with your phone)
npx expo start --web   # run in a web browser
npm run typecheck      # check the TypeScript code
npm run lint           # check code style and common mistakes
npm run test:engine    # 116 automated checks of the marketplace rules (demo mode engine)
npm run test:db        # runs the Supabase SQL on a local Postgres and checks 102 rules (needs Postgres 16 installed)
npm run build:web      # build the web app into dist/ (GitHub Actions does this automatically)
npm run gen:seed       # regenerate supabase/seed.sql and supabase/setup.sql after changing demo content or migrations
```

---

## Project documents

| Document | What it covers |
|---|---|
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | What Odd Job does, every rule, every screen |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Colours, type, spacing, components, tone of voice |
| [TECHNICAL_SPEC.md](TECHNICAL_SPEC.md) | Architecture, database, security, demo system |
| [DEPLOY_FROM_IPHONE.md](DEPLOY_FROM_IPHONE.md) | Put the web app online and connect Supabase, step by step, from an iPhone |
| [BETA_TESTING.md](BETA_TESTING.md) | Guide for testers |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | What is not finished or not yet verified |
| [CHANGELOG.md](CHANGELOG.md) | What changed in each version |
| [ACCESSIBILITY.md](ACCESSIBILITY.md) | Contrast, colour-vision and text-size review |
| [CLAUDE.md](CLAUDE.md) | Instructions for AI coding assistants working on this project |
