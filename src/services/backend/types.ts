import type {
  AdminOverview,
  AppNotification,
  ApplicantListItem,
  ApplicationDetails,
  AttachmentInput,
  BookingDetails,
  Category,
  Conversation,
  DraftSummary,
  HiringItem,
  ID,
  JobDetails,
  JobDraftInput,
  JobSummary,
  Message,
  Payment,
  PlatformSettings,
  Profile,
  ProfileDetails,
  Qualification,
  PortfolioItem,
  WorkingItem,
} from '../../domain/types';

export interface Session {
  userId: ID;
  email: string;
}

export type BackendMode = 'local' | 'supabase';

export interface ProfilePatch {
  name?: string;
  bio?: string;
  phone?: string | null;
  locality?: string | null;
  skills?: string[];
  avatarUrl?: string | null;
  businessName?: string | null;
  businessInfo?: string | null;
}

export interface JobEditPatch {
  title?: string;
  description?: string;
  categoryId?: string;
  priceCents?: number;
  pricing?: 'fixed' | 'negotiable';
  durationMinutes?: number;
  endAt?: string | null;
  dailyMinutes?: number | null;
  scheduleNotes?: string | null;
  bonusCents?: number | null;
  bonusWindowMinutes?: number | null;
  scheduleType?: 'asap' | 'scheduled' | 'flexible';
  scheduledAt?: string | null;
  deadline?: string | null;
  locality?: string | null;
  address?: string | null;
}

/** Actions a simulated (demo) user may perform. Scoped server-side to the caller's own interactions. */
export type DemoAction =
  | { type: 'apply'; jobId: ID; amountCents: number | null; message: string | null }
  | { type: 'counter'; applicationId: ID; amountCents: number; message: string | null }
  | { type: 'accept_counter'; applicationId: ID }
  | { type: 'decline_application'; applicationId: ID }
  | { type: 'select_and_pay'; applicationId: ID }
  | { type: 'send_message'; conversationId: ID; body: string }
  | { type: 'request_start'; bookingId: ID }
  | { type: 'confirm_start'; bookingId: ID }
  | { type: 'request_completion'; bookingId: ID; note: string | null }
  | { type: 'complete'; bookingId: ID }
  | { type: 'review'; bookingId: ID; rating: number; body: string | null; tags?: string[] }
  /** Beta: a simulated admin decision on the tester's dispute about a review written by a demo person. */
  | { type: 'progress_review_dispute'; disputeId: ID };

export interface DemoJobSeed {
  title: string;
  categoryId: string;
  description: string;
  priceCents: number;
  pricing: 'fixed' | 'negotiable';
  durationMinutes: number;
  mode: 'in_person' | 'remote';
  locality: string | null;
  address: string | null;
  scheduleType: 'asap' | 'scheduled' | 'flexible';
  scheduledAt: string | null;
  deadline: string | null;
  customerId: ID; // a demo profile id
  bonusCents?: number | null;
  bonusWindowMinutes?: number | null;
  /** Up to 3 bundled demo photos ('demo://stock/<name>'). */
  photos: string[];
}

/**
 * Everything the app can ask of a backend.
 * Every method that changes state is validated by the backend itself
 * (the local engine in demo mode; Postgres functions + RLS in the shared beta).
 */
export interface Backend {
  readonly mode: BackendMode;

  // Auth
  getSession(): Promise<Session | null>;
  signUp(input: { name: string; email: string; password: string }): Promise<Session>;
  signIn(input: { email: string; password: string }): Promise<Session>;
  signOut(): Promise<void>;
  onAuthChange(cb: (s: Session | null) => void): () => void;

  // Reference data
  getSettings(): Promise<PlatformSettings>;
  listCategories(): Promise<Category[]>;

  // Profiles
  getMyProfile(): Promise<Profile>;
  getProfileDetails(userId: ID): Promise<ProfileDetails>;
  updateProfile(patch: ProfilePatch): Promise<Profile>;
  addQualification(q: { title: string; issuer: string | null; year: number | null }): Promise<Qualification>;
  removeQualification(id: ID): Promise<void>;
  addPortfolioItem(p: { photoUri: string; title: string; description: string | null }): Promise<PortfolioItem>;
  removePortfolioItem(id: ID): Promise<void>;
  uploadFile(file: AttachmentInput, folder: 'avatars' | 'jobs' | 'portfolio' | 'messages' | 'disputes'): Promise<string>;
  requestAccountDeletion(): Promise<void>;

