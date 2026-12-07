# Odd Job — Known issues and unverified areas

Last updated: 7 December 2026 (Beta 2.0 release). This list is honest about what has and hasn't been checked.

## Beta 2.0 status

- Phase 1 (themes, text sizes, accessibility review, simpler Explore) — done and tested.
- Phase 2 (calendar, chat archive, help centre, multi-day jobs and new durations, applicant sorting and filters) — done and tested: `npm run test:engine` (116 + 49 checks), `npm run test:db` (119 checks), and a browser walkthrough at phone size in local demo mode. Supabase projects set up before Beta 2.0 need migration `20261207000005`.
- Phase 3 (Start job and the on-job screen, active job banner, review tags and profile highlights, review disputes, safety tools and safety reports) — done and tested: `npm run test:engine` (119 + 88 checks), `npm run test:db` (156 checks), and a browser walkthrough at phone size in local demo mode (Classic lavender/standard text and Dark/extra-large text). Supabase projects set up before Beta 2.0 need migrations `20261207000005` and `20261207000006`.
- Phase 4 (ASAP completion bonus) — done and tested: `npm run test:engine` (119 + 116 checks), `npm run test:db` (189 checks), and a browser walkthrough at phone size in local demo mode (posting a job with a bonus, Explore card, job details, checkout, on-job countdown, missed bonus, worker dispute, admin decision; Classic lavender/standard text and Dark/extra-large text). Supabase projects set up before Beta 2.0 need migrations `20261207000005`, `20261207000006` and `20261207000007`.

### Phase 4 limitations (by design or not yet verified)

- **All bonus money is simulated**, like every other payment in the beta. Nothing is charged, held or refunded for real.
- **Bonuses are only for single-day ASAP jobs**, never on moving and lifting jobs (to avoid rushing physically risky work). The bonus can be at most half the job payment (and at most €100), and the time limit can't be shorter than the estimated duration.
- **What counts is when the worker sends the completion request**, not when the customer confirms. A bonus that passes its time limit while the job is under a general dispute is decided by Odd Job with the dispute.
- **The time limit is checked in the background about once a minute** on the shared beta (and whenever the app is open in demo mode), so the "Bonus not earned" status can appear up to a minute after the deadline. The decision itself always uses the exact times.
- **Negotiated offers:** if a worker offers a lower amount, the job's bonus must still be at most half of it. Otherwise checkout asks the customer to lower the bonus first (this marks existing applications as outdated, as any important edit does).
- **Bonus disputes are decided by the founder** in Admin → Disputes; there is no automatic decision, even for demo bookings.

- Release (version 2.0.0, updates without reinstalling, CHANGELOG and documents) — done. The update checker was tested in a browser against a local server that behaves like GitHub Pages (`/Odd-job-app/` path, 404 fallback). Four cases were checked:
  - A new version while the app is open shows the banner, and tapping it loads the new version.
  - An old cached page opening while a newer version is online reloads by itself.
  - A host still serving the old page after that reload gives exactly one automatic reload, then the banner (no reload loop).
  - In every case, data saved on the device was kept.

### Updates without reinstalling — limits

- **Not yet tested on a real iPhone or on the live GitHub Pages site** (neither is reachable from this development environment). iPhone home-screen apps are sometimes restored from memory without any event the app can see; in that case the update arrives the next time the app is fully closed and reopened, or within 30 minutes while it is open.
- **The first update to Beta 2.0 still needs one manual reopen**, because the version already on people's phones doesn't contain the update checker yet. DEPLOY_FROM_IPHONE.md → "Good to know" explains it.
- GitHub Pages may keep serving the previous page for up to 10 minutes after a deploy. The app keeps checking, so the update arrives shortly after.
- Native builds (Expo Go) don't use this checker; Expo Go loads the latest code when the project is reopened.

### Phase 3 limitations (by design or not yet verified)

- **Safety check-in reminders only work while Odd Job is open.** A closed web app (or a locked phone with Safari in the background) cannot show reminders. A missed check-in alerts no one — the app says so on the Safety screen and in the reminder itself.
- **No automatic alerts or tracking.** Odd Job never contacts the trusted contact, the police or anyone else. Sharing uses the phone's share sheet (or copies the text when sharing isn't available) and only after the person confirms what will be shared. Texting the trusted contact opens the phone's Messages app with the text filled in; the person presses send.
- **The trusted contact, check-in reminders and the arrived/left log are stored on this device only** (not synced between devices and not sent to the server).
- **Calling 112** uses a `tel:` link. In a desktop browser it was checked that the button asks for confirmation first; placing a call was **not** tested on a real phone.
- **Safety reports are read by the founder**, not a 24-hour team; the app says so.
- **Review dispute decisions on reviews written by demo people are simulated** (about 20 seconds to “Under review”, about a minute to a decision) and labelled as simulated. Real disputes wait for the founder in Admin → Disputes.
- **Older bookings:** bookings that were already “Booked” before this update need the new Start job step before completion can be requested. Completion requests already sent keep working, and the customer can still confirm or the 48-hour release still happens.

## What was actually tested

