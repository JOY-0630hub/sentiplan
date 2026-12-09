import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { levelInfo, XP } from '../lib/growth'
import { device } from '../lib/device'
import { today, prettyDate } from '../lib/date'
import { aiLevel, LEVELS, autonomyStats, levelSuggestion, weekStart } from '../lib/autonomy'
import { goalSnapshot, weeklyInsight } from '../lib/ai'

export default function GrowthPage() {
  const { uid, profile, notify, award } = useApp()
  const info = levelInfo(profile.xp)
  const [quests, setQuests] = useState([])
  const [title, setTitle] = useState('')
  const [target, setTarget] = useState(7)

  useEffect(() => {
    db.listQuests(uid).then(setQuests).catch((e) => notify(e.message))
  }, [uid, notify])

  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      const q = await db.addQuest(uid, { title: title.trim(), target })
      setQuests([...quests, q])
      setTitle('')
    } catch (err) { notify(err.message) }
  }
  async function step(q) {
    if (q.progress >= q.target) return
    try {
      const row = await db.updateQuest(uid, q.id, { progress: q.progress + 1 })
      setQuests(quests.map((x) => (x.id === q.id ? row : x)))
      await award(XP.quest, row.progress >= row.target ? '퀘스트 완료! 🎉' : '퀘스트 한 걸음')
    } catch (err) { notify(err.message) }
  }
  async function remove(q) {
    try {
      await db.deleteQuest(uid, q.id)
      setQuests(quests.filter((x) => x.id !== q.id))
    } catch (err) { notify(err.message) }
  }

  return (
    <div className="stack">
      <h1 className="page-title">나의 성장</h1>
      <section className="card character">
        <div className="buddy" aria-hidden>{info.stage.emoji}</div>
        <div className="grow">
          <div className="small muted">센티 · {info.stage.name}</div>
          <h2>Lv.{info.level}</h2>
          <div className="bar"><span style={{ width: `${info.progress * 100}%` }} /></div>
          <p className="small muted num">다음 레벨까지 {info.toNext} XP · 누적 {profile.xp} XP</p>
        </div>
      </section>

      <AutonomyCard />
      <WeeklyReview />

      <details className="card">
        <summary><h2 style={{ margin: 0 }}>경험치 받는 법</h2></summary>
        <ul className="rewards small">
          <li>아침 체크인 +{XP.checkin} · 스스로 짠 계획 +{XP.selfPlan}</li>
          <li>주간 회고 +{XP.weekly}</li>
          <li>할 일 완료 +{XP.task[1]}~{XP.task[3]}</li>
          <li>일기 기록 +{XP.diary} · 감정 흘려보내기 +{XP.purify}</li>
          <li>쉬어가기 선언 +{XP.rest} · 내일로 미루기 +{XP.postpone}</li>
        </ul>
        <p className="small muted">실패해도 경험치는 줄지 않아요. 쉬는 것도 성장이에요.</p>
      </details>

      <section className="card">
        <h2>나만의 퀘스트</h2>
        <form className="row" onSubmit={add}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 아침 스트레칭" maxLength={80} />
          <select value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="목표 횟수">
            {[3, 5, 7, 14, 30].map((n) => <option key={n} value={n}>{n}회</option>)}
          </select>
          <button className="btn primary">만들기</button>
        </form>
        <ul className="quests">
          {quests.map((q) => (
            <li key={q.id}>
              <div className="grow">
                <div>{q.title} {q.progress >= q.target && '🎉'}</div>
                <div className="bar thin"><span style={{ width: `${(q.progress / q.target) * 100}%` }} /></div>
                <div className="small muted num">{q.progress} / {q.target}</div>
              </div>
              <button className="btn small" onClick={() => step(q)} disabled={q.progress >= q.target}>+1</button>
              <button className="btn ghost small" aria-label="삭제" onClick={() => remove(q)}>✕</button>
            </li>
          ))}
          {!quests.length && <li className="muted">스스로 정한 작은 목표를 퀘스트로 만들어 보세요.</li>}
        </ul>
      </section>
    </div>
  )
}

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)

