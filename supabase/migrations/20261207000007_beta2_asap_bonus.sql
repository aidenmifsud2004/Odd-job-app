-- Odd Job Beta 2.0 — Phase 4: ASAP completion bonus (simulated).
-- Backwards compatible: new nullable / defaulted columns only; existing jobs and bookings get no bonus.
-- Mirrors src/domain/bonus.ts and the LocalEngine.

-- ── Schema ──────────────────────────────────────────────────────────────────
alter table public.jobs add column if not exists bonus_cents int check (bonus_cents is null or bonus_cents > 0);
alter table public.jobs add column if not exists bonus_window_minutes int check (bonus_window_minutes is null or bonus_window_minutes > 0);
alter table public.payments add column if not exists bonus_cents int not null default 0 check (bonus_cents >= 0);
alter table public.payouts add column if not exists bonus_cents int not null default 0 check (bonus_cents >= 0);
-- Totals now include the conditional bonus; funds still can't be paid out twice.
alter table public.payments drop constraint if exists total_ok;
alter table public.payments add constraint total_ok check (total_cents = amount_cents + fee_cents + bonus_cents);
alter table public.payouts drop constraint if exists no_double_payment;
alter table public.payouts add constraint no_double_payment
  check (released_cents >= 0 and refunded_cents >= 0 and released_cents + refunded_cents <= amount_cents + bonus_cents);
alter table public.bookings add column if not exists bonus_cents int not null default 0 check (bonus_cents >= 0);
alter table public.bookings add column if not exists bonus_fee_cents int not null default 0 check (bonus_fee_cents >= 0);
alter table public.bookings add column if not exists bonus_deadline timestamptz;
alter table public.bookings add column if not exists bonus_status text not null default 'none'
  check (bonus_status in ('none', 'pending', 'earned', 'missed', 'disputed', 'released', 'refunded'));
alter table public.bookings add column if not exists bonus_refund_at timestamptz;
alter table public.bookings add column if not exists bonus_dispute_reason text;
alter table public.bookings add column if not exists bonus_note text;

-- ── Rules ───────────────────────────────────────────────────────────────────
create or replace function public._bonus_max(p_price int) returns int language sql immutable as $$
  select least(10000, (floor(coalesce(p_price, 0) * 0.5 / 50) * 50)::int) $$;

create or replace function public._bonus_problem(j public.jobs) returns text language plpgsql stable as $$
begin
  if j.bonus_cents is null and j.bonus_window_minutes is null then return null; end if;
  if j.bonus_cents is null or j.bonus_window_minutes is null then return 'Please choose both the bonus amount and the time limit.'; end if;
  if j.schedule_type is distinct from 'asap' then return 'A completion bonus can only be added to ASAP jobs.'; end if;
  if j.end_at is not null then return 'A completion bonus can’t be added to multi-day jobs.'; end if;
  if j.category_id = 'moving' then return 'To keep people safe, moving and lifting jobs can’t have a speed bonus.'; end if;
  if j.bonus_cents < 200 then return 'The bonus must be at least ' || public._euro(200) || '.'; end if;
  if j.price_cents is not null and j.bonus_cents > public._bonus_max(j.price_cents) then
    return 'The bonus can be at most half the job payment (' || public._euro(public._bonus_max(j.price_cents)) || ').';
  end if;
  if j.bonus_window_minutes not in (60, 120, 180, 240, 360, 480) then return 'Please choose a time limit for the bonus.'; end if;
  if j.duration_minutes is not null and j.bonus_window_minutes < j.duration_minutes then return 'The time limit must be at least as long as the estimated duration.'; end if;
  return null;
end $$;

-- Settles a pending bonus as earned or missed from the time the work was finished (completion requested).
create or replace function public._decide_bonus(p_id uuid, p_finished timestamptz) returns text language plpgsql as $$
declare st text;
begin
  update public.bookings set bonus_status = case when bonus_deadline is not null and p_finished <= bonus_deadline then 'earned' else 'missed' end
  where id = p_id and bonus_status = 'pending' returning bonus_status into st;
  if st is not null then perform public._audit(null, 'bonus_' || st, 'booking', p_id::text); end if;
  return coalesce(st, (select bonus_status from public.bookings where id = p_id));
end $$;

