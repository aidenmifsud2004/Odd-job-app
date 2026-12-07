/**
 * End-to-end business-rule test for the local engine and the demo simulator.
 * Run with: npm run test:engine
 *
 * Uses a fake clock so 48-hour and 7-day windows can be tested instantly.
 */
import { LocalEngine, emptyDB } from '../src/services/backend/local/engine';
import { runDemoStep, buildDemoJobSeeds } from '../src/services/demo/simulator';
import { bookingFeeCents, priceBreakdown, DEFAULT_SETTINGS, parseEuroInput } from '../src/domain/pricing';
import type { Backend } from '../src/services/backend/types';

let now = new Date('2026-12-07T09:00:00Z').getTime();
const clock = () => new Date(now);
const advance = (seconds: number) => (now += seconds * 1000);

const e = new LocalEngine(emptyDB(), { clock });
let passed = 0;
function ok(cond: unknown, label: string) {
  if (!cond) {
    console.error('✗ FAIL:', label);
    process.exitCode = 1;
    throw new Error(label);
  }
  passed++;
  console.log('✓', label);
}
function throws(fn: () => unknown, label: string, match?: RegExp) {
  try {
    fn();
  } catch (err) {
    if (match && !match.test((err as Error).message)) {
      console.error('  message was:', (err as Error).message);
      return ok(false, label);
    }
    return ok(true, label);
  }
  ok(false, label + ' (did not throw)');
}

/** Minimal Backend adapter for the simulator, acting as `uid`. */
const simBackend = (uid: string) =>
  ({
    demoState: async () => e.demoState(uid),
    demoSeedJobs: async (s: Parameters<Backend['demoSeedJobs']>[0]) => e.demoSeedJobs(uid, s),
    demoAct: async (actor: string, a: Parameters<Backend['demoAct']>[1]) => e.demoAct(uid, actor, a),
  }) as unknown as Backend;
const sim = async (uid: string, seconds = 0) => {
  advance(seconds);
  return runDemoStep(simBackend(uid), uid);
};

const draft = (over: Partial<Parameters<LocalEngine['saveDraft']>[1]> = {}) => ({
  title: 'Assemble an IKEA wardrobe',
  categoryId: 'assembly',
  description: 'Two-door wardrobe, all parts here. Need it built and fixed to the wall.',
  photos: [],
  mode: 'in_person' as const,
  locality: 'Sliema',
  address: '5, Demo Street, Sliema',
  scheduleType: 'asap' as const,
  scheduledAt: null,
  deadline: null,
  durationMinutes: 90,
  priceCents: 4000,
  pricing: 'negotiable' as const,
  step: 5,
  ...over,
});

