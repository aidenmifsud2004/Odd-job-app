/**
 * Scheduling-conflict check used before applying for or booking a job.
 * It only warns: overlapping jobs are never prevented.
 */
import { buildCalendar, findConflicts } from '../domain/calendar';
import { dateLong, time24 } from '../domain/format';
import type { JobSummary } from '../domain/types';
import { backend } from './backend';

export async function conflictMessage(job: Pick<JobSummary, 'id' | 'scheduleType' | 'scheduledAt' | 'endAt' | 'dailyMinutes' | 'durationMinutes'>): Promise<string | null> {
  try {
    const [h, w] = await Promise.all([backend.listHiring(), backend.listWorking()]);
    const clashes = findConflicts(job, buildCalendar(h, w));
    if (!clashes.length) return null;
    const lines = clashes.slice(0, 3).map((c) => {
      const s = c.slots[0];
      return `• ${c.title} (${c.role === 'hiring' ? 'Hiring' : 'Working'}, ${dateLong(s.start)} ${time24(s.start)})`;
    });
    return `This overlaps with ${clashes.length === 1 ? 'another booking' : `${clashes.length} other bookings`}:\n${lines.join('\n')}${clashes.length > 3 ? '\n…' : ''}\n\nYou can still go ahead — just make sure you can manage both.`;
  } catch {
    return null; // never block on a failed check
  }
}
