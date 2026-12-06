-- Split bills (migration 20261206120000).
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
  ('99999999-9999-4999-8999-999999999991', 'split-a@example.test'),
  ('99999999-9999-4999-8999-999999999992', 'split-b@example.test') on conflict (id) do nothing;

set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);

select public.split_bill(60000, array['Arun', ' Priya ', 'arun', ''], 'Food', 'Dinner') as dinner \gset
select public.test_ok((select amount_minor = 20000 and kind = 'expense' and category = 'food' and note = 'Dinner' from public.money_entries where id = :'dinner'), 'your share is saved as spending');
select public.test_ok((select count(*) = 2 and sum(amount_minor) = 40000 and bool_and(settled_on is null) from public.money_shares where entry_id = :'dinner'), 'each person owes an equal share');
select public.test_ok((select string_agg(person, ',' order by person) = 'Arun,Priya' from public.money_shares where entry_id = :'dinner'), 'names are trimmed and repeats dropped');
select public.split_bill(1000, array['A', 'B'], null, null) as odd \gset
select public.test_ok((select amount_minor = 334 and category = 'other' from public.money_entries where id = :'odd') and (select sum(amount_minor) = 666 from public.money_shares where entry_id = :'odd'), 'what does not split evenly is yours');
select public.test_ok(not exists (select 1 from public.xp_ledger where user_id = '99999999-9999-4999-8999-999999999991'), 'splitting earns no XP');

select public.test_refused($q$select public.split_bill(600, array[]::text[])$q$, '%who you split%', 'a split needs someone');
select public.test_refused($q$select public.split_bill(600, array['  '])$q$, '%who you split%', 'blank names are not people');
select public.test_refused($q$select public.split_bill(0, array['A'])$q$, '%amount%', 'a split needs an amount');
select public.test_refused($q$select public.split_bill(1, array['A'])$q$, '%too small%', 'a paisa cannot be split');
select public.test_refused($q$select public.split_bill(600, array['A'], 'food', null, current_date + 30)$q$, '%future%', 'no bills in the future');
select public.test_refused($q$select public.split_bill(600, array[repeat('x', 61)])$q$, '%60 characters%', 'names stay short');
select public.test_refused(format('insert into public.money_shares (entry_id, person, amount_minor) values (%L, %L, 100)', :'dinner', 'Sam'), '%permission denied%', 'shares are written only by split_bill');
select public.test_refused(format('update public.money_shares set amount_minor = 1 where entry_id = %L', :'dinner'), '%permission denied%', 'an amount owed cannot be edited');

update public.money_shares set settled_on = current_date where entry_id = :'dinner' and person = 'Arun';
select public.test_ok((select count(*) = 1 from public.money_shares where settled_on is null and entry_id = :'dinner'), 'a share can be marked paid back');

select set_config('levi.dinner', :'dinner', false);
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999992', false);
select public.test_ok((select count(*) from public.money_shares) = 0, 'another player sees no shares');
update public.money_shares set settled_on = current_date;
reset role;
select public.test_ok((select count(*) = 1 from public.money_shares where settled_on is null and entry_id = current_setting('levi.dinner')::uuid), 'and cannot mark them paid');
set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999991', false);
delete from public.money_entries where id = :'dinner';
select public.test_ok(not exists (select 1 from public.money_shares where entry_id = :'dinner'), 'deleting the spending deletes what was owed for it');
set role anon;
select public.test_refused('select * from public.money_shares', '%permission denied%', 'anon cannot read shares');
select public.test_refused($q$select public.split_bill(600, array['A'])$q$, '%permission denied%', 'anon cannot split');
reset role;
drop function public.test_ok(boolean, text);
drop function public.test_refused(text, text, text);
