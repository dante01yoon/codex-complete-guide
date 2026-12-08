-- Run against the current schema as a database administrator. All fixtures roll back.
-- Positive writes use the application's RPC. Existing-card title edits are explicit
-- acceptance checks, so a missing edit path fails independently of the RLS checks.
begin;

create temporary table authorization_results (
  actor text not null,
  capability text not null,
  check_name text not null,
  expected text not null,
  actual text not null,
  detail text
) on commit drop;

grant insert on authorization_results to authenticated, anon;

create function pg_temp.check_authorization(
  actor text, capability text, check_name text, statement text, expected text
) returns void language plpgsql security invoker as $$
declare
  actual text;
  detail text;
begin
  begin
    execute statement into actual;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate, detail = message_text;
  end;

  insert into pg_temp.authorization_results
  values (actor, capability, check_name, expected, coalesce(actual, '(no result)'), detail);
end;
$$;

create function pg_temp.change_card(
  board_id uuid, card_id uuid, lane_id uuid, title text, expected_title text
) returns text language plpgsql security invoker as $$
begin
  perform public.save_board_card(board_id, card_id, lane_id, title, null);

  if exists (
    select from public.cards as card
    where card.id = card_id and card.column_id = lane_id and card.title = expected_title
  ) then
    return 'saved';
  end if;

  return 'row did not match';
end;
$$;

do $test$
declare
  owner_id uuid := gen_random_uuid();
  member_id uuid := gen_random_uuid();
  outsider_id uuid := gen_random_uuid();
  board uuid;
  other_board uuid;
  todo_lane uuid;
  doing_lane uuid;
  other_lane uuid;
  original_card uuid;
  other_card uuid;
  actor record;
  new_card uuid;
begin
  insert into auth.users (id, email, email_confirmed_at)
  select id, id::text || '@authz.example.test', now()
  from unnest(array[owner_id, member_id, outsider_id]) as ids(id);

  insert into public.boards (title) values ('Authorization fixture A') returning id into board;
  insert into public.boards (title) values ('Authorization fixture B') returning id into other_board;
  insert into public.board_members (board_id, user_id, role)
  values (board, owner_id, 'owner'), (board, member_id, 'member'), (other_board, outsider_id, 'owner');
  insert into public.board_revisions (board_id) values (board), (other_board);

  insert into public.columns (board_id, title, position)
  values (board, 'To do', 0) returning id into todo_lane;
  insert into public.columns (board_id, title, position)
  values (board, 'Doing', 1) returning id into doing_lane;
  insert into public.columns (board_id, title, position)
  values (other_board, 'To do', 0) returning id into other_lane;

  insert into public.cards (column_id, title, position)
  values (todo_lane, 'Existing card A', 0) returning id into original_card;
  insert into public.cards (column_id, title, position)
  values (other_lane, 'Existing card B', 0) returning id into other_card;

  for actor in
    select * from (values
      ('owner', 'authenticated', owner_id, true),
      ('member', 'authenticated', member_id, true),
      ('nonmember', 'authenticated', outsider_id, false),
      ('anonymous', 'anon', null::uuid, false)
    ) as actors(name, db_role, user_id, allowed)
  loop
    execute format('set local role %I', actor.db_role);
    perform set_config('request.jwt.claim.sub', coalesce(actor.user_id::text, ''), true);
    perform set_config('request.jwt.claims', jsonb_build_object('sub', actor.user_id, 'role', actor.db_role)::text, true);

    perform pg_temp.check_authorization(actor.name, 'visibility', 'read board',
      format('select count(*)::text from public.boards where id = %L', board),
      case when actor.db_role = 'anon' then '42501' when actor.allowed then '1' else '0' end);
    perform pg_temp.check_authorization(actor.name, 'visibility', 'read columns',
      format('select count(*)::text from public.columns where id in (%L, %L)', todo_lane, doing_lane),
      case when actor.db_role = 'anon' then '42501' when actor.allowed then '2' else '0' end);
    perform pg_temp.check_authorization(actor.name, 'visibility', 'read card',
      format('select count(*)::text from public.cards where id = %L', original_card),
      case when actor.db_role = 'anon' then '42501' when actor.allowed then '1' else '0' end);
    perform pg_temp.check_authorization(actor.name, 'visibility', 'read realtime revision',
      format('select count(*)::text from public.board_revisions where board_id = %L', board),
      case when actor.db_role = 'anon' then '42501' when actor.allowed then '1' else '0' end);

    new_card := gen_random_uuid();
    perform pg_temp.check_authorization(actor.name, 'card writes', 'add card',
      format('select pg_temp.change_card(%L, %L, %L, %L, %L)', board, new_card, todo_lane, 'Added card', 'Added card'),
      case when actor.allowed then 'saved' else '42501' end);
    perform pg_temp.check_authorization(actor.name, 'card writes', 'move card',
      format('select pg_temp.change_card(%L, %L, %L, null, %L)', board,
        case when actor.allowed then new_card else original_card end, doing_lane,
        case when actor.allowed then 'Added card' else 'Existing card A' end),
      case when actor.allowed then 'saved' else '42501' end);
    perform pg_temp.check_authorization(actor.name, 'title editing', 'change existing card title',
      format('select pg_temp.change_card(%L, %L, %L, %L, %L)', board,
        case when actor.allowed then new_card else original_card end,
        case when actor.allowed then doing_lane else todo_lane end,
        'Renamed card', 'Renamed card'),
      case when actor.allowed then 'saved' else '42501' end);

    if actor.allowed then
      perform pg_temp.check_authorization(actor.name, 'board isolation', 'read card on another board',
        format('select count(*)::text from public.cards where id = %L', other_card), '0');
      perform pg_temp.check_authorization(actor.name, 'board isolation', 'use a different board as destination',
        format('select pg_temp.change_card(%L, %L, %L, null, %L)', board, new_card, other_lane, 'Added card'), '42501');
      perform pg_temp.check_authorization(actor.name, 'board isolation', 'move a card from another board',
        format('select pg_temp.change_card(%L, %L, %L, null, %L)', board, other_card, doing_lane, 'Existing card B'), '22023');
    else
      perform pg_temp.check_authorization(actor.name, 'card writes', 'direct card update',
        format('update public.cards set title = %L where id = %L returning title', 'Unauthorized edit', original_card), '42501');
    end if;

    reset role;
  end loop;
end;
$test$;

with actor_counts as (
  select actor, count(*) filter (where expected = actual) as passed,
    count(*) filter (where expected <> actual) as failed
  from authorization_results
  group by actor
)
select
  case when bool_and(expected = actual) then 'PASS' else 'FAIL' end as overall,
  count(*) filter (where expected = actual) as passed,
  count(*) filter (where expected <> actual) as failed,
  (select jsonb_agg(to_jsonb(actor_counts) order by actor) from actor_counts) as by_actor,
  coalesce(
    jsonb_agg(jsonb_build_object(
      'actor', actor, 'capability', capability, 'check', check_name,
      'expected', expected, 'actual', actual, 'detail', detail
    ) order by actor, check_name) filter (where expected <> actual),
    '[]'::jsonb
  ) as failures
from authorization_results;

rollback;