create or replace function public._refund_bonus(p_id uuid) returns void language sql as $$
  update public.bookings set bonus_status = 'refunded', bonus_refund_at = null
  where id = p_id and bonus_status not in ('none', 'released', 'refunded') $$;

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
  if public._bonus_problem(j) is not null then perform public._err(public._bonus_problem(j)); end if;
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
    bonus_cents = case when (p->>'bonusCents') ~ '^\d{1,7}$' and (p->>'bonusCents')::int > 0 then (p->>'bonusCents')::int end,
    bonus_window_minutes = case when (p->>'bonusCents') ~ '^\d{1,7}$' and (p->>'bonusCents')::int > 0 and (p->>'bonusWindowMinutes') ~ '^\d{1,4}$' and (p->>'bonusWindowMinutes')::int > 0 then (p->>'bonusWindowMinutes')::int end,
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
    'priceCents', j.price_cents, 'pricing', j.pricing, 'step', j.draft_step,
    'bonusCents', j.bonus_cents, 'bonusWindowMinutes', j.bonus_window_minutes);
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
  if p ? 'bonusCents' then n.bonus_cents := nullif(p->>'bonusCents', '')::int; end if;
  if p ? 'bonusWindowMinutes' then n.bonus_window_minutes := nullif(p->>'bonusWindowMinutes', '')::int; end if;
  if n.bonus_cents is null then n.bonus_window_minutes := null; end if;
  if n.end_at is null then n.daily_minutes := null; end if;
  n.schedule_notes := nullif(left(trim(coalesce(n.schedule_notes, '')), 200), '');
  n.duration_minutes := public._multi_day_total(n.scheduled_at, n.end_at, n.daily_minutes, n.duration_minutes);
  new_addr := case when p ? 'address' and n.mode = 'in_person' then nullif(p->>'address', '') else addr end;
  perform public._validate_listing(n, new_addr);
  material := (n.title, n.description, n.category_id, n.price_cents, n.pricing, n.duration_minutes, n.end_at, n.daily_minutes, n.schedule_notes,
               n.schedule_type, n.scheduled_at, n.deadline, n.locality, new_addr, n.bonus_cents, n.bonus_window_minutes)
       is distinct from (j.title, j.description, j.category_id, j.price_cents, j.pricing, j.duration_minutes, j.end_at, j.daily_minutes, j.schedule_notes,
               j.schedule_type, j.scheduled_at, j.deadline, j.locality, addr, j.bonus_cents, j.bonus_window_minutes);
  update public.jobs set title = n.title, description = n.description, category_id = n.category_id, price_cents = n.price_cents,
    pricing = n.pricing, duration_minutes = n.duration_minutes, end_at = n.end_at, daily_minutes = n.daily_minutes,
    schedule_notes = n.schedule_notes, schedule_type = n.schedule_type, scheduled_at = n.scheduled_at,
    deadline = n.deadline, locality = n.locality, bonus_cents = n.bonus_cents, bonus_window_minutes = n.bonus_window_minutes, updated_at = now(),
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

create or replace function public._job_json(j public.jobs) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', j.id, 'title', j.title, 'categoryId', coalesce(j.category_id, 'other'), 'description', j.description,
    'priceCents', coalesce(j.price_cents, 0), 'pricing', coalesce(j.pricing, 'fixed'),
    'durationMinutes', coalesce(j.duration_minutes, 0), 'endAt', j.end_at, 'dailyMinutes', j.daily_minutes,
    'scheduleNotes', j.schedule_notes, 'bonusCents', j.bonus_cents, 'bonusWindowMinutes', j.bonus_window_minutes, 'mode', coalesce(j.mode, 'in_person'),
    'locality', case when j.mode = 'remote' then null else j.locality end,
    'scheduleType', coalesce(j.schedule_type, 'flexible'), 'scheduledAt', j.scheduled_at, 'deadline', j.deadline,
    'status', j.status, 'isDemo', j.is_demo, 'customerId', j.customer_id,
    'publishedAt', j.published_at, 'createdAt', j.created_at,
    'coverPhotoUrl', (select p.url from public.job_photos p where p.job_id = j.id order by p.position limit 1)) $$;

