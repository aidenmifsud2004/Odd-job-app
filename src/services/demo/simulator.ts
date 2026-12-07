/**
 * Rule-based demo simulator.
 *
 * Looks at the tester's interactions with fictional demo users and decides
 * what the demo user would do next (apply, negotiate, book, message, complete,
 * review). Every action goes through `backend.demoAct`, which applies exactly
 * the same business rules as a real user — and is scoped server-side so a
 * tester can only drive demo users within their own interactions.
 *
 * No AI service is used: responses are predictable and contextual.
 */
import { BONUS_WINDOWS, bonusAllowedFor, maxBonusCents } from '../../domain/bonus';
import { LOCALITIES } from '../../domain/localities';
import type { Backend, DemoJobSeed, DemoState } from '../backend/types';
import {
  ACCEPT_NOTES,
  CUSTOMER_GREETINGS,
  DEFAULT_REPLY,
  DEMO_CUSTOMERS,
  DEMO_JOB_TEMPLATES,
  DEMO_REPLIES,
  DEMO_WORKERS,
  REVIEW_LINES_FOR_CUSTOMER,
  REVIEW_LINES_FOR_WORKER,
  WORKER_GREETINGS,
  type DemoJobTemplate,
} from './content';

/** Timings in seconds. Kept short so a tester sees the lifecycle quickly. */
export const DEMO_TIMING = {
  applicantDelays: [5, 12, 20],
  workerRespondsToCounter: 8,
  customerResponds: 8,
  greeting: 4,
  reply: 6,
  /** A demo worker offers to start this long after booking (if the tester hasn't already). */
  workerRequestsStartAfter: 45,
  /** A demo person confirms a start request this quickly. */
  confirmStart: 6,
  /** A demo worker asks for completion this long after the job started. */
  workerRequestsCompletionAfter: 180,
  /** Simulated review-dispute decisions: under review, then decided. */
  reviewDisputeUnderReview: 20,
  reviewDisputeDecision: 45,
  customerConfirmsCompletion: 10,
  review: 8,
};

const pick = <T,>(arr: T[], seed = Math.random()) => arr[Math.floor(seed * arr.length) % arr.length];
const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};
const roundTo50c = (cents: number) => Math.round(cents / 50) * 50;
const roundUpTo5 = (cents: number) => Math.ceil(cents / 500) * 500;
const since = (now: string, iso: string | null) => (iso ? (Date.parse(now) - Date.parse(iso)) / 1000 : -Infinity);

function templateFor(title: string, categoryId: string): DemoJobTemplate | undefined {
  return DEMO_JOB_TEMPLATES.find((t) => t.title === title) ?? DEMO_JOB_TEMPLATES.find((t) => t.categoryId === categoryId);
}

const GENERIC_HIGHER = 'I have done this kind of job many times and can bring everything needed.';
const GENERIC_LOWER = 'I live nearby and can fit it in easily, so I can do it for a little less.';

// ─────────────────────────── Demo job generation ───────────────────────────

/** Bundled demo photo address, resolved by SmartImage to assets/stock/<name>.jpg. */
export const demoStockUri = (name: string) => `demo://stock/${name}`;

/**
 * Builds three varied demo jobs: at least one fixed, one negotiable and one ASAP.
 * Titles in `excludeTitles` (e.g. demo jobs already on screen) are avoided where
 * possible so each refresh brings something new.
 */
