import type { BonusStatus } from '../../../domain/bonus';
/**
 * Table shapes for the on-device (local demo mode) database.
 * They mirror the Postgres tables in supabase/migrations closely.
 */
import type {
  ApplicationStatus,
  BookingStatus,
  Category,
  Dispute,
  ID,
  JobMode,
  JobStatus,
  Message,
  NotificationType,
  Offer,
  Payment,
  Payout,
  PlatformSettings,
  PortfolioItem,
  PricingType,
  Profile,
  Qualification,
  ReviewDispute,
  ScheduleType,
} from '../../../domain/types';

export interface UserRow {
  id: ID;
  email: string;
  passwordHash: string;
}

export interface ProfileRow extends Profile {
  seedCompletedJobs: number;
  demoSeededAt: string | null;
  deletionRequestedAt: string | null;
}

export interface JobRow {
  id: ID;
  customerId: ID;
  title: string;
  categoryId: string | null;
  description: string;
  photos: string[];
  mode: JobMode | null;
  locality: string | null;
  address: string | null;
  scheduleType: ScheduleType | null;
  scheduledAt: string | null;
  deadline: string | null;
  durationMinutes: number | null;
  /** Multi-day jobs: the last day (same time of day as scheduledAt). Null for single-day jobs. */
  endAt: string | null;
  /** Multi-day jobs: working minutes per day. */
  dailyMinutes: number | null;
  /** Optional scheduling requirements, e.g. "Mornings only". */
  scheduleNotes: string | null;
  bonusCents: number | null;
  bonusWindowMinutes: number | null;
  priceCents: number | null;
  pricing: PricingType | null;
  status: JobStatus;
  termsVersion: number;
  draftStep: number;
  isDemo: boolean;
  demoOwner: ID | null;
  demoApplicantsWanted: number;
  demoRequestedAt: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
}

