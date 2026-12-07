/**
 * Core domain types for Odd Job.
 *
 * These shapes are shared by every backend (local demo mode and Supabase),
 * so screens never need to know where the data came from.
 * All money is stored as integer cents.
 */

export type ID = string;
export type ISODate = string;

export type JobMode = 'in_person' | 'remote';
export type ScheduleType = 'asap' | 'scheduled' | 'flexible';
export type PricingType = 'fixed' | 'negotiable';

/** A job is in exactly one of these states at any time. */
export type JobStatus =
  | 'draft'
  | 'open'
  | 'booked'
  | 'completed'
  | 'cancelled'
  | 'withdrawn'
  | 'disabled';

/**
 * pending      – waiting for the customer to respond
 * countered    – customer made a counteroffer; waiting for the worker
 * declined     – customer declined
 * withdrawn    – worker withdrew (or declined a counteroffer)
 * selected     – worker was booked
 * unsuccessful – another applicant was booked / job closed
 * outdated     – job terms changed after the worker applied
 */
export type ApplicationStatus =
  | 'pending'
  | 'countered'
  | 'declined'
  | 'withdrawn'
  | 'selected'
  | 'unsuccessful'
  | 'outdated';

export type BookingStatus =
  | 'confirmed'
  | 'in_progress'
  | 'completion_requested'
  | 'disputed'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'refunded';
export type PayoutStatus = 'pending' | 'released' | 'refunded' | 'split';

export type NotificationType =
  | 'application_new'
  | 'offer_new'
  | 'counteroffer'
  | 'offer_accepted'
  | 'application_declined'
  | 'application_unsuccessful'
  | 'booking_confirmed'
  | 'payment_confirmed'
  | 'message_new'
  | 'completion_requested'
  | 'completion_reminder'
  | 'payment_released'
  | 'review_reminder'
  | 'review_published'
  | 'cancellation'
  | 'dispute'
  | 'job_updated'
  | 'system';

export interface Category {
  id: string;
  name: string;
  icon: string; // Ionicons outline name
  enabled: boolean;
  sortOrder: number;
}

export interface PlatformSettings {
  bookingFeeBps: number; // 800 = 8%
  minBookingFeeCents: number; // 250
  workerCommissionBps: number; // 0
  minJobCents: number; // 1000
  completionWindowHours: number; // 48
  reviewWindowDays: number; // 7
  betaToolsEnabled: boolean;
}

export interface Profile {
  id: ID;
  name: string;
  avatarUrl: string | null;
  bio: string;
  phone: string | null;
  locality: string | null;
  skills: string[];
  businessName: string | null;
  businessInfo: string | null;
  isDemo: boolean;
  isAdmin: boolean;
  createdAt: ISODate;
}

export interface Qualification {
  id: ID;
  userId: ID;
  title: string;
  issuer: string | null;
  year: number | null;
}

export interface PortfolioItem {
  id: ID;
  userId: ID;
  photoUrl: string;
  title: string;
  description: string | null;
}

export interface RatingSummary {
  average: number | null; // null = no reviews yet
  count: number;
}

export interface ProfileStats {
  completedJobs: number; // as worker
  jobsPosted: number;
  workerRating: RatingSummary;
  customerRating: RatingSummary;
}

export interface PublicReview {
  id: ID;
  bookingId: ID;
  reviewerId: ID;
  reviewerName: string;
  reviewerAvatarUrl: string | null;
  role: 'customer_to_worker' | 'worker_to_customer';
  rating: number;
  body: string | null;
  /** Quick reason tags (ids from domain/reviewTags.ts). */
  tags: string[];
  jobTitle: string;
  publishedAt: ISODate;
  /** True when Odd Job amended the text after a review dispute. */
  amended: boolean;
}

export type ReviewDisputeReason = 'false' | 'offensive' | 'harassment' | 'unrelated' | 'private' | 'fraud' | 'other';
export type ReviewDisputeStatus = 'submitted' | 'under_review' | 'resolved' | 'rejected';

