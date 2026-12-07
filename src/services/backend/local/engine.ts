/**
 * LocalEngine — the complete Odd Job marketplace rules, running on-device.
 *
 * Used for "local demo mode" (no server needed) and for automated tests.
 * The shared multi-user beta runs the same rules as Postgres functions
 * (supabase/migrations). Keep the two in step: see TECHNICAL_SPEC.md.
 *
 * Every public method takes the acting user's id and validates permissions
 * itself — screens are never trusted.
 */
import { DEFAULT_CATEGORIES } from '../../../domain/categories';
import { DEFAULT_SETTINGS, MAX_JOB_CENTS, bookingFeeCents } from '../../../domain/pricing';
import { euro } from '../../../domain/format';
import { LOCALITY_NAMES } from '../../../domain/localities';
import { bonusProblem, maxBonusCents } from '../../../domain/bonus';
import { DAILY_MAX_MINUTES, DAILY_MIN_MINUTES, MULTI_DAY_MAX_DAYS, multiDayProblem, workingDays } from '../../../domain/duration';
import type {
  AdminOverview,
  AppNotification,
  ApplicantListItem,
  ApplicationDetails,
  ApplicationSummary,
  BookingDetails,
  BookingSummary,
  Category,
  Conversation,
  DraftSummary,
  HiringItem,
  ID,
  JobDetails,
  JobDraftInput,
  JobSummary,
  Message,
  NotificationType,
  Payment,
  PersonSummary,
  PlatformSettings,
  Profile,
  ProfileDetails,
  ProfileHighlight,
  ReviewDispute,
  PublicReview,
  RatingSummary,
  WorkingItem,
} from '../../../domain/types';
import { AppError } from '../errors';
import type { DemoAction, DemoJobSeed, DemoState, JobEditPatch, ProfilePatch } from '../types';
import { DEMO_PEOPLE, demoSeedReviewTags } from '../../demo/content';
import { HIGHLIGHT_MIN_MENTIONS, HIGHLIGHT_MIN_REVIEWS, MAX_REVIEW_TAGS, REVIEW_DISPUTE_REASONS, SAFETY_CATEGORIES, tagAllowed } from '../../../domain/reviewTags';
import { DB_VERSION, type ApplicationRow, type BookingRow, type JobRow, type LocalDB, type ProfileRow } from './db';

