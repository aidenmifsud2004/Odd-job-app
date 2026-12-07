/**
 * Help centre content. Edit the questions and answers here — the Help screen
 * (src/app/help.tsx) shows whatever is in this list, with search.
 *
 * Keep answers true to what the app actually does. Amounts that admins can
 * change (fee, minimum job) are filled in from platform settings at runtime:
 * use {fee}, {minFee}, {minJob}, {releaseHours} and {reviewDays}.
 */
export interface FaqItem {
  q: string;
  a: string;
}
export interface FaqCategory {
  id: string;
  title: string;
  icon: string; // Ionicons outline name
  items: FaqItem[];
}

export const FAQ: FaqCategory[] = [
  {
    id: 'start',
    title: 'Getting started',
    icon: 'rocket-outline',
    items: [
      { q: 'What is Odd Job?', a: 'Odd Job is a marketplace for small, everyday jobs in Malta — like assembling furniture, garden tidying or help with a spreadsheet. Anyone can post a job, and anyone can apply to do one.' },
      { q: 'Do I need separate accounts to hire and to work?', a: 'No. One account does both. In My jobs, “Hiring” shows jobs you posted and “Working” shows jobs you applied for.' },
      { q: 'How do I get back to the job list?', a: 'Tap Explore at the bottom of the screen at any time. It’s always the first tab.' },
      { q: 'What is the difference between All jobs, In-person and Remote?', a: 'Use the selector under “Available jobs” in Explore. In-person jobs show the locality (the exact address is only shared after booking). Remote jobs can be done from anywhere. Your choice is remembered next time.' },
      { q: 'Can I change the colours or text size?', a: 'Yes. Go to Profile → Settings → Appearance. Choose Classic lavender, Dark, Sage green, High contrast or “Match my phone”, and Standard, Large or Extra large text. Browser and phone zoom also work.' },
    ],
  },
  {
    id: 'posting',
    title: 'Posting jobs',
    icon: 'add-circle-outline',
    items: [
      { q: 'How do I post a job?', a: 'Tap “Post a job” in Explore or the + button in the middle of the tab bar. Five short steps: details, location, timing, payment, then review and publish. Your draft saves automatically.' },
      { q: 'Does posting cost anything?', a: 'Publishing is free. You only pay when you book someone. The minimum job payment is {minJob}.' },
      { q: 'What does “Negotiable” mean?', a: 'People can apply for your price or propose a different amount with a short reason. You can accept, decline or make a counteroffer. With “Fixed price”, people apply for exactly your amount.' },
      { q: 'How do multi-day jobs work?', a: 'Under “How long will it take?”, choose “Multiple days”. Pick the first day and start time, the last day, and the hours of work per day. The payment you enter is one total for the whole job, not a daily rate.' },
      { q: 'Can I edit a job after posting?', a: 'Yes, while it’s open. If you change something important (like the price or the time), anyone who already applied is told and needs to apply again under the new terms.' },
      { q: 'How do I sort or filter applicants?', a: 'Open the job from My jobs → Hiring. Above the applicants you can sort (order applied, highest rating, most jobs done, newest, lowest or highest offer) and filter by rating. “New” means someone has no reviews yet — not a low rating.' },
      { q: 'What jobs are not allowed during the beta?', a: 'Electrical, gas or plumbing work, work at height, childcare or care work, driving people, or anything that needs a licence.' },
    ],
  },
  {
    id: 'applying',
    title: 'Applying for jobs',
    icon: 'hand-left-outline',
    items: [
      { q: 'How do I apply?', a: 'Open a job in Explore and tap Apply. For negotiable jobs you can also propose a different amount with a short explanation.' },
      { q: 'When do I get the exact address?', a: 'Only after the customer books you and the (simulated) payment is confirmed. Until then you only see the locality.' },
      { q: 'What happens if two of my jobs overlap?', a: 'Odd Job warns you when you apply for, accept or book a job that overlaps another booking. It never stops you — it’s up to you to manage your time.' },
      { q: 'Where can I see my upcoming jobs?', a: 'My jobs → Calendar shows a month view and an upcoming list, labelled Hiring or Working, including multi-day jobs and remote deadlines. ASAP and flexible jobs without a set time appear under “Unscheduled”. It isn’t synced with your phone’s calendar.' },
      { q: 'How do I start a job?', a: 'After booking, either person taps “Start job” on the booking. The other person confirms (in person when you are both there, or “ready to start” for remote jobs). The job then shows as In progress and the on-job screen opens.' },
      { q: 'How do I finish a job?', a: 'On the on-job screen, the worker taps the large “Complete job” button to ask the customer to confirm. Multi-day jobs can end each day’s session without completing the whole job.' },
    ],
  },
  {
    id: 'payments',
    title: 'Payments',
    icon: 'card-outline',
    items: [
      { q: 'Are payments real?', a: 'No. During the beta every payment, refund and release is simulated. No card details are collected and no real money moves. Simulated funds are not a regulated escrow service.' },
      { q: 'What fees are there?', a: 'The customer pays a booking fee of {fee} of the job payment (minimum {minFee}). Workers receive the full amount — there is no worker commission during the beta.' },
      { q: 'When is the worker paid?', a: 'When the customer confirms the job is complete. If the worker asks for completion and the customer doesn’t respond, the payment is released automatically after {releaseHours} hours unless a dispute is raised.' },
      { q: 'What is the ASAP completion bonus?', a: 'Customers can add an optional bonus to an ASAP job, paid only if the work is completed within a set time of the booking — for example €30 plus a €10 bonus if done within 3 hours (up to €40). The standard payment is never reduced. The worker’s completion request time is what counts, so a slow confirmation by the customer doesn’t cost the worker the bonus. To keep people safe, bonuses aren’t offered on moving and lifting jobs, and only single-day ASAP jobs can have one.' },
      { q: 'What happens to the bonus if the deadline is missed?', a: 'The bonus (and its share of the fee) is held for 48 hours in case the worker disputes it, then refunded to the customer (simulated). The standard payment is unaffected.' },
      { q: 'What if a booking is cancelled?', a: 'A booking can be cancelled until the job starts, with a full simulated refund to the customer. Once the job has started it can’t be cancelled — if it can’t be finished, raise a dispute so partly completed work can be settled.' },
    ],
  },
  {
    id: 'ratings',
    title: 'Ratings and disputes',
    icon: 'star-outline',
    items: [
      { q: 'How do reviews work?', a: 'After a job is complete, both people have {reviewDays} days to leave a review. Reviews are double-blind: neither of you can see the other’s review until both are submitted or the {reviewDays} days are up.' },
      { q: 'What are the quick tags on reviews?', a: 'After choosing stars you can tap tags such as “Arrived on time” or “Clear instructions”. Tags change with the rating and with who is being reviewed. Comments are optional. Tags that come up often appear on profiles once there are enough reviews.' },
      { q: 'Can I dispute a review I received?', a: 'Yes, once it’s published, if it breaks the rules — for example false information, offensive language, harassment, private information, or a review unrelated to the job. Open the booking and tap “Dispute this review”. You can follow the status: Submitted, Under review, Resolved or Rejected. Reviews aren’t removed just because you disagree.' },
      { q: 'How do I dispute a job or payment?', a: 'Open the booking and tap “Raise a dispute”. Payment release pauses until Odd Job reviews it. A dispute can end with a refund, a release to the worker, or a settlement for partly completed work.' },
      { q: 'Something serious happened. Should I use a review?', a: 'No — please use Safety → Report a safety concern. Reviews are not the place for safety allegations.' },
    ],
  },
  {
    id: 'safety',
    title: 'Safety',
    icon: 'shield-checkmark-outline',
    items: [
      { q: 'What is the Safety button?', a: 'A discreet shield button available on bookings, the on-job screen and booking chats. It lets you share booking details with someone you trust, set check-in reminders, mark that you arrived or left safely, report a concern, block someone, and see emergency information.' },
      { q: 'Does Odd Job alert anyone automatically?', a: 'No. Odd Job does not notify your contacts, the police or anyone else automatically, and it does not track your location. Sharing details only happens when you choose to share them yourself.' },
      { q: 'How do check-in reminders work?', a: 'You choose 30 minutes, 1 hour, 2 hours or a custom time. When it’s due, the app asks “Are you safe?”. Reminders only work while Odd Job is open on your phone — a closed web app can’t remind you, so don’t rely on them alone.' },
      { q: 'What should I do in an emergency?', a: 'Call 112, the free European emergency number that works in Malta. The Safety screen has a button to call it.' },
      { q: 'How do I block or report someone?', a: 'From their profile or the Safety screen. Blocking stops them seeing your jobs and applying to them.' },
    ],
  },
  {
    id: 'beta',
    title: 'Beta information',
    icon: 'flask-outline',
    items: [
      { q: 'What is a “Demo” job or person?', a: 'Fictional listings and people that let you try every step on your own. They’re always labelled “Demo”, use fictional addresses and initials instead of photos, and their actions are simulated.' },
      { q: 'Is my data shared between devices?', a: 'In demo mode, everything stays on this device. Data is only shared between devices when Odd Job is connected to the shared beta server, which the founder sets up.' },
      { q: 'Will I get notifications when the app is closed?', a: 'Not yet. Notifications appear inside the app (the bell icon). Background push notifications are not part of the beta.' },
      { q: 'How do I get the newest version?', a: 'Just open Odd Job. It checks for updates when it starts and when you come back to it, then reloads itself. Your data is kept.' },
      { q: 'How do I give feedback?', a: 'Tell the founder directly — your feedback shapes what comes next.' },
    ],
  },
];

export function fillFaq(text: string, v: { fee: string; minFee: string; minJob: string; releaseHours: number; reviewDays: number }) {
  return text
    .replace(/\{fee\}/g, v.fee)
    .replace(/\{minFee\}/g, v.minFee)
    .replace(/\{minJob\}/g, v.minJob)
    .replace(/\{releaseHours\}/g, String(v.releaseHours))
    .replace(/\{reviewDays\}/g, String(v.reviewDays));
}
