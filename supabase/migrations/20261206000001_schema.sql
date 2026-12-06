-- ════════════════════════════════════════════════════════════════════
-- Odd Job — schema (tables, constraints, indexes, row level security)
-- All money is stored in integer cents. All times are timestamptz.
-- The app never writes to tables directly: every change goes through the
-- SECURITY DEFINER functions in the next migration, which enforce the
-- business rules. RLS denies direct access by default.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ───────────── Reference data ─────────────
create table public.platform_settings (
  id int primary key default 1 check (id = 1),
  booking_fee_bps int not null default 800 check (booking_fee_bps between 0 and 3000),
  min_booking_fee_cents int not null default 250 check (min_booking_fee_cents between 0 and 5000),
  worker_commission_bps int not null default 0 check (worker_commission_bps between 0 and 3000),
  min_job_cents int not null default 1000 check (min_job_cents >= 100),
  max_job_cents int not null default 1000000,
  completion_window_hours int not null default 48 check (completion_window_hours > 0),
  review_window_days int not null default 7 check (review_window_days > 0),
  beta_tools_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);

create table public.categories (
  id text primary key check (id ~ '^[a-z0-9_-]{2,30}$'),
  name text not null,
  icon text not null default 'ellipsis-horizontal-circle-outline',
  enabled boolean not null default true,
  sort_order int not null default 100
);
insert into public.categories (id, name, icon, sort_order) values
  ('moving', 'Moving and lifting', 'cube-outline', 1),
  ('assembly', 'Furniture assembly', 'construct-outline', 2),
  ('errands', 'Everyday errands', 'bag-handle-outline', 3),
  ('events', 'Events', 'sparkles-outline', 4),
  ('technology', 'Technology', 'hardware-chip-outline', 5),
  ('photography', 'Photography', 'camera-outline', 6),
  ('creative', 'Creative work', 'color-palette-outline', 7),
  ('digital', 'Digital assistance', 'laptop-outline', 8),
  ('organisation', 'Organisation', 'file-tray-stacked-outline', 9),
  ('gaming', 'Gaming and hobbies', 'game-controller-outline', 10),
  ('gardening', 'Gardening', 'leaf-outline', 11),
  ('other', 'Other', 'ellipsis-horizontal-circle-outline', 12);

-- ───────────── People ─────────────
-- Real users: id = auth.users.id. Demo (fictional) users: is_demo = true, no auth account.
create table public.profiles (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 60),
  avatar_url text,
  bio text not null default '' check (char_length(bio) <= 500),
  locality text,
  skills text[] not null default '{}',
  business_name text,
  business_info text,
  is_demo boolean not null default false,
  is_admin boolean not null default false,
  seed_completed_jobs int not null default 0,
  demo_seeded_at timestamptz,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now()
);

-- Private profile fields (owner only).
create table public.profile_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  phone text
);

create table public.qualifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 100),
  issuer text,
  year int check (year between 1950 and 2100),
  created_at timestamptz not null default now()
);
create index on public.qualifications(user_id);

create table public.portfolio_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  photo_url text not null,
  title text not null check (char_length(title) between 2 and 80),
  description text,
  created_at timestamptz not null default now()
);
create index on public.portfolio_items(user_id);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ───────────── Jobs ─────────────
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default '',
  category_id text references public.categories(id),
  description text not null default '',
  mode text check (mode in ('in_person', 'remote')),
  locality text,
  schedule_type text check (schedule_type in ('asap', 'scheduled', 'flexible')),
  scheduled_at timestamptz,
  deadline timestamptz,
  duration_minutes int check (duration_minutes is null or duration_minutes between 1 and 10080),
  price_cents int check (price_cents is null or price_cents >= 0),
  pricing text check (pricing in ('fixed', 'negotiable')),
  status text not null default 'draft' check (status in ('draft', 'open', 'booked', 'completed', 'cancelled', 'withdrawn', 'disabled')),
  terms_version int not null default 1,
  draft_step int not null default 1 check (draft_step between 1 and 5),
  is_demo boolean not null default false,
  demo_owner uuid references public.profiles(id) on delete cascade,
  demo_applicants_wanted int not null default 0,
  demo_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  -- A published job must be complete; a remote job never has a locality.
  constraint published_complete check (
    status = 'draft' or (
      published_at is not null and category_id is not null and mode is not null and schedule_type is not null
      and duration_minutes is not null and price_cents is not null and pricing is not null
      and (mode = 'remote' or locality is not null)
    )
  ),
  constraint remote_no_locality check (mode is distinct from 'remote' or locality is null),
  constraint demo_scoped check (not is_demo or demo_owner is not null)
);
create index jobs_open_idx on public.jobs(status, published_at desc) where status = 'open';
create index on public.jobs(customer_id);
create index on public.jobs(demo_owner) where is_demo;

-- Exact address: separate table so it can never leak with a job listing.
create table public.job_private (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  address text
);

create table public.job_photos (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  url text not null,
  position int not null default 0
);
create index on public.job_photos(job_id);

