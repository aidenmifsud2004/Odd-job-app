-- End-to-end checks of the server-side rules. Run by scripts/test-db.sh.
\set ON_ERROR_STOP on
\set QUIET on
create schema t;
grant usage on schema t to authenticated;
create table t.results (n serial, ok boolean, label text);
grant all on t.results to authenticated; grant usage on sequence t.results_n_seq to authenticated;
create table t.vars (k text primary key, v text);
grant all on t.vars to authenticated;

create function t.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  insert into t.results (ok, label) values (coalesce(cond, false), label);
  if not coalesce(cond, false) then raise warning 'FAIL: %', label; end if;
end $$;
-- Runs a statement that must fail with an error message containing `expect`.
create function t.fails(stmt text, expect text, label text) returns void language plpgsql as $$
begin
  execute stmt;
  perform t.ok(false, label || ' (no error raised)');
exception when others then
  perform t.ok(position(lower(expect) in lower(sqlerrm)) > 0, label || case when position(lower(expect) in lower(sqlerrm)) > 0 then '' else ' — got: ' || sqlerrm end);
end $$;
create function t.as_user(u uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', u::text, false) $$;
create function t.set(k text, v text) returns void language sql as $$ insert into t.vars values (k, v) on conflict (k) do update set v = excluded.v $$;
create function t.get(k text) returns uuid language sql as $$ select v::uuid from t.vars where k = $1 $$;
grant execute on all functions in schema t to authenticated;

-- Three testers sign up (the trigger creates their profiles).
insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-00000000000a', 'anna@example.com', '{"name":"Anna"}'),
  ('b0000000-0000-4000-8000-00000000000b', 'ben@example.com', '{"name":"Ben"}'),
  ('c0000000-0000-4000-8000-00000000000c', 'cara@example.com', '{"name":"Cara"}');
select t.ok((select count(*) from public.profiles where not is_demo) = 3, 'sign-up creates a profile for each tester');
select t.ok((select count(*) from public.profiles where is_demo) = 10, 'seed creates 10 fictional demo people');

set role authenticated;

-- ── Unauthenticated callers are refused
select t.as_user(null);
select set_config('request.jwt.claim.sub', '', false);
select t.fails('select public.list_marketplace()', 'log in', 'anonymous caller is refused');

-- ── Anna posts a negotiable job
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(public.get_my_profile()->>'name' = 'Anna', 'profile name comes from sign-up');
select t.fails($$select public.publish_draft(public.save_draft('{"title":"Hi","step":1}'))$$, 'title', 'incomplete draft cannot be published');
select t.set('draft', public.save_draft(jsonb_build_object(
  'title', 'Assemble a wardrobe', 'categoryId', 'assembly', 'description', 'Two-door wardrobe, all parts and instructions included.',
  'mode', 'in_person', 'locality', 'Sliema', 'address', '12, Test Street, Sliema', 'scheduleType', 'asap',
  'durationMinutes', 120, 'priceCents', 900, 'pricing', 'negotiable', 'step', 5))::text);
select t.fails($$select public.publish_draft(t.get('draft'))$$, 'minimum payment is €10.00', 'jobs under €10 are rejected');
select public.save_draft(jsonb_build_object('id', t.get('draft'),
  'title', 'Assemble a wardrobe', 'categoryId', 'assembly', 'description', 'Two-door wardrobe, all parts and instructions included.',
  'mode', 'in_person', 'locality', 'Sliema', 'address', '12, Test Street, Sliema', 'scheduleType', 'asap',
  'durationMinutes', 120, 'priceCents', 4000, 'pricing', 'negotiable', 'step', 5));
select t.set('job1', public.publish_draft(t.get('draft'))::text);
select t.ok(public.get_job(t.get('job1'))->>'address' = '12, Test Street, Sliema', 'owner sees the address');
select t.fails($$select public.apply_to_job(t.get('job1'), null, null, 1)$$, 'own job', 'cannot apply to own job');
select t.ok(public.list_drafts() = '[]'::jsonb, 'published job is no longer a draft');

-- ── Direct table access is blocked by RLS / privileges
select t.ok((select count(*) from public.jobs) = 0, 'RLS hides the jobs table from direct reads');
select t.ok((select count(*) from public.job_private) = 0, 'RLS hides addresses from direct reads');
select t.fails($$insert into public.payments (job_id, customer_id, worker_id, amount_cents, fee_cents, total_cents, idempotency_key) values (gen_random_uuid(), auth.uid(), auth.uid(), 1, 1, 2, 'x')$$, 'permission denied', 'cannot write tables directly');
select t.fails($$select public._release(null::public.bookings, null, 'x')$$, 'permission denied', 'internal helpers are not callable');

-- ── Ben finds it and makes an alternative offer
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('job1')::text), 'job appears in Explore for others');
select t.ok(public.get_job(t.get('job1'))->>'address' is null, 'address hidden before booking');
select t.fails($$select public.apply_to_job(t.get('job1'), 4500, '', 1)$$, 'explanation', 'alternative offer needs an explanation');
select t.set('app_b', public.apply_to_job(t.get('job1'), 4500, 'Includes wall anchoring.', 1)::text);
select t.fails($$select public.apply_to_job(t.get('job1'), null, null, 1)$$, 'already applied', 'no duplicate applications');
select t.fails($$select public.list_applicants(t.get('job1'))$$, 'only the customer', 'workers cannot list applicants');

-- ── Cara applies at the advertised amount
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.set('app_c', public.apply_to_job(t.get('job1'), null, null, 1)::text);
select t.fails($$select public.get_application(t.get('app_b'))$$, 'access', 'applicants cannot see each other''s offers');

-- ── Anna counters Ben; Ben accepts
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(jsonb_array_length(public.list_applicants(t.get('job1'))) = 2, 'customer sees both applications');
select t.ok((select count(*) from public.notifications) >= 2, 'customer is notified of applications (own rows via RLS)');
select public.make_offer(t.get('app_b'), 4200, 'Could you do 42?');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(public.get_application(t.get('app_b'))->>'status' = 'countered', 'counteroffer recorded');
select public.accept_counteroffer(t.get('app_b'));
select t.ok(jsonb_array_length(public.get_application(t.get('app_b'))->'offers') = 3, 'offer history kept (3 offers)');