export function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Device-local password hashing (demo mode only; the shared beta uses Supabase Auth). */
export function hashPassword(email: string, password: string): string {
  let h1 = 0xdeadbeef ^ 0;
  let h2 = 0x41c6ce57 ^ 0;
  const str = `oddjob:${email.toLowerCase()}:${password}`;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

const ACTIVE_APP = ['pending', 'countered'];
const ACTIVE_BOOKING = ['confirmed', 'in_progress', 'completion_requested', 'disputed'];
/** Completed chats move to Archived automatically after this many days. */
export const AUTO_ARCHIVE_DAYS = 7;
const fail = (msg: string, code = 'rule'): never => {
  throw new AppError(msg, code);
};

export function emptyDB(): LocalDB {
  const db: LocalDB = {
    version: DB_VERSION,
    users: [],
    profiles: [],
    qualifications: [],
    portfolio: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    settings: { ...DEFAULT_SETTINGS },
    jobs: [],
    applications: [],
    offers: [],
    payments: [],
    bookings: [],
    payouts: [],
    conversations: [],
    conversationStates: [],
    messages: [],
    reviews: [],
    reviewDisputes: [],
    notifications: [],
    disputes: [],
    reports: [],
    blocks: [],
    audit: [],
    session: null,
  };
  seedDemoPeople(db, new Date());
  return db;
}

function seedDemoPeople(db: LocalDB, now: Date) {
  for (const p of DEMO_PEOPLE) {
    db.profiles.push({
      id: p.id,
      name: p.name,
      avatarUrl: null,
      bio: p.bio,
      phone: null,
      locality: p.locality,
      skills: p.skills,
      businessName: p.businessName ?? null,
      businessInfo: p.businessInfo ?? null,
      isDemo: true,
      isAdmin: false,
      createdAt: new Date(now.getTime() - 200 * 86400000).toISOString(),
      seedCompletedJobs: p.seedCompletedJobs,
      demoSeededAt: null,
      deletionRequestedAt: null,
    });
    p.qualifications.forEach((q) => db.qualifications.push({ id: uuid(), userId: p.id, ...q }));
    p.portfolio.forEach((it) => db.portfolio.push({ id: uuid(), userId: p.id, photoUrl: it.photo, title: it.title, description: it.description }));
  }
  for (const p of DEMO_PEOPLE) {
    for (const [i, r] of p.reviewsReceived.entries()) {
      const at = new Date(now.getTime() - r.daysAgo * 86400000).toISOString();
      db.reviews.push({
        id: uuid(),
        bookingId: null,
        reviewerId: DEMO_PEOPLE[r.from - 1].id,
        revieweeId: p.id,
        role: r.role,
        rating: r.rating,
        body: r.body,
        tags: demoSeedReviewTags(r.role, r.rating, i),
        jobTitle: r.jobTitle,
        createdAt: at,
        publishedAt: at,
        removedAt: null,
        amendedAt: null,
      });
    }
  }
}

/** A multi-day job's total is always days × minutes per day (computed here, never trusted from the screen). */
function normaliseMultiDay(j: Pick<JobRow, 'endAt' | 'dailyMinutes' | 'scheduledAt' | 'durationMinutes'>) {
  if (j.endAt && j.scheduledAt && j.dailyMinutes && !isNaN(Date.parse(j.endAt)) && !isNaN(Date.parse(j.scheduledAt))) {
    const days = workingDays(j.scheduledAt, j.endAt);
    if (days >= 2 && days <= MULTI_DAY_MAX_DAYS && j.dailyMinutes >= DAILY_MIN_MINUTES && j.dailyMinutes <= DAILY_MAX_MINUTES) j.durationMinutes = days * j.dailyMinutes;
  }
}

/** Demo jobs may only use the bundled illustrations (never arbitrary URLs). */
const DEMO_STOCK_PHOTO = /^demo:\/\/stock\/[a-z0-9-]{1,40}$/;

export class LocalEngine {
  db: LocalDB;
  clock: () => Date;
  onChange: () => void;

  constructor(db: LocalDB, opts: { clock?: () => Date; onChange?: () => void } = {}) {
    this.db = db;
    this.clock = opts.clock ?? (() => new Date());
    this.onChange = opts.onChange ?? (() => {});
  }

  private nowIso() {
    return this.clock().toISOString();
  }
  private changed() {
    this.onChange();
  }
  private get s(): PlatformSettings {
    return this.db.settings;
  }

  // ───────────────────────────── Auth ─────────────────────────────
  signUp(name: string, email: string, password: string): { userId: ID; email: string } {
    const em = email.trim().toLowerCase();
    if (name.trim().length < 2) fail('Please enter your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) fail('Please enter a valid email address.');
    if (password.length < 8) fail('Your password needs at least 8 characters.');
    if (this.db.users.some((u) => u.email === em)) fail('An account with this email already exists. Try logging in.');
    const id = uuid();
    this.db.users.push({ id, email: em, passwordHash: hashPassword(em, password) });
    const now = this.nowIso();
    this.db.profiles.push({
      id,
      name: name.trim().slice(0, 60),
      avatarUrl: null,
      bio: '',
      phone: null,
      locality: null,
      skills: [],
      businessName: null,
      businessInfo: null,
      isDemo: false,
      // The first account on a device is the founder/admin in local demo mode.
      isAdmin: this.db.users.length === 1,
      createdAt: now,
      seedCompletedJobs: 0,
      demoSeededAt: null,
      deletionRequestedAt: null,
    });
    this.db.session = { userId: id, email: em };
    this.changed();
    return { userId: id, email: em };
  }

  signIn(email: string, password: string) {
    const em = email.trim().toLowerCase();
    const u = this.db.users.find((x) => x.email === em);
    if (!u || u.passwordHash !== hashPassword(em, password)) fail('That email and password do not match an account.');
    this.db.session = { userId: u!.id, email: em };
    this.changed();
    return { userId: u!.id, email: em };
  }

  signOut() {
    this.db.session = null;
    this.changed();
  }

  // ───────────────────────────── Helpers ─────────────────────────────
  profile(id: ID): ProfileRow {
    const p = this.db.profiles.find((x) => x.id === id);
    if (!p) fail('This person could not be found.', 'not_found');
    return p!;
  }
  private job(id: ID): JobRow {
    const j = this.db.jobs.find((x) => x.id === id);
    if (!j) fail('This job could not be found.', 'not_found');
    return j!;
  }
  private app(id: ID): ApplicationRow {
    const a = this.db.applications.find((x) => x.id === id);
    if (!a) fail('This application could not be found.', 'not_found');
    return a!;
  }
  private booking(id: ID): BookingRow {
    const b = this.db.bookings.find((x) => x.id === id);
    if (!b) fail('This booking could not be found.', 'not_found');
    return b!;
  }
  private requireAdmin(uid: ID) {
    if (!this.profile(uid).isAdmin) fail('Only the founder account can do this.', 'forbidden');
  }
  private isBlocked(a: ID, b: ID) {
    return this.db.blocks.some((x) => (x.blockerId === a && x.blockedId === b) || (x.blockerId === b && x.blockedId === a));
  }
  private audit(actorId: ID | null, action: string, entity: string, entityId: ID, data: Record<string, unknown> = {}) {
    this.db.audit.push({ id: uuid(), actorId, action, entity, entityId, data, createdAt: this.nowIso() });
  }
  private notify(userId: ID, type: NotificationType, title: string, body: string, link: string | null) {
    const p = this.db.profiles.find((x) => x.id === userId);
    if (!p || p.isDemo) return; // demo users have no inbox
    this.db.notifications.push({ id: uuid(), userId, type, title, body, link, readAt: null, createdAt: this.nowIso(), isDemo: false });
  }
  private systemMessage(conversationId: ID, body: string) {
    const now = this.nowIso();
    this.db.messages.push({ id: uuid(), conversationId, senderId: null, kind: 'system', body, attachmentUrl: null, attachmentName: null, attachmentType: null, createdAt: now, readAt: null });
    const c = this.db.conversations.find((x) => x.id === conversationId);
    if (c) c.lastMessageAt = now;
  }
  private convForBooking(bookingId: ID) {
    return this.db.conversations.find((c) => c.bookingId === bookingId) ?? null;
  }

  rating(userId: ID, role: 'customer_to_worker' | 'worker_to_customer'): RatingSummary {
    const rs = this.db.reviews.filter((r) => r.revieweeId === userId && r.role === role && r.publishedAt && !r.removedAt);
    if (!rs.length) return { average: null, count: 0 };
    return { average: Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10, count: rs.length };
  }

  completedJobs(userId: ID): number {
    const p = this.db.profiles.find((x) => x.id === userId);
    return (p?.seedCompletedJobs ?? 0) + this.db.bookings.filter((b) => b.workerId === userId && b.status === 'completed').length;
  }

  person(userId: ID): PersonSummary {
    const p = this.profile(userId);
    return {
      id: p.id,
      name: p.name,
      avatarUrl: p.avatarUrl,
      isDemo: p.isDemo,
      workerRating: this.rating(p.id, 'customer_to_worker'),
      customerRating: this.rating(p.id, 'worker_to_customer'),
      completedJobs: this.completedJobs(p.id),
      businessName: p.businessName,
    };
  }

  private publicReviews(userId: ID): PublicReview[] {
    return this.db.reviews
      .filter((r) => r.revieweeId === userId && r.publishedAt && !r.removedAt)
      .sort((a, b) => (b.publishedAt! < a.publishedAt! ? -1 : 1))
      .map((r) => this.toPublicReview(r));
  }
  private toPublicReview(r: LocalDB['reviews'][number]): PublicReview {
    const reviewer = this.db.profiles.find((p) => p.id === r.reviewerId);
    return {
      id: r.id,
      bookingId: r.bookingId ?? '',
      reviewerId: r.reviewerId,
      reviewerName: reviewer?.name ?? 'Odd Job user',
      reviewerAvatarUrl: reviewer?.avatarUrl ?? null,
      role: r.role,
      rating: r.rating,
      body: r.body,
      tags: [...r.tags],
      jobTitle: r.jobTitle,
      publishedAt: r.publishedAt!,
      amended: !!r.amendedAt,
    };
  }

  /** Positive tags mentioned at least twice, once someone has at least three published reviews in that role. */
  private highlights(userId: ID): ProfileHighlight[] {
    const out: ProfileHighlight[] = [];
    for (const role of ['customer_to_worker', 'worker_to_customer'] as const) {
      const rs = this.db.reviews.filter((r) => r.revieweeId === userId && r.role === role && r.publishedAt && !r.removedAt);
      if (rs.length < HIGHLIGHT_MIN_REVIEWS) continue;
      const counts = new Map<string, number>();
      for (const r of rs) for (const t of r.tags) if (tagAllowed(role, 5, t)) counts.set(t, (counts.get(t) ?? 0) + 1);
      [...counts.entries()]
        .filter(([, n]) => n >= HIGHLIGHT_MIN_MENTIONS)
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 4)
        .forEach(([tag, count]) => out.push({ role, tag, count }));
    }
    return out;
  }

  private jobSummary(j: JobRow): JobSummary {
    return {
      id: j.id,
      title: j.title,
      categoryId: j.categoryId ?? 'other',
      description: j.description,
      priceCents: j.priceCents ?? 0,
      pricing: j.pricing ?? 'fixed',
      durationMinutes: j.durationMinutes ?? 0,
      endAt: j.endAt,
      dailyMinutes: j.dailyMinutes,
      scheduleNotes: j.scheduleNotes,
      bonusCents: j.bonusCents,
      bonusWindowMinutes: j.bonusWindowMinutes,
      mode: j.mode ?? 'in_person',
      locality: j.mode === 'remote' ? null : j.locality,
      scheduleType: j.scheduleType ?? 'flexible',
      scheduledAt: j.scheduledAt,
      deadline: j.deadline,
      status: j.status,
      isDemo: j.isDemo,
      customerId: j.customerId,
      publishedAt: j.publishedAt,
      createdAt: j.createdAt,
      coverPhotoUrl: j.photos[0] ?? null,
    };
  }

  private appSummary(a: ApplicationRow): ApplicationSummary {
    return {
      id: a.id,
      jobId: a.jobId,
      workerId: a.workerId,
      status: a.status,
      amountCents: a.amountCents,
      awaiting: a.awaiting,
      message: a.message,
      isAlternativeOffer: a.isAlternativeOffer,
      termsVersion: a.termsVersion,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    };
  }

  private bookingSummary(b: BookingRow): BookingSummary {
    return {
      id: b.id,
      jobId: b.jobId,
      customerId: b.customerId,
      workerId: b.workerId,
      status: b.status,
      amountCents: b.amountCents,
      feeCents: b.feeCents,
      totalCents: b.totalCents,
      startRequestedBy: b.startRequestedBy,
      startRequestedAt: b.startRequestedAt,
      startedAt: b.startedAt,
      sessionStartedAt: b.sessionStartedAt,
      sessionsCompleted: b.sessionsCompleted,
      bonusCents: b.bonusCents,
      bonusFeeCents: b.bonusFeeCents,
      bonusDeadline: b.bonusDeadline,
      bonusStatus: b.bonusStatus,
      bonusRefundAt: b.bonusRefundAt,
      bonusDisputeReason: b.bonusDisputeReason,
      bonusNote: b.bonusNote,
      completionRequestedAt: b.completionRequestedAt,
      autoReleaseAt: b.autoReleaseAt,
      completedAt: b.completedAt,
      cancelledAt: b.cancelledAt,
      cancelReason: b.cancelReason,
      reviewDeadline: b.reviewDeadline,
      createdAt: b.createdAt,
    };
  }

  /** Who may see this job at all? */
  private canSeeJob(uid: ID, j: JobRow): boolean {
    if (j.customerId === uid) return true;
    if (j.isDemo && j.demoOwner !== uid) return false;
    if (j.status === 'open') return !this.isBlocked(uid, j.customerId);
    // Non-open jobs: only people involved
    return this.db.applications.some((a) => a.jobId === j.id && a.workerId === uid) || this.profile(uid).isAdmin;
  }

  private activeBookingForJob(jobId: ID) {
    return this.db.bookings.find((b) => b.jobId === jobId && b.status !== 'cancelled') ?? null;
  }

  // ───────────────────────────── Profiles ─────────────────────────────
  getProfileDetails(uid: ID, userId: ID): ProfileDetails {
    const p = this.profile(userId);
    if (p.deletionRequestedAt && uid !== userId) fail('This profile is no longer available.', 'not_found');
    const { seedCompletedJobs: _s, demoSeededAt: _d, deletionRequestedAt: _x, ...profile } = p;
    return {
      profile: { ...profile, phone: uid === userId ? p.phone : null },
      qualifications: this.db.qualifications.filter((q) => q.userId === userId),
      portfolio: this.db.portfolio.filter((q) => q.userId === userId),
      stats: {
        completedJobs: this.completedJobs(userId),
        jobsPosted: this.db.jobs.filter((j) => j.customerId === userId && j.status !== 'draft').length,
        workerRating: this.rating(userId, 'customer_to_worker'),
        customerRating: this.rating(userId, 'worker_to_customer'),
      },
      reviews: this.publicReviews(userId),
      highlights: this.highlights(userId),
    };
  }

  getMyProfile(uid: ID): Profile {
    const { seedCompletedJobs: _s, demoSeededAt: _d, deletionRequestedAt: _x, ...p } = this.profile(uid);
    return p;
  }

  updateProfile(uid: ID, patch: ProfilePatch): Profile {
    const p = this.profile(uid);
    if (patch.name !== undefined) {
      if (patch.name.trim().length < 2) fail('Please enter your name.');
      p.name = patch.name.trim().slice(0, 60);
    }
    if (patch.bio !== undefined) p.bio = patch.bio.slice(0, 500);
    if (patch.phone !== undefined) p.phone = patch.phone ? patch.phone.trim().slice(0, 30) : null;
    if (patch.locality !== undefined) {
      if (patch.locality && !LOCALITY_NAMES.includes(patch.locality)) fail('Please choose a locality from the list.');
      p.locality = patch.locality;
    }
    if (patch.skills !== undefined) p.skills = patch.skills.map((s) => s.trim().slice(0, 40)).filter(Boolean).slice(0, 20);
    if (patch.avatarUrl !== undefined) p.avatarUrl = patch.avatarUrl;
    if (patch.businessName !== undefined) p.businessName = patch.businessName?.trim().slice(0, 80) || null;
    if (patch.businessInfo !== undefined) p.businessInfo = patch.businessInfo?.trim().slice(0, 300) || null;
    this.changed();
    return this.getMyProfile(uid);
  }

  addQualification(uid: ID, q: { title: string; issuer: string | null; year: number | null }) {
    if (q.title.trim().length < 2) fail('Please enter the qualification name.');
    if (q.year != null && (q.year < 1950 || q.year > this.clock().getFullYear())) fail('Please enter a valid year.');
    if (this.db.qualifications.filter((x) => x.userId === uid).length >= 20) fail('You can add up to 20 qualifications.');
    const row = { id: uuid(), userId: uid, title: q.title.trim().slice(0, 100), issuer: q.issuer?.trim().slice(0, 100) || null, year: q.year };
    this.db.qualifications.push(row);
    this.changed();
    return row;
  }
  removeQualification(uid: ID, id: ID) {
    this.db.qualifications = this.db.qualifications.filter((q) => !(q.id === id && q.userId === uid));
    this.changed();
  }
  addPortfolioItem(uid: ID, p: { photoUrl: string; title: string; description: string | null }) {
    if (p.title.trim().length < 2) fail('Please add a short title.');
    if (this.db.portfolio.filter((x) => x.userId === uid).length >= 24) fail('You can add up to 24 portfolio items.');
    const row = { id: uuid(), userId: uid, photoUrl: p.photoUrl, title: p.title.trim().slice(0, 80), description: p.description?.trim().slice(0, 300) || null };
    this.db.portfolio.push(row);
    this.changed();
    return row;
  }
  removePortfolioItem(uid: ID, id: ID) {
    this.db.portfolio = this.db.portfolio.filter((q) => !(q.id === id && q.userId === uid));
    this.changed();
  }
  requestAccountDeletion(uid: ID) {
    const p = this.profile(uid);
    const activeBookings = this.db.bookings.some((b) => (b.customerId === uid || b.workerId === uid) && ACTIVE_BOOKING.includes(b.status));
    if (activeBookings) fail('Please complete or cancel your active bookings before deleting your account.');
    p.deletionRequestedAt = this.nowIso();
    p.name = 'Deleted user';
    p.bio = '';
    p.phone = null;
    p.avatarUrl = null;
    p.skills = [];
    for (const j of this.db.jobs) if (j.customerId === uid && (j.status === 'open' || j.status === 'draft')) j.status = 'withdrawn';
    for (const a of this.db.applications) if (a.workerId === uid && ACTIVE_APP.includes(a.status)) a.status = 'withdrawn';
    this.db.users = this.db.users.filter((u) => u.id !== uid);
    this.db.session = null;
    this.audit(uid, 'account_deleted', 'profile', uid);
    this.changed();
  }

  // ───────────────────────────── Marketplace ─────────────────────────────
  listMarketplace(uid: ID): JobSummary[] {
    return this.db.jobs
      .filter((j) => j.status === 'open' && j.customerId !== uid && this.canSeeJob(uid, j))
      .map((j) => this.jobSummary(j));
  }

  getJob(uid: ID, jobId: ID): JobDetails {
    const j = this.job(jobId);
    if (!this.canSeeJob(uid, j)) fail('This job is no longer available.', 'not_found');
    const isOwner = j.customerId === uid;
    const booking = this.activeBookingForJob(j.id);
    const isBookedWorker = !!booking && booking.workerId === uid;
    const mine = this.db.applications
      .filter((a) => a.jobId === j.id && a.workerId === uid)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
    return {
      ...this.jobSummary(j),
      photos: j.photos.map((url, i) => ({ id: `${j.id}-${i}`, url, position: i })),
      customer: this.person(j.customerId),
      customerReviews: this.publicReviews(j.customerId).filter((r) => r.role === 'worker_to_customer').slice(0, 5),
      address: j.mode === 'in_person' && (isOwner || (isBookedWorker && booking!.status !== 'cancelled')) ? j.address : null,
      termsVersion: j.termsVersion,
      myApplication: mine ? this.appSummary(mine) : null,
      applicationCount: isOwner ? this.db.applications.filter((a) => a.jobId === j.id && ACTIVE_APP.includes(a.status)).length : 0,
      booking: booking && (isOwner || isBookedWorker) ? this.bookingSummary(booking) : null,
      isOwner,
    };
  }

  // ───────────────────────────── Drafts & publishing ─────────────────────────────
  saveDraft(uid: ID, d: JobDraftInput): ID {
    const now = this.nowIso();
    let j = d.id ? this.db.jobs.find((x) => x.id === d.id) : undefined;
    if (j && (j.customerId !== uid || j.status !== 'draft')) fail('This draft can no longer be edited.');
    if (!j) {
      if (this.db.jobs.filter((x) => x.customerId === uid && x.status === 'draft').length >= 10) fail('You have 10 drafts already. Publish or delete one first.');
      j = {
        id: uuid(),
        customerId: uid,
        title: '',
        categoryId: null,
        description: '',
        photos: [],
        mode: null,
        locality: null,
        address: null,
        scheduleType: null,
        scheduledAt: null,
        deadline: null,
        durationMinutes: null,
        endAt: null,
        dailyMinutes: null,
        scheduleNotes: null,
        bonusCents: null,
        bonusWindowMinutes: null,
        priceCents: null,
        pricing: null,
        status: 'draft',
        termsVersion: 1,
        draftStep: 1,
        isDemo: false,
        demoOwner: null,
        demoApplicantsWanted: 0,
        demoRequestedAt: null,
        createdAt: now,
        updatedAt: now,
        publishedAt: null,
      };
      this.db.jobs.push(j);
    }
    j.title = d.title.slice(0, 80);
    j.categoryId = d.categoryId;
    j.description = d.description.slice(0, 2000);
    j.photos = d.photos.slice(0, 6);
    j.mode = d.mode;
    j.locality = d.locality;
    j.address = d.address ? d.address.slice(0, 200) : null;
    j.scheduleType = d.scheduleType;
    j.scheduledAt = d.scheduledAt;
    j.deadline = d.deadline;
    j.durationMinutes = d.durationMinutes;
    j.endAt = d.endAt ?? null;
    j.dailyMinutes = d.endAt ? d.dailyMinutes ?? null : null;
    j.scheduleNotes = d.scheduleNotes?.trim().slice(0, 200) || null;
    normaliseMultiDay(j);
    j.priceCents = d.priceCents;
    j.pricing = d.pricing;
    j.bonusCents = d.bonusCents ?? null;
    j.bonusWindowMinutes = d.bonusCents != null ? d.bonusWindowMinutes ?? null : null;
    j.draftStep = Math.min(Math.max(d.step, 1), 5);
    j.updatedAt = now;
    this.changed();
    return j.id;
  }

  getDraft(uid: ID, id: ID): JobDraftInput {
    const j = this.job(id);
    if (j.customerId !== uid || j.status !== 'draft') fail('This draft could not be found.', 'not_found');
    return {
      id: j.id,
      title: j.title,
      categoryId: j.categoryId,
      description: j.description,
      photos: j.photos,
      mode: j.mode,
      locality: j.locality,
      address: j.address ?? '',
      scheduleType: j.scheduleType,
      scheduledAt: j.scheduledAt,
      deadline: j.deadline,
      durationMinutes: j.durationMinutes,
      endAt: j.endAt,
      dailyMinutes: j.dailyMinutes,
      scheduleNotes: j.scheduleNotes,
      bonusCents: j.bonusCents,
      bonusWindowMinutes: j.bonusWindowMinutes,
      priceCents: j.priceCents,
      pricing: j.pricing,
      step: j.draftStep,
    };
  }

  listDrafts(uid: ID): DraftSummary[] {
    return this.db.jobs
      .filter((j) => j.customerId === uid && j.status === 'draft')
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((j) => ({ id: j.id, title: j.title || 'Untitled job', step: j.draftStep, updatedAt: j.updatedAt }));
  }

  deleteDraft(uid: ID, id: ID) {
    const j = this.job(id);
    if (j.customerId !== uid || j.status !== 'draft') fail('Only drafts can be deleted.');
    this.db.jobs = this.db.jobs.filter((x) => x.id !== id);
    this.changed();
  }

  /** Validates a complete listing. Same rules as the Postgres `validate_job` function. */
  validateListing(j: Pick<JobRow, 'title' | 'categoryId' | 'description' | 'mode' | 'locality' | 'address' | 'scheduleType' | 'scheduledAt' | 'deadline' | 'durationMinutes' | 'priceCents' | 'pricing'> & Partial<Pick<JobRow, 'endAt' | 'dailyMinutes' | 'bonusCents' | 'bonusWindowMinutes'>>) {
    if (!j.title || j.title.trim().length < 4) fail('Please give your job a short title (at least 4 characters).');
    const cat = this.db.categories.find((c) => c.id === j.categoryId);
    if (!cat || !cat.enabled) fail('Please choose a category.');
    if (!j.description || j.description.trim().length < 15) fail('Please describe the job in a little more detail (at least 15 characters).');
    if (j.mode !== 'in_person' && j.mode !== 'remote') fail('Please choose whether the job is in person or remote.');
    if (j.mode === 'in_person') {
      if (!j.locality || !LOCALITY_NAMES.includes(j.locality)) fail('Please choose a locality.');
      if (!j.address || j.address.trim().length < 3) fail('Please add the address or meeting point.');
    }
    if (!j.scheduleType || !['asap', 'scheduled', 'flexible'].includes(j.scheduleType)) fail('Please choose when the job needs doing.');
    const now = this.clock().getTime();
    if (j.scheduleType === 'scheduled') {
      if (!j.scheduledAt || isNaN(Date.parse(j.scheduledAt))) fail('Please choose a date and time.');
      if (Date.parse(j.scheduledAt!) < now - 5 * 60000) fail('The date and time must be in the future.');
      if (Date.parse(j.scheduledAt!) > now + 365 * 86400000) fail('Please choose a date within the next year.');
    }
    if (j.deadline) {
      if (isNaN(Date.parse(j.deadline)) || Date.parse(j.deadline) < now - 5 * 60000) fail('The deadline must be in the future.');
    }
    if (!j.durationMinutes || !Number.isInteger(j.durationMinutes) || j.durationMinutes < 15 || j.durationMinutes > 24 * 60 * 7)
      fail('Please enter an estimated duration of at least 15 minutes.');
    const md = multiDayProblem({ scheduleType: j.scheduleType, scheduledAt: j.scheduledAt, endAt: j.endAt ?? null, dailyMinutes: j.dailyMinutes ?? null, durationMinutes: j.durationMinutes });
    if (md) fail(md);
    if (j.pricing !== 'fixed' && j.pricing !== 'negotiable') fail('Please choose fixed price or negotiable.');
    if (j.priceCents == null || !Number.isInteger(j.priceCents) || j.priceCents < this.s.minJobCents)
      fail(`The minimum payment is ${euro(this.s.minJobCents, { compact: true })}.`);
    if (j.priceCents! > MAX_JOB_CENTS) fail('That amount is too high for the beta.');
    const bp = bonusProblem({ ...j, endAt: j.endAt ?? null, bonusCents: j.bonusCents ?? null, bonusWindowMinutes: j.bonusWindowMinutes ?? null });
    if (bp) fail(bp);
  }

  publishDraft(uid: ID, id: ID): ID {
    const j = this.job(id);
    if (j.customerId !== uid || j.status !== 'draft') fail('This draft can no longer be published.');
    this.validateListing(j);
    const now = this.nowIso();
    j.title = j.title.trim();
    j.description = j.description.trim();
    if (j.mode === 'remote') {
      j.locality = null;
      j.address = null;
    }
    j.status = 'open';
    j.publishedAt = now;
    j.updatedAt = now;
    // Three simulated applicants will be generated for every newly published job.
    j.demoApplicantsWanted = 3;
    j.demoRequestedAt = now;
    this.audit(uid, 'job_published', 'job', j.id);
    this.changed();
    return j.id;
  }

  editJob(uid: ID, jobId: ID, patch: JobEditPatch) {
    const j = this.job(jobId);
    if (j.customerId !== uid) fail('You can only edit your own jobs.', 'forbidden');
    if (j.status !== 'open') fail('Only open listings can be edited.');
    const next = { ...j, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) } as JobRow;
    if (next.mode === 'remote') {
      next.locality = null;
      next.address = null;
    }
    if (!next.endAt) next.dailyMinutes = null;
    if (next.bonusCents == null) next.bonusWindowMinutes = null;
    next.scheduleNotes = next.scheduleNotes?.trim().slice(0, 200) || null;
    normaliseMultiDay(next);
    this.validateListing(next);
    const material: (keyof JobEditPatch)[] = ['bonusCents', 'bonusWindowMinutes', 'priceCents', 'pricing', 'durationMinutes', 'endAt', 'dailyMinutes', 'scheduleNotes', 'scheduleType', 'scheduledAt', 'deadline', 'locality', 'address', 'description', 'categoryId', 'title'];
    const changedMaterial = material.some((k) => (next as unknown as Record<string, unknown>)[k] !== (j as unknown as Record<string, unknown>)[k]);
    Object.assign(j, next, { updatedAt: this.nowIso() });
    if (changedMaterial) {
      j.termsVersion += 1;
      // Existing applications cannot silently be accepted under changed terms.
      for (const a of this.db.applications.filter((x) => x.jobId === j.id && ACTIVE_APP.includes(x.status))) {
        a.status = 'outdated';
        a.awaiting = null;
        a.updatedAt = this.nowIso();
        this.notify(a.workerId, 'job_updated', 'A job you applied for changed', `“${j.title}” was updated. Please review the new details and apply again if you are still interested.`, `/job/${j.id}`);
      }
    }
    this.audit(uid, 'job_edited', 'job', j.id, { material: changedMaterial });
    this.changed();
  }

  withdrawJob(uid: ID, jobId: ID) {
    const j = this.job(jobId);
    if (j.customerId !== uid) fail('You can only withdraw your own jobs.', 'forbidden');
    if (j.status !== 'open') fail('Only open listings can be withdrawn. For booked jobs, cancel the booking instead.');
    j.status = 'withdrawn';
    j.updatedAt = this.nowIso();
    for (const a of this.db.applications.filter((x) => x.jobId === j.id && ACTIVE_APP.includes(x.status))) {
      a.status = 'unsuccessful';
      a.awaiting = null;
      a.updatedAt = this.nowIso();
      this.notify(a.workerId, 'cancellation', 'Job withdrawn', `“${j.title}” was withdrawn by the customer.`, `/job/${j.id}`);
    }
    this.audit(uid, 'job_withdrawn', 'job', j.id);
    this.changed();
  }

  // ───────────────────────────── My jobs ─────────────────────────────
  listHiring(uid: ID): HiringItem[] {
    return this.db.jobs
      .filter((j) => j.customerId === uid && j.status !== 'draft')
      .sort((a, b) => ((b.publishedAt ?? b.createdAt) < (a.publishedAt ?? a.createdAt) ? -1 : 1))
      .map((j) => {
        const apps = this.db.applications.filter((a) => a.jobId === j.id);
        const booking =
          this.activeBookingForJob(j.id) ??
          this.db.bookings.filter((b) => b.jobId === j.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] ??
          null;
        return {
          job: this.jobSummary(j),
          applicationCount: apps.filter((a) => ACTIVE_APP.includes(a.status)).length,
          awaitingResponseCount: apps.filter((a) => a.status === 'pending' && a.awaiting === 'customer').length,
          booking: booking ? this.bookingSummary(booking) : null,
          worker: booking ? this.person(booking.workerId) : null,
        };
      });
  }

  listWorking(uid: ID): WorkingItem[] {
    return this.db.applications
      .filter((a) => a.workerId === uid)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((a) => {
        const j = this.job(a.jobId);
        const booking = this.db.bookings.find((b) => b.applicationId === a.id) ?? null;
        const payout = booking ? this.db.payouts.find((p) => p.bookingId === booking.id) ?? null : null;
        return {
          application: this.appSummary(a),
          job: this.jobSummary(j),
          customer: this.person(j.customerId),
          booking: booking ? this.bookingSummary(booking) : null,
          payout: payout ? { ...payout } : null,
        };
      });
  }

  // ───────────────────────────── Applications & offers ─────────────────────────────
  applyToJob(uid: ID, input: { jobId: ID; amountCents: number | null; message: string | null; termsVersion: number }): ID {
    const j = this.job(input.jobId);
    if (!this.canSeeJob(uid, j)) fail('This job is no longer available.', 'not_found');
    if (j.customerId === uid) fail('You can’t apply for your own job.');
    if (j.status !== 'open') fail('This job is no longer accepting applications.');
    if (this.isBlocked(uid, j.customerId)) fail('You can’t apply for this job.');
    if (input.termsVersion !== j.termsVersion) fail('This job was just updated. Please review the latest details before applying.', 'terms_changed');
    const existing = this.db.applications.find((a) => a.jobId === j.id && a.workerId === uid && (ACTIVE_APP.includes(a.status) || a.status === 'selected'));
    if (existing) fail('You have already applied for this job.', 'duplicate');
    const recent = this.db.applications.filter((a) => a.workerId === uid && Date.parse(a.createdAt) > this.clock().getTime() - 60000);
    if (recent.length >= 10) fail('You are applying very quickly. Please wait a minute and try again.', 'rate_limited');

    let amount = j.priceCents!;
    let message: string | null = input.message?.trim() || null;
    let isAlt = false;
    if (j.pricing === 'fixed') {
      if (input.amountCents != null && input.amountCents !== j.priceCents) fail('This is a fixed-price job. You can only apply for the advertised amount.');
      message = null;
    } else if (input.amountCents != null && input.amountCents !== j.priceCents) {
      if (!Number.isInteger(input.amountCents) || input.amountCents < this.s.minJobCents)
        fail(`Offers must be at least ${euro(this.s.minJobCents, { compact: true })}.`);
      if (input.amountCents > MAX_JOB_CENTS) fail('That offer is too high for the beta.');
      if (!message || message.length < 5) fail('Please add a short explanation for your offer.');
      amount = input.amountCents;
      isAlt = true;
    }
    if (message && message.length > 300) message = message.slice(0, 300);
    const now = this.nowIso();
    const a: ApplicationRow = {
      id: uuid(),
      jobId: j.id,
      workerId: uid,
      status: 'pending',
      amountCents: amount,
      awaiting: 'customer',
      message,
      isAlternativeOffer: isAlt,
      termsVersion: j.termsVersion,
      createdAt: now,
      updatedAt: now,
    };
    this.db.applications.push(a);
    this.db.offers.push({ id: uuid(), applicationId: a.id, byRole: 'worker', amountCents: amount, message, createdAt: now });
    const worker = this.profile(uid);
    if (isAlt) {
      this.notify(j.customerId, 'offer_new', 'New offer', `${worker.name} offered ${euro(amount)} for “${j.title}”.`, `/application/${a.id}`);
    } else {
      this.notify(j.customerId, 'application_new', 'New application', `${worker.name} applied for “${j.title}”.`, `/manage/${j.id}`);
    }
    this.changed();
    return a.id;
  }

  withdrawApplication(uid: ID, appId: ID) {
    const a = this.app(appId);
    if (a.workerId !== uid) fail('You can only withdraw your own applications.', 'forbidden');
    if (!ACTIVE_APP.includes(a.status)) fail('This application can no longer be withdrawn.');
    a.status = 'withdrawn';
    a.awaiting = null;
    a.updatedAt = this.nowIso();
    this.changed();
  }

  listApplicants(uid: ID, jobId: ID): ApplicantListItem[] {
    const j = this.job(jobId);
    if (j.customerId !== uid) fail('Only the customer can see applications for this job.', 'forbidden');
    return this.db.applications
      .filter((a) => a.jobId === jobId)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
      .map((a) => ({ ...this.appSummary(a), worker: this.person(a.workerId) }));
  }

  getApplication(uid: ID, appId: ID): ApplicationDetails {
    const a = this.app(appId);
    const j = this.job(a.jobId);
    const viewerRole = a.workerId === uid ? 'worker' : j.customerId === uid ? 'customer' : null;
    if (!viewerRole) fail('You don’t have access to this application.', 'forbidden');
    const booking = this.db.bookings.find((b) => b.applicationId === a.id);
    return {
      ...this.appSummary(a),
      job: this.jobSummary(j),
      worker: this.person(a.workerId),
      customer: this.person(j.customerId),
      offers: this.db.offers.filter((o) => o.applicationId === a.id).sort((x, y) => (x.createdAt < y.createdAt ? -1 : 1)),
      viewerRole: viewerRole!,
      bookingId: booking?.id ?? null,
    };
  }

  makeOffer(uid: ID, appId: ID, amountCents: number, message: string | null) {
    const a = this.app(appId);
    const j = this.job(a.jobId);
    if (j.status !== 'open') fail('This job is no longer open.');
    if (j.pricing !== 'negotiable') fail('This job has a fixed price, so offers can’t be changed.');
    if (!Number.isInteger(amountCents) || amountCents < this.s.minJobCents) fail(`Offers must be at least ${euro(this.s.minJobCents, { compact: true })}.`);
    if (amountCents > MAX_JOB_CENTS) fail('That offer is too high for the beta.');
    const msg = message?.trim().slice(0, 300) || null;
    const now = this.nowIso();
    if (j.customerId === uid) {
      if (a.status !== 'pending' || a.awaiting !== 'customer') fail('You can’t make a counteroffer right now.');
      if (amountCents === a.amountCents) fail('Your counteroffer must be a different amount. To agree, select this applicant instead.');
      a.status = 'countered';
      a.awaiting = 'worker';
      a.amountCents = amountCents;
      a.updatedAt = now;
      this.db.offers.push({ id: uuid(), applicationId: a.id, byRole: 'customer', amountCents, message: msg, createdAt: now });
      this.notify(a.workerId, 'counteroffer', 'Counteroffer received', `${this.profile(uid).name} offered ${euro(amountCents)} for “${j.title}”.`, `/application/${a.id}`);
    } else if (a.workerId === uid) {
      if (a.status !== 'countered' || a.awaiting !== 'worker') fail('You can’t revise your offer right now.');
      if (!msg || msg.length < 5) fail('Please add a short explanation for your offer.');
      a.status = 'pending';
      a.awaiting = 'customer';
      a.amountCents = amountCents;
      a.message = msg;
      a.isAlternativeOffer = amountCents !== j.priceCents;
      a.updatedAt = now;
      this.db.offers.push({ id: uuid(), applicationId: a.id, byRole: 'worker', amountCents, message: msg, createdAt: now });
      this.notify(j.customerId, 'offer_new', 'Revised offer', `${this.profile(uid).name} proposed ${euro(amountCents)} for “${j.title}”.`, `/application/${a.id}`);
    } else fail('You don’t have access to this application.', 'forbidden');
    this.changed();
  }

  acceptCounteroffer(uid: ID, appId: ID) {
    const a = this.app(appId);
    const j = this.job(a.jobId);
    if (a.workerId !== uid) fail('Only the applicant can accept this counteroffer.', 'forbidden');
    if (a.status !== 'countered' || a.awaiting !== 'worker') fail('There is no counteroffer to accept.');
    if (j.status !== 'open') fail('This job is no longer open.');
    const now = this.nowIso();
    a.status = 'pending';
    a.awaiting = 'customer';
    a.isAlternativeOffer = a.amountCents !== j.priceCents;
    a.message = `Accepted your counteroffer of ${euro(a.amountCents)}.`;
    a.updatedAt = now;
    this.db.offers.push({ id: uuid(), applicationId: a.id, byRole: 'worker', amountCents: a.amountCents, message: 'Accepted the counteroffer.', createdAt: now });
    this.notify(j.customerId, 'offer_accepted', 'Counteroffer accepted', `${this.profile(uid).name} accepted ${euro(a.amountCents)} for “${j.title}”. You can now book them.`, `/application/${a.id}`);
    this.changed();
  }

  declineCounteroffer(uid: ID, appId: ID) {
    const a = this.app(appId);
    const j = this.job(a.jobId);
    if (a.workerId !== uid) fail('Only the applicant can decline this counteroffer.', 'forbidden');
    if (a.status !== 'countered') fail('There is no counteroffer to decline.');
    a.status = 'withdrawn';
    a.awaiting = null;
    a.updatedAt = this.nowIso();
    this.notify(j.customerId, 'offer_new', 'Counteroffer declined', `${this.profile(uid).name} declined your counteroffer for “${j.title}”.`, `/manage/${j.id}`);
    this.changed();
  }

  declineApplication(uid: ID, appId: ID) {
    const a = this.app(appId);
    const j = this.job(a.jobId);
    if (j.customerId !== uid) fail('Only the customer can decline applications.', 'forbidden');
    if (!ACTIVE_APP.includes(a.status)) fail('This application is no longer active.');
    a.status = 'declined';
    a.awaiting = null;
    a.updatedAt = this.nowIso();
    this.notify(a.workerId, 'application_declined', 'Application update', `Your application for “${j.title}” was not selected this time.`, `/job/${j.id}`);
    this.changed();
  }

  // ───────────────────────────── Checkout (simulated) ─────────────────────────────
  startCheckout(uid: ID, appId: ID, idempotencyKey: string): Payment {
    const existing = this.db.payments.find((p) => p.idempotencyKey === idempotencyKey && p.customerId === uid);
    if (existing) return this.paymentView(existing);
    const a = this.app(appId);
    const j = this.job(a.jobId);
    if (j.customerId !== uid) fail('Only the customer can book this job.', 'forbidden');
    if (j.status !== 'open' || this.activeBookingForJob(j.id)) fail('This job has already been booked.', 'already_booked');
    if (a.status !== 'pending' || a.awaiting !== 'customer') fail('This applicant can’t be booked right now.');
    if (a.termsVersion !== j.termsVersion) fail('The job changed after this person applied.');
    // The fee is based on the most the customer could pay (job payment + conditional bonus).
    const bonus = j.bonusCents ?? 0;
    if (bonus > maxBonusCents(a.amountCents)) fail('The bonus is more than half the agreed payment. Lower the bonus on the job, or agree a higher payment.');
    const fee = bookingFeeCents(a.amountCents + bonus, this.s);
    const now = this.nowIso();
    const p = {
      id: uuid(),
      jobId: j.id,
      applicationId: a.id,
      customerId: uid,
      workerId: a.workerId,
      amountCents: a.amountCents,
      bonusCents: bonus,
      feeCents: fee,
      totalCents: a.amountCents + bonus + fee,
      status: 'pending' as const,
      provider: 'simulated' as const,
      createdAt: now,
      updatedAt: now,
      idempotencyKey,
    };
    this.db.payments.push(p);
    this.changed();
    return this.paymentView(p);
  }

  private paymentView(p: LocalDB['payments'][number]): Payment {
    const { idempotencyKey: _k, updatedAt: _u, ...rest } = p;
    return { ...rest };
  }

  confirmPayment(uid: ID, paymentId: ID, outcome: 'succeed' | 'fail'): { bookingId: ID | null; status: 'succeeded' | 'failed' } {
    const p = this.db.payments.find((x) => x.id === paymentId);
    if (!p || p.customerId !== uid) fail('Payment not found.', 'not_found');
    if (p!.status === 'succeeded') {
      const b = this.db.bookings.find((x) => x.paymentId === p!.id);
      return { bookingId: b?.id ?? null, status: 'succeeded' };
    }
    if (p!.status !== 'pending') fail('This payment has already been processed. Please start again.');
    const now = this.nowIso();
    if (outcome === 'fail') {
      p!.status = 'failed';
      p!.updatedAt = now;
      this.audit(uid, 'payment_failed', 'payment', p!.id);
      this.changed();
      return { bookingId: null, status: 'failed' };
    }
    const a = this.app(p!.applicationId);
    const j = this.job(p!.jobId);
    // Re-check everything at the moment of payment (atomic in Postgres via row locks).
    if (j.status !== 'open' || this.activeBookingForJob(j.id)) {
      p!.status = 'failed';
      p!.updatedAt = now;
      this.changed();
      fail('This job has already been booked. You have not been charged.', 'already_booked');
    }
    if (a.status !== 'pending' || a.awaiting !== 'customer' || a.amountCents !== p!.amountCents || (j.bonusCents ?? 0) !== p!.bonusCents || a.termsVersion !== j.termsVersion) {
      p!.status = 'failed';
      p!.updatedAt = now;
      this.changed();
      fail('The offer changed before payment. You have not been charged.', 'stale');
    }
    p!.status = 'succeeded';
    p!.updatedAt = now;
    const booking: BookingRow = {
      id: uuid(),
      jobId: j.id,
      applicationId: a.id,
      paymentId: p!.id,
      customerId: j.customerId,
      workerId: a.workerId,
      status: 'confirmed',
      amountCents: p!.amountCents,
      feeCents: p!.feeCents,
      totalCents: p!.totalCents,
      startRequestedBy: null,
      startRequestedAt: null,
      startedAt: null,
      sessionStartedAt: null,
      sessionsCompleted: 0,
      bonusCents: p!.bonusCents,
      bonusFeeCents: p!.bonusCents ? p!.feeCents - bookingFeeCents(p!.amountCents, this.s) : 0,
      bonusDeadline: p!.bonusCents && j.bonusWindowMinutes ? new Date(this.clock().getTime() + j.bonusWindowMinutes * 60000).toISOString() : null,
      bonusStatus: p!.bonusCents ? 'pending' : 'none',
      bonusRefundAt: null,
      bonusDisputeReason: null,
      bonusNote: null,
      completionRequestedAt: null,
      autoReleaseAt: null,
      reminderSentAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      cancelledBy: null,
      reviewDeadline: null,
      reviewsClosedAt: null,
      createdAt: now,
    };
    this.db.bookings.push(booking);
    this.db.payouts.push({ id: uuid(), bookingId: booking.id, workerId: a.workerId, amountCents: p!.amountCents, status: 'pending', releasedCents: 0, refundedCents: 0, updatedAt: now });
    j.status = 'booked';
    j.updatedAt = now;
    a.status = 'selected';
    a.awaiting = null;
    a.updatedAt = now;
    for (const other of this.db.applications.filter((x) => x.jobId === j.id && x.id !== a.id && ACTIVE_APP.includes(x.status))) {
      other.status = 'unsuccessful';
      other.awaiting = null;
      other.updatedAt = now;
      this.notify(other.workerId, 'application_unsuccessful', 'Job filled', `“${j.title}” has been filled. Thanks for applying.`, `/job/${j.id}`);
    }
    const conv = { id: uuid(), bookingId: booking.id, customerId: j.customerId, workerId: a.workerId, createdAt: now, lastMessageAt: now };
    this.db.conversations.push(conv);
    this.systemMessage(conv.id, `Booking confirmed. ${euro(booking.amountCents)} is secured for this job (simulated). Messaging is now open.`);
    const worker = this.profile(a.workerId);
    const customer = this.profile(j.customerId);
    this.notify(j.customerId, 'payment_confirmed', 'Payment confirmed (simulated)', `You booked ${worker.name} for “${j.title}”. Total ${euro(booking.totalCents)}.`, `/booking/${booking.id}`);
    this.notify(a.workerId, 'booking_confirmed', 'You’re booked!', `${customer.name} booked you for “${j.title}”. ${euro(booking.amountCents)} is secured.`, `/booking/${booking.id}`);
    this.audit(uid, 'payment_succeeded', 'payment', p!.id, { bookingId: booking.id });
    this.changed();
    return { bookingId: booking.id, status: 'succeeded' };
  }

  // ───────────────────────────── Bookings ─────────────────────────────
  private party(uid: ID, b: BookingRow): 'customer' | 'worker' {
    if (b.customerId === uid) return 'customer';
    if (b.workerId === uid) return 'worker';
    return fail('You don’t have access to this booking.', 'forbidden');
  }

  getBooking(uid: ID, bookingId: ID): BookingDetails {
    const b = this.booking(bookingId);
    const role = this.profile(uid).isAdmin && b.customerId !== uid && b.workerId !== uid ? 'customer' : this.party(uid, b);
    const j = this.job(b.jobId);
    const payout = this.db.payouts.find((p) => p.bookingId === b.id) ?? null;
    const dispute = this.db.disputes.filter((d) => d.bookingId === b.id).sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0] ?? null;
    const conv = this.convForBooking(b.id);
    const otherId = role === 'customer' ? b.workerId : b.customerId;
    const mine = this.db.reviews.find((r) => r.bookingId === b.id && r.reviewerId === uid);
    const theirs = this.db.reviews.find((r) => r.bookingId === b.id && r.reviewerId === otherId);
    const windowClosed = !!b.reviewsClosedAt || (!!b.reviewDeadline && Date.parse(b.reviewDeadline) <= this.clock().getTime());
    return {
      ...this.bookingSummary(b),
      job: this.jobSummary(j),
      customer: this.person(b.customerId),
      worker: this.person(b.workerId),
      viewerRole: role,
      address: j.mode === 'in_person' && b.status !== 'cancelled' ? j.address : null,
      payout: payout ? { ...payout } : null,
      dispute: dispute ? { ...dispute } : null,
      conversationId: conv?.id ?? null,
      review: {
        canReview: b.status === 'completed' && !mine && !windowClosed,
        submitted: !!mine,
        myReview: mine ? { rating: mine.rating, body: mine.body, tags: [...mine.tags] } : null,
        theirReview: theirs && theirs.publishedAt && !theirs.removedAt ? this.toPublicReview(theirs) : null,
        theirReviewDispute: theirs ? this.disputeView(this.db.reviewDisputes.find((d) => d.reviewId === theirs.id && d.raisedBy === uid)) : null,
        theirSubmitted: !!theirs,
        windowClosed,
      },
      mySafetyReports: this.db.reports
        .filter((r) => r.kind === 'safety' && r.bookingId === b.id && r.reporterId === uid)
        .map((r) => ({ id: r.id, category: r.targetType === 'booking' ? r.reason.split(':')[0] : 'other', status: r.status, createdAt: r.createdAt })),
    };
  }

  private disputeView(d: LocalDB['reviewDisputes'][number] | undefined): ReviewDispute | null {
    if (!d) return null;
    const { originalBody: _o, ...rest } = d;
    return { ...rest };
  }

  private release(b: BookingRow, actor: ID | null, reason: string) {
    const payout = this.db.payouts.find((p) => p.bookingId === b.id)!;
    if (payout.status !== 'pending') fail('This payment has already been released.', 'already_released');
    const now = this.nowIso();
    payout.status = 'released';
    payout.releasedCents = payout.amountCents;
    payout.updatedAt = now;
    // ASAP bonus: decided by when the worker asked for completion (a slow confirmation never costs the worker the bonus).
    this.decideBonus(b, b.completionRequestedAt ? Date.parse(b.completionRequestedAt) : this.clock().getTime());
    let bonusLine = '';
    if (b.bonusStatus === 'earned') {
      payout.releasedCents += b.bonusCents;
      b.bonusStatus = 'released';
      bonusLine = ` plus the ${euro(b.bonusCents)} completion bonus`;
    } else if (b.bonusStatus === 'missed') {
      b.bonusRefundAt = new Date(this.clock().getTime() + this.s.completionWindowHours * 3600000).toISOString();
    }
    b.status = 'completed';
    b.completedAt = now;
    b.autoReleaseAt = null;
    b.reviewDeadline = new Date(this.clock().getTime() + this.s.reviewWindowDays * 86400000).toISOString();
    const j = this.job(b.jobId);
    j.status = 'completed';
    j.updatedAt = now;
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Job completed. ${euro(b.amountCents)}${bonusLine} has been released to the worker (simulated).`);
    this.notify(b.workerId, 'payment_released', 'Payment released (simulated)', `${euro(b.amountCents)}${bonusLine} for “${j.title}” has been released to you.`, `/booking/${b.id}`);
    if (b.bonusStatus === 'missed' && conv)
      this.systemMessage(conv.id, `The ${euro(b.bonusCents)} completion bonus wasn’t earned. It will be refunded to the customer (simulated) in ${this.s.completionWindowHours} hours unless the worker disputes it.`);
    this.notify(b.customerId, 'payment_released', 'Job complete', `“${j.title}” is complete. Payment has been released.`, `/booking/${b.id}`);
    this.notify(b.workerId, 'review_reminder', 'Leave a review', `How was working with ${this.profile(b.customerId).name}?`, `/review/${b.id}`);
    this.notify(b.customerId, 'review_reminder', 'Leave a review', `How did ${this.profile(b.workerId).name} do?`, `/review/${b.id}`);
    this.audit(actor, 'payout_released', 'booking', b.id, { reason });
  }

  /** Settles a pending ASAP bonus as earned or missed, using the time the work was finished. */
  private decideBonus(b: BookingRow, finishedAt: number) {
    if (b.bonusStatus !== 'pending') return;
    b.bonusStatus = b.bonusDeadline && finishedAt <= Date.parse(b.bonusDeadline) ? 'earned' : 'missed';
    this.audit(null, 'bonus_' + b.bonusStatus, 'booking', b.id);
  }

  private refundBonus(b: BookingRow) {
    if (b.bonusStatus === 'none' || b.bonusStatus === 'released' || b.bonusStatus === 'refunded') return;
    b.bonusStatus = 'refunded';
    b.bonusRefundAt = null;
  }

  /** The worker disputes a bonus that was withheld (only during the 48-hour hold). */
  disputeBonus(uid: ID, bookingId: ID, reason: string) {
    const b = this.booking(bookingId);
    if (b.workerId !== uid) fail('Only the worker can dispute a withheld bonus.', 'forbidden');
    if (b.bonusStatus === 'disputed') fail('You have already disputed this bonus.', 'duplicate');
    if (b.bonusStatus !== 'missed' || b.status !== 'completed' || !b.bonusRefundAt) fail('There is no withheld bonus to dispute on this booking.');
    if (Date.parse(b.bonusRefundAt!) <= this.clock().getTime()) fail('The 48 hours to dispute this bonus have passed.');
    if (reason.trim().length < 10) fail('Please explain briefly why the bonus should be paid (at least 10 characters).');
    b.bonusStatus = 'disputed';
    b.bonusDisputeReason = reason.trim().slice(0, 500);
    b.bonusRefundAt = null;
    const j = this.job(b.jobId);
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, 'The worker has disputed the withheld completion bonus. Odd Job will review it; the bonus stays secured until then.');
    this.notify(b.customerId, 'dispute', 'Bonus disputed', `${this.profile(uid).name} disputed the withheld bonus for “${j.title}”. It stays secured while Odd Job reviews it.`, `/booking/${b.id}`);
    this.audit(uid, 'bonus_disputed', 'booking', b.id);
    this.changed();
  }

  adminResolveBonus(uid: ID, bookingId: ID, outcome: 'pay' | 'refund', note: string) {
    this.requireAdmin(uid);
    const b = this.booking(bookingId);
    if (b.bonusStatus !== 'disputed') fail('This bonus isn’t under dispute.');
    if (outcome !== 'pay' && outcome !== 'refund') fail('Please choose pay or refund.');
    if (note.trim().length < 3) fail('Please add a short note explaining the decision.');
    const payout = this.db.payouts.find((p) => p.bookingId === b.id)!;
    if (outcome === 'pay') {
      payout.releasedCents += b.bonusCents;
      payout.updatedAt = this.nowIso();
      b.bonusStatus = 'released';
    } else b.bonusStatus = 'refunded';
    b.bonusNote = note.trim().slice(0, 500);
    const j = this.job(b.jobId);
    const msg = outcome === 'pay' ? `The ${euro(b.bonusCents)} completion bonus for “${j.title}” was paid to the worker (simulated).` : `The ${euro(b.bonusCents)} completion bonus for “${j.title}” was refunded to the customer (simulated).`;
    this.notify(b.workerId, 'dispute', 'Bonus dispute decided', msg, `/booking/${b.id}`);
    this.notify(b.customerId, 'dispute', 'Bonus dispute decided', msg, `/booking/${b.id}`);
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Bonus dispute decided by Odd Job: ${outcome === 'pay' ? 'bonus paid to the worker' : 'bonus refunded to the customer'}.`);
    this.audit(uid, 'bonus_resolved', 'booking', b.id, { outcome });
    this.changed();
  }

  completeJob(uid: ID, bookingId: ID) {
    const b = this.booking(bookingId);
    if (b.customerId !== uid) fail('Only the customer can confirm the job is complete.', 'forbidden');
    if (b.status === 'completed') fail('This job is already complete.', 'already_released');
    if (b.status === 'disputed') fail('This booking is under dispute. Payment release is paused until it is resolved.');
    if (!['confirmed', 'in_progress', 'completion_requested'].includes(b.status)) fail('This booking can’t be completed.');
    this.release(b, uid, 'customer_confirmed');
    this.changed();
  }

  requestCompletion(uid: ID, bookingId: ID, note: string | null, attachment: { url: string; name: string; kind: 'image' | 'file' } | null) {
    const b = this.booking(bookingId);
    if (b.workerId !== uid) fail('Only the worker can request completion.', 'forbidden');
    if (b.status === 'confirmed') fail('Start the job first: tap “Start job” on the booking.');
    if (b.status !== 'in_progress') fail(b.status === 'completion_requested' ? 'You have already requested completion.' : 'Completion can’t be requested for this booking.');
    const now = this.clock();
    b.status = 'completion_requested';
    b.sessionStartedAt = null;
    b.completionRequestedAt = now.toISOString();
    this.decideBonus(b, now.getTime());
    b.autoReleaseAt = new Date(now.getTime() + this.s.completionWindowHours * 3600000).toISOString();
    const conv = this.convForBooking(b.id);
    if (conv && (note?.trim() || attachment)) {
      this.db.messages.push({
        id: uuid(),
        conversationId: conv.id,
        senderId: uid,
        kind: 'deliverable',
        body: note?.trim().slice(0, 1000) || null,
        attachmentUrl: attachment?.url ?? null,
        attachmentName: attachment?.name ?? null,
        attachmentType: attachment?.kind ?? null,
        createdAt: now.toISOString(),
        readAt: null,
      });
    }
    if (conv) this.systemMessage(conv.id, `The worker has asked for the job to be marked complete. Payment will be released automatically in ${this.s.completionWindowHours} hours unless a dispute is raised.`);
    const j = this.job(b.jobId);
    this.notify(b.customerId, 'completion_requested', 'Completion requested', `${this.profile(uid).name} says “${j.title}” is done. Please confirm or raise a dispute within ${this.s.completionWindowHours} hours.`, `/booking/${b.id}`);
    this.changed();
  }

  raiseDispute(uid: ID, bookingId: ID, input: { reason: string; description: string | null; attachmentUrl: string | null }) {
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (!['confirmed', 'in_progress', 'completion_requested'].includes(b.status)) fail('A dispute can’t be raised for this booking.');
    if (input.reason.trim().length < 3) fail('Please choose a reason.');
    const now = this.nowIso();
    this.db.disputes.push({
      id: uuid(),
      bookingId: b.id,
      raisedBy: uid,
      reason: input.reason.trim().slice(0, 100),
      description: input.description?.trim().slice(0, 1000) || null,
      attachmentUrl: input.attachmentUrl,
      status: 'open',
      resolution: null,
      settlementWorkerCents: null,
      resolutionNote: null,
      createdAt: now,
      resolvedAt: null,
    });
    b.status = 'disputed';
    b.autoReleaseAt = null; // pause automatic release
    const j = this.job(b.jobId);
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, 'A dispute has been raised. Payment release is paused while Odd Job reviews it.');
    this.notify(b.customerId, 'dispute', 'Dispute raised', `A dispute was raised for “${j.title}”. Payment release is paused.`, `/booking/${b.id}`);
    this.notify(b.workerId, 'dispute', 'Dispute raised', `A dispute was raised for “${j.title}”. Payment release is paused.`, `/booking/${b.id}`);
    this.audit(uid, 'dispute_raised', 'booking', b.id);
    this.changed();
  }

  cancelBooking(uid: ID, bookingId: ID, reason: string) {
    const b = this.booking(bookingId);
    const role = this.party(uid, b);
    if (b.status !== 'confirmed')
      fail(
        b.status === 'disputed'
          ? 'This booking is under dispute and can’t be cancelled.'
          : b.status === 'in_progress' || b.status === 'completion_requested'
            ? 'The job has already started. If it can’t be finished, raise a dispute so a partial payment can be agreed.'
            : 'This booking can’t be cancelled.',
      );
    if (reason.trim().length < 3) fail('Please give a short reason.');
    const payout = this.db.payouts.find((p) => p.bookingId === b.id)!;
    if (payout.status !== 'pending') fail('Payment has already been released.');
    const now = this.nowIso();
    payout.status = 'refunded';
    payout.refundedCents = payout.amountCents;
    payout.updatedAt = now;
    const pay = this.db.payments.find((p) => p.id === b.paymentId)!;
    pay.status = 'refunded';
    pay.updatedAt = now;
    this.refundBonus(b);
    b.status = 'cancelled';
    b.cancelledAt = now;
    b.cancelledBy = uid;
    b.cancelReason = reason.trim().slice(0, 300);
    b.autoReleaseAt = null;
    const j = this.job(b.jobId);
    j.status = 'cancelled';
    j.updatedAt = now;
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Booking cancelled by the ${role}. The customer has been refunded ${euro(b.totalCents)} (simulated).`);
    const other = role === 'customer' ? b.workerId : b.customerId;
    this.notify(other, 'cancellation', 'Booking cancelled', `“${j.title}” was cancelled. Reason: ${b.cancelReason}`, `/booking/${b.id}`);
    this.notify(uid, 'cancellation', 'Booking cancelled', `You cancelled “${j.title}”. A simulated refund has been issued.`, `/booking/${b.id}`);
    this.audit(uid, 'booking_cancelled', 'booking', b.id, { reason });
    this.changed();
  }

  submitReview(uid: ID, bookingId: ID, rating: number, body: string | null, tags: string[] = []) {
    const b = this.booking(bookingId);
    const role = this.party(uid, b);
    if (b.status !== 'completed') fail('You can review once the job is complete.');
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail('Please choose a rating from 1 to 5 stars.');
    if (b.reviewsClosedAt || (b.reviewDeadline && Date.parse(b.reviewDeadline) <= this.clock().getTime())) fail('The review window for this job has closed.');
    if (this.db.reviews.some((r) => r.bookingId === b.id && r.reviewerId === uid)) fail('You have already reviewed this job.', 'duplicate');
    const reviewRole = role === 'customer' ? 'customer_to_worker' : 'worker_to_customer';
    const cleanTags = [...new Set(tags ?? [])];
    if (cleanTags.length > MAX_REVIEW_TAGS) fail(`Choose up to ${MAX_REVIEW_TAGS} tags.`);
    if (cleanTags.some((t) => !tagAllowed(reviewRole, rating, t))) fail('One of the tags doesn’t match your rating. Please check your choices.');
    const now = this.nowIso();
    const j = this.job(b.jobId);
    this.db.reviews.push({
      id: uuid(),
      bookingId: b.id,
      reviewerId: uid,
      revieweeId: role === 'customer' ? b.workerId : b.customerId,
      role: role === 'customer' ? 'customer_to_worker' : 'worker_to_customer',
      rating,
      body: body?.trim().slice(0, 1000) || null,
      tags: cleanTags,
      jobTitle: j.title,
      createdAt: now,
      publishedAt: null,
      removedAt: null,
      amendedAt: null,
    });
    const both = this.db.reviews.filter((r) => r.bookingId === b.id);
    if (both.length === 2) this.publishReviews(b);
    this.changed();
  }

  private publishReviews(b: BookingRow) {
    const now = this.nowIso();
    const j = this.job(b.jobId);
    for (const r of this.db.reviews.filter((x) => x.bookingId === b.id && !x.publishedAt)) {
      r.publishedAt = now;
      this.notify(r.revieweeId, 'review_published', 'New review', `${this.profile(r.reviewerId).name} reviewed you for “${j.title}”.`, `/user/${r.revieweeId}`);
    }
    b.reviewsClosedAt = now;
  }

  // ───────────────────────────── Messaging ─────────────────────────────
  private convAccess(uid: ID, convId: ID) {
    const c = this.db.conversations.find((x) => x.id === convId);
    if (!c || (c.customerId !== uid && c.workerId !== uid)) fail('Conversation not found.', 'not_found');
    return c!;
  }

  private convView(uid: ID, c: LocalDB['conversations'][number]): Conversation {
    const b = this.booking(c.bookingId);
    const j = this.job(b.jobId);
    const msgs = this.db.messages.filter((m) => m.conversationId === c.id);
    const last = msgs[msgs.length - 1];
    return {
      id: c.id,
      bookingId: b.id,
      jobId: j.id,
      jobTitle: j.title,
      other: this.person(c.customerId === uid ? c.workerId : c.customerId),
      lastMessage: last ? (last.body ?? (last.attachmentType === 'image' ? '📷 Photo' : '📎 Attachment')) : null,
      lastMessageAt: last?.createdAt ?? c.lastMessageAt,
      unreadCount: msgs.filter((m) => m.senderId && m.senderId !== uid && !m.readAt).length,
      locked: b.status === 'cancelled',
      bookingStatus: b.status,
      ...this.archiveState(uid, c),
    };
  }

  /** Anything unresolved keeps a chat in Active: an open dispute, or (Beta 2.0) an open safety report. */
  private convHasOpenIssue(c: LocalDB['conversations'][number]): boolean {
    const b = this.booking(c.bookingId);
    return (
      b.status === 'disputed' ||
      this.db.disputes.some((d) => d.bookingId === b.id && d.status === 'open') ||
      this.db.reports.some((r) => r.kind === 'safety' && r.bookingId === b.id && r.status === 'open')
    );
  }

  /**
   * Per-person archive state. Archived when the person archived it by hand, or
   * automatically 7 days after the job completed — unless they restored it, an
   * issue is unresolved, the booking is still active, or the other person has
   * written since it was archived.
   */
  private archiveState(uid: ID, c: LocalDB['conversations'][number]): { archived: boolean; canArchive: boolean; hasOpenIssue: boolean } {
    const b = this.booking(c.bookingId);
    const hasOpenIssue = this.convHasOpenIssue(c);
    const finished = b.status === 'completed' || b.status === 'cancelled';
    const canArchive = finished && !hasOpenIssue;
    if (!canArchive) return { archived: false, canArchive, hasOpenIssue };
    const st = this.db.conversationStates.find((x) => x.userId === uid && x.conversationId === c.id);
    const lastFromOther = [...this.db.messages].reverse().find((m) => m.conversationId === c.id && m.senderId && m.senderId !== uid);
    if (st?.archivedAt && (!st.restoredAt || st.archivedAt > st.restoredAt)) {
      const archived = !lastFromOther || lastFromOther.createdAt <= st.archivedAt;
      return { archived, canArchive, hasOpenIssue };
    }
    if (st?.restoredAt) return { archived: false, canArchive, hasOpenIssue };
    const autoAt = b.status === 'completed' && b.completedAt ? Date.parse(b.completedAt) + AUTO_ARCHIVE_DAYS * 86400000 : null;
    const archived = autoAt != null && autoAt <= this.clock().getTime() && (!lastFromOther || Date.parse(lastFromOther.createdAt) <= autoAt);
    return { archived, canArchive, hasOpenIssue };
  }

  archiveConversation(uid: ID, convId: ID) {
    const c = this.convAccess(uid, convId);
    const st0 = this.archiveState(uid, c);
    if (!st0.canArchive) fail(st0.hasOpenIssue ? 'Chats with an unresolved dispute or safety report stay in Active.' : 'You can archive a chat once the job is completed or cancelled.');
    const now = this.nowIso();
    const st = this.db.conversationStates.find((x) => x.userId === uid && x.conversationId === c.id);
    if (st) st.archivedAt = now;
    else this.db.conversationStates.push({ userId: uid, conversationId: c.id, archivedAt: now, restoredAt: null });
    this.changed();
  }

  restoreConversation(uid: ID, convId: ID) {
    const c = this.convAccess(uid, convId);
    const now = this.nowIso();
    const st = this.db.conversationStates.find((x) => x.userId === uid && x.conversationId === c.id);
    if (st) st.restoredAt = now;
    else this.db.conversationStates.push({ userId: uid, conversationId: c.id, archivedAt: null, restoredAt: now });
    this.changed();
  }

  listConversations(uid: ID): Conversation[] {
    return this.db.conversations
      .filter((c) => c.customerId === uid || c.workerId === uid)
      .map((c) => this.convView(uid, c))
      .sort((a, b) => ((b.lastMessageAt ?? '') < (a.lastMessageAt ?? '') ? -1 : 1));
  }

  getConversation(uid: ID, convId: ID): { conversation: Conversation; messages: Message[] } {
    const c = this.convAccess(uid, convId);
    return {
      conversation: this.convView(uid, c),
      messages: this.db.messages.filter((m) => m.conversationId === c.id).map((m) => ({ ...m })),
    };
  }

  sendMessage(uid: ID, convId: ID, input: { body: string | null; attachmentUrl: string | null; attachmentName: string | null; attachmentType: 'image' | 'file' | null }) {
    const c = this.convAccess(uid, convId);
    const b = this.booking(c.bookingId);
    if (b.status === 'cancelled') fail('This booking was cancelled, so messaging is closed.');
    const body = input.body?.trim() || null;
    if (!body && !input.attachmentUrl) fail('Type a message first.');
    if (body && body.length > 2000) fail('Messages can be up to 2,000 characters.');
    const recent = this.db.messages.filter((m) => m.senderId === uid && Date.parse(m.createdAt) > this.clock().getTime() - 10000);
    if (recent.length >= 15) fail('You are sending messages very quickly. Please slow down.', 'rate_limited');
    const now = this.nowIso();
    this.db.messages.push({
      id: uuid(),
      conversationId: c.id,
      senderId: uid,
      kind: 'text',
      body,
      attachmentUrl: input.attachmentUrl,
      attachmentName: input.attachmentName,
      attachmentType: input.attachmentType,
      createdAt: now,
      readAt: null,
    });
    c.lastMessageAt = now;
    const other = c.customerId === uid ? c.workerId : c.customerId;
    const j = this.job(b.jobId);
    // Collapse message notifications: one unread per conversation.
    const existing = this.db.notifications.find((n) => n.userId === other && n.type === 'message_new' && n.link === `/chat/${c.id}` && !n.readAt);
    if (existing) {
      existing.body = `${this.profile(uid).name}: ${body ?? 'sent an attachment'}`.slice(0, 140);
      existing.createdAt = now;
    } else {
      this.notify(other, 'message_new', `Message about “${j.title}”`, `${this.profile(uid).name}: ${body ?? 'sent an attachment'}`.slice(0, 140), `/chat/${c.id}`);
    }
    this.changed();
  }

  markConversationRead(uid: ID, convId: ID) {
    const c = this.convAccess(uid, convId);
    const now = this.nowIso();
    let n = 0;
    for (const m of this.db.messages) if (m.conversationId === c.id && m.senderId && m.senderId !== uid && !m.readAt) {
      m.readAt = now;
      n++;
    }
    for (const no of this.db.notifications) if (no.userId === uid && no.link === `/chat/${c.id}` && !no.readAt) {
      no.readAt = now;
      n++;
    }
    if (n) this.changed();
  }

  // ───────────────────────────── Notifications ─────────────────────────────
  listNotifications(uid: ID): AppNotification[] {
    return this.db.notifications
      .filter((n) => n.userId === uid)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
      .slice(0, 100)
      .map(({ isDemo: _d, ...n }) => n);
  }
  markNotificationRead(uid: ID, id: ID) {
    const n = this.db.notifications.find((x) => x.id === id && x.userId === uid);
    if (n && !n.readAt) {
      n.readAt = this.nowIso();
      this.changed();
    }
  }
  markAllNotificationsRead(uid: ID) {
    const now = this.nowIso();
    for (const n of this.db.notifications) if (n.userId === uid && !n.readAt) n.readAt = now;
    this.changed();
  }
  unreadCounts(uid: ID) {
    const notifications = this.db.notifications.filter((n) => n.userId === uid && !n.readAt).length;
    const myConvs = new Set(this.db.conversations.filter((c) => c.customerId === uid || c.workerId === uid).map((c) => c.id));
    const messages = this.db.messages.filter((m) => myConvs.has(m.conversationId) && m.senderId && m.senderId !== uid && !m.readAt).length;
    return { notifications, messages };
  }

  // ───────────────────────────── Safety ─────────────────────────────
  report(uid: ID, targetType: string, targetId: ID, reason: string) {
    if (reason.trim().length < 3) fail('Please tell us briefly what is wrong.');
    if (this.db.reports.filter((r) => r.reporterId === uid && Date.parse(r.createdAt) > this.clock().getTime() - 3600000).length >= 10)
      fail('You have sent a lot of reports recently. Please try again later.', 'rate_limited');
    this.db.reports.push({ id: uuid(), reporterId: uid, targetType, targetId, reason: reason.trim().slice(0, 500), createdAt: this.nowIso(), kind: 'general', bookingId: null, status: 'open', closedAt: null, closedNote: null });
    this.changed();
  }

  /** A safety concern about a booking. Stays open (and keeps the chat in Active) until Odd Job closes it. */
  reportSafety(uid: ID, bookingId: ID, input: { category: string; description: string }) {
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (!SAFETY_CATEGORIES.some((c) => c.id === input.category)) fail('Please choose what happened.');
    if (this.db.reports.filter((r) => r.reporterId === uid && Date.parse(r.createdAt) > this.clock().getTime() - 3600000).length >= 10)
      fail('You have sent a lot of reports recently. Please try again later.', 'rate_limited');
    const other = b.customerId === uid ? b.workerId : b.customerId;
    const id = uuid();
    this.db.reports.push({
      id,
      reporterId: uid,
      targetType: 'booking',
      targetId: other,
      reason: input.description.trim() ? `${input.category}: ${input.description.trim().slice(0, 1000)}` : input.category,
      createdAt: this.nowIso(),
      kind: 'safety',
      bookingId: b.id,
      status: 'open',
      closedAt: null,
      closedNote: null,
    });
    this.audit(uid, 'safety_report', 'booking', b.id, { category: input.category });
    this.notify(uid, 'system', 'Safety report received', 'Thank you for telling us. Odd Job will review it. If you are in danger, call 112.', `/safety/${b.id}`);
    this.changed();
    return id;
  }

  // ───────────────────────────── Start job & sessions ─────────────────────────────
  /** First person taps "Start job"; the other confirms. Repeated taps are harmless. */
  requestStart(uid: ID, bookingId: ID) {
    const b = this.booking(bookingId);
    const role = this.party(uid, b);
    if (b.status === 'in_progress') return; // already started: just reopen the job screen
    if (b.status !== 'confirmed') fail('This job can’t be started now.');
    if (b.startRequestedBy && b.startRequestedBy !== uid) return this.confirmStart(uid, bookingId);
    if (b.startRequestedBy === uid) return; // no duplicate requests
    b.startRequestedBy = uid;
    b.startRequestedAt = this.nowIso();
    const j = this.job(b.jobId);
    const other = role === 'customer' ? b.workerId : b.customerId;
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `${this.profile(uid).name} is ready to start. Waiting for ${this.profile(other).name} to confirm.`);
    this.notify(other, 'system', 'Ready to start?', `${this.profile(uid).name} is ready to start “${j.title}”. Confirm to begin.`, `/booking/${b.id}`);
    this.changed();
  }

  confirmStart(uid: ID, bookingId: ID) {
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (b.status === 'in_progress') return;
    if (b.status !== 'confirmed') fail('This job can’t be started now.');
    if (!b.startRequestedBy) fail('Nobody has asked to start yet. Tap “Start job” to ask the other person.');
    if (b.startRequestedBy === uid) fail('Waiting for the other person to confirm the start.');
    const now = this.nowIso();
    b.status = 'in_progress';
    b.startedAt = now;
    b.sessionStartedAt = now;
    const j = this.job(b.jobId);
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Job started. “${j.title}” is now in progress.`);
    const other = b.customerId === uid ? b.workerId : b.customerId;
    this.notify(other, 'system', 'Job started', `“${j.title}” is now in progress.`, `/active/${b.id}`);
    this.audit(uid, 'job_started', 'booking', b.id);
    this.changed();
  }

  /** Multi-day jobs: end today's session without completing the job. */
  endSession(uid: ID, bookingId: ID) {
    const b = this.booking(bookingId);
    this.party(uid, b);
    const j = this.job(b.jobId);
    if (!j.endAt) fail('Only multi-day jobs have daily sessions.');
    if (b.status !== 'in_progress' || !b.sessionStartedAt) fail('There is no session running.');
    b.sessionStartedAt = null;
    b.sessionsCompleted += 1;
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Day ${b.sessionsCompleted} finished. The job continues — it isn’t complete yet.`);
    this.changed();
  }

  resumeSession(uid: ID, bookingId: ID) {
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (b.status !== 'in_progress' || b.sessionStartedAt) fail('The job is already running.');
    b.sessionStartedAt = this.nowIso();
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Day ${b.sessionsCompleted + 1} started.`);
    this.changed();
  }

  // ───────────────────────────── Review disputes ─────────────────────────────
  disputeReview(uid: ID, reviewId: ID, input: { reason: string; explanation: string; evidenceUrl: string | null }) {
    const r = this.db.reviews.find((x) => x.id === reviewId);
    if (!r || r.revieweeId !== uid) fail('You can only dispute reviews about you.', 'forbidden');
    if (!r!.publishedAt || r!.removedAt) fail('This review isn’t published.');
    if (this.db.reviewDisputes.some((d) => d.reviewId === reviewId)) fail('You have already disputed this review.', 'duplicate');
    if (!REVIEW_DISPUTE_REASONS.some((x) => x.id === input.reason)) fail('Please choose a reason.');
    if (input.explanation.trim().length < 20) fail('Please explain the problem in a little more detail (at least 20 characters).');
    const now = this.nowIso();
    this.db.reviewDisputes.push({
      id: uuid(),
      reviewId: r!.id,
      raisedBy: uid,
      reason: input.reason as ReviewDispute['reason'],
      explanation: input.explanation.trim().slice(0, 1000),
      evidenceUrl: input.evidenceUrl,
      status: 'submitted',
      outcome: null,
      adminNote: null,
      simulated: false,
      createdAt: now,
      updatedAt: now,
      originalBody: r!.body,
    });
    this.audit(uid, 'review_disputed', 'review', r!.id, { reason: input.reason });
    this.changed();
  }

  /** Admin (or, for demo-written reviews, the beta simulator) decides. Reviews are hidden, never deleted. */
  private decideReviewDispute(actor: ID | null, disputeId: ID, action: 'start' | 'keep' | 'amend' | 'remove', note: string, amendedBody: string | null, simulated: boolean) {
    const d = this.db.reviewDisputes.find((x) => x.id === disputeId);
    if (!d) fail('Review dispute not found.', 'not_found');
    if (d!.status === 'resolved' || d!.status === 'rejected') fail('This review dispute has already been decided.');
    const r = this.db.reviews.find((x) => x.id === d!.reviewId)!;
    const now = this.nowIso();
    if (action === 'start') {
      if (d!.status !== 'submitted') fail('This review dispute is already under review.');
      d!.status = 'under_review';
    } else {
      if (note.trim().length < 3) fail('Please add a short note explaining the decision.');
      if (action === 'amend') {
        const nb = amendedBody?.trim() ?? '';
        if (nb.length < 3) fail('Please enter the amended review text.');
        r.body = nb.slice(0, 1000);
        r.amendedAt = now;
      }
      if (action === 'remove') r.removedAt = now;
      d!.status = action === 'keep' ? 'rejected' : 'resolved';
      d!.outcome = action === 'keep' ? 'kept' : action === 'amend' ? 'amended' : 'removed';
      d!.adminNote = note.trim().slice(0, 500);
      const msg = action === 'keep' ? 'The review stays as it is.' : action === 'amend' ? 'The review text was amended.' : 'The review was removed from your profile.';
      this.notify(d!.raisedBy, 'review_published', 'Review dispute decided', `${msg}${simulated ? ' (Simulated beta decision.)' : ''}`, r.bookingId ? `/booking/${r.bookingId}` : null);
    }
    d!.simulated = d!.simulated || simulated;
    d!.updatedAt = now;
    this.audit(actor, 'review_dispute_' + action, 'review_dispute', d!.id, { simulated });
  }

  adminReviewDispute(uid: ID, disputeId: ID, action: 'start' | 'keep' | 'amend' | 'remove', note: string, amendedBody: string | null) {
    this.requireAdmin(uid);
    this.decideReviewDispute(uid, disputeId, action, note, amendedBody, false);
    this.changed();
  }

  adminCloseReport(uid: ID, reportId: ID, note: string) {
    this.requireAdmin(uid);
    const r = this.db.reports.find((x) => x.id === reportId);
    if (!r) fail('Report not found.', 'not_found');
    if (r!.status === 'closed') fail('This report is already closed.');
    if (note.trim().length < 3) fail('Please add a short note.');
    r!.status = 'closed';
    r!.closedAt = this.nowIso();
    r!.closedNote = note.trim().slice(0, 500);
    this.audit(uid, 'report_closed', 'report', r!.id);
    this.changed();
  }
  blockUser(uid: ID, other: ID) {
    if (uid === other) fail('You can’t block yourself.');
    if (!this.db.blocks.some((b) => b.blockerId === uid && b.blockedId === other)) this.db.blocks.push({ blockerId: uid, blockedId: other, createdAt: this.nowIso() });
    this.changed();
  }

  // ───────────────────────────── Timers ─────────────────────────────
  /** Processes everything that is due. Equivalent to the Postgres `run_due_tasks()` job. */
  tick() {
    const now = this.clock().getTime();
    let changed = false;
    for (const b of this.db.bookings) {
      if (b.status === 'completion_requested' && b.autoReleaseAt) {
        const due = Date.parse(b.autoReleaseAt);
        if (due <= now) {
          this.release(b, null, 'auto_release_48h');
          changed = true;
        } else if (!b.reminderSentAt && due - now <= 24 * 3600000) {
          b.reminderSentAt = this.nowIso();
          const j = this.job(b.jobId);
          this.notify(b.customerId, 'completion_reminder', 'Reminder: confirm completion', `Payment for “${j.title}” will be released automatically in about 24 hours unless you raise a dispute.`, `/booking/${b.id}`);
          changed = true;
        }
      }
      // ASAP bonus: the time limit passed before completion was requested.
      if (b.bonusStatus === 'pending' && b.bonusDeadline && Date.parse(b.bonusDeadline) < now && (b.status === 'confirmed' || b.status === 'in_progress')) {
        this.decideBonus(b, now);
        this.notify(b.workerId, 'system', 'Bonus time limit passed', `The completion bonus for “${this.job(b.jobId).title}” is no longer available. Your standard payment isn’t affected.`, `/booking/${b.id}`);
        changed = true;
      }
      // A bonus that wasn't earned is refunded after the 48-hour hold, unless the worker disputed it.
      if (b.bonusStatus === 'missed' && b.status === 'completed' && b.bonusRefundAt && Date.parse(b.bonusRefundAt) <= now) {
        b.bonusStatus = 'refunded';
        b.bonusRefundAt = null;
        const j = this.job(b.jobId);
        this.notify(b.customerId, 'payment_released', 'Bonus refunded (simulated)', `The ${euro(b.bonusCents)} bonus for “${j.title}” and its share of the booking fee (${euro(b.bonusFeeCents)}) were refunded to you.`, `/booking/${b.id}`);
        this.audit(null, 'bonus_refunded', 'booking', b.id);
        changed = true;
      }
      if (b.status === 'completed' && !b.reviewsClosedAt && b.reviewDeadline && Date.parse(b.reviewDeadline) <= now) {
        this.publishReviews(b); // publishes whatever was submitted; closes the window
        changed = true;
      }
    }
    if (changed) this.changed();
  }

  devAdvanceCompletion(uid: ID, bookingId: ID) {
    if (!this.s.betaToolsEnabled) fail('Beta tools are turned off.');
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (b.status !== 'completion_requested' || !b.autoReleaseAt) fail('There is no completion countdown running for this booking.');
    b.autoReleaseAt = new Date(this.clock().getTime() - 1000).toISOString();
    this.audit(uid, 'dev_advance_completion', 'booking', b.id);
    this.tick();
    this.changed();
  }

  devAdvanceReviews(uid: ID, bookingId: ID) {
    if (!this.s.betaToolsEnabled) fail('Beta tools are turned off.');
    const b = this.booking(bookingId);
    this.party(uid, b);
    if (b.status !== 'completed' || b.reviewsClosedAt) fail('There is no open review window for this booking.');
    b.reviewDeadline = new Date(this.clock().getTime() - 1000).toISOString();
    this.audit(uid, 'dev_advance_reviews', 'booking', b.id);
    this.tick();
    this.changed();
  }

  // ───────────────────────────── Demo ─────────────────────────────
  demoProfiles(): Profile[] {
    return this.db.profiles.filter((p) => p.isDemo).map((p) => this.getMyProfile(p.id));
  }

  demoSeedJobs(uid: ID, seeds: DemoJobSeed[]): ID[] {
    if (seeds.length > 3) fail('You can generate up to three demo jobs at a time.');
    for (const s of seeds) {
      const photos = s.photos ?? [];
      if (photos.length > 3 || photos.some((p) => !DEMO_STOCK_PHOTO.test(p))) fail('Demo jobs can only use the bundled demo photos.');
    }
    const me = this.profile(uid);
    const open = this.db.jobs.filter((j) => j.isDemo && j.demoOwner === uid && j.status === 'open');
    let excess = open.length + seeds.length - 12;
    if (excess > 0) {
      // Make room by retiring the caller's oldest open demo jobs that nobody has applied to.
      // Jobs with any application (and so any booking) are never touched.
      const untouched = open
        .filter((j) => !this.db.applications.some((a) => a.jobId === j.id))
        .sort((a, b) => (a.publishedAt ?? a.createdAt).localeCompare(b.publishedAt ?? b.createdAt));
      if (untouched.length < excess) fail('You already have plenty of open demo jobs. Reset your demo data first.');
      for (const j of untouched) {
        if (excess-- <= 0) break;
        j.status = 'withdrawn';
        j.updatedAt = this.nowIso();
      }
    }
    const ids: ID[] = [];
    const now = this.nowIso();
    for (const s of seeds) {
      const customer = this.profile(s.customerId);
      if (!customer.isDemo) fail('Demo jobs must belong to a demo customer.');
      const row: JobRow = {
        id: uuid(),
        customerId: customer.id,
        title: s.title,
        categoryId: s.categoryId,
        description: s.description,
        photos: [...(s.photos ?? [])],
        mode: s.mode,
        locality: s.mode === 'remote' ? null : s.locality,
        address: s.mode === 'remote' ? null : s.address,
        scheduleType: s.scheduleType,
        scheduledAt: s.scheduledAt,
        deadline: s.deadline,
        durationMinutes: s.durationMinutes,
        endAt: null,
        dailyMinutes: null,
        scheduleNotes: null,
        bonusCents: s.bonusCents ?? null,
        bonusWindowMinutes: s.bonusWindowMinutes ?? null,
        priceCents: s.priceCents,
        pricing: s.pricing,
        status: 'open',
        termsVersion: 1,
        draftStep: 5,
        isDemo: true,
        demoOwner: uid,
        demoApplicantsWanted: 0,
        demoRequestedAt: null,
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
      };
      this.validateListing(row);
      this.db.jobs.push(row);
      ids.push(row.id);
    }
    me.demoSeededAt = now;
    this.changed();
    return ids;
  }

  demoRequestApplicants(uid: ID, jobId: ID) {
    const j = this.job(jobId);
    if (j.customerId !== uid) fail('You can only request demo applicants for your own jobs.', 'forbidden');
    if (j.status !== 'open') fail('Demo applicants can only apply to open jobs.');
    const available = this.db.profiles.filter((p) => p.isDemo && !this.db.applications.some((a) => a.jobId === j.id && a.workerId === p.id)).length;
    if (available === 0) fail('Every demo worker has already applied for this job.');
    j.demoApplicantsWanted = this.db.applications.filter((a) => a.jobId === j.id && this.profile(a.workerId).isDemo).length + Math.min(3, available);
    j.demoRequestedAt = this.nowIso();
    this.changed();
  }

  demoState(uid: ID): DemoState {
    const isDemoUser = (id: ID) => this.db.profiles.find((p) => p.id === id)?.isDemo ?? false;
    const me = this.profile(uid);
    const myOpenJobs = this.db.jobs
      .filter((j) => j.customerId === uid && j.status === 'open' && !j.isDemo)
      .map((j) => ({
        id: j.id,
        title: j.title,
        categoryId: j.categoryId ?? 'other',
        priceCents: j.priceCents!,
        pricing: j.pricing!,
        publishedAt: j.publishedAt!,
        termsVersion: j.termsVersion,
        demoApplicantIds: this.db.applications.filter((a) => a.jobId === j.id && isDemoUser(a.workerId)).map((a) => a.workerId),
        demoApplicantsWanted: j.demoApplicantsWanted,
        demoRequestedAt: j.demoRequestedAt,
      }));
    const applications = this.db.applications
      .map((a) => ({ a, j: this.job(a.jobId) }))
      .filter(({ a, j }) => (j.customerId === uid && isDemoUser(a.workerId)) || (a.workerId === uid && isDemoUser(j.customerId)))
      .map(({ a, j }) => ({
        id: a.id,
        jobId: j.id,
        jobTitle: j.title,
        jobPriceCents: j.priceCents!,
        pricing: j.pricing!,
        status: a.status,
        awaiting: a.awaiting,
        amountCents: a.amountCents,
        demoRole: (a.workerId === uid ? 'customer' : 'worker') as 'customer' | 'worker',
        demoUserId: a.workerId === uid ? j.customerId : a.workerId,
        offerCount: this.db.offers.filter((o) => o.applicationId === a.id).length,
        updatedAt: a.updatedAt,
      }));
    const bookings = this.db.bookings
      .filter((b) => (b.customerId === uid && isDemoUser(b.workerId)) || (b.workerId === uid && isDemoUser(b.customerId)))
      .map((b) => {
        const demoUserId = b.customerId === uid ? b.workerId : b.customerId;
        const conv = this.convForBooking(b.id);
        const msgs = conv ? this.db.messages.filter((m) => m.conversationId === conv.id) : [];
        const lastFromCaller = [...msgs].reverse().find((m) => m.senderId === uid) ?? null;
        const lastMsg = msgs[msgs.length - 1];
        const j = this.job(b.jobId);
        return {
          id: b.id,
          jobTitle: j.title,
          categoryId: j.categoryId ?? 'other',
          status: b.status,
          demoRole: (b.customerId === uid ? 'worker' : 'customer') as 'worker' | 'customer',
          demoUserId,
          conversationId: conv?.id ?? null,
          createdAt: b.createdAt,
          startRequestedBy: b.startRequestedBy,
          startRequestedAt: b.startRequestedAt,
          startedAt: b.startedAt,
          completionRequestedAt: b.completionRequestedAt,
          completedAt: b.completedAt,
          demoReviewed: this.db.reviews.some((r) => r.bookingId === b.id && r.reviewerId === demoUserId),
          demoMessageCount: msgs.filter((m) => m.senderId === demoUserId).length,
          lastMessageFromCaller: lastFromCaller ? { id: lastFromCaller.id, body: lastFromCaller.body, createdAt: lastFromCaller.createdAt } : null,
          lastMessageAt: lastMsg?.createdAt ?? null,
          lastMessageSenderId: lastMsg?.senderId ?? null,
        };
      });
    const reviewDisputes = this.db.reviewDisputes
      .filter((d) => d.raisedBy === uid && isDemoUser(this.db.reviews.find((r) => r.id === d.reviewId)?.reviewerId ?? ''))
      .map((d) => ({ id: d.id, reviewerId: this.db.reviews.find((r) => r.id === d.reviewId)!.reviewerId, status: d.status, reason: d.reason, createdAt: d.createdAt, updatedAt: d.updatedAt }));
    return { now: this.nowIso(), myOpenJobs, applications, bookings, demoJobsSeeded: !!me.demoSeededAt, reviewDisputes };
  }

  /** Lets a demo user act — but only within the caller's own interactions. */
  demoAct(uid: ID, actorId: ID, action: DemoAction): ID | null {
    const actor = this.profile(actorId);
    if (!actor.isDemo) fail('Only demo users can be simulated.', 'forbidden');
    if (this.profile(uid).isDemo) fail('Not allowed.', 'forbidden');
    const appInvolvingCaller = (appId: ID) => {
      const a = this.app(appId);
      const j = this.job(a.jobId);
      const ok = (a.workerId === actorId && j.customerId === uid) || (j.customerId === actorId && a.workerId === uid && j.demoOwner === uid);
      if (!ok) fail('Not allowed.', 'forbidden');
      return a;
    };
    const bookingInvolvingCaller = (bookingId: ID) => {
      const b = this.booking(bookingId);
      const ok = (b.workerId === actorId && b.customerId === uid) || (b.customerId === actorId && b.workerId === uid);
      if (!ok) fail('Not allowed.', 'forbidden');
      return b;
    };
    switch (action.type) {
      case 'apply': {
        const j = this.job(action.jobId);
        if (j.customerId !== uid || j.isDemo) fail('Not allowed.', 'forbidden');
        const count = this.db.applications.filter((a) => a.jobId === j.id && this.profile(a.workerId).isDemo).length;
        if (count >= j.demoApplicantsWanted) fail('No more demo applicants were requested for this job.');
        return this.applyToJob(actorId, { jobId: j.id, amountCents: action.amountCents, message: action.message, termsVersion: j.termsVersion });
      }
      case 'counter':
        appInvolvingCaller(action.applicationId);
        this.makeOffer(actorId, action.applicationId, action.amountCents, action.message);
        return null;
      case 'accept_counter':
        appInvolvingCaller(action.applicationId);
        this.acceptCounteroffer(actorId, action.applicationId);
        return null;
      case 'decline_application':
        appInvolvingCaller(action.applicationId);
        this.declineApplication(actorId, action.applicationId);
        return null;
      case 'select_and_pay': {
        appInvolvingCaller(action.applicationId);
        const p = this.startCheckout(actorId, action.applicationId, `demo-${action.applicationId}`);
        return this.confirmPayment(actorId, p.id, 'succeed').bookingId;
      }
      case 'send_message': {
        const c = this.db.conversations.find((x) => x.id === action.conversationId);
        if (!c) fail('Conversation not found.', 'not_found');
        bookingInvolvingCaller(c!.bookingId);
        this.sendMessage(actorId, c!.id, { body: action.body, attachmentUrl: null, attachmentName: null, attachmentType: null });
        return null;
      }
      case 'request_completion':
        bookingInvolvingCaller(action.bookingId);
        this.requestCompletion(actorId, action.bookingId, action.note, null);
        return null;
      case 'complete':
        bookingInvolvingCaller(action.bookingId);
        this.completeJob(actorId, action.bookingId);
        return null;
      case 'review':
        bookingInvolvingCaller(action.bookingId);
        this.submitReview(actorId, action.bookingId, action.rating, action.body, action.tags ?? []);
        return null;
      case 'request_start':
        bookingInvolvingCaller(action.bookingId);
        this.requestStart(actorId, action.bookingId);
        return null;
      case 'confirm_start':
        bookingInvolvingCaller(action.bookingId);
        this.confirmStart(actorId, action.bookingId);
        return null;
      case 'progress_review_dispute': {
        // Simulated admin decision — only for the caller's dispute about a review written by this demo person.
        const d = this.db.reviewDisputes.find((x) => x.id === action.disputeId);
        const r = d ? this.db.reviews.find((x) => x.id === d.reviewId) : undefined;
        if (!d || !r || d.raisedBy !== uid || r.reviewerId !== actorId) fail('Not allowed.', 'forbidden');
        if (d!.status === 'submitted') this.decideReviewDispute(null, d!.id, 'start', '', null, true);
        else {
          const serious = ['offensive', 'harassment', 'private'].includes(d!.reason);
          this.decideReviewDispute(null, d!.id, serious ? 'remove' : 'keep', serious ? 'Simulated decision: the review breaks the review guidelines and was removed.' : 'Simulated decision: the review reflects the reviewer’s experience and follows the guidelines.', null, true);
        }
        this.changed();
        return null;
      }
    }
    return null;
  }

  /** Removes the caller's demo data only. Interactions between real testers are untouched. */
  demoReset(uid: ID) {
    const isDemoUser = (id: ID) => this.db.profiles.find((p) => p.id === id)?.isDemo ?? false;
    const demoJobIds = new Set(this.db.jobs.filter((j) => j.isDemo && j.demoOwner === uid).map((j) => j.id));
    // Applications by demo workers on the caller's real jobs
    const demoApps = this.db.applications.filter((a) => demoJobIds.has(a.jobId) || (isDemoUser(a.workerId) && this.job(a.jobId).customerId === uid));
    const demoAppIds = new Set(demoApps.map((a) => a.id));
    const demoBookings = this.db.bookings.filter((b) => demoAppIds.has(b.applicationId));
    const demoBookingIds = new Set(demoBookings.map((b) => b.id));
    const convIds = new Set(this.db.conversations.filter((c) => demoBookingIds.has(c.bookingId)).map((c) => c.id));
    // Caller's real jobs that were booked with a demo worker go back to being cancelled (kept for history).
    for (const b of demoBookings) {
      if (!demoJobIds.has(b.jobId)) {
        const j = this.job(b.jobId);
        if (j.status === 'booked' || j.status === 'completed') j.status = 'cancelled';
      }
    }
    this.db.messages = this.db.messages.filter((m) => !convIds.has(m.conversationId));
    this.db.conversations = this.db.conversations.filter((c) => !convIds.has(c.id));
    this.db.conversationStates = this.db.conversationStates.filter((x) => !convIds.has(x.conversationId));
    const goneReviews = new Set(this.db.reviews.filter((r) => r.bookingId && demoBookingIds.has(r.bookingId)).map((r) => r.id));
    this.db.reviewDisputes = this.db.reviewDisputes.filter((d) => !goneReviews.has(d.reviewId));
    this.db.reviews = this.db.reviews.filter((r) => !r.bookingId || !demoBookingIds.has(r.bookingId));
    this.db.reports = this.db.reports.filter((r) => !r.bookingId || !demoBookingIds.has(r.bookingId));
    this.db.disputes = this.db.disputes.filter((d) => !demoBookingIds.has(d.bookingId));
    this.db.payouts = this.db.payouts.filter((p) => !demoBookingIds.has(p.bookingId));
    this.db.payments = this.db.payments.filter((p) => !demoAppIds.has(p.applicationId));
    this.db.bookings = this.db.bookings.filter((b) => !demoBookingIds.has(b.id));
    this.db.offers = this.db.offers.filter((o) => !demoAppIds.has(o.applicationId));
    this.db.applications = this.db.applications.filter((a) => !demoAppIds.has(a.id));
    this.db.jobs = this.db.jobs.filter((j) => !demoJobIds.has(j.id));
    for (const j of this.db.jobs) if (j.customerId === uid) j.demoApplicantsWanted = 0;
    const linkGone = (link: string | null) => {
      if (!link) return false;
      const id = link.split('/')[2];
      return demoJobIds.has(id) || demoAppIds.has(id) || demoBookingIds.has(id) || convIds.has(id);
    };
    this.db.notifications = this.db.notifications.filter((n) => !(n.userId === uid && linkGone(n.link)));
    this.profile(uid).demoSeededAt = null;
    this.audit(uid, 'demo_reset', 'profile', uid);
    this.changed();
  }

  // ───────────────────────────── Admin ─────────────────────────────
  adminOverview(uid: ID): AdminOverview {
    this.requireAdmin(uid);
    const name = (id: ID) => this.db.profiles.find((p) => p.id === id)?.name ?? 'Unknown';
    const jobTitle = (id: ID) => this.db.jobs.find((j) => j.id === id)?.title ?? 'Unknown job';
    const fees = this.db.payments.filter((p) => p.status === 'succeeded').reduce((s, p) => s + p.feeCents, 0);
    return {
      testers: this.db.profiles.filter((p) => !p.isDemo).map((p) => ({ ...this.getMyProfile(p.id), email: this.db.users.find((u) => u.id === p.id)?.email ?? null })),
      jobs: this.db.jobs.filter((j) => j.status !== 'draft').map((j) => ({ ...this.jobSummary(j), customerName: name(j.customerId) })),
      applicationsCount: this.db.applications.length,
      bookings: this.db.bookings.map((b) => ({ ...this.bookingSummary(b), jobTitle: jobTitle(b.jobId), customerName: name(b.customerId), workerName: name(b.workerId) })),
      payments: this.db.payments.map((p) => ({ ...this.paymentView(p), jobTitle: jobTitle(p.jobId) })),
      simulatedFeesCollectedCents: fees,
      disputes: this.db.disputes.map((d) => {
        const b = this.booking(d.bookingId);
        return { ...d, jobTitle: jobTitle(b.jobId), raisedByName: name(d.raisedBy), amountCents: b.amountCents };
      }),
      reports: this.db.reports.map((r) => ({ id: r.id, reporterName: name(r.reporterId), targetType: r.targetType, targetId: r.targetId, reason: r.reason, createdAt: r.createdAt, kind: r.kind, bookingId: r.bookingId, status: r.status })),
      reviewDisputes: this.db.reviewDisputes.map((d) => {
        const r = this.db.reviews.find((x) => x.id === d.reviewId)!;
        return { ...this.disputeView(d)!, reviewRating: r.rating, reviewBody: r.body, reviewTags: [...r.tags], reviewerName: name(r.reviewerId), raisedByName: name(d.raisedBy), jobTitle: r.jobTitle, reviewRemoved: !!r.removedAt };
      }),
      demoCounts: {
        demoJobs: this.db.jobs.filter((j) => j.isDemo).length,
        demoApplications: this.db.applications.filter((a) => this.profile(a.workerId).isDemo).length,
        demoBookings: this.db.bookings.filter((b) => this.profile(b.workerId).isDemo || this.profile(b.customerId).isDemo).length,
      },
      categories: this.db.categories.map((c) => ({ ...c })),
      settings: { ...this.s },
    };
  }

  adminResolveDispute(uid: ID, disputeId: ID, outcome: 'refund' | 'release' | 'settlement', workerCents: number | null, note: string) {
    this.requireAdmin(uid);
    const d = this.db.disputes.find((x) => x.id === disputeId);
    if (!d) fail('Dispute not found.', 'not_found');
    if (d!.status !== 'open') fail('This dispute is already resolved.');
    const b = this.booking(d!.bookingId);
    if (b.status !== 'disputed') fail('This booking is not under dispute.');
    const payout = this.db.payouts.find((p) => p.bookingId === b.id)!;
    if (payout.status !== 'pending') fail('Funds for this booking have already been settled.');
    if (note.trim().length < 3) fail('Please add a short note explaining the decision.');
    const now = this.nowIso();
    const j = this.job(b.jobId);
    if (outcome === 'release') {
      b.status = 'completion_requested'; // so release() can move it to completed
      this.release(b, uid, 'dispute_release');
    } else if (outcome === 'refund') {
      this.refundBonus(b);
      payout.status = 'refunded';
      payout.refundedCents = payout.amountCents;
      payout.updatedAt = now;
      const pay = this.db.payments.find((p) => p.id === b.paymentId)!;
      pay.status = 'refunded';
      b.status = 'cancelled';
      b.cancelledAt = now;
      b.cancelReason = 'Dispute resolved with a refund';
      j.status = 'cancelled';
      this.notify(b.customerId, 'dispute', 'Dispute resolved', `You have been refunded for “${j.title}” (simulated).`, `/booking/${b.id}`);
      this.notify(b.workerId, 'dispute', 'Dispute resolved', `The dispute for “${j.title}” was resolved with a refund to the customer.`, `/booking/${b.id}`);
    } else {
      if (workerCents == null || !Number.isInteger(workerCents) || workerCents < 0 || workerCents > payout.amountCents) fail('Enter a settlement amount between €0 and the job amount.');
      payout.status = 'split';
      payout.releasedCents = workerCents!;
      payout.refundedCents = payout.amountCents - workerCents!;
      // A bonus already earned (completion was requested in time) is still paid; otherwise it is refunded.
      this.decideBonus(b, b.completionRequestedAt ? Date.parse(b.completionRequestedAt) : Infinity);
      if (b.bonusStatus === 'earned') {
        payout.releasedCents += b.bonusCents;
        b.bonusStatus = 'released';
      } else this.refundBonus(b);
      payout.updatedAt = now;
      b.status = 'completed';
      b.completedAt = now;
      b.reviewDeadline = new Date(this.clock().getTime() + this.s.reviewWindowDays * 86400000).toISOString();
      j.status = 'completed';
      this.notify(b.customerId, 'dispute', 'Dispute settled', `The dispute for “${j.title}” was settled. ${euro(payout.refundedCents)} refunded (simulated).`, `/booking/${b.id}`);
      this.notify(b.workerId, 'dispute', 'Dispute settled', `The dispute for “${j.title}” was settled. ${euro(workerCents!)} released to you (simulated).`, `/booking/${b.id}`);
    }
    d!.status = 'resolved';
    d!.resolution = outcome;
    d!.settlementWorkerCents = outcome === 'settlement' ? workerCents : null;
    d!.resolutionNote = note.trim().slice(0, 500);
    d!.resolvedAt = now;
    const conv = this.convForBooking(b.id);
    if (conv) this.systemMessage(conv.id, `Dispute resolved by Odd Job: ${outcome === 'refund' ? 'refund to customer' : outcome === 'release' ? 'payment released to worker' : 'settlement'}.`);
    this.audit(uid, 'dispute_resolved', 'dispute', d!.id, { outcome, workerCents });
    this.changed();
  }

  adminSetJobDisabled(uid: ID, jobId: ID, disabled: boolean) {
    this.requireAdmin(uid);
    const j = this.job(jobId);
    if (disabled) {
      if (j.status !== 'open') fail('Only open listings can be removed.');
      j.status = 'disabled';
      for (const a of this.db.applications.filter((x) => x.jobId === j.id && ACTIVE_APP.includes(x.status))) {
        a.status = 'unsuccessful';
        a.awaiting = null;
      }
      this.notify(j.customerId, 'system', 'Listing removed', `“${j.title}” was removed by Odd Job for breaching the beta guidelines.`, `/job/${j.id}`);
    } else {
      if (j.status !== 'disabled') fail('This listing is not removed.');
      j.status = 'open';
      j.termsVersion += 1;
    }
    this.audit(uid, disabled ? 'job_disabled' : 'job_enabled', 'job', j.id);
    this.changed();
  }

  adminUpdateSettings(uid: ID, patch: Partial<PlatformSettings>) {
    this.requireAdmin(uid);
    const next = { ...this.s, ...patch };
    if (next.bookingFeeBps < 0 || next.bookingFeeBps > 3000) fail('Booking fee must be between 0% and 30%.');
    if (next.minBookingFeeCents < 0 || next.minBookingFeeCents > 5000) fail('Minimum fee must be between €0 and €50.');
    if (next.minJobCents < 100) fail('Minimum job payment must be at least €1.');
    this.db.settings = next;
    this.audit(uid, 'settings_updated', 'settings', 'platform', patch as Record<string, unknown>);
    this.changed();
  }

  adminSetCategory(uid: ID, c: Category) {
    this.requireAdmin(uid);
    if (!/^[a-z0-9_-]{2,30}$/.test(c.id)) fail('Category id must be lowercase letters, numbers or dashes.');
    if (c.name.trim().length < 2) fail('Please enter a category name.');
    const i = this.db.categories.findIndex((x) => x.id === c.id);
    if (i >= 0) this.db.categories[i] = { ...c };
    else this.db.categories.push({ ...c });
    this.audit(uid, 'category_saved', 'category', c.id);
    this.changed();
  }
}
