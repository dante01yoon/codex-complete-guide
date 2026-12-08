-- Seed one demo board and scope the anonymous prototype to its rows.
with demo_board as (
  insert into public.boards (id, title)
  values ('9bd67968-01c2-4eea-861c-34efda0f5057', '우리 팀 보드')
  returning id
)
insert into public.columns (board_id, title, position)
select demo_board.id, lane.title, lane.position
from demo_board
cross join (values ('할 일', 0), ('진행 중', 1), ('완료', 2)) as lane(title, position);

revoke all on public.boards, public.columns, public.cards from anon;
grant select on public.boards, public.columns, public.cards to anon;
grant insert (id, column_id, title, position), update (column_id, position) on public.cards to anon;

create policy temp_anon_read_board on public.boards for select to anon
using (id = '9bd67968-01c2-4eea-861c-34efda0f5057');

create policy temp_anon_read_columns on public.columns for select to anon
using (board_id = '9bd67968-01c2-4eea-861c-34efda0f5057');

create policy temp_anon_read_cards on public.cards for select to anon
using (column_id in (select id from public.columns where board_id = '9bd67968-01c2-4eea-861c-34efda0f5057'));

create policy temp_anon_insert_cards on public.cards for insert to anon
with check (
  column_id in (select id from public.columns where board_id = '9bd67968-01c2-4eea-861c-34efda0f5057')
  and char_length(btrim(title)) between 1 and 120
);

create policy temp_anon_update_cards on public.cards for update to anon
using (column_id in (select id from public.columns where board_id = '9bd67968-01c2-4eea-861c-34efda0f5057'))
with check (column_id in (select id from public.columns where board_id = '9bd67968-01c2-4eea-861c-34efda0f5057'));

create function public.temp_kanban_add_card(p_card_id uuid, p_column_id uuid, p_title text)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  -- The add and move RPCs serialize changes to the demo board.
  perform pg_catalog.pg_advisory_xact_lock(728541103, 1);
  if exists (select 1 from public.cards where id = p_card_id) then
    return;
  end if;

  insert into public.cards (id, column_id, title, position)
  select p_card_id, p_column_id, btrim(p_title), coalesce(max(position) + 1, 0)
  from public.cards
  where column_id = p_column_id;
end;
$function$;

create function public.temp_kanban_move_card(p_card_id uuid, p_column_id uuid, p_before_card_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  source_column_id uuid;
  insertion_index integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(728541103, 1);

  select column_id into strict source_column_id from public.cards where id = p_card_id;
  if not exists (select 1 from public.columns where id = p_column_id) then
    raise exception 'Destination column is unavailable';
  end if;
  if p_before_card_id = p_card_id and source_column_id = p_column_id then
    return;
  end if;

  -- Resolve the drop target against the current order, excluding the moving card.
  if p_before_card_id is null then
    select count(*)::integer into insertion_index
    from public.cards
    where column_id = p_column_id and id <> p_card_id;
  else
    select count(*)::integer into insertion_index
    from public.cards as target
    join public.cards as earlier
      on earlier.column_id = target.column_id and earlier.position < target.position
    where target.id = p_before_card_id and target.column_id = p_column_id and earlier.id <> p_card_id;

    if not exists (
      select 1 from public.cards where id = p_before_card_id and column_id = p_column_id
    ) then
      raise exception 'Drop target has moved';
    end if;
  end if;

  -- Update both lists in a single statement so the deferrable unique constraint
  -- checks the resulting order after all affected rows have been assigned.
  with ranked as (
    select id, column_id, (row_number() over (partition by column_id order by position) - 1)::integer as position
    from public.cards
    where column_id in (source_column_id, p_column_id) and id <> p_card_id
  ),
  reordered as (
    select id, column_id,
      position + (column_id = p_column_id and position >= insertion_index)::integer as position
    from ranked
    union all
    select p_card_id, p_column_id, insertion_index
  )
  update public.cards as card
  set column_id = reordered.column_id, position = reordered.position
  from reordered
  where card.id = reordered.id
    and (card.column_id, card.position) is distinct from (reordered.column_id, reordered.position);
end;
$function$;

revoke execute on function public.temp_kanban_add_card(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.temp_kanban_move_card(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.temp_kanban_add_card(uuid, uuid, text) to anon;
grant execute on function public.temp_kanban_move_card(uuid, uuid, uuid) to anon;
