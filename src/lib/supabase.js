import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

// 환경변수가 없으면 데모 모드(서버 없이 이 기기에만 저장)로 동작합니다.
export const isDemo = !url || !key
export const supabase = isDemo ? null : createClient(url, key)
