-- Run this file in one database session as a role that can set anon/authenticated.
-- It uses the three confirmed test accounts and rolls back every fixture write.
create or replace function pg_temp.check_board_rls()
returns table (actor text, operation text, expected text, actual text, passed boolean)
language plpgsql
as $test$
declare
  alice_id uuid;
  bob_id uuid;
  carol_id uuid;
  shared_board uuid := gen_random_uuid();
  shared_from uuid := gen_random_uuid();
  shared_to uuid := gen_random_uuid();
  shared_card uuid := gen_random_uuid();
  new_shared_card uuid := gen_random_uuid();
  demo_board constant uuid := '9bd67968-01c2-4eea-861c-34efda0f5057';
  demo_from uuid;
  demo_to uuid;
  demo_card uuid := gen_random_uuid();
  new_demo_card uuid := gen_random_uuid();
  identity record;
  probe record;
  obtained text;
  observed boolean;
  results jsonb := '[]'::jsonb;
begin
  select id into strict alice_id from auth.users where email = 'alice@team-kanban.example.com';
  select id into strict bob_id from auth.users where email = 'bob@team-kanban.example.com';
  select id into strict carol_id from auth.users where email = 'carol@team-kanban.example.com';

  begin
    insert into public.boards (id, title) values (shared_board, 'RLS transaction fixture');
    insert into public.board_members (board_id, user_id, role)
    values (shared_board, alice_id, 'owner'), (shared_board, bob_id, 'member');
    insert into public.columns (id, board_id, title, position)
    values (shared_from, shared_board, '할 일', 0), (shared_to, shared_board, '완료', 1);
    insert into public.cards (id, column_id, title, position)
    values (shared_card, shared_from, 'RLS card fixture', 0);

    select id into strict demo_from from public.columns where board_id = demo_board and position = 0;
    select id into strict demo_to from public.columns where board_id = demo_board and position = 1;
    insert into public.cards (id, column_id, title, position)
    select demo_card, demo_from, 'RLS demo fixture', coalesce(max(position) + 1, 0)
    from public.cards where column_id = demo_from;

    for identity in
      select * from (values
        ('alice', 'authenticated', alice_id, true, true),
        ('bob', 'authenticated', bob_id, true, false),
        ('carol', 'authenticated', carol_id, false, false),
        ('anon', 'anon', null::uuid, false, false)
      ) as actors(label, db_role, user_id, member, owner)
    loop
      for probe in
        select * from (values
          ('shared.board.read', identity.member,
            format('select exists (select 1 from public.boards where id=%L)', shared_board), null::text, null::uuid),
          ('shared.columns.read', identity.member,
            format('select exists (select 1 from public.columns where id=%L)', shared_from), null, null),
          ('shared.cards.read', identity.member,
            format('select exists (select 1 from public.cards where id=%L)', shared_card), null, null),
          ('shared.membership.read_own', identity.member,
            format('select exists (select 1 from public.board_members where board_id=%L)', shared_board), null, null),
          ('shared.cards.add', identity.member,
            format('select public.kanban_add_card(%L,%L,%L)', new_shared_card, shared_from, 'RLS write'),
            format('select exists (select 1 from public.cards where id=%L and column_id=%L)', new_shared_card, shared_from), null),
          ('shared.cards.move', identity.member,
            format('select public.kanban_move_card(%L,%L,null)', shared_card, shared_to),
            format('select exists (select 1 from public.cards where id=%L and column_id=%L)', shared_card, shared_to), null),
          ('shared.members.invite', identity.owner,
            format('select public.kanban_invite_member(%L,%L)', shared_board, 'carol@team-kanban.example.com'),
            format('select exists (select 1 from public.boards where id=%L)', shared_board), carol_id),
          ('shared.members.remove', identity.owner,
            format('select public.kanban_remove_member(%L,%L)', shared_board, 'bob@team-kanban.example.com'),
            format('select not exists (select 1 from public.boards where id=%L)
                    and not exists (select 1 from public.cards where id=%L)', shared_board, shared_card), bob_id),
          ('shared.owner.remove_self', false,
            format('select public.kanban_remove_member(%L,%L)', shared_board, 'alice@team-kanban.example.com'),
            'select true', null),
          ('demo.board.read', false,
            format('select exists (select 1 from public.boards where id=%L)', demo_board), null, null),
          ('demo.columns.read', false,
            format('select exists (select 1 from public.columns where id=%L)', demo_from), null, null),
          ('demo.cards.read', false,
            format('select exists (select 1 from public.cards where id=%L)', demo_card), null, null),
          ('demo.cards.add', false,
            format('select public.kanban_add_card(%L,%L,%L)', new_demo_card, demo_from, 'RLS demo write'),
            format('select exists (select 1 from public.cards where id=%L and column_id=%L)', new_demo_card, demo_from), null),
          ('demo.cards.move', false,
            format('select public.kanban_move_card(%L,%L,null)', demo_card, demo_to),
            format('select exists (select 1 from public.cards where id=%L and column_id=%L)', demo_card, demo_to), null)
        ) as probes(label, allowed, statement, verification, verify_as)
        where probes.label <> 'shared.owner.remove_self' or identity.owner
      loop
        begin
          perform set_config('request.jwt.claim.sub', coalesce(identity.user_id::text, ''), true);
          perform set_config('request.jwt.claims',
            jsonb_build_object('sub', identity.user_id, 'role', identity.db_role)::text, true);
          execute format('set local role %I', identity.db_role);
          if probe.verification is null then
            execute probe.statement into observed;
            obtained := case when observed then 'ALLOW' else 'DENY' end;
          else
            execute probe.statement;
            execute 'reset role';
            if probe.verify_as is not null then
              perform set_config('request.jwt.claim.sub', probe.verify_as::text, true);
              perform set_config('request.jwt.claims',
                jsonb_build_object('sub', probe.verify_as, 'role', 'authenticated')::text, true);
              execute 'set local role authenticated';
            end if;
            execute probe.verification into observed;
            obtained := case when observed then 'ALLOW' else 'NO_EFFECT' end;
          end if;
          raise sqlstate 'ZX001';
        exception
          when sqlstate 'ZX001' then null;
          when insufficient_privilege or no_data_found then obtained := 'DENY';
          when undefined_function then obtained := 'MISSING';
          when others then obtained := 'ERROR ' || sqlstate;
        end;

        results := results || jsonb_build_object(
          'actor', identity.label,
          'operation', probe.label,
          'expected', case when probe.allowed then 'ALLOW' else 'DENY' end,
          'actual', obtained
        );
      end loop;
    end loop;
    raise sqlstate 'ZX002';
  exception when sqlstate 'ZX002' then null;
  end;

  return query select r.actor, r.operation, r.expected, r.actual, r.expected = r.actual
  from jsonb_to_recordset(results) as r(actor text, operation text, expected text, actual text);
end;
$test$;

select * from pg_temp.check_board_rls();