-- ── Checkout: idempotent, failure then success, fee maths
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('pay1', (public.start_checkout(t.get('app_b'), 'key-1')->>'id'));
select t.ok((public.start_checkout(t.get('app_b'), 'key-1')->>'id')::uuid = t.get('pay1'), 'repeated checkout returns the same payment');
select t.ok((public.start_checkout(t.get('app_b'), 'key-1')->>'feeCents')::int = 336, 'fee is 8% of €42 = €3.36');
select t.ok(public.confirm_payment(t.get('pay1'), 'fail')->>'status' = 'failed', 'simulated failure');
select t.ok(public.get_job(t.get('job1'))->>'status' = 'open', 'failed payment does not book');
select t.fails($$select public.confirm_payment(t.get('pay1'), 'succeed')$$, 'already been processed', 'failed payment cannot be re-used');
select t.set('pay2', (public.start_checkout(t.get('app_b'), 'key-2')->>'id'));
select t.set('booking1', public.confirm_payment(t.get('pay2'), 'succeed')->>'bookingId');
select t.ok(public.confirm_payment(t.get('pay2'), 'succeed')->>'bookingId' = t.get('booking1')::text, 'confirming twice is idempotent');
select t.ok(public.get_job(t.get('job1'))->>'status' = 'booked', 'job booked after payment');
select t.ok((public.get_booking(t.get('booking1'))->>'totalCents')::int = 4536, 'total €45.36');
select t.fails($$select public.start_checkout(t.get('app_c'), 'key-3')$$, 'already been booked', 'cannot book a second applicant');

-- ── After booking
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.ok(public.get_application(t.get('app_c'))->>'status' = 'unsuccessful', 'other applicant marked unsuccessful');
select t.fails($$select public.get_booking(t.get('booking1'))$$, 'access', 'outsiders cannot open the booking');
select t.ok((select count(*) from public.conversations) = 0, 'outsiders cannot read the conversation');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(public.get_job(t.get('job1'))->>'address' = '12, Test Street, Sliema', 'booked worker sees the address');
select t.ok((public.get_booking(t.get('booking1'))->'payout'->>'status') = 'pending', 'payout held (simulated)');
select public.send_message((public.get_booking(t.get('booking1'))->>'conversationId')::uuid, 'Hi Anna, see you soon!', null, null, null);
select t.ok((select count(*) from public.messages) = 2, 'participant reads messages via RLS (system + own)');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok((public.unread_counts()->>'messages')::int = 1, 'customer has one unread message');
select public.mark_conversation_read((public.get_booking(t.get('booking1'))->>'conversationId')::uuid);
select t.ok((public.unread_counts()->>'messages')::int = 0, 'reading clears unread');
select t.fails($$select public.request_completion(t.get('booking1'), null, null, null, null)$$, 'only the worker', 'customer cannot request completion');

-- ── Completion request, 48h countdown, auto release
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.complete_job(t.get('booking1'))$$, 'only the customer', 'worker cannot mark complete');
select t.fails($$select public.request_completion(t.get('booking1'), 'All done', null, null, null)$$, 'start the job first', 'completion needs the job to be started');
select public.request_start(t.get('booking1'));
select public.request_start(t.get('booking1'));
select t.ok(public.get_booking(t.get('booking1'))->>'startRequestedBy' = 'b0000000-0000-4000-8000-00000000000b', 'worker asks to start (asking twice is harmless)');
select t.fails($$select public.confirm_start(t.get('booking1'))$$, 'waiting for the other person', 'cannot confirm your own start request');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select public.confirm_start(t.get('booking1'));
select t.ok(public.get_booking(t.get('booking1'))->>'status' = 'in_progress' and public.get_booking(t.get('booking1'))->>'startedAt' is not null, 'customer confirms: job in progress with a start time');
select t.fails($$select public.cancel_booking(t.get('booking1'), 'changed my mind')$$, 'already started', 'a started job cannot be cancelled');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.request_completion(t.get('booking1'), 'All done, photos attached.', null, null, null);
select t.ok(public.get_booking(t.get('booking1'))->>'status' = 'completion_requested', 'completion requested');
select t.ok((public.get_booking(t.get('booking1'))->>'autoReleaseAt')::timestamptz between now() + interval '47 hours' and now() + interval '49 hours', '48-hour release timestamp set on the server');
select public.tick();
select t.ok(public.get_booking(t.get('booking1'))->>'status' = 'completion_requested', 'nothing released early');
select public.dev_advance_completion(t.get('booking1'));
select t.ok(public.get_booking(t.get('booking1'))->>'status' = 'completed', 'auto release after 48 hours');
select t.ok(public.get_booking(t.get('booking1'))->'payout'->>'releasedCents' = '4200', 'worker receives €42 (0% commission)');
select t.fails($$select public.dev_advance_completion(t.get('booking1'))$$, 'no completion countdown', 'cannot release twice');

-- ── Double-blind reviews
select public.submit_review(t.get('booking1'), 5, 'Lovely customer');
select t.fails($$select public.submit_review(t.get('booking1'), 4, 'again')$$, 'already reviewed', 'one review per participant');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(public.get_booking(t.get('booking1'))->'review'->>'theirReview' is null, 'other review hidden until both submit');
select t.ok((public.get_booking(t.get('booking1'))->'review'->>'theirSubmitted')::boolean, 'can see that the other party submitted');
select public.submit_review(t.get('booking1'), 4, 'Great job');
select t.ok(public.get_booking(t.get('booking1'))->'review'->'theirReview'->>'rating' = '5', 'reviews published when both submit');
select t.ok((public.get_profile_details('b0000000-0000-4000-8000-00000000000b')->'stats'->'workerRating'->>'average')::numeric = 4.0, 'worker rating average');
select t.ok((public.get_profile_details('a0000000-0000-4000-8000-00000000000a')->'stats'->'customerRating'->>'count')::int = 1, 'customer rating kept separately');

-- ── Fixed job: race between two checkouts, then dispute + admin settlement
select t.set('job2', public.publish_draft(public.save_draft(jsonb_build_object(
  'title', 'Design a menu', 'categoryId', 'creative', 'description', 'One-page café menu, digital file please.',
  'mode', 'remote', 'scheduleType', 'flexible', 'durationMinutes', 180, 'priceCents', 2000, 'pricing', 'fixed', 'step', 5)))::text);
