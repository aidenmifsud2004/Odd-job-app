-- ════════════════════════════════════════════════════════════════════
-- Odd Job Beta 2.0 — phase 2: multi-day jobs and per-person chat archive.
-- Safe to run more than once. Existing data is kept: new columns are
-- nullable and new tables start empty.
--
-- 1. Jobs can last several days: end_at (last day, same time of day as the
--    start), daily_minutes (work per day) and optional schedule_notes. The
--    payment stays one total for the whole job. The total duration is always
--    computed as days × minutes per day.
-- 2. Each person can archive chats for completed or cancelled bookings.
--    Completed chats archive automatically after 7 days, unless a dispute is
--    open or the person restored it. Messages are never deleted.
-- Mirrors LocalEngine (validateListing, saveDraft, editJob, archiveState).
-- ════════════════════════════════════════════════════════════════════

alter table public.jobs add column if not exists end_at timestamptz;
alter table public.jobs add column if not exists daily_minutes int;
alter table public.jobs add column if not exists schedule_notes text;
do $$ begin
  alter table public.jobs add constraint jobs_daily_minutes_range check (daily_minutes is null or daily_minutes between 1 and 1440);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.jobs add constraint jobs_schedule_notes_len check (schedule_notes is null or char_length(schedule_notes) <= 200);
exception when duplicate_object then null; end $$;

create table if not exists public.conversation_user_state (
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  archived_at timestamptz,
  restored_at timestamptz,
  primary key (user_id, conversation_id)
);
-- No policies: only the functions below read or write it.
alter table public.conversation_user_state enable row level security;

-- ───────────── Multi-day helpers ─────────────
create or replace function public._working_days(p_start timestamptz, p_end timestamptz) returns int language sql immutable as $$
  select (round(extract(epoch from (p_end - p_start)) / 86400.0))::int + 1 $$;

-- Total = days × minutes per day, only when the inputs are in range (otherwise validation explains the problem).
create or replace function public._multi_day_total(p_start timestamptz, p_end timestamptz, p_daily int, p_current int) returns int language sql immutable as $$
  select case
    when p_end is not null and p_start is not null and p_daily between 30 and 720
         and public._working_days(p_start, p_end) between 2 and 14
      then public._working_days(p_start, p_end) * p_daily
    else p_current end $$;

create or replace function public._job_json(j public.jobs) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', j.id, 'title', j.title, 'categoryId', coalesce(j.category_id, 'other'), 'description', j.description,
    'priceCents', coalesce(j.price_cents, 0), 'pricing', coalesce(j.pricing, 'fixed'),
    'durationMinutes', coalesce(j.duration_minutes, 0), 'endAt', j.end_at, 'dailyMinutes', j.daily_minutes,
    'scheduleNotes', j.schedule_notes, 'mode', coalesce(j.mode, 'in_person'),
    'locality', case when j.mode = 'remote' then null else j.locality end,
    'scheduleType', coalesce(j.schedule_type, 'flexible'), 'scheduledAt', j.scheduled_at, 'deadline', j.deadline,
    'status', j.status, 'isDemo', j.is_demo, 'customerId', j.customer_id,
    'publishedAt', j.published_at, 'createdAt', j.created_at,
    'coverPhotoUrl', (select p.url from public.job_photos p where p.job_id = j.id order by p.position limit 1)) $$;

