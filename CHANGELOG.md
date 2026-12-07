# Changelog

All payments in every version are **simulated**: no real money is charged, held, paid out or refunded.

## Beta 2.0 — December 2026

### Look and feel, accessibility
- Four colour themes (Classic lavender, Dark, Sage green, High contrast) plus "Match my phone", and three text sizes. Every colour pair is checked for contrast and for common colour-vision differences (`npm run test:a11y`). See [ACCESSIBILITY.md](ACCESSIBILITY.md).
- A simpler Explore screen with an **All / In person / Remote** selector.

### Planning and organisation
- A **calendar** of your bookings and scheduled jobs, with clash warnings.
- **Multi-day jobs** (up to 14 days, set hours per day) and more duration choices.
- Applicants can be **sorted and filtered** (rating, jobs done, newest, lowest or highest offer).
- **Chat archive**: finished conversations move to Archived after 7 days (per person, nothing is deleted; you can restore them).
- A **help centre** with answers in seven categories.

### Doing the job
- **Start job**: one person taps Start and the other confirms. Completion can be requested only once the job has started, and a started job can no longer be cancelled (a dispute is used instead).
- An **on-job screen** with a timer, the big Complete button, contact and safety shortcuts, and daily sessions for multi-day jobs.
- A **"Job in progress" banner** above the tab bar.
- **Safety tools**: call 112 (with a confirmation), a trusted contact, sharing booking details (with a preview and your consent), check-in reminders while the app is open, an "arrived / left safely" log, safety reports and blocking. Odd Job never alerts anyone automatically. The app says so.

### Reviews
- **Review tags** (for example "On time" or "Unclear instructions") that match the star rating, and "People often mention" highlights on profiles.
- **Review disputes**: you can ask Odd Job to look at a review about you. Outcomes are kept, edited or removed; removed reviews are hidden, never deleted. Double-blind reviews work exactly as before.

### ASAP completion bonus
- Customers can add an optional bonus to a single-day ASAP job, for example €30 plus €10 if it's finished within 3 hours (up to €40). Moving and lifting jobs can't have one.
- The guaranteed payment and the conditional bonus are always shown separately. Checkout secures both, and the booking fee is worked out on the most the customer could pay.
- The bonus is decided by when the worker **asks for completion**, so a slow confirmation never costs the worker the bonus. The standard payment is never reduced.
- An unearned bonus is held for 48 hours, then refunded with its share of the fee. The worker can dispute it in that time, and the founder decides.
- The on-job screen shows how much bonus time is left.

### Updates and versioning
- **Updates arrive without reinstalling.** The web app checks for a new version when it opens and when it comes back to the screen. On opening it updates by itself; while you're using it, a small "A new version is ready" banner appears. Your saved data (account, drafts, settings, demo data) is kept.
- Version **2.0.0** is shown in Settings.

### For existing Supabase projects
- Three new database migrations: `20261207000005`, `20261207000006` and `20261207000007`. They only add things (new columns have safe defaults), so existing jobs, bookings, reviews and accounts carry on unchanged. Running them twice is harmless. See [DEPLOY_FROM_IPHONE.md](DEPLOY_FROM_IPHONE.md), Step 5.
- Demo-mode data saved on a phone is upgraded automatically and never wiped.

## Beta 1 — December 2026

- First private beta: posting and applying, offers and counter-offers, simulated checkout with payment protection and the 48-hour automatic release, disputes, double-blind reviews, messaging after booking, notifications, a demo system with fictional people, the founder admin area, job pictures and the GitHub Pages web app.
