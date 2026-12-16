-- 10장 팀 칸반 보드(team-kanban) 데이터베이스 스키마·RLS 정책·RPC 함수 참고 SQL
-- [실습 09]~[실습 10]을 마친 최종 상태의 테이블, 행 수준 보안(RLS), Realtime, RPC 함수를 정의합니다.
-- 수파베이스 대시보드 SQL Editor에서 실행하면 ch10/team-kanban/ 앱을 바로 연결해 시험할 수 있습니다.
-- (책의 [실습 09]~[실습 10]을 순서대로 따라 하면 코덱스가 @Supabase 플러그인으로 이 구성을 직접 생성합니다.)

create extension if not exists pgcrypto;

-- 1. 테이블 정의
create table if not exists public.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.board_members (
  board_id uuid not null references public.boards(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create table if not exists public.columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  unique (board_id, position)
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references public.columns(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  unique (column_id, position)
);

create table if not exists public.board_invitations (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards(id) on delete cascade,
  board_title text not null,
  email text not null,
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.board_revisions (
  board_id uuid primary key references public.boards(id) on delete cascade,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);

-- 2. RLS 활성화 및 테이블 권한 최소화 (비로그인 anon 전면 차단, 쓰기는 검증된 RPC 경유)
alter table public.boards enable row level security;
alter table public.board_members enable row level security;
alter table public.columns enable row level security;
alter table public.cards enable row level security;
alter table public.board_invitations enable row level security;
alter table public.board_revisions enable row level security;

revoke all on public.boards, public.board_members, public.columns, public.cards,
  public.board_invitations, public.board_revisions from public, anon, authenticated;

grant select on public.boards, public.board_members, public.columns, public.cards,
  public.board_invitations, public.board_revisions to authenticated;

-- 3. RLS 정책 (책 10.3 기준: cards 테이블은 INSERT·UPDATE·SELECT 3개만 두고 삭제는 RLS 기본값으로 차단)
create policy "멤버만 보드 읽기" on public.boards
  for select to authenticated
  using (
    exists (
      select 1 from public.board_members m
      where m.board_id = boards.id
        and m.user_id = auth.uid()
    )
  );

create policy "본인 멤버십 읽기" on public.board_members
  for select to authenticated
  using (user_id = auth.uid());

create policy "멤버만 컬럼 읽기" on public.columns
  for select to authenticated
  using (
    exists (
      select 1 from public.board_members m
      where m.board_id = columns.board_id
        and m.user_id = auth.uid()
    )
  );

create policy "멤버만 카드 읽기" on public.cards
  for select to authenticated
  using (
    exists (
      select 1 from public.columns c
      join public.board_members m on m.board_id = c.board_id
      where c.id = cards.column_id
        and m.user_id = auth.uid()
    )
  );

create policy "멤버만 카드 추가" on public.cards
  for insert to authenticated
  with check (
    exists (
      select 1 from public.columns c
      join public.board_members m on m.board_id = c.board_id
      where c.id = cards.column_id
        and m.user_id = auth.uid()
    )
  );

create policy "멤버만 카드 수정" on public.cards
  for update to authenticated
  using (
    exists (
      select 1 from public.columns c
      join public.board_members m on m.board_id = c.board_id
      where c.id = cards.column_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.columns c
      join public.board_members m on m.board_id = c.board_id
      where c.id = cards.column_id
        and m.user_id = auth.uid()
    )
  );

create policy "본인 이메일 초대 읽기" on public.board_invitations
  for select to authenticated
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or exists (
      select 1 from public.board_members m
      where m.board_id = board_invitations.board_id
        and m.user_id = auth.uid()
        and m.role = 'owner'
    )
  );

create policy "멤버만 리비전 읽기" on public.board_revisions
  for select to authenticated
  using (
    exists (
      select 1 from public.board_members m
      where m.board_id = board_revisions.board_id
        and m.user_id = auth.uid()
    )
  );

-- 4. 데이터베이스 함수(RPC)
create or replace function public.create_team_board(p_title text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_board_id uuid;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  insert into public.boards (title)
  values (trim(p_title))
  returning id into v_board_id;

  insert into public.board_members (board_id, user_id, role)
  values (v_board_id, v_user_id, 'owner');

  insert into public.columns (board_id, title, position)
  values
    (v_board_id, '할 일', 0),
    (v_board_id, '진행 중', 1),
    (v_board_id, '완료', 2);

  insert into public.board_revisions (board_id)
  values (v_board_id);

  return v_board_id;
end;
$$;

create or replace function public.invite_explicit_board_member(p_board_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_board_title text;
  v_invite_id uuid;
begin
  if v_user_id is null or not exists (
    select 1 from public.board_members
    where board_id = p_board_id and user_id = v_user_id and role = 'owner'
  ) then
    raise exception '보드 소유자만 멤버를 초대할 수 있습니다.' using errcode = '42501';
  end if;

  select title into v_board_title from public.boards where id = p_board_id;

  insert into public.board_invitations (board_id, board_title, email, invited_by)
  values (p_board_id, v_board_title, lower(trim(p_email)), v_user_id)
  returning id into v_invite_id;

  return v_invite_id;
end;
$$;

create or replace function public.accept_board_invitation(p_invite_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_board_id uuid;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  select board_id into v_board_id
  from public.board_invitations
  where id = p_invite_id
    and lower(email) = v_email
    and accepted_at is null;

  if v_board_id is null then
    raise exception '수락할 수 있는 초대가 없습니다.' using errcode = '42501';
  end if;

  insert into public.board_members (board_id, user_id, role)
  values (v_board_id, v_user_id, 'member')
  on conflict (board_id, user_id) do nothing;

  update public.board_invitations
  set accepted_at = now()
  where id = p_invite_id;

  return v_board_id;
end;
$$;

create or replace function public.save_board_card(
  p_board_id uuid,
  p_card_id uuid,
  p_column_id uuid,
  p_title text default null,
  p_before_card_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_target_board uuid;
  v_existing_board uuid;
  v_existing_column uuid;
  v_existing_title text;
  v_ordered uuid[];
  v_idx integer;
  v_pos integer;
begin
  if v_user_id is null or not exists (
    select 1 from public.board_members
    where board_id = p_board_id and user_id = v_user_id
  ) then
    raise exception '보드 멤버만 카드를 변경할 수 있습니다.' using errcode = '42501';
  end if;

  select board_id into v_target_board from public.columns where id = p_column_id;
  if v_target_board is null or v_target_board <> p_board_id then
    raise exception '대상 컬럼이 이 보드에 속하지 않습니다.' using errcode = '42501';
  end if;

  select c.board_id, cd.column_id, cd.title
    into v_existing_board, v_existing_column, v_existing_title
  from public.cards cd
  join public.columns c on c.id = cd.column_id
  where cd.id = p_card_id;

  if v_existing_board is not null and v_existing_board <> p_board_id then
    raise exception '다른 보드의 카드는 옮길 수 없습니다.' using errcode = '22023';
  end if;

  if v_existing_column is null then
    if p_title is null or trim(p_title) = '' then
      raise exception '새 카드 제목이 필요합니다.' using errcode = '22023';
    end if;
    select coalesce(max(position) + 1, 0) into v_pos from public.cards where column_id = p_column_id;
    insert into public.cards (id, column_id, title, position)
    values (p_card_id, p_column_id, trim(p_title), v_pos);
  else
    -- 임시 오프셋으로 위치 충돌 방지 후 대상 컬럼 순서 재정렬
    update public.cards set position = position + 100000 where column_id in (v_existing_column, p_column_id);

    update public.cards
    set column_id = p_column_id,
        title = coalesce(nullif(trim(p_title), ''), v_existing_title),
        position = 999999
    where id = p_card_id;

    if v_existing_column <> p_column_id then
      with reordered as (
        select id, row_number() over (order by position, created_at) - 1 as new_pos
        from public.cards
        where column_id = v_existing_column
      )
      update public.cards c set position = r.new_pos from reordered r where c.id = r.id;
    end if;

    select array_agg(id order by position, created_at)
      into v_ordered
    from public.cards
    where column_id = p_column_id and id <> p_card_id;

    v_ordered := coalesce(v_ordered, array[]::uuid[]);
    if p_before_card_id is not null and p_before_card_id = any(v_ordered) then
      v_idx := array_position(v_ordered, p_before_card_id);
      v_ordered := v_ordered[1:v_idx - 1] || p_card_id || v_ordered[v_idx:array_length(v_ordered, 1)];
    else
      v_ordered := v_ordered || p_card_id;
    end if;

    for v_idx in 1..array_length(v_ordered, 1) loop
      update public.cards set position = v_idx - 1 where id = v_ordered[v_idx];
    end loop;
  end if;

  update public.board_revisions
  set revision = revision + 1, updated_at = now()
  where board_id = p_board_id;
end;
$$;

create or replace function public.create_board_card(
  p_board_id uuid,
  p_card_id uuid,
  p_column_id uuid,
  p_title text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.save_board_card(p_board_id, p_card_id, p_column_id, p_title, null);
end;
$$;

revoke all on function public.create_team_board(text) from public, anon;
revoke all on function public.invite_explicit_board_member(uuid, text) from public, anon;
revoke all on function public.accept_board_invitation(uuid) from public, anon;
revoke all on function public.save_board_card(uuid, uuid, uuid, text, uuid) from public, anon;
revoke all on function public.create_board_card(uuid, uuid, uuid, text) from public, anon;

grant execute on function public.create_team_board(text) to authenticated;
grant execute on function public.invite_explicit_board_member(uuid, text) to authenticated;
grant execute on function public.accept_board_invitation(uuid) to authenticated;
grant execute on function public.save_board_card(uuid, uuid, uuid, text, uuid) to authenticated;
grant execute on function public.create_board_card(uuid, uuid, uuid, text) to authenticated;

-- 5. Realtime 구독 대상 등록 (Supabase 프로젝트에 supabase_realtime publication이 있을 때 실행)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'board_revisions'
    ) then
      alter publication supabase_realtime add table public.board_revisions;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'board_invitations'
    ) then
      alter publication supabase_realtime add table public.board_invitations;
    end if;
  end if;
end;
$$;
