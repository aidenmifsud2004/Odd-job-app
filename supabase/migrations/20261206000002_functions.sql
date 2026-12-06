-- ════════════════════════════════════════════════════════════════════
-- Odd Job — business rules as Postgres functions.
--
-- Mirrors src/services/backend/local/engine.ts. Every public function:
--   • identifies the caller with auth.uid() (never trusts a user id from the app),
--   • validates permissions and state,
--   • performs all changes in one transaction (atomic),
--   • returns JSON shaped like the TypeScript types in src/domain/types.ts.
-- Internal helpers start with "_" and are not callable by app users.
-- Friendly errors are raised as 'OJ:<message>'.
-- ════════════════════════════════════════════════════════════════════

-- ───────────── Basic helpers ─────────────
create or replace function public._err(msg text) returns void language plpgsql as $$
begin raise exception 'OJ:%', msg using errcode = 'P0001'; end $$;

create or replace function public._uid() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then perform public._err('Please log in again.'); end if;
  return u;
end $$;

create or replace function public._settings() returns public.platform_settings language sql stable as $$
  select * from public.platform_settings where id = 1 $$;

create or replace function public._fee(p_amount int) returns int language sql stable as $$
  select greatest((p_amount::bigint * s.booking_fee_bps + 5000) / 10000, s.min_booking_fee_cents)::int
  from public.platform_settings s where s.id = 1 $$;

create or replace function public._euro(p_cents int) returns text language sql immutable as $$
  select '€' || to_char(p_cents / 100.0, 'FM999G999G990D00') $$;

create or replace function public._is_demo(p_uid uuid) returns boolean language sql stable as $$
  select coalesce((select is_demo from public.profiles where id = p_uid), false) $$;

create or replace function public._name(p_uid uuid) returns text language sql stable as $$
  select coalesce((select name from public.profiles where id = p_uid), 'Someone') $$;

create or replace function public._blocked(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)) $$;

create or replace function public._is_admin(p_uid uuid) returns boolean language sql stable as $$
  select coalesce((select is_admin from public.profiles where id = p_uid), false) $$;

create or replace function public._audit(p_actor uuid, p_action text, p_entity text, p_id text, p_data jsonb default '{}') returns void
language sql as $$ insert into public.audit_log (actor_id, action, entity, entity_id, data) values (p_actor, p_action, p_entity, p_id, p_data) $$;

create or replace function public._notify(p_user uuid, p_type text, p_title text, p_body text, p_link text) returns void
language plpgsql as $$
begin
  if public._is_demo(p_user) then return; end if; -- demo users have no inbox
  insert into public.notifications (user_id, type, title, body, link) values (p_user, p_type, p_title, left(p_body, 300), p_link);
end $$;

create or replace function public._system_message(p_conv uuid, p_body text) returns void language plpgsql as $$
begin
  insert into public.messages (conversation_id, sender_id, kind, body) values (p_conv, null, 'system', p_body);
  update public.conversations set last_message_at = clock_timestamp() where id = p_conv;
end $$;

-- ───────────── JSON views ─────────────
create or replace function public._rating(p_uid uuid, p_role text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'average', case when count(*) = 0 then null else round(avg(rating)::numeric, 1) end,
    'count', count(*))
  from public.reviews where reviewee_id = p_uid and role = p_role and published_at is not null $$;

create or replace function public._completed_jobs(p_uid uuid) returns int language sql stable as $$
  select coalesce((select seed_completed_jobs from public.profiles where id = p_uid), 0)
       + (select count(*)::int from public.bookings where worker_id = p_uid and status = 'completed') $$;

create or replace function public._person(p_uid uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'avatarUrl', p.avatar_url, 'isDemo', p.is_demo,
    'workerRating', public._rating(p.id, 'customer_to_worker'),
    'customerRating', public._rating(p.id, 'worker_to_customer'),
    'completedJobs', public._completed_jobs(p.id),
    'businessName', p.business_name)
  from public.profiles p where p.id = p_uid $$;

create or replace function public._profile_json(p public.profiles, p_phone text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'avatarUrl', p.avatar_url, 'bio', p.bio, 'phone', p_phone,
    'locality', p.locality, 'skills', to_jsonb(p.skills), 'businessName', p.business_name,
    'businessInfo', p.business_info, 'isDemo', p.is_demo, 'isAdmin', p.is_admin, 'createdAt', p.created_at) $$;

create or replace function public._job_json(j public.jobs) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', j.id, 'title', j.title, 'categoryId', coalesce(j.category_id, 'other'), 'description', j.description,
    'priceCents', coalesce(j.price_cents, 0), 'pricing', coalesce(j.pricing, 'fixed'),
    'durationMinutes', coalesce(j.duration_minutes, 0), 'mode', coalesce(j.mode, 'in_person'),
    'locality', case when j.mode = 'remote' then null else j.locality end,
    'scheduleType', coalesce(j.schedule_type, 'flexible'), 'scheduledAt', j.scheduled_at, 'deadline', j.deadline,
    'status', j.status, 'isDemo', j.is_demo, 'customerId', j.customer_id,
    'publishedAt', j.published_at, 'createdAt', j.created_at) $$;

create or replace function public._app_json(a public.applications) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', a.id, 'jobId', a.job_id, 'workerId', a.worker_id, 'status', a.status, 'amountCents', a.amount_cents,
    'awaiting', a.awaiting, 'message', a.message, 'isAlternativeOffer', a.is_alternative_offer,
    'termsVersion', a.terms_version, 'createdAt', a.created_at, 'updatedAt', a.updated_at) $$;

create or replace function public._booking_json(b public.bookings) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', b.id, 'jobId', b.job_id, 'customerId', b.customer_id, 'workerId', b.worker_id, 'status', b.status,
    'amountCents', b.amount_cents, 'feeCents', b.fee_cents, 'totalCents', b.total_cents,
    'completionRequestedAt', b.completion_requested_at, 'autoReleaseAt', b.auto_release_at,
    'completedAt', b.completed_at, 'cancelledAt', b.cancelled_at, 'cancelReason', b.cancel_reason,
    'reviewDeadline', b.review_deadline, 'createdAt', b.created_at) $$;

create or replace function public._review_json(r public.reviews) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', r.id, 'bookingId', coalesce(r.booking_id::text, ''), 'reviewerId', r.reviewer_id,
    'reviewerName', coalesce(p.name, 'Odd Job user'), 'reviewerAvatarUrl', p.avatar_url,
    'role', r.role, 'rating', r.rating, 'body', r.body, 'jobTitle', r.job_title, 'publishedAt', r.published_at)
  from (select 1) x left join public.profiles p on p.id = r.reviewer_id $$;

create or replace function public._public_reviews(p_uid uuid, p_role text default null, p_limit int default 200) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(public._review_json(r) order by r.published_at desc), '[]'::jsonb)
  from (select * from public.reviews where reviewee_id = p_uid and published_at is not null and (p_role is null or role = p_role)
        order by published_at desc limit p_limit) r $$;

create or replace function public._payout_json(p public.payouts) returns jsonb language sql stable as $$
  select case when p.id is null then null else jsonb_build_object(
    'id', p.id, 'bookingId', p.booking_id, 'workerId', p.worker_id, 'amountCents', p.amount_cents, 'status', p.status,
    'releasedCents', p.released_cents, 'refundedCents', p.refunded_cents, 'updatedAt', p.updated_at) end $$;

