-- 센티플랜: 로그인한 사용자(익명 포함)가 테이블을 쓸 수 있도록 권한 주기
-- 새 Supabase 프로젝트는 테이블 권한을 자동으로 주지 않아서 "permission denied for table ..." 가 나요.
-- 실제로 누가 어떤 줄을 볼 수 있는지는 schema.sql 의 RLS 정책이 정해요.
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant update (nickname, xp, ai_enabled) on public.profiles to authenticated;
grant select, insert, update, delete on public.checkins, public.tasks, public.quests to authenticated;
grant select, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.shared_status to authenticated;
grant select, insert on public.cheers to authenticated;
grant select, insert, update, delete on public.goals to authenticated;  -- v2 (goals.sql 실행 후)
grant update (ai_level) on public.profiles to authenticated;  -- v3 (autonomy.sql 실행 후)
