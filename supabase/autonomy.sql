-- =============================================================
-- 센티플랜 v3: AI 의존도 줄이기 (AI 도움 단계)
-- 1 코치 · 2 피드백 · 3 질문 · 4 자립
-- Supabase > SQL Editor 에 붙여넣고 [Run]. 여러 번 실행해도 안전해요.
-- =============================================================
alter table public.profiles add column if not exists ai_level smallint not null default 1 check (ai_level between 1 and 4);
grant update (ai_level) on public.profiles to authenticated;