create or replace function public._can_see_job(p_uid uuid, j public.jobs) returns boolean language sql stable as $$
  select j.customer_id = p_uid
      or (not (j.is_demo and j.demo_owner is distinct from p_uid) and (
            (j.status = 'open' and not public._blocked(p_uid, j.customer_id))
         or exists (select 1 from public.applications a where a.job_id = j.id and a.worker_id = p_uid)))
      or public._is_admin(p_uid) $$;

-- ───────────── Reference data ─────────────
create or replace function public.get_settings() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('bookingFeeBps', booking_fee_bps, 'minBookingFeeCents', min_booking_fee_cents,
    'workerCommissionBps', worker_commission_bps, 'minJobCents', min_job_cents,
    'completionWindowHours', completion_window_hours, 'reviewWindowDays', review_window_days,
    'betaToolsEnabled', beta_tools_enabled)
  from public.platform_settings where id = 1 $$;

create or replace function public.list_categories() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'icon', icon, 'enabled', enabled, 'sortOrder', sort_order) order by sort_order), '[]')
  from public.categories where enabled $$;

-- ───────────── Profiles ─────────────
create or replace function public.get_my_profile() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); p public.profiles; ph text;
begin
  select * into p from public.profiles where id = u;
  if not found then perform public._err('Profile not found.'); end if;
  select phone into ph from public.profile_private where id = u;
  return public._profile_json(p, ph);
end $$;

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
    'reviews', public._public_reviews(p_user));
end $$;

create or replace function public.update_profile(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if p ? 'name' and char_length(trim(p->>'name')) < 2 then perform public._err('Please enter your name.'); end if;
  update public.profiles set
    name = case when p ? 'name' then left(trim(p->>'name'), 60) else name end,
    bio = case when p ? 'bio' then left(coalesce(p->>'bio', ''), 500) else bio end,
    locality = case when p ? 'locality' then nullif(p->>'locality', '') else locality end,
    skills = case when p ? 'skills' then (select coalesce(array_agg(left(trim(x), 40)), '{}') from (select x from jsonb_array_elements_text(p->'skills') x where trim(x) <> '' limit 20) s) else skills end,
    avatar_url = case when p ? 'avatarUrl' then nullif(p->>'avatarUrl', '') else avatar_url end,
    business_name = case when p ? 'businessName' then nullif(left(trim(coalesce(p->>'businessName', '')), 80), '') else business_name end,
    business_info = case when p ? 'businessInfo' then nullif(left(trim(coalesce(p->>'businessInfo', '')), 300), '') else business_info end
  where id = u;
  if p ? 'phone' then
    insert into public.profile_private (id, phone) values (u, nullif(left(trim(coalesce(p->>'phone', '')), 30), ''))
    on conflict (id) do update set phone = excluded.phone;
  end if;
  return public.get_my_profile();
end $$;

create or replace function public.add_qualification(p_title text, p_issuer text, p_year int) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); q public.qualifications;
begin
  if char_length(trim(coalesce(p_title, ''))) < 2 then perform public._err('Please enter the qualification name.'); end if;
  if p_year is not null and (p_year < 1950 or p_year > extract(year from now())) then perform public._err('Please enter a valid year.'); end if;
  if (select count(*) from public.qualifications where user_id = u) >= 20 then perform public._err('You can add up to 20 qualifications.'); end if;
  insert into public.qualifications (user_id, title, issuer, year) values (u, left(trim(p_title), 100), nullif(left(trim(coalesce(p_issuer, '')), 100), ''), p_year) returning * into q;
  return jsonb_build_object('id', q.id, 'userId', q.user_id, 'title', q.title, 'issuer', q.issuer, 'year', q.year);
end $$;

create or replace function public.remove_qualification(p_id uuid) returns void language sql security definer set search_path = public as $$
  delete from public.qualifications where id = p_id and user_id = public._uid() $$;

create or replace function public.add_portfolio_item(p_photo_url text, p_title text, p_description text) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); it public.portfolio_items;
begin
  if char_length(trim(coalesce(p_title, ''))) < 2 then perform public._err('Please add a short title.'); end if;
  if coalesce(p_photo_url, '') = '' then perform public._err('Please choose a photo.'); end if;
  if (select count(*) from public.portfolio_items where user_id = u) >= 24 then perform public._err('You can add up to 24 portfolio items.'); end if;
  insert into public.portfolio_items (user_id, photo_url, title, description) values (u, p_photo_url, left(trim(p_title), 80), nullif(left(trim(coalesce(p_description, '')), 300), '')) returning * into it;
  return jsonb_build_object('id', it.id, 'userId', it.user_id, 'photoUrl', it.photo_url, 'title', it.title, 'description', it.description);
end $$;

create or replace function public.remove_portfolio_item(p_id uuid) returns void language sql security definer set search_path = public as $$
  delete from public.portfolio_items where id = p_id and user_id = public._uid() $$;

create or replace function public.request_account_deletion() returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if exists (select 1 from public.bookings where u in (customer_id, worker_id) and status in ('confirmed', 'completion_requested', 'disputed')) then
    perform public._err('Please complete or cancel your active bookings before deleting your account.');
  end if;
  update public.profiles set deletion_requested_at = now(), name = 'Deleted user', bio = '', avatar_url = null, skills = '{}', business_name = null, business_info = null where id = u;
  update public.profile_private set phone = null where id = u;
  update public.jobs set status = 'withdrawn', updated_at = now() where customer_id = u and status in ('open', 'draft');
  update public.applications set status = 'withdrawn', awaiting = null, updated_at = now() where worker_id = u and status in ('pending', 'countered');
  delete from public.qualifications where user_id = u;
  delete from public.portfolio_items where user_id = u;
  perform public._audit(u, 'account_deleted', 'profile', u::text);
  -- The auth account itself is removed by the founder in the Supabase dashboard (see README).
end $$;

-- ───────────── Marketplace ─────────────
create or replace function public.list_marketplace() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return coalesce((
    select jsonb_agg(public._job_json(j) order by j.published_at desc)
    from public.jobs j
    where j.status = 'open' and j.customer_id <> u
      and (not j.is_demo or j.demo_owner = u)
      and not public._blocked(u, j.customer_id)), '[]');
end $$;

create or replace function public.get_job(p_job uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs; b public.bookings; mine public.applications; is_owner boolean; is_worker boolean; addr text;
begin
  select * into j from public.jobs where id = p_job;
  if not found or not public._can_see_job(u, j) then perform public._err('This job is no longer available.'); end if;
  is_owner := j.customer_id = u;
  select * into b from public.bookings where job_id = j.id and status <> 'cancelled';
  is_worker := b.id is not null and b.worker_id = u;
  select * into mine from public.applications where job_id = j.id and worker_id = u order by created_at desc limit 1;
  if j.mode = 'in_person' and (is_owner or is_worker) then select address into addr from public.job_private where job_id = j.id; end if;
  return public._job_json(j) || jsonb_build_object(
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'url', url, 'position', position) order by position) from public.job_photos where job_id = j.id), '[]'),
    'customer', public._person(j.customer_id),
    'customerReviews', public._public_reviews(j.customer_id, 'worker_to_customer', 5),
    'address', addr,
    'termsVersion', j.terms_version,
    'myApplication', case when mine.id is null then null else public._app_json(mine) end,
    'applicationCount', case when is_owner then (select count(*) from public.applications where job_id = j.id and status in ('pending', 'countered')) else 0 end,
    'booking', case when b.id is not null and (is_owner or is_worker) then public._booking_json(b) else null end,
    'isOwner', is_owner);
end $$;