| Check | Result |
|---|---|
| TypeScript (`npm run typecheck`) | Passes |
| Lint (`npm run lint`) | Passes |
| Marketplace rules on the local engine (`npm run test:engine`) | 119 / 119 Beta 1 checks and 117 / 117 Beta 2.0 checks pass (saved-data upgrade, durations, calendar, applicants, chat archive, start job and sessions, review tags and disputes, safety reports, ASAP bonus, version numbers, help centre) |
| Supabase SQL on a local Postgres 16 with a minimal Supabase stand-in (`npm run test:db`) | 189 / 189 checks pass — all seven migrations, then migrations 005–007 run a second time (harmless), seed, RLS, privileges, storage upload/read rules, full lifecycle, double-booking race, disputes, demo scoping, Beta 2.0 rules (calendar, archive, start job, reviews, safety, ASAP bonus) |
| Colour contrast and colour-vision check (`npm run test:a11y`) | Passes in all four themes |
| Web build (`expo export --platform web`) | Builds |
| Browser journeys at phone size (390 × 844, Chromium, **local demo mode**) | Passed: register → post job (5 steps, validation, drafts) → 3 demo applicants → applicant → failed payment → successful payment → address revealed → chat with demo reply → job complete → double-blind review → My jobs / notifications / inbox. Worker: explore search/sort/filters/location sheet → job details (address hidden) → apply with alternative offer → demo customer books → request completion with 48 h countdown → demo customer confirms → payment released. Dispute → founder resolves with refund → booking shows refund. Beta tools, reset, profile, settings, admin screens render. |
| Web app under the GitHub Pages address (`/Odd-job-app/` sub-path, deep links via 404 fallback), local demo mode | Customer and worker journeys re-run and pass; manifest and home-screen icons served |

| Job pictures, Explore refresh, confirmation screen (browser, Pages sub-path, local demo mode) | Passed: demo jobs show pictures on cards and a large picture on job details; refresh adds three new demo jobs; after posting, booking and reviewing the confirmation screen appears with **Back to Explore** and **View My Jobs**, and the browser Back button no longer returns to the finished form/checkout/review. Earlier customer, worker and dispute journeys re-run and pass. |

## Not yet verified

- **Beta 2.0 on the live GitHub Pages site.** The build steps of the deploy workflow were run here, but the live site can't be reached from this development environment, so Beta 2.0 will first be seen live after merging.
- **Beta 2.0 on a live Supabase project.** Migrations 005–007 were tested on the local Postgres stand-in only (including running them twice). Run them in your project before or straight after merging (DEPLOY_FROM_IPHONE.md, Step 5).
- **"Add to Home Screen" on a real iPhone.** The icons, manifest and iPhone settings are in place and were checked in a desktop browser, but not on an actual iPhone. Safari on iPhone may differ slightly (status bar area, keyboard, photo picker).
- **Real phones.** The app has not been run on a physical iPhone or Android device, or in iOS/Android simulators, from this development environment. It uses only modules included in Expo Go, but native-only behaviour (keyboard handling, photo/file pickers, location permission prompts, safe areas on notched phones, Android back button) still needs a manual check.
- **A real Supabase project.** The SQL was tested on plain Postgres with a stand-in for Supabase Auth. Not yet exercised against a live project: sign-up via Supabase Auth, the `SupabaseBackend` adapter end-to-end, Supabase's real Storage service (the bucket and upload/read rules were checked against a local stand-in only), Realtime delivery, and pg_cron scheduling.
- **Two real testers interacting** through the shared backend (requires the Supabase project above).
- **File uploads** in the shared beta (photos, chat attachments, deliverables, dispute evidence) — the upload code is written but not run against Supabase Storage.
- **Job pictures and the refresh button on a live Supabase project** — tested on the local Postgres stand-in only. If your database was set up before this update, run migration `20261206000004` (see DEPLOY_FROM_IPHONE.md, Step 5).
- **Swipe-back / Android back button on the confirmation screen** — swipe-back is switched off and the Android back button goes to Explore, but this was only checked in a desktop browser.
- **Cancellation after booking** was tested in the rule suites (engine + SQL) but not clicked through in the browser.
- **Screen readers** (VoiceOver/TalkBack): accessibility labels and roles are set on interactive elements, but no screen-reader session was carried out.

## Known limitations (by design for the beta)

- **Web app on iPhone:** no push notifications; the home-screen app keeps its own login separate from Safari; deep links opened directly return a "404" status from GitHub Pages but still load the app normally.
- **Supabase Free plan** pauses a project after about a week without activity; restore it from the Supabase dashboard.
- **Demo users act on the tester's device.** Demo applicants, replies and bookings happen only while that tester has the app open (the simulator runs in the app, and the server validates every action).
- **Push notifications** are not included — notifications are in-app only. Notification preferences are stored on the device, not the account.
- **Account deletion** anonymises the profile and withdraws open activity; the founder removes the login itself in Supabase → Authentication → Users.
- **Admin is basic:** no search or pagination; fine for a small private beta.
- **Locality distances** use approximate centre points of each locality.
- **Fee changes** apply only to checkouts started after the change.
- **Rate limits** are simple per-function counters, not a full abuse-prevention system.
- In the web build, React Native prints a harmless console warning that animations fall back to JavaScript (`useNativeDriver`).
- **Job pictures are illustrations**, not photographs: original drawings bundled with the app (24 of them, two per category), so there are no licensing or privacy issues. Jobs posted without photos show their category's illustration. They can be swapped for real photos later in `assets/stock/`.
- **Refreshing demo jobs** keeps at most 12 open demo jobs per tester; older demo jobs nobody applied to are quietly removed to make room.
- **Local demo mode** keeps everything on one device; several local accounts on the same device are possible, but they can't reach other devices.

## Next steps suggested

1. Create the Supabase project (README → "Set up the shared beta") and run a two-person test.
2. Test on at least one iPhone and one Android phone with Expo Go.
3. Decide on an EAS preview build for testers who shouldn't need your computer running.
