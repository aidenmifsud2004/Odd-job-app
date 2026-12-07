-- ════════════════════════════════════════════════════════════════════
-- Odd Job Beta 2.0 — phase 3: starting a job, structured reviews,
-- review disputes and safety reports.
-- Safe to run more than once. Existing data is kept: new columns have
-- defaults or are nullable, and new tables start empty.
--
-- 1. Start job: after booking, one person taps "Start job" and the other
--    confirms. The booking becomes in_progress with a recorded start time.
--    Completion can only be requested once the job is in progress.
--    Multi-day jobs can end and resume daily sessions.
-- 2. Review tags (positive or negative lists, by star rating and role).
--    Double-blind publishing and the 7-day window are unchanged.
-- 3. Review disputes: only for published reviews you received, one per
--    review. The admin keeps, amends or removes the review. Removed reviews
--    are hidden, never deleted, and stop counting towards ratings.
-- 4. Safety reports linked to a booking, with open/closed status.
-- Mirrors LocalEngine (requestStart, confirmStart, submitReview,
-- disputeReview, decideReviewDispute, reportSafety, adminCloseReport).
-- ════════════════════════════════════════════════════════════════════

-- ───────────── Schema ─────────────
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('confirmed', 'in_progress', 'completion_requested', 'disputed', 'completed', 'cancelled'));
alter table public.bookings add column if not exists start_requested_by uuid references public.profiles(id) on delete set null;
alter table public.bookings add column if not exists start_requested_at timestamptz;
alter table public.bookings add column if not exists started_at timestamptz;
alter table public.bookings add column if not exists session_started_at timestamptz;
alter table public.bookings add column if not exists sessions_completed int not null default 0;

alter table public.reviews add column if not exists tags text[] not null default '{}';
alter table public.reviews add column if not exists removed_at timestamptz;
alter table public.reviews add column if not exists amended_at timestamptz;
do $$ begin
  alter table public.reviews add constraint reviews_tags_max check (cardinality(tags) <= 6);
exception when duplicate_object then null; end $$;

create table if not exists public.review_disputes (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique references public.reviews(id) on delete cascade,
  raised_by uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('false', 'offensive', 'harassment', 'unrelated', 'private', 'fraud', 'other')),
  explanation text not null check (char_length(explanation) between 20 and 1000),
  evidence_url text,
  status text not null default 'submitted' check (status in ('submitted', 'under_review', 'resolved', 'rejected')),
  outcome text check (outcome in ('kept', 'amended', 'removed')),
  admin_note text,
  simulated boolean not null default false,
  original_body text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- No policies: only the functions below read or write it.
alter table public.review_disputes enable row level security;

alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type in ('user', 'job', 'message', 'booking'));
alter table public.reports add column if not exists kind text not null default 'general';
alter table public.reports add column if not exists booking_id uuid references public.bookings(id) on delete cascade;
alter table public.reports add column if not exists status text not null default 'open';
alter table public.reports add column if not exists closed_at timestamptz;
alter table public.reports add column if not exists closed_note text;
do $$ begin
  alter table public.reports add constraint reports_kind_check check (kind in ('general', 'safety'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.reports add constraint reports_status_check check (status in ('open', 'closed'));
exception when duplicate_object then null; end $$;

-- ───────────── Review tags ─────────────
create or replace function public._review_tags(p_role text, p_positive boolean) returns text[] language sql immutable as $$
  select case
    when p_role = 'customer_to_worker' and p_positive then array['on_time', 'great_communication', 'excellent_quality', 'friendly', 'efficient', 'well_prepared', 'would_hire_again']
    when p_role = 'customer_to_worker' then array['late', 'poor_communication', 'not_as_agreed', 'poor_quality', 'unprofessional', 'unprepared']
    when p_positive then array['clear_instructions', 'friendly', 'accurate_description', 'good_communication', 'well_organised', 'would_work_again']
    else array['unclear_instructions', 'misleading_description', 'poor_communication', 'unreasonable_requests', 'disrespectful', 'unprepared_booking'] end $$;

-- 4–5 stars: positive tags; 1–2 stars: negative tags; 3 stars: both.
create or replace function public._review_tag_ok(p_role text, p_rating int, p_tag text) returns boolean language sql immutable as $$
  select (p_rating >= 3 and p_tag = any(public._review_tags(p_role, true)))
      or (p_rating <= 3 and p_tag = any(public._review_tags(p_role, false))) $$;

-- ───────────── JSON views (removed reviews never count) ─────────────
create or replace function public._rating(p_uid uuid, p_role text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'average', case when count(*) = 0 then null else round(avg(rating)::numeric, 1) end,
    'count', count(*))
  from public.reviews where reviewee_id = p_uid and role = p_role and published_at is not null and removed_at is null $$;

create or replace function public._review_json(r public.reviews) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', r.id, 'bookingId', coalesce(r.booking_id::text, ''), 'reviewerId', r.reviewer_id,
    'reviewerName', coalesce(p.name, 'Odd Job user'), 'reviewerAvatarUrl', p.avatar_url,
    'role', r.role, 'rating', r.rating, 'body', r.body, 'jobTitle', r.job_title, 'publishedAt', r.published_at,
    'tags', to_jsonb(coalesce(r.tags, '{}')), 'amended', r.amended_at is not null)
  from (select 1) x left join public.profiles p on p.id = r.reviewer_id $$;

create or replace function public._public_reviews(p_uid uuid, p_role text default null, p_limit int default 200) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(public._review_json(r) order by r.published_at desc), '[]'::jsonb)
  from (select * from public.reviews where reviewee_id = p_uid and published_at is not null and removed_at is null and (p_role is null or role = p_role)
        order by published_at desc limit p_limit) r $$;