-- ───────────── Drafts & publishing ─────────────
create or replace function public._validate_listing(j public.jobs, p_address text) returns void language plpgsql stable as $$
declare s public.platform_settings := public._settings();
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
    price_cents = case when (p->>'priceCents') ~ '^\d{1,9}$' then (p->>'priceCents')::int end,
    pricing = case when p->>'pricing' in ('fixed', 'negotiable') then p->>'pricing' end,
    draft_step = least(greatest(coalesce((p->>'step')::int, 1), 1), 5),
    updated_at = now()
  where id = v_id;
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
    'priceCents', j.price_cents, 'pricing', j.pricing, 'step', j.draft_step);
end $$;

create or replace function public.list_drafts() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', coalesce(nullif(title, ''), 'Untitled job'), 'step', draft_step, 'updatedAt', updated_at) order by updated_at desc), '[]')
  from public.jobs where customer_id = public._uid() and status = 'draft' $$;

create or replace function public.delete_draft(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.jobs where id = p_id and customer_id = public._uid() and status = 'draft';
  if not found then perform public._err('Only drafts can be deleted.'); end if;
end $$;

create or replace function public.publish_draft(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs; addr text;
begin
  select * into j from public.jobs where id = p_id for update;
  if not found or j.customer_id <> u or j.status <> 'draft' then perform public._err('This draft can no longer be published.'); end if;
  select address into addr from public.job_private where job_id = p_id;
  perform public._validate_listing(j, addr);
  if j.mode = 'remote' then update public.job_private set address = null where job_id = p_id; end if;
  update public.jobs set status = 'open', title = trim(title), description = trim(description), published_at = now(), updated_at = now(),
    locality = case when mode = 'remote' then null else locality end,
    demo_applicants_wanted = 3, demo_requested_at = now()   -- three simulated applicants for every new job
  where id = p_id;
  perform public._audit(u, 'job_published', 'job', p_id::text);
  return p_id;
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
  if p ? 'scheduleType' then n.schedule_type := p->>'scheduleType'; end if;
  if p ? 'scheduledAt' then n.scheduled_at := nullif(p->>'scheduledAt', '')::timestamptz; end if;
  if p ? 'deadline' then n.deadline := nullif(p->>'deadline', '')::timestamptz; end if;
  if p ? 'locality' and n.mode = 'in_person' then n.locality := nullif(p->>'locality', ''); end if;
  new_addr := case when p ? 'address' and n.mode = 'in_person' then nullif(p->>'address', '') else addr end;
  perform public._validate_listing(n, new_addr);
  material := (n.title, n.description, n.category_id, n.price_cents, n.pricing, n.duration_minutes, n.schedule_type, n.scheduled_at, n.deadline, n.locality, new_addr)
       is distinct from (j.title, j.description, j.category_id, j.price_cents, j.pricing, j.duration_minutes, j.schedule_type, j.scheduled_at, j.deadline, j.locality, addr);
  update public.jobs set title = n.title, description = n.description, category_id = n.category_id, price_cents = n.price_cents,
    pricing = n.pricing, duration_minutes = n.duration_minutes, schedule_type = n.schedule_type, scheduled_at = n.scheduled_at,
    deadline = n.deadline, locality = n.locality, updated_at = now(),
    terms_version = terms_version + case when material then 1 else 0 end
  where id = p_job;
  update public.job_private set address = new_addr where job_id = p_job;
  if material then
    -- Existing applications can't silently be accepted under changed terms.
    for a in update public.applications set status = 'outdated', awaiting = null, updated_at = now()
             where job_id = p_job and status in ('pending', 'countered') returning worker_id loop
      perform public._notify(a.worker_id, 'job_updated', 'A job you applied for changed',
        '“' || n.title || '” was updated. Please review the new details and apply again if you are still interested.', '/job/' || p_job);
    end loop;
  end if;
  perform public._audit(u, 'job_edited', 'job', p_job::text, jsonb_build_object('material', material));
end $$;

create or replace function public.withdraw_job(p_job uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs; a record;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found or j.customer_id <> u then perform public._err('You can only withdraw your own jobs.'); end if;
  if j.status <> 'open' then perform public._err('Only open listings can be withdrawn. For booked jobs, cancel the booking instead.'); end if;
  update public.jobs set status = 'withdrawn', updated_at = now() where id = p_job;
  for a in update public.applications set status = 'unsuccessful', awaiting = null, updated_at = now()
           where job_id = p_job and status in ('pending', 'countered') returning worker_id loop
    perform public._notify(a.worker_id, 'cancellation', 'Job withdrawn', '“' || j.title || '” was withdrawn by the customer.', '/job/' || p_job);
  end loop;
  perform public._audit(u, 'job_withdrawn', 'job', p_job::text);
end $$;

-- ───────────── My jobs ─────────────
create or replace function public.list_hiring() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return coalesce((
    select jsonb_agg(x.item order by x.sort_at desc) from (
      select coalesce(j.published_at, j.created_at) sort_at, jsonb_build_object(
        'job', public._job_json(j),
        'applicationCount', (select count(*) from public.applications a where a.job_id = j.id and a.status in ('pending', 'countered')),
        'awaitingResponseCount', (select count(*) from public.applications a where a.job_id = j.id and a.status = 'pending' and a.awaiting = 'customer'),
        'booking', case when b.id is null then null else public._booking_json(b) end,
        'worker', case when b.id is null then null else public._person(b.worker_id) end) item
      from public.jobs j
      left join lateral (select * from public.bookings bb where bb.job_id = j.id order by (bb.status <> 'cancelled') desc, bb.created_at desc limit 1) b on true
      where j.customer_id = u and j.status <> 'draft') x), '[]');
end $$;

create or replace function public.list_working() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'application', public._app_json(a), 'job', public._job_json(j), 'customer', public._person(j.customer_id),
      'booking', case when b.id is null then null else public._booking_json(b) end,
      'payout', public._payout_json(po)) order by a.updated_at desc)
    from public.applications a
    join public.jobs j on j.id = a.job_id
    left join public.bookings b on b.application_id = a.id
    left join public.payouts po on po.booking_id = b.id
    where a.worker_id = u), '[]');
end $$;

-- ───────────── Applications & offers ─────────────
create or replace function public._apply_to_job(p_uid uuid, p_job uuid, p_amount int, p_message text, p_terms int) returns uuid
language plpgsql as $$
declare j public.jobs; s public.platform_settings := public._settings(); amt int; msg text := nullif(trim(coalesce(p_message, '')), ''); alt boolean := false; v_id uuid;
begin
  select * into j from public.jobs where id = p_job for share;
  if not found or not public._can_see_job(p_uid, j) then perform public._err('This job is no longer available.'); end if;
  if j.customer_id = p_uid then perform public._err('You can’t apply for your own job.'); end if;
  if j.status <> 'open' then perform public._err('This job is no longer accepting applications.'); end if;
  if public._blocked(p_uid, j.customer_id) then perform public._err('You can’t apply for this job.'); end if;
  if p_terms is distinct from j.terms_version then perform public._err('This job was just updated. Please review the latest details before applying.'); end if;
  if exists (select 1 from public.applications where job_id = p_job and worker_id = p_uid and status in ('pending', 'countered', 'selected')) then
    perform public._err('You have already applied for this job.');
  end if;
  if (select count(*) from public.applications where worker_id = p_uid and created_at > now() - interval '1 minute') >= 10 then
    perform public._err('You are applying very quickly. Please wait a minute and try again.');
  end if;
  amt := j.price_cents;
  if j.pricing = 'fixed' then
    if p_amount is not null and p_amount <> j.price_cents then perform public._err('This is a fixed-price job. You can only apply for the advertised amount.'); end if;
    msg := null;
  elsif p_amount is not null and p_amount <> j.price_cents then
    if p_amount < s.min_job_cents then perform public._err('Offers must be at least ' || public._euro(s.min_job_cents) || '.'); end if;
    if p_amount > s.max_job_cents then perform public._err('That offer is too high for the beta.'); end if;
    if msg is null or char_length(msg) < 5 then perform public._err('Please add a short explanation for your offer.'); end if;
    amt := p_amount; alt := true;
  end if;
  insert into public.applications (job_id, worker_id, status, amount_cents, awaiting, message, is_alternative_offer, terms_version)
  values (p_job, p_uid, 'pending', amt, 'customer', left(msg, 300), alt, j.terms_version) returning id into v_id;
  insert into public.offers (application_id, by_role, amount_cents, message) values (v_id, 'worker', amt, left(msg, 300));
  if alt then
    perform public._notify(j.customer_id, 'offer_new', 'New offer', public._name(p_uid) || ' offered ' || public._euro(amt) || ' for “' || j.title || '”.', '/application/' || v_id);
  else
    perform public._notify(j.customer_id, 'application_new', 'New application', public._name(p_uid) || ' applied for “' || j.title || '”.', '/manage/' || p_job);
  end if;
  return v_id;
