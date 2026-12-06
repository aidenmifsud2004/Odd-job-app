-- ════════════════════════════════════════════════════════════════════
-- Odd Job — job pictures and the Explore "new demo jobs" refresh.
-- Safe to run more than once (only replaces functions).
--
-- 1. Job summaries now include coverPhotoUrl (the first job photo), so
--    job cards can show a small picture.
-- 2. demo_seed_jobs accepts up to 3 bundled demo photos per job
--    ('demo://stock/<name>' only) and, when the caller already has 12 open
--    demo jobs, retires their oldest open demo jobs that nobody has applied
--    to. Jobs with applications or bookings are never touched.
-- Mirrors LocalEngine.jobSummary / LocalEngine.demoSeedJobs.
-- ════════════════════════════════════════════════════════════════════

create or replace function public._job_json(j public.jobs) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', j.id, 'title', j.title, 'categoryId', coalesce(j.category_id, 'other'), 'description', j.description,
    'priceCents', coalesce(j.price_cents, 0), 'pricing', coalesce(j.pricing, 'fixed'),
    'durationMinutes', coalesce(j.duration_minutes, 0), 'mode', coalesce(j.mode, 'in_person'),
    'locality', case when j.mode = 'remote' then null else j.locality end,
    'scheduleType', coalesce(j.schedule_type, 'flexible'), 'scheduledAt', j.scheduled_at, 'deadline', j.deadline,
    'status', j.status, 'isDemo', j.is_demo, 'customerId', j.customer_id,
    'publishedAt', j.published_at, 'createdAt', j.created_at,
    'coverPhotoUrl', (select p.url from public.job_photos p where p.job_id = j.id order by p.position limit 1)) $$;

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
    perform public._validate_listing(j, coalesce(s->>'address', 'remote'));
    insert into public.jobs (id, customer_id, title, category_id, description, mode, locality, schedule_type, scheduled_at, deadline,
      duration_minutes, price_cents, pricing, status, draft_step, is_demo, demo_owner, published_at)
    values (j.id, j.customer_id, j.title, j.category_id, j.description, j.mode, j.locality, j.schedule_type, j.scheduled_at, j.deadline,
      j.duration_minutes, j.price_cents, j.pricing, 'open', 5, true, u, now());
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