-- Positive tags mentioned at least twice, once someone has at least three published reviews in that role (top 4 per role).
create or replace function public._highlights(p_uid uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('role', x.role, 'tag', x.tag, 'count', x.n) order by x.role, x.n desc, x.tag), '[]'::jsonb)
  from (
    select t.role, t.tag, t.n, row_number() over (partition by t.role order by t.n desc, t.tag) as rk
    from (
      select r.role, tag, count(*)::int as n
      from public.reviews r cross join lateral unnest(r.tags) as tag
      where r.reviewee_id = p_uid and r.published_at is not null and r.removed_at is null
        and tag = any(public._review_tags(r.role, true))
        and (select count(*) from public.reviews r2 where r2.reviewee_id = p_uid and r2.role = r.role and r2.published_at is not null and r2.removed_at is null) >= 3
      group by r.role, tag
    ) t where t.n >= 2
  ) x where x.rk <= 4 $$;

create or replace function public.get_profile_details(p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); p public.profiles; ph text;
begin
  select * into p from public.profiles where id = p_user;
  if not found or (p.deletion_requested_at is not null and p_user <> u) then perform public._err('This profile is no longer available.'); end if;
  if p_user = u then select phone into ph from public.profile_private where id = u; end if;
  return jsonb_build_object(
    'profile', public._profile_json(p, ph),
    'qualifications', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'userId', user_id, 'title', title, 'issuer', issuer, 'year', year) order by created_at) from public.qualifications where user_id = p_user), '[]'),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'userId', user_id, 'photoUrl', photo_url, 'title', title, 'description', description) order by created_at) from public.portfolio_items where user_id = p_user), '[]'),
    'stats', jsonb_build_object(
      'completedJobs', public._completed_jobs(p_user),
      'jobsPosted', (select count(*) from public.jobs where customer_id = p_user and status <> 'draft'),
      'workerRating', public._rating(p_user, 'customer_to_worker'),
      'customerRating', public._rating(p_user, 'worker_to_customer')),
    'reviews', public._public_reviews(p_user),
    'highlights', public._highlights(p_user));
end $$;

create or replace function public._booking_json(b public.bookings) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', b.id, 'jobId', b.job_id, 'customerId', b.customer_id, 'workerId', b.worker_id, 'status', b.status,
    'amountCents', b.amount_cents, 'feeCents', b.fee_cents, 'totalCents', b.total_cents,
    'completionRequestedAt', b.completion_requested_at, 'autoReleaseAt', b.auto_release_at,
    'completedAt', b.completed_at, 'cancelledAt', b.cancelled_at, 'cancelReason', b.cancel_reason,
    'reviewDeadline', b.review_deadline, 'createdAt', b.created_at,
    'startRequestedBy', b.start_requested_by, 'startRequestedAt', b.start_requested_at, 'startedAt', b.started_at,
    'sessionStartedAt', b.session_started_at, 'sessionsCompleted', coalesce(b.sessions_completed, 0)) $$;

create or replace function public._review_dispute_json(d public.review_disputes) returns jsonb language sql stable as $$
  select case when d.id is null then null else jsonb_build_object(
    'id', d.id, 'reviewId', d.review_id, 'raisedBy', d.raised_by, 'reason', d.reason, 'explanation', d.explanation,
    'evidenceUrl', d.evidence_url, 'status', d.status, 'outcome', d.outcome, 'adminNote', d.admin_note,
    'simulated', d.simulated, 'createdAt', d.created_at, 'updatedAt', d.updated_at) end $$;

create or replace function public.get_booking(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; j public.jobs; role text; other uuid; mine public.reviews; theirs public.reviews; po public.payouts; d public.disputes;
        rd public.review_disputes; closed boolean; addr text;
begin
  select * into b from public.bookings where id = p_id;
  if not found then perform public._err('This booking could not be found.'); end if;
  role := case when b.customer_id = u then 'customer' when b.worker_id = u then 'worker' when public._is_admin(u) then 'customer' end;
  if role is null then perform public._err('You don’t have access to this booking.'); end if;
  select * into j from public.jobs where id = b.job_id;
  other := case when role = 'customer' then b.worker_id else b.customer_id end;
  select * into mine from public.reviews where booking_id = b.id and reviewer_id = u;
  select * into theirs from public.reviews where booking_id = b.id and reviewer_id = other;
  if theirs.id is not null then select * into rd from public.review_disputes where review_id = theirs.id and raised_by = u; end if;
  select * into po from public.payouts where booking_id = b.id;
  select * into d from public.disputes where booking_id = b.id order by created_at desc limit 1;
  closed := b.reviews_closed_at is not null or (b.review_deadline is not null and b.review_deadline <= now());
  if j.mode = 'in_person' and b.status <> 'cancelled' then select address into addr from public.job_private where job_id = j.id; end if;
  return public._booking_json(b) || jsonb_build_object(
    'job', public._job_json(j), 'customer', public._person(b.customer_id), 'worker', public._person(b.worker_id),
    'viewerRole', role, 'address', addr, 'payout', public._payout_json(po),
    'dispute', case when d.id is null then null else jsonb_build_object('id', d.id, 'bookingId', d.booking_id, 'raisedBy', d.raised_by,
      'reason', d.reason, 'description', d.description, 'attachmentUrl', d.attachment_url, 'status', d.status, 'resolution', d.resolution,
      'settlementWorkerCents', d.settlement_worker_cents, 'resolutionNote', d.resolution_note, 'createdAt', d.created_at, 'resolvedAt', d.resolved_at) end,
    'conversationId', (select id from public.conversations where booking_id = b.id),
    'review', jsonb_build_object(
      'canReview', b.status = 'completed' and mine.id is null and not closed,
      'submitted', mine.id is not null,
      'myReview', case when mine.id is null then null else jsonb_build_object('rating', mine.rating, 'body', mine.body, 'tags', to_jsonb(coalesce(mine.tags, '{}'))) end,
      'theirReview', case when theirs.id is not null and theirs.published_at is not null and theirs.removed_at is null then public._review_json(theirs) else null end,
      'theirReviewDispute', public._review_dispute_json(rd),
      'theirSubmitted', theirs.id is not null,
      'windowClosed', closed),
    'mySafetyReports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'category', split_part(r.reason, ':', 1), 'status', r.status, 'createdAt', r.created_at) order by r.created_at)
      from public.reports r where r.kind = 'safety' and r.booking_id = b.id and r.reporter_id = u), '[]'));