end $$;

create or replace function public.apply_to_job(p_job uuid, p_amount int, p_message text, p_terms int) returns uuid
language sql security definer set search_path = public as $$ select public._apply_to_job(public._uid(), p_job, p_amount, p_message, p_terms) $$;

create or replace function public.withdraw_application(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.applications set status = 'withdrawn', awaiting = null, updated_at = now()
  where id = p_id and worker_id = public._uid() and status in ('pending', 'countered');
  if not found then perform public._err('This application can no longer be withdrawn.'); end if;
end $$;

create or replace function public.list_applicants(p_job uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.jobs where id = p_job and customer_id = public._uid()) then
    perform public._err('Only the customer can see applications for this job.');
  end if;
  return coalesce((select jsonb_agg(public._app_json(a) || jsonb_build_object('worker', public._person(a.worker_id)) order by a.created_at)
                   from public.applications a where a.job_id = p_job), '[]');
end $$;

create or replace function public.get_application(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); a public.applications; j public.jobs; role text;
begin
  select * into a from public.applications where id = p_id;
  if not found then perform public._err('This application could not be found.'); end if;
  select * into j from public.jobs where id = a.job_id;
  role := case when a.worker_id = u then 'worker' when j.customer_id = u then 'customer' end;
  if role is null then perform public._err('You don’t have access to this application.'); end if;
  return public._app_json(a) || jsonb_build_object(
    'job', public._job_json(j), 'worker', public._person(a.worker_id), 'customer', public._person(j.customer_id),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'applicationId', o.application_id, 'byRole', o.by_role, 'amountCents', o.amount_cents, 'message', o.message, 'createdAt', o.created_at) order by o.created_at) from public.offers o where o.application_id = a.id), '[]'),
    'viewerRole', role,
    'bookingId', (select id from public.bookings where application_id = a.id));
end $$;

create or replace function public._make_offer(p_uid uuid, p_id uuid, p_amount int, p_message text) returns void language plpgsql as $$
declare a public.applications; j public.jobs; s public.platform_settings := public._settings(); msg text := nullif(left(trim(coalesce(p_message, '')), 300), '');
begin
  select * into a from public.applications where id = p_id for update;
  if not found then perform public._err('This application could not be found.'); end if;
  select * into j from public.jobs where id = a.job_id;
  if j.status <> 'open' then perform public._err('This job is no longer open.'); end if;
  if j.pricing <> 'negotiable' then perform public._err('This job has a fixed price, so offers can’t be changed.'); end if;
  if p_amount is null or p_amount < s.min_job_cents then perform public._err('Offers must be at least ' || public._euro(s.min_job_cents) || '.'); end if;
  if p_amount > s.max_job_cents then perform public._err('That offer is too high for the beta.'); end if;
  if j.customer_id = p_uid then
    if a.status <> 'pending' or a.awaiting <> 'customer' then perform public._err('You can’t make a counteroffer right now.'); end if;
    if p_amount = a.amount_cents then perform public._err('Your counteroffer must be a different amount. To agree, select this applicant instead.'); end if;
    update public.applications set status = 'countered', awaiting = 'worker', amount_cents = p_amount, updated_at = now() where id = p_id;
    insert into public.offers (application_id, by_role, amount_cents, message) values (p_id, 'customer', p_amount, msg);
    perform public._notify(a.worker_id, 'counteroffer', 'Counteroffer received', public._name(p_uid) || ' offered ' || public._euro(p_amount) || ' for “' || j.title || '”.', '/application/' || p_id);
  elsif a.worker_id = p_uid then
    if a.status <> 'countered' or a.awaiting <> 'worker' then perform public._err('You can’t revise your offer right now.'); end if;
    if msg is null or char_length(msg) < 5 then perform public._err('Please add a short explanation for your offer.'); end if;
    update public.applications set status = 'pending', awaiting = 'customer', amount_cents = p_amount, message = msg,
      is_alternative_offer = (p_amount <> j.price_cents), updated_at = now() where id = p_id;
    insert into public.offers (application_id, by_role, amount_cents, message) values (p_id, 'worker', p_amount, msg);
    perform public._notify(j.customer_id, 'offer_new', 'Revised offer', public._name(p_uid) || ' proposed ' || public._euro(p_amount) || ' for “' || j.title || '”.', '/application/' || p_id);
  else
    perform public._err('You don’t have access to this application.');
  end if;
end $$;

create or replace function public.make_offer(p_id uuid, p_amount int, p_message text) returns void
language sql security definer set search_path = public as $$ select public._make_offer(public._uid(), p_id, p_amount, p_message) $$;