create or replace function public._booking_json(b public.bookings) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', b.id, 'jobId', b.job_id, 'customerId', b.customer_id, 'workerId', b.worker_id, 'status', b.status,
    'amountCents', b.amount_cents, 'feeCents', b.fee_cents, 'totalCents', b.total_cents,
    'completionRequestedAt', b.completion_requested_at, 'autoReleaseAt', b.auto_release_at,
    'completedAt', b.completed_at, 'cancelledAt', b.cancelled_at, 'cancelReason', b.cancel_reason,
    'reviewDeadline', b.review_deadline, 'createdAt', b.created_at,
    'startRequestedBy', b.start_requested_by, 'startRequestedAt', b.start_requested_at, 'startedAt', b.started_at,
    'sessionStartedAt', b.session_started_at, 'sessionsCompleted', coalesce(b.sessions_completed, 0),
    'bonusCents', coalesce(b.bonus_cents, 0), 'bonusFeeCents', coalesce(b.bonus_fee_cents, 0), 'bonusDeadline', b.bonus_deadline,
    'bonusStatus', coalesce(b.bonus_status, 'none'), 'bonusRefundAt', b.bonus_refund_at,
    'bonusDisputeReason', b.bonus_dispute_reason, 'bonusNote', b.bonus_note) $$;

create or replace function public._payment_json(p public.payments) returns jsonb language sql stable as $$
  select jsonb_build_object('id', p.id, 'jobId', p.job_id, 'applicationId', p.application_id, 'customerId', p.customer_id,
    'workerId', p.worker_id, 'amountCents', p.amount_cents, 'bonusCents', coalesce(p.bonus_cents, 0), 'feeCents', p.fee_cents, 'totalCents', p.total_cents,
    'status', p.status, 'provider', p.provider, 'createdAt', p.created_at) $$;

create or replace function public._start_checkout(p_uid uuid, p_app uuid, p_key text) returns jsonb language plpgsql as $$
declare p public.payments; a public.applications; j public.jobs; fee int; bonus int;
begin
  if coalesce(p_key, '') = '' or char_length(p_key) > 100 then perform public._err('Invalid checkout request.'); end if;
  select * into p from public.payments where customer_id = p_uid and idempotency_key = p_key;
  if found then return public._payment_json(p); end if;
  select * into a from public.applications where id = p_app;
  if not found then perform public._err('This application could not be found.'); end if;
  select * into j from public.jobs where id = a.job_id;
  if j.customer_id <> p_uid then perform public._err('Only the customer can book this job.'); end if;
  if j.status <> 'open' or exists (select 1 from public.bookings where job_id = j.id and status <> 'cancelled') then perform public._err('This job has already been booked.'); end if;
  if a.status <> 'pending' or a.awaiting <> 'customer' then perform public._err('This applicant can’t be booked right now.'); end if;
  if a.terms_version <> j.terms_version then perform public._err('The job changed after this person applied.'); end if;
  -- The fee is based on the most the customer could pay (job payment + conditional bonus).
  bonus := coalesce(j.bonus_cents, 0);
  if bonus > public._bonus_max(a.amount_cents) then perform public._err('The bonus is more than half the agreed payment. Lower the bonus on the job, or agree a higher payment.'); end if;
  fee := public._fee(a.amount_cents + bonus);
  insert into public.payments (job_id, application_id, customer_id, worker_id, amount_cents, bonus_cents, fee_cents, total_cents, status, idempotency_key)
  values (j.id, a.id, p_uid, a.worker_id, a.amount_cents, bonus, fee, a.amount_cents + bonus + fee, 'pending', p_key)
  on conflict (customer_id, idempotency_key) do nothing returning * into p;
  if p.id is null then select * into p from public.payments where customer_id = p_uid and idempotency_key = p_key; end if;
  return public._payment_json(p);
end $$;