  // Jobs
  listMarketplace(): Promise<JobSummary[]>;
  getJob(jobId: ID): Promise<JobDetails>;
  saveDraft(draft: JobDraftInput): Promise<ID>;
  getDraft(draftId: ID): Promise<JobDraftInput>;
  listDrafts(): Promise<DraftSummary[]>;
  deleteDraft(draftId: ID): Promise<void>;
  publishDraft(draftId: ID): Promise<ID>;
  editJob(jobId: ID, patch: JobEditPatch): Promise<void>;
  withdrawJob(jobId: ID): Promise<void>;

  // My jobs
  listHiring(): Promise<HiringItem[]>;
  listWorking(): Promise<WorkingItem[]>;

  // Applications & offers
  applyToJob(input: { jobId: ID; amountCents: number | null; message: string | null; termsVersion: number }): Promise<ID>;
  withdrawApplication(applicationId: ID): Promise<void>;
  listApplicants(jobId: ID): Promise<ApplicantListItem[]>;
  getApplication(applicationId: ID): Promise<ApplicationDetails>;
  makeOffer(applicationId: ID, amountCents: number, message: string | null): Promise<void>;
  acceptCounteroffer(applicationId: ID): Promise<void>;
  declineCounteroffer(applicationId: ID): Promise<void>;
  declineApplication(applicationId: ID): Promise<void>;

  // Checkout (simulated payments)
  startCheckout(applicationId: ID, idempotencyKey: string): Promise<Payment>;
  confirmPayment(paymentId: ID, outcome: 'succeed' | 'fail'): Promise<{ bookingId: ID | null; status: 'succeeded' | 'failed' }>;

  // Bookings
  getBooking(bookingId: ID): Promise<BookingDetails>;
  completeJob(bookingId: ID): Promise<void>;
  requestCompletion(bookingId: ID, note: string | null, attachment: AttachmentInput | null): Promise<void>;
  raiseDispute(bookingId: ID, input: { reason: string; description: string | null; attachment: AttachmentInput | null }): Promise<void>;
  cancelBooking(bookingId: ID, reason: string): Promise<void>;
  submitReview(bookingId: ID, rating: number, body: string | null, tags: string[]): Promise<void>;
  /** "Start job": the first person asks, the other confirms; then the job is In progress. */
  requestStart(bookingId: ID): Promise<void>;
  confirmStart(bookingId: ID): Promise<void>;
  /** Multi-day jobs: end today's session without completing the job, and resume later. */
  endSession(bookingId: ID): Promise<void>;
  resumeSession(bookingId: ID): Promise<void>;
  /** Dispute a published review you received. One dispute per review. */
  /** Worker disputes a withheld ASAP bonus (within the 48-hour hold). */
  disputeBonus(bookingId: ID, reason: string): Promise<void>;
  disputeReview(reviewId: ID, input: { reason: string; explanation: string; evidence: AttachmentInput | null }): Promise<void>;

  // Messaging
  listConversations(): Promise<Conversation[]>;
  getConversation(conversationId: ID): Promise<{ conversation: Conversation; messages: Message[] }>;
  sendMessage(conversationId: ID, input: { body: string | null; attachment: AttachmentInput | null }): Promise<void>;
  markConversationRead(conversationId: ID): Promise<void>;
  /** Archive a chat for the caller only. Messages are never deleted. */
  archiveConversation(conversationId: ID): Promise<void>;
  /** Move an archived chat back to Active for the caller. */
  restoreConversation(conversationId: ID): Promise<void>;

  // Notifications
  listNotifications(): Promise<AppNotification[]>;
  markNotificationRead(id: ID): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  unreadCounts(): Promise<{ notifications: number; messages: number }>;