select t.ok(public.get_job(t.get('job2'))->>'locality' is null, 'remote job has no locality');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.apply_to_job(t.get('job2'), 2500, 'more please', 1)$$, 'fixed-price', 'fixed price cannot be changed');
select t.set('app2b', public.apply_to_job(t.get('job2'), null, 'ignored', 1)::text);
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.set('app2c', public.apply_to_job(t.get('job2'), null, null, 1)::text);
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.fails($$select public.make_offer(t.get('app2b'), 1500, 'less')$$, 'fixed price', 'no counteroffers on fixed jobs');
select t.set('p2b', public.start_checkout(t.get('app2b'), 'k2b')->>'id');
select t.set('p2c', public.start_checkout(t.get('app2c'), 'k2c')->>'id');
select t.ok((public.start_checkout(t.get('app2c'), 'k2c')->>'feeCents')::int = 250, 'minimum fee €2.50 on a €20 job');
select t.set('booking2', public.confirm_payment(t.get('p2c'), 'succeed')->>'bookingId');
select t.ok(public.confirm_payment(t.get('p2b'), 'succeed')->>'status' = 'failed', 'second checkout for the same job fails (no double booking)');
select t.fails($$select public.edit_job(t.get('job2'), '{"title":"New title"}')$$, 'only open', 'booked jobs cannot be edited');
select public.raise_dispute(t.get('booking2'), 'Work not delivered', 'Nothing received yet.', null);
select t.ok(public.get_booking(t.get('booking2'))->>'status' = 'disputed', 'dispute pauses the booking');
select t.fails($$select public.complete_job(t.get('booking2'))$$, 'under dispute', 'cannot release during a dispute');
select t.fails($$select public.admin_overview()$$, 'founder', 'non-admin cannot open admin');
reset role;
update public.profiles set is_admin = true where id = 'a0000000-0000-4000-8000-00000000000a';
set role authenticated;
select t.ok((public.admin_overview()->>'simulatedFeesCollectedCents')::int = 336 + 250, 'admin sees simulated fees');
select public.admin_resolve_dispute((public.get_booking(t.get('booking2'))->'dispute'->>'id')::uuid, 'settlement', 1200, 'Half delivered.');
select t.ok(public.get_booking(t.get('booking2'))->'payout'->>'status' = 'split', 'settlement splits the funds');
select t.ok(public.get_booking(t.get('booking2'))->'payout'->>'refundedCents' = '800', 'customer refunded the remainder');

-- ── Material edits make existing applications outdated
select t.set('job3', public.publish_draft(public.save_draft(jsonb_build_object(
  'title', 'Walk my dog', 'categoryId', 'errands', 'description', 'Thirty minute walk around the park, friendly dog.',
  'mode', 'in_person', 'locality', 'Mosta', 'address', '1, Demo Road, Mosta', 'scheduleType', 'flexible',
  'durationMinutes', 30, 'priceCents', 1500, 'pricing', 'fixed', 'step', 5)))::text);
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.set('app3', public.apply_to_job(t.get('job3'), null, null, 1)::text);
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select public.edit_job(t.get('job3'), '{"priceCents": 1200}');
select t.ok(public.get_application(t.get('app3'))->>'status' = 'outdated', 'price change marks applications outdated');
select t.fails($$select public.start_checkout(t.get('app3'), 'k3')$$, 'can’t be booked', 'outdated application cannot be booked');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.apply_to_job(t.get('job3'), null, null, 1)$$, 'just updated', 'stale terms version rejected');
select t.set('app3b', public.apply_to_job(t.get('job3'), null, null, 2)::text);
select t.ok(public.get_application(t.get('app3b'))->>'amountCents' = '1200', 're-apply at new price');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('b3', public.confirm_payment((public.start_checkout(t.get('app3b'), 'k3b')->>'id')::uuid, 'succeed')->>'bookingId');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.cancel_booking(t.get('b3'), 'I am unwell today');
select t.ok(public.get_booking(t.get('b3'))->'payout'->>'status' = 'refunded', 'cancellation refunds the customer (simulated)');
select t.ok(public.get_booking(t.get('b3'))->>'address' is null, 'address hidden after cancellation');
select t.fails($$select public.send_message((public.get_booking(t.get('b3'))->>'conversationId')::uuid, 'hello', null, null, null)$$, 'messaging is closed', 'no messages after cancellation');

-- ── Demo system is scoped to the caller
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.set('demojob', (public.demo_seed_jobs(jsonb_build_array(jsonb_build_object(
  'title', 'Help carry boxes', 'categoryId', 'moving', 'description', 'Ten boxes from the car to a second-floor flat.',
  'priceCents', 2500, 'pricing', 'fixed', 'durationMinutes', 60, 'mode', 'in_person', 'locality', 'Birkirkara',
  'address', '5, Demo Street, Birkirkara', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null,
  'customerId', 'd0000000-0000-4000-8000-000000000005')))->>0));
