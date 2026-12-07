drop policy temp_anon_read_board on public.boards;
drop policy temp_anon_read_columns on public.columns;
drop policy temp_anon_read_cards on public.cards;
drop policy temp_anon_insert_cards on public.cards;
drop policy temp_anon_update_cards on public.cards;

revoke all on public.boards, public.columns, public.cards, public.board_members from public, anon;
-- PostgreSQL table ACLs and column ACLs are separate.
revoke insert (id, column_id, title, position), update (column_id, position) on public.cards from anon;
revoke execute on function public.kanban_add_card(uuid, uuid, text),
  public.kanban_move_card(uuid, uuid, uuid) from public, anon;
drop function public.temp_kanban_add_card(uuid, uuid, text);
drop function public.temp_kanban_move_card(uuid, uuid, uuid);

create function kanban_private.require_board_owner(p_board_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if not exists (
    select 1
    from public.board_members
    where board_id = p_board_id and user_id = (select auth.uid()) and role = 'owner'
  ) then
    raise exception 'Only the board owner can manage members' using errcode = '42501';
  end if;
end;
$function$;

revoke execute on function kanban_private.require_board_owner(uuid) from public, anon, authenticated;

create or replace function kanban_private.invite_member(p_board_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  invitee_id uuid;
begin
  perform kanban_private.require_board_owner(p_board_id);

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

create function kanban_private.remove_member(p_board_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform kanban_private.require_board_owner(p_board_id);

  delete from public.board_members as membership
  using auth.users as account
  where membership.board_id = p_board_id
    and membership.user_id = account.id
    and membership.role = 'member'
    and not account.is_sso_user
    and lower(account.email) = lower(btrim(p_email));

  if not found then
    raise exception 'No removable member for that email' using errcode = 'P0002';
  end if;
end;
$function$;

create function public.kanban_remove_member(p_board_id uuid, p_email text)
returns void
language sql
security invoker
set search_path = ''
as 'select kanban_private.remove_member(p_board_id, p_email)';

revoke execute on function kanban_private.remove_member(uuid, text),
  public.kanban_remove_member(uuid, text) from public, anon, authenticated;
grant execute on function kanban_private.remove_member(uuid, text),
  public.kanban_remove_member(uuid, text) to authenticated;