create or replace function public._accept_counteroffer(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare a public.applications; j public.jobs;
begin
  select * into a from public.applications where id = p_id for update;
  if not found or a.worker_id <> p_uid then perform public._err('Only the applicant can accept this counteroffer.'); end if;
  if a.status <> 'countered' or a.awaiting <> 'worker' then perform public._err('There is no counteroffer to accept.'); end if;
  select * into j from public.jobs where id = a.job_id;
  if j.status <> 'open' then perform public._err('This job is no longer open.'); end if;
  update public.applications set status = 'pending', awaiting = 'customer', is_alternative_offer = (a.amount_cents <> j.price_cents),
    message = 'Accepted your counteroffer of ' || public._euro(a.amount_cents) || '.', updated_at = now() where id = p_id;
  insert into public.offers (application_id, by_role, amount_cents, message) values (p_id, 'worker', a.amount_cents, 'Accepted the counteroffer.');
  perform public._notify(j.customer_id, 'offer_accepted', 'Counteroffer accepted',
    public._name(p_uid) || ' accepted ' || public._euro(a.amount_cents) || ' for “' || j.title || '”. You can now book them.', '/application/' || p_id);
end $$;

create or replace function public.accept_counteroffer(p_id uuid) returns void
language sql security definer set search_path = public as $$ select public._accept_counteroffer(public._uid(), p_id) $$;

create or replace function public.decline_counteroffer(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); a public.applications; j public.jobs;
begin
  select * into a from public.applications where id = p_id for update;
  if not found or a.worker_id <> u then perform public._err('Only the applicant can decline this counteroffer.'); end if;
  if a.status <> 'countered' then perform public._err('There is no counteroffer to decline.'); end if;
  select * into j from public.jobs where id = a.job_id;
  update public.applications set status = 'withdrawn', awaiting = null, updated_at = now() where id = p_id;
  perform public._notify(j.customer_id, 'offer_new', 'Counteroffer declined', public._name(u) || ' declined your counteroffer for “' || j.title || '”.', '/manage/' || j.id);
end $$;

create or replace function public._decline_application(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare a public.applications; j public.jobs;
begin
  select * into a from public.applications where id = p_id for update;
  if not found then perform public._err('This application could not be found.'); end if;
  select * into j from public.jobs where id = a.job_id;
  if j.customer_id <> p_uid then perform public._err('Only the customer can decline applications.'); end if;
  if a.status not in ('pending', 'countered') then perform public._err('This application is no longer active.'); end if;
  update public.applications set status = 'declined', awaiting = null, updated_at = now() where id = p_id;
  perform public._notify(a.worker_id, 'application_declined', 'Application update', 'Your application for “' || j.title || '” was not selected this time.', '/job/' || j.id);
end $$;

create or replace function public.decline_application(p_id uuid) returns void
language sql security definer set search_path = public as $$ select public._decline_application(public._uid(), p_id) $$;

-- ───────────── Checkout (simulated payment provider) ─────────────
create or replace function public._payment_json(p public.payments) returns jsonb language sql stable as $$
  select jsonb_build_object('id', p.id, 'jobId', p.job_id, 'applicationId', p.application_id, 'customerId', p.customer_id,
    'workerId', p.worker_id, 'amountCents', p.amount_cents, 'feeCents', p.fee_cents, 'totalCents', p.total_cents,
    'status', p.status, 'provider', p.provider, 'createdAt', p.created_at) $$;

create or replace function public._start_checkout(p_uid uuid, p_app uuid, p_key text) returns jsonb language plpgsql as $$
declare p public.payments; a public.applications; j public.jobs; fee int;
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
  fee := public._fee(a.amount_cents);
  insert into public.payments (job_id, application_id, customer_id, worker_id, amount_cents, fee_cents, total_cents, status, idempotency_key)
  values (j.id, a.id, p_uid, a.worker_id, a.amount_cents, fee, a.amount_cents + fee, 'pending', p_key)
  on conflict (customer_id, idempotency_key) do nothing returning * into p;
  if p.id is null then select * into p from public.payments where customer_id = p_uid and idempotency_key = p_key; end if;
  return public._payment_json(p);
end $$;

create or replace function public.start_checkout(p_app uuid, p_key text) returns jsonb
language sql security definer set search_path = public as $$ select public._start_checkout(public._uid(), p_app, p_key) $$;

/*
  Confirms a simulated payment. Atomic: the job row is locked, every rule is
  re-checked, and the booking, payout, conversation and notifications are
  created together — or nothing changes. Idempotent for repeated confirmations.
  To switch to a real provider, call the same logic from its webhook.
*/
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
  if a.status <> 'pending' or a.awaiting <> 'customer' or a.amount_cents <> p.amount_cents or a.terms_version <> j.terms_version then
    update public.payments set status = 'failed', updated_at = now() where id = p.id;
    return jsonb_build_object('bookingId', null, 'status', 'failed', 'error', 'The offer changed before payment. You have not been charged.');
  end if;
  update public.payments set status = 'succeeded', updated_at = now() where id = p.id;
  insert into public.bookings (job_id, application_id, payment_id, customer_id, worker_id, status, amount_cents, fee_cents, total_cents)
  values (j.id, a.id, p.id, j.customer_id, a.worker_id, 'confirmed', p.amount_cents, p.fee_cents, p.total_cents) returning id into b_id;
  insert into public.payouts (booking_id, worker_id, amount_cents, status) values (b_id, a.worker_id, p.amount_cents, 'pending');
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

create or replace function public.confirm_payment(p_payment uuid, p_outcome text) returns jsonb
language sql security definer set search_path = public as $$ select public._confirm_payment(public._uid(), p_payment, p_outcome) $$;

-- ───────────── Bookings ─────────────
create or replace function public.get_booking(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; j public.jobs; role text; other uuid; mine public.reviews; theirs public.reviews; po public.payouts; d public.disputes; closed boolean; addr text;
begin
  select * into b from public.bookings where id = p_id;
  if not found then perform public._err('This booking could not be found.'); end if;
  role := case when b.customer_id = u then 'customer' when b.worker_id = u then 'worker' when public._is_admin(u) then 'customer' end;
  if role is null then perform public._err('You don’t have access to this booking.'); end if;
  select * into j from public.jobs where id = b.job_id;
  other := case when role = 'customer' then b.worker_id else b.customer_id end;
  select * into mine from public.reviews where booking_id = b.id and reviewer_id = u;
  select * into theirs from public.reviews where booking_id = b.id and reviewer_id = other;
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
      'myReview', case when mine.id is null then null else jsonb_build_object('rating', mine.rating, 'body', mine.body) end,
      'theirReview', case when theirs.id is not null and theirs.published_at is not null then public._review_json(theirs) else null end,
      'theirSubmitted', theirs.id is not null,
      'windowClosed', closed));
end $$;

create or replace function public._release(b public.bookings, p_actor uuid, p_reason text) returns void language plpgsql as $$
declare title text;
begin
  update public.payouts set status = 'released', released_cents = amount_cents, updated_at = now() where booking_id = b.id and status = 'pending';
  if not found then perform public._err('This payment has already been released.'); end if;
  update public.bookings set status = 'completed', completed_at = now(), auto_release_at = null,
    review_deadline = now() + make_interval(days => (public._settings()).review_window_days) where id = b.id;
  update public.jobs set status = 'completed', updated_at = now() where id = b.job_id returning jobs.title into title;
  perform public._system_message((select id from public.conversations where booking_id = b.id), 'Job completed. ' || public._euro(b.amount_cents) || ' has been released to the worker (simulated).');
  perform public._notify(b.worker_id, 'payment_released', 'Payment released (simulated)', public._euro(b.amount_cents) || ' for “' || title || '” has been released to you.', '/booking/' || b.id);
  perform public._notify(b.customer_id, 'payment_released', 'Job complete', '“' || title || '” is complete. Payment has been released.', '/booking/' || b.id);
  perform public._notify(b.worker_id, 'review_reminder', 'Leave a review', 'How was working with ' || public._name(b.customer_id) || '?', '/review/' || b.id);
  perform public._notify(b.customer_id, 'review_reminder', 'Leave a review', 'How did ' || public._name(b.worker_id) || ' do?', '/review/' || b.id);
  perform public._audit(p_actor, 'payout_released', 'booking', b.id::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public._complete_job(p_uid uuid, p_id uuid) returns void language plpgsql as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.customer_id <> p_uid then perform public._err('Only the customer can confirm the job is complete.'); end if;
  if b.status = 'completed' then perform public._err('This job is already complete.'); end if;
  if b.status = 'disputed' then perform public._err('This booking is under dispute. Payment release is paused until it is resolved.'); end if;
  if b.status not in ('confirmed', 'completion_requested') then perform public._err('This booking can’t be completed.'); end if;
  perform public._release(b, p_uid, 'customer_confirmed');
end $$;

create or replace function public.complete_job(p_id uuid) returns void
language sql security definer set search_path = public as $$ select public._complete_job(public._uid(), p_id) $$;

create or replace function public._request_completion(p_uid uuid, p_id uuid, p_note text, p_att_url text, p_att_name text, p_att_kind text) returns void language plpgsql as $$
declare b public.bookings; conv uuid; hrs int := (public._settings()).completion_window_hours; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or b.worker_id <> p_uid then perform public._err('Only the worker can request completion.'); end if;
  if b.status = 'completion_requested' then perform public._err('You have already requested completion.'); end if;
  if b.status <> 'confirmed' then perform public._err('Completion can’t be requested for this booking.'); end if;
  update public.bookings set status = 'completion_requested', completion_requested_at = now(), auto_release_at = now() + make_interval(hours => hrs) where id = p_id;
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

create or replace function public.request_completion(p_id uuid, p_note text, p_att_url text, p_att_name text, p_att_kind text) returns void
language sql security definer set search_path = public as $$ select public._request_completion(public._uid(), p_id, p_note, p_att_url, p_att_name, p_att_kind) $$;

create or replace function public.raise_dispute(p_id uuid, p_reason text, p_description text, p_att_url text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status not in ('confirmed', 'completion_requested') then perform public._err('A dispute can’t be raised for this booking.'); end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform public._err('Please choose a reason.'); end if;
  insert into public.disputes (booking_id, raised_by, reason, description, attachment_url)
  values (p_id, u, left(trim(p_reason), 100), nullif(left(trim(coalesce(p_description, '')), 1000), ''), p_att_url);
  update public.bookings set status = 'disputed', auto_release_at = null where id = p_id; -- pauses automatic release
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
  if b.status not in ('confirmed', 'completion_requested') then perform public._err('This booking can’t be cancelled.'); end if;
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

-- ───────────── Reviews (double-blind) ─────────────
create or replace function public._publish_reviews(p_booking uuid) returns void language plpgsql as $$
declare r record; title text;
begin
  select j.title into title from public.bookings b join public.jobs j on j.id = b.job_id where b.id = p_booking;
  for r in update public.reviews set published_at = now() where booking_id = p_booking and published_at is null returning reviewer_id, reviewee_id loop
    perform public._notify(r.reviewee_id, 'review_published', 'New review', public._name(r.reviewer_id) || ' reviewed you for “' || title || '”.', '/user/' || r.reviewee_id);
  end loop;
  update public.bookings set reviews_closed_at = now() where id = p_booking;
end $$;

create or replace function public._submit_review(p_uid uuid, p_id uuid, p_rating int, p_body text) returns void language plpgsql as $$
declare b public.bookings; role text; title text;
begin
  select * into b from public.bookings where id = p_id for update;
  if not found or p_uid not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  role := case when p_uid = b.customer_id then 'customer' else 'worker' end;
  if b.status <> 'completed' then perform public._err('You can review once the job is complete.'); end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then perform public._err('Please choose a rating from 1 to 5 stars.'); end if;
  if b.reviews_closed_at is not null or (b.review_deadline is not null and b.review_deadline <= now()) then perform public._err('The review window for this job has closed.'); end if;
  if exists (select 1 from public.reviews where booking_id = p_id and reviewer_id = p_uid) then perform public._err('You have already reviewed this job.'); end if;
  select jobs.title into title from public.jobs where id = b.job_id;
  insert into public.reviews (booking_id, reviewer_id, reviewee_id, role, rating, body, job_title)
  values (p_id, p_uid, case when role = 'customer' then b.worker_id else b.customer_id end,
          case when role = 'customer' then 'customer_to_worker' else 'worker_to_customer' end,
          p_rating, nullif(left(trim(coalesce(p_body, '')), 1000), ''), title);
  if (select count(*) from public.reviews where booking_id = p_id) = 2 then perform public._publish_reviews(p_id); end if;
end $$;

create or replace function public.submit_review(p_id uuid, p_rating int, p_body text) returns void
language sql security definer set search_path = public as $$ select public._submit_review(public._uid(), p_id, p_rating, p_body) $$;

-- ───────────── Messaging ─────────────
create or replace function public._conv_json(p_uid uuid, c public.conversations) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', c.id, 'bookingId', b.id, 'jobId', j.id, 'jobTitle', j.title,
    'other', public._person(case when c.customer_id = p_uid then c.worker_id else c.customer_id end),
    'lastMessage', (select coalesce(m.body, case when m.attachment_type = 'image' then '📷 Photo' else '📎 Attachment' end) from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
    'lastMessageAt', coalesce((select max(created_at) from public.messages m where m.conversation_id = c.id), c.last_message_at),
    'unreadCount', (select count(*) from public.messages m where m.conversation_id = c.id and m.sender_id is not null and m.sender_id <> p_uid and m.read_at is null),
    'locked', b.status = 'cancelled')
  from public.bookings b join public.jobs j on j.id = b.job_id where b.id = c.booking_id $$;

create or replace function public.list_conversations() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return coalesce((select jsonb_agg(public._conv_json(u, c) order by coalesce(c.last_message_at, c.created_at) desc)
                   from public.conversations c where u in (c.customer_id, c.worker_id)), '[]');
end $$;

create or replace function public.get_conversation(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid(); c public.conversations;
begin
  select * into c from public.conversations where id = p_id;
  if not found or u not in (c.customer_id, c.worker_id) then perform public._err('Conversation not found.'); end if;
  return jsonb_build_object('conversation', public._conv_json(u, c), 'messages', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'conversationId', m.conversation_id, 'senderId', m.sender_id, 'kind', m.kind, 'body', m.body,
      'attachmentUrl', m.attachment_url, 'attachmentName', m.attachment_name, 'attachmentType', m.attachment_type,
      'createdAt', m.created_at, 'readAt', m.read_at) order by m.created_at)
    from public.messages m where m.conversation_id = p_id), '[]'));
