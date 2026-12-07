# Odd Job — Product specification (private beta)

**Tagline:** A little help. A little extra.
**Market:** Malta and Gozo. British English, euro (€), 24-hour time, day-month-year dates.
**Price to users:** the app is free. Odd Job earns a booking fee from the customer at checkout.

This document describes what is built in this beta. Anything not listed here is out of scope (see "Deliberately excluded").

---

## 1. Accounts

- One account type. Every person can **post jobs** (as a customer) and **apply for jobs** (as a worker).
- Register with name, email and password (minimum 8 characters). Log in, log out.
- No email, SMS or ID verification and no verification badges in the beta.
- Optional phone number (private — never shown to other users).
- Account deletion (Settings): requires no active bookings; anonymises the profile ("Deleted user"), withdraws open listings and applications, removes qualifications and portfolio. Completed bookings and reviews remain for the other party's records.

## 2. Profiles

Shown on every public profile:

- Name, photo (or initials), short bio, locality, skills
- Optional self-declared qualifications (title, issuer, year) — clearly self-declared, never verified
- Portfolio (photo, title, description)
- Optional business name and business info
- Jobs completed, jobs posted, member since
- **Separate ratings:** as a worker and as a customer, each with its own reviews tab
- New accounts show **"New"** instead of a rating
- No occupation or employer field

## 3. Categories

Twelve configurable categories (founder can rename, reorder, disable or add):
Moving and lifting · Furniture assembly · Everyday errands · Events · Technology · Photography · Creative work · Digital assistance · Organisation · Gaming and hobbies · Gardening · Other.

High-risk work (electrical, gas, roofing, childcare, medical, driving others, etc.) is excluded by the beta guidelines shown during posting and in the beta information.

## 4. Pricing and fees

All amounts are stored in **integer cents**. All values are configurable by the founder.

| Setting | Default |
|---|---|
| Booking fee (paid by customer) | **8%** of the agreed amount, minimum **€2.50** |
| Worker commission | **0%** |
| Minimum job payment | **€10** |
| Maximum job payment (beta) | €10,000 |

Fee rounding: `fee = max(round_half_up(amount × 8%), €2.50)`.

Example: €40 job → fee €3.20 → customer pays **€43.20** → worker receives **€40.00**.
€20 job → 8% = €1.60 → minimum applies → fee €2.50 → total €22.50.

Posting a job is free. The fee is shown during posting and at checkout. Fee changes apply to new checkouts only.

### ASAP completion bonus (optional, Beta 2.0)

- A customer can add a bonus to a **single-day ASAP job**, paid only if the worker **asks for completion** within a time limit from the booking (1, 2, 3, 4, 6 or 8 hours, never shorter than the estimated duration). Example: €30 + €10 if done within 3 hours (up to €40).
- Not allowed on **moving and lifting** jobs (no speed incentives on physically risky work), on scheduled or flexible jobs, or on multi-day jobs.
- At least €2; at most half the job payment and at most €100. If a worker offers a lower amount, the bonus must still be at most half of it.
- The **guaranteed payment** and the **conditional bonus** are always shown separately: prominently in job details, apply and checkout; discreetly ("+€10 bonus") on cards.
- Checkout secures both. The fee is calculated on payment + bonus (€30 + €10 → fee €3.20 → €43.20 secured).
- **Earned:** released together with the job payment. A slow confirmation by the customer never costs the worker the bonus.
- **Not earned:** the standard payment is unaffected. The bonus and its share of the fee are held for 48 hours, then refunded to the customer. The worker can dispute in those 48 hours, and the founder decides (pay or refund).
- Cancelling before the start refunds everything, the bonus included. In a general dispute, a refund includes the bonus; a settlement pays the bonus only if it was already earned.
- All of it is simulated.

## 5. Explore (find work)

- Header: lowercase wordmark **odd job.**, discreet **BETA** pill, notifications bell with unread dot.
- Search (title, description, category, locality).
- **Sort:** Closest first (default), Newest, Highest payment, Lowest payment, Shortest duration.
  - *Closest first*: in-person jobs ordered by distance from the chosen location, then a separate "Remote jobs" section ordered newest first. Without a location, in-person jobs are newest first and a hint invites the user to set a location.
