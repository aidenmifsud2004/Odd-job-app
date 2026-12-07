/**
 * Beta 2.0 business-rule checks for the local engine (run by `npm run test:engine`
 * after the Beta 1 journey). Uses a fake clock.
 */
import { LocalEngine, emptyDB } from '../src/services/backend/local/engine';
import { migrateDB, DB_VERSION } from '../src/services/backend/local/db';
import { buildCalendar, findConflicts, unscheduled, upcoming, dayMarkers, dayKey, overlappingKeys, monthGrid } from '../src/domain/calendar';
import { filterApplicants, sortApplicants } from '../src/domain/applicants';
import { durationKindOf, jobDurationText, workingDays } from '../src/domain/duration';
import { duration } from '../src/domain/format';
import { FAQ } from '../src/content/faq';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../src/version';
import { bonusProblem, maxBonusCents } from '../src/domain/bonus';
import { buildDemoJobSeeds } from '../src/services/demo/simulator';
import type { JobDraftInput } from '../src/domain/types';

let now = new Date('2026-12-07T09:00:00Z').getTime();
const clock = () => new Date(now);
const advance = (seconds: number) => (now += seconds * 1000);
const DAY = 86400;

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
const iso = (t: number) => new Date(t).toISOString();

const e = new LocalEngine(emptyDB(), { clock });
const draft = (over: Partial<JobDraftInput> = {}): JobDraftInput => ({
  title: 'Paint the garden wall',
  categoryId: 'gardening',
  description: 'Two coats on a 10 metre garden wall, paint provided.',
  photos: [],
  mode: 'in_person',
  locality: 'Mosta',
  address: '3, Demo Street, Mosta',
  scheduleType: 'asap',
  scheduledAt: null,
  deadline: null,
  durationMinutes: 120,
  endAt: null,
  dailyMinutes: null,
  scheduleNotes: null,
  priceCents: 6000,
  pricing: 'fixed',
  bonusCents: null,
  bonusWindowMinutes: null,
  step: 5,
  ...over,
});
/** Book `worker` on a published job owned by `cust`. */
function book(cust: string, worker: string, jobId: string, key: string) {
  const app = e.applyToJob(worker, { jobId, amountCents: null, message: null, termsVersion: e.getJob(worker, jobId).termsVersion });
  const pay = e.startCheckout(cust, app, key);
  return e.confirmPayment(cust, pay.id, 'succeed').bookingId!;
}

