-- Money and lists (migration 20261204120000).
\set ON_ERROR_STOP on
create or replace function public.test_ok(p_ok boolean, p_label text)
returns void language plpgsql as $$
begin
  if p_ok is distinct from true then raise exception 'ASSERTION FAILED: %', p_label; end if;
  raise notice 'ok - %', p_label;
end $$;
-- Runs a statement that must fail with a message like p_like.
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
  ('88888888-8888-4888-8888-888888888881', 'money-a@example.test'),
  ('88888888-8888-4888-8888-888888888882', 'money-b@example.test') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888881', false);

-- Money
insert into public.money_entries (kind, amount_minor, category, note, entry_date) values
  ('expense', 8000, 'food', 'coffee', '2026-12-04'), ('expense', 12050, 'food', null, '2026-12-01'),
  ('expense', 50000, 'transport', null, '2026-11-30'), ('income', 5000000, 'salary', null, '2026-12-01');
select public.test_ok((select total_minor = 20050 and entries = 2 from public.money_totals('2026-12-01', '2026-12-31') where category = 'food'), 'a month adds up per category, to the paisa');
select public.test_ok((select count(*) from public.money_totals('2026-11-01', '2026-12-31')) = 3
  and (select min(month) from public.money_totals('2026-11-01', '2026-12-31')) = '2026-11-01', 'totals are grouped by calendar month');
select public.test_refused($q$insert into public.money_entries (kind, amount_minor, category, entry_date) values ('expense', 0, 'food', current_date)$q$, '%amount_minor%', 'a zero amount is refused');
select public.test_refused($q$insert into public.money_entries (kind, amount_minor, category, entry_date) values ('expense', -5, 'food', current_date)$q$, '%amount_minor%', 'a negative amount is refused');
select public.test_refused($q$insert into public.money_entries (kind, amount_minor, category, entry_date) values ('expense', 5, 'Food', current_date)$q$, '%category%', 'categories are stored one way only');
select public.test_refused($q$insert into public.money_entries (user_id, kind, amount_minor, category, entry_date) values ('88888888-8888-4888-8888-888888888882', 'expense', 5, 'food', current_date)$q$, '%permission denied%', 'nobody can write an entry for someone else');
insert into public.money_budgets (category, limit_minor) values ('food', 500000);
insert into public.money_budgets (category, limit_minor) values ('food', 600000)
  on conflict (user_id, category) do update set limit_minor = excluded.limit_minor;
select public.test_ok((select limit_minor from public.money_budgets) = 600000, 'a category keeps one monthly limit');

-- To buy
insert into public.list_items (kind, title, price_minor) values ('buy', 'Desk lamp', 150000);
select id as lamp from public.list_items where title = 'Desk lamp' \gset
select public.test_ok(public.finish_list_item(:'lamp', null, 139900) = 0, 'buying something earns no XP');
select public.test_ok((select amount_minor = 139900 and category = 'shopping' and note = 'Desk lamp' from public.money_entries where list_item_id = :'lamp'), 'and records what was paid');
select public.finish_list_item(:'lamp', null, 139900);
select public.test_ok((select count(*) from public.money_entries where list_item_id = :'lamp') = 1, 'finishing twice records it once');
select public.reopen_list_item(:'lamp');
select public.test_ok((select status = 'planned' and finished_on is null from public.list_items where id = :'lamp')
  and not exists (select 1 from public.money_entries where list_item_id = :'lamp'), 'reopening removes that spending');
select public.finish_list_item(:'lamp');
select public.test_ok(not exists (select 1 from public.money_entries where list_item_id = :'lamp'), 'a price is optional when buying');
delete from public.list_items where id = :'lamp';
select public.test_ok(not exists (select 1 from public.list_items where id = :'lamp'), 'a bought item can be deleted');

-- To read and watch
insert into public.list_items (kind, title, format, progress_total) values
  ('read', 'Atomic Habits', 'book', 320), ('read', 'A long article', 'article', null), ('read', 'No notes', 'book', null);
