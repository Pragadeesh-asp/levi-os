-- Personal setup (migration 20261207120000).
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
  ('99999999-9999-4999-8999-999999999981', 'setup-a@example.test'),
  ('99999999-9999-4999-8999-999999999982', 'setup-b@example.test') on conflict (id) do nothing;
select public.test_ok((select onboarded_at is null from public.profiles where id = '99999999-9999-4999-8999-999999999981'), 'a new account has not done the welcome yet');

set role authenticated;
select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999981', false);
select public.test_ok((select onboarded_at is null from public.profiles), 'the player can read their own welcome state');
select public.finish_welcome();
select public.test_ok((select onboarded_at is not null from public.profiles), 'finishing the welcome is remembered');
select public.test_refused($q$update public.profiles set onboarded_at = null$q$, '%permission denied%', 'the welcome state is only set through finish_welcome');

insert into public.spending_categories (name, icon, color, words) values ('petrol', 'fuel', '#3fb68b', array['fuel', 'diesel']) returning id as petrol \gset
insert into public.spending_categories (name) values ('snacks');
select public.test_ok((select count(*) = 2 from public.spending_categories), 'categories are saved');
select public.test_refused($q$insert into public.spending_categories (name) values ('Petrol')$q$, '%check%', 'names are stored in lower case only');
select public.test_refused($q$insert into public.spending_categories (name) values ('snacks')$q$, '%duplicate%', 'a name is used once per player');
select public.test_refused($q$insert into public.spending_categories (name, color) values ('x', 'red')$q$, '%check%', 'a colour is a hex code');
select public.test_refused($q$update public.spending_categories set name = 'fuel'$q$, '%permission denied%', 'names change only through rename');

insert into public.money_entries (kind, amount_minor, category, entry_date) values ('expense', 50000, 'petrol', current_date), ('expense', 3000, 'snacks', current_date);
insert into public.money_budgets (category, limit_minor) values ('petrol', 300000);
select public.rename_spending_category(:'petrol', '  Fuel   Bill ');
select public.test_ok((select name = 'fuel bill' from public.spending_categories where id = :'petrol'), 'a rename tidies the name');
select public.test_ok((select count(*) = 1 from public.money_entries where category = 'fuel bill') and not exists (select 1 from public.money_entries where category = 'petrol'), 'a rename moves the entries');
select public.test_ok((select count(*) = 1 from public.money_budgets where category = 'fuel bill'), 'and the spending limit');
select public.test_refused(format($q$select public.rename_spending_category(%L, 'snacks')$q$, :'petrol'), '%already have a category%', 'a rename never merges two categories');
select public.test_refused(format($q$select public.rename_spending_category(%L, '  ')$q$, :'petrol'), '%1 to 40%', 'a rename needs a name');

select set_config('request.jwt.claim.sub', '99999999-9999-4999-8999-999999999982', false);
select public.test_ok((select count(*) = 0 from public.spending_categories), 'another player sees no categories');
select public.test_refused(format($q$select public.rename_spending_category(%L, 'mine')$q$, :'petrol'), '%no longer exists%', 'and cannot rename them');
delete from public.spending_categories;
reset role;
select public.test_ok((select count(*) = 2 from public.spending_categories where user_id = '99999999-9999-4999-8999-999999999981'), 'or delete them');
set role anon;
select public.test_refused('select * from public.spending_categories', '%permission denied%', 'anon cannot read categories');
select public.test_refused('select public.finish_welcome()', '%permission denied%', 'anon cannot finish a welcome');
reset role;
drop function public.test_ok(boolean, text);
drop function public.test_refused(text, text, text);