create or replace function public._confirm_payment(p_uid uuid, p_payment uuid, p_outcome text) returns jsonb language plpgsql as $$
declare p public.payments; a public.applications; j public.jobs; b_id uuid; conv uuid; o record;
begin
  select * into p from public.payments where id = p_payment for update;
  if not found or p.customer_id <> p_uid then perform public._err('Payment not found.'); end if;
  if p.status = 'succeeded' then
    return jsonb_build_object('bookingId', (select id from public.bookings where payment_id = p.id), 'status', 'succeeded');
  end if;
  if p.status <> 'pending' then perform public._err('This payment has already been processed. Please start again.'); end if;
  if p_outcome = 'fail' then
    update public.payments set status = 'failed', updated_at = now() where id = p.id;
    perform public._audit(p_uid, 'payment_failed', 'payment', p.id::text);
    return jsonb_build_object('bookingId', null, 'status', 'failed');
  end if;
  select * into j from public.jobs where id = p.job_id for update;  -- serialises competing checkouts
  select * into a from public.applications where id = p.application_id for update;
  if j.status <> 'open' or exists (select 1 from public.bookings where job_id = j.id and status <> 'cancelled') then
    update public.payments set status = 'failed', updated_at = now() where id = p.id;
    return jsonb_build_object('bookingId', null, 'status', 'failed', 'error', 'This job has already been booked. You have not been charged.');
  end if;
  if a.status <> 'pending' or a.awaiting <> 'customer' or a.amount_cents <> p.amount_cents or coalesce(j.bonus_cents, 0) <> coalesce(p.bonus_cents, 0) or a.terms_version <> j.terms_version then
    update public.payments set status = 'failed', updated_at = now() where id = p.id;
    return jsonb_build_object('bookingId', null, 'status', 'failed', 'error', 'The offer changed before payment. You have not been charged.');
  end if;
  update public.payments set status = 'succeeded', updated_at = now() where id = p.id;
  insert into public.bookings (job_id, application_id, payment_id, customer_id, worker_id, status, amount_cents, fee_cents, total_cents,
    bonus_cents, bonus_fee_cents, bonus_deadline, bonus_status)
  values (j.id, a.id, p.id, j.customer_id, a.worker_id, 'confirmed', p.amount_cents, p.fee_cents, p.total_cents,
    coalesce(p.bonus_cents, 0),
    case when coalesce(p.bonus_cents, 0) > 0 then p.fee_cents - public._fee(p.amount_cents) else 0 end,
    case when coalesce(p.bonus_cents, 0) > 0 and j.bonus_window_minutes is not null then now() + make_interval(mins => j.bonus_window_minutes) end,
    case when coalesce(p.bonus_cents, 0) > 0 then 'pending' else 'none' end) returning id into b_id;
  insert into public.payouts (booking_id, worker_id, amount_cents, bonus_cents, status) values (b_id, a.worker_id, p.amount_cents, coalesce(p.bonus_cents, 0), 'pending');
  update public.jobs set status = 'booked', updated_at = now() where id = j.id;
  update public.applications set status = 'selected', awaiting = null, updated_at = now() where id = a.id;
  for o in update public.applications set status = 'unsuccessful', awaiting = null, updated_at = now()
           where job_id = j.id and id <> a.id and status in ('pending', 'countered') returning worker_id loop
    perform public._notify(o.worker_id, 'application_unsuccessful', 'Job filled', '“' || j.title || '” has been filled. Thanks for applying.', '/job/' || j.id);
  end loop;
  insert into public.conversations (booking_id, customer_id, worker_id, last_message_at) values (b_id, j.customer_id, a.worker_id, now()) returning id into conv;
  perform public._system_message(conv, 'Booking confirmed. ' || public._euro(p.amount_cents) || ' is secured for this job (simulated). Messaging is now open.');
  perform public._notify(j.customer_id, 'payment_confirmed', 'Payment confirmed (simulated)',
    'You booked ' || public._name(a.worker_id) || ' for “' || j.title || '”. Total ' || public._euro(p.total_cents) || '.', '/booking/' || b_id);
  perform public._notify(a.worker_id, 'booking_confirmed', 'You’re booked!',
    public._name(j.customer_id) || ' booked you for “' || j.title || '”. ' || public._euro(p.amount_cents) || ' is secured.', '/booking/' || b_id);
  perform public._audit(p_uid, 'payment_succeeded', 'payment', p.id::text, jsonb_build_object('bookingId', b_id));
  return jsonb_build_object('bookingId', b_id, 'status', 'succeeded');
end $$;