end $$;

-- ───────────── Completion, disputes and cancellation follow the start step ─────────────
create or replace function public._complete_job(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.customer_id <> p_uid then perform public._err('Only the customer can confirm the job is complete.'); end if;
  if b.status = 'completed' then perform public._err('This job is already complete.'); end if;
  if b.status = 'disputed' then perform public._err('This booking is under dispute. Payment release is paused until it is resolved.'); end if;
  if b.status not in ('confirmed', 'in_progress', 'completion_requested') then perform public._err('This booking can’t be completed.'); end if;
  update public.bookings set session_started_at = null where id = p_id;
  perform public._release(b, p_uid, 'customer_confirmed');
end $$;

create or replace function public._request_completion(p_uid uuid, p_id uuid, p_note text, p_att_url text, p_att_name text, p_att_kind text) returns void language plpgsql as $$
declare b public.bookings; conv uuid; hrs int := (public._settings()).completion_window_hours; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.worker_id <> p_uid then perform public._err('Only the worker can request completion.'); end if;
  if b.status = 'completion_requested' then perform public._err('You have already requested completion.'); end if;
  if b.status = 'confirmed' then perform public._err('Start the job first: tap “Start job” on the booking.'); end if;
  if b.status <> 'in_progress' then perform public._err('Completion can’t be requested for this booking.'); end if;
  update public.bookings set status = 'completion_requested', completion_requested_at = now(), auto_release_at = now() + make_interval(hours => hrs),
    session_started_at = null where id = p_id;
  select id into conv from public.conversations where booking_id = p_id;
  if nullif(trim(coalesce(p_note, '')), '') is not null or p_att_url is not null then
    insert into public.messages (conversation_id, sender_id, kind, body, attachment_url, attachment_name, attachment_type)
    values (conv, p_uid, 'deliverable', nullif(left(trim(coalesce(p_note, '')), 1000), ''), p_att_url, p_att_name, case when p_att_kind in ('image', 'file') then p_att_kind end);
  end if;
  perform public._system_message(conv, 'The worker has asked for the job to be marked complete. Payment will be released automatically in ' || hrs || ' hours unless a dispute is raised.');
  select jobs.title into title from public.jobs where id = b.job_id;
  perform public._notify(b.customer_id, 'completion_requested', 'Completion requested',
    public._name(p_uid) || ' says “' || title || '” is done. Please confirm or raise a dispute within ' || hrs || ' hours.', '/booking/' || p_id);
end $$;

create or replace function public.raise_dispute(p_id uuid, p_reason text, p_description text, p_att_url text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status not in ('confirmed', 'in_progress', 'completion_requested') then perform public._err('A dispute can’t be raised for this booking.'); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform public._err('Please choose a reason.'); end if;
  insert into public.disputes (booking_id, raised_by, reason, description, attachment_url)
  values (p_id, u, left(trim(p_reason), 100), nullif(left(trim(coalesce(p_description, '')), 1000), ''), p_att_url);
  update public.bookings set status = 'disputed', auto_release_at = null, session_started_at = null where id = p_id; -- pauses automatic release
  select jobs.title into title from public.jobs where id = b.job_id;
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'A dispute has been raised. Payment release is paused while Odd Job reviews it.');
  perform public._notify(b.customer_id, 'dispute', 'Dispute raised', 'A dispute was raised for “' || title || '”. Payment release is paused.', '/booking/' || p_id);
  perform public._notify(b.worker_id, 'dispute', 'Dispute raised', 'A dispute was raised for “' || title || '”. Payment release is paused.', '/booking/' || p_id);
  perform public._audit(u, 'dispute_raised', 'booking', p_id::text);
end $$;

create or replace function public.cancel_booking(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; role text; title text; other uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  role := case when u = b.customer_id then 'customer' else 'worker' end;
  if b.status = 'disputed' then perform public._err('This booking is under dispute and can’t be cancelled.'); end if;
  if b.status in ('in_progress', 'completion_requested') then
    perform public._err('The job has already started. If it can’t be finished, raise a dispute so a partial payment can be agreed.');
  end if;
  if b.status <> 'confirmed' then perform public._err('This booking can’t be cancelled.'); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform public._err('Please give a short reason.'); end if;
  update public.payouts set status = 'refunded', refunded_cents = amount_cents, updated_at = now() where booking_id = p_id and status = 'pending';
  if not found then perform public._err('Payment has already been released.'); end if;
  update public.payments set status = 'refunded', updated_at = now() where id = b.payment_id;
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = u, cancel_reason = left(trim(p_reason), 300), auto_release_at = null where id = p_id;
  update public.jobs set status = 'cancelled', updated_at = now() where id = b.job_id returning jobs.title into title;
  perform public._system_message((select id from public.conversations where booking_id = p_id),
    'Booking cancelled by the ' || role || '. The customer has been refunded ' || public._euro(b.total_cents) || ' (simulated).');
  other := case when role = 'customer' then b.worker_id else b.customer_id end;
  perform public._notify(other, 'cancellation', 'Booking cancelled', '“' || title || '” was cancelled. Reason: ' || left(trim(p_reason), 200), '/booking/' || p_id);
  perform public._notify(u, 'cancellation', 'Booking cancelled', 'You cancelled “' || title || '”. A simulated refund has been issued.', '/booking/' || p_id);
  perform public._audit(u, 'booking_cancelled', 'booking', p_id::text, jsonb_build_object('reason', p_reason));
end $$;

-- ───────────── Start job and daily sessions ─────────────
create or replace function public._confirm_start(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare b public.bookings; title text; other uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or p_uid not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status = 'in_progress' then return; end if;
  if b.status <> 'confirmed' then perform public._err('This job can’t be started now.'); end if;
  if b.start_requested_by is null then perform public._err('Nobody has asked to start yet. Tap “Start job” to ask the other person.'); end if;
  if b.start_requested_by = p_uid then perform public._err('Waiting for the other person to confirm the start.'); end if;
  update public.bookings set status = 'in_progress', started_at = now(), session_started_at = now() where id = p_id;
  select jobs.title into title from public.jobs where id = b.job_id;
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'Job started. “' || title || '” is now in progress.');
  other := case when b.customer_id = p_uid then b.worker_id else b.customer_id end;
  perform public._notify(other, 'system', 'Job started', '“' || title || '” is now in progress.', '/active/' || p_id);
  perform public._audit(p_uid, 'job_started', 'booking', p_id::text);
end $$;

create or replace function public._request_start(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare b public.bookings; title text; other uuid;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or p_uid not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status = 'in_progress' then return; end if; -- already started: just reopen the job screen
  if b.status <> 'confirmed' then perform public._err('This job can’t be started now.'); end if;
  if b.start_requested_by is not null and b.start_requested_by <> p_uid then perform public._confirm_start(p_uid, p_id); return; end if;
  if b.start_requested_by = p_uid then return; end if; -- no duplicate requests
  update public.bookings set start_requested_by = p_uid, start_requested_at = now() where id = p_id;
  select jobs.title into title from public.jobs where id = b.job_id;
  other := case when b.customer_id = p_uid then b.worker_id else b.customer_id end;
  perform public._system_message((select id from public.conversations where booking_id = p_id),
    public._name(p_uid) || ' is ready to start. Waiting for ' || public._name(other) || ' to confirm.');
  perform public._notify(other, 'system', 'Ready to start?', public._name(p_uid) || ' is ready to start “' || title || '”. Confirm to begin.', '/booking/' || p_id);
end $$;

create or replace function public.request_start(p_id uuid) returns void
language sql security definer set search_path = public as $$ select public._request_start(public._uid(), p_id) $$;
create or replace function public.confirm_start(p_id uuid) returns void
language sql security definer set search_path = public as $$ select public._confirm_start(public._uid(), p_id) $$;

create or replace function public.end_session(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; j public.jobs; n int;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  select * into j from public.jobs where id = b.job_id;
  if j.end_at is null then perform public._err('Only multi-day jobs have daily sessions.'); end if;
  if b.status <> 'in_progress' or b.session_started_at is null then perform public._err('There is no session running.'); end if;
  update public.bookings set session_started_at = null, sessions_completed = sessions_completed + 1 where id = p_id returning sessions_completed into n;
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'Day ' || n || ' finished. The job continues — it isn’t complete yet.');
end $$;

create or replace function public.resume_session(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status <> 'in_progress' or b.session_started_at is not null then perform public._err('The job is already running.'); end if;
  update public.bookings set session_started_at = now() where id = p_id;
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'Day ' || (b.sessions_completed + 1) || ' started.');
end $$;

-- ───────────── Reviews with tags (double-blind publishing unchanged) ─────────────
create or replace function public._submit_review(p_uid uuid, p_id uuid, p_rating int, p_body text, p_tags text[]) returns void language plpgsql as $$
declare b public.bookings; role text; rrole text; title text; t text; tags text[] := coalesce(p_tags, '{}');
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or p_uid not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  role := case when p_uid = b.customer_id then 'customer' else 'worker' end;
  rrole := case when role = 'customer' then 'customer_to_worker' else 'worker_to_customer' end;
  if b.status <> 'completed' then perform public._err('You can review once the job is complete.'); end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then perform public._err('Please choose a rating from 1 to 5 stars.'); end if;
  if b.reviews_closed_at is not null or (b.review_deadline is not null and b.review_deadline <= now()) then perform public._err('The review window for this job has closed.'); end if;
  if exists (select 1 from public.reviews where booking_id = p_id and reviewer_id = p_uid) then perform public._err('You have already reviewed this job.'); end if;
  if cardinality(tags) > 6 then perform public._err('Please choose up to 6 tags.'); end if;
  if cardinality(tags) <> (select count(distinct x) from unnest(tags) x) then perform public._err('Please choose each tag only once.'); end if;
  foreach t in array tags loop
    if not public._review_tag_ok(rrole, p_rating, t) then perform public._err('One of the tags doesn’t match your rating. Please check your choices.'); end if;
  end loop;
  select jobs.title into title from public.jobs where id = b.job_id;
  insert into public.reviews (booking_id, reviewer_id, reviewee_id, role, rating, body, tags, job_title)
  values (p_id, p_uid, case when role = 'customer' then b.worker_id else b.customer_id end, rrole,
          p_rating, nullif(left(trim(coalesce(p_body, '')), 1000), ''), tags, title);
  if (select count(*) from public.reviews where booking_id = p_id) = 2 then perform public._publish_reviews(p_id); end if;
end $$;

-- Older app versions (cached on a phone) still call the versions without tags.
create or replace function public._submit_review(p_uid uuid, p_id uuid, p_rating int, p_body text) returns void
language sql as $$ select public._submit_review(p_uid, p_id, p_rating, p_body, '{}'::text[]) $$;
create or replace function public.submit_review(p_id uuid, p_rating int, p_body text, p_tags text[]) returns void
language sql security definer set search_path = public as $$ select public._submit_review(public._uid(), p_id, p_rating, p_body, p_tags) $$;
create or replace function public.submit_review(p_id uuid, p_rating int, p_body text) returns void
language sql security definer set search_path = public as $$ select public._submit_review(public._uid(), p_id, p_rating, p_body, '{}'::text[]) $$;

-- ───────────── Review disputes ─────────────
create or replace function public.dispute_review(p_review uuid, p_reason text, p_explanation text, p_evidence_url text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); r public.reviews;
begin
  select * into r from public.reviews where id = p_review;
  if not found or r.reviewee_id <> u then perform public._err('You can only dispute reviews about you.'); end if;
  if r.published_at is null or r.removed_at is not null then perform public._err('This review isn’t published.'); end if;
  if exists (select 1 from public.review_disputes where review_id = p_review) then perform public._err('You have already disputed this review.'); end if;
  if p_reason is null or p_reason not in ('false', 'offensive', 'harassment', 'unrelated', 'private', 'fraud', 'other') then perform public._err('Please choose a reason.'); end if;
  if char_length(trim(coalesce(p_explanation, ''))) < 20 then perform public._err('Please explain the problem in a little more detail (at least 20 characters).'); end if;
  if p_evidence_url is not null and p_evidence_url not like 'private-media/' || u::text || '/%' then perform public._err('Please attach the evidence again.'); end if;
  insert into public.review_disputes (review_id, raised_by, reason, explanation, evidence_url, original_body)
  values (p_review, u, p_reason, left(trim(p_explanation), 1000), p_evidence_url, r.body);
  perform public._audit(u, 'review_disputed', 'review', p_review::text, jsonb_build_object('reason', p_reason));
end $$;

-- Admin (or, for reviews written by demo people, the beta simulator) decides. Reviews are hidden, never deleted.
create or replace function public._decide_review_dispute(p_actor uuid, p_id uuid, p_action text, p_note text, p_amended text, p_simulated boolean) returns void language plpgsql as $$
declare d public.review_disputes; r public.reviews; msg text;
begin
  select * into d from public.review_disputes where id = p_id for update;
  if not found then perform public._err('Review dispute not found.'); end if;
  if d.status in ('resolved', 'rejected') then perform public._err('This review dispute has already been decided.'); end if;
  select * into r from public.reviews where id = d.review_id for update;
  if p_action = 'start' then
    if d.status <> 'submitted' then perform public._err('This review dispute is already under review.'); end if;
    update public.review_disputes set status = 'under_review', simulated = simulated or p_simulated, updated_at = now() where id = p_id;
  elsif p_action in ('keep', 'amend', 'remove') then
    if char_length(trim(coalesce(p_note, ''))) < 3 then perform public._err('Please add a short note explaining the decision.'); end if;
    if p_action = 'amend' then
      if char_length(trim(coalesce(p_amended, ''))) < 3 then perform public._err('Please enter the amended review text.'); end if;
      update public.reviews set body = left(trim(p_amended), 1000), amended_at = now() where id = r.id;
    elsif p_action = 'remove' then
      update public.reviews set removed_at = now() where id = r.id;
    end if;
    update public.review_disputes set
      status = case when p_action = 'keep' then 'rejected' else 'resolved' end,
      outcome = case p_action when 'keep' then 'kept' when 'amend' then 'amended' else 'removed' end,
      admin_note = left(trim(p_note), 500), simulated = simulated or p_simulated, updated_at = now()
    where id = p_id;
    msg := case p_action when 'keep' then 'The review stays as it is.' when 'amend' then 'The review text was amended.' else 'The review was removed from your profile.' end;
    perform public._notify(d.raised_by, 'review_published', 'Review dispute decided',
      msg || case when p_simulated then ' (Simulated beta decision.)' else '' end,
      case when r.booking_id is not null then '/booking/' || r.booking_id end);
  else
    perform public._err('Unknown decision.');
  end if;
  perform public._audit(p_actor, 'review_dispute_' || p_action, 'review_dispute', p_id::text, jsonb_build_object('simulated', p_simulated));
end $$;

create or replace function public.admin_review_dispute(p_id uuid, p_action text, p_note text, p_amended_body text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin();
begin
  perform public._decide_review_dispute(u, p_id, p_action, p_note, p_amended_body, false);
end $$;

-- ───────────── Safety reports ─────────────
create or replace function public.report_safety(p_booking uuid, p_category text, p_description text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; other uuid; descr text := left(trim(coalesce(p_description, '')), 1000);
begin
  select * into b from public.bookings where id = p_booking;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if p_category is null or p_category not in ('felt_unsafe', 'threatening', 'harassment', 'unsafe_conditions', 'different_person', 'other') then
    perform public._err('Please choose what happened.');
  end if;
  if (select count(*) from public.reports where reporter_id = u and created_at > now() - interval '1 hour') >= 10 then
    perform public._err('You have sent a lot of reports recently. Please try again later.');
  end if;
  other := case when b.customer_id = u then b.worker_id else b.customer_id end;
  insert into public.reports (reporter_id, target_type, target_id, reason, kind, booking_id, status)
  values (u, 'booking', other, case when descr = '' then p_category else p_category || ': ' || descr end, 'safety', b.id, 'open');
  perform public._audit(u, 'safety_report', 'booking', b.id::text, jsonb_build_object('category', p_category));
  perform public._notify(u, 'system', 'Safety report received', 'Thank you for telling us. Odd Job will review it. If you are in danger, call 112.', '/safety/' || b.id);
end $$;

create or replace function public.admin_close_report(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin(); r public.reports;
begin
  select * into r from public.reports where id = p_id for update;
  if not found then perform public._err('Report not found.'); end if;
  if r.status = 'closed' then perform public._err('This report is already closed.'); end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then perform public._err('Please add a short note.'); end if;
  update public.reports set status = 'closed', closed_at = now(), closed_note = left(trim(p_note), 500) where id = p_id;
  perform public._audit(u, 'report_closed', 'report', p_id::text);
end $$;

-- An open safety report keeps the chat in Active, like an open dispute.
create or replace function public._conv_open_issue(b public.bookings) returns boolean language sql stable as $$
  select b.status = 'disputed'
      or exists (select 1 from public.disputes d where d.booking_id = b.id and d.status = 'open')
      or exists (select 1 from public.reports r where r.kind = 'safety' and r.booking_id = b.id and r.status = 'open') $$;

-- ───────────── Demo simulator ─────────────
create or replace function public.demo_state() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return jsonb_build_object(
    'now', now(),
    'demoJobsSeeded', (select demo_seeded_at is not null from public.profiles where id = u),
    'myOpenJobs', coalesce((select jsonb_agg(jsonb_build_object(
        'id', j.id, 'title', j.title, 'categoryId', j.category_id, 'priceCents', j.price_cents, 'pricing', j.pricing,
        'publishedAt', j.published_at, 'termsVersion', j.terms_version,
        'demoApplicantIds', coalesce((select jsonb_agg(a.worker_id) from public.applications a join public.profiles p on p.id = a.worker_id where a.job_id = j.id and p.is_demo), '[]'),
        'demoApplicantsWanted', j.demo_applicants_wanted, 'demoRequestedAt', j.demo_requested_at))
      from public.jobs j where j.customer_id = u and j.status = 'open' and not j.is_demo), '[]'),
    'applications', coalesce((select jsonb_agg(jsonb_build_object(
        'id', a.id, 'jobId', j.id, 'jobTitle', j.title, 'jobPriceCents', j.price_cents, 'pricing', j.pricing, 'status', a.status,
        'awaiting', a.awaiting, 'amountCents', a.amount_cents,
        'demoRole', case when a.worker_id = u then 'customer' else 'worker' end,
        'demoUserId', case when a.worker_id = u then j.customer_id else a.worker_id end,
        'offerCount', (select count(*) from public.offers o where o.application_id = a.id), 'updatedAt', a.updated_at))
      from public.applications a join public.jobs j on j.id = a.job_id
      where (j.customer_id = u and public._is_demo(a.worker_id)) or (a.worker_id = u and public._is_demo(j.customer_id))), '[]'),
    'bookings', coalesce((select jsonb_agg(x.o) from (
      select jsonb_build_object(
        'id', b.id, 'jobTitle', j.title, 'categoryId', j.category_id, 'status', b.status,
        'demoRole', case when b.customer_id = u then 'worker' else 'customer' end,
        'demoUserId', d.demo_id, 'conversationId', c.id, 'createdAt', b.created_at,
        'startRequestedBy', b.start_requested_by, 'startRequestedAt', b.start_requested_at, 'startedAt', b.started_at,
        'completionRequestedAt', b.completion_requested_at, 'completedAt', b.completed_at,
        'demoReviewed', exists (select 1 from public.reviews r where r.booking_id = b.id and r.reviewer_id = d.demo_id),
        'demoMessageCount', (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id = d.demo_id),
        'lastMessageFromCaller', (select jsonb_build_object('id', m.id, 'body', m.body, 'createdAt', m.created_at) from public.messages m where m.conversation_id = c.id and m.sender_id = u order by m.created_at desc limit 1),
        'lastMessageAt', (select max(m.created_at) from public.messages m where m.conversation_id = c.id),
        'lastMessageSenderId', (select m.sender_id from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1)) o
      from public.bookings b
      join public.jobs j on j.id = b.job_id
      cross join lateral (select case when b.customer_id = u then b.worker_id else b.customer_id end as demo_id) d
      left join public.conversations c on c.booking_id = b.id
      where (b.customer_id = u and public._is_demo(b.worker_id)) or (b.worker_id = u and public._is_demo(b.customer_id))) x), '[]'),
    'reviewDisputes', coalesce((select jsonb_agg(jsonb_build_object('id', rd.id, 'reviewerId', r.reviewer_id, 'status', rd.status, 'reason', rd.reason,
        'createdAt', rd.created_at, 'updatedAt', rd.updated_at))
      from public.review_disputes rd join public.reviews r on r.id = rd.review_id
      where rd.raised_by = u and public._is_demo(r.reviewer_id)), '[]'));
end $$;

create or replace function public.demo_act(p_actor uuid, p_action jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); t text := p_action->>'type'; a public.applications; j public.jobs; b public.bookings; c public.conversations; pay jsonb; res jsonb; existing int;
        rd public.review_disputes; rv public.reviews; serious boolean;
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  if not public._is_demo(p_actor) then perform public._err('Only demo users can be simulated.'); end if;
  if public._is_demo(u) then perform public._err('Not allowed.'); end if;

  if t = 'apply' then
    select * into j from public.jobs where id = (p_action->>'jobId')::uuid for update;
    if not found or j.customer_id <> u or j.is_demo then perform public._err('Not allowed.'); end if;
    select count(*) into existing from public.applications x join public.profiles p on p.id = x.worker_id where x.job_id = j.id and p.is_demo;
    if existing >= j.demo_applicants_wanted then perform public._err('No more demo applicants were requested for this job.'); end if;
    return public._apply_to_job(p_actor, j.id, (p_action->>'amountCents')::int, p_action->>'message', j.terms_version);
  end if;

  if t in ('counter', 'accept_counter', 'decline_application', 'select_and_pay') then
    select * into a from public.applications where id = (p_action->>'applicationId')::uuid;
    if not found then perform public._err('Not allowed.'); end if;
    select * into j from public.jobs where id = a.job_id;
    if not ((a.worker_id = p_actor and j.customer_id = u) or (j.customer_id = p_actor and a.worker_id = u and j.demo_owner = u)) then
      perform public._err('Not allowed.');
    end if;
    if t = 'counter' then perform public._make_offer(p_actor, a.id, (p_action->>'amountCents')::int, p_action->>'message'); return null; end if;
    if t = 'accept_counter' then perform public._accept_counteroffer(p_actor, a.id); return null; end if;
    if t = 'decline_application' then perform public._decline_application(p_actor, a.id); return null; end if;
    pay := public._start_checkout(p_actor, a.id, 'demo-' || a.id);
    res := public._confirm_payment(p_actor, (pay->>'id')::uuid, 'succeed');
    if res->>'status' <> 'succeeded' then perform public._err(coalesce(res->>'error', 'Demo payment failed.')); end if;
    return (res->>'bookingId')::uuid;
  end if;

  -- Simulated decision on the caller's dispute about a review written by this demo person.
  if t = 'progress_review_dispute' then
    select * into rd from public.review_disputes where id = (p_action->>'disputeId')::uuid;
    select * into rv from public.reviews where id = rd.review_id;
    if rd.id is null or rv.id is null or rd.raised_by <> u or rv.reviewer_id <> p_actor then perform public._err('Not allowed.'); end if;
    if rd.status = 'submitted' then
      perform public._decide_review_dispute(null, rd.id, 'start', '', null, true);
    else
      serious := rd.reason in ('offensive', 'harassment', 'private');
      perform public._decide_review_dispute(null, rd.id, case when serious then 'remove' else 'keep' end,
        case when serious then 'Simulated decision: the review breaks the review guidelines and was removed.'
             else 'Simulated decision: the review reflects the reviewer’s experience and follows the guidelines.' end, null, true);
    end if;
    return null;
  end if;

  if t = 'send_message' then
    select * into c from public.conversations where id = (p_action->>'conversationId')::uuid;
    if not found then perform public._err('Not allowed.'); end if;
    select * into b from public.bookings where id = c.booking_id;
  else
    select * into b from public.bookings where id = (p_action->>'bookingId')::uuid;
  end if;
  if b.id is null or not ((b.worker_id = p_actor and b.customer_id = u) or (b.customer_id = p_actor and b.worker_id = u)) then
    perform public._err('Not allowed.');
  end if;
  case t
    when 'send_message' then perform public._send_message(p_actor, c.id, p_action->>'body', null, null, null);
    when 'request_start' then perform public._request_start(p_actor, b.id);
    when 'confirm_start' then perform public._confirm_start(p_actor, b.id);
    when 'request_completion' then perform public._request_completion(p_actor, b.id, p_action->>'note', null, null, null);
    when 'complete' then perform public._complete_job(p_actor, b.id);
    when 'review' then perform public._submit_review(p_actor, b.id, (p_action->>'rating')::int, p_action->>'body',
      coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p_action->'tags', '[]'::jsonb)) x), '{}'::text[]));
    else perform public._err('Unknown demo action.');
  end case;
  return null;
end $$;

/* Removes the caller's demo data only. Interactions between real testers are untouched. */
create or replace function public.demo_reset() returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  create temp table _demo_apps on commit drop as
    select a.id from public.applications a join public.jobs j on j.id = a.job_id
    where (j.is_demo and j.demo_owner = u) or (j.customer_id = u and public._is_demo(a.worker_id));
  create temp table _demo_bookings on commit drop as select b.id, b.job_id from public.bookings b where b.application_id in (select id from _demo_apps);
  -- The caller's own real jobs that were booked by a demo worker are kept, marked cancelled.
  update public.jobs set status = 'cancelled', updated_at = now()
    where customer_id = u and not is_demo and id in (select job_id from _demo_bookings) and status in ('booked', 'completed');
  delete from public.notifications where user_id = u and (
       link in (select '/booking/' || id from _demo_bookings) or link in (select '/review/' || id from _demo_bookings)
    or link in (select '/active/' || id from _demo_bookings) or link in (select '/safety/' || id from _demo_bookings)
    or link in (select '/chat/' || c.id from public.conversations c where c.booking_id in (select id from _demo_bookings))
    or link in (select '/application/' || id from _demo_apps)
    or link in (select '/job/' || id from public.jobs where is_demo and demo_owner = u)
    or link in (select '/manage/' || id from public.jobs where customer_id = u)
       and type in ('application_new', 'offer_new'));
  -- Cascades payouts, conversations, messages, reviews (and their disputes), disputes and safety reports.
  delete from public.bookings where id in (select id from _demo_bookings);
  delete from public.payments where application_id in (select id from _demo_apps);
  delete from public.applications where id in (select id from _demo_apps);           -- cascades offers
  delete from public.jobs where is_demo and demo_owner = u;
  update public.jobs set demo_applicants_wanted = 0 where customer_id = u;
  update public.profiles set demo_seeded_at = null where id = u;
  perform public._audit(u, 'demo_reset', 'profile', u::text);
end $$;

-- ───────────── Founder admin ─────────────
create or replace function public.admin_overview() returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare u uuid := public._require_admin();
begin
  return jsonb_build_object(
    'testers', coalesce((select jsonb_agg(public._profile_json(p, null) || jsonb_build_object('email', au.email) order by p.created_at)
                         from public.profiles p left join auth.users au on au.id = p.id where not p.is_demo), '[]'),
    'jobs', coalesce((select jsonb_agg(public._job_json(j) || jsonb_build_object('customerName', public._name(j.customer_id)) order by j.created_at desc)
                      from public.jobs j where j.status <> 'draft'), '[]'),
    'applicationsCount', (select count(*) from public.applications),
    'bookings', coalesce((select jsonb_agg(public._booking_json(b) || jsonb_build_object('jobTitle', j.title, 'customerName', public._name(b.customer_id), 'workerName', public._name(b.worker_id)) order by b.created_at desc)
                          from public.bookings b join public.jobs j on j.id = b.job_id), '[]'),
    'payments', coalesce((select jsonb_agg(public._payment_json(p) || jsonb_build_object('jobTitle', j.title) order by p.created_at)
                          from public.payments p join public.jobs j on j.id = p.job_id), '[]'),
    'simulatedFeesCollectedCents', (select coalesce(sum(fee_cents), 0) from public.payments where status = 'succeeded'),
    'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'bookingId', d.booking_id, 'raisedBy', d.raised_by, 'reason', d.reason,
        'description', d.description, 'attachmentUrl', d.attachment_url, 'status', d.status, 'resolution', d.resolution,
        'settlementWorkerCents', d.settlement_worker_cents, 'resolutionNote', d.resolution_note, 'createdAt', d.created_at, 'resolvedAt', d.resolved_at,
        'jobTitle', j.title, 'raisedByName', public._name(d.raised_by), 'amountCents', b.amount_cents) order by d.created_at desc)
      from public.disputes d join public.bookings b on b.id = d.booking_id join public.jobs j on j.id = b.job_id), '[]'),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reporterName', public._name(r.reporter_id), 'targetType', r.target_type,
        'targetId', r.target_id, 'reason', r.reason, 'createdAt', r.created_at, 'kind', r.kind, 'bookingId', r.booking_id, 'status', r.status)
        order by r.created_at desc) from public.reports r), '[]'),
    'reviewDisputes', coalesce((select jsonb_agg(public._review_dispute_json(rd) || jsonb_build_object(
        'reviewRating', r.rating, 'reviewBody', r.body, 'reviewTags', to_jsonb(r.tags), 'reviewerName', public._name(r.reviewer_id),
        'raisedByName', public._name(rd.raised_by), 'jobTitle', r.job_title, 'reviewRemoved', r.removed_at is not null) order by rd.created_at desc)
      from public.review_disputes rd join public.reviews r on r.id = rd.review_id), '[]'),
    'demoCounts', jsonb_build_object(
      'demoJobs', (select count(*) from public.jobs where is_demo),
      'demoApplications', (select count(*) from public.applications a join public.profiles p on p.id = a.worker_id where p.is_demo),
      'demoBookings', (select count(*) from public.bookings b where public._is_demo(b.worker_id) or public._is_demo(b.customer_id))),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'icon', icon, 'enabled', enabled, 'sortOrder', sort_order) order by sort_order) from public.categories), '[]'),
    'settings', public.get_settings());
