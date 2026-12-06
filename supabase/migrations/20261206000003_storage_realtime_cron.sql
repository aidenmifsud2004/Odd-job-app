-- ════════════════════════════════════════════════════════════════════
-- Odd Job — file storage, realtime and scheduled tasks.
-- Each block is tolerant: if a feature is unavailable it is skipped
-- with a notice instead of failing the whole setup.
-- ════════════════════════════════════════════════════════════════════

-- ───────────── Storage ─────────────
-- Attachment links are stored as 'private-media/<path>'; the app turns them into short-lived signed URLs.
create or replace function public.can_read_private_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.messages m join public.conversations c on c.id = m.conversation_id
    where m.attachment_url = 'private-media/' || p_name and auth.uid() in (c.customer_id, c.worker_id))
  or exists (
    select 1 from public.disputes d join public.bookings b on b.id = d.booking_id
    where d.attachment_url = 'private-media/' || p_name and auth.uid() in (b.customer_id, b.worker_id))
  or public._is_admin(auth.uid()) $$;
grant execute on function public.can_read_private_file(text) to authenticated;

-- public-media: profile photos, portfolio and job photos (visible to all testers).
-- private-media: chat attachments, deliverables and dispute evidence (signed links only).
-- Files are stored under "<user id>/..." and users can only upload into their own folder.
-- Each statement is attempted separately so one unavailable feature never stops the setup.
do $$
declare
  stmts text[] := array[
    $p$ insert into storage.buckets (id, name, public, file_size_limit)
        values ('public-media', 'public-media', true, 10485760), ('private-media', 'private-media', false, 10485760)
        on conflict (id) do nothing $p$,
    $p$ drop policy if exists "upload own public media" on storage.objects $p$,
    $p$ create policy "upload own public media" on storage.objects for insert to authenticated
        with check (bucket_id = 'public-media' and (storage.foldername(name))[1] = auth.uid()::text) $p$,
    $p$ drop policy if exists "upload own private media" on storage.objects $p$,
    $p$ create policy "upload own private media" on storage.objects for insert to authenticated
        with check (bucket_id = 'private-media' and (storage.foldername(name))[1] = auth.uid()::text) $p$,
    $p$ drop policy if exists "read own private media" on storage.objects $p$,
    $p$ create policy "read own private media" on storage.objects for select to authenticated
        using (bucket_id = 'private-media' and (storage.foldername(name))[1] = auth.uid()::text) $p$,
    -- Booking participants may read each other's attachments in their shared conversation or dispute.
    $p$ drop policy if exists "read shared private media" on storage.objects $p$,
    $p$ create policy "read shared private media" on storage.objects for select to authenticated
        using (bucket_id = 'private-media' and public.can_read_private_file(name)) $p$
  ];
  s text;
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'storage schema not found — skipping buckets';
    return;
  end if;
  foreach s in array stmts loop
    begin
      execute s;
    exception when others then
      raise warning 'Storage setup step skipped (%): %', sqlerrm, left(s, 80);
    end;
  end loop;
end $$;

-- ───────────── Realtime ─────────────
-- The app listens for new notifications and messages (RLS limits each user to their own).
do $$
begin
  alter publication supabase_realtime add table public.notifications, public.messages, public.conversations;
exception when undefined_object then
  raise notice 'supabase_realtime publication not found — the app falls back to polling';
when duplicate_object then null;
end $$;

-- ───────────── Scheduled tasks ─────────────
-- Every minute: 48-hour automatic payment release, reminders, review windows.
-- (The app also triggers this whenever it is open, so it still works without pg_cron.)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('oddjob-due-tasks', '* * * * *', 'select public.run_due_tasks()');
exception when others then
  raise notice 'pg_cron not available (%) — timers run when testers use the app', sqlerrm;
end $$;