insert into public.list_items (kind, title, format) values ('watch', 'Interstellar', 'film'), ('watch', 'Dune', 'film');
select id as book from public.list_items where title = 'Atomic Habits' \gset
select id as article from public.list_items where title = 'A long article' \gset
select id as plain from public.list_items where title = 'No notes' \gset
select id as film from public.list_items where title = 'Interstellar' \gset
update public.list_items set progress_current = 50, status = 'active' where id = :'book';
select public.test_ok(public.finish_list_item(:'book', 'Small habits compound.') = 100, 'a finished book with a takeaway earns 100 XP');
select public.test_ok((select progress_current = 320 and takeaway is not null and finished_on is not null from public.list_items where id = :'book'), 'and is complete to the last page');
select public.reopen_list_item(:'book');
select public.test_ok(public.finish_list_item(:'book', 'Again.') = 0, 'reading it again never pays twice');
select public.test_ok(public.finish_list_item(:'article', 'Short.') = 20, 'an article earns 20 XP');
select public.test_ok(public.finish_list_item(:'plain') = 0, 'no takeaway, no XP');
select public.test_ok(public.finish_list_item(:'film', 'Great') = 0, 'watching earns no XP');
select public.test_ok((select sum(amount) from public.xp_ledger) = 120, 'the XP ledger holds exactly those two awards');
select public.test_refused(format('delete from public.list_items where id = %L', :'book'), '%stays on your record%', 'a book that earned XP cannot be deleted');
select public.test_refused($q$insert into public.list_items (kind, title, status) values ('read', 'x', 'done')$q$, '%permission denied%', 'nothing can be created already finished');
select public.test_refused($q$update public.list_items set status = 'done' where title = 'Dune'$q$, '%check%', 'an item cannot be marked finished around the function');
select public.test_refused($q$update public.list_items set takeaway = 'x' where title = 'Dune'$q$, '%permission denied%', 'nor can a takeaway be written around it');
select public.test_refused($q$insert into public.list_items (kind, title, url) values ('read', 'x', 'javascript:alert(1)')$q$, '%url%', 'only web links are accepted');
select public.test_refused($q$insert into public.list_items (kind, title, price_minor) values ('read', 'x', 100)$q$, '%check%', 'only things to buy have a price');
select public.test_refused($q$select public.finish_list_item((select id from public.list_items where title = 'Dune'), null, 100)$q$, '%Only things to buy%', 'watching something cannot record spending');

-- Savings
insert into public.savings_goals (name, target_minor, target_date) values ('Laptop', 100000, '2027-06-01');
select id as goal from public.savings_goals \gset
select public.test_ok(public.add_saving(:'goal', 60000) = 0, 'a deposit below the target earns nothing yet');
select public.test_refused(format('select public.add_saving(%L, -60001)', :'goal'), '%more than you saved%', 'you cannot take out more than you saved');
select public.add_saving(:'goal', -10000);
select public.test_ok((select saved_minor from public.savings_progress) = 50000, 'what is saved is the sum of the deposits');
select public.test_ok(public.add_saving(:'goal', 50000) = 200, 'reaching the goal earns 200 XP');
select public.test_ok((select reached_on is not null from public.savings_goals), 'and is dated');
select public.add_saving(:'goal', -50000);
select public.test_ok(public.add_saving(:'goal', 50000) = 0, 'reaching it again never pays twice');
select public.test_refused(format('delete from public.savings_goals where id = %L', :'goal'), '%stays on your record%', 'a reached goal cannot be deleted');
select public.test_refused(format('insert into public.savings_deposits (goal_id, amount_minor, saved_on) values (%L, 5, current_date)', :'goal'), '%permission denied%', 'deposits are written only by add_saving');
insert into public.savings_goals (name, target_minor) values ('Trip', 5000);
delete from public.savings_goals where name = 'Trip';
select public.test_ok((select count(*) from public.savings_goals) = 1, 'a goal that was not reached can be deleted');

-- Someone else, and nobody
select set_config('levi.goal', :'goal', false), set_config('levi.film', :'film', false);
select set_config('request.jwt.claim.sub', '88888888-8888-4888-8888-888888888882', false);
select public.test_ok((select count(*) from public.money_entries) + (select count(*) from public.money_budgets)
  + (select count(*) from public.list_items) + (select count(*) from public.savings_goals)
  + (select count(*) from public.savings_deposits) + (select count(*) from public.savings_progress)
  + (select count(*) from public.money_totals('2026-01-01', '2026-12-31')) = 0, 'another player sees none of it');
select public.test_refused($q$select public.add_saving(current_setting('levi.goal')::uuid, 5)$q$, '%not found%', 'another player cannot add to the goal');
select public.test_refused($q$select public.finish_list_item(current_setting('levi.film')::uuid)$q$, '%not found%', 'another player cannot finish the item');
select public.test_refused($q$select public.reopen_list_item(current_setting('levi.film')::uuid)$q$, '%not finished%', 'another player cannot reopen the item');
set role anon;
select public.test_refused('select * from public.money_entries', '%permission denied%', 'anon cannot read money');
select public.test_refused('select * from public.list_items', '%permission denied%', 'anon cannot read lists');
select public.test_refused('select * from public.savings_progress', '%permission denied%', 'anon cannot read savings');
select public.test_refused($q$select * from public.money_totals('2026-01-01', '2026-12-31')$q$, '%permission denied%', 'anon cannot ask for totals');
select public.test_refused($q$select public.add_saving(gen_random_uuid(), 5)$q$, '%permission denied%', 'anon cannot save');
reset role;
drop function public.test_ok(boolean, text);
drop function public.test_refused(text, text, text);