create or replace function public._validate_listing(j public.jobs, p_address text) returns void language plpgsql stable as $$
declare s public.platform_settings := public._settings(); days int;
begin
  if char_length(trim(coalesce(j.title, ''))) < 4 then perform public._err('Please give your job a short title (at least 4 characters).'); end if;
  if not exists (select 1 from public.categories where id = j.category_id and enabled) then perform public._err('Please choose a category.'); end if;
  if char_length(trim(coalesce(j.description, ''))) < 15 then perform public._err('Please describe the job in a little more detail (at least 15 characters).'); end if;
  if j.mode is null or j.mode not in ('in_person', 'remote') then perform public._err('Please choose whether the job is in person or remote.'); end if;
  if j.mode = 'in_person' then
    if j.locality is null then perform public._err('Please choose a locality.'); end if;
    if char_length(trim(coalesce(p_address, ''))) < 3 then perform public._err('Please add the address or meeting point.'); end if;
  end if;
  if j.schedule_type is null then perform public._err('Please choose when the job needs doing.'); end if;
  if j.schedule_type = 'scheduled' then
    if j.scheduled_at is null then perform public._err('Please choose a date and time.'); end if;
    if j.scheduled_at < now() - interval '5 minutes' then perform public._err('The date and time must be in the future.'); end if;
    if j.scheduled_at > now() + interval '365 days' then perform public._err('Please choose a date within the next year.'); end if;
  end if;
  if j.deadline is not null and j.deadline < now() - interval '5 minutes' then perform public._err('The deadline must be in the future.'); end if;
  if j.duration_minutes is null or j.duration_minutes < 15 or j.duration_minutes > 10080 then perform public._err('Please enter an estimated duration of at least 15 minutes.'); end if;
  if j.end_at is not null then
    if j.schedule_type is distinct from 'scheduled' or j.scheduled_at is null then perform public._err('Multi-day jobs need a start date and time.'); end if;
    days := public._working_days(j.scheduled_at, j.end_at);
    if days < 2 then perform public._err('The last day must be after the first day.'); end if;
    if days > 14 then perform public._err('Multi-day jobs can last up to 14 days during the beta.'); end if;
    if j.daily_minutes is null or j.daily_minutes < 30 or j.daily_minutes > 720 then perform public._err('Please choose between 30 minutes and 12 hours of work per day.'); end if;
    if j.duration_minutes <> days * j.daily_minutes then perform public._err('The total duration doesn’t match the days and hours. Please check them.'); end if;
  end if;
  if j.pricing is null then perform public._err('Please choose fixed price or negotiable.'); end if;
  if j.price_cents is null or j.price_cents < s.min_job_cents then perform public._err('The minimum payment is ' || public._euro(s.min_job_cents) || '.'); end if;
  if j.price_cents > s.max_job_cents then perform public._err('That amount is too high for the beta.'); end if;
end $$;

create or replace function public.save_draft(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); v_id uuid := nullif(p->>'id', '')::uuid; j public.jobs; i int := 0; url text;
begin
  if v_id is not null then
    select * into j from public.jobs where id = v_id for update;
    if not found or j.customer_id <> u or j.status <> 'draft' then perform public._err('This draft can no longer be edited.'); end if;
  else
    if (select count(*) from public.jobs where customer_id = u and status = 'draft') >= 10 then perform public._err('You have 10 drafts already. Publish or delete one first.'); end if;
    insert into public.jobs (customer_id) values (u) returning id into v_id;
    insert into public.job_private (job_id) values (v_id);
  end if;
  update public.jobs set
    title = left(coalesce(p->>'title', ''), 80),
    category_id = (select id from public.categories where id = p->>'categoryId'),
    description = left(coalesce(p->>'description', ''), 2000),
    mode = case when p->>'mode' in ('in_person', 'remote') then p->>'mode' end,
    locality = case when p->>'mode' = 'remote' then null else nullif(p->>'locality', '') end,
    schedule_type = case when p->>'scheduleType' in ('asap', 'scheduled', 'flexible') then p->>'scheduleType' end,
    scheduled_at = nullif(p->>'scheduledAt', '')::timestamptz,
    deadline = nullif(p->>'deadline', '')::timestamptz,
    duration_minutes = case when (p->>'durationMinutes') ~ '^\d{1,5}$' and (p->>'durationMinutes')::int between 1 and 10080 then (p->>'durationMinutes')::int end,
    end_at = nullif(p->>'endAt', '')::timestamptz,
    daily_minutes = case when nullif(p->>'endAt', '') is not null and (p->>'dailyMinutes') ~ '^\d{1,4}$' and (p->>'dailyMinutes')::int between 1 and 1440 then (p->>'dailyMinutes')::int end,
    schedule_notes = nullif(left(trim(coalesce(p->>'scheduleNotes', '')), 200), ''),
    price_cents = case when (p->>'priceCents') ~ '^\d{1,9}$' then (p->>'priceCents')::int end,
    pricing = case when p->>'pricing' in ('fixed', 'negotiable') then p->>'pricing' end,
    draft_step = least(greatest(coalesce((p->>'step')::int, 1), 1), 5),
    updated_at = now()
  where id = v_id;
  update public.jobs set duration_minutes = public._multi_day_total(scheduled_at, end_at, daily_minutes, duration_minutes) where id = v_id and end_at is not null;
  update public.job_private set address = nullif(left(coalesce(p->>'address', ''), 200), '') where job_id = v_id;
  delete from public.job_photos where job_id = v_id;
  for url in select x from jsonb_array_elements_text(coalesce(p->'photos', '[]')) x limit 6 loop
    insert into public.job_photos (job_id, url, position) values (v_id, url, i);
    i := i + 1;
  end loop;
  return v_id;