async function main() {
  // ── Saved data from Beta 1 is upgraded, never wiped
  const old = emptyDB() as unknown as Record<string, unknown>;
  old.version = 1;
  delete old.conversationStates;
  (old.jobs as unknown[]).push({ id: 'j-old', title: 'Old job', customerId: 'x', status: 'open', photos: [] });
  const up = migrateDB(JSON.parse(JSON.stringify(old)));
  ok(up && up.version === DB_VERSION && Array.isArray(up.conversationStates), 'Beta 1 data is upgraded to the new format');
  ok(up!.jobs[0].endAt === null && up!.jobs[0].dailyMinutes === null && up!.jobs[0].title === 'Old job', 'existing jobs keep their data and gain empty multi-day fields');
  ok(migrateDB({ version: 99 }) === null && migrateDB('nonsense') === null, 'unreadable or newer data is not misread');

  const A = e.signUp('Alice Customer', 'alice@example.com', 'password1').userId;
  const B = e.signUp('Ben Worker', 'ben@example.com', 'password2').userId;
  const C = e.signUp('Cara Third', 'cara@example.com', 'password3').userId;

  // ── Durations
  ok(duration(15) === 'Under 30 min' && duration(30) === '30 min' && duration(600) === '10 hrs', 'duration labels (Under 30 min, 30 min, hours)');
  ok(durationKindOf(15, null) === 'under30' && durationKindOf(180, null) === 'hours' && durationKindOf(600, null) === 'over8' && durationKindOf(95, null) === 'custom', 'reopened drafts select the right duration option');
  const start = new Date('2026-12-10T08:00:00Z').getTime();
  const multi = e.saveDraft(A, draft({ title: 'Repaint a three-room flat', scheduleType: 'scheduled', scheduledAt: iso(start), endAt: iso(start + 2 * DAY * 1000), dailyMinutes: 360, durationMinutes: 5, scheduleNotes: '  Mornings only  ', priceCents: 45000 }));
  ok(e.getDraft(A, multi).durationMinutes === 1080, 'multi-day total is computed as days × hours per day (3 × 6 h = 18 h)');
  ok(e.getDraft(A, multi).scheduleNotes === 'Mornings only', 'scheduling requirements are saved (trimmed)');
  const multiJob = e.publishDraft(A, multi);
  const mj = e.getJob(B, multiJob);
  ok(mj.endAt && mj.dailyMinutes === 360 && workingDays(mj.scheduledAt!, mj.endAt) === 3, 'published multi-day job keeps start, end and hours per day');
  ok(jobDurationText(mj) === '3 days · 6 hrs a day', 'multi-day jobs are described clearly');
  ok(mj.priceCents === 45000, 'payment is one total for the whole job');
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ scheduleType: 'asap', endAt: iso(start + 2 * DAY * 1000), dailyMinutes: 240 }))), 'multi-day jobs need a start date', /start date/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ scheduleType: 'scheduled', scheduledAt: iso(start), endAt: iso(start + 20 * DAY * 1000), dailyMinutes: 240 }))), 'multi-day jobs are limited to 14 days', /14 days/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ scheduleType: 'scheduled', scheduledAt: iso(start), endAt: iso(start + 2 * DAY * 1000), dailyMinutes: 900 }))), 'hours per day must be sensible', /12 hours/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ scheduleType: 'scheduled', scheduledAt: iso(start), endAt: iso(start), dailyMinutes: 240 }))), 'last day must be after the first', /after the first/);
  const under = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Post a letter for me', durationMinutes: 15, priceCents: 1000 })));
  ok(e.getJob(B, under).durationMinutes === 15, '“Under 30 min” jobs can be published');
  for (const d of e.listDrafts(A)) e.deleteDraft(A, d.id);

  // ── Calendar
  const sched = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Clean the windows', scheduleType: 'scheduled', scheduledAt: iso(start + 9 * 3600000), durationMinutes: 120, priceCents: 3000 })));
  const remote = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Proofread my CV', mode: 'remote', locality: null, address: '', scheduleType: 'flexible', deadline: iso(start + 4 * DAY * 1000), durationMinutes: 60, priceCents: 2000 })));
  const bMulti = book(A, B, multiJob, 'k-multi');
  const bSched = book(A, B, sched, 'k-sched');
  const bRemote = book(A, B, remote, 'k-remote');
  const bAsap = book(A, B, under, 'k-asap');
  const calB = buildCalendar(e.listHiring(B), e.listWorking(B));
  const calA = buildCalendar(e.listHiring(A), e.listWorking(A));
  ok(calB.length === 4 && calB.every((x) => x.role === 'working'), 'worker calendar shows booked jobs as Working');
  ok(calA.filter((x) => x.role === 'hiring').length === 4, 'customer calendar shows them as Hiring');
  const mEntry = calB.find((x) => x.bookingId === bMulti)!;
  ok(mEntry.multiDay && mEntry.slots.length === 3, 'multi-day job fills each of its days');
  ok(calB.find((x) => x.bookingId === bRemote)!.kind === 'deadline', 'remote job with a deadline shows as a deadline');
  ok(unscheduled(calB).some((x) => x.bookingId === bAsap), 'ASAP job without a confirmed time goes to Unscheduled');
  ok(upcoming(calB, now)[0].entry.bookingId === bMulti, 'upcoming list is in date order');
  const marks = dayMarkers(calB);
  ok(marks.get(dayKey(start))?.working === 2 && marks.get(dayKey(start + DAY * 1000))?.working === 1 && marks.get(dayKey(start + 2 * DAY * 1000))?.working === 1, 'month view marks each day of a multi-day job');
  ok(calB.find((x) => x.bookingId === bSched)!.link === `/booking/${bSched}`, 'tapping an entry opens the booking');
  ok(monthGrid(2026, 11)[0][0].getDay() === 1, 'month grid starts on Monday');
  // Conflicts: the window cleaning (day 1, 17:00–19:00 UTC) doesn't overlap the 08:00–14:00 painting; a 10:00 job does.
  ok(!overlappingKeys(calB).has(mEntry.key), 'no overlap flagged when times don’t clash');
  const clashJob = e.getJob(B, e.publishDraft(C, e.saveDraft(C, draft({ title: 'Move a sofa', scheduleType: 'scheduled', scheduledAt: iso(start + DAY * 1000 + 2 * 3600000), durationMinutes: 60, priceCents: 2500 }))));
  ok(findConflicts(clashJob, calB).some((x) => x.bookingId === bMulti), 'overlap with day 2 of a multi-day booking is detected');
  e.applyToJob(B, { jobId: clashJob.id, amountCents: null, message: null, termsVersion: 1 });
  ok(true, 'overlapping jobs are warned about, never blocked (application accepted)');
  const freeJob = e.getJob(B, e.publishDraft(C, e.saveDraft(C, draft({ title: 'Water the plants', scheduleType: 'scheduled', scheduledAt: iso(start + 6 * DAY * 1000), durationMinutes: 30, priceCents: 1200 }))));
  ok(findConflicts(freeJob, calB).length === 0, 'no warning for a free slot');

  // ── Applicant sorting & filtering
  const pj = e.publishDraft(C, e.saveDraft(C, draft({ title: 'Assemble a bookcase', pricing: 'negotiable', priceCents: 3000 })));
  const demo = e.demoProfiles();
  const amounts = [3500, null, 2800, null];
  demo.slice(0, 4).forEach((p, i) => {
    e.db.jobs.find((j) => j.id === pj)!.demoApplicantsWanted = i + 1;
    e.demoAct(C, p.id, { type: 'apply', jobId: pj, amountCents: amounts[i], message: amounts[i] ? 'Different amount please' : null });
    advance(5);
  });
  e.applyToJob(B, { jobId: pj, amountCents: null, message: null, termsVersion: 1 });
  const apps = e.listApplicants(C, pj);
  ok(sortApplicants(apps, 'default').map((a) => a.id).join() === apps.map((a) => a.id).join(), 'default order is the order people applied');
  ok(sortApplicants(apps, 'lowest')[0].amountCents === 2800 && sortApplicants(apps, 'highest')[0].amountCents === 3500, 'sort by lowest and highest offer');
  const byRating = sortApplicants(apps, 'rating');
  ok(byRating[byRating.length - 1].worker.workerRating.average == null, 'unrated newcomers come after rated people, never as 0 stars');
  ok(filterApplicants(apps, 'new').every((a) => a.worker.workerRating.average == null) && filterApplicants(apps, 'new').some((a) => a.workerId === B), '“New / unrated” filter shows newcomers');
  ok(filterApplicants(apps, '4').every((a) => (a.worker.workerRating.average ?? 0) >= 4), '4+ stars filter');
  ok(filterApplicants(apps, 'all').length === apps.length, '“All” keeps everyone');
  ok(sortApplicants(apps, 'completed')[0].worker.completedJobs >= sortApplicants(apps, 'completed')[1].worker.completedJobs, 'sort by most completed jobs');

  // ── Chat archive (per person, never deletes)
  const conv = e.listConversations(B).find((c) => c.bookingId === bSched)!;
  throws(() => e.archiveConversation(B, conv.id), 'active bookings cannot be archived', /completed or cancelled/);
  e.completeJob(A, bSched);
  const msgCount = e.getConversation(B, conv.id).messages.length;
  e.archiveConversation(B, conv.id);
  ok(e.listConversations(B).find((c) => c.id === conv.id)!.archived, 'worker archives a finished chat');
  ok(!e.listConversations(A).find((c) => c.id === conv.id)!.archived, 'archiving only affects the person who archived');
  ok(e.getConversation(B, conv.id).messages.length === msgCount, 'archiving never deletes messages');
  advance(60);
  e.sendMessage(A, conv.id, { body: 'Thanks again!', attachmentUrl: null, attachmentName: null, attachmentType: null });
  ok(!e.listConversations(B).find((c) => c.id === conv.id)!.archived, 'a new message brings the chat back to Active');
  advance(60);
  e.archiveConversation(B, conv.id);
  advance(60);
  e.restoreConversation(B, conv.id);
  ok(!e.listConversations(B).find((c) => c.id === conv.id)!.archived, 'restore moves it back to Active');
  ok(!e.listConversations(A).find((c) => c.id === conv.id)!.archived, 'completed chat is not auto-archived before 7 days');
  advance(8 * DAY);
  ok(e.listConversations(A).find((c) => c.id === conv.id)!.archived, 'completed chat auto-archives after 7 days');
  ok(!e.listConversations(B).find((c) => c.id === conv.id)!.archived, 'a chat the person restored is not auto-archived again');
  const convR = e.listConversations(A).find((c) => c.bookingId === bRemote)!;
  e.raiseDispute(A, bRemote, { reason: 'Work not delivered', description: null, attachmentUrl: null });
  ok(e.listConversations(A).find((c) => c.id === convR.id)!.hasOpenIssue, 'open dispute is flagged on the chat');
  throws(() => e.archiveConversation(A, convR.id), 'chats with an open dispute stay in Active', /unresolved dispute/);
  e.adminResolveDispute(A, e.getBooking(A, bRemote).dispute!.id, 'refund', null, 'Refunded in full.');
  e.archiveConversation(A, convR.id);
  ok(e.listConversations(A).find((c) => c.id === convR.id)!.archived, 'once resolved (refunded and cancelled), the chat can be archived');

  // ── Phase 3: start job, on-job sessions
  const jStart = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Clean the balcony', categoryId: 'gardening' })));
  const bS = book(A, B, jStart, 'k-start');
  throws(() => e.requestCompletion(B, bS, null, null), 'a booked job must be started before completion is requested', /Start the job first/);
  throws(() => e.confirmStart(A, bS), 'nobody can confirm a start that was never requested', /Nobody has asked/);
  e.requestStart(B, bS);
  e.requestStart(B, bS);
  ok(e.getBooking(A, bS).startRequestedBy === B && e.getBooking(A, bS).status === 'confirmed', 'one person asks to start; asking twice changes nothing');
  throws(() => e.confirmStart(B, bS), 'the person who asked cannot confirm their own start', /Waiting for the other person/);
  throws(() => e.requestStart(C, bS), 'outsiders cannot start a job');
  e.confirmStart(A, bS);
  const started = e.getBooking(B, bS);
  ok(started.status === 'in_progress' && started.startedAt !== null, 'both confirm: the job is in progress with a recorded start time');
  e.requestStart(A, bS);
  ok(e.getBooking(A, bS).startedAt === started.startedAt, 'starting again just reopens the job (no duplicate start)');
  throws(() => e.cancelBooking(A, bS, 'changed mind'), 'a started job cannot be cancelled, only disputed', /already started/);
  throws(() => e.endSession(B, bS), 'single-day jobs have no daily sessions', /multi-day/);
  ok(e.listHiring(A).find((h) => h.job.id === jStart)?.booking?.status === 'in_progress', 'My jobs shows the job as in progress');

  // A job where the customer asks to start and the worker confirms ("ready to begin")
  const jStart2 = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Write a product description', categoryId: 'other', mode: 'remote', locality: null, address: null })));
  const bS2 = book(A, B, jStart2, 'k-start2');
  e.requestStart(A, bS2);
  e.requestStart(B, bS2);
  ok(e.getBooking(A, bS2).status === 'in_progress', 'the second person tapping Start confirms the start');

  // Multi-day sessions
  const msStart = new Date('2026-12-21T08:00:00Z').getTime();
  const jMulti = e.publishDraft(
    A,
    e.saveDraft(A, draft({ title: 'Paint three rooms', categoryId: 'other', scheduleType: 'scheduled', scheduledAt: iso(msStart), endAt: iso(msStart + 2 * DAY * 1000), dailyMinutes: 360, durationMinutes: 1080 })),
  );
  const bM = book(A, B, jMulti, 'k-multi');
  e.requestStart(B, bM);
  e.confirmStart(A, bM);
  e.endSession(B, bM);
  const afterDay1 = e.getBooking(A, bM);
  ok(afterDay1.status === 'in_progress' && afterDay1.sessionsCompleted === 1 && afterDay1.sessionStartedAt === null, 'ending a day keeps the job in progress');
  throws(() => e.endSession(B, bM), 'you can’t end a day twice', /no session/);
  e.resumeSession(A, bM);
  ok(e.getBooking(B, bM).sessionStartedAt !== null, 'the next day can be started');
  e.requestCompletion(B, bM, 'All rooms done', null);
  ok(e.getBooking(A, bM).status === 'completion_requested', 'the final completion is requested once the work is done');

  // ── Phase 3: review tags
  e.completeJob(A, bS);
  throws(() => e.submitReview(A, bS, 5, null, ['late']), 'negative tags are not offered with five stars', /doesn’t match your rating/);
  throws(() => e.submitReview(A, bS, 1, null, ['on_time']), 'positive tags are not offered with one star', /doesn’t match your rating/);
  throws(() => e.submitReview(A, bS, 5, null, ['clear_instructions']), 'customer tags can’t be used to review a worker');
  throws(() => e.submitReview(A, bS, 5, null, ['on_time', 'great_communication', 'excellent_quality', 'friendly', 'efficient', 'well_prepared', 'would_hire_again']), 'at most six tags');
  e.submitReview(A, bS, 5, null, ['on_time', 'would_hire_again']);
  e.submitReview(B, bS, 2, 'Kept changing what was needed.', ['unclear_instructions', 'unreasonable_requests']);
  const rv = e.getBooking(A, bS).review;
  ok(rv.myReview?.tags.join() === 'on_time,would_hire_again' && rv.theirReview?.tags.length === 2, 'tags are saved and shown with the published reviews (comment optional)');

  // Highlights need enough reviews
  ok(e.getProfileDetails(C, B).highlights.length === 0, 'no highlights until there are enough reviews');
  for (const [k, t] of [['h1', 'Fix a shelf'], ['h2', 'Hang curtains']] as const) {
    const j = e.publishDraft(A, e.saveDraft(A, draft({ title: t, categoryId: 'other' })));
    const bk = book(A, B, j, k);
    e.requestStart(B, bk);
    e.confirmStart(A, bk);
    e.completeJob(A, bk);
    e.submitReview(A, bk, 5, null, ['on_time']);
    e.submitReview(B, bk, 5, null, []);
  }
  const hl = e.getProfileDetails(C, B).highlights;
  ok(hl.some((h) => h.role === 'customer_to_worker' && h.tag === 'on_time' && h.count === 3), 'recurring positive feedback shows on the profile');
  ok(!hl.some((h) => h.tag === 'would_hire_again'), 'a tag mentioned only once is not highlighted');

  // ── Phase 3: review disputes
  const negative = e.getBooking(A, bS).review.theirReview!;
  throws(() => e.disputeReview(B, negative.id, { reason: 'false', explanation: 'This is not right at all.', evidenceUrl: null }), 'only the person reviewed can dispute', /reviews about you/);
  throws(() => e.disputeReview(A, negative.id, { reason: 'nonsense', explanation: 'This is not right at all.', evidenceUrl: null }), 'a valid reason is needed');
  throws(() => e.disputeReview(A, negative.id, { reason: 'false', explanation: 'Too short', evidenceUrl: null }), 'an explanation is needed', /at least 20/);
  e.disputeReview(A, negative.id, { reason: 'offensive', explanation: 'The review is rude and the instructions were written down.', evidenceUrl: null });
  ok(e.getBooking(A, bS).review.theirReviewDispute?.status === 'submitted', 'the dispute is recorded as Submitted');
  throws(() => e.disputeReview(A, negative.id, { reason: 'false', explanation: 'Trying again with another reason.', evidenceUrl: null }), 'no duplicate disputes', /already disputed/);
  throws(() => e.adminReviewDispute(B, e.getBooking(A, bS).review.theirReviewDispute!.id, 'remove', 'x', null), 'only the admin decides review disputes');
  const rdId = e.getBooking(A, bS).review.theirReviewDispute!.id;
  e.adminReviewDispute(A, rdId, 'start', '', null);
  ok(e.getBooking(A, bS).review.theirReviewDispute?.status === 'under_review', 'admin marks it Under review');
  e.adminReviewDispute(A, rdId, 'amend', 'Removed the rude wording.', 'The job needs changed a few times.');
  const amended = e.getBooking(A, bS).review;
  ok(amended.theirReviewDispute?.status === 'resolved' && amended.theirReviewDispute.outcome === 'amended' && amended.theirReview?.amended && amended.theirReview.body === 'The job needs changed a few times.', 'admin can amend the review; it is marked as edited');
  ok(e.getProfileDetails(C, A).stats.customerRating.count >= 1, 'an amended review still counts (the rating is unchanged)');
  ok(e.adminOverview(A).reviewDisputes.some((d) => d.id === rdId && d.outcome === 'amended'), 'the admin keeps a record of review disputes');

  // ── Phase 3: safety reports
  const jSafe = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Move a sofa', categoryId: 'moving' })));
  const bSafe = book(A, B, jSafe, 'k-safe');
  throws(() => e.reportSafety(C, bSafe, { category: 'felt_unsafe', description: '' }), 'only people in the booking can report a safety concern');
  e.reportSafety(B, bSafe, { category: 'threatening', description: 'Shouted at me on arrival.' });
  ok(e.getBooking(B, bSafe).mySafetyReports.length === 1 && e.getBooking(B, bSafe).mySafetyReports[0].category === 'threatening', 'the reporter sees their safety report');
  ok(e.getBooking(A, bSafe).mySafetyReports.length === 0, 'the other person doesn’t see who reported');
  const safetyReport = e.adminOverview(A).reports.find((r) => r.kind === 'safety' && r.bookingId === bSafe)!;
  ok(safetyReport && safetyReport.status === 'open', 'the admin sees open safety reports');
  const convSafe = e.listConversations(B).find((c) => c.bookingId === bSafe)!;
  ok(convSafe.hasOpenIssue, 'an open safety report keeps the chat in Active');
  e.adminCloseReport(A, safetyReport.id, 'Spoke to both people.');
  ok(e.adminOverview(A).reports.find((r) => r.id === safetyReport.id)!.status === 'closed', 'the admin can close a report');

  // ── Phase 4: ASAP completion bonus (simulated)
  const bonus = { bonusCents: 1000, bonusWindowMinutes: 180 };
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ title: 'Bonus scheduled', scheduleType: 'scheduled', scheduledAt: iso(now + 3 * DAY * 1000), ...bonus }))), 'a bonus is only allowed on ASAP jobs', /only be added to ASAP/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ title: 'Bonus moving', categoryId: 'moving', ...bonus }))), 'no speed bonus on moving and lifting', /moving and lifting/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ title: 'Bonus too big', bonusCents: 3500, bonusWindowMinutes: 180 }))), 'the bonus can be at most half the payment', /at most half/);
  throws(() => e.publishDraft(A, e.saveDraft(A, draft({ title: 'Bonus short', bonusCents: 1000, bonusWindowMinutes: 60 }))), 'the time limit covers the estimated duration', /at least as long/);
  ok(maxBonusCents(6000) === 3000 && maxBonusCents(100000) === 10000 && maxBonusCents(1050) === 500, 'maximum bonus is half the payment, rounded down to 50c, at most €100');
  ok(bonusProblem({ scheduleType: 'asap', categoryId: 'gardening', priceCents: 6000, durationMinutes: 120, bonusCents: null, bonusWindowMinutes: null }) === null, 'no bonus is always fine');
  const bj = () => e.publishDraft(A, e.saveDraft(A, draft({ title: 'Hedge trim ASAP', ...bonus })));
  const jb1 = bj();
  ok(e.getJob(B, jb1).bonusCents === 1000 && e.getJob(B, jb1).bonusWindowMinutes === 180, 'workers see the bonus and time limit before applying');
  const appB1 = e.applyToJob(B, { jobId: jb1, amountCents: null, message: null, termsVersion: 1 });
  const payB1 = e.startCheckout(A, appB1, 'k-bonus1');
  ok(payB1.bonusCents === 1000 && payB1.feeCents === 560 && payB1.totalCents === 7560, 'checkout secures both amounts; fee is 8% of €60 + €10');
  const bb1 = e.confirmPayment(A, payB1.id, 'succeed').bookingId!;
  const vb1 = e.getBooking(A, bb1);
  ok(vb1.bonusStatus === 'pending' && vb1.amountCents === 6000 && vb1.bonusFeeCents === 80, 'booking keeps the guaranteed payment separate from the pending bonus');
  ok(Date.parse(vb1.bonusDeadline!) === now + 180 * 60000, 'the time limit starts when the booking is confirmed');
  e.requestStart(B, bb1);
  e.confirmStart(A, bb1);
  advance(150 * 60);
  e.requestCompletion(B, bb1, 'Done', null);
  ok(e.getBooking(A, bb1).bonusStatus === 'earned', 'completion requested in time earns the bonus');
  advance(10 * 3600); // the customer is slow to confirm
  e.tick();
  e.completeJob(A, bb1);
  const doneB1 = e.getBooking(B, bb1);
  ok(doneB1.bonusStatus === 'released' && doneB1.payout.releasedCents === 7000, 'a slow confirmation never costs the worker the bonus');

  // Missed: the time limit passes; standard payment unaffected; worker disputes; admin pays.
  const bb2 = book(A, B, bj(), 'k-bonus2');
  e.requestStart(B, bb2);
  e.confirmStart(A, bb2);
  advance(181 * 60);
  e.tick();
  ok(e.getBooking(B, bb2).bonusStatus === 'missed', 'the bonus is missed once the time limit passes');
  e.requestCompletion(B, bb2, 'Done', null);
  e.completeJob(A, bb2);
  const doneB2 = e.getBooking(B, bb2);
  ok(doneB2.payout.releasedCents === 6000 && doneB2.bonusRefundAt !== null, 'the standard payment is still released in full; the bonus is held');
  throws(() => e.disputeBonus(A, bb2, 'Please give it back now'), 'only the worker can dispute a withheld bonus', /Only the worker/);
  throws(() => e.disputeBonus(B, bb2, 'short'), 'a bonus dispute needs a reason', /at least 10/);
  e.disputeBonus(B, bb2, 'The customer was not home when I arrived.');
  ok(e.getBooking(A, bb2).bonusStatus === 'disputed', 'the worker disputes the withheld bonus');
  advance(3 * DAY);
  e.tick();
  ok(e.getBooking(A, bb2).bonusStatus === 'disputed', 'a disputed bonus is not refunded automatically');
  throws(() => e.adminResolveBonus(B, bb2, 'pay', 'ok'), 'only the admin decides bonus disputes');
  ok(e.adminOverview(A).bookings.some((x) => x.id === bb2 && x.bonusStatus === 'disputed'), 'the admin sees the bonus dispute');
  e.adminResolveBonus(A, bb2, 'pay', 'Delay was caused by the customer.');
  ok(e.getBooking(B, bb2).bonusStatus === 'released' && e.getBooking(B, bb2).payout.releasedCents === 7000, 'the admin pays the disputed bonus');

  // Missed and not disputed: refunded after the 48-hour hold.
  const bb3 = book(A, B, bj(), 'k-bonus3');
  e.requestStart(B, bb3);
  e.confirmStart(A, bb3);
  advance(200 * 60);
  e.requestCompletion(B, bb3, 'Done', null);
  ok(e.getBooking(A, bb3).bonusStatus === 'missed', 'a late completion request misses the bonus');
  e.completeJob(A, bb3);
  advance(49 * 3600);
  e.tick();
  ok(e.getBooking(A, bb3).bonusStatus === 'refunded', 'an unearned bonus is refunded after 48 hours');
  throws(() => e.disputeBonus(B, bb3, 'Please pay the bonus.'), 'a refunded bonus cannot be disputed', /no withheld bonus/);

  // Cancelling refunds the bonus with the payment; jobs without a bonus are unaffected.
  const bb4 = book(A, B, bj(), 'k-bonus4');
  e.cancelBooking(A, bb4, 'Plans changed');
  ok(e.getBooking(A, bb4).bonusStatus === 'refunded', 'cancelling refunds the bonus');
  ok(e.getBooking(A, bS).bonusStatus === 'none' && e.getBooking(A, bS).bonusCents === 0, 'bookings without a bonus show none');

  // Negotiated lower payment: the bonus may not exceed half of it.
  const jNeg = e.publishDraft(A, e.saveDraft(A, draft({ title: 'Hedge trim negotiable', pricing: 'negotiable', bonusCents: 2500, bonusWindowMinutes: 180 })));
  const appNeg = e.applyToJob(B, { jobId: jNeg, amountCents: 3000, message: 'Smaller hedge than it looks.', termsVersion: 1 });
  throws(() => e.startCheckout(A, appNeg, 'k-neg'), 'the bonus may not exceed half an agreed lower payment', /more than half/);

  // Demo jobs: bonuses only where allowed.
  const demoSeeds = Array.from({ length: 40 }, () => buildDemoJobSeeds(new Date(now))).flat();
  const withBonus = demoSeeds.filter((sd) => sd.bonusCents != null);
  ok(withBonus.length > 0 && withBonus.every((sd) => bonusProblem({ ...sd, bonusCents: sd.bonusCents ?? null, bonusWindowMinutes: sd.bonusWindowMinutes ?? null }) === null), 'some demo jobs carry a valid bonus, never on moving or scheduled jobs');

  // ── Release
  const pkgVersion = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const appVersion = JSON.parse(readFileSync('app.json', 'utf8')).expo.version;
  ok(APP_VERSION === '2.0.0' && pkgVersion === APP_VERSION && appVersion === APP_VERSION, 'version 2.0.0 is the same in the app, package.json and app.json');

  // ── Help centre content
  ok(FAQ.length === 7 && FAQ.every((c) => c.items.length >= 3), 'help centre has all seven categories with questions');
  ok(['start', 'posting', 'applying', 'payments', 'ratings', 'safety', 'beta'].every((id) => FAQ.some((c) => c.id === id)), 'help centre categories match the spec');

  console.log(`\nBeta 2.0: all ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
