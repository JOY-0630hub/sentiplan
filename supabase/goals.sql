-- =============================================================
-- 센티플랜 v2: 중장기 목표 + AI 아침 계획
-- Supabase > SQL Editor 에 붙여넣고 [Run]. 여러 번 실행해도 안전해요.
-- =============================================================

-- 1) 중장기 목표 (중간 단계 milestones 는 JSON 배열로 함께 저장)
create table if not exists public.goals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title      text not null check (char_length(title) between 1 and 120),
  why        text check (char_length(why) <= 300),
  deadline   date not null,
  milestones jsonb not null default '[]'::jsonb,  -- [{id,title,due,done}]
  routine    jsonb,                                -- {title, minutes, perWeek}
  status     text not null default 'active' check (status in ('active','done','paused')),
  created_at timestamptz not null default now()
);
create index if not exists goals_user on public.goals (user_id);

-- 2) 할 일에 목표 연결 + AI 가 붙인 이유 + 예상 시간
alter table public.tasks add column if not exists goal_id uuid references public.goals(id) on delete set null;
alter table public.tasks add column if not exists reason  text check (char_length(reason) <= 120);
alter table public.tasks add column if not exists minutes smallint check (minutes between 1 and 600);

-- 3) 아침 체크인에 그날의 AI 계획을 저장
alter table public.checkins add column if not exists plan jsonb;

-- 4) 권한: 본인 것만
alter table public.goals enable row level security;
drop policy if exists "goals own" on public.goals;
create policy "goals own" on public.goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.goals to authenticated;