end $$;

create or replace function public._send_message(p_uid uuid, p_conv uuid, p_body text, p_att_url text, p_att_name text, p_att_type text) returns void language plpgsql as $$
declare c public.conversations; b public.bookings; body text := nullif(trim(coalesce(p_body, '')), ''); other uuid; title text; preview text; n_id uuid;
begin
  select * into c from public.conversations where id = p_conv;
  if not found or p_uid not in (c.customer_id, c.worker_id) then perform public._err('Conversation not found.'); end if;
  select * into b from public.bookings where id = c.booking_id;
  if b.status = 'cancelled' then perform public._err('This booking was cancelled, so messaging is closed.'); end if;
  if body is null and p_att_url is null then perform public._err('Type a message first.'); end if;
  if char_length(body) > 2000 then perform public._err('Messages can be up to 2,000 characters.'); end if;
  if (select count(*) from public.messages where sender_id = p_uid and created_at > now() - interval '10 seconds') >= 15 then
    perform public._err('You are sending messages very quickly. Please slow down.');
  end if;
  insert into public.messages (conversation_id, sender_id, kind, body, attachment_url, attachment_name, attachment_type)
  values (p_conv, p_uid, 'text', body, p_att_url, left(p_att_name, 200), case when p_att_type in ('image', 'file') then p_att_type end);
  update public.conversations set last_message_at = clock_timestamp() where id = p_conv;
  other := case when c.customer_id = p_uid then c.worker_id else c.customer_id end;
  select jobs.title into title from public.jobs where id = b.job_id;
  preview := left(public._name(p_uid) || ': ' || coalesce(body, 'sent an attachment'), 140);
  -- One unread notification per conversation.
  select id into n_id from public.notifications where user_id = other and type = 'message_new' and link = '/chat/' || p_conv and read_at is null limit 1;
  if n_id is not null then
    update public.notifications set body = preview, created_at = clock_timestamp() where id = n_id;
  else
    perform public._notify(other, 'message_new', 'Message about “' || title || '”', preview, '/chat/' || p_conv);
  end if;
end $$;

