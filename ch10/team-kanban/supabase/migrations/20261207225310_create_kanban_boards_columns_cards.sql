create table public.boards (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  created_at timestamptz not null default now()
);

create table public.columns (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.boards (id) on delete restrict,
  title text not null,
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  constraint columns_board_position_key unique (board_id, position) deferrable initially immediate
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  column_id uuid not null references public.columns (id) on delete restrict,
  title text not null,
  description text,
  position integer not null check (position >= 0),
  created_at timestamptz not null default now(),
  constraint cards_column_position_key unique (column_id, position) deferrable initially immediate
);

alter table public.boards enable row level security;
alter table public.columns enable row level security;
alter table public.cards enable row level security;
