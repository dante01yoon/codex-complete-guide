create schema if not exists kanban_private;
revoke all on schema kanban_private from public, anon, authenticated;
grant usage on schema kanban_private to authenticated;

create table public.board_members (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create index board_members_by_user on public.board_members (user_id, board_id);
create unique index board_members_one_owner on public.board_members (board_id) where role = 'owner';

alter table public.board_members enable row level security;
revoke all on public.board_members from public, anon, authenticated;
revoke all on public.boards, public.columns, public.cards from authenticated;
grant select on public.board_members, public.boards, public.columns, public.cards to authenticated;
grant insert (id, column_id, title, position), update (column_id, position) on public.cards to authenticated;

create policy members_read_own_membership on public.board_members for select to authenticated
using (user_id = (select auth.uid()));

create policy members_read_boards on public.boards for select to authenticated
using (id in (select board_id from public.board_members where user_id = (select auth.uid())));

create policy members_read_columns on public.columns for select to authenticated
using (board_id in (select board_id from public.board_members where user_id = (select auth.uid())));

create policy members_read_cards on public.cards for select to authenticated
using (column_id in (select id from public.columns));

create policy members_add_cards on public.cards for insert to authenticated
with check (column_id in (select id from public.columns) and char_length(btrim(title)) between 1 and 120);

create policy members_move_cards on public.cards for update to authenticated
using (column_id in (select id from public.columns))
with check (column_id in (select id from public.columns));

-- Privileged operations live outside the schemas exposed through the Data API.
create function kanban_private.create_board(p_title text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_id uuid := auth.uid();
  new_board_id uuid;
begin
  if actor_id is null then
    raise exception 'Sign-in required' using errcode = '42501';
  end if;
  if p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 80 then
    raise exception 'Board title must be 1 to 80 characters' using errcode = '22023';
  end if;
  insert into public.boards (title) values (pg_catalog.btrim(p_title)) returning id into new_board_id;
  insert into public.board_members (board_id, user_id, role) values (new_board_id, actor_id, 'owner');
  insert into public.columns (board_id, title, position)
  values (new_board_id, '할 일', 0), (new_board_id, '진행 중', 1), (new_board_id, '완료', 2);
  return new_board_id;
end;
$function$;

create function kanban_private.invite_member(p_board_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitee_id uuid;
begin
  if not exists (
    select 1 from public.board_members
    where board_id = p_board_id and user_id = auth.uid() and role = 'owner'
  ) then
    raise exception 'Only the board owner can invite members' using errcode = '42501';
  end if;
  select id into invitee_id from auth.users
  where lower(email) = lower(btrim(p_email))
    and email_confirmed_at is not null and not is_sso_user and not is_anonymous;

  if invitee_id is null then
    raise exception 'No confirmed account for that email' using errcode = 'P0002';
  end if;

  insert into public.board_members (board_id, user_id, role)
  values (p_board_id, invitee_id, 'member')
  on conflict (board_id, user_id) do nothing;
end;
$function$;

create function public.kanban_create_board(p_title text)
returns uuid language sql security invoker set search_path = ''
as 'select kanban_private.create_board(p_title)';

create function public.kanban_invite_member(p_board_id uuid, p_email text)
returns void language sql security invoker set search_path = ''
as 'select kanban_private.invite_member(p_board_id, p_email)';

revoke execute on function kanban_private.create_board(text), kanban_private.invite_member(uuid, text),
  public.kanban_create_board(text), public.kanban_invite_member(uuid, text)
from public, anon, authenticated;
grant execute on function kanban_private.create_board(text), kanban_private.invite_member(uuid, text),
  public.kanban_create_board(text), public.kanban_invite_member(uuid, text)
to authenticated;

-- Use the existing atomic card operations for both roles and keep the demo RPC names available.
alter function public.temp_kanban_add_card(uuid, uuid, text) rename to kanban_add_card;
alter function public.temp_kanban_move_card(uuid, uuid, uuid) rename to kanban_move_card;
grant execute on function public.kanban_add_card(uuid, uuid, text), public.kanban_move_card(uuid, uuid, uuid)
to authenticated;

create function public.temp_kanban_add_card(p_card_id uuid, p_column_id uuid, p_title text)
returns void language sql security invoker set search_path = ''
as 'select public.kanban_add_card(p_card_id, p_column_id, p_title)';

create function public.temp_kanban_move_card(p_card_id uuid, p_column_id uuid, p_before_card_id uuid)
returns void language sql security invoker set search_path = ''
as 'select public.kanban_move_card(p_card_id, p_column_id, p_before_card_id)';

revoke execute on function public.temp_kanban_add_card(uuid, uuid, text), public.temp_kanban_move_card(uuid, uuid, uuid)
from public, anon, authenticated;
grant execute on function public.temp_kanban_add_card(uuid, uuid, text), public.temp_kanban_move_card(uuid, uuid, uuid)
to anon;