export interface ReviewDispute {
  id: ID;
  reviewId: ID;
  raisedBy: ID;
  reason: ReviewDisputeReason;
  explanation: string;
  evidenceUrl: string | null;
  status: ReviewDisputeStatus;
  /** kept → status rejected; amended / removed → status resolved. */
  outcome: 'kept' | 'amended' | 'removed' | null;
  adminNote: string | null;
  /** Decided automatically by the beta simulator (only for reviews written by demo people). */
  simulated: boolean;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ProfileHighlight {
  role: 'customer_to_worker' | 'worker_to_customer';
  tag: string;
  count: number;
}

export interface ProfileDetails {
  profile: Profile;
  qualifications: Qualification[];
  portfolio: PortfolioItem[];
  stats: ProfileStats;
  reviews: PublicReview[];
  /** Positive tags mentioned repeatedly (only once there are enough reviews). */
  highlights: ProfileHighlight[];
}

/** Lightweight person summary used on cards and lists. */
export interface PersonSummary {
  id: ID;
  name: string;
  avatarUrl: string | null;
  isDemo: boolean;
  workerRating: RatingSummary;
  customerRating: RatingSummary;
  completedJobs: number;
  businessName: string | null;
}

export interface JobSummary {
  id: ID;
  title: string;
  categoryId: string;
  description: string;
  priceCents: number;
  pricing: PricingType;
  /** Total estimated working time for the whole job (all days, for multi-day jobs). */
  durationMinutes: number;
  /** Multi-day jobs: the last working day (same time of day as scheduledAt). Null for single-day jobs. */
  endAt: ISODate | null;
  /** Multi-day jobs: working minutes per day. */
  dailyMinutes: number | null;
  /** Optional scheduling requirements, e.g. "Mornings only, 08:00–12:00". */
  scheduleNotes: string | null;
  /** Optional ASAP completion bonus (simulated), paid only if completed in time. */
  bonusCents: number | null;
  bonusWindowMinutes: number | null;
  mode: JobMode;
  locality: string | null;
  scheduleType: ScheduleType;
  scheduledAt: ISODate | null;
  deadline: ISODate | null;
  status: JobStatus;
  isDemo: boolean;
  customerId: ID;
  publishedAt: ISODate | null;
  /** First job photo, if any (an uploaded URL or a bundled demo://stock/ image). */
  coverPhotoUrl: string | null;
  createdAt: ISODate;
}

export interface JobPhoto {
  id: ID;
  url: string;
  position: number;
}

export interface JobDetails extends JobSummary {
  photos: JobPhoto[];
  customer: PersonSummary;
  customerReviews: PublicReview[];
  /** Only present for the customer, or the booked worker after payment. */
  address: string | null;
  termsVersion: number;
  /** The viewer's own application, if any. */
  myApplication: ApplicationSummary | null;
  /** Present for the customer. */
  applicationCount: number;
  booking: BookingSummary | null;
  isOwner: boolean;
}

export interface Offer {
  id: ID;
  applicationId: ID;
  byRole: 'worker' | 'customer';
  amountCents: number;
  message: string | null;
  createdAt: ISODate;
}

export interface ApplicationSummary {
  id: ID;
  jobId: ID;
  workerId: ID;
  status: ApplicationStatus;
  /** The amount currently on the table. */
  amountCents: number;
  /** Who needs to respond next. */
  awaiting: 'customer' | 'worker' | null;
  /** Latest explanation from the worker, if they proposed a different amount. */
  message: string | null;
  isAlternativeOffer: boolean;
  termsVersion: number;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ApplicationDetails extends ApplicationSummary {
  job: JobSummary;
  worker: PersonSummary;
  customer: PersonSummary;
  offers: Offer[];
  viewerRole: 'worker' | 'customer';
  bookingId: ID | null;
}

export interface ApplicantListItem extends ApplicationSummary {
  worker: PersonSummary;
}

export interface BookingSummary {
  id: ID;
  jobId: ID;
  customerId: ID;
  workerId: ID;
  status: BookingStatus;
  amountCents: number;
  feeCents: number;
  totalCents: number;
  /** Who tapped "Start job" first (the other person confirms). */
  startRequestedBy: ID | null;
  startRequestedAt: ISODate | null;
  /** When both confirmed the start (status became in_progress). */
  startedAt: ISODate | null;
  /** Current work session (multi-day jobs can end a day's session). Null while paused. */
  sessionStartedAt: ISODate | null;
  sessionsCompleted: number;
  /** ASAP completion bonus secured at checkout (0 = none). */
  bonusCents: number;
  /** The part of the booking fee that belongs to the bonus (refunded with it). */
  bonusFeeCents: number;
  bonusDeadline: ISODate | null;
  bonusStatus: import('./bonus').BonusStatus;
  /** A bonus that wasn't earned is refunded at this time unless the worker disputes it. */
  bonusRefundAt: ISODate | null;
  bonusDisputeReason: string | null;
  bonusNote: string | null;
  completionRequestedAt: ISODate | null;
  autoReleaseAt: ISODate | null;
  completedAt: ISODate | null;
  cancelledAt: ISODate | null;
  cancelReason: string | null;
  reviewDeadline: ISODate | null;
  createdAt: ISODate;
}

export interface Payment {
  id: ID;
  jobId: ID;
  applicationId: ID;
  customerId: ID;
  workerId: ID;
  amountCents: number;
  /** Conditional ASAP bonus secured with the payment (0 = none). */
  bonusCents: number;
  feeCents: number;
  totalCents: number;
  status: PaymentStatus;
  provider: 'simulated';
  createdAt: ISODate;
}

export interface Payout {
  id: ID;
  bookingId: ID;
  workerId: ID;
  amountCents: number;
  status: PayoutStatus;
  releasedCents: number;
  refundedCents: number;
  updatedAt: ISODate;
}

export interface Dispute {
  id: ID;
  bookingId: ID;
  raisedBy: ID;
  reason: string;
  description: string | null;
  attachmentUrl: string | null;
  status: 'open' | 'resolved';
  resolution: 'refund' | 'release' | 'settlement' | null;
  settlementWorkerCents: number | null;
  resolutionNote: string | null;
  createdAt: ISODate;
  resolvedAt: ISODate | null;
}

export interface MyReviewState {
  canReview: boolean;
  submitted: boolean;
  myReview: { rating: number; body: string | null; tags: string[] } | null;
  /** The other party's review, once published. */
  theirReview: PublicReview | null;
  /** The viewer's dispute about the review they received, if any. */
  theirReviewDispute: ReviewDispute | null;
  theirSubmitted: boolean;
  windowClosed: boolean;
}

export interface BookingDetails extends BookingSummary {
  job: JobSummary;
  customer: PersonSummary;
  worker: PersonSummary;
  viewerRole: 'customer' | 'worker';
  address: string | null;
  payout: Payout | null;
  dispute: Dispute | null;
  conversationId: ID | null;
  review: MyReviewState;
  /** Safety concerns the viewer reported about this booking. */
  mySafetyReports: { id: ID; category: string; status: 'open' | 'closed'; createdAt: ISODate }[];
}

export interface HiringItem {
  job: JobSummary;
  applicationCount: number;
  awaitingResponseCount: number;
  booking: BookingSummary | null;
  worker: PersonSummary | null;
}

export interface WorkingItem {
  application: ApplicationSummary;
  job: JobSummary;
  customer: PersonSummary;
  booking: BookingSummary | null;
  payout: Payout | null;
}

export interface Conversation {
  id: ID;
  bookingId: ID;
  jobId: ID;
  jobTitle: string;
  other: PersonSummary;
  lastMessage: string | null;
  lastMessageAt: ISODate | null;
  unreadCount: number;
  locked: boolean;
  bookingStatus: BookingStatus;
  /** Archived for this person only (manually, or automatically 7 days after completion). */
  archived: boolean;
  /** Completed or cancelled bookings with nothing unresolved can be archived by hand. */
  canArchive: boolean;
  /** An open dispute (or, from Beta 2.0, an open safety report) keeps the chat in Active. */
  hasOpenIssue: boolean;
}

export interface Message {
  id: ID;
  conversationId: ID;
  senderId: ID | null; // null = system message
  kind: 'text' | 'system' | 'deliverable';
  body: string | null;
  attachmentUrl: string | null;
  attachmentName: string | null;
  attachmentType: 'image' | 'file' | null;
  createdAt: ISODate;
  readAt: ISODate | null;
}

export interface AppNotification {
  id: ID;
  userId: ID;
  type: NotificationType;
  title: string;
  body: string;
  link: string | null;
  readAt: ISODate | null;
  createdAt: ISODate;
}

export interface JobDraftInput {
  id?: ID;
  title: string;
  categoryId: string | null;
  description: string;
  photos: string[];
  mode: JobMode | null;
  locality: string | null;
  address: string;
  scheduleType: ScheduleType | null;
  scheduledAt: ISODate | null;
  deadline: ISODate | null;
  durationMinutes: number | null;
  endAt: ISODate | null;
  dailyMinutes: number | null;
  scheduleNotes: string | null;
  /** Optional ASAP completion bonus (simulated), paid only if completed in time. */
  bonusCents: number | null;
  bonusWindowMinutes: number | null;
  priceCents: number | null;
  pricing: PricingType | null;
  step: number;
}

export interface DraftSummary {
  id: ID;
  title: string;
  step: number;
  updatedAt: ISODate;
}

export interface AttachmentInput {
  uri: string;
  name: string;
  mimeType: string | null;
  kind: 'image' | 'file';
}

export interface AdminOverview {
  testers: (Profile & { email: string | null })[];
  jobs: (JobSummary & { customerName: string })[];
  applicationsCount: number;
  bookings: (BookingSummary & { jobTitle: string; customerName: string; workerName: string })[];
  payments: (Payment & { jobTitle: string })[];
  simulatedFeesCollectedCents: number;
  disputes: (Dispute & { jobTitle: string; raisedByName: string; amountCents: number })[];
  reports: { id: ID; reporterName: string; targetType: string; targetId: ID; reason: string; createdAt: ISODate; kind: 'general' | 'safety'; bookingId: ID | null; status: 'open' | 'closed' }[];
  reviewDisputes: (ReviewDispute & { reviewRating: number; reviewBody: string | null; reviewTags: string[]; reviewerName: string; raisedByName: string; jobTitle: string; reviewRemoved: boolean })[];
  demoCounts: { demoJobs: number; demoApplications: number; demoBookings: number };
  categories: Category[];
  settings: PlatformSettings;
}