- **Filters:** categories, payment range, duration, distance (2/5/10/20 km), locality, fixed or negotiable, in person or remote, ASAP only, scheduled date.
- **Location:** either "Use my current location" (asked once, foreground only, never stored on the server, never tracked) or choosing a locality manually (≈50 Malta and Gozo localities).
- **Job cards** show only: title, category, payment, fixed/negotiable, estimated duration and a discreet **ASAP** marker, a small "+€X bonus" when there is a completion bonus (plus a "Demo" marker on demo jobs).
- Scroll position, search, sort and filters are preserved when opening a job and coming back.
- Empty states for no jobs and no matches, with a "Clear search and filters" action.
- A person never sees their own jobs in Explore (they are in My jobs → Hiring).

## 6. Job details

Title, category, payment and pricing type, description, photos, estimated duration, when (ASAP / specific date and time / flexible, plus deadline for remote work), locality or "Remote", posted time, and the customer's summary (name, customer rating, jobs posted) with their recent reviews from workers.

- **Exact address** is shown only to the customer and to the booked worker **after a successful payment**. Everyone else sees only the locality.
- **Apply** is hidden/blocked for: own jobs, jobs already applied to (shows the application instead), jobs that are no longer open, and blocked users.
- Report listing / report user / block user.

## 7. Posting a job (five steps)

Progress indicator, Back and Continue, validation on each step, automatic draft saving (resume from My jobs or from the first step), close at any time.

1. **Job details** — title, category, description, up to 6 photos.
2. **Location** — In person (locality + exact address with a privacy note: the address is revealed only to the booked worker after payment) or Remote.
3. **Scheduling** — ASAP, specific date and time (07:00–21:00, 30-minute steps, within a year) or flexible; optional deadline for remote work; required estimated duration (presets or hours/minutes, minimum 15 minutes).
4. **Payment** — amount (minimum €10), **Fixed price** or **Negotiable**, with a live breakdown: worker receives, booking fee, you pay in total.
5. **Review and publish** — every section with Edit links; publishing is free.

Confirmation screen: "Your job is live" with "View applications".

**Editing a live job:** an open listing can be edited. A *material* change (title, description, category, price, pricing type, duration, schedule, deadline, locality, address) increases the listing's terms version; existing pending applications become **Outdated**, applicants are notified, and the customer cannot book an outdated application. Applicants must re-apply under the new terms.
**Withdrawing** an open listing closes it and notifies applicants.

## 8. Applying and offers

**Fixed price:** one tap — "Apply for €X". No message required.

**Negotiable:** choose either
- apply for the advertised amount (no message needed), or
- make an alternative offer (≥ €10) with a short explanation (required).

**Negotiation (private between the two people):**
- Customer: accept (book), decline, or counteroffer (different amount, optional note).
- Worker, after a counteroffer: accept, decline, or revise with an explanation.
- Full offer history is shown on the application.
- No counteroffers on fixed-price jobs.
- **No messaging before booking** — negotiation happens only through offers.
- The worker can withdraw a pending application.

## 9. Choosing a worker

- One unified **Applications** list per job, in the order received — no ranking, scoring or shortlisting.
- Each card: name, photo/initials, worker rating, jobs done, amount (and difference from the advertised price), note, status.
- Tap to see the full application and the worker's full profile; returning preserves the list position.
- **Book [name] for €X** → checkout.

## 10. Checkout (simulated payment)

Shows the job, selected worker, agreed job payment, booking fee, total, what the worker receives, and an explanation of payment protection:

> Your payment is secured when you book. It's released to the worker only when you confirm the job is complete — or automatically 48 hours after they request completion, unless you raise a dispute. This is all simulated in the beta and is not a regulated escrow service.

- "Confirm payment · €X" with a confirmation dialog.
- A **Simulate a failed payment** switch lets testers see a declined payment. A failed payment never books the job and can be retried.
- Checkout is idempotent: double-taps or retries never create two payments or two bookings.

**On success** (all in one step, or nothing):
booking created · payment recorded as succeeded (simulated) · worker payout recorded as *pending* · job marked **Booked** · application **Selected** · all other applicants marked **Unsuccessful** and notified · private conversation opened with a system message · exact address revealed to the worker · notifications sent to both.

If someone else was booked first, the payment fails safely ("You have not been charged").

## 11. Bookings and completion

Booking screen: status, other person (tap for profile), Message button, when, duration, address (in person), payment breakdown with payout status, reviews section, actions.

- **Customer:** **Job complete** (with confirmation) releases the simulated payment to the worker immediately.
- **Worker:** **Request completion**, optionally with a note and a deliverable (photo or file — for digital jobs). This starts a **48-hour countdown** (server timestamps). The customer is notified, reminded 24 hours before release, and can confirm sooner or raise a dispute.
- If nothing happens within 48 hours, the payment is **released automatically**.
- Payment can only ever be released once.

