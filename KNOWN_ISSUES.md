# Odd Job — Known issues and unverified areas

Last updated: 6 December 2026. This list is honest about what has and hasn't been checked.

## What was actually tested

| Check | Result |
|---|---|
| TypeScript (`npm run typecheck`) | Passes |
| Lint (`npm run lint`) | Passes |
| Marketplace rules on the local engine (`npm run test:engine`) | 108 / 108 checks pass |
| Supabase SQL on a local Postgres 16 with a minimal Supabase stand-in (`npm run test:db`) | 89 / 89 checks pass — migrations, seed, RLS, privileges, full lifecycle, double-booking race, disputes, demo scoping, reset |
| Web build (`expo export --platform web`) | Builds |
| Browser journeys at phone size (390 × 844, Chromium, **local demo mode**) | Passed: register → post job (5 steps, validation, drafts) → 3 demo applicants → applicant → failed payment → successful payment → address revealed → chat with demo reply → job complete → double-blind review → My jobs / notifications / inbox. Worker: explore search/sort/filters/location sheet → job details (address hidden) → apply with alternative offer → demo customer books → request completion with 48 h countdown → demo customer confirms → payment released. Dispute → founder resolves with refund → booking shows refund. Beta tools, reset, profile, settings, admin screens render. |

## Not yet verified

- **Real phones.** The app has not been run on a physical iPhone or Android device, or in iOS/Android simulators, from this development environment. It uses only modules included in Expo Go, but native-only behaviour (keyboard handling, photo/file pickers, location permission prompts, safe areas on notched phones, Android back button) still needs a manual check.
- **A real Supabase project.** The SQL was tested on plain Postgres with a stand-in for Supabase Auth. Not yet exercised against a live project: sign-up via Supabase Auth, the `SupabaseBackend` adapter end-to-end, Storage buckets and policies (skipped locally because the storage schema doesn't exist there), Realtime delivery, and pg_cron scheduling.
- **Two real testers interacting** through the shared backend (requires the Supabase project above).
- **File uploads** in the shared beta (photos, chat attachments, deliverables, dispute evidence) — the upload code is written but not run against Supabase Storage.
- **Cancellation after booking** was tested in the rule suites (engine + SQL) but not clicked through in the browser.
- **Screen readers** (VoiceOver/TalkBack): accessibility labels and roles are set on interactive elements, but no screen-reader session was carried out.

## Known limitations (by design for the beta)

- **Demo users act on the tester's device.** Demo applicants, replies and bookings happen only while that tester has the app open (the simulator runs in the app, and the server validates every action).
- **Push notifications** are not included — notifications are in-app only. Notification preferences are stored on the device, not the account.
- **Account deletion** anonymises the profile and withdraws open activity; the founder removes the login itself in Supabase → Authentication → Users.
- **Admin is basic:** no search or pagination; fine for a small private beta.
- **Locality distances** use approximate centre points of each locality.
- **Fee changes** apply only to checkouts started after the change.
- **Rate limits** are simple per-function counters, not a full abuse-prevention system.
- In the web build, React Native prints a harmless console warning that animations fall back to JavaScript (`useNativeDriver`).
- **Local demo mode** keeps everything on one device; several local accounts on the same device are possible, but they can't reach other devices.

## Next steps suggested

1. Create the Supabase project (README → "Set up the shared beta") and run a two-person test.
2. Test on at least one iPhone and one Android phone with Expo Go.
3. Decide on an EAS preview build for testers who shouldn't need your computer running.
