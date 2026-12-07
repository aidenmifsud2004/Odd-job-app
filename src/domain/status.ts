import type { ApplicationStatus, BookingStatus, JobStatus } from './types';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'muted';

export const JOB_STATUS_LABEL: Record<JobStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'muted' },
  open: { label: 'Open', tone: 'primary' },
  booked: { label: 'Booked', tone: 'success' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
  withdrawn: { label: 'Withdrawn', tone: 'muted' },
  disabled: { label: 'Removed', tone: 'danger' },
};

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Applied', tone: 'primary' },
  countered: { label: 'Counteroffer received', tone: 'warning' },
  declined: { label: 'Not selected', tone: 'muted' },
  withdrawn: { label: 'Withdrawn', tone: 'muted' },
  selected: { label: 'Booked', tone: 'success' },
  unsuccessful: { label: 'Job filled', tone: 'muted' },
  outdated: { label: 'Job changed', tone: 'warning' },
};

export const BOOKING_STATUS_LABEL: Record<BookingStatus, { label: string; tone: Tone }> = {
  confirmed: { label: 'Booked · payment secured', tone: 'success' },
  in_progress: { label: 'In progress', tone: 'primary' },
  completion_requested: { label: 'Awaiting completion', tone: 'warning' },
  disputed: { label: 'Disputed', tone: 'danger' },
  completed: { label: 'Completed', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};

export const ACTIVE_APPLICATION: ApplicationStatus[] = ['pending', 'countered'];
export const ACTIVE_BOOKING: BookingStatus[] = ['confirmed', 'in_progress', 'completion_requested', 'disputed'];
