import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase, isDemo } from './lib/supabase'
import { db } from './lib/db'
import { AppContext } from './AppContext'
import TodayPage from './pages/TodayPage'
import DiaryPage from './pages/DiaryPage'
import GrowthPage from './pages/GrowthPage'
import FriendsPage from './pages/FriendsPage'
import SettingsPage from './pages/SettingsPage'
import GoalsPage, { GoalForm } from './pages/GoalsPage'
import { Icon } from './Icons'
import { applyFx, FX_DEFAULT } from './lib/fx'

const TABS = [
  { id: 'today', label: '오늘', icon: 'today', Page: TodayPage },
  { id: 'goals', label: '목표', icon: 'goals', Page: GoalsPage },
  { id: 'diary', label: '다이어리', icon: 'diary', Page: DiaryPage },
  { id: 'growth', label: '성장', icon: 'growth', Page: GrowthPage },
  { id: 'friends', label: '친구', icon: 'friends', Page: FriendsPage },
]
const PAGES = { ...Object.fromEntries(TABS.map((t) => [t.id, t.Page])), settings: SettingsPage }

export default function App() {
  const [session, setSession] = useState(isDemo ? { user: { id: 'demo', email: 'demo' } } : undefined)
  const [profile, setProfile] = useState(null)
  const [tab, setTab] = useState('today')
  const [toast, setToast] = useState(null)
  const [authError, setAuthError] = useState(null)
  const [onboarding, setOnboarding] = useState(false)
  const resetTried = useRef(false)
  const [fx, setFx] = useState(() => document.documentElement.dataset.fx)
  const toggleFx = () => {
    const next = fx === 'off' ? (localStorage.getItem('sentiplan:fx-last') || FX_DEFAULT) : 'off'
    if (fx !== 'off') localStorage.setItem('sentiplan:fx-last', fx)
    applyFx(next)
    setFx(next)
  }

  useEffect(() => {
    if (isDemo) return
    // 회원가입·로그인 없이 시작: 세션이 없으면 이 기기용 익명 계정을 자동으로 만들어요.
    // (Supabase > Authentication > Sign In / Providers 에서 Anonymous sign-ins 를 켜 두어야 해요)
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) return setSession(data.session)
      const { data: anon, error } = await supabase.auth.signInAnonymously()
      if (error) return setAuthError(error.message)
      setSession(anon.session)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => { if (s) setSession(s) })
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user?.id

  useEffect(() => {
    if (!uid) { setProfile(null); return }
    db.getProfile(uid)
      .then(async (p) => {
        if (p) {
          // 처음 들어온 사람은 중장기 목표부터 세워요
          if (!localStorage.getItem(`sentiplan:${uid}:onboarded`)) {
            db.listGoals(uid).then((g) => { if (!g.length) setOnboarding(true) }).catch(() => {})
          }
          return setProfile(p)
        }
        // 프로필이 없는 예전 세션(예: 이메일 계정)이면 한 번만 새 익명 계정으로 다시 시작해요.
        if (isDemo || resetTried.current) return setAuthError('프로필을 만들지 못했어요.')
        resetTried.current = true
        await supabase.auth.signOut()
        const { data, error } = await supabase.auth.signInAnonymously()
        if (error) return setAuthError(error.message)
        setSession(data.session)
      })
      .catch((e) => setAuthError(e.message))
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
    () => ({ uid, session, profile, setProfile, notify, award, setTab, fx, setFx }),
    [uid, session, profile, notify, award, fx],
  )

  if (authError) {
    return (
      <div className="splash">
        <div className="auth-hero">
          <p>지금은 센티플랜을 열 수 없어요.</p>
          <p className="small muted">잠시 뒤 다시 열어 주세요. ({authError})</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => window.location.reload()}>다시 시도</button>
            {!isDemo && (
              <button className="btn primary" onClick={async () => { await supabase.auth.signOut(); window.location.reload() }}>새로 시작하기</button>
            )}
          </div>
        </div>
      </div>
    )
  }
  if (!session) return <div className="splash">센티플랜</div>
  if (!profile) return <div className="splash">불러오는 중…</div>

  const Page = PAGES[tab]
  const finishOnboarding = () => { localStorage.setItem(`sentiplan:${uid}:onboarded`, '1'); setOnboarding(false) }

  if (onboarding) {
    return (
      <AppContext.Provider value={ctx}>
        <div className="shell">
          <div className="moon-intro" aria-hidden="true"><span /></div>
          <header className="topbar"><span className="brand">센티플랜</span></header>
          <main className="content stack">
            <section className="card stack">
              <h2>컨디션만큼 하루를 담는 플래너</h2>
              <ol className="intro-steps small">
                <li><strong>아침 1분</strong> · 오늘 일정을 적고, 심박과 기분으로 컨디션(AP)을 재요.</li>
                <li><strong>오늘 계획</strong> · 컨디션만큼만 일을 담고, 목표를 위한 한 걸음을 끼워 넣어요.</li>
                <li><strong>저녁 일기</strong> · 감정을 적어 두면 다음 날 아침 계획에 반영돼요.</li>
              </ol>
            </section>
            <h1 className="page-title">먼저, 이루고 싶은 목표 하나</h1>
            <p className="muted">3개월이나 6개월 뒤에 이루고 싶은 것을 적어 주세요. 먼저 직접 단계로 나눠 보고, 필요하면 AI 안과 비교해요.</p>
            <GoalForm cancelLabel="나중에 할게요" onSaved={finishOnboarding} onCancel={finishOnboarding} />
          </main>
          {toast && <div className="toast" key={toast.id} role="status">{toast.text}</div>}
        </div>
      </AppContext.Provider>
    )
  }

  return (
    <AppContext.Provider value={ctx}>
      <div className="shell">
        <div className="moon-intro" aria-hidden="true"><span /></div>
        <header className="topbar">
          <span className="brand">센티플랜</span>
          <span className="row">
            {isDemo && <span className="demo-tag">데모 모드</span>}
            <button className="fx-toggle" aria-pressed={fx !== 'off'} onClick={toggleFx}>
              <Icon name="brush" size={18} />{fx === 'off' ? '감성 켜기' : '감성 끄기'}
            </button>
            <button className={`icon-btn${tab === 'settings' ? ' on' : ''}`} aria-label="설정" onClick={() => setTab('settings')}><Icon name="settings" /></button>
          </span>
        </header>
        <main className="content">
          <Page />
        </main>
        <nav className="tabbar" aria-label="메뉴">
          {TABS.map((t) => (
            <button key={t.id} className={t.id === tab ? 'active' : ''} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} />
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
