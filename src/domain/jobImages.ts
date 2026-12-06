import type { JobSummary } from './types';

/** Default picture per category, used when a job has no photos of its own. */
const CATEGORY_STOCK: Record<string, string> = {
  moving: 'moving-boxes',
  assembly: 'assembly-flatpack',
  errands: 'errands-parcel',
  events: 'events-party',
  technology: 'technology-laptop',
  photography: 'photography-camera',
  creative: 'creative-design',
  digital: 'digital-spreadsheet',
  organisation: 'organisation-shelves',
  gaming: 'gaming-controller',
  gardening: 'gardening-pots',
  other: 'other-toolbox',
};

/** Image shown on job cards and job details: the job's first photo, or its category's illustration. */
export function jobCoverUri(job: Pick<JobSummary, 'coverPhotoUrl' | 'categoryId'>): string {
  return job.coverPhotoUrl ?? `demo://stock/${CATEGORY_STOCK[job.categoryId] ?? CATEGORY_STOCK.other}`;
}