// 자립 지표 + AI 도움 단계
export function LevelPicker() {
  const { uid, profile, setProfile, notify } = useApp()
  const level = aiLevel(profile)
  async function set(n) {
    try {
      setProfile(await db.updateProfile(uid, { ai_level: n, ai_enabled: true }))
      notify(`AI 도움을 ${n}단계(${LEVELS[n].name})로 바꿨어요`)
    } catch (e) { notify(e.message) }
  }
  return (
    <div className="level-pick" role="radiogroup" aria-label="AI 도움 단계">
      {[1, 2, 3, 4].map((n) => (
        <button key={n} role="radio" aria-checked={level === n} className={level === n ? 'on' : ''} onClick={() => set(n)}>
          <strong>{n} {LEVELS[n].name}</strong>
          <span className="small">{LEVELS[n].desc}</span>
        </button>
      ))}
    </div>
  )
}

function AutonomyCard() {
  const { uid, profile, setProfile, notify } = useApp()
  const level = aiLevel(profile)
  const [s14, setS14] = useState(null)
  const [s7, setS7] = useState(null)
  const vocab = new Set(device.listDiary(uid).filter((e) => e.date >= today(-30)).flatMap((e) => e.selfEmotions ?? [])).size

  useEffect(() => {
    ;(async () => {
      try {
        const cs = await db.listCheckins(uid, today(-14))
        const ids = [...new Set(cs.flatMap((c) => c.plan?.order ?? []))]
        const ts = await db.tasksByIds(uid, ids)
        const byId = Object.fromEntries(ts.map((t) => [t.id, t]))
        setS14(autonomyStats(cs, byId))
        setS7(autonomyStats(cs.filter((c) => c.date >= today(-7)), byId))
      } catch (e) { notify(e.message) }
    })()
  }, [uid, notify])

  const next = s7 ? levelSuggestion(level, s7) : null
  const tough = s7 && level >= 2 && s7.days >= 4 && s7.selfRate != null && s7.selfRate < 0.4

  async function setLevel(n) {
    try { setProfile(await db.updateProfile(uid, { ai_level: n, ai_enabled: true })); notify(`${n}단계(${LEVELS[n].name})로 바꿨어요`) } catch (e) { notify(e.message) }
  }

  return (
    <section className="card">
      <h2>스스로 계획하는 힘</h2>
      <p className="small muted">지금 AI 도움 {level}단계 · {LEVELS[level].name}. {LEVELS[level].desc}</p>
      {next && (
        <div className="hint">
          지난 7일 동안 계획의 {pct(level === 1 ? s7.aiRate ?? s7.selfRate : s7.selfRate)}를 해냈어요. AI 도움을 한 단계 줄여 볼까요?
          <div className="row" style={{ marginTop: 8 }}><button className="btn primary small" onClick={() => setLevel(next)}>{next}단계({LEVELS[next].name})로</button></div>
        </div>
      )}
      {tough && (
        <div className="hint">
          이번 주는 계획대로 되기 어려웠나 봐요. 한 단계 내려서 도움을 더 받아도 괜찮아요.
          <div className="row" style={{ marginTop: 8 }}><button className="btn small" onClick={() => setLevel(level - 1)}>{level - 1}단계로</button></div>
        </div>
      )}
      {s14 && (
        <dl className="stats">
          <div><dt>내가 짠 계획</dt><dd className="num">{s14.selfDays}/{s14.days}일</dd></div>
          <div><dt>내 계획 달성률</dt><dd className="num">{pct(s14.selfRate)}</dd></div>
          <div><dt>AI 계획 달성률</dt><dd className="num">{pct(s14.aiRate)}</dd></div>
          <div><dt>계획 대비 해낸 양</dt><dd className="num">{pct(s14.calibration)}</dd></div>
          <div><dt>AI 제안을 내 판단으로 고친 횟수</dt><dd className="num">{s14.overrides}</dd></div>
          <div><dt>스스로 붙인 감정 단어 (30일)</dt><dd className="num">{vocab}개</dd></div>
        </dl>
      )}
      <p className="fineprint">최근 14일 기준이에요. '계획 대비 해낸 양'이 100%에 가까울수록 내 하루를 정확히 가늠하고 있다는 뜻이에요.</p>
      <details>
        <summary className="small">AI 도움 단계 직접 고르기</summary>
        <LevelPicker />
      </details>
    </section>
  )
}