create or replace function public.send_message(p_conv uuid, p_body text, p_att_url text, p_att_name text, p_att_type text) returns void
language sql security definer set search_path = public as $$ select public._send_message(public._uid(), p_conv, p_body, p_att_url, p_att_name, p_att_type) $$;

create or replace function public.mark_conversation_read(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if not exists (select 1 from public.conversations where id = p_id and u in (customer_id, worker_id)) then perform public._err('Conversation not found.'); end if;
  update public.messages set read_at = now() where conversation_id = p_id and sender_id is not null and sender_id <> u and read_at is null;
  update public.notifications set read_at = now() where user_id = u and link = '/chat/' || p_id and read_at is null;
end $$;

-- ───────────── Notifications ─────────────
create or replace function public.list_notifications() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'userId', user_id, 'type', type, 'title', title, 'body', body, 'link', link, 'readAt', read_at, 'createdAt', created_at) order by created_at desc), '[]')
  from (select * from public.notifications where user_id = public._uid() order by created_at desc limit 100) n $$;

create or replace function public.mark_notification_read(p_id uuid) returns void language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where id = p_id and user_id = public._uid() and read_at is null $$;

create or replace function public.mark_all_notifications_read() returns void language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where user_id = public._uid() and read_at is null $$;

create or replace function public.unread_counts() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  return jsonb_build_object(
    'notifications', (select count(*) from public.notifications where user_id = u and read_at is null),
    'messages', (select count(*) from public.messages m join public.conversations c on c.id = m.conversation_id
                 where u in (c.customer_id, c.worker_id) and m.sender_id is not null and m.sender_id <> u and m.read_at is null));
end $$;

-- ───────────── Safety ─────────────
create or replace function public.report(p_type text, p_target uuid, p_reason text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if char_length(trim(coalesce(p_reason, ''))) < 3 then perform public._err('Please tell us briefly what is wrong.'); end if;
  if (select count(*) from public.reports where reporter_id = u and created_at > now() - interval '1 hour') >= 10 then
    perform public._err('You have sent a lot of reports recently. Please try again later.');
  end if;
  insert into public.reports (reporter_id, target_type, target_id, reason) values (u, p_type, p_target, left(trim(p_reason), 500));
end $$;

create or replace function public.block_user(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid();
begin
  if u = p_user then perform public._err('You can’t block yourself.'); end if;
  insert into public.blocks (blocker_id, blocked_id) values (u, p_user) on conflict do nothing;
end $$;

-- ───────────── Timers (run by pg_cron every minute, and on app activity) ─────────────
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
  return n;
end $$;

create or replace function public.tick() returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._uid();
  perform public.run_due_tasks();
end $$;

create or replace function public.dev_advance_completion(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings;
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  select * into b from public.bookings where id = p_id;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status <> 'completion_requested' or b.auto_release_at is null then perform public._err('There is no completion countdown running for this booking.'); end if;
  update public.bookings set auto_release_at = now() - interval '1 second' where id = p_id;
  perform public._audit(u, 'dev_advance_completion', 'booking', p_id::text);
  perform public.run_due_tasks();
end $$;

create or replace function public.dev_advance_reviews(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); b public.bookings;
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  select * into b from public.bookings where id = p_id;
  if not found or u not in (b.customer_id, b.worker_id) then perform public._err('You don’t have access to this booking.'); end if;
  if b.status <> 'completed' or b.reviews_closed_at is not null then perform public._err('There is no open review window for this booking.'); end if;
  update public.bookings set review_deadline = now() - interval '1 second' where id = p_id;
  perform public._audit(u, 'dev_advance_reviews', 'booking', p_id::text);
  perform public.run_due_tasks();
end $$;

-- ───────────── Demo system (scoped to the caller) ─────────────
create or replace function public.demo_profiles() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(public._profile_json(p, null)), '[]') from public.profiles p where p.is_demo $$;

create or replace function public.demo_seed_jobs(p_seeds jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); s jsonb; j public.jobs; ids jsonb := '[]';
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  if public._is_demo(u) then perform public._err('Not allowed.'); end if;
  if jsonb_array_length(p_seeds) > 3 then perform public._err('You can generate up to three demo jobs at a time.'); end if;
  if (select count(*) from public.jobs where is_demo and demo_owner = u and status = 'open') + jsonb_array_length(p_seeds) > 12 then
    perform public._err('You already have plenty of open demo jobs. Reset your demo data first.');
  end if;
  for s in select * from jsonb_array_elements(p_seeds) loop
    if not public._is_demo((s->>'customerId')::uuid) then perform public._err('Demo jobs must belong to a demo customer.'); end if;
    j := null;
    j.id := gen_random_uuid(); j.customer_id := (s->>'customerId')::uuid; j.title := left(s->>'title', 80); j.category_id := s->>'categoryId';
    j.description := left(s->>'description', 2000); j.mode := s->>'mode';
    j.locality := case when s->>'mode' = 'remote' then null else s->>'locality' end;
    j.schedule_type := s->>'scheduleType'; j.scheduled_at := nullif(s->>'scheduledAt', '')::timestamptz; j.deadline := nullif(s->>'deadline', '')::timestamptz;
    j.duration_minutes := (s->>'durationMinutes')::int; j.price_cents := (s->>'priceCents')::int; j.pricing := s->>'pricing';
    perform public._validate_listing(j, coalesce(s->>'address', 'remote'));
    insert into public.jobs (id, customer_id, title, category_id, description, mode, locality, schedule_type, scheduled_at, deadline,
      duration_minutes, price_cents, pricing, status, draft_step, is_demo, demo_owner, published_at)
    values (j.id, j.customer_id, j.title, j.category_id, j.description, j.mode, j.locality, j.schedule_type, j.scheduled_at, j.deadline,
      j.duration_minutes, j.price_cents, j.pricing, 'open', 5, true, u, now());
    insert into public.job_private (job_id, address) values (j.id, case when j.mode = 'remote' then null else left(s->>'address', 200) end);
    ids := ids || to_jsonb(j.id);
  end loop;
  update public.profiles set demo_seeded_at = now() where id = u;
  return ids;
end $$;

create or replace function public.demo_request_applicants(p_job uuid) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); j public.jobs; available int; existing int;
begin
  if not (public._settings()).beta_tools_enabled then perform public._err('Beta tools are turned off.'); end if;
  select * into j from public.jobs where id = p_job for update;
  if not found or j.customer_id <> u then perform public._err('You can only request demo applicants for your own jobs.'); end if;
  if j.status <> 'open' then perform public._err('Demo applicants can only apply to open jobs.'); end if;
  select count(*) into available from public.profiles p where p.is_demo and not exists (select 1 from public.applications a where a.job_id = p_job and a.worker_id = p.id);
  if available = 0 then perform public._err('Every demo worker has already applied for this job.'); end if;
  select count(*) into existing from public.applications a join public.profiles p on p.id = a.worker_id where a.job_id = p_job and p.is_demo;
  update public.jobs set demo_applicants_wanted = existing + least(3, available), demo_requested_at = now() where id = p_job;
end $$;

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
      where (b.customer_id = u and public._is_demo(b.worker_id)) or (b.worker_id = u and public._is_demo(b.customer_id))) x), '[]'));
end $$;

