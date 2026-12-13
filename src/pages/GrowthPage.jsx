import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { levelInfo, XP } from '../lib/growth'
import { device } from '../lib/device'
import { today } from '../lib/date'
import { aiLevel, LEVELS, autonomyStats, levelSuggestion, weekStart } from '../lib/autonomy'
import { goalSnapshot, weeklyInsight } from '../lib/ai'
import { ScreenHeader, Section, ProgressRule } from '../ui'

const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}` }
const dot = (iso) => iso.slice(5).replace('-', '.')

export default function GrowthPage() {
  const { uid, profile, notify, setTab } = useApp()
  const level = aiLevel(profile)
  const week = weekStart(today())
  const lastWeek = addDays(week, -7)
  const [data, setData] = useState(null)

  useEffect(() => {
    ;(async () => {
      try {
        const cs = await db.listCheckins(uid, lastWeek)
        const ids = [...new Set(cs.flatMap((c) => c.plan?.order ?? []))]
        const ts = await db.tasksByIds(uid, ids)
        const byId = Object.fromEntries(ts.map((t) => [t.id, t]))
        const thisW = cs.filter((c) => c.date >= week)
        const prevW = cs.filter((c) => c.date < week)
        const recent7 = cs.filter((c) => c.date >= today(-7))
        const perDay = DAYS.map((_, i) => {
          const date = addDays(week, i)
          const c = thisW.find((x) => x.date === date)
          const order = c?.plan?.order ?? []
          const done = order.filter((id) => byId[id]?.done).length
          return { date, ap: c?.ap ?? null, planned: order.length, done }
        })
        setData({ now: autonomyStats(thisW, byId), prev: autonomyStats(prevW, byId), s7: autonomyStats(recent7, byId), perDay })
      } catch (e) { notify(e.message) }
    })()
  }, [uid, week, lastWeek, notify])

  if (!data) return <p className="muted">불러오는 중…</p>
  const { now, prev, s7, perDay } = data
  const ratio = now.days ? Math.round(now.selfRatio * 100) : null
  const prevRatio = prev.days ? Math.round(prev.selfRatio * 100) : null
  const diff = ratio != null && prevRatio != null ? ratio - prevRatio : null
  const headline = now.days < 2 ? ['이번 주 기록이', '쌓이는 중이에요.']
    : diff != null && diff > 0 ? ['지난주보다', '스스로 더 짰어요.']
    : ratio >= 50 ? ['이번 주는 혼자서도', '꽤 잘 짰어요.']
    : ['이번 주는 AI와', '같이 짰어요.']

  const aps = perDay.filter((d) => d.ap != null)
  const maxAp = Math.max(1, ...aps.map((d) => d.ap))
  const avg = aps.length ? Math.round(aps.reduce((s, d) => s + d.ap, 0) / aps.length) : null
  const best = [...perDay].filter((d) => d.planned).sort((a, b) => b.done - a.done || b.done / b.planned - a.done / a.planned)[0]
  const weak = [...perDay].filter((d) => d.planned && d.date < today()).sort((a, b) => a.done / a.planned - b.done / b.planned)[0]
  const dayName = (d) => `${DAYS[perDay.indexOf(d)]}요일`
  const next = levelSuggestion(level, s7)
  const tough = level >= 2 && s7.days >= 4 && s7.selfRate != null && s7.selfRate < 0.4

  return (
    <div className="v-page">
      <ScreenHeader left="주간 회고" right={`${dot(week)} — ${dot(addDays(week, 6))}`} />
      <h1 className="v-headline" style={{ marginTop: 14 }}>{headline[0]}<br />{headline[1]}</h1>

      <Section strong label="혼자 계획한 비율" aria-label="혼자 계획한 비율">
        <div className="v-goal-hero" style={{ marginTop: 4 }}>
          <div className="big ink">{ratio ?? '–'}<small>%</small></div>
          <div className="week" style={{ paddingBottom: 10 }}>
            {diff != null && <div className="v-mono" style={{ fontSize: 15, color: 'var(--accent-text)' }}>{diff >= 0 ? '+' : '−'}{Math.abs(diff)}%p</div>}
            <div style={{ fontSize: 12 }}>{prevRatio != null ? `지난주 ${prevRatio}%` : '지난주 기록 없음'}</div>
          </div>
        </div>
        <p className="v-caption" style={{ marginTop: 8 }}>이번 주 계획한 {now.days}일 중 {now.selfDays}일을 내가 먼저 짰어요.</p>
      </Section>

      <Section label="요일별 AP" aside={<span>{avg != null ? `평균 ${avg}` : '기록 없음'}</span>} aria-label="요일별 AP">
        <div className="v-bars" role="img" aria-label={perDay.map((d, i) => `${DAYS[i]} ${d.ap ?? '기록 없음'}`).join(', ')}>
          {perDay.map((d) => (
            <div key={d.date} className={d.ap != null && d.ap === maxAp ? 'top' : ''}>
              {d.ap != null && <span className="v-mono">{d.ap}</span>}
              <i style={{ height: d.ap != null ? Math.round((d.ap / maxAp) * 80) : 0 }} />
            </div>
          ))}
        </div>
        <div className="v-bar-days">{DAYS.map((n, i) => <span key={n} className={perDay[i].ap != null && perDay[i].ap === maxAp ? 'on' : ''}>{n}</span>)}</div>
      </Section>

      <section className="v-gap20" aria-label="이번 주 돌아보기">
        <dl className="v-dl">
          <div><dt>가장 잘 된 날</dt><dd>{best ? `${dayName(best)}. 계획한 일 ${best.planned}개 중 ${best.done}개를 끝냈어요.` : '아직 계획을 세운 날이 없어요.'}</dd></div>
          <div><dt>자주 무너진 때</dt><dd>{weak && weak !== best && weak.done < weak.planned ? `${dayName(weak)}. 계획의 ${Math.round((weak.done / weak.planned) * 100)}%만 했어요. 그날 AP는 ${weak.ap}였어요.` : '눈에 띄게 무너진 날은 없었어요.'}</dd></div>
          <div><dt>다음 단계</dt><dd>
            {next ? <>AI 도움을 ‘{LEVELS[next].name}’ 단계로 줄여 볼 때예요. </>
              : tough ? <>이번 주는 버거웠어요. ‘{LEVELS[level - 1].name}’ 단계로 도움을 늘려도 괜찮아요. </>
              : <>지금 ‘{LEVELS[level].name}’ 단계를 이어 가요. </>}
            <button type="button" className="v-link" onClick={() => setTab('settings')}>바꾸러 가기</button>
          </dd></div>
        </dl>
      </section>

      <WeeklyReview />
      <Progress />
    </div>
  )
}

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`)