end $$;

create or replace function public.get_draft(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs;
begin
  select * into j from public.jobs where id = p_id;
  if not found or j.customer_id <> u or j.status <> 'draft' then perform public._err('This draft could not be found.'); end if;
  return jsonb_build_object('id', j.id, 'title', j.title, 'categoryId', j.category_id, 'description', j.description,
    'photos', coalesce((select jsonb_agg(url order by position) from public.job_photos where job_id = j.id), '[]'),
    'mode', j.mode, 'locality', j.locality, 'address', coalesce((select address from public.job_private where job_id = j.id), ''),
    'scheduleType', j.schedule_type, 'scheduledAt', j.scheduled_at, 'deadline', j.deadline, 'durationMinutes', j.duration_minutes,
    'endAt', j.end_at, 'dailyMinutes', j.daily_minutes, 'scheduleNotes', j.schedule_notes,
    'priceCents', j.price_cents, 'pricing', j.pricing, 'step', j.draft_step);
end $$;

create or replace function public.edit_job(p_job uuid, p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs; n public.jobs; addr text; new_addr text; material boolean; a record;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found or j.customer_id <> u then perform public._err('You can only edit your own jobs.'); end if;
  if j.status <> 'open' then perform public._err('Only open listings can be edited.'); end if;
  select address into addr from public.job_private where job_id = p_job;
  n := j;
  if p ? 'title' then n.title := trim(p->>'title'); end if;
  if p ? 'description' then n.description := trim(p->>'description'); end if;
  if p ? 'categoryId' then n.category_id := p->>'categoryId'; end if;
  if p ? 'priceCents' then n.price_cents := (p->>'priceCents')::int; end if;
  if p ? 'pricing' then n.pricing := p->>'pricing'; end if;
  if p ? 'durationMinutes' then n.duration_minutes := (p->>'durationMinutes')::int; end if;
  if p ? 'endAt' then n.end_at := nullif(p->>'endAt', '')::timestamptz; end if;
  if p ? 'dailyMinutes' then n.daily_minutes := nullif(p->>'dailyMinutes', '')::int; end if;
  if p ? 'scheduleNotes' then n.schedule_notes := p->>'scheduleNotes'; end if;
  if p ? 'scheduleType' then n.schedule_type := p->>'scheduleType'; end if;
  if p ? 'scheduledAt' then n.scheduled_at := nullif(p->>'scheduledAt', '')::timestamptz; end if;
  if p ? 'deadline' then n.deadline := nullif(p->>'deadline', '')::timestamptz; end if;
  if p ? 'locality' and n.mode = 'in_person' then n.locality := nullif(p->>'locality', ''); end if;
  if n.end_at is null then n.daily_minutes := null; end if;
  n.schedule_notes := nullif(left(trim(coalesce(n.schedule_notes, '')), 200), '');
  n.duration_minutes := public._multi_day_total(n.scheduled_at, n.end_at, n.daily_minutes, n.duration_minutes);
  new_addr := case when p ? 'address' and n.mode = 'in_person' then nullif(p->>'address', '') else addr end;
  perform public._validate_listing(n, new_addr);
  material := (n.title, n.description, n.category_id, n.price_cents, n.pricing, n.duration_minutes, n.end_at, n.daily_minutes, n.schedule_notes,
               n.schedule_type, n.scheduled_at, n.deadline, n.locality, new_addr)
       is distinct from (j.title, j.description, j.category_id, j.price_cents, j.pricing, j.duration_minutes, j.end_at, j.daily_minutes, j.schedule_notes,
               j.schedule_type, j.scheduled_at, j.deadline, j.locality, addr);
  update public.jobs set title = n.title, description = n.description, category_id = n.category_id, price_cents = n.price_cents,
    pricing = n.pricing, duration_minutes = n.duration_minutes, end_at = n.end_at, daily_minutes = n.daily_minutes,
    schedule_notes = n.schedule_notes, schedule_type = n.schedule_type, scheduled_at = n.scheduled_at,
    deadline = n.deadline, locality = n.locality, updated_at = now(),
    terms_version = terms_version + case when material then 1 else 0 end
  where id = p_job;
  update public.job_private set address = new_addr where job_id = p_job;
  if material then
    for a in update public.applications set status = 'outdated', awaiting = null, updated_at = now()
             where job_id = p_job and status in ('pending', 'countered') returning worker_id loop
      perform public._notify(a.worker_id, 'job_updated', 'A job you applied for changed',
        '“' || n.title || '” was updated. Please review the new details and apply again if you are still interested.', '/job/' || p_job);
    end loop;
  end if;
  perform public._audit(u, 'job_edited', 'job', p_job::text, jsonb_build_object('material', material));
end $$;

-- ───────────── Chat archive (per person) ─────────────
-- Anything unresolved keeps a chat in Active. (Migration 006 adds open safety reports.)
create or replace function public._conv_open_issue(b public.bookings) returns boolean language sql stable as $$
  select b.status = 'disputed' or exists (select 1 from public.disputes d where d.booking_id = b.id and d.status = 'open') $$;

create or replace function public._conv_archive(p_uid uuid, c public.conversations) returns jsonb language plpgsql stable as $$
declare b public.bookings; st public.conversation_user_state; issue boolean; can boolean; last_other timestamptz; archived boolean := false; auto_at timestamptz;
begin
  select * into b from public.bookings where id = c.booking_id;
  issue := public._conv_open_issue(b);
  can := b.status in ('completed', 'cancelled') and not issue;
  if can then
    select * into st from public.conversation_user_state where user_id = p_uid and conversation_id = c.id;
    select max(m.created_at) into last_other from public.messages m where m.conversation_id = c.id and m.sender_id is not null and m.sender_id <> p_uid;
    if st.archived_at is not null and (st.restored_at is null or st.archived_at > st.restored_at) then
      archived := last_other is null or last_other <= st.archived_at;
    elsif st.restored_at is not null then
      archived := false;
    else
      auto_at := case when b.status = 'completed' and b.completed_at is not null then b.completed_at + interval '7 days' end;
      archived := auto_at is not null and auto_at <= now() and (last_other is null or last_other <= auto_at);
    end if;
  end if;
  return jsonb_build_object('bookingStatus', b.status, 'archived', archived, 'canArchive', can, 'hasOpenIssue', issue);
end $$;

create or replace function public._conv_json(p_uid uuid, c public.conversations) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', c.id, 'bookingId', b.id, 'jobId', j.id, 'jobTitle', j.title,
    'other', public._person(case when c.customer_id = p_uid then c.worker_id else c.customer_id end),
    'lastMessage', (select coalesce(m.body, case when m.attachment_type = 'image' then '📷 Photo' else '📎 Attachment' end) from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    'lastMessageAt', coalesce((select max(created_at) from public.messages m where m.conversation_id = c.id), c.last_message_at),
    'unreadCount', (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id is not null and m.sender_id <> p_uid and m.read_at is null),
    'locked', b.status = 'cancelled') || public._conv_archive(p_uid, c)
  from public.bookings b join public.jobs j on j.id = b.job_id where b.id = c.booking_id $$;

create or replace function public.archive_conversation(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); c public.conversations; st jsonb;
begin
  select * into c from public.conversations where id = p_id;
  if not found or u not in (c.customer_id, c.worker_id) then perform public._err('Conversation not found.'); end if;
  st := public._conv_archive(u, c);
  if not (st->>'canArchive')::boolean then
    if (st->>'hasOpenIssue')::boolean then perform public._err('Chats with an unresolved dispute or safety report stay in Active.'); end if;
    perform public._err('You can archive a chat once the job is completed or cancelled.');
  end if;
  insert into public.conversation_user_state (user_id, conversation_id, archived_at) values (u, p_id, now())
  on conflict (user_id, conversation_id) do update set archived_at = excluded.archived_at;
end $$;

create or replace function public.restore_conversation(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if not exists (select 1 from public.conversations where id = p_id and u in (customer_id, worker_id)) then perform public._err('Conversation not found.'); end if;
  insert into public.conversation_user_state (user_id, conversation_id, restored_at) values (u, p_id, now())
  on conflict (user_id, conversation_id) do update set restored_at = excluded.restored_at;
end $$;

revoke all on function public.archive_conversation(uuid) from public, anon;
revoke all on function public.restore_conversation(uuid) from public, anon;
grant execute on function public.archive_conversation(uuid) to authenticated;
grant execute on function public.restore_conversation(uuid) to authenticated;

-- Internal helpers are not part of the public API.
revoke all on function public._working_days(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public._multi_day_total(timestamptz, timestamptz, int, int) from public, anon, authenticated;
revoke all on function public._conv_open_issue(public.bookings) from public, anon, authenticated;
revoke all on function public._conv_archive(uuid, public.conversations) from public, anon, authenticated;