/*
  Lets the caller drive a demo user — only inside the caller's own interactions
  (their own jobs, or demo jobs generated for them), and only through the same
  internal functions real users go through.
*/
create or replace function public.demo_act(p_actor uuid, p_action jsonb) returns uuid language plpgsql security definer set search_path = public as $$
declare u uuid := public._uid(); t text := p_action->>'type'; a public.applications; j public.jobs; b public.bookings; c public.conversations; pay jsonb; res jsonb; existing int;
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
    when 'request_completion' then perform public._request_completion(p_actor, b.id, p_action->>'note', null, null, null);
    when 'complete' then perform public._complete_job(p_actor, b.id);
    when 'review' then perform public._submit_review(p_actor, b.id, (p_action->>'rating')::int, p_action->>'body');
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
    or link in (select '/chat/' || c.id from public.conversations c where c.booking_id in (select id from _demo_bookings))
    or link in (select '/application/' || id from _demo_apps)
    or link in (select '/job/' || id from public.jobs where is_demo and demo_owner = u)
    or link in (select '/manage/' || id from public.jobs where customer_id = u)
       and type in ('application_new', 'offer_new'));
  delete from public.bookings where id in (select id from _demo_bookings);           -- cascades payouts, conversations, messages, reviews, disputes
  delete from public.payments where application_id in (select id from _demo_apps);
  delete from public.applications where id in (select id from _demo_apps);           -- cascades offers
  delete from public.jobs where is_demo and demo_owner = u;
  update public.jobs set demo_applicants_wanted = 0 where customer_id = u;
  update public.profiles set demo_seeded_at = null where id = u;
  perform public._audit(u, 'demo_reset', 'profile', u::text);
end $$;

-- ───────────── Founder admin ─────────────
create or replace function public._require_admin() returns uuid language plpgsql stable as $$
declare u uuid := public._uid();
begin
  if not public._is_admin(u) then perform public._err('Only the founder account can do this.'); end if;
  return u;
end $$;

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
        'targetId', r.target_id, 'reason', r.reason, 'createdAt', r.created_at) order by r.created_at desc) from public.reports r), '[]'),
    'demoCounts', jsonb_build_object(
      'demoJobs', (select count(*) from public.jobs where is_demo),
      'demoApplications', (select count(*) from public.applications a join public.profiles p on p.id = a.worker_id where p.is_demo),
      'demoBookings', (select count(*) from public.bookings b where public._is_demo(b.worker_id) or public._is_demo(b.customer_id))),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'icon', icon, 'enabled', enabled, 'sortOrder', sort_order) order by sort_order) from public.categories), '[]'),
    'settings', public.get_settings());
end $$;

create or replace function public.admin_resolve_dispute(p_id uuid, p_outcome text, p_worker_cents int, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin(); d public.disputes; b public.bookings; po public.payouts; title text; label text;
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

create or replace function public.admin_set_job_disabled(p_job uuid, p_disabled boolean) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin(); j public.jobs;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found then perform public._err('This job could not be found.'); end if;
  if p_disabled then
    if j.status <> 'open' then perform public._err('Only open listings can be removed.'); end if;
    update public.jobs set status = 'disabled', updated_at = now() where id = p_job;
    update public.applications set status = 'unsuccessful', awaiting = null, updated_at = now() where job_id = p_job and status in ('pending', 'countered');
    perform public._notify(j.customer_id, 'system', 'Listing removed', '“' || j.title || '” was removed by Odd Job for breaching the beta guidelines.', '/job/' || p_job);
  else
    if j.status <> 'disabled' then perform public._err('This listing is not removed.'); end if;
    update public.jobs set status = 'open', terms_version = terms_version + 1, updated_at = now() where id = p_job;
  end if;
  insert into public.admin_actions (admin_id, action, target) values (u, case when p_disabled then 'disable_job' else 'enable_job' end, p_job::text);
end $$;

create or replace function public.admin_update_settings(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin();
begin
  update public.platform_settings set
    booking_fee_bps = coalesce((p->>'bookingFeeBps')::int, booking_fee_bps),
    min_booking_fee_cents = coalesce((p->>'minBookingFeeCents')::int, min_booking_fee_cents),
    worker_commission_bps = coalesce((p->>'workerCommissionBps')::int, worker_commission_bps),
    min_job_cents = coalesce((p->>'minJobCents')::int, min_job_cents),
    beta_tools_enabled = coalesce((p->>'betaToolsEnabled')::boolean, beta_tools_enabled),
    updated_at = now()
  where id = 1;
  insert into public.admin_actions (admin_id, action, target, details) values (u, 'update_settings', 'platform', p);
exception when check_violation then
  perform public._err('Those fee settings are out of range.');
end $$;

create or replace function public.admin_set_category(p jsonb) returns void language plpgsql security definer set search_path = public as $$
declare u uuid := public._require_admin();
begin
  if coalesce(p->>'id', '') !~ '^[a-z0-9_-]{2,30}$' then perform public._err('Category id must be lowercase letters, numbers or dashes.'); end if;
  if char_length(trim(coalesce(p->>'name', ''))) < 2 then perform public._err('Please enter a category name.'); end if;
  insert into public.categories (id, name, icon, enabled, sort_order)
  values (p->>'id', trim(p->>'name'), coalesce(p->>'icon', 'ellipsis-horizontal-circle-outline'), coalesce((p->>'enabled')::boolean, true), coalesce((p->>'sortOrder')::int, 100))
  on conflict (id) do update set name = excluded.name, icon = excluded.icon, enabled = excluded.enabled, sort_order = excluded.sort_order;
  insert into public.admin_actions (admin_id, action, target, details) values (u, 'save_category', p->>'id', p);
end $$;

-- ───────────── Permissions ─────────────
-- Lock everything down, then open only the public API to signed-in users.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.get_settings(), public.list_categories()
to anon, authenticated;

grant execute on function
  public.get_my_profile(), public.get_profile_details(uuid), public.update_profile(jsonb),
  public.add_qualification(text, text, int), public.remove_qualification(uuid),
  public.add_portfolio_item(text, text, text), public.remove_portfolio_item(uuid), public.request_account_deletion(),
  public.list_marketplace(), public.get_job(uuid), public.save_draft(jsonb), public.get_draft(uuid), public.list_drafts(),
  public.delete_draft(uuid), public.publish_draft(uuid), public.edit_job(uuid, jsonb), public.withdraw_job(uuid),
  public.list_hiring(), public.list_working(),
  public.apply_to_job(uuid, int, text, int), public.withdraw_application(uuid), public.list_applicants(uuid), public.get_application(uuid),
  public.make_offer(uuid, int, text), public.accept_counteroffer(uuid), public.decline_counteroffer(uuid), public.decline_application(uuid),
  public.start_checkout(uuid, text), public.confirm_payment(uuid, text),
  public.get_booking(uuid), public.complete_job(uuid), public.request_completion(uuid, text, text, text, text),
  public.raise_dispute(uuid, text, text, text), public.cancel_booking(uuid, text), public.submit_review(uuid, int, text),
  public.list_conversations(), public.get_conversation(uuid), public.send_message(uuid, text, text, text, text), public.mark_conversation_read(uuid),
  public.list_notifications(), public.mark_notification_read(uuid), public.mark_all_notifications_read(), public.unread_counts(),
  public.report(text, uuid, text), public.block_user(uuid), public.tick(),
  public.dev_advance_completion(uuid), public.dev_advance_reviews(uuid),
  public.demo_profiles(), public.demo_seed_jobs(jsonb), public.demo_request_applicants(uuid), public.demo_state(),
  public.demo_act(uuid, jsonb), public.demo_reset(),
  public.admin_overview(), public.admin_resolve_dispute(uuid, text, int, text), public.admin_set_job_disabled(uuid, boolean),
  public.admin_update_settings(jsonb), public.admin_set_category(jsonb)
to authenticated;

-- Helper functions used inside RLS policies must stay callable by the policy owner only (they are not exposed).