export interface ApplicationRow {
  id: ID;
  jobId: ID;
  workerId: ID;
  status: ApplicationStatus;
  amountCents: number;
  awaiting: 'customer' | 'worker' | null;
  message: string | null;
  isAlternativeOffer: boolean;
  termsVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRow extends Payment {
  idempotencyKey: string;
  updatedAt: string;
}

export interface BookingRow {
  id: ID;
  jobId: ID;
  applicationId: ID;
  paymentId: ID;
  customerId: ID;
  workerId: ID;
  status: BookingStatus;
  amountCents: number;
  feeCents: number;
  totalCents: number;
  startRequestedBy: ID | null;
  startRequestedAt: string | null;
  startedAt: string | null;
  sessionStartedAt: string | null;
  sessionsCompleted: number;
  bonusCents: number;
  bonusFeeCents: number;
  bonusDeadline: string | null;
  bonusStatus: BonusStatus;
  bonusRefundAt: string | null;
  bonusDisputeReason: string | null;
  bonusNote: string | null;
  completionRequestedAt: string | null;
  autoReleaseAt: string | null;
  reminderSentAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: ID | null;
  reviewDeadline: string | null;
  reviewsClosedAt: string | null;
  createdAt: string;
}

export interface ConversationRow {
  id: ID;
  bookingId: ID;
  customerId: ID;
  workerId: ID;
  createdAt: string;
  lastMessageAt: string | null;
}

/** Per-person chat list state. Archiving never deletes messages and only affects the person who archived. */
export interface ConversationStateRow {
  userId: ID;
  conversationId: ID;
  /** Set when the person archives the chat by hand. */
  archivedAt: string | null;
  /** Set when the person restores a chat, so it is not archived automatically again. */
  restoredAt: string | null;
}

export interface ReviewRow {
  id: ID;
  bookingId: ID | null; // null = seeded historical review for demo profiles
  reviewerId: ID;
  revieweeId: ID;
  role: 'customer_to_worker' | 'worker_to_customer';
  rating: number;
  body: string | null;
  tags: string[];
  jobTitle: string;
  createdAt: string;
  publishedAt: string | null;
  /** Hidden by Odd Job after a review dispute (never deleted: kept for the admin record). */
  removedAt: string | null;
  amendedAt: string | null;
}

export interface ReviewDisputeRow extends ReviewDispute {
  /** The review text before an amendment (admin record). */
  originalBody: string | null;
}

export interface NotificationRow {
  id: ID;
  userId: ID;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  isDemo: boolean;
}

export interface ReportRow {
  id: ID;
  reporterId: ID;
  targetType: string;
  targetId: ID;
  reason: string;
  createdAt: string;
  /** 'safety' reports are linked to a booking and stay open until Odd Job closes them. */
  kind: 'general' | 'safety';
  bookingId: ID | null;
  status: 'open' | 'closed';
  closedAt: string | null;
  closedNote: string | null;
}

export interface AuditRow {
  id: ID;
  actorId: ID | null;
  action: string;
  entity: string;
  entityId: ID;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface LocalDB {
  version: number;
  users: UserRow[];
  profiles: ProfileRow[];
  qualifications: Qualification[];
  portfolio: PortfolioItem[];
  categories: Category[];
  settings: PlatformSettings;
  jobs: JobRow[];
  applications: ApplicationRow[];
  offers: Offer[];
  payments: PaymentRow[];
  bookings: BookingRow[];
  payouts: Payout[];
  conversations: ConversationRow[];
  conversationStates: ConversationStateRow[];
  messages: Message[];
  reviews: ReviewRow[];
  reviewDisputes: ReviewDisputeRow[];
  notifications: NotificationRow[];
  disputes: Dispute[];
  reports: ReportRow[];
  blocks: { blockerId: ID; blockedId: ID; createdAt: string }[];
  audit: AuditRow[];
  session: { userId: ID; email: string } | null;
}

export const DB_VERSION = 2;

/**
 * Upgrades data saved by an older version of the app without losing anything.
 * Beta 1 wiped demo-mode data whenever the storage format changed; from Beta 2.0
 * every new field gets a safe default instead. Returns null only if the data is
 * unreadable (or from a newer app version), in which case the caller starts fresh.
 */
export function migrateDB(raw: unknown): LocalDB | null {
  if (!raw || typeof raw !== 'object') return null;
  const db = raw as LocalDB & Record<string, unknown>;
  if (typeof db.version !== 'number' || db.version < 1 || db.version > DB_VERSION) return null;
  if (!Array.isArray(db.users) || !Array.isArray(db.profiles) || !Array.isArray(db.jobs)) return null;
  const arrays = [
    'qualifications', 'portfolio', 'categories', 'applications', 'offers', 'payments', 'bookings', 'payouts',
    'conversations', 'conversationStates', 'messages', 'reviews', 'reviewDisputes', 'notifications', 'disputes', 'reports', 'blocks', 'audit',
  ] as const;
  for (const k of arrays) if (!Array.isArray(db[k])) (db as Record<string, unknown>)[k] = [];
  for (const j of db.jobs) {
    if (j.endAt === undefined) j.endAt = null;
    if (j.dailyMinutes === undefined) j.dailyMinutes = null;
    if (j.scheduleNotes === undefined) j.scheduleNotes = null;
    if (j.bonusCents === undefined) j.bonusCents = null;
    if (j.bonusWindowMinutes === undefined) j.bonusWindowMinutes = null;
  }
  for (const b of db.bookings) {
    if (b.startRequestedBy === undefined) b.startRequestedBy = null;
    if (b.startRequestedAt === undefined) b.startRequestedAt = null;
    if (b.startedAt === undefined) b.startedAt = null;
    if (b.sessionStartedAt === undefined) b.sessionStartedAt = null;
    if (b.sessionsCompleted === undefined) b.sessionsCompleted = 0;
    if (b.bonusCents === undefined) b.bonusCents = 0;
    if (b.bonusFeeCents === undefined) b.bonusFeeCents = 0;
    if (b.bonusDeadline === undefined) b.bonusDeadline = null;
    if (b.bonusStatus === undefined) b.bonusStatus = 'none';
    if (b.bonusRefundAt === undefined) b.bonusRefundAt = null;
    if (b.bonusDisputeReason === undefined) b.bonusDisputeReason = null;
    if (b.bonusNote === undefined) b.bonusNote = null;
  }
  for (const p of db.payments) {
    if (p.bonusCents === undefined) p.bonusCents = 0;
  }
  for (const r of db.reviews) {
    if (!Array.isArray(r.tags)) r.tags = [];
    if (r.removedAt === undefined) r.removedAt = null;
    if (r.amendedAt === undefined) r.amendedAt = null;
  }
  for (const r of db.reports) {
    if (r.kind === undefined) r.kind = 'general';
    if (r.bookingId === undefined) r.bookingId = null;
    if (r.status === undefined) r.status = 'open';
    if (r.closedAt === undefined) r.closedAt = null;
    if (r.closedNote === undefined) r.closedNote = null;
  }
  db.version = DB_VERSION;
  return db;
}