  // Safety
  report(targetType: 'user' | 'job' | 'message', targetId: ID, reason: string): Promise<void>;
  blockUser(userId: ID): Promise<void>;
  /** Report a safety concern linked to a booking (keeps its chat in Active until closed). */
  reportSafety(bookingId: ID, input: { category: string; description: string }): Promise<void>;

  // Background processing (timers: 48h auto-release, 7-day reviews)
  tick(): Promise<void>;

  // Demo & beta tools (scoped to the caller)
  demoProfiles(): Promise<Profile[]>;
  demoSeedJobs(seeds: DemoJobSeed[]): Promise<ID[]>;
  /** Ask for three more simulated applicants on one of the caller's open jobs. */
  demoRequestApplicants(jobId: ID): Promise<void>;
  demoAct(actorId: ID, action: DemoAction): Promise<ID | null>;
  /** Raw state the demo simulator needs to decide what to do next. */
  demoState(): Promise<DemoState>;
  devAdvanceCompletion(bookingId: ID): Promise<void>;
  devAdvanceReviews(bookingId: ID): Promise<void>;
  demoReset(): Promise<void>;

  // Founder admin
  adminOverview(): Promise<AdminOverview>;
  adminResolveDispute(disputeId: ID, outcome: 'refund' | 'release' | 'settlement', workerCents: number | null, note: string): Promise<void>;
  adminSetJobDisabled(jobId: ID, disabled: boolean): Promise<void>;
  adminUpdateSettings(patch: Partial<PlatformSettings>): Promise<void>;
  adminSetCategory(category: Category): Promise<void>;
  /** start = mark Under review; keep (dispute rejected), amend (new text) or remove the review. */
  adminReviewDispute(disputeId: ID, action: 'start' | 'keep' | 'amend' | 'remove', note: string, amendedBody: string | null): Promise<void>;
  adminCloseReport(reportId: ID, note: string): Promise<void>;
  adminResolveBonus(bookingId: ID, outcome: 'pay' | 'refund', note: string): Promise<void>;

  /** Subscribe to changes that affect the current user (realtime or polling). */
  subscribe(cb: () => void): () => void;
}

/**
 * Snapshot of the caller's interactions with demo users, used by the
 * rule-based simulator to decide on the next simulated action.
 */
export interface DemoState {
  now: string;
  /** Whether this tester has already received their generated demo jobs. */
  demoJobsSeeded: boolean;
  /** Open jobs posted by the caller (real jobs), with the demo applications they already have. */
  myOpenJobs: {
    id: ID;
    title: string;
    categoryId: string;
    priceCents: number;
    pricing: 'fixed' | 'negotiable';
    publishedAt: string;
    termsVersion: number;
    /** Demo users who have already applied (any status). */
    demoApplicantIds: ID[];
    /** How many simulated applicants have been requested in total for this job. */
    demoApplicantsWanted: number;
    demoRequestedAt: string | null;
  }[];
  /** Applications where one side is the caller and the other side is a demo user. */
  applications: {
    id: ID;
    jobId: ID;
    jobTitle: string;
    jobPriceCents: number;
    pricing: 'fixed' | 'negotiable';
    status: string;
    awaiting: 'customer' | 'worker' | null;
    amountCents: number;
    demoRole: 'worker' | 'customer';
    demoUserId: ID;
    offerCount: number;
    updatedAt: string;
  }[];
  bookings: {
    id: ID;
    jobTitle: string;
    categoryId: string;
    status: string;
    demoRole: 'worker' | 'customer';
    demoUserId: ID;
    conversationId: ID | null;
    createdAt: string;
    startRequestedBy: ID | null;
    startRequestedAt: string | null;
    startedAt: string | null;
    completionRequestedAt: string | null;
    completedAt: string | null;
    demoReviewed: boolean;
    demoMessageCount: number;
    lastMessageFromCaller: { id: ID; body: string | null; createdAt: string } | null;
    lastMessageAt: string | null;
    lastMessageSenderId: ID | null;
  }[];
  /** The caller's disputes about reviews written by demo people (decided by the simulator). */
  reviewDisputes: { id: ID; reviewerId: ID; status: string; reason: string; createdAt: string; updatedAt: string }[];
}