export function buildDemoJobSeeds(now = new Date(), rand = Math.random, excludeTitles: string[] = []): DemoJobSeed[] {
  const randomised = [...DEMO_JOB_TEMPLATES].sort(() => rand() - 0.5);
  const fresh = randomised.filter((t) => !excludeTitles.includes(t.title));
  // Fresh titles first; seen ones only as a fallback.
  const shuffled = [...fresh, ...randomised.filter((t) => excludeTitles.includes(t.title))];
  const chosen: DemoJobTemplate[] = [];
  const take = (pred: (t: DemoJobTemplate) => boolean) => {
    const t = shuffled.find((x) => pred(x) && !chosen.includes(x) && !chosen.some((c) => c.categoryId === x.categoryId));
    if (t) chosen.push(t);
  };
  take((t) => t.schedule === 'asap');
  take((t) => t.pricing === 'fixed');
  take((t) => t.pricing === 'negotiable');
  while (chosen.length < 3) take(() => true);
  // Guarantee the mix even if the ASAP pick covered one of the other rules.
  if (!chosen.some((t) => t.pricing === 'fixed')) chosen[2] = shuffled.find((t) => t.pricing === 'fixed' && !chosen.includes(t))!;
  if (!chosen.some((t) => t.pricing === 'negotiable')) chosen[2] = shuffled.find((t) => t.pricing === 'negotiable' && !chosen.includes(t))!;

  const customers = [...DEMO_CUSTOMERS].sort(() => rand() - 0.5);
  const malta = LOCALITIES.filter((l) => l.island === 'Malta');
  return chosen.map((t, i) => {
    // Base price from the template, nudged by -€2.50 / €0 / +€2.50 / +€5 so pay varies between refreshes.
    const nudge = [-250, 0, 250, 500][Math.floor(rand() * 4) % 4];
    const price = Math.max(1000, pick(t.priceEuros, rand()) * 100 + nudge);
    const locality = pick(malta, rand()).name;
    let scheduledAt: string | null = null;
    let deadline: string | null = null;
    if (t.schedule === 'scheduled') {
      const d = new Date(now);
      d.setDate(d.getDate() + 2 + i);
      d.setHours([10, 14, 17][i % 3], i % 2 ? 30 : 0, 0, 0);
      scheduledAt = d.toISOString();
    }
    if (t.mode === 'remote') {
      const d = new Date(now);
      d.setDate(d.getDate() + 5);
      d.setHours(18, 0, 0, 0);
      deadline = d.toISOString();
    }
    // Some ASAP demo jobs carry a speed bonus (never on moving and lifting).
    let bonusCents: number | null = null;
    let bonusWindowMinutes: number | null = null;
    if (bonusAllowedFor({ scheduleType: t.schedule, categoryId: t.categoryId }) && rand() < 0.6) {
      const b = Math.min(maxBonusCents(price), Math.max(500, Math.ceil((price * 0.25) / 500) * 500));
      const w = BONUS_WINDOWS.find((m) => m >= Math.max(180, t.durationMinutes));
      if (b >= 500 && w) {
        bonusCents = b;
        bonusWindowMinutes = w;
      }
    }
    return {
      bonusCents,
      bonusWindowMinutes,
      title: t.title,
      categoryId: t.categoryId,
      description: t.description,
      priceCents: price,
      pricing: t.pricing,
      durationMinutes: t.durationMinutes,
      mode: t.mode,
      locality: t.mode === 'remote' ? null : locality,
      // Clearly fictional demo address.
      address: t.mode === 'remote' ? null : `${10 + Math.floor(rand() * 80)}, Demo Street, ${locality}`,
      scheduleType: t.schedule,
      scheduledAt,
      deadline,
      customerId: customers[i % customers.length].id,
      photos: [demoStockUri(t.photo)],
    };
  });
}

// ─────────────────────────── Simulated applicants ───────────────────────────

/** Decide the next simulated application for a job. k = 0,1,2 within the current batch. */
export function buildDemoApplication(
  job: DemoState['myOpenJobs'][number],
  k: number,
): { workerId: string; amountCents: number | null; message: string | null } | null {
  const fits = DEMO_WORKERS.filter((w) => !job.demoApplicantIds.includes(w.id));
  if (!fits.length) return null;
  const ranked = [...fits].sort((a, b) => {
    const fa = a.workerCategories.includes(job.categoryId) ? 0 : 1;
    const fb = b.workerCategories.includes(job.categoryId) ? 0 : 1;
    return fa - fb || (hash(job.id + a.id) % 7) - (hash(job.id + b.id) % 7);
  });
  const worker = ranked[0];
  const t = templateFor(job.title, job.categoryId);
  if (job.pricing === 'fixed' || k % 3 === 0) {
    return { workerId: worker.id, amountCents: null, message: job.pricing === 'fixed' ? null : pick(ACCEPT_NOTES, (hash(worker.id) % 100) / 100) };
  }
  if (k % 3 === 1) {
    const higher = Math.max(roundUpTo5(Math.round(job.priceCents * 1.2)), job.priceCents + 500);
    return { workerId: worker.id, amountCents: higher, message: t?.higherReason ?? GENERIC_HIGHER };
  }
  const lower = Math.max(1000, roundTo50c(Math.round(job.priceCents * 0.85)));
  if (lower === job.priceCents) return { workerId: worker.id, amountCents: null, message: pick(ACCEPT_NOTES) };
  return { workerId: worker.id, amountCents: lower, message: t?.lowerReason ?? GENERIC_LOWER };
}

