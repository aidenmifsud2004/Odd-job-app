/**
 * Shared multi-user beta backend (Supabase).
 *
 * The app only holds the public "anon" key. Every change goes through a
 * Postgres function (supabase/migrations/*_functions.sql) that checks who the
 * caller is and enforces the business rules; Row Level Security blocks direct
 * table access. Private files (chat attachments, deliverables, dispute
 * evidence) are shown through short-lived signed links.
 */
import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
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
  PortfolioItem,
  Profile,
  ProfileDetails,
  Qualification,
  WorkingItem,
} from '../../../domain/types';
import { AppError } from '../errors';
import type { Backend, DemoAction, DemoJobSeed, DemoState, JobEditPatch, ProfilePatch, Session } from '../types';

type Folder = 'avatars' | 'jobs' | 'portfolio' | 'messages' | 'disputes';
const PRIVATE_FOLDERS: Folder[] = ['messages', 'disputes'];
const PRIVATE_PREFIX = 'private-media/';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export class SupabaseBackend implements Backend {
  readonly mode = 'supabase' as const;
  private sb: SupabaseClient;
  private userId: ID | null = null;
  private listeners = new Set<() => void>();
  private channel: RealtimeChannel | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, {
      auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    });
    this.sb.auth.onAuthStateChange((_e, s) => {
      this.userId = s?.user.id ?? null;
      this.resubscribe();
    });
  }

  // ───────────── helpers ─────────────
  private async rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.rpc(fn, args ?? {});
    if (error) throw new Error(error.message);
    return data as T;
  }

  private async me(): Promise<ID> {
    if (this.userId) return this.userId;
    const { data } = await this.sb.auth.getSession();
    if (!data.session) throw new AppError('Please log in again.', 'unauthenticated');
    this.userId = data.session.user.id;
    return this.userId;
  }

  /** Turns stored 'private-media/<path>' links into short-lived signed URLs. */
  private async sign(url: string | null): Promise<string | null> {
    if (!url || !url.startsWith(PRIVATE_PREFIX)) return url;
    const { data } = await this.sb.storage.from('private-media').createSignedUrl(url.slice(PRIVATE_PREFIX.length), 60 * 60);
    return data?.signedUrl ?? null;
  }

  // ───────────── Auth ─────────────
  async getSession(): Promise<Session | null> {
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return null;
    this.userId = data.session.user.id;
    return { userId: data.session.user.id, email: data.session.user.email ?? '' };
  }

  async signUp(input: { name: string; email: string; password: string }): Promise<Session> {
    const { data, error } = await this.sb.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: { data: { name: input.name.trim() } },
    });
    if (error) throw new Error(error.message);
    if (!data.session || !data.user) {
      // Happens when "Confirm email" is still switched on in Supabase (the beta has no email verification).
      throw new AppError('Your account was created but needs email confirmation. The founder should turn off “Confirm email” in Supabase (see README).');
    }
    return { userId: data.user.id, email: data.user.email ?? '' };
  }

  async signIn(input: { email: string; password: string }): Promise<Session> {
    const { data, error } = await this.sb.auth.signInWithPassword({ email: input.email.trim().toLowerCase(), password: input.password });
    if (error) throw new Error(error.message);
    return { userId: data.user.id, email: data.user.email ?? '' };
  }

  async signOut() {
    await this.sb.auth.signOut();
  }

  onAuthChange(cb: (s: Session | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((event, s) => {
      if (event === 'TOKEN_REFRESHED') return;
      cb(s ? { userId: s.user.id, email: s.user.email ?? '' } : null);
    });
    return () => data.subscription.unsubscribe();
  }

  // ───────────── Reference data ─────────────
  getSettings() { return this.rpc<PlatformSettings>('get_settings'); }
  listCategories() { return this.rpc<Category[]>('list_categories'); }

  // ───────────── Profiles ─────────────
  getMyProfile() { return this.rpc<Profile>('get_my_profile'); }
  getProfileDetails(id: ID) { return this.rpc<ProfileDetails>('get_profile_details', { p_user: id }); }
  updateProfile(p: ProfilePatch) { return this.rpc<Profile>('update_profile', { p }); }
  addQualification(q: { title: string; issuer: string | null; year: number | null }) {
    return this.rpc<Qualification>('add_qualification', { p_title: q.title, p_issuer: q.issuer, p_year: q.year });
  }
  async removeQualification(id: ID) { await this.rpc('remove_qualification', { p_id: id }); }
  addPortfolioItem(p: { photoUri: string; title: string; description: string | null }) {
    return this.rpc<PortfolioItem>('add_portfolio_item', { p_photo_url: p.photoUri, p_title: p.title, p_description: p.description });
  }
  async removePortfolioItem(id: ID) { await this.rpc('remove_portfolio_item', { p_id: id }); }

  async uploadFile(file: AttachmentInput, folder: Folder): Promise<string> {
    const uid = await this.me();
    const isPrivate = PRIVATE_FOLDERS.includes(folder);
    const bucket = isPrivate ? 'private-media' : 'public-media';
    let body: ArrayBuffer;
    try {
      body = await (await fetch(file.uri)).arrayBuffer();
    } catch {
      throw new AppError('We couldn’t read that file. Please try another one.');
    }
    if (body.byteLength > MAX_UPLOAD_BYTES) throw new AppError('Files must be smaller than 10 MB.');
    const ext = (file.name.split('.').pop() || (file.kind === 'image' ? 'jpg' : 'bin')).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    const path = `${uid}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const { error } = await this.sb.storage.from(bucket).upload(path, body, {
      contentType: file.mimeType || (file.kind === 'image' ? 'image/jpeg' : 'application/octet-stream'),
      upsert: false,
    });
    if (error) throw new AppError('Upload failed. Please try again.');
    if (isPrivate) return PRIVATE_PREFIX + path;
    return this.sb.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  async requestAccountDeletion() {
    await this.rpc('request_account_deletion');
    await this.sb.auth.signOut();
  }

  // ───────────── Jobs ─────────────
  listMarketplace() { return this.rpc<JobSummary[]>('list_marketplace'); }
  getJob(id: ID) { return this.rpc<JobDetails>('get_job', { p_job: id }); }
  saveDraft(d: JobDraftInput) { return this.rpc<ID>('save_draft', { p: d }); }
  getDraft(id: ID) { return this.rpc<JobDraftInput>('get_draft', { p_id: id }); }
  listDrafts() { return this.rpc<DraftSummary[]>('list_drafts'); }
  async deleteDraft(id: ID) { await this.rpc('delete_draft', { p_id: id }); }
  publishDraft(id: ID) { return this.rpc<ID>('publish_draft', { p_id: id }); }
  async editJob(id: ID, p: JobEditPatch) { await this.rpc('edit_job', { p_job: id, p }); }
  async withdrawJob(id: ID) { await this.rpc('withdraw_job', { p_job: id }); }

  // ───────────── My jobs ─────────────
  listHiring() { return this.rpc<HiringItem[]>('list_hiring'); }
  listWorking() { return this.rpc<WorkingItem[]>('list_working'); }

  // ───────────── Applications ─────────────
  applyToJob(i: { jobId: ID; amountCents: number | null; message: string | null; termsVersion: number }) {
    return this.rpc<ID>('apply_to_job', { p_job: i.jobId, p_amount: i.amountCents, p_message: i.message, p_terms: i.termsVersion });
  }
  async withdrawApplication(id: ID) { await this.rpc('withdraw_application', { p_id: id }); }
  listApplicants(id: ID) { return this.rpc<ApplicantListItem[]>('list_applicants', { p_job: id }); }
  getApplication(id: ID) { return this.rpc<ApplicationDetails>('get_application', { p_id: id }); }
  async makeOffer(id: ID, amount: number, message: string | null) { await this.rpc('make_offer', { p_id: id, p_amount: amount, p_message: message }); }
  async acceptCounteroffer(id: ID) { await this.rpc('accept_counteroffer', { p_id: id }); }
  async declineCounteroffer(id: ID) { await this.rpc('decline_counteroffer', { p_id: id }); }
  async declineApplication(id: ID) { await this.rpc('decline_application', { p_id: id }); }

  // ───────────── Checkout (simulated) ─────────────
  startCheckout(id: ID, key: string) { return this.rpc<Payment>('start_checkout', { p_app: id, p_key: key }); }
  async confirmPayment(id: ID, outcome: 'succeed' | 'fail') {
    await new Promise((r) => setTimeout(r, 700)); // feels like a real payment
    const res = await this.rpc<{ bookingId: ID | null; status: 'succeeded' | 'failed'; error?: string }>('confirm_payment', { p_payment: id, p_outcome: outcome });
    if (res.status === 'failed' && res.error) throw new AppError(res.error);
    return { bookingId: res.bookingId, status: res.status };
  }

  // ───────────── Bookings ─────────────
  async getBooking(id: ID) {
    const b = await this.rpc<BookingDetails>('get_booking', { p_id: id });
    if (b.dispute?.attachmentUrl) b.dispute.attachmentUrl = await this.sign(b.dispute.attachmentUrl);
    if (b.review.theirReviewDispute?.evidenceUrl) b.review.theirReviewDispute.evidenceUrl = await this.sign(b.review.theirReviewDispute.evidenceUrl);
    return b;
  }
  async completeJob(id: ID) { await this.rpc('complete_job', { p_id: id }); }
  async requestCompletion(id: ID, note: string | null, att: AttachmentInput | null) {
    const url = att ? await this.uploadFile(att, 'messages') : null;
    await this.rpc('request_completion', { p_id: id, p_note: note, p_att_url: url, p_att_name: att?.name ?? null, p_att_kind: att?.kind ?? null });
  }
  async raiseDispute(id: ID, i: { reason: string; description: string | null; attachment: AttachmentInput | null }) {
    const url = i.attachment ? await this.uploadFile(i.attachment, 'disputes') : null;
    await this.rpc('raise_dispute', { p_id: id, p_reason: i.reason, p_description: i.description, p_att_url: url });
  }
  async cancelBooking(id: ID, reason: string) { await this.rpc('cancel_booking', { p_id: id, p_reason: reason }); }
  async submitReview(id: ID, rating: number, body: string | null, tags: string[]) { await this.rpc('submit_review', { p_id: id, p_rating: rating, p_body: body, p_tags: tags }); }
  async disputeBonus(id: ID, reason: string) { await this.rpc('dispute_bonus', { p_id: id, p_reason: reason }); }
  async requestStart(id: ID) { await this.rpc('request_start', { p_id: id }); }
  async confirmStart(id: ID) { await this.rpc('confirm_start', { p_id: id }); }
  async endSession(id: ID) { await this.rpc('end_session', { p_id: id }); }
  async resumeSession(id: ID) { await this.rpc('resume_session', { p_id: id }); }
  async disputeReview(id: ID, i: { reason: string; explanation: string; evidence: AttachmentInput | null }) {
    const url = i.evidence ? await this.uploadFile(i.evidence, 'disputes') : null;
    await this.rpc('dispute_review', { p_review: id, p_reason: i.reason, p_explanation: i.explanation, p_evidence_url: url });
  }

  // ───────────── Messaging ─────────────
  listConversations() { return this.rpc<Conversation[]>('list_conversations'); }
  async getConversation(id: ID) {
    const res = await this.rpc<{ conversation: Conversation; messages: Message[] }>('get_conversation', { p_id: id });
    await Promise.all(res.messages.map(async (m) => { if (m.attachmentUrl) m.attachmentUrl = await this.sign(m.attachmentUrl); }));
    return res;
  }
  async sendMessage(id: ID, i: { body: string | null; attachment: AttachmentInput | null }) {
    const url = i.attachment ? await this.uploadFile(i.attachment, 'messages') : null;
    await this.rpc('send_message', { p_conv: id, p_body: i.body, p_att_url: url, p_att_name: i.attachment?.name ?? null, p_att_type: i.attachment?.kind ?? null });
  }
  async markConversationRead(id: ID) { await this.rpc('mark_conversation_read', { p_id: id }); }
  async archiveConversation(id: ID) { await this.rpc('archive_conversation', { p_id: id }); }
  async restoreConversation(id: ID) { await this.rpc('restore_conversation', { p_id: id }); }

  // ───────────── Notifications ─────────────
  listNotifications() { return this.rpc<AppNotification[]>('list_notifications'); }
  async markNotificationRead(id: ID) { await this.rpc('mark_notification_read', { p_id: id }); }
  async markAllNotificationsRead() { await this.rpc('mark_all_notifications_read'); }
  unreadCounts() { return this.rpc<{ notifications: number; messages: number }>('unread_counts'); }

  // ───────────── Safety ─────────────
  async report(t: 'user' | 'job' | 'message', id: ID, reason: string) { await this.rpc('report', { p_type: t, p_target: id, p_reason: reason }); }
  async blockUser(id: ID) { await this.rpc('block_user', { p_user: id }); }
  async reportSafety(id: ID, i: { category: string; description: string }) { await this.rpc('report_safety', { p_booking: id, p_category: i.category, p_description: i.description }); }

  async tick() {
    if (!this.userId) return;
    await this.rpc('tick');
  }

  // ───────────── Demo ─────────────
  demoProfiles() { return this.rpc<Profile[]>('demo_profiles'); }
  demoSeedJobs(seeds: DemoJobSeed[]) { return this.rpc<ID[]>('demo_seed_jobs', { p_seeds: seeds }); }
  async demoRequestApplicants(id: ID) { await this.rpc('demo_request_applicants', { p_job: id }); }
  demoAct(actorId: ID, action: DemoAction) { return this.rpc<ID | null>('demo_act', { p_actor: actorId, p_action: action }); }
  demoState() { return this.rpc<DemoState>('demo_state'); }
  async devAdvanceCompletion(id: ID) { await this.rpc('dev_advance_completion', { p_id: id }); }
  async devAdvanceReviews(id: ID) { await this.rpc('dev_advance_reviews', { p_id: id }); }
  async demoReset() { await this.rpc('demo_reset'); }

  // ───────────── Admin ─────────────
  async adminOverview() {
    const o = await this.rpc<AdminOverview>('admin_overview');
    await Promise.all(o.disputes.map(async (d) => { if (d.attachmentUrl) d.attachmentUrl = await this.sign(d.attachmentUrl); }));
    return o;
  }
  async adminResolveDispute(id: ID, outcome: 'refund' | 'release' | 'settlement', workerCents: number | null, note: string) {
    await this.rpc('admin_resolve_dispute', { p_id: id, p_outcome: outcome, p_worker_cents: workerCents, p_note: note });
  }
  async adminSetJobDisabled(id: ID, disabled: boolean) { await this.rpc('admin_set_job_disabled', { p_job: id, p_disabled: disabled }); }
  async adminUpdateSettings(p: Partial<PlatformSettings>) { await this.rpc('admin_update_settings', { p }); }
  async adminSetCategory(c: Category) { await this.rpc('admin_set_category', { p: c }); }
  async adminReviewDispute(id: ID, action: 'start' | 'keep' | 'amend' | 'remove', note: string, amendedBody: string | null) {
    await this.rpc('admin_review_dispute', { p_id: id, p_action: action, p_note: note, p_amended_body: amendedBody });
  }
  async adminCloseReport(id: ID, note: string) { await this.rpc('admin_close_report', { p_id: id, p_note: note }); }
  async adminResolveBonus(id: ID, outcome: 'pay' | 'refund', note: string) { await this.rpc('admin_resolve_bonus', { p_id: id, p_outcome: outcome, p_note: note }); }

  // ───────────── Live updates ─────────────
  subscribe(cb: () => void) {
    this.listeners.add(cb);
    this.resubscribe();
    return () => {
      this.listeners.delete(cb);
      if (this.listeners.size === 0) this.teardown();
    };
  }

  private emit = () => this.listeners.forEach((l) => l());

  private teardown() {
    if (this.channel) this.sb.removeChannel(this.channel);
    this.channel = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
  }

  /** Realtime for notifications and messages (RLS limits rows to the user), plus a slow poll as a safety net. */
  private resubscribe() {
    this.teardown();
    if (!this.userId || this.listeners.size === 0) return;
    this.channel = this.sb
      .channel(`user-${this.userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${this.userId}` }, this.emit)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, this.emit)
      .subscribe();
    this.pollTimer = setInterval(this.emit, 20000);
  }
}