function WeeklyReview() {
  const { uid, notify, award } = useApp()
  const week = weekStart()
  const [saved, setSaved] = useState(() => device.listReviews(uid).find((r) => r.week === week) ?? null)
  const [form, setForm] = useState({ good: '', stuck: '', next: '' })
  const [stats, setStats] = useState(null)
  const [goals, setGoals] = useState([])
  const [busy, setBusy] = useState(false)
  const isSunday = new Date().getDay() === 0

  useEffect(() => {
    ;(async () => {
      try {
        const [cs, gs, act] = await Promise.all([db.listCheckins(uid, week), db.listGoals(uid), db.goalActivity(uid, week)])
        const ids = [...new Set(cs.flatMap((c) => c.plan?.order ?? []))]
        const ts = await db.tasksByIds(uid, ids)
        const s = autonomyStats(cs, Object.fromEntries(ts.map((t) => [t.id, t])))
        const avgAp = cs.length ? Math.round(cs.reduce((a, c) => a + c.ap, 0) / cs.length) : null
        setStats({ checkins: cs.length, avgAp, planDays: s.days, selfDays: s.selfDays, doneRate: pct(s.selfRate ?? s.aiRate), goalSessions: act })
        setGoals(goalSnapshot(gs, act))
      } catch (e) { notify(e.message) }
    })()
  }, [uid, week, notify])

  async function save(e) {
    e.preventDefault()
    const r = { week, ...Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])), createdAt: new Date().toISOString() }
    device.saveReview(uid, r)
    setSaved(r)
    await award(XP.weekly, '이번 주 돌아보기')
  }
  async function askAI() {
    setBusy(true)
    try {
      const ai = await weeklyInsight({ self: { good: saved.good, stuck: saved.stuck, next: saved.next }, stats, goals })
      const r = { ...saved, ai }
      device.saveReview(uid, r)
      setSaved(r)
    } catch (e) { notify(`AI 의견을 받지 못했어요 (${e.message})`) } finally { setBusy(false) }
  }

  return (
    <section className="card">
      <h2>이번 주 돌아보기{isSunday && !saved ? ' · 오늘이에요' : ''}</h2>
      <p className="small muted">{prettyDate(week)}부터 · 체크인 {stats?.checkins ?? '–'}일 · 평균 {stats?.avgAp ?? '–'} AP · 계획 달성률 {stats?.doneRate ?? '–'}</p>
      {!saved ? (
        <form className="stack" onSubmit={save}>
          <label>이번 주 잘된 것
            <textarea rows={2} value={form.good} maxLength={300} onChange={(e) => setForm({ ...form, good: e.target.value })} />
          </label>
          <label>막혔던 것, 그 이유
            <textarea rows={2} value={form.stuck} maxLength={300} onChange={(e) => setForm({ ...form, stuck: e.target.value })} />
          </label>
          <label>다음 주에 지킬 한 가지
            <input value={form.next} maxLength={60} onChange={(e) => setForm({ ...form, next: e.target.value })} placeholder="예: 저녁 9시 이후엔 계획 안 세우기" />
          </label>
          <button className="btn primary" disabled={!form.good.trim() && !form.stuck.trim()}>내 회고 저장</button>
          <p className="fineprint">회고는 이 기기에만 저장돼요. '한 가지'는 아침 계획 때 다시 보여 드려요.</p>
        </form>
      ) : (
        <div className="stack">
          {saved.good && <p className="small"><strong>잘된 것</strong> · {saved.good}</p>}
          {saved.stuck && <p className="small"><strong>막힌 것</strong> · {saved.stuck}</p>}
          {saved.next && <p className="small"><strong>다음 주 한 가지</strong> · {saved.next}</p>}
          {saved.ai ? (
            <div className="ai-diff stack">
              <p className="eyebrow">AI가 보탠 점</p>
              {saved.ai.noticed && <p className="small">{saved.ai.noticed}</p>}
              {saved.ai.suggestion && <p className="small">실험해 볼 것 · {saved.ai.suggestion}</p>}
              {saved.ai.question && <p className="small">💭 {saved.ai.question}</p>}
            </div>
          ) : (
            <>
              <button className="btn" onClick={askAI} disabled={busy}>{busy ? 'AI가 살펴보는 중…' : '내가 놓친 점이 있는지 AI에게 묻기'}</button>
              <p className="fineprint">누르면 위 회고와 이번 주 숫자가 Google Gemini로 보내져요.</p>
            </>
          )}
          <button className="link-btn" onClick={() => { setForm({ good: saved.good, stuck: saved.stuck, next: saved.next }); setSaved(null) }}>회고 고치기</button>
        </div>
      )}
    </section>
  )
}