-- ───────────── Applications & offers ─────────────
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'countered', 'declined', 'withdrawn', 'selected', 'unsuccessful', 'outdated')),
  amount_cents int not null check (amount_cents > 0),
  awaiting text check (awaiting in ('customer', 'worker')),
  message text check (char_length(message) <= 300),
  is_alternative_offer boolean not null default false,
  terms_version int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint awaiting_consistent check ((status in ('pending', 'countered')) = (awaiting is not null))
);
-- No duplicate active applications.
create unique index applications_one_active on public.applications(job_id, worker_id) where status in ('pending', 'countered', 'selected');
-- At most one selected applicant per (single-worker) job.
create unique index applications_one_selected on public.applications(job_id) where status = 'selected';
create index on public.applications(worker_id);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  by_role text not null check (by_role in ('worker', 'customer')),
  amount_cents int not null check (amount_cents > 0),
  message text,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.offers(application_id);

-- ───────────── Simulated payments ─────────────
-- Provider-agnostic: 'simulated' today; a licensed provider (e.g. Stripe Connect) later.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents int not null check (amount_cents > 0),
  fee_cents int not null check (fee_cents >= 0),
  total_cents int not null,
  status text not null check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  provider text not null default 'simulated',
  provider_ref text,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint total_ok check (total_cents = amount_cents + fee_cents),
  unique (customer_id, idempotency_key)
);
create index on public.payments(job_id);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  application_id uuid not null unique references public.applications(id) on delete cascade,
  payment_id uuid not null unique references public.payments(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('confirmed', 'completion_requested', 'disputed', 'completed', 'cancelled')),
  amount_cents int not null,
  fee_cents int not null,
  total_cents int not null,
  completion_requested_at timestamptz,
  auto_release_at timestamptz,
  reminder_sent_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  cancelled_by uuid,
  review_deadline timestamptz,
  reviews_closed_at timestamptz,
  created_at timestamptz not null default now(),
  -- Paused while disputed: auto release only exists while completion is requested.
  constraint auto_release_only_when_requested check (auto_release_at is null or status = 'completion_requested')
);
-- Never two live bookings for the same job.
create unique index bookings_one_per_job on public.bookings(job_id) where status <> 'cancelled';
create index on public.bookings(customer_id);
create index on public.bookings(worker_id);
create index bookings_due_idx on public.bookings(auto_release_at) where status = 'completion_requested';

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents int not null,
  status text not null check (status in ('pending', 'released', 'refunded', 'split')),
  released_cents int not null default 0,
  refunded_cents int not null default 0,
  updated_at timestamptz not null default now(),
  -- Funds can never be paid out and refunded beyond the amount held.
  constraint no_double_payment check (released_cents >= 0 and refunded_cents >= 0 and released_cents + refunded_cents <= amount_cents)
);

-- ───────────── Messaging ─────────────
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null unique references public.bookings(id) on delete cascade,
  customer_id uuid not null references public.profiles(id) on delete cascade,
  worker_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);
create index on public.conversations(customer_id);
create index on public.conversations(worker_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null, -- null = system message
  kind text not null default 'text' check (kind in ('text', 'system', 'deliverable')),
  body text check (char_length(body) <= 2000),
  attachment_url text,
  attachment_name text,
  attachment_type text check (attachment_type in ('image', 'file')),
  created_at timestamptz not null default clock_timestamp(),
  read_at timestamptz
);
create index on public.messages(conversation_id, created_at);

-- ───────────── Reviews ─────────────
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete cascade, -- null only for seeded demo history
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewee_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('customer_to_worker', 'worker_to_customer')),
  rating int not null check (rating between 1 and 5),
  body text check (char_length(body) <= 1000),
  job_title text not null,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  unique (booking_id, reviewer_id)
);
create index on public.reviews(reviewee_id) where published_at is not null;

-- ───────────── Notifications, disputes, reports, audit ─────────────
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index on public.notifications(user_id, created_at desc);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  raised_by uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  description text,
  attachment_url text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text check (resolution in ('refund', 'release', 'settlement')),
  settlement_worker_cents int,
  resolution_note text,
  resolved_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index disputes_one_open on public.disputes(booking_id) where status = 'open';

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('user', 'job', 'message')),
  target_id uuid not null,
  reason text not null,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid not null references public.profiles(id),
  action text not null,
  target text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ───────────── Row level security ─────────────
-- Enabled everywhere. Only a few read policies are needed (for realtime);
-- everything else is accessed through validated functions.
alter table public.platform_settings enable row level security;
alter table public.categories enable row level security;
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.qualifications enable row level security;
alter table public.portfolio_items enable row level security;
alter table public.blocks enable row level security;
alter table public.jobs enable row level security;
alter table public.job_private enable row level security;
alter table public.job_photos enable row level security;
alter table public.applications enable row level security;
alter table public.offers enable row level security;
alter table public.payments enable row level security;
alter table public.bookings enable row level security;
alter table public.payouts enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.reviews enable row level security;
alter table public.notifications enable row level security;
alter table public.disputes enable row level security;
alter table public.reports enable row level security;
alter table public.audit_log enable row level security;
alter table public.admin_actions enable row level security;

create policy "categories are readable" on public.categories for select to authenticated, anon using (true);
create policy "settings are readable" on public.platform_settings for select to authenticated, anon using (true);
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "own conversations" on public.conversations for select to authenticated using (auth.uid() in (customer_id, worker_id));
create policy "messages in own conversations" on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id and auth.uid() in (c.customer_id, c.worker_id)));
create policy "own private profile" on public.profile_private for select to authenticated using (id = auth.uid());

-- No insert/update/delete policies at all: writes only happen inside the functions.
revoke insert, update, delete on all tables in schema public from anon, authenticated;

-- ───────────── New users get a profile ─────────────
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)));
  insert into public.profile_private (id) values (new.id);
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