**Cancellation after booking:** either person can cancel with a reason (not while disputed). The customer receives a full simulated refund; the other person is notified; messaging becomes read-only; the address is hidden again.

**Before booking:** customers can edit or withdraw listings and decline applications; workers can withdraw applications.

## 12. Disputes

- Either person can raise a dispute on an active booking: reason (preset list), description, optional photo or file.
- A dispute **pauses** the automatic release.
- The founder resolves it in Admin: **refund the customer**, **release to the worker**, or **settlement** (split, with the worker's amount chosen), with a note shown to both people. Every decision is recorded in the audit log.

## 13. Reviews (double-blind)

- After completion, each person can leave **one** review (1–5 stars, optional text).
- Neither sees the other's review until **both** have submitted or **7 days** have passed since completion.
- Worker and customer ratings are averaged separately.

## 14. Messaging (Inbox)

- Opens only after a successful booking; one private conversation per booking; no group chats.
- Text, photos and files (10 MB max), timestamps, unread counts, system messages for booking events.
- Live updates in the shared beta (realtime with polling as a fallback).
- Becomes read-only after cancellation.

## 15. My jobs

- **Hiring:** drafts, open jobs (with application counts and "awaiting your response"), booked, awaiting completion, disputed, completed, cancelled/withdrawn.
- **Working:** applied, offer received, booked, completion requested, disputed, paid, unsuccessful, withdrawn, outdated.
- A discreet **Pending payments: €X** line in Working (simulated, payouts not yet released). There is no earnings dashboard.

## 16. Notifications

In-app notifications with unread counts and deep links for: new application, new offer, counteroffer, offer accepted, application declined/unsuccessful, payment confirmed, booked, new message (one per conversation while unread), completion requested, 24-hour reminder, payment released, dispute updates, cancellation, job updated, leave a review, review published, listing removed.
Per-category notification preferences are in Settings (stored on the device). Push notifications are not part of this beta.

## 17. Safety

Report a listing or a user (with a reason); block a user (hides each other's jobs and prevents applying). Reports appear in Admin. Basic rate limits on applications, messages and reports.

## 18. Settings

Account details, edit profile, notification preferences, beta testing tools, founder admin (founder only), About the beta, Privacy, Help and support, log out, delete account, and (demo mode only) erase all data on this device.

## 19. Demo system (mandatory for the beta)

So that a single tester can try everything:

- **Demo jobs:** every new tester automatically receives **3 demo jobs** from fictional customers (at least one fixed price, one negotiable and one ASAP; Maltese localities). Re-logging in never duplicates them.
- **Demo applicants:** every newly published job receives **3 simulated applicants** arriving after about 5, 12 and 20 seconds, labelled **Demo**.
  - Fixed price: all three apply at the advertised amount.
  - Negotiable: one accepts the advertised amount, one asks for more and one offers less, each with a relevant explanation.
- **Lifecycle:** demo users respond to counteroffers, accept or decline, book testers who apply to demo jobs, send a greeting and reply to messages, request completion (worker), confirm completion (customer) and leave reviews — using simple rules, no AI and no paid services.
- **Beta testing tools** (Settings): generate three new demo jobs, generate three more applicants for a job, simulate a failed payment (at checkout), simulate a completion request from a demo worker, skip the 48-hour countdown, skip the 7-day review window, reset my demo data.
- Demo tools only touch the tester's **own** demo data and bookings. Resetting never affects other testers or interactions between real testers.
- Demo people are fictional, with initials instead of photos and fictional addresses ("N, Demo Street, Locality").
- Demo users follow exactly the same business rules as real users (they act through the same server functions).

## 20. Founder admin

Overview (testers, jobs, applications, bookings, completed, open disputes, reports), testers list, all listings (remove or restore), bookings and **simulated** transactions — clearly labelled "simulated, not real revenue" — disputes with resolution actions, reports, fee settings, beta tools switch, categories, demo data counts.

## 21. Deliberately excluded from the beta

Real payments or payouts, Stripe, identity/email/SMS verification, verification badges, bank details, subscriptions, ads, live location tracking, earnings analytics, team jobs, shortlisting, applicant ranking, social feeds, group chats, favourites, multiple languages, AI features, cryptocurrency, push notifications.

The payment layer is isolated (simulated provider in the `payments` table and the `confirm_payment` function) so Stripe Connect can replace it later.
