/** Human-readable status lines for My jobs cards. */
import { countdown, euro } from './format';
import type { Tone } from './status';
import type { HiringItem, WorkingItem } from './types';

export function hiringStatus(h: HiringItem): { label: string; tone: Tone; detail: string; bucket: number } {
  const b = h.booking;
  const j = h.job;
  if (b && b.status === 'disputed') return { label: 'Disputed', tone: 'danger', detail: 'Payment release is paused while we review it.', bucket: 0 };
  if (b && b.status === 'completion_requested')
    return { label: 'Confirm completion', tone: 'warning', detail: `${h.worker?.name ?? 'The worker'} says it’s done · auto-release in ${b.autoReleaseAt ? countdown(b.autoReleaseAt) : '48 hrs'}`, bucket: 0 };
  if (j.status === 'open' && h.awaitingResponseCount > 0)
    return { label: `${h.awaitingResponseCount} waiting for you`, tone: 'primary', detail: `${h.applicationCount} active application${h.applicationCount === 1 ? '' : 's'}`, bucket: 0 };
  if (j.status === 'open')
    return { label: 'Open', tone: 'primary', detail: h.applicationCount ? `${h.applicationCount} active application${h.applicationCount === 1 ? '' : 's'}` : 'Waiting for applications', bucket: 1 };
  if (b && b.status === 'in_progress') return { label: 'In progress', tone: 'primary', detail: `${h.worker?.name ?? 'The worker'} is working on it`, bucket: 0 };
  if (b && b.status === 'confirmed' && b.startRequestedBy && b.startRequestedBy !== b.customerId)
    return { label: 'Confirm start', tone: 'warning', detail: `${h.worker?.name ?? 'The worker'} is ready to start`, bucket: 0 };
  if (b && b.status === 'confirmed') return { label: 'Booked', tone: 'success', detail: `${h.worker?.name ?? 'Worker'} · ${euro(b.totalCents)} paid (simulated)`, bucket: 2 };
  if (j.status === 'completed') return { label: 'Completed', tone: 'neutral', detail: h.worker ? `Done by ${h.worker.name}` : 'Completed', bucket: 3 };
  if (j.status === 'cancelled') return { label: 'Cancelled', tone: 'muted', detail: b?.cancelReason ?? 'Cancelled', bucket: 4 };
  if (j.status === 'withdrawn') return { label: 'Withdrawn', tone: 'muted', detail: 'You withdrew this listing', bucket: 4 };
  if (j.status === 'disabled') return { label: 'Removed', tone: 'danger', detail: 'Removed by Odd Job', bucket: 4 };
  return { label: j.status, tone: 'neutral', detail: '', bucket: 4 };
}

export function workingStatus(w: WorkingItem): { label: string; tone: Tone; detail: string; bucket: number } {
  const a = w.application;
  const b = w.booking;
  if (b) {
    if (b.status === 'in_progress') return { label: 'In progress', tone: 'primary', detail: `${euro(b.amountCents)} secured · request completion when done`, bucket: 0 };
    if (b.status === 'confirmed' && b.startRequestedBy && b.startRequestedBy === b.customerId)
      return { label: 'Confirm start', tone: 'warning', detail: 'The customer is ready to start', bucket: 0 };
    if (b.status === 'confirmed') return { label: 'Booked · payment secured', tone: 'success', detail: `${euro(b.amountCents)} waiting for you once the job is done`, bucket: 0 };
    if (b.status === 'completion_requested')
      return { label: 'Awaiting payment release', tone: 'warning', detail: b.autoReleaseAt ? `Auto-release in ${countdown(b.autoReleaseAt)} unless disputed` : 'Waiting for the customer', bucket: 0 };
    if (b.status === 'disputed') return { label: 'Disputed', tone: 'danger', detail: 'Payment release is paused', bucket: 0 };
    if (b.status === 'completed') {
      const p = w.payout;
      const paid = p ? p.releasedCents : b.amountCents;
      return { label: 'Completed', tone: 'neutral', detail: `${euro(paid)} paid to you (simulated)`, bucket: 3 };
    }
    if (b.status === 'cancelled') return { label: 'Cancelled', tone: 'muted', detail: b.cancelReason ?? 'Booking cancelled', bucket: 4 };
  }
  switch (a.status) {
    case 'pending':
      return { label: a.isAlternativeOffer ? 'Offer sent' : 'Applied', tone: 'primary', detail: `${euro(a.amountCents)} · waiting for the customer`, bucket: 1 };
    case 'countered':
      return { label: 'Counteroffer', tone: 'warning', detail: `The customer offered ${euro(a.amountCents)} — your move`, bucket: 0 };
    case 'outdated':
      return { label: 'Job changed', tone: 'warning', detail: 'Review the new details and apply again', bucket: 1 };
    case 'declined':
      return { label: 'Not selected', tone: 'muted', detail: 'The customer chose someone else', bucket: 4 };
    case 'unsuccessful':
      return { label: 'Job filled', tone: 'muted', detail: 'This job is no longer available', bucket: 4 };
    case 'withdrawn':
      return { label: 'Withdrawn', tone: 'muted', detail: 'You withdrew', bucket: 4 };
    default:
      return { label: a.status, tone: 'neutral', detail: '', bucket: 4 };
  }
}
