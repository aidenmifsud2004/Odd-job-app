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

  // ── Help centre content
  ok(FAQ.length === 7 && FAQ.every((c) => c.items.length >= 3), 'help centre has all seven categories with questions');
  ok(['start', 'posting', 'applying', 'payments', 'ratings', 'safety', 'beta'].every((id) => FAQ.some((c) => c.id === id)), 'help centre categories match the spec');

  console.log(`\nBeta 2.0: all ${passed} checks passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
