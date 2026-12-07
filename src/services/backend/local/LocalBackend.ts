/**
 * Local demo mode backend: all data lives on this device (AsyncStorage).
 * Great for trying Odd Job instantly; for testing between several people,
 * configure Supabase (see README.md) and the app switches to the shared backend.
 */
import { onBeforeReload } from '../../lifecycle';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AttachmentInput, Category, ID, JobDraftInput, PlatformSettings } from '../../../domain/types';
import { AppError } from '../errors';
import type { Backend, DemoAction, DemoJobSeed, JobEditPatch, ProfilePatch, Session } from '../types';
import { migrateDB, type LocalDB } from './db';
import { LocalEngine, emptyDB } from './engine';

const KEY = 'oddjob.localdb.v1';

export class LocalBackend implements Backend {
  readonly mode = 'local' as const;
  private engine: LocalEngine | null = null;
  private loading: Promise<LocalEngine> | null = null;
  private listeners = new Set<() => void>();
  private authListeners = new Set<(s: Session | null) => void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  private async e(): Promise<LocalEngine> {
    if (this.engine) return this.engine;
    if (!this.loading) {
      this.loading = (async () => {
        let db: LocalDB;
        try {
          const raw = await AsyncStorage.getItem(KEY);
          // Upgrade older saved data in place; never wipe it because the format changed.
          db = (raw ? migrateDB(JSON.parse(raw)) : null) ?? emptyDB();
        } catch {
          db = emptyDB();
        }
        this.engine = new LocalEngine(db, { onChange: () => this.changed() });
        return this.engine;
      })();
    }
    return this.loading;
  }

  /**
   * Saves at most 150 ms after a change. (Beta 1 restarted the wait on every
   * change, so a steady stream of demo activity could postpone saving and a
   * reload could lose the latest changes.) Pending data is also written
   * immediately before a reload or when the app is hidden.
   */
  private changed() {
    if (!this.saveTimer) this.saveTimer = setTimeout(() => this.flush(), 150);
    this.listeners.forEach((l) => l());
  }

  flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.engine) AsyncStorage.setItem(KEY, JSON.stringify(this.engine.db)).catch(() => {});
  }

  constructor() {
    onBeforeReload(() => {
      if (this.saveTimer) this.flush();
    });
  }

  private async uid(): Promise<{ e: LocalEngine; uid: ID }> {
    const e = await this.e();
    if (!e.db.session) throw new AppError('Please log in again.', 'unauthenticated');
    return { e, uid: e.db.session.userId };
  }

  /** Simulate network latency so loading states are exercised in demo mode. */
  private async run<T>(fn: (e: LocalEngine, uid: ID) => T): Promise<T> {
    const { e, uid } = await this.uid();
    await new Promise((r) => setTimeout(r, 60));
    return fn(e, uid);
  }

  // Auth
  async getSession(): Promise<Session | null> {
    const e = await this.e();
    if (!e.db.session) return null;
    if (!e.db.profiles.some((p) => p.id === e.db.session!.userId)) return null;
    return { userId: e.db.session.userId, email: e.db.session.email };
  }
  async signUp(input: { name: string; email: string; password: string }) {
    const e = await this.e();
    const s = e.signUp(input.name, input.email, input.password);
    this.authListeners.forEach((l) => l(s));
    return s;
  }
  async signIn(input: { email: string; password: string }) {
    const e = await this.e();
    const s = e.signIn(input.email, input.password);
    this.authListeners.forEach((l) => l(s));
    return s;
  }
  async signOut() {
    const e = await this.e();
    e.signOut();
    this.authListeners.forEach((l) => l(null));
  }
  onAuthChange(cb: (s: Session | null) => void) {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }

  // Reference data
  async getSettings(): Promise<PlatformSettings> {
    return { ...(await this.e()).db.settings };
  }
  async listCategories(): Promise<Category[]> {
    return (await this.e()).db.categories.filter((c) => c.enabled).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  // Profiles
  getMyProfile() { return this.run((e, u) => e.getMyProfile(u)); }
  getProfileDetails(id: ID) { return this.run((e, u) => e.getProfileDetails(u, id)); }
  updateProfile(p: ProfilePatch) { return this.run((e, u) => e.updateProfile(u, p)); }
  addQualification(q: { title: string; issuer: string | null; year: number | null }) { return this.run((e, u) => e.addQualification(u, q)); }
  removeQualification(id: ID) { return this.run((e, u) => e.removeQualification(u, id)); }
  addPortfolioItem(p: { photoUri: string; title: string; description: string | null }) {
    return this.run((e, u) => e.addPortfolioItem(u, { photoUrl: p.photoUri, title: p.title, description: p.description }));
  }
  removePortfolioItem(id: ID) { return this.run((e, u) => e.removePortfolioItem(u, id)); }
  async uploadFile(file: AttachmentInput): Promise<string> {
    // In local mode files stay on the device; we simply keep their local URI.
    return file.uri;
  }
  async requestAccountDeletion() {
    await this.run((e, u) => e.requestAccountDeletion(u));
    this.authListeners.forEach((l) => l(null));
  }

  // Jobs
  listMarketplace() { return this.run((e, u) => e.listMarketplace(u)); }
  getJob(id: ID) { return this.run((e, u) => e.getJob(u, id)); }
  saveDraft(d: JobDraftInput) { return this.run((e, u) => e.saveDraft(u, d)); }
  getDraft(id: ID) { return this.run((e, u) => e.getDraft(u, id)); }
  listDrafts() { return this.run((e, u) => e.listDrafts(u)); }
  deleteDraft(id: ID) { return this.run((e, u) => e.deleteDraft(u, id)); }
  publishDraft(id: ID) { return this.run((e, u) => e.publishDraft(u, id)); }
  editJob(id: ID, p: JobEditPatch) { return this.run((e, u) => e.editJob(u, id, p)); }
  withdrawJob(id: ID) { return this.run((e, u) => e.withdrawJob(u, id)); }

  // My jobs
  listHiring() { return this.run((e, u) => e.listHiring(u)); }
  listWorking() { return this.run((e, u) => e.listWorking(u)); }

  // Applications
  applyToJob(i: { jobId: ID; amountCents: number | null; message: string | null; termsVersion: number }) { return this.run((e, u) => e.applyToJob(u, i)); }
  withdrawApplication(id: ID) { return this.run((e, u) => e.withdrawApplication(u, id)); }
  listApplicants(id: ID) { return this.run((e, u) => e.listApplicants(u, id)); }
  getApplication(id: ID) { return this.run((e, u) => e.getApplication(u, id)); }
  makeOffer(id: ID, a: number, m: string | null) { return this.run((e, u) => e.makeOffer(u, id, a, m)); }
  acceptCounteroffer(id: ID) { return this.run((e, u) => e.acceptCounteroffer(u, id)); }
  declineCounteroffer(id: ID) { return this.run((e, u) => e.declineCounteroffer(u, id)); }
  declineApplication(id: ID) { return this.run((e, u) => e.declineApplication(u, id)); }

  // Checkout
  startCheckout(id: ID, key: string) { return this.run((e, u) => e.startCheckout(u, id, key)); }
  async confirmPayment(id: ID, outcome: 'succeed' | 'fail') {
    await new Promise((r) => setTimeout(r, 900)); // feels like a real payment
    return this.run((e, u) => e.confirmPayment(u, id, outcome));
  }

  // Bookings
  getBooking(id: ID) { return this.run((e, u) => e.getBooking(u, id)); }
  completeJob(id: ID) { return this.run((e, u) => e.completeJob(u, id)); }
  requestCompletion(id: ID, note: string | null, att: AttachmentInput | null) {
    return this.run((e, u) => e.requestCompletion(u, id, note, att ? { url: att.uri, name: att.name, kind: att.kind } : null));
  }
  raiseDispute(id: ID, i: { reason: string; description: string | null; attachment: AttachmentInput | null }) {
    return this.run((e, u) => e.raiseDispute(u, id, { reason: i.reason, description: i.description, attachmentUrl: i.attachment?.uri ?? null }));
  }
  cancelBooking(id: ID, reason: string) { return this.run((e, u) => e.cancelBooking(u, id, reason)); }
  submitReview(id: ID, r: number, b: string | null, tags: string[]) { return this.run((e, u) => e.submitReview(u, id, r, b, tags)); }
  requestStart(id: ID) { return this.run((e, u) => e.requestStart(u, id)); }
  confirmStart(id: ID) { return this.run((e, u) => e.confirmStart(u, id)); }
  endSession(id: ID) { return this.run((e, u) => e.endSession(u, id)); }
  resumeSession(id: ID) { return this.run((e, u) => e.resumeSession(u, id)); }
  disputeBonus(id: ID, reason: string) { return this.run((e, u) => e.disputeBonus(u, id, reason)); }
  disputeReview(id: ID, i: { reason: string; explanation: string; evidence: AttachmentInput | null }) {
    return this.run((e, u) => e.disputeReview(u, id, { reason: i.reason, explanation: i.explanation, evidenceUrl: i.evidence?.uri ?? null }));
  }

  // Messaging
  listConversations() { return this.run((e, u) => e.listConversations(u)); }
  getConversation(id: ID) { return this.run((e, u) => e.getConversation(u, id)); }
  sendMessage(id: ID, i: { body: string | null; attachment: AttachmentInput | null }) {
    return this.run((e, u) =>
      e.sendMessage(u, id, { body: i.body, attachmentUrl: i.attachment?.uri ?? null, attachmentName: i.attachment?.name ?? null, attachmentType: i.attachment?.kind ?? null }),
    );
  }
  markConversationRead(id: ID) { return this.run((e, u) => e.markConversationRead(u, id)); }
  archiveConversation(id: ID) { return this.run((e, u) => e.archiveConversation(u, id)); }
  restoreConversation(id: ID) { return this.run((e, u) => e.restoreConversation(u, id)); }

  // Notifications
  listNotifications() { return this.run((e, u) => e.listNotifications(u)); }
  markNotificationRead(id: ID) { return this.run((e, u) => e.markNotificationRead(u, id)); }
  markAllNotificationsRead() { return this.run((e, u) => e.markAllNotificationsRead(u)); }
  async unreadCounts() {
    const { e, uid } = await this.uid();
    return e.unreadCounts(uid);
  }

  // Safety
  report(t: 'user' | 'job' | 'message', id: ID, reason: string) { return this.run((e, u) => e.report(u, t, id, reason)); }
  blockUser(id: ID) { return this.run((e, u) => e.blockUser(u, id)); }
  async reportSafety(id: ID, i: { category: string; description: string }) { await this.run((e, u) => e.reportSafety(u, id, i)); }

  async tick() {
    const e = await this.e();
    e.tick();
  }

  // Demo
  async demoProfiles() { return (await this.e()).demoProfiles(); }
  demoSeedJobs(seeds: DemoJobSeed[]) { return this.run((e, u) => e.demoSeedJobs(u, seeds)); }
  demoRequestApplicants(id: ID) { return this.run((e, u) => e.demoRequestApplicants(u, id)); }
  async demoAct(actorId: ID, action: DemoAction) {
    const { e, uid } = await this.uid();
    return e.demoAct(uid, actorId, action);
  }
  async demoState() {
    const { e, uid } = await this.uid();
    return e.demoState(uid);
  }
  devAdvanceCompletion(id: ID) { return this.run((e, u) => e.devAdvanceCompletion(u, id)); }
  devAdvanceReviews(id: ID) { return this.run((e, u) => e.devAdvanceReviews(u, id)); }
  demoReset() { return this.run((e, u) => e.demoReset(u)); }

  // Admin
  adminOverview() { return this.run((e, u) => e.adminOverview(u)); }
  adminResolveDispute(id: ID, o: 'refund' | 'release' | 'settlement', w: number | null, n: string) { return this.run((e, u) => e.adminResolveDispute(u, id, o, w, n)); }
  adminSetJobDisabled(id: ID, d: boolean) { return this.run((e, u) => e.adminSetJobDisabled(u, id, d)); }
  adminUpdateSettings(p: Partial<PlatformSettings>) { return this.run((e, u) => e.adminUpdateSettings(u, p)); }
  adminSetCategory(c: Category) { return this.run((e, u) => e.adminSetCategory(u, c)); }
  adminReviewDispute(id: ID, a: 'start' | 'keep' | 'amend' | 'remove', n: string, b: string | null) { return this.run((e, u) => e.adminReviewDispute(u, id, a, n, b)); }
  adminCloseReport(id: ID, n: string) { return this.run((e, u) => e.adminCloseReport(u, id, n)); }
  adminResolveBonus(id: ID, o: 'pay' | 'refund', n: string) { return this.run((e, u) => e.adminResolveBonus(u, id, o, n)); }

  subscribe(cb: () => void) {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  /** Wipes every local account and all local data on this device. */
  async wipeDevice() {
    await AsyncStorage.removeItem(KEY);
    this.engine = new LocalEngine(emptyDB(), { onChange: () => this.changed() });
    this.loading = Promise.resolve(this.engine);
    this.authListeners.forEach((l) => l(null));
  }
}