async function main() {
  // ── Pricing
  ok(bookingFeeCents(4000, DEFAULT_SETTINGS) === 320, 'fee on €40 is €3.20');
  ok(bookingFeeCents(2000, DEFAULT_SETTINGS) === 250, 'minimum fee €2.50 applies on €20');
  ok(bookingFeeCents(3125, DEFAULT_SETTINGS) === 250, 'fee on €31.25 = max(€2.50, €2.50)');
  ok(bookingFeeCents(10001, DEFAULT_SETTINGS) === 800, 'fee rounds to nearest cent');
  const pb = priceBreakdown(4000, DEFAULT_SETTINGS);
  ok(pb.totalCents === 4320 && pb.workerReceivesCents === 4000 && pb.platformReceivesCents === 320, 'breakdown for €40');
  ok(parseEuroInput('40,50') === 4050 && parseEuroInput('€12') === 1200 && parseEuroInput('abc') === null, 'euro input parsing');

  // ── Accounts
  const A = e.signUp('Alice Tester', 'alice@example.com', 'password1').userId;
  const B = e.signUp('Ben Tester', 'ben@example.com', 'password2').userId;
  const C = e.signUp('Cara Outsider', 'cara@example.com', 'password3').userId;
  throws(() => e.signUp('Dup', 'ALICE@example.com', 'password1'), 'duplicate email rejected');
  throws(() => e.signIn('alice@example.com', 'wrong'), 'wrong password rejected');
  ok(e.signIn('alice@example.com', 'password1').userId === A, 'login works');
  ok(e.profile(A).isAdmin && !e.profile(B).isAdmin, 'first local account is founder admin');
  e.updateProfile(A, { bio: 'Hello', skills: ['Lifting', 'Painting'], locality: 'Sliema' });
  ok(e.getMyProfile(A).skills.length === 2, 'profile edit persists');

  // ── Demo jobs for a new tester
  await sim(A);
  const demoJobsA = e.listMarketplace(A).filter((j) => j.isDemo);
  ok(demoJobsA.length === 3, 'new tester receives exactly 3 demo jobs');
  ok(demoJobsA.some((j) => j.pricing === 'fixed') && demoJobsA.some((j) => j.pricing === 'negotiable') && demoJobsA.some((j) => j.scheduleType === 'asap'), 'demo jobs include fixed, negotiable and ASAP');
  await sim(A);
  ok(e.listMarketplace(A).filter((j) => j.isDemo).length === 3, 'demo jobs are not duplicated on later passes');
  ok(e.listMarketplace(B).filter((j) => j.isDemo).length === 0, 'other testers do not see Alice’s demo jobs');
  for (let i = 0; i < 20; i++) {
    const s = buildDemoJobSeeds(new Date(now));
    if (!(s.some((j) => j.pricing === 'fixed') && s.some((j) => j.pricing === 'negotiable') && s.some((j) => j.scheduleType === 'asap')))
      ok(false, 'seed variety rule');
    if (new Set(s.map((j) => j.title)).size !== 3) ok(false, 'seed titles unique');
  }
  ok(true, 'demo seed variety holds across 20 random generations');

  // ── Posting
  const badId = e.saveDraft(A, draft({ priceCents: 900 }));
  throws(() => e.publishDraft(A, badId), '€10 minimum enforced', /minimum/);
  e.deleteDraft(A, badId);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ scheduleType: 'scheduled', scheduledAt: new Date(now - 86400000).toISOString() }))), 'past date rejected', /future/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ durationMinutes: -30 }))), 'negative duration rejected', /duration/);
  const partial = e.saveDraft(A, { ...draft(), title: 'Half', priceCents: null, step: 2 });
  ok(e.listDrafts(A).some((d) => d.id === partial && d.step === 2), 'draft saved and resumable at its step');
  ok(e.getDraft(A, partial).title === 'Half', 'draft content restored');
  throws(() => e.getDraft(B, partial), 'others cannot read my draft');
  for (const d of e.listDrafts(A)) e.deleteDraft(A, d.id);

  const job1 = e.publishDraft(A, e.saveDraft(A, draft()));
  const remoteJob = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Design a poster', categoryId: 'creative', mode: 'remote', locality: null, address: '', pricing: 'fixed', priceCents: 2500, scheduleType: 'flexible' })));
  ok(e.getJob(A, remoteJob).locality === null && e.getJob(A, remoteJob).address === null, 'remote job stores no address');
  ok(e.listMarketplace(B).some((j) => j.id === job1), 'Ben sees Alice’s job in the marketplace');
  ok(!e.listMarketplace(A).some((j) => j.id === job1), 'own jobs are not shown in my Explore');
  ok(e.getJob(B, job1).address === null, 'exact address hidden from applicants');

  // ── Simulated applicants
  await sim(A, 6);
  ok(e.listApplicants(A, job1).length === 1, 'first demo applicant after a short delay');
  await sim(A, 8);
  await sim(A, 10);
  const demoApps = e.listApplicants(A, job1);
  ok(demoApps.length === 3 && demoApps.every((x) => x.worker.isDemo), 'three simulated applicants on a new job');
  ok(demoApps.some((x) => !x.isAlternativeOffer) && demoApps.some((x) => x.amountCents > 4000) && demoApps.some((x) => x.amountCents < 4000), 'negotiable job: one accepts, one higher, one lower');
  ok(demoApps.filter((x) => x.isAlternativeOffer).every((x) => (x.message ?? '').length > 5 && x.amountCents >= 1000), 'alternative offers have explanations and respect €10 minimum');
  await sim(A, 30);
  ok(e.listApplicants(A, remoteJob).every((x) => !x.isAlternativeOffer && x.amountCents === 2500) && e.listApplicants(A, remoteJob).length === 3, 'fixed job: all demo applicants apply at the advertised amount');

  // ── Real applications
  throws(() => e.applyToJob(A, { jobId: job1, amountCents: null, message: null, termsVersion: 1 }), 'cannot apply to own job', /own job/);
  throws(() => e.applyToJob(B, { jobId: job1, amountCents: 5000, message: null, termsVersion: 1 }), 'alternative offer needs explanation', /explanation/);
  throws(() => e.applyToJob(B, { jobId: job1, amountCents: 900, message: 'cheap cheap', termsVersion: 1 }), 'offer below €10 rejected');
  throws(() => e.applyToJob(B, { jobId: remoteJob, amountCents: 3000, message: 'more please', termsVersion: 1 }), 'fixed job rejects alternative amounts', /fixed-price/);
  const appB = e.applyToJob(B, { jobId: job1, amountCents: 5000, message: 'I can bring my own tools.', termsVersion: 1 });
  throws(() => e.applyToJob(B, { jobId: job1, amountCents: null, message: null, termsVersion: 1 }), 'duplicate active application blocked', /already applied/);
  throws(() => e.getApplication(C, appB), 'outsider cannot read offers', /access/);
  ok(e.listApplicants(A, job1).length === 4, 'real and simulated applicants share one list');
  throws(() => e.listApplicants(B, job1), 'applicants cannot see competing applications');

  // ── Negotiation
  throws(() => e.acceptCounteroffer(B, appB), 'no counteroffer to accept yet');
  e.makeOffer(A, appB, 4500, 'Could you do €45?');
  ok(e.getApplication(B, appB).status === 'countered', 'customer counteroffer recorded');
  throws(() => e.startCheckout(A, appB, 'k0'), 'cannot book while waiting for the worker');
  e.makeOffer(B, appB, 4800, 'Meet in the middle at €48?');
  e.makeOffer(A, appB, 4500, 'Final offer €45');
  e.acceptCounteroffer(B, appB);
  const det = e.getApplication(A, appB);
  ok(det.amountCents === 4500 && det.awaiting === 'customer' && det.offers.length === 5, 'offer history kept and agreed amount recorded');

  // ── Checkout
  const p1 = e.startCheckout(A, appB, 'key-1');
  ok(p1.feeCents === 360 && p1.totalCents === 4860, 'checkout: €45 + €3.60 fee = €48.60');
  ok(e.startCheckout(A, appB, 'key-1').id === p1.id, 'checkout is idempotent per key');
  const failed = e.confirmPayment(A, p1.id, 'fail');
  ok(failed.status === 'failed' && e.getJob(A, job1).status === 'open', 'failed payment leaves the job open');
  throws(() => e.confirmPayment(A, p1.id, 'succeed'), 'failed payment cannot be re-used');
  const p2 = e.startCheckout(A, appB, 'key-2');
  const demoApp = e.listApplicants(A, job1).find((x) => x.worker.isDemo)!;
  const p3 = e.startCheckout(A, demoApp.id, 'key-3'); // abandoned/competing checkout
  const r2 = e.confirmPayment(A, p2.id, 'succeed');
  ok(!!r2.bookingId && e.getJob(A, job1).status === 'booked', 'successful payment books the job');
  ok(e.confirmPayment(A, p2.id, 'succeed').bookingId === r2.bookingId, 'repeated confirmation is idempotent (no double charge)');
  throws(() => e.confirmPayment(A, p3.id, 'succeed'), 'a second applicant cannot be booked for the same job', /already been booked/);
  ok(e.listApplicants(A, job1).filter((x) => x.id !== appB).every((x) => ['unsuccessful', 'declined', 'withdrawn'].includes(x.status)), 'other applicants marked unsuccessful');
  ok(!e.listMarketplace(B).some((j) => j.id === job1), 'booked job removed from marketplace');
  const bk = r2.bookingId!;
  ok(e.getBooking(B, bk).address === '5, Demo Street, Sliema', 'exact address revealed to the booked worker');
  throws(() => e.getBooking(C, bk), 'outsider cannot view booking');
  throws(() => e.getJob(C, job1), 'outsider cannot view booked job');
  ok(e.listWorking(B).find((w) => w.application.id === appB)?.payout?.status === 'pending', 'worker sees secured (pending) payout');

  // ── Messaging
  const conv = e.getBooking(A, bk).conversationId!;
  e.sendMessage(B, conv, { body: 'Hi Alice, see you soon!', attachmentUrl: null, attachmentName: null, attachmentType: null });
  ok(e.unreadCounts(A).messages === 1, 'unread indicator for new message');
  e.markConversationRead(A, conv);
  ok(e.unreadCounts(A).messages === 0, 'reading clears unread');
  throws(() => e.getConversation(C, conv), 'outsider cannot read conversation');
  throws(() => e.sendMessage(C, conv, { body: 'hi', attachmentUrl: null, attachmentName: null, attachmentType: null }), 'outsider cannot post to conversation');
  ok(e.listConversations(B).length === 1 && e.listConversations(C).length === 0, 'inbox only lists own conversations');

  // ── Completion safeguard (48h)
  throws(() => e.requestCompletion(A, bk, null, null), 'customer cannot request completion as worker');
  throws(() => e.requestCompletion(B, bk, 'All done', null), 'completion needs the job to be started first', /Start the job first/);
  e.requestStart(B, bk);
  e.confirmStart(A, bk);
  e.requestCompletion(B, bk, 'All done', null);
  advance(47 * 3600);
  e.tick();
  ok(e.getBooking(A, bk).status === 'completion_requested', 'not released before 48 hours');
  ok(e.listNotifications(A).some((n) => n.type === 'completion_reminder'), 'countdown reminder sent');
  advance(3600 + 5);
  e.tick();
  ok(e.getBooking(A, bk).status === 'completed' && e.getBooking(A, bk).payout?.status === 'released', 'auto-released after 48 hours');
  throws(() => e.completeJob(A, bk), 'cannot release twice', /already complete/);
  ok(e.listWorking(B).find((w) => w.application.id === appB)?.payout?.releasedCents === 4500, 'worker received €45.00');

  // ── Double-blind reviews
  throws(() => e.submitReview(C, bk, 5, 'x'), 'outsider cannot review');
  e.submitReview(A, bk, 5, 'Excellent work');
  ok(e.getBooking(B, bk).review.theirReview === null && e.getBooking(B, bk).review.theirSubmitted, 'review hidden until both submit');
  ok(e.getProfileDetails(C, B).stats.workerRating.count === 0, 'hidden review not counted in rating');
  throws(() => e.submitReview(A, bk, 4, 'again'), 'only one review per participant', /already reviewed/);
  e.submitReview(B, bk, 4, 'Friendly customer');
  ok(e.getBooking(B, bk).review.theirReview?.rating === 5, 'both reviews published once both submit');
  const pB = e.getProfileDetails(C, B).stats;
  const pA = e.getProfileDetails(C, A).stats;
  ok(pB.workerRating.average === 5 && pB.customerRating.count === 0 && pA.customerRating.average === 4 && pA.workerRating.count === 0, 'worker and customer ratings kept separate');

  // ── Worker journey with a simulated customer (fixed price)
  const fixedDemo = e.listMarketplace(A).find((j) => j.isDemo && j.pricing === 'fixed')!;
  const myApp = e.applyToJob(A, { jobId: fixedDemo.id, amountCents: null, message: null, termsVersion: 1 });
  await sim(A, 9);
  const booked = e.listWorking(A).find((w) => w.application.id === myApp)!;
  ok(booked.application.status === 'selected' && booked.booking?.status === 'confirmed', 'simulated customer selects and pays for the tester');
  await sim(A, 5);
  const convW = e.getBooking(A, booked.booking!.id).conversationId!;
  ok(e.getConversation(A, convW).messages.some((m) => m.senderId === fixedDemo.customerId), 'simulated customer sends a message');
  e.sendMessage(A, convW, { body: 'Is there parking?', attachmentUrl: null, attachmentName: null, attachmentType: null });
  await sim(A, 7);
  ok(/street/i.test(e.getConversation(A, convW).messages.at(-1)?.body ?? ''), 'simulated customer replies in context');
  e.requestStart(A, booked.booking!.id);
  await sim(A, 7);
  ok(e.getBooking(A, booked.booking!.id).status === 'in_progress', 'simulated customer confirms the start');
  e.requestCompletion(A, booked.booking!.id, null, null);
  await sim(A, 11);
  ok(e.getBooking(A, booked.booking!.id).status === 'completed', 'simulated customer confirms completion and releases payment');
  await sim(A, 9);
  ok(e.getBooking(A, booked.booking!.id).review.theirSubmitted, 'simulated customer leaves a review');

  // ── Negotiation with a simulated customer
  const negDemo = e.listMarketplace(A).find((j) => j.isDemo && j.pricing === 'negotiable' && j.status === 'open')!;
  const highOffer = Math.round(negDemo.priceCents * 1.6);
  const negApp = e.applyToJob(A, { jobId: negDemo.id, amountCents: highOffer, message: 'I will bring extra equipment.', termsVersion: 1 });
  await sim(A, 9);
  const countered = e.getApplication(A, negApp);
  ok(countered.status === 'countered' && countered.amountCents < highOffer, 'simulated customer counters a high offer');
  e.acceptCounteroffer(A, negApp);
  await sim(A, 9);
  ok(e.getApplication(A, negApp).status === 'selected', 'simulated customer books after counteroffer accepted');

  // ── Simulated worker negotiates and gets booked + paid + reviews
  const job2 = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Help move boxes', categoryId: 'moving', priceCents: 3000 })));
  await sim(A, 6);
  await sim(A, 8);
  await sim(A, 10);
  const higher = e.listApplicants(A, job2).find((x) => x.amountCents > 3000)!;
  e.makeOffer(A, higher.id, 2000, 'Could you do €20?');
  await sim(A, 9);
  ok(e.getApplication(A, higher.id).status === 'pending' && e.getApplication(A, higher.id).amountCents === 2500, 'simulated worker meets in the middle on a low counteroffer');
  const pay = e.startCheckout(A, higher.id, 'k-demo');
  ok(pay.feeCents === 250, 'minimum fee €2.50 on a €25 job');
  const bkDemo = e.confirmPayment(A, pay.id, 'succeed').bookingId!;
  await sim(A, 5);
  ok(e.getConversation(A, e.getBooking(A, bkDemo).conversationId!).messages.some((m) => m.senderId === higher.workerId), 'simulated worker messages after booking');
  await sim(A, 45);
  ok(e.getBooking(A, bkDemo).startRequestedBy === higher.workerId, 'simulated worker asks to start');
  e.confirmStart(A, bkDemo);
  await sim(A, 200);
  ok(e.getBooking(A, bkDemo).status === 'completion_requested', 'simulated worker requests completion');
  e.completeJob(A, bkDemo);
  await sim(A, 9);
  ok(e.getBooking(A, bkDemo).review.theirSubmitted && e.getBooking(A, bkDemo).payout?.status === 'released', 'simulated worker paid and reviews');

  // ── Disputes pause release
  const job3 = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Paint a fence', categoryId: 'other', priceCents: 6000, pricing: 'fixed' })));
  const app3 = e.applyToJob(B, { jobId: job3, amountCents: null, message: null, termsVersion: 1 });
  const bk3 = e.confirmPayment(A, e.startCheckout(A, app3, 'k3').id, 'succeed').bookingId!;
  e.requestStart(B, bk3);
  e.confirmStart(A, bk3);
  e.requestCompletion(B, bk3, null, null);
  e.raiseDispute(A, bk3, { reason: 'Work not finished', description: 'Half the fence left', attachmentUrl: null });
  advance(49 * 3600);
  e.tick();
  ok(e.getBooking(A, bk3).status === 'disputed' && e.getBooking(A, bk3).payout?.status === 'pending', 'dispute pauses automatic release');
  throws(() => e.completeJob(A, bk3), 'cannot complete while disputed');
  throws(() => e.adminResolveDispute(B, e.getBooking(A, bk3).dispute!.id, 'refund', null, 'x'), 'only admin resolves disputes');
  e.adminResolveDispute(A, e.getBooking(A, bk3).dispute!.id, 'settlement', 3000, 'Half done, split 50/50');
  const settled = e.getBooking(B, bk3);
  ok(settled.payout?.status === 'split' && settled.payout.releasedCents === 3000 && settled.payout.refundedCents === 3000, 'settlement splits funds without double payment');

  // ── 7-day review window with one review
  e.submitReview(B, bk3, 3, 'Disagreement but fair outcome');
  ok(e.getBooking(A, bk3).review.theirReview === null, 'single review hidden during window');
  advance(7 * 86400 + 10);
  e.tick();
  ok(e.getBooking(A, bk3).review.theirReview?.rating === 3, 'single review published after 7 days');
  throws(() => e.submitReview(A, bk3, 5, 'late'), 'review window closes after 7 days', /closed/);

  // ── Cancellation & refund
  const job4 = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Tidy the shed', categoryId: 'organisation', pricing: 'fixed' })));
  const app4 = e.applyToJob(B, { jobId: job4, amountCents: null, message: null, termsVersion: 1 });
  const bk4 = e.confirmPayment(A, e.startCheckout(A, app4, 'k4').id, 'succeed').bookingId!;
  e.cancelBooking(B, bk4, 'I am unwell');
  const c4 = e.getBooking(A, bk4);
  ok(c4.status === 'cancelled' && c4.payout?.status === 'refunded' && c4.address === null, 'cancellation refunds and hides address');
  throws(() => e.completeJob(A, bk4), 'cannot release after refund');
  throws(() => e.sendMessage(A, c4.conversationId!, { body: 'hi', attachmentUrl: null, attachmentName: null, attachmentType: null }), 'messaging locked after cancellation');

  // ── Editing an open job outdates applications
  const job5 = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Water plants', categoryId: 'gardening' })));
  const app5 = e.applyToJob(B, { jobId: job5, amountCents: null, message: null, termsVersion: 1 });
  e.editJob(A, job5, { priceCents: 3500 });
  ok(e.getApplication(B, app5).status === 'outdated', 'material edit marks applications outdated');
  throws(() => e.startCheckout(A, app5, 'k5'), 'outdated application cannot be booked');
  throws(() => e.applyToJob(B, { jobId: job5, amountCents: null, message: null, termsVersion: 1 }), 'applying under old terms rejected', /updated/);
  ok(!!e.applyToJob(B, { jobId: job5, amountCents: null, message: null, termsVersion: 2 }), 're-applying under new terms works');

  // ── Security on demo actions
  throws(() => e.demoAct(B, demoApps[0].workerId, { type: 'apply', jobId: job5, amountCents: null, message: null }), 'tester cannot drive demo users on another tester’s job', /Not allowed/);
  throws(() => e.demoAct(A, B, { type: 'complete', bookingId: bk3 }), 'real users cannot be simulated', /demo users/);

  // ── Demo reset keeps real interactions
  const beforeReal = e.getBooking(B, bk).status;
  e.demoReset(A);
  ok(e.listMarketplace(A).filter((j) => j.isDemo).length === 0, 'demo reset removes demo jobs');
  ok(e.listApplicants(A, job5).every((x) => !x.worker.isDemo), 'demo reset removes demo applicants');
  ok(e.getBooking(B, bk).status === beforeReal, 'demo reset keeps real tester interactions');
  await sim(A);
  ok(e.listMarketplace(A).filter((j) => j.isDemo).length === 3, 'fresh demo jobs generated after reset');

  // ── Explore refresh: three new demo jobs with photos, existing applications untouched
  const shown = e.listMarketplace(A).filter((j) => j.isDemo);
  ok(shown.every((j) => /^demo:\/\/stock\//.test(j.coverPhotoUrl ?? '')), 'demo jobs come with a bundled photo');
  ok(e.getJob(A, shown[0].id).photos.length === 1, 'job details include the demo photo');
  const appliedDemo = shown[0];
  const myDemoApp = e.applyToJob(A, { jobId: appliedDemo.id, amountCents: null, message: null, termsVersion: 1 });
  const fresh = buildDemoJobSeeds(new Date(now), Math.random, shown.map((j) => j.title));
  ok(fresh.every((f) => !shown.some((j) => j.title === f.title)), 'refresh avoids titles already shown');
  for (let i = 0; i < 4; i++) {
    const titles = e.listMarketplace(A).filter((j) => j.isDemo).map((j) => j.title);
    e.demoSeedJobs(A, buildDemoJobSeeds(new Date(now), Math.random, titles));
    advance(1);
  }
  const afterRefresh = e.listMarketplace(A).filter((j) => j.isDemo);
  ok(afterRefresh.length === 12, 'refreshing keeps at most 12 open demo jobs (oldest untouched ones retired)');
  ok(afterRefresh.some((j) => j.id === appliedDemo.id), 'a demo job I applied to is never retired by a refresh');
  ok(e.getApplication(A, myDemoApp).status === 'pending', 'my application survives the refresh');
  throws(() => e.demoSeedJobs(A, [{ ...buildDemoJobSeeds(new Date(now))[0], photos: ['https://example.com/x.jpg'] }]), 'demo jobs cannot use arbitrary photo URLs', /bundled demo photos/);
  const prices = new Set(Array.from({ length: 30 }, () => buildDemoJobSeeds(new Date(now)).map((j) => j.priceCents).join()).values());
  ok(prices.size > 5, 'demo pay varies between refreshes');

  // ── Admin
  const ov = e.adminOverview(A);
  ok(ov.simulatedFeesCollectedCents > 0 && ov.testers.length === 3, 'admin overview shows testers and simulated fees');
  throws(() => e.adminOverview(B), 'non-admin cannot open admin');
  e.adminUpdateSettings(A, { bookingFeeBps: 1000 });
  ok(e.startCheckout(A, e.listApplicants(A, job5).find((x) => x.status === 'pending')!.id, 'k-fee').feeCents === 350, 'booking fee is configurable');

  console.log(`\nAll ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