end $$;

-- ───────────── Privileges ─────────────
-- Public functions: signed-in testers only.
revoke all on function public.request_start(uuid) from public, anon;
revoke all on function public.confirm_start(uuid) from public, anon;
revoke all on function public.end_session(uuid) from public, anon;
revoke all on function public.resume_session(uuid) from public, anon;
revoke all on function public.submit_review(uuid, int, text, text[]) from public, anon;
revoke all on function public.submit_review(uuid, int, text) from public, anon;
revoke all on function public.dispute_review(uuid, text, text, text) from public, anon;
revoke all on function public.report_safety(uuid, text, text) from public, anon;
revoke all on function public.admin_review_dispute(uuid, text, text, text) from public, anon;
revoke all on function public.admin_close_report(uuid, text) from public, anon;
revoke all on function public.get_profile_details(uuid) from public, anon;
revoke all on function public.get_booking(uuid) from public, anon;
revoke all on function public.raise_dispute(uuid, text, text, text) from public, anon;
revoke all on function public.cancel_booking(uuid, text) from public, anon;
revoke all on function public.demo_state() from public, anon;
revoke all on function public.demo_act(uuid, jsonb) from public, anon;
revoke all on function public.demo_reset() from public, anon;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.request_start(uuid) to authenticated;
grant execute on function public.confirm_start(uuid) to authenticated;
grant execute on function public.end_session(uuid) to authenticated;
grant execute on function public.resume_session(uuid) to authenticated;
grant execute on function public.submit_review(uuid, int, text, text[]) to authenticated;
grant execute on function public.submit_review(uuid, int, text) to authenticated;
grant execute on function public.dispute_review(uuid, text, text, text) to authenticated;
grant execute on function public.report_safety(uuid, text, text) to authenticated;
grant execute on function public.admin_review_dispute(uuid, text, text, text) to authenticated;
grant execute on function public.admin_close_report(uuid, text) to authenticated;
grant execute on function public.get_profile_details(uuid) to authenticated;
grant execute on function public.get_booking(uuid) to authenticated;
grant execute on function public.raise_dispute(uuid, text, text, text) to authenticated;
grant execute on function public.cancel_booking(uuid, text) to authenticated;
grant execute on function public.demo_state() to authenticated;
grant execute on function public.demo_act(uuid, jsonb) to authenticated;
grant execute on function public.demo_reset() to authenticated;
grant execute on function public.admin_overview() to authenticated;

-- Internal helpers: never callable from the app.
revoke all on function public._review_tags(text, boolean) from public, anon, authenticated;
revoke all on function public._review_tag_ok(text, int, text) from public, anon, authenticated;
revoke all on function public._rating(uuid, text) from public, anon, authenticated;
revoke all on function public._review_json(public.reviews) from public, anon, authenticated;
revoke all on function public._public_reviews(uuid, text, int) from public, anon, authenticated;
revoke all on function public._highlights(uuid) from public, anon, authenticated;
revoke all on function public._booking_json(public.bookings) from public, anon, authenticated;
revoke all on function public._review_dispute_json(public.review_disputes) from public, anon, authenticated;
revoke all on function public._complete_job(uuid, uuid) from public, anon, authenticated;
revoke all on function public._request_completion(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public._request_start(uuid, uuid) from public, anon, authenticated;
revoke all on function public._confirm_start(uuid, uuid) from public, anon, authenticated;
revoke all on function public._submit_review(uuid, uuid, int, text, text[]) from public, anon, authenticated;
revoke all on function public._submit_review(uuid, uuid, int, text) from public, anon, authenticated;
revoke all on function public._decide_review_dispute(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public._conv_open_issue(public.bookings) from public, anon, authenticated;
