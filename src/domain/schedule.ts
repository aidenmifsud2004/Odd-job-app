import { dateLong, dateTime, time24 } from './format';
import type { JobSummary } from './types';

export function scheduleText(j: Pick<JobSummary, 'scheduleType' | 'scheduledAt' | 'deadline' | 'mode'> & { endAt?: string | null }): string {
  if (j.scheduleType === 'asap') return 'As soon as possible';
  if (j.scheduleType === 'scheduled' && j.scheduledAt && j.endAt) return `${dateLong(j.scheduledAt)} – ${dateLong(j.endAt)}, from ${time24(j.scheduledAt)}`;
  if (j.scheduleType === 'scheduled' && j.scheduledAt) return dateTime(j.scheduledAt);
  if (j.deadline) return `Flexible · by ${dateLong(j.deadline)}`;
  return 'Flexible timing';
}