select t.ok(exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('demojob')::text), 'demo job visible to its tester');
select t.fails($$select public.demo_seed_jobs('[{"customerId":"b0000000-0000-4000-8000-00000000000b"}]')$$, 'demo customer', 'demo jobs must belong to demo customers');
select t.ok((select x->>'coverPhotoUrl' from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('demojob')::text) is null, 'jobs without photos have no cover photo');
select t.fails($$select public.demo_seed_jobs('[{"customerId":"d0000000-0000-4000-8000-000000000005","photos":["https://example.com/x.jpg"]}]')$$, 'bundled demo photos', 'demo jobs cannot use arbitrary photo URLs');
-- Apply to the first demo job, then refresh five times (3 jobs each): only untouched demo jobs are retired.
select t.set('demoapp', public.apply_to_job(t.get('demojob'), null, null, 1)::text);
select public.demo_seed_jobs((select jsonb_agg(jsonb_build_object('title', 'Refresh job 1-' || k, 'categoryId', 'errands', 'description', 'Collect a parcel and drop it at my door.', 'priceCents', 1500 + k * 250, 'pricing', 'fixed', 'durationMinutes', 30, 'mode', 'in_person', 'locality', 'Mosta', 'address', '7, Demo Street, Mosta', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null, 'customerId', 'd0000000-0000-4000-8000-000000000005', 'photos', jsonb_build_array('demo://stock/errands-parcel'))) from generate_series(1, 3) k));
select t.ok((select x->>'coverPhotoUrl' from jsonb_array_elements(public.list_marketplace()) x where x->>'title' = 'Refresh job 1-1') = 'demo://stock/errands-parcel', 'job cards get the demo photo as cover');
select t.ok(jsonb_array_length(public.get_job((select (x->>'id')::uuid from jsonb_array_elements(public.list_marketplace()) x where x->>'title' = 'Refresh job 1-1'))->'photos') = 1, 'job details include the demo photo');
select public.demo_seed_jobs((select jsonb_agg(jsonb_build_object('title', 'Refresh job 2-' || k, 'categoryId', 'errands', 'description', 'Collect a parcel and drop it at my door.', 'priceCents', 1500 + k * 250, 'pricing', 'fixed', 'durationMinutes', 30, 'mode', 'in_person', 'locality', 'Mosta', 'address', '7, Demo Street, Mosta', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null, 'customerId', 'd0000000-0000-4000-8000-000000000005', 'photos', jsonb_build_array('demo://stock/errands-parcel'))) from generate_series(1, 3) k));
select public.demo_seed_jobs((select jsonb_agg(jsonb_build_object('title', 'Refresh job 3-' || k, 'categoryId', 'errands', 'description', 'Collect a parcel and drop it at my door.', 'priceCents', 1500 + k * 250, 'pricing', 'fixed', 'durationMinutes', 30, 'mode', 'in_person', 'locality', 'Mosta', 'address', '7, Demo Street, Mosta', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null, 'customerId', 'd0000000-0000-4000-8000-000000000005', 'photos', jsonb_build_array('demo://stock/errands-parcel'))) from generate_series(1, 3) k));
select public.demo_seed_jobs((select jsonb_agg(jsonb_build_object('title', 'Refresh job 4-' || k, 'categoryId', 'errands', 'description', 'Collect a parcel and drop it at my door.', 'priceCents', 1500 + k * 250, 'pricing', 'fixed', 'durationMinutes', 30, 'mode', 'in_person', 'locality', 'Mosta', 'address', '7, Demo Street, Mosta', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null, 'customerId', 'd0000000-0000-4000-8000-000000000005', 'photos', jsonb_build_array('demo://stock/errands-parcel'))) from generate_series(1, 3) k));
select public.demo_seed_jobs((select jsonb_agg(jsonb_build_object('title', 'Refresh job 5-' || k, 'categoryId', 'errands', 'description', 'Collect a parcel and drop it at my door.', 'priceCents', 1500 + k * 250, 'pricing', 'fixed', 'durationMinutes', 30, 'mode', 'in_person', 'locality', 'Mosta', 'address', '7, Demo Street, Mosta', 'scheduleType', 'asap', 'scheduledAt', null, 'deadline', null, 'customerId', 'd0000000-0000-4000-8000-000000000005', 'photos', jsonb_build_array('demo://stock/errands-parcel'))) from generate_series(1, 3) k));
select t.ok((select count(*) from jsonb_array_elements(public.list_marketplace()) x where (x->>'isDemo')::boolean) = 12, 'refresh keeps at most 12 open demo jobs');
select t.ok(exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('demojob')::text), 'a demo job I applied to is never retired');
select t.ok(public.get_application(t.get('demoapp'))->>'status' = 'pending', 'my application survives the refresh');
select t.ok(not exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'title' like 'Refresh job 1-%'), 'oldest untouched demo jobs are retired first');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(not exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('demojob')::text), 'other testers do not see someone else''s demo jobs');
select t.fails($$select public.demo_act('d0000000-0000-4000-8000-000000000001', jsonb_build_object('type','apply','jobId',t.get('job3')))$$, 'not allowed', 'cannot drive demo users on someone else''s job');
select t.fails($$select public.demo_act('a0000000-0000-4000-8000-00000000000a', '{"type":"apply"}')$$, 'only demo users', 'cannot impersonate real users');
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.set('cjob', public.publish_draft(public.save_draft(jsonb_build_object(
  'title', 'Set up my new router', 'categoryId', 'technology', 'description', 'New fibre router needs setting up with Wi-Fi.',
  'mode', 'in_person', 'locality', 'Mosta', 'address', '2, Demo Lane, Mosta', 'scheduleType', 'asap',
  'durationMinutes', 60, 'priceCents', 3000, 'pricing', 'negotiable', 'step', 5)))::text);
select t.ok((select (x->>'demoApplicantsWanted')::int from jsonb_array_elements(public.demo_state()->'myOpenJobs') x where x->>'id' = t.get('cjob')::text) = 3, 'new jobs ask for 3 demo applicants');
select public.demo_act('d0000000-0000-4000-8000-000000000003', jsonb_build_object('type','apply','jobId',t.get('cjob'),'amountCents',3500,'message','Includes cable tidying.'));
select public.demo_act('d0000000-0000-4000-8000-000000000001', jsonb_build_object('type','apply','jobId',t.get('cjob')));
select public.demo_act('d0000000-0000-4000-8000-000000000002', jsonb_build_object('type','apply','jobId',t.get('cjob'),'amountCents',2800,'message','I can do it a bit cheaper.'));
select t.fails($$select public.demo_act('d0000000-0000-4000-8000-000000000004', jsonb_build_object('type','apply','jobId',t.get('cjob')))$$, 'no more demo applicants', 'only the requested number of demo applicants');
select t.ok(jsonb_array_length(public.list_applicants(t.get('cjob'))) = 3, 'three demo applicants applied');
-- Cara's application to the demo job (made above) is accepted: the demo customer books her.
select t.set('capp', t.get('demoapp')::text);  -- applied above, before the refreshes
select t.set('cbook', public.demo_act('d0000000-0000-4000-8000-000000000005', jsonb_build_object('type','select_and_pay','applicationId',t.get('capp')))::text);
select t.ok(public.get_booking(t.get('cbook'))->>'status' = 'confirmed', 'demo customer can book the tester');
select t.ok(jsonb_array_length(public.demo_state()->'bookings') = 1, 'demo state lists the demo booking');
select public.request_start(t.get('cbook'));
select t.ok((public.demo_state()->'bookings'->0->>'startRequestedAt') is not null, 'demo state shows the start request');
select public.demo_act('d0000000-0000-4000-8000-000000000005', jsonb_build_object('type','confirm_start','bookingId',t.get('cbook')));
select t.ok(public.get_booking(t.get('cbook'))->>'status' = 'in_progress', 'demo customer confirms the start');
select public.demo_reset();
select t.ok(jsonb_array_length(public.list_applicants(t.get('cjob'))) = 0, 'reset removes demo applicants');
select t.ok(jsonb_array_length(public.demo_state()->'bookings') = 0, 'reset removes demo bookings');
select t.ok(not exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'id' = t.get('demojob')::text), 'reset removes demo jobs');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(public.get_booking(t.get('booking1'))->>'status' = 'completed', 'reset does not touch real interactions');

