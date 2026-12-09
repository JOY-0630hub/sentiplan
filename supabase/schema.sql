-- =============================================================
-- 센티플랜 (Sentiplan) Supabase 스키마
-- Supabase 대시보드 > SQL Editor 에 전체를 붙여넣고 [Run] 하세요.
-- 여러 번 실행해도 안전하도록 작성했습니다.
--
-- 개인정보 원칙 (사업계획서의 "온디바이스 AI"):
--   * 일기 본문, 기상 심박수 원본, 감정 설문 원본은 서버에 저장하지 않습니다.
--     (브라우저 기기 안 localStorage 에만 저장)
--   * 서버에는 기기에서 계산된 결과(활동 포인트 AP, 기분 단계)와
--     일정·퀘스트·캐릭터 경험치·친구에게 공유한 감정 날씨만 저장합니다.
-- =============================================================

-- 1) 프로필 ---------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nickname    text not null default '새싹',
  friend_code text not null unique,
  xp          integer not null default 0 check (xp >= 0),
  ai_enabled  boolean not null default true,   -- false = 자기주도 모드 (AI 추천 끔)
  created_at  timestamptz not null default now()
);

-- 회원가입 시 프로필 자동 생성
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nickname, friend_code)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'nickname', ''), '새싹'),
    upper(substr(md5(random()::text || clock_timestamp()::text || new.id::text), 1, 8))
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) 아침 체크인 (기기에서 계산된 결과만) ------------------------
create table if not exists public.checkins (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  date       date not null,
  ap         smallint not null check (ap between 0 and 100),  -- 활동 포인트
  mood       smallint not null check (mood between 1 and 5),  -- 1 매우 지침 ~ 5 매우 좋음
  created_at timestamptz not null default now(),
  unique (user_id, date)
);

-- 3) 일정 (할 일) ---------------------------------------------
create table if not exists public.tasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title      text not null check (char_length(title) between 1 and 120),
  difficulty smallint not null default 2 check (difficulty between 1 and 3), -- 1 가벼움 2 보통 3 집중
  due_date   date not null default current_date,
  done       boolean not null default false,
  done_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tasks_user_date on public.tasks (user_id, due_date);

-- 4) 나만의 퀘스트 --------------------------------------------
create table if not exists public.quests (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  title      text not null check (char_length(title) between 1 and 80),
  target     smallint not null default 7 check (target between 1 and 100),
  progress   smallint not null default 0 check (progress >= 0),
  created_at timestamptz not null default now()
);

-- 5) 친구 (양방향으로 두 줄 저장) --------------------------------
create table if not exists public.friendships (
  user_id    uuid not null references auth.users(id) on delete cascade,
  friend_id  uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- 6) 친구에게 공유하는 오늘의 상태 (달성률은 공유하지 않음) ---------
create table if not exists public.shared_status (
  user_id    uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  weather    text not null check (weather in ('sunny','partly','cloudy','rainy','storm')),
  resting    boolean not null default false,  -- "오늘은 쉬어가요"
  message    text check (char_length(message) <= 60),
  updated_at timestamptz not null default now()
);

-- 7) 응원 ----------------------------------------------------
create table if not exists public.cheers (
  id         uuid primary key default gen_random_uuid(),
  from_id    uuid not null references auth.users(id) on delete cascade default auth.uid(),
  to_id      uuid not null references auth.users(id) on delete cascade,
  emoji      text not null check (emoji in ('👏','🫶','☕','🌱','💤')),
  created_at timestamptz not null default now()
);

-- -------------------------------------------------------------
-- 친구 여부 확인 / 친구 추가 함수
-- -------------------------------------------------------------
create or replace function public.is_friend(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.friendships
    where user_id = auth.uid() and friend_id = other
  );
$$;

create or replace function public.add_friend(code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target public.profiles;
begin
  if me is null then raise exception '로그인이 필요해요'; end if;
  select * into target from public.profiles where friend_code = upper(trim(code));
  if target.id is null then raise exception '친구 코드를 찾을 수 없어요'; end if;
  if target.id = me then raise exception '내 코드는 추가할 수 없어요'; end if;
  insert into public.friendships (user_id, friend_id) values (me, target.id), (target.id, me)
  on conflict do nothing;
  return json_build_object('id', target.id, 'nickname', target.nickname);
end $$;

revoke all on function public.add_friend(text) from public, anon;
grant execute on function public.add_friend(text) to authenticated;
revoke all on function public.is_friend(uuid) from public, anon;
grant execute on function public.is_friend(uuid) to authenticated;

-- -------------------------------------------------------------
-- Row Level Security: 모든 테이블 잠금 후 필요한 것만 허용
-- -------------------------------------------------------------
alter table public.profiles      enable row level security;
alter table public.checkins      enable row level security;
alter table public.tasks         enable row level security;
alter table public.quests        enable row level security;
alter table public.friendships   enable row level security;
alter table public.shared_status enable row level security;
alter table public.cheers        enable row level security;

-- profiles: 본인 전체, 친구는 조회만 (xp 등은 앱에서 닉네임만 사용)
drop policy if exists "profiles self or friend read" on public.profiles;
create policy "profiles self or friend read" on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_friend(id));
drop policy if exists "profiles self update" on public.profiles;
create policy "profiles self update" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
-- 친구 코드는 사용자가 바꿀 수 없도록 수정 가능한 컬럼을 제한
revoke update on public.profiles from authenticated, anon;
grant update (nickname, xp, ai_enabled) on public.profiles to authenticated;

-- checkins / tasks / quests: 본인 것만
do $$
declare t text;
begin
  foreach t in array array['checkins','tasks','quests'] loop
    execute format('drop policy if exists "%1$s own" on public.%1$s', t);
    execute format(
      'create policy "%1$s own" on public.%1$s for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- friendships: 내 목록 보기, 친구 끊기(양쪽 줄 모두 삭제 가능)
drop policy if exists "friendships read" on public.friendships;
create policy "friendships read" on public.friendships
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "friendships delete" on public.friendships;
create policy "friendships delete" on public.friendships
  for delete to authenticated using (user_id = auth.uid() or friend_id = auth.uid());

-- shared_status: 본인 쓰기, 본인+친구 읽기
drop policy if exists "status read" on public.shared_status;
create policy "status read" on public.shared_status
  for select to authenticated using (user_id = auth.uid() or public.is_friend(user_id));
drop policy if exists "status write" on public.shared_status;
create policy "status write" on public.shared_status
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- cheers: 친구에게만 보내기, 보낸/받은 사람만 읽기
drop policy if exists "cheers read" on public.cheers;
create policy "cheers read" on public.cheers
  for select to authenticated using (from_id = auth.uid() or to_id = auth.uid());
drop policy if exists "cheers send" on public.cheers;
create policy "cheers send" on public.cheers
  for insert to authenticated with check (from_id = auth.uid() and public.is_friend(to_id));

-- 테이블 권한 (새 Supabase 프로젝트는 자동으로 주지 않아요. supabase/grants.sql 과 같은 내용)
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant update (nickname, xp, ai_enabled) on public.profiles to authenticated;
grant select, insert, update, delete on public.checkins, public.tasks, public.quests to authenticated;
grant select, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.shared_status to authenticated;
grant select, insert on public.cheers to authenticated;

-- =============================================================
-- v2: 중장기 목표 + AI 아침 계획 (supabase/goals.sql 과 같은 내용)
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

-- v3: AI 도움 단계 (supabase/autonomy.sql 과 같은 내용)
alter table public.profiles add column if not exists ai_level smallint not null default 1 check (ai_level between 1 and 4);
grant update (ai_level) on public.profiles to authenticated;