create or replace function public._release(b public.bookings, p_actor uuid, p_reason text) returns void language plpgsql as $$
declare title text; bst text; bonus_line text := ''; hrs int := (public._settings()).completion_window_hours;
begin
  update public.payouts set status = 'released', released_cents = amount_cents, updated_at = now() where booking_id = b.id and status = 'pending';
  if not found then perform public._err('This payment has already been released.'); end if;
  -- ASAP bonus: decided by when the worker asked for completion (a slow confirmation never costs the worker the bonus).
  bst := public._decide_bonus(b.id, coalesce(b.completion_requested_at, now()));
  if bst = 'earned' then
    update public.payouts set released_cents = released_cents + b.bonus_cents where booking_id = b.id;
    update public.bookings set bonus_status = 'released' where id = b.id;
    bonus_line := ' plus the ' || public._euro(b.bonus_cents) || ' completion bonus';
  elsif bst = 'missed' then
    update public.bookings set bonus_refund_at = now() + make_interval(hours => hrs) where id = b.id;
  end if;
  update public.bookings set status = 'completed', completed_at = now(), auto_release_at = null,
    review_deadline = now() + make_interval(days => (public._settings()).review_window_days) where id = b.id;
  update public.jobs set status = 'completed', updated_at = now() where id = b.job_id returning jobs.title into title;
  perform public._system_message((select id from public.conversations where booking_id = b.id), 'Job completed. ' || public._euro(b.amount_cents) || bonus_line || ' has been released to the worker (simulated).');
  if bst = 'missed' then
    perform public._system_message((select id from public.conversations where booking_id = b.id), 'The ' || public._euro(b.bonus_cents)
      || ' completion bonus wasn’t earned. It will be refunded to the customer (simulated) in ' || hrs || ' hours unless the worker disputes it.');
  end if;
  perform public._notify(b.worker_id, 'payment_released', 'Payment released (simulated)', public._euro(b.amount_cents) || bonus_line || ' for “' || title || '” has been released to you.', '/booking/' || b.id);
  perform public._notify(b.customer_id, 'payment_released', 'Job complete', '“' || title || '” is complete. Payment has been released.', '/booking/' || b.id);
  perform public._notify(b.worker_id, 'review_reminder', 'Leave a review', 'How was working with ' || public._name(b.customer_id) || '?', '/review/' || b.id);
  perform public._notify(b.customer_id, 'review_reminder', 'Leave a review', 'How did ' || public._name(b.worker_id) || ' do?', '/review/' || b.id);
  perform public._audit(p_actor, 'payout_released', 'booking', b.id::text, jsonb_build_object('reason', p_reason));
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
  perform public._decide_bonus(p_id, now());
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
  perform public._refund_bonus(p_id);
  update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = u, cancel_reason = left(trim(p_reason), 300), auto_release_at = null where id = p_id;
  update public.jobs set status = 'cancelled', updated_at = now() where id = b.job_id returning jobs.title into title;
  perform public._system_message((select id from public.conversations where booking_id = p_id),
    'Booking cancelled by the ' || role || '. The customer has been refunded ' || public._euro(b.total_cents) || ' (simulated).');
  other := case when role = 'customer' then b.worker_id else b.customer_id end;
  perform public._notify(other, 'cancellation', 'Booking cancelled', '“' || title || '” was cancelled. Reason: ' || left(trim(p_reason), 200), '/booking/' || p_id);
  perform public._notify(u, 'cancellation', 'Booking cancelled', 'You cancelled “' || title || '”. A simulated refund has been issued.', '/booking/' || p_id);
  perform public._audit(u, 'booking_cancelled', 'booking', p_id::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_resolve_dispute(p_id uuid, p_outcome text, p_worker_cents int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin(); d public.disputes; b public.bookings; po public.payouts; title text; label text; bst text;
begin
  select * into d from public.disputes where id = p_id for update;
  if not found then perform public._err('Dispute not found.'); end if;
  if d.status <> 'open' then perform public._err('This dispute is already resolved.'); end if;
  select * into b from public.bookings where id = d.booking_id for update;
  if b.status <> 'disputed' then perform public._err('This booking is not under dispute.'); end if;
  select * into po from public.payouts where booking_id = b.id for update;
  if po.status <> 'pending' then perform public._err('Funds for this booking have already been settled.'); end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then perform public._err('Please add a short note explaining the decision.'); end if;
  select jobs.title into title from public.jobs where id = b.job_id;
  if p_outcome = 'release' then
    perform public._release(b, u, 'dispute_release');
    label := 'payment released to worker';
  elsif p_outcome = 'refund' then
    perform public._refund_bonus(b.id);
    update public.payouts set status = 'refunded', refunded_cents = amount_cents, updated_at = now() where id = po.id;
    update public.payments set status = 'refunded', updated_at = now() where id = b.payment_id;
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancel_reason = 'Dispute resolved with a refund' where id = b.id;
    update public.jobs set status = 'cancelled', updated_at = now() where id = b.job_id;
    perform public._notify(b.customer_id, 'dispute', 'Dispute resolved', 'You have been refunded for “' || title || '” (simulated).', '/booking/' || b.id);
    perform public._notify(b.worker_id, 'dispute', 'Dispute resolved', 'The dispute for “' || title || '” was resolved with a refund to the customer.', '/booking/' || b.id);
    label := 'refund to customer';
  elsif p_outcome = 'settlement' then
    if p_worker_cents is null or p_worker_cents < 0 or p_worker_cents > po.amount_cents then perform public._err('Enter a settlement amount between €0 and the job amount.'); end if;
    update public.payouts set status = 'split', released_cents = p_worker_cents, refunded_cents = amount_cents - p_worker_cents, updated_at = now() where id = po.id;
    -- A bonus already earned (completion was requested in time) is still paid; otherwise it is refunded.
    bst := case when b.completion_requested_at is not null then public._decide_bonus(b.id, b.completion_requested_at)
                else (select bonus_status from public.bookings where id = b.id) end;
    if bst = 'earned' then
      update public.payouts set released_cents = released_cents + b.bonus_cents where id = po.id;
      update public.bookings set bonus_status = 'released' where id = b.id;
    else
      perform public._refund_bonus(b.id);
    end if;
    update public.bookings set status = 'completed', completed_at = now(), review_deadline = now() + make_interval(days => (public._settings()).review_window_days) where id = b.id;
    update public.jobs set status = 'completed', updated_at = now() where id = b.job_id;
    perform public._notify(b.customer_id, 'dispute', 'Dispute settled', 'The dispute for “' || title || '” was settled. ' || public._euro(po.amount_cents - p_worker_cents) || ' refunded (simulated).', '/booking/' || b.id);
    perform public._notify(b.worker_id, 'dispute', 'Dispute settled', 'The dispute for “' || title || '” was settled. ' || public._euro(p_worker_cents) || ' released to you (simulated).', '/booking/' || b.id);
    label := 'settlement';
  else
    perform public._err('Unknown outcome.');
  end if;
  update public.disputes set status = 'resolved', resolution = p_outcome, settlement_worker_cents = case when p_outcome = 'settlement' then p_worker_cents end,
    resolution_note = left(trim(p_note), 500), resolved_by = u, resolved_at = now() where id = p_id;
  perform public._system_message((select id from public.conversations where booking_id = b.id), 'Dispute resolved by Odd Job: ' || label || '.');
  insert into public.admin_actions (admin_id, action, target, details) values (u, 'resolve_dispute', p_id::text, jsonb_build_object('outcome', p_outcome, 'workerCents', p_worker_cents, 'note', p_note));
  perform public._audit(u, 'dispute_resolved', 'dispute', p_id::text, jsonb_build_object('outcome', p_outcome));
end $$;

create or replace function public.run_due_tasks() returns int language plpgsql security definer set search_path = public as $$
declare b public.bookings; n int := 0;
begin
  -- 48-hour automatic release (never while disputed: auto_release_at is cleared on dispute).
  for b in select * from public.bookings where status = 'completion_requested' and auto_release_at <= now() for update skip locked loop
    perform public._release(b, null, 'auto_release_48h');
    n := n + 1;
  end loop;
  -- 24-hour reminder.
  for b in select * from public.bookings where status = 'completion_requested' and reminder_sent_at is null and auto_release_at <= now() + interval '24 hours' for update skip locked loop
    update public.bookings set reminder_sent_at = now() where id = b.id;
    perform public._notify(b.customer_id, 'completion_reminder', 'Reminder: confirm completion',
      'Payment for “' || (select title from public.jobs where id = b.job_id) || '” will be released automatically in about 24 hours unless you raise a dispute.', '/booking/' || b.id);
    n := n + 1;
  end loop;
  -- 7-day review window: publish whatever was submitted and close the window.
  for b in select * from public.bookings where status = 'completed' and reviews_closed_at is null and review_deadline <= now() for update skip locked loop
    perform public._publish_reviews(b.id);
    n := n + 1;
  end loop;
  -- ASAP bonus: the time limit passed before completion was requested.
  for b in select * from public.bookings where bonus_status = 'pending' and bonus_deadline < now() and status in ('confirmed', 'in_progress') for update skip locked loop
    perform public._decide_bonus(b.id, now());
    perform public._notify(b.worker_id, 'system', 'Bonus time limit passed', 'The completion bonus for “' || (select title from public.jobs where id = b.job_id)
      || '” is no longer available. Your standard payment isn’t affected.', '/booking/' || b.id);
    n := n + 1;
  end loop;
  -- A bonus that wasn't earned is refunded after the 48-hour hold, unless the worker disputed it.
  for b in select * from public.bookings where bonus_status = 'missed' and status = 'completed' and bonus_refund_at <= now() for update skip locked loop
    update public.bookings set bonus_status = 'refunded', bonus_refund_at = null where id = b.id;
    perform public._notify(b.customer_id, 'payment_released', 'Bonus refunded (simulated)', 'The ' || public._euro(b.bonus_cents) || ' bonus for “'
      || (select title from public.jobs where id = b.job_id) || '” and its share of the booking fee (' || public._euro(b.bonus_fee_cents) || ') were refunded to you.', '/booking/' || b.id);
    perform public._audit(null, 'bonus_refunded', 'booking', b.id::text);
    n := n + 1;
  end loop;
  return n;
end $$;

-- The worker disputes a bonus that was withheld (only during the 48-hour hold).
create or replace function public.dispute_bonus(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.worker_id <> u then perform public._err('Only the worker can dispute a withheld bonus.'); end if;
  if b.bonus_status = 'disputed' then perform public._err('You have already disputed this bonus.'); end if;
  if b.bonus_status <> 'missed' or b.status <> 'completed' or b.bonus_refund_at is null then perform public._err('There is no withheld bonus to dispute on this booking.'); end if;
  if b.bonus_refund_at <= now() then perform public._err('The 48 hours to dispute this bonus have passed.'); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 10 then perform public._err('Please explain briefly why the bonus should be paid (at least 10 characters).'); end if;
  update public.bookings set bonus_status = 'disputed', bonus_dispute_reason = left(trim(p_reason), 500), bonus_refund_at = null where id = p_id;
  select jobs.title into title from public.jobs where id = b.job_id;
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'The worker has disputed the withheld completion bonus. Odd Job will review it; the bonus stays secured until then.');
  perform public._notify(b.customer_id, 'dispute', 'Bonus disputed', public._name(u) || ' disputed the withheld bonus for “' || title || '”. It stays secured while Odd Job reviews it.', '/booking/' || p_id);
  perform public._audit(u, 'bonus_disputed', 'booking', p_id::text);
end $$;

create or replace function public.admin_resolve_bonus(p_id uuid, p_outcome text, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin(); b public.bookings; title text; msg text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found then perform public._err('Booking not found.'); end if;
  if b.bonus_status <> 'disputed' then perform public._err('This bonus isn’t under dispute.'); end if;
  if p_outcome not in ('pay', 'refund') then perform public._err('Please choose pay or refund.'); end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then perform public._err('Please add a short note explaining the decision.'); end if;
  if p_outcome = 'pay' then
    update public.payouts set released_cents = released_cents + b.bonus_cents, updated_at = now() where booking_id = p_id;
  end if;
  update public.bookings set bonus_status = case when p_outcome = 'pay' then 'released' else 'refunded' end, bonus_note = left(trim(p_note), 500) where id = p_id;
  select jobs.title into title from public.jobs where id = b.job_id;
  msg := 'The ' || public._euro(b.bonus_cents) || ' completion bonus for “' || title || '” was '
    || case when p_outcome = 'pay' then 'paid to the worker' else 'refunded to the customer' end || ' (simulated).';
  perform public._notify(b.worker_id, 'dispute', 'Bonus dispute decided', msg, '/booking/' || p_id);
  perform public._notify(b.customer_id, 'dispute', 'Bonus dispute decided', msg, '/booking/' || p_id);
  perform public._system_message((select id from public.conversations where booking_id = p_id), 'Bonus dispute decided by Odd Job: '
    || case when p_outcome = 'pay' then 'bonus paid to the worker' else 'bonus refunded to the customer' end || '.');
  insert into public.admin_actions (admin_id, action, target, details) values (u, 'resolve_bonus', p_id::text, jsonb_build_object('outcome', p_outcome, 'note', p_note));
  perform public._audit(u, 'bonus_resolved', 'booking', p_id::text, jsonb_build_object('outcome', p_outcome));
end $$;

create or replace function public.demo_seed_jobs(p_seeds jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); s jsonb; j public.jobs; ids jsonb := '[]'; excess int; ph text; pos int;
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  if public._is_demo(u) then perform public._err('Not allowed.'); end if;
  if jsonb_typeof(p_seeds) <> 'array' then perform public._err('Something went wrong. Please try again.'); end if;
  if jsonb_array_length(p_seeds) > 3 then perform public._err('You can generate up to three demo jobs at a time.'); end if;
  for s in select * from jsonb_array_elements(p_seeds) loop
    if jsonb_typeof(coalesce(s->'photos', '[]')) <> 'array' or jsonb_array_length(coalesce(s->'photos', '[]')) > 3
       or exists (select 1 from jsonb_array_elements(coalesce(s->'photos', '[]')) x
                  where jsonb_typeof(x) <> 'string' or (x #>> '{}') !~ '^demo://stock/[a-z0-9-]{1,40}$') then
      perform public._err('Demo jobs can only use the bundled demo photos.');
    end if;
  end loop;

  -- Serialise refreshes for this tester, then make room if needed.
  perform 1 from public.profiles where id = u for update;
  excess := (select count(*) from public.jobs where is_demo and demo_owner = u and status = 'open') + jsonb_array_length(p_seeds) - 12;
  if excess > 0 then
    if (select count(*) from public.jobs jj where jj.is_demo and jj.demo_owner = u and jj.status = 'open'
          and not exists (select 1 from public.applications a where a.job_id = jj.id)) < excess then
      perform public._err('You already have plenty of open demo jobs. Reset your demo data first.');
    end if;
    update public.jobs set status = 'withdrawn', updated_at = now()
    where id in (
      select jj.id from public.jobs jj
      where jj.is_demo and jj.demo_owner = u and jj.status = 'open'
        and not exists (select 1 from public.applications a where a.job_id = jj.id)
      order by coalesce(jj.published_at, jj.created_at), jj.id
      limit excess);
  end if;

  for s in select * from jsonb_array_elements(p_seeds) loop
    if not public._is_demo((s->>'customerId')::uuid) then perform public._err('Demo jobs must belong to a demo customer.'); end if;
    j := null;
    j.id := gen_random_uuid(); j.customer_id := (s->>'customerId')::uuid; j.title := left(s->>'title', 80); j.category_id := s->>'categoryId';
    j.description := left(s->>'description', 2000); j.mode := s->>'mode';
    j.locality := case when s->>'mode' = 'remote' then null else s->>'locality' end;
    j.schedule_type := s->>'scheduleType'; j.scheduled_at := nullif(s->>'scheduledAt', '')::timestamptz; j.deadline := nullif(s->>'deadline', '')::timestamptz;
    j.duration_minutes := (s->>'durationMinutes')::int; j.price_cents := (s->>'priceCents')::int; j.pricing := s->>'pricing';
    j.bonus_cents := nullif(s->>'bonusCents', '')::int; j.bonus_window_minutes := case when j.bonus_cents is not null then nullif(s->>'bonusWindowMinutes', '')::int end;
    perform public._validate_listing(j, coalesce(s->>'address', 'remote'));
    insert into public.jobs (id, customer_id, title, category_id, description, mode, locality, schedule_type, scheduled_at, deadline,
      duration_minutes, price_cents, pricing, bonus_cents, bonus_window_minutes, status, draft_step, is_demo, demo_owner, published_at)
    values (j.id, j.customer_id, j.title, j.category_id, j.description, j.mode, j.locality, j.schedule_type, j.scheduled_at, j.deadline,
      j.duration_minutes, j.price_cents, j.pricing, j.bonus_cents, j.bonus_window_minutes, 'open', 5, true, u, now());
    insert into public.job_private (job_id, address) values (j.id, case when j.mode = 'remote' then null else left(s->>'address', 200) end);
    pos := 0;
    for ph in select x from jsonb_array_elements_text(coalesce(s->'photos', '[]')) x loop
      insert into public.job_photos (job_id, url, position) values (j.id, ph, pos);
      pos := pos + 1;
    end loop;
    ids := ids || to_jsonb(j.id);
  end loop;
  update public.profiles set demo_seeded_at = now() where id = u;
  return ids;
end $$;

-- ── Grants ──────────────────────────────────────────────────────────────────
revoke all on function public.dispute_bonus(uuid, text) from public, anon;
revoke all on function public.admin_resolve_bonus(uuid, text, text) from public, anon;
grant execute on function public.dispute_bonus(uuid, text) to authenticated;
grant execute on function public.admin_resolve_bonus(uuid, text, text) to authenticated;
revoke all on function public._bonus_max(int) from public, anon, authenticated;
revoke all on function public._bonus_problem(public.jobs) from public, anon, authenticated;
revoke all on function public._decide_bonus(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public._refund_bonus(uuid) from public, anon, authenticated;