-- ── File storage rules
reset role;
select t.ok((select count(*) from storage.buckets) = 2, 'storage buckets created');
select t.ok((select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects') = 4, 'storage policies created');
set role authenticated;
select t.as_user('b0000000-0000-4000-8000-00000000000b');
insert into storage.objects (bucket_id, name) values ('public-media', 'b0000000-0000-4000-8000-00000000000b/avatars/me.jpg');
select t.ok(true, 'users can upload into their own folder');
select t.fails($$insert into storage.objects (bucket_id, name) values ('public-media', 'a0000000-0000-4000-8000-00000000000a/avatars/x.jpg')$$, 'row-level security', 'users cannot upload into someone else''s folder');
insert into storage.objects (bucket_id, name) values ('private-media', 'b0000000-0000-4000-8000-00000000000b/messages/secret.pdf');
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.ok((select count(*) from storage.objects where bucket_id = 'private-media') = 0, 'private files are hidden from other users');

-- ══ Beta 2.0 — phase 2: multi-day jobs and chat archive ══
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('mdraft', public.save_draft(jsonb_build_object(
  'title', 'Repaint a three-room flat', 'categoryId', 'other', 'description', 'Three rooms, paint and rollers provided, two coats.',
  'mode', 'in_person', 'locality', 'Mosta', 'address', '4, Demo Road, Mosta', 'scheduleType', 'scheduled',
  'scheduledAt', (date_trunc('day', now()) + interval '3 days 8 hours')::text, 'endAt', (date_trunc('day', now()) + interval '5 days 8 hours')::text,
  'dailyMinutes', 360, 'durationMinutes', 5, 'scheduleNotes', '  Mornings only  ', 'priceCents', 45000, 'pricing', 'fixed', 'step', 5))::text);
select t.ok((public.get_draft(t.get('mdraft'))->>'durationMinutes')::int = 1080, 'multi-day total computed on the server (3 days × 6 h)');
select t.ok(public.get_draft(t.get('mdraft'))->>'scheduleNotes' = 'Mornings only', 'scheduling requirements saved');
select t.set('mjob', public.publish_draft(t.get('mdraft'))::text);
select t.ok((public.get_job(t.get('mjob'))->>'dailyMinutes')::int = 360 and public.get_job(t.get('mjob'))->>'endAt' is not null, 'multi-day job keeps end date and hours per day');
select t.fails($$select public.publish_draft(public.save_draft(jsonb_build_object('title', 'Multi asap job', 'categoryId', 'other', 'description', 'Something that takes a few days.',
  'mode', 'remote', 'scheduleType', 'asap', 'endAt', (now() + interval '3 days')::text, 'dailyMinutes', 240, 'durationMinutes', 720, 'priceCents', 2000, 'pricing', 'fixed', 'step', 5)))$$,
  'start date', 'multi-day jobs need a start date');
select t.fails($$select public.publish_draft(public.save_draft(jsonb_build_object('title', 'Very long job', 'categoryId', 'other', 'description', 'Something that takes many days.',
  'mode', 'remote', 'scheduleType', 'scheduled', 'scheduledAt', (now() + interval '1 day')::text, 'endAt', (now() + interval '21 days')::text,
  'dailyMinutes', 240, 'durationMinutes', 720, 'priceCents', 2000, 'pricing', 'fixed', 'step', 5)))$$,
  '14 days', 'multi-day jobs limited to 14 days');
select t.fails($$select public.publish_draft(public.save_draft(jsonb_build_object('title', 'Too many hours', 'categoryId', 'other', 'description', 'Something that takes a few days.',
  'mode', 'remote', 'scheduleType', 'scheduled', 'scheduledAt', (now() + interval '1 day')::text, 'endAt', (now() + interval '3 days')::text,
  'dailyMinutes', 900, 'durationMinutes', 2700, 'priceCents', 2000, 'pricing', 'fixed', 'step', 5)))$$,
  '12 hours', 'hours per day limited');
select public.delete_draft((x->>'id')::uuid) from jsonb_array_elements(public.list_drafts()) x;
select public.edit_job(t.get('mjob'), jsonb_build_object('scheduleNotes', 'Afternoons only'));
select t.ok((public.get_job(t.get('mjob'))->>'termsVersion')::int = 2, 'changing scheduling requirements is a material change');

-- Archive: booking1 (Anna hired Ben) is completed.
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.set('conv1', public.get_booking(t.get('booking1'))->>'conversationId');
select t.ok((public.get_conversation(t.get('conv1'))->'conversation'->>'canArchive')::boolean, 'completed chat can be archived');
select public.archive_conversation(t.get('conv1'));
select t.ok((public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'worker archived the chat');
select t.ok(jsonb_array_length(public.get_conversation(t.get('conv1'))->'messages') >= 3, 'archiving keeps every message');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(not (public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'archive is per person');
select pg_sleep(0.01);
select public.send_message(t.get('conv1'), 'Thanks again!', null, null, null);
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(not (public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'new message brings the chat back to Active');
select public.archive_conversation(t.get('conv1'));
select pg_sleep(0.01);
select public.restore_conversation(t.get('conv1'));
select t.ok(not (public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'restore moves it back');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
reset role;
update public.bookings set completed_at = now() - interval '8 days' where id = (select v::uuid from t.vars where k = 'booking1');
update public.messages set created_at = now() - interval '9 days' where conversation_id = (select v::uuid from t.vars where k = 'conv1');
set role authenticated;
select t.ok((public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'completed chat auto-archives after 7 days');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.ok(not (public.get_conversation(t.get('conv1'))->'conversation'->>'archived')::boolean, 'a restored chat is not auto-archived again');
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.fails($$select public.archive_conversation(t.get('conv1'))$$, 'not found', 'outsiders cannot archive someone else''s chat');
select t.ok((select count(*) from public.conversation_user_state) = 0, 'archive state is not readable directly');


-- ══ Beta 2.0 — phase 3: start job, review tags and disputes, safety reports ══
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('sjob', public.publish_draft(public.save_draft(jsonb_build_object(
  'title', 'Assemble a wardrobe', 'categoryId', 'assembly', 'description', 'Flat-pack wardrobe, all parts and tools provided.',
  'mode', 'in_person', 'locality', 'Mosta', 'address', '6, Demo Road, Mosta', 'scheduleType', 'flexible',
  'durationMinutes', 120, 'priceCents', 4000, 'pricing', 'fixed', 'step', 5)))::text);
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.set('sapp', public.apply_to_job(t.get('sjob'), null, null, 1)::text);
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('sbook', public.confirm_payment((public.start_checkout(t.get('sapp'), 'ks')->>'id')::uuid, 'succeed')->>'bookingId');
select t.fails($$select public.confirm_start(t.get('sbook'))$$, 'nobody has asked', 'cannot confirm a start nobody asked for');
select public.request_start(t.get('sbook'));
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.fails($$select public.request_start(t.get('sbook'))$$, 'access', 'outsiders cannot start a job');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.request_start(t.get('sbook'));
select t.ok(public.get_booking(t.get('sbook'))->>'status' = 'in_progress', 'the other person tapping Start confirms the start');
select t.fails($$select public.end_session(t.get('sbook'))$$, 'multi-day', 'single-day jobs have no daily sessions');
select t.ok(exists (select 1 from jsonb_array_elements(public.list_working()) x where x->'booking'->>'status' = 'in_progress'), 'My jobs shows the job in progress');

-- Safety report (kept private to the reporter and the founder)
select t.fails($$select public.report_safety(t.get('sbook'), 'nonsense', '')$$, 'choose what happened', 'safety report needs a category');
select public.report_safety(t.get('sbook'), 'unsafe_conditions', 'Loose floor tiles near the stairs.');
select t.ok(jsonb_array_length(public.get_booking(t.get('sbook'))->'mySafetyReports') = 1
  and public.get_booking(t.get('sbook'))->'mySafetyReports'->0->>'category' = 'unsafe_conditions', 'reporter sees their safety report');
select t.ok((select (x->>'hasOpenIssue')::boolean from jsonb_array_elements(public.list_conversations()) x where x->>'bookingId' = t.get('sbook')::text), 'open safety report keeps the chat in Active');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(jsonb_array_length(public.get_booking(t.get('sbook'))->'mySafetyReports') = 0, 'the other person does not see the report');
select t.set('srep', (select x->>'id' from jsonb_array_elements(public.admin_overview()->'reports') x where x->>'kind' = 'safety' and x->>'status' = 'open' limit 1));
select public.admin_close_report(t.get('srep'), 'Spoke to both people.');
select t.ok((select x->>'status' from jsonb_array_elements(public.admin_overview()->'reports') x where x->>'id' = t.get('srep')::text) = 'closed', 'admin closes the report');

-- Completion and reviews with tags
select public.complete_job(t.get('sbook'));
select t.fails($$select public.submit_review(t.get('sbook'), 5, null, array['late'])$$, 'doesn’t match your rating', 'negative tags not allowed with five stars');
select t.fails($$select public.submit_review(t.get('sbook'), 5, null, array['clear_instructions'])$$, 'doesn’t match', 'customer tags cannot describe a worker');
select t.fails($$select public.submit_review(t.get('sbook'), 4, null, array['on_time','on_time'])$$, 'only once', 'no duplicate tags');
select public.submit_review(t.get('sbook'), 5, null, array['on_time', 'would_hire_again']);
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.submit_review(t.get('sbook'), 2, 'Kept adding extra jobs on the day.', array['unreasonable_requests']);
select t.ok(public.get_booking(t.get('sbook'))->'review'->'theirReview'->'tags' = '["on_time", "would_hire_again"]'::jsonb, 'tags published with the review');
select t.ok(public.get_profile_details('b0000000-0000-4000-8000-00000000000b')->'highlights' = '[]'::jsonb, 'no highlights without enough reviews');
select t.ok(jsonb_array_length(public.get_profile_details('d0000000-0000-4000-8000-000000000001')->'highlights') >= 1, 'demo people with several tagged reviews show highlights');

-- Review disputes: Anna disputes Ben's 2-star review of her
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('rev', public.get_booking(t.get('sbook'))->'review'->'theirReview'->>'id');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.dispute_review(t.get('rev'), 'false', 'Disputing a review I wrote myself.', null)$$, 'reviews about you', 'only the person reviewed can dispute');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.fails($$select public.dispute_review(t.get('rev'), 'false', 'Too short', null)$$, 'at least 20', 'explanation required');
select t.fails($$select public.dispute_review(t.get('rev'), 'false', 'Evidence from someone else''s folder.', 'private-media/b0000000-0000-4000-8000-00000000000b/x.pdf')$$, 'attach the evidence again', 'evidence must be the disputer''s own upload');
select public.dispute_review(t.get('rev'), 'false', 'There were no extra jobs; the chat shows the agreed list.', null);
select t.ok(public.get_booking(t.get('sbook'))->'review'->'theirReviewDispute'->>'status' = 'submitted', 'dispute submitted');
select t.fails($$select public.dispute_review(t.get('rev'), 'other', 'Trying a second time with another reason.', null)$$, 'already disputed', 'no duplicate disputes');
select t.set('rd', public.get_booking(t.get('sbook'))->'review'->'theirReviewDispute'->>'id');
select public.admin_review_dispute(t.get('rd'), 'start', '', null);
select t.ok(public.get_booking(t.get('sbook'))->'review'->'theirReviewDispute'->>'status' = 'under_review', 'admin marks it under review');
select t.ok((public.get_profile_details('a0000000-0000-4000-8000-00000000000a')->'stats'->'customerRating'->>'count')::int >= 1, 'the review counts while under review');
select public.admin_review_dispute(t.get('rd'), 'remove', 'Not supported by the messages.', null);
select t.ok(public.get_booking(t.get('sbook'))->'review'->>'theirReview' is null
  and public.get_booking(t.get('sbook'))->'review'->'theirReviewDispute'->>'outcome' = 'removed', 'admin removes the review; the outcome is recorded');
select t.ok(not exists (select 1 from jsonb_array_elements(public.get_profile_details('a0000000-0000-4000-8000-00000000000a')->'reviews') x where x->>'id' = t.get('rev')::text), 'a removed review no longer appears on the profile');
select t.fails($$select public.admin_review_dispute(t.get('rd'), 'keep', 'Changed my mind.', null)$$, 'already been decided', 'a decided dispute cannot be reopened');
select t.ok(exists (select 1 from jsonb_array_elements(public.admin_overview()->'reviewDisputes') x where x->>'id' = t.get('rd')::text and (x->>'reviewRemoved')::boolean), 'admin keeps a record of the dispute');
reset role;
select t.ok((select count(*) from public.reviews where id = (select v::uuid from t.vars where k = 'rev')) = 1, 'removed reviews are hidden, never deleted');
set role authenticated;
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.fails($$select public.admin_review_dispute(t.get('rd'), 'keep', 'x', null)$$, 'founder', 'only the admin decides review disputes');
select t.ok((select count(*) from public.review_disputes) = 0, 'review disputes are not readable directly');

-- ══ Beta 2.0 — phase 4: ASAP completion bonus (simulated) ══
reset role;
create function t.bonus_job(p_title text, p_extra jsonb) returns uuid language sql as $$
  select public.publish_draft(public.save_draft(jsonb_build_object(
    'title', p_title, 'categoryId', 'gardening', 'description', 'Trim the hedge and bag the clippings, tools provided.',
    'mode', 'in_person', 'locality', 'Mosta', 'address', '8, Demo Road, Mosta', 'scheduleType', 'asap',
    'durationMinutes', 120, 'priceCents', 4000, 'pricing', 'fixed', 'step', 5) || p_extra)) $$;
grant execute on function t.bonus_job(text, jsonb) to authenticated;
set role authenticated;
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.fails($$select t.bonus_job('Bonus scheduled', jsonb_build_object('scheduleType', 'scheduled', 'scheduledAt', now() + interval '3 days', 'bonusCents', 1000, 'bonusWindowMinutes', 180))$$, 'only be added to asap', 'bonus only on ASAP jobs');
select t.fails($$select t.bonus_job('Bonus moving', '{"categoryId":"moving","bonusCents":1000,"bonusWindowMinutes":180}')$$, 'moving and lifting', 'no speed bonus on moving and lifting');
select t.fails($$select t.bonus_job('Bonus too big', '{"bonusCents":2500,"bonusWindowMinutes":180}')$$, 'at most half', 'bonus at most half the payment');
select t.fails($$select t.bonus_job('Bonus too small', '{"bonusCents":100,"bonusWindowMinutes":180}')$$, 'at least €2.00', 'bonus at least €2');
select t.fails($$select t.bonus_job('Bonus short window', '{"bonusCents":1000,"bonusWindowMinutes":60}')$$, 'at least as long', 'time limit covers the estimated duration');
select t.fails($$select t.bonus_job('Bonus no window', '{"bonusCents":1000}')$$, 'both the bonus amount', 'bonus needs a time limit');
select t.set('bj1', t.bonus_job('Hedge trim ASAP', '{"bonusCents":1000,"bonusWindowMinutes":180}')::text);
select t.ok((public.get_job(t.get('bj1'))->>'bonusCents')::int = 1000 and (public.get_job(t.get('bj1'))->>'bonusWindowMinutes')::int = 180, 'job shows the bonus and time limit');
select t.set('bj2', t.bonus_job('Hedge trim ASAP two', '{"bonusCents":1000,"bonusWindowMinutes":180}')::text);
select t.set('bj3', t.bonus_job('Hedge trim ASAP three', '{"bonusCents":1000,"bonusWindowMinutes":180}')::text);
select t.set('bj4', t.bonus_job('Hedge trim ASAP four', '{"bonusCents":1000,"bonusWindowMinutes":180}')::text);
select t.set('bj5', t.bonus_job('Hedge trim negotiable', '{"pricing":"negotiable","bonusCents":2000,"bonusWindowMinutes":180}')::text);
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.set('ba1', public.apply_to_job(t.get('bj1'), null, null, 1)::text);
select t.set('ba2', public.apply_to_job(t.get('bj2'), null, null, 1)::text);
select t.set('ba3', public.apply_to_job(t.get('bj3'), null, null, 1)::text);
select t.set('ba4', public.apply_to_job(t.get('bj4'), null, null, 1)::text);
select t.set('ba5', public.apply_to_job(t.get('bj5'), 2500, 'Smaller hedge than it looks.', 1)::text);
select t.as_user('a0000000-0000-4000-8000-00000000000a');
-- Checkout: both amounts secured, fee on the most payable.
select t.set('bp1', public.start_checkout(t.get('ba1'), 'kb1')->>'id');
select t.ok((public.start_checkout(t.get('ba1'), 'kb1')->>'bonusCents')::int = 1000, 'checkout secures the bonus separately');
select t.ok((public.start_checkout(t.get('ba1'), 'kb1')->>'feeCents')::int = 400, 'fee is 8% of €40 + €10 bonus = €4.00');
select t.ok((public.start_checkout(t.get('ba1'), 'kb1')->>'totalCents')::int = 5400, 'total secured is €54.00');
select t.set('bb1', public.confirm_payment(t.get('bp1'), 'succeed')->>'bookingId');
select t.ok(public.get_booking(t.get('bb1'))->>'bonusStatus' = 'pending', 'bonus is pending after booking');
select t.ok((public.get_booking(t.get('bb1'))->>'bonusFeeCents')::int = 80, 'bonus share of the fee is €0.80');
select t.ok((public.get_booking(t.get('bb1'))->>'amountCents')::int = 4000, 'standard payment is unchanged');
select t.ok((public.get_booking(t.get('bb1'))->>'bonusDeadline')::timestamptz between now() + interval '179 minutes' and now() + interval '181 minutes', 'deadline is 3 hours after the booking');
select t.fails($$select public.start_checkout(t.get('ba5'), 'kb5')$$, 'more than half the agreed payment', 'bonus may not exceed half an agreed lower payment');
-- Earned: completion requested on time, customer confirms late.
select public.request_start(t.get('bb1'));
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.confirm_start(t.get('bb1'));
select public.request_completion(t.get('bb1'), 'Done.', null, null, null);
select t.ok(public.get_booking(t.get('bb1'))->>'bonusStatus' = 'earned', 'bonus earned when completion is requested in time');
reset role;
update public.bookings set bonus_deadline = now() - interval '2 hours' where id = (select v::uuid from t.vars where k = 'bb1');
select public.run_due_tasks();
set role authenticated;
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select public.complete_job(t.get('bb1'));
select t.ok(public.get_booking(t.get('bb1'))->>'bonusStatus' = 'released', 'a slow confirmation does not cost the worker the bonus');
select t.ok((public.get_booking(t.get('bb1'))->'payout'->>'releasedCents')::int = 5000, 'payment and bonus released together');
-- Missed: time limit passes, worker disputes, admin pays.
select t.set('bb2', public.confirm_payment((public.start_checkout(t.get('ba2'), 'kb2')->>'id')::uuid, 'succeed')->>'bookingId');
select public.request_start(t.get('bb2'));
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.confirm_start(t.get('bb2'));
reset role;
update public.bookings set bonus_deadline = now() - interval '1 minute' where id = (select v::uuid from t.vars where k = 'bb2');
select public.run_due_tasks();
set role authenticated;
select t.ok(public.get_booking(t.get('bb2'))->>'bonusStatus' = 'missed', 'bonus missed once the time limit passes');
select public.request_completion(t.get('bb2'), 'Done.', null, null, null);
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select public.complete_job(t.get('bb2'));
select t.ok((public.get_booking(t.get('bb2'))->'payout'->>'releasedCents')::int = 4000, 'standard payment still released in full');
select t.ok(public.get_booking(t.get('bb2'))->>'bonusRefundAt' is not null, 'withheld bonus is held before the refund');
select t.fails($$select public.dispute_bonus(t.get('bb2'), 'I want it back please')$$, 'only the worker', 'customer cannot dispute the bonus');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.dispute_bonus(t.get('bb2'), 'short')$$, 'at least 10', 'bonus dispute needs a reason');
select public.dispute_bonus(t.get('bb2'), 'The customer was not home when I arrived.');
select t.ok(public.get_booking(t.get('bb2'))->>'bonusStatus' = 'disputed', 'worker disputes the withheld bonus');
select t.fails($$select public.admin_resolve_bonus(t.get('bb2'), 'pay', 'ok')$$, 'founder', 'only the admin decides bonus disputes');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.ok(exists (select 1 from jsonb_array_elements(public.admin_overview()->'bookings') x where x->>'id' = t.get('bb2')::text and x->>'bonusStatus' = 'disputed'), 'admin sees the bonus dispute');
select public.admin_resolve_bonus(t.get('bb2'), 'pay', 'Delay was caused by the customer.');
select t.ok(public.get_booking(t.get('bb2'))->>'bonusStatus' = 'released' and (public.get_booking(t.get('bb2'))->'payout'->>'releasedCents')::int = 5000, 'admin pays the disputed bonus');
select t.fails($$select public.admin_resolve_bonus(t.get('bb2'), 'refund', 'Changed my mind.')$$, 'isn’t under dispute', 'a decided bonus cannot be decided again');
-- Missed and not disputed: refunded after the hold.
select t.set('bb3', public.confirm_payment((public.start_checkout(t.get('ba3'), 'kb3')->>'id')::uuid, 'succeed')->>'bookingId');
select public.request_start(t.get('bb3'));
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.confirm_start(t.get('bb3'));
reset role;
update public.bookings set bonus_deadline = now() - interval '1 minute' where id = (select v::uuid from t.vars where k = 'bb3');
set role authenticated;
select public.request_completion(t.get('bb3'), 'Done.', null, null, null);
select t.ok(public.get_booking(t.get('bb3'))->>'bonusStatus' = 'missed', 'late completion request misses the bonus');
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select public.complete_job(t.get('bb3'));
reset role;
update public.bookings set bonus_refund_at = now() - interval '1 minute' where id = (select v::uuid from t.vars where k = 'bb3');
select public.run_due_tasks();
set role authenticated;
select t.ok(public.get_booking(t.get('bb3'))->>'bonusStatus' = 'refunded', 'unearned bonus refunded after the hold');
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select t.fails($$select public.dispute_bonus(t.get('bb3'), 'Please pay the bonus.')$$, 'no withheld bonus', 'cannot dispute after the refund');
-- Cancelling refunds the bonus with the payment.
select t.as_user('a0000000-0000-4000-8000-00000000000a');
select t.set('bb4', public.confirm_payment((public.start_checkout(t.get('ba4'), 'kb4')->>'id')::uuid, 'succeed')->>'bookingId');
select public.cancel_booking(t.get('bb4'), 'Plans changed');
select t.ok(public.get_booking(t.get('bb4'))->>'bonusStatus' = 'refunded', 'cancelling refunds the bonus');
-- Existing jobs without a bonus are unaffected.
select t.ok(public.get_booking(t.get('sbook'))->>'bonusStatus' = 'none' and (public.get_booking(t.get('sbook'))->>'bonusCents')::int = 0, 'bookings without a bonus show none');

-- ── Blocking and account deletion
select t.as_user('b0000000-0000-4000-8000-00000000000b');
select public.block_user('c0000000-0000-4000-8000-00000000000c');
select t.as_user('c0000000-0000-4000-8000-00000000000c');
select t.ok(not exists (select 1 from jsonb_array_elements(public.list_marketplace()) x where x->>'customerId' = 'b0000000-0000-4000-8000-00000000000b'), 'blocked users do not see each other''s jobs');
select public.request_account_deletion();
select t.ok(public.get_my_profile()->>'name' = 'Deleted user', 'account deletion anonymises the profile');

reset role;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results \gset
\echo :passed passed, :failed failed
select label from t.results where not ok;
select case when :failed > 0 then 1/0 end;
