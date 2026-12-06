import type { PlatformSettings } from './types';

/** Default provisional pricing. The live values come from platform settings. */
export const DEFAULT_SETTINGS: PlatformSettings = {
  bookingFeeBps: 800,
  minBookingFeeCents: 250,
  workerCommissionBps: 0,
  minJobCents: 1000,
  completionWindowHours: 48,
  reviewWindowDays: 7,
  betaToolsEnabled: true,
};

/** Upper bound to stop typos such as €40000 instead of €40. */
export const MAX_JOB_CENTS = 1_000_000; // €10,000

export interface PriceBreakdown {
  jobCents: number;
  feeCents: number;
  totalCents: number;
  workerReceivesCents: number;
  platformReceivesCents: number;
}

/**
 * Booking fee = the greater of (bookingFeeBps of the job amount) or the minimum fee.
 * Percentages are rounded half-up to the nearest cent. Everything is integer cents.
 */
export function bookingFeeCents(jobCents: number, s: Pick<PlatformSettings, 'bookingFeeBps' | 'minBookingFeeCents'>): number {
  assertCents(jobCents);
  const pct = Math.floor((jobCents * s.bookingFeeBps + 5000) / 10000);
  return Math.max(pct, s.minBookingFeeCents);
}

export function workerCommissionCents(jobCents: number, s: Pick<PlatformSettings, 'workerCommissionBps'>): number {
  return Math.floor((jobCents * s.workerCommissionBps + 5000) / 10000);
}

export function priceBreakdown(jobCents: number, s: PlatformSettings): PriceBreakdown {
  const fee = bookingFeeCents(jobCents, s);
  const commission = workerCommissionCents(jobCents, s);
  return {
    jobCents,
    feeCents: fee,
    totalCents: jobCents + fee,
    workerReceivesCents: jobCents - commission,
    platformReceivesCents: fee + commission,
  };
}

export function assertCents(value: number) {
  if (!Number.isInteger(value) || value < 0) throw new Error('Amounts must be whole, non-negative cents.');
}

/** Parses user input such as "40", "40.5", "€40,50" into cents. Returns null if invalid. */
export function parseEuroInput(input: string): number | null {
  const cleaned = input.replace(/[€\s]/g, '').replace(',', '.');
  if (!/^\d{1,6}(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return parseInt(whole, 10) * 100 + parseInt((frac + '00').slice(0, 2), 10);
}

export function validateJobAmount(cents: number | null, s: Pick<PlatformSettings, 'minJobCents'>): string | null {
  if (cents == null) return 'Enter an amount.';
  if (!Number.isInteger(cents)) return 'Enter a valid amount.';
  if (cents < s.minJobCents) return `The minimum payment is €${(s.minJobCents / 100).toFixed(0)}.`;
  if (cents > MAX_JOB_CENTS) return 'That amount is too high for the beta.';
  return null;
}
