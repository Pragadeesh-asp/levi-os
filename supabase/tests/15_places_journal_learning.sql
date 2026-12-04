-- Places, journal and learning (migration 20261205090000).
\set ON_ERROR_STOP on
create or replace function public.test_ok(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'ASSERTION FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;
create or replace function public.test_refused(p_sql text, p_like text, p_label text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not ilike p_like then raise exception 'ASSERTION FAILED: % (got: %)', p_label, sqlerrm; end if;
    raise notice 'ok - %', p_label;
    return;
  end;
  raise exception 'ASSERTION FAILED: % (it was allowed)', p_label;
end $$;
grant execute on function public.test_ok(boolean, text), public.test_refused(text, text, text) to authenticated, anon;

insert into auth.users (id, email) values
  ('77777777-7777-4777-8777-777777777771', 'growth-a@example.test'),
  ('77777777-7777-4777-8777-777777777772', 'growth-b@example.test') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777771', false);

-- Places
insert into public.places (name, kind, goal_per_week) values ('Church', 'faith', 1), ('Library', 'learning', 2), ('Gym', 'fitness', null), ('Park', 'nature', null), ('Empty', 'other', null);
select id as church from public.places where name = 'Church' \gset
select id as library from public.places where name = 'Library' \gset
select id as gym from public.places where name = 'Gym' \gset
select id as park from public.places where name = 'Park' \gset
select public.test_ok(public.check_in(:'church', null, 'Sermon on patience') = 10, 'a visit earns 10 XP');
select public.test_ok(public.check_in(:'church', null, 'Stayed for choir') = 0, 'the same place pays once a day');
select public.test_ok((select note = E'Sermon on patience\nStayed for choir' from public.place_visits where place_id = :'church'), 'a second note joins the first');
select public.test_ok(public.check_in(:'library') = 10 and public.check_in(:'gym') = 10 and public.check_in(:'park') = 0, 'at most three visits a day earn XP');
select public.check_in(:'church', current_date - 7);
select public.test_refused(format('select public.check_in(%L, current_date + 1)', :'church'), '%future%', 'no visits in the future');
select public.test_refused(format('select public.check_in(%L, current_date - 31)', :'church'), '%last 30 days%', 'no visits from long ago');
select public.test_ok((select total = 2 and last_visit = current_date and (select count(*) from jsonb_object_keys(weeks)) = 2 from public.place_summary() where place_id = :'church'), 'a place is summed up by week');
select id as visit from public.place_visits where place_id = :'library' \gset
select public.undo_visit(:'visit');
select public.test_ok((select sum(amount) from public.xp_ledger) = 30, 'undoing a visit takes its XP back');
select public.check_in(:'library');
select public.test_ok((select sum(amount) from public.xp_ledger) = 30, 'and it cannot be farmed by undoing and repeating');
select public.test_refused(format('delete from public.places where id = %L', :'church'), '%hide it instead%', 'a visited place cannot be deleted');
delete from public.places where name = 'Empty';
select public.test_ok((select count(*) from public.places) = 4, 'a place without visits can');
update public.places set archived_at = now() where id = :'park';
select public.test_refused(format('select public.check_in(%L)', :'park'), '%not found%', 'a hidden place takes no visits');
select public.test_refused(format('insert into public.place_visits (place_id, visit_date) values (%L, current_date)', :'gym'), '%permission denied%', 'visits are written only by check_in');
select public.test_refused(format('update public.places set latitude = 12.9 where id = %L', :'gym'), '%check%', 'a location needs both coordinates');
update public.places set latitude = 12.9, longitude = 80.2 where id = :'gym';

-- Journal
select public.test_ok(public.save_journal(current_date, 4, 'Family', ' ', 'A good day') = 10, 'the day''s entry earns 10 XP');
select public.test_ok((select mood = 4 and learned is null and body = 'A good day' from public.journal_entries), 'empty parts are stored as empty');
select public.test_ok(public.append_journal(current_date, 'learned', 'Recursion') = 0 and public.append_journal(current_date, 'grateful', 'Rain') = 0, 'adding a line pays nothing more');
select public.test_ok((select learned = 'Recursion' and grateful = E'Family\nRain' and mood = 4 from public.journal_entries), 'and joins what the day already says');
select public.test_refused($q$select public.save_journal(current_date, 5, 'Overwrite', null, null)$q$, '%changed somewhere else%', 'a stale device cannot overwrite the day');
select public.test_refused($q$select public.save_journal(current_date, 5, 'Overwrite', null, null, now() - interval '1 hour')$q$, '%changed somewhere else%', 'nor can one that started from an older version');
select public.save_journal(current_date, 5, 'Family', 'Recursion', null, (select updated_at from public.journal_entries where entry_date = current_date));
select public.test_ok((select count(*) = 1 and max(mood) = 5 and max(body) is null from public.journal_entries), 'saving again edits the same day');
delete from public.journal_entries where entry_date = current_date;
select public.test_ok((select count(*) from public.journal_entries) = 0, 'private writing can always be deleted');
select public.test_ok(public.save_journal(current_date, 3, null, null, null) = 0, 'and writing the day again never pays twice');
select public.test_ok(public.save_journal(current_date - 10, 2, null, null, 'Late') = 0, 'an old day can be filled in, without XP');
select public.test_ok(not exists (select 1 from public.xp_ledger where note ilike '%Family%' or note ilike '%good day%'), 'the XP record holds none of the writing');
select public.test_refused('select public.save_journal(current_date + 1, 3, null, null, null)', '%future%', 'no entries in the future');
select public.test_refused('select public.save_journal(current_date - 15, null, null, null, null)', '%check%', 'an empty entry is refused');
select public.test_refused('select public.save_journal(current_date - 15, 9, null, null, null)', '%mood%', 'mood is 1 to 5');
select public.test_refused($q$select public.append_journal(current_date, 'user_id', 'x')$q$, '%Unknown%', 'only the three text parts can be added to');
select public.test_refused($q$insert into public.journal_entries (entry_date, mood) values (current_date - 1, 3)$q$, '%permission denied%', 'entries are written only through the functions');

-- Learning
insert into public.learning_subjects (name) values ('Rust'), ('Piano');
select id as rust from public.learning_subjects where name = 'Rust' \gset
insert into public.study_logs (subject_id, study_date, minutes, note) values (:'rust', current_date, 45, 'Ownership'), (:'rust', current_date - 20, 30, null);
select public.add_card(:'rust', 'What moves a value?', 'Assignment') as card \gset
select public.add_card(:'rust', 'What borrows?', 'An ampersand') as card2 \gset
select public.test_ok((select due_on = current_date + 1 and step = 0 from public.learning_cards where id = :'card'), 'a new question comes back tomorrow');
select public.test_ok(public.review_card(:'card', 'good') = 0 and (select step = 0 from public.learning_cards where id = :'card'), 'it cannot be reviewed early');
reset role;
update public.learning_cards set due_on = current_date;
set role authenticated;
select public.test_ok((select cards = 2 and due = 2 and minutes_week = 45 and minutes_total = 75 from public.learning_summary(current_date) where subject_id = :'rust'), 'a subject is summed up');
select public.test_ok(public.review_card(:'card', 'good') = 0, 'one of two due questions earns nothing yet');
select public.test_ok((select step = 1 and due_on = current_date + 3 and reviews = 1 from public.learning_cards where id = :'card'), 'a known question comes back in three days');
select public.test_ok(public.review_card(:'card2', 'again') = 15, 'clearing the day''s questions earns 15 XP');
select public.test_ok((select step = 0 and due_on = current_date + 1 from public.learning_cards where id = :'card2'), 'a forgotten one comes back tomorrow');
reset role;
update public.learning_cards set due_on = current_date, step = 7 where id = :'card2';
set role authenticated;
select public.test_ok(public.review_card(:'card2', 'easy') = 0, 'the day pays once');
select public.test_ok((select step = 7 and due_on = current_date + 240 from public.learning_cards where id = :'card2'), 'gaps stop at 240 days');
select public.test_refused(format('update public.learning_cards set due_on = current_date where id = %L', :'card'), '%permission denied%', 'the schedule cannot be edited directly');
select public.test_refused(format('select public.review_card(%L, ''great'')', :'card'), '%Unknown%', 'only the three answers count');
select public.test_refused(format('insert into public.study_logs (subject_id, study_date, minutes) values (%L, current_date, 0)', :'rust'), '%minutes%', 'study time must be real');

-- Someone else, and nobody
select set_config('levi.church', :'church', false), set_config('levi.visit', (select id::text from public.place_visits limit 1), false),
  set_config('levi.rust', :'rust', false), set_config('levi.card', :'card', false);
select set_config('request.jwt.claim.sub', '77777777-7777-4777-8777-777777777772', false);
select public.test_ok((select count(*) from public.places) + (select count(*) from public.place_visits) + (select count(*) from public.journal_entries)
  + (select count(*) from public.learning_subjects) + (select count(*) from public.study_logs) + (select count(*) from public.learning_cards)
  + (select count(*) from public.place_summary()) + (select count(*) from public.learning_summary(current_date)) = 0, 'another player sees none of it');
select public.test_refused($q$select public.check_in(current_setting('levi.church')::uuid)$q$, '%not found%', 'another player cannot check in');
select public.test_refused($q$select public.undo_visit(current_setting('levi.visit')::uuid)$q$, '%not found%', 'another player cannot undo a visit');
select public.test_refused($q$select public.add_card(current_setting('levi.rust')::uuid, 'q', 'a')$q$, '%not found%', 'another player cannot add a question');
select public.test_refused($q$select public.review_card(current_setting('levi.card')::uuid, 'good')$q$, '%not found%', 'another player cannot answer one');
select public.test_refused($q$insert into public.study_logs (subject_id, study_date, minutes) values (current_setting('levi.rust')::uuid, current_date, 5)$q$, '%row-level security%', 'another player cannot log study time there');
set role anon;
select public.test_refused('select * from public.journal_entries', '%permission denied%', 'anon cannot read the journal');
select public.test_refused('select * from public.places', '%permission denied%', 'anon cannot read places');
select public.test_refused('select * from public.learning_cards', '%permission denied%', 'anon cannot read questions');
select public.test_refused('select public.save_journal(current_date, 3, null, null, null)', '%permission denied%', 'anon cannot write a journal');
reset role;
select public.test_ok(not has_function_privilege('authenticated', 'public.journal_award(uuid, date)', 'execute'), 'nobody can award journal XP directly');
drop function public.test_ok(boolean, text);
drop function public.test_refused(text, text, text);
