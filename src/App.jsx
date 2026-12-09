import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, isDemo } from './lib/supabase'
import { db } from './lib/db'
import { AppContext } from './AppContext'
import AuthPage from './pages/AuthPage'
import TodayPage from './pages/TodayPage'
import DiaryPage from './pages/DiaryPage'
import GrowthPage from './pages/GrowthPage'
import FriendsPage from './pages/FriendsPage'
import SettingsPage from './pages/SettingsPage'

const TABS = [
  { id: 'today', label: '오늘', icon: '🗓️', Page: TodayPage },
  { id: 'diary', label: '다이어리', icon: '📔', Page: DiaryPage },
  { id: 'growth', label: '성장', icon: '🌱', Page: GrowthPage },
  { id: 'friends', label: '친구', icon: '🫶', Page: FriendsPage },
  { id: 'settings', label: '설정', icon: '⚙️', Page: SettingsPage },
]

export default function App() {
  const [session, setSession] = useState(isDemo ? { user: { id: 'demo', email: 'demo' } } : undefined)
  const [profile, setProfile] = useState(null)
  const [tab, setTab] = useState('today')
  const [toast, setToast] = useState(null)

  useEffect(() => {
    if (isDemo) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user?.id

  useEffect(() => {
    if (!uid) { setProfile(null); return }
    db.getProfile(uid).then(setProfile).catch((e) => notify(e.message))
  }, [uid])

  // action: { label, run } 을 주면 토스트에 '되돌리기' 같은 버튼이 붙어요.
  const notify = useCallback((text, action) => {
    setToast({ text, action, id: Date.now() })
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), toast.action ? 5000 : 2600)
    return () => clearTimeout(t)
  }, [toast])

  // 경험치 지급: 실패에 대한 감점은 없습니다.
  const award = useCallback(async (amount, reason) => {
    setProfile((p) => (p ? { ...p, xp: p.xp + amount } : p))
    notify(`+${amount} XP · ${reason}`)
    try {
      const latest = await db.getProfile(uid)
      const saved = await db.updateProfile(uid, { xp: latest.xp + amount })
      setProfile(saved)
    } catch (e) {
      notify(e.message)
    }
  }, [uid, notify])

  const ctx = useMemo(
    () => ({ uid, session, profile, setProfile, notify, award, setTab }),
    [uid, session, profile, notify, award],
  )

  if (session === undefined) return <div className="splash">센티플랜</div>
  if (!session) return <AuthPage />
  if (!profile) return <div className="splash">불러오는 중…</div>

  const { Page } = TABS.find((t) => t.id === tab)

  return (
    <AppContext.Provider value={ctx}>
      <div className="shell">
        <header className="topbar">
          <span className="brand">Sentiplan<span className="spark">✦</span></span>
          {isDemo && <span className="pill pill-warn">데모 모드</span>}
        </header>
        <main className="content">
          <Page />
        </main>
        <nav className="tabbar" aria-label="메뉴">
          {TABS.map((t) => (
            <button key={t.id} className={t.id === tab ? 'active' : ''} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <span aria-hidden>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
        {toast && (
          <div className="toast" key={toast.id} role="status">
            {toast.text}
            {toast.action && (
              <button className="undo" onClick={() => { setToast(null); toast.action.run() }}>{toast.action.label}</button>
            )}
          </div>
        )}
      </div>
    </AppContext.Provider>
  )
}