// ─────────────────────────── Messaging ───────────────────────────

export function demoReply(body: string | null): string {
  if (!body) return 'Thanks for sending that over!';
  return DEMO_REPLIES.find((r) => r.match.test(body.trim()))?.reply ?? DEFAULT_REPLY;
}

// ─────────────────────────── The step function ───────────────────────────

let running = false;

/**
 * Runs one simulation pass. Safe to call repeatedly (e.g. every few seconds):
 * each rule is idempotent and every action is re-validated by the backend.
 * Returns the number of actions taken.
 */
export async function runDemoStep(backend: Backend, myId: string): Promise<number> {
  if (running) return 0;
  running = true;
  let actions = 0;
  const act = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      actions++;
    } catch (e) {
      // Rules may legitimately refuse (e.g. state changed in the meantime). Ignore.
      if (typeof __DEV__ !== 'undefined' && __DEV__) console.log('[demo] skipped:', (e as Error).message);
    }
  };
  try {
    const st = await backend.demoState();
    const now = st.now;

    // 1. Three demo jobs for every new tester (only once per account, or after a reset).
    if (!st.demoJobsSeeded) await act(() => backend.demoSeedJobs(buildDemoJobSeeds(new Date(now))));

    // 2. Simulated applicants for the tester's own open jobs.
    for (const job of st.myOpenJobs) {
      const remaining = job.demoApplicantsWanted - job.demoApplicantIds.length;
      if (remaining <= 0 || !job.demoRequestedAt) continue;
      const k = Math.max(0, Math.min(2, 3 - remaining));
      if (since(now, job.demoRequestedAt) < DEMO_TIMING.applicantDelays[k]) continue;
      const plan = buildDemoApplication(job, k);
      if (!plan) continue;
      await act(() => backend.demoAct(plan.workerId, { type: 'apply', jobId: job.id, amountCents: plan.amountCents, message: plan.message }));
    }

    // 3. Negotiations.
    for (const a of st.applications) {
      if (a.demoRole === 'worker' && a.status === 'countered' && a.awaiting === 'worker' && since(now, a.updatedAt) >= DEMO_TIMING.workerRespondsToCounter) {
        // Accept reasonable counteroffers; otherwise meet in the middle once or twice.
        if (a.amountCents >= Math.round(a.jobPriceCents * 0.9) || a.offerCount >= 4) {
          await act(() => backend.demoAct(a.demoUserId, { type: 'accept_counter', applicationId: a.id }));
        } else {
          const middle = Math.max(1000, roundTo50c((a.amountCents + a.jobPriceCents) / 2));
          await act(() =>
            backend.demoAct(a.demoUserId, { type: 'counter', applicationId: a.id, amountCents: middle, message: 'That’s a little low for me — could we meet in the middle?' }),
          );
        }
      }
      if (a.demoRole === 'customer' && a.status === 'pending' && a.awaiting === 'customer' && since(now, a.updatedAt) >= DEMO_TIMING.customerResponds) {
        if (a.amountCents <= Math.round(a.jobPriceCents * 1.25)) {
          await act(() => backend.demoAct(a.demoUserId, { type: 'select_and_pay', applicationId: a.id }));
        } else if (a.offerCount < 3) {
          const counter = Math.max(1000, roundTo50c(a.jobPriceCents * 1.1));
          await act(() =>
            backend.demoAct(a.demoUserId, { type: 'counter', applicationId: a.id, amountCents: counter, message: 'That’s a bit above my budget — could you do this amount?' }),
          );
        } else {
          await act(() => backend.demoAct(a.demoUserId, { type: 'decline_application', applicationId: a.id }));
        }
      }
    }

    // 4. Bookings: greetings, replies, completion, reviews.
    for (const b of st.bookings) {
      const active = b.status === 'confirmed' || b.status === 'in_progress' || b.status === 'completion_requested' || b.status === 'completed' || b.status === 'disputed';
      if (b.conversationId && active) {
        if (b.demoMessageCount === 0 && since(now, b.createdAt) >= DEMO_TIMING.greeting) {
          const text = b.demoRole === 'worker' ? pick(WORKER_GREETINGS, (hash(b.id) % 100) / 100) : pick(CUSTOMER_GREETINGS, (hash(b.id) % 100) / 100);
          await act(() => backend.demoAct(b.demoUserId, { type: 'send_message', conversationId: b.conversationId!, body: text }));
          continue;
        }
        if (b.lastMessageFromCaller && b.lastMessageSenderId === myId && since(now, b.lastMessageAt) >= DEMO_TIMING.reply) {
          await act(() => backend.demoAct(b.demoUserId, { type: 'send_message', conversationId: b.conversationId!, body: demoReply(b.lastMessageFromCaller!.body) }));
        }
      }
      if (b.status === 'confirmed') {
        if (b.startRequestedBy === myId && since(now, b.startRequestedAt) >= DEMO_TIMING.confirmStart) {
          await act(() => backend.demoAct(b.demoUserId, { type: 'confirm_start', bookingId: b.id }));
        } else if (b.demoRole === 'worker' && !b.startRequestedBy && since(now, b.createdAt) >= DEMO_TIMING.workerRequestsStartAfter) {
          await act(() => backend.demoAct(b.demoUserId, { type: 'request_start', bookingId: b.id }));
        }
      }
      if (b.demoRole === 'worker' && b.status === 'in_progress' && since(now, b.startedAt) >= DEMO_TIMING.workerRequestsCompletionAfter) {
        await act(() => backend.demoAct(b.demoUserId, { type: 'request_completion', bookingId: b.id, note: 'All done! Please have a look and confirm when you’re happy.' }));
      }
      if (b.demoRole === 'customer' && b.status === 'completion_requested' && since(now, b.completionRequestedAt) >= DEMO_TIMING.customerConfirmsCompletion) {
        await act(() => backend.demoAct(b.demoUserId, { type: 'complete', bookingId: b.id }));
      }
      if (b.status === 'completed' && !b.demoReviewed && since(now, b.completedAt) >= DEMO_TIMING.review) {
        const lines = b.demoRole === 'customer' ? REVIEW_LINES_FOR_WORKER : REVIEW_LINES_FOR_CUSTOMER;
        await act(() =>
          backend.demoAct(b.demoUserId, { type: 'review', bookingId: b.id, rating: hash(b.id) % 4 === 0 ? 4 : 5, body: pick(lines, (hash(b.id) % 100) / 100) }),
        );
      }
    }

    // 5. Simulated decisions on the tester's disputes about reviews written by demo people.
    for (const d of st.reviewDisputes ?? []) {
      if ((d.status === 'submitted' && since(now, d.updatedAt) >= DEMO_TIMING.reviewDisputeUnderReview) || (d.status === 'under_review' && since(now, d.updatedAt) >= DEMO_TIMING.reviewDisputeDecision)) {
        await act(() => backend.demoAct(d.reviewerId, { type: 'progress_review_dispute', disputeId: d.id }));
      }
    }
  } finally {
    running = false;
  }
  return actions;
}

/** Beta control: make the demo worker on a booking request completion now. */
export async function simulateCompletionRequest(backend: Backend, bookingId: string) {
  const st = await backend.demoState();
  const b = st.bookings.find((x) => x.id === bookingId);
  if (!b || b.demoRole !== 'worker') throw new Error('OJ:This booking does not have a demo worker. If you are the worker, use “Request completion”.');
  if (b.status === 'confirmed') {
    // The job has to be started first. If the tester already tapped “Start job”, the demo worker confirms it now.
    if (b.startRequestedBy && b.startRequestedBy !== b.demoUserId) await backend.demoAct(b.demoUserId, { type: 'confirm_start', bookingId });
    else throw new Error('OJ:Start the job first: tap “Start job”, then try again.');
  }
  await backend.demoAct(b.demoUserId, { type: 'request_completion', bookingId, note: 'All done! Please have a look and confirm when you’re happy.' });
}

declare const __DEV__: boolean;