// 레벨과 나만의 퀘스트 (경험치는 줄지 않아요)
function Progress() {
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
      await award(XP.quest, row.progress >= row.target ? '퀘스트 완료' : '퀘스트 한 걸음')
    } catch (err) { notify(err.message) }
  }
  async function remove(q) {
    try {
      await db.deleteQuest(uid, q.id)
      setQuests(quests.filter((x) => x.id !== q.id))
    } catch (err) { notify(err.message) }
  }

  return (
    <>
      <Section label="나의 레벨" aside={<span className="v-mono">Lv.{info.level} · {profile.xp} XP</span>}>
        <div style={{ marginTop: 12 }}><ProgressRule value={info.progress} label={`다음 레벨까지 ${info.toNext} XP`} /></div>
        <p className="v-caption" style={{ marginTop: 8 }}>다음 레벨까지 {info.toNext} XP. 실패해도 경험치는 줄지 않아요. 쉬는 것도 성장이에요.</p>
      </Section>
      <Section label="나만의 퀘스트" aria-label="나만의 퀘스트">
        <ul className="v-list" style={{ marginTop: 6, borderTop: '1px solid var(--rule)' }}>
          {quests.map((q) => (
            <li key={q.id} className={`v-task${q.progress >= q.target ? ' done' : ''}`}>
              <label>{q.title}</label>
              <span className="v-task-ap">{q.progress} / {q.target}</span>
              <button type="button" className="v-row-btn" onClick={() => step(q)} disabled={q.progress >= q.target} aria-label={`${q.title} 한 번 더`}>+1</button>
              <button type="button" className="v-row-btn" onClick={() => remove(q)} aria-label={`${q.title} 지우기`}>지우기</button>
            </li>
          ))}
          {!quests.length && <li className="v-task"><label className="v-caption">스스로 정한 작은 목표를 퀘스트로 만들어 보세요.</label></li>}
        </ul>
        <form className="v-add" onSubmit={add}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 아침 스트레칭" maxLength={80} aria-label="퀘스트 이름" />
          <div className="v-add-opts">
            <select value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="목표 횟수">
              {[3, 5, 7, 14, 30].map((n) => <option key={n} value={n}>{n}회</option>)}
            </select>
            <button className="v-link ink" disabled={!title.trim()}>만들기</button>
          </div>
        </form>
      </Section>
    </>
  )
}

// AI 도움 단계 (설정 화면): 현재 단계보다 하나 아래(= 도움이 하나 적은) 단계에 '추천'
export const LEVEL_STEPS = [
  { id: 1, title: '코치', desc: 'AI가 하루 계획을 통째로 짜 줘요.' },
  { id: 2, title: '피드백', desc: '내가 짠 계획을 AI가 다듬어 줘요.' },
  { id: 3, title: '질문', desc: 'AI는 질문만 하고, 답은 내가 정해요.' },
  { id: 4, title: '자립', desc: 'AI는 조용히 기록만 남겨요.' },
]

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
    <Section label={`내 회고${isSunday && !saved ? ' · 오늘이에요' : ''}`} aside={<span className="v-mono">달성 {stats?.doneRate ?? '–'}</span>}>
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
              {saved.ai.question && <p className="small q">{saved.ai.question}</p>}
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
    </Section>
  )
}
