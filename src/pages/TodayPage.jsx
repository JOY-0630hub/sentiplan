import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { today, longDate } from '../lib/date'
import { baselineHR, apLevel, DIFFICULTY, planTasks, missionsFor, weatherFromMood, MOODS, moodByLevel, fmtDelta, checkinAP, hrNoteFor, headlineFor, minutesOf, RECOVERY_AP, AP_BASE } from '../lib/condition'
import { makeDailyPlan } from '../lib/ai'
import { aiLevel, LEVELS, selfCheckQuestions, costOf, weekStart } from '../lib/autonomy'
import { XP } from '../lib/growth'
import { goalPace, PACE_LABEL } from '../lib/goals'
import { ScreenHeader, Headline, Section, APBattery, TaskRow, MoodOption, HeartLine, ProgressRule } from '../ui'

export default function TodayPage() {
  const { uid, profile, notify, award } = useApp()
  const date = today()
  const [checkin, setCheckin] = useState(undefined)
  const [tasks, setTasks] = useState([])
  const [goals, setGoals] = useState([])
  const [history, setHistory] = useState([])
  const [redo, setRedo] = useState(false)
  const [replan, setReplan] = useState(false)
  const [skipped, setSkipped] = useState(false)

  useEffect(() => {
    db.getCheckin(uid, date).then(setCheckin).catch((e) => notify(e.message))
    db.listTasks(uid, date).then(setTasks).catch((e) => notify(e.message))
    db.listGoals(uid).then(setGoals).catch(() => setGoals([]))
    db.listCheckins(uid, '2000-01-01').then(setHistory).catch(() => setHistory([]))
  }, [uid, date, notify])

  if (checkin === undefined) return <p className="muted">불러오는 중…</p>
  const level = aiLevel(profile)

  // ① 아침 체크인 (탭바 없이 화면 전체)
  if ((!checkin && !skipped) || redo) {
    return (
      <CheckinScreen
        isRedo={!!checkin}
        onSkip={() => (checkin ? setRedo(false) : setSkipped(true))}
        onDone={async (row, first) => {
          setCheckin(row)
          setSkipped(false)
          setRedo(false)
          setReplan(true)
          setHistory((h) => [...h.filter((c) => c.date !== row.date), row])
          if (first) await award(XP.checkin, '아침 체크인')
        }}
      />
    )
  }

  // 체크인을 건너뛴 날: 기준값으로 임시 계획만 보여 줘요 (저장하지 않음)
  const shown = checkin ?? { date, ap: AP_BASE, mood: null, provisional: true }

  // ② 오늘 계획: 1단계는 AI 가 제안, 2~4단계는 내가 먼저 짜요
  if (checkin && (!checkin.plan || replan)) {
    const onApplied = (plan, newRows, postponedIds = []) => {
      setCheckin({ ...checkin, plan })
      setTasks((list) => [...list.filter((t) => !postponedIds.includes(t.id)), ...newRows])
      setReplan(false)
    }
    return (
      <div className="stack">
        <ScreenHeader left={longDate(date)} right={level === 1 ? 'AI 오늘 계획' : '내 오늘 계획'} />
        {level === 1
          ? <PlanReview date={date} checkin={checkin} tasks={tasks} goals={goals} onApplied={onApplied}
              onSkip={checkin.plan ? () => setReplan(false) : null} />
          : <SelfPlan level={level} date={date} checkin={checkin} tasks={tasks} setTasks={setTasks} goals={goals} onApplied={onApplied}
              onSkip={checkin.plan ? () => setReplan(false) : null} />}
      </div>
    )
  }

  return <TodayPlan date={date} checkin={shown} history={history} tasks={tasks} setTasks={setTasks} goals={goals}
    onRedo={() => (checkin ? setRedo(true) : setSkipped(false))} onReplan={() => setReplan(true)} />
}

function PlanReview({ date, checkin, tasks, goals, onApplied, onSkip }) {
  const { uid, notify } = useApp()
  const [plan, setPlan] = useState(null)
  const [pick, setPick] = useState({})
  const [busy, setBusy] = useState(false)
  const [nonce, setNonce] = useState(0)
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]))
  const goalName = Object.fromEntries(goals.map((g) => [g.id, g.title]))

  useEffect(() => {
    let alive = true
    setPlan(null)
    ;(async () => {
      const activity = await db.goalActivity(uid, today(-14)).catch(() => ({}))
      const p = await makeDailyPlan({ date, checkin, tasks, goals, activity, yesterdayHint: device.getHint(uid, today(-1)) }, true)
      if (!alive) return
      setPlan(p)
      setPick(Object.fromEntries(p.new_tasks.map((_, i) => [i, true])))
    })()
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce])

  async function apply() {
    setBusy(true)
    try {
      const chosen = plan.new_tasks.filter((_, i) => pick[i])
      const newRows = []
      for (const t of chosen) {
        newRows.push(await db.addTask(uid, { title: t.title, difficulty: t.difficulty, due_date: date, goal_id: t.goal_id, reason: t.reason || null, minutes: t.minutes }))
      }
      const postponedIds = []
      for (const x of plan.postpone) {
        await db.updateTask(uid, x.task_id, { due_date: today(1) })
        postponedIds.push(x.task_id)
      }
      const order = [...plan.today.map((x) => x.task_id), ...newRows.map((r) => r.id)]
      const saved = {
        ...plan, new_tasks: chosen, order, author: 'ai', level: 1,
        overrides: plan.new_tasks.length - chosen.length, ai_accepted: chosen.length + plan.today.length,
        planned_ap: costOf([...plan.today.map((x) => byId[x.task_id]).filter(Boolean), ...newRows]),
        applied_at: new Date().toISOString(),
      }
      await db.savePlan(uid, date, saved)
      notify('오늘 계획을 세웠어요')
      onApplied(saved, newRows, postponedIds)
    } catch (err) { notify(err.message) } finally { setBusy(false) }
  }

  if (!plan) {
    return (
      <section className="v-plan plan-loading">
        <h1 className="v-headline">AI가 오늘 계획을<br />짜고 있어요.</h1>
        <p className="small muted">컨디션 {checkin.ap} AP, 오늘 일정 {tasks.filter((t) => !t.done).length}개, 목표 {goals.filter((g) => g.status === 'active').length}개를 함께 보고 있어요.</p>
      </section>
    )
  }

  return (
    <section className="stack plan-review v-plan">
      <h1 className="v-headline">이렇게 짜 봤어요.<br />고쳐도 돼요.</h1>
      <div className="v-section strong">
        <div className="v-label"><span>{plan.source === 'ai' ? 'AI 오늘 계획' : '오늘 계획 (기본 규칙, AI 연결 안 됨)'}</span></div>
        <p className="v-body" style={{ marginTop: 8 }}>{plan.greeting}</p>
      </div>

      {!!plan.today.length && (
        <>
          <h3 className="list-h">오늘 할 일</h3>
          <ul className="line-list">
            {plan.today.map((x) => (
              <li key={x.task_id}><span className="grow">{byId[x.task_id]?.title}<br /><span className="small muted">{x.reason}</span></span></li>
            ))}
          </ul>
        </>
      )}

      {!!plan.new_tasks.length && (
        <>
          <h3 className="list-h">목표를 위해 오늘 더할 일</h3>
          <ul className="line-list">
            {plan.new_tasks.map((t, i) => (
              <li key={i}>
                <input type="checkbox" checked={!!pick[i]} aria-label={`${t.title} 오늘 계획에 넣기`} onChange={(e) => setPick({ ...pick, [i]: e.target.checked })} />
                <span className="grow">{t.title}
                  <br /><span className="small muted">{goalName[t.goal_id] ? `${goalName[t.goal_id]} · ` : ''}{t.minutes ? `${t.minutes}분 · ` : ''}{t.reason}</span>
                </span>
                <span className={`cost diff d${t.difficulty} num`}>{DIFFICULTY[t.difficulty].cost}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!!plan.postpone.length && (
        <>
          <h3 className="list-h">내일로 넘길 일</h3>
          <ul className="line-list">
            {plan.postpone.map((x) => (
              <li key={x.task_id} className="soft"><span className="grow">{byId[x.task_id]?.title}<br /><span className="small muted">{x.reason}</span></span></li>
            ))}
          </ul>
        </>
      )}

      {!!plan.goal_notes.length && (
        <ul className="goal-notes small">
          {plan.goal_notes.map((n) => <li key={n.goal_id}><strong>{goalName[n.goal_id]}</strong> · {n.note}</li>)}
        </ul>
      )}
      {plan.tip && <p className="mission">오늘의 팁 · {plan.tip}</p>}

      <div className="row">
        <button className="btn" onClick={() => setNonce(nonce + 1)} disabled={busy}>다시 짜기</button>
        {onSkip && <button className="btn" onClick={onSkip} disabled={busy}>취소</button>}
        <button className="btn primary grow" onClick={apply} disabled={busy}>{busy ? '저장 중…' : '이 계획으로 시작'}</button>
      </div>
    </section>
  )
}

// 2~4단계: 내가 먼저 짜는 오늘 계획
function SelfPlan({ level, date, checkin, tasks, setTasks, goals, onApplied, onSkip }) {
  const { uid, notify, award } = useApp()
  const open = tasks.filter((t) => !t.done)
  const active = goals.filter((g) => g.status === 'active')
  const [unpicked, setUnpicked] = useState(() => new Set())
  const [goalPlans, setGoalPlans] = useState(() => Object.fromEntries(active.map((g) => [g.id, { title: '', difficulty: 1 }])))
  const [feedback, setFeedback] = useState(null) // 2단계: AI 와 다른 점
  const [questions, setQuestions] = useState(null) // 3단계: 점검 질문
  const [accepted, setAccepted] = useState(0)
  const [busy, setBusy] = useState(false)
  const hint = device.getHint(uid, today(-1))
  const weeklyFocus = device.listReviews(uid).find((r) => r.week >= weekStart(today(-7)))?.next ?? null

  const picked = open.filter((t) => !unpicked.has(t.id))
  const gp = Object.entries(goalPlans).filter(([, v]) => v.title.trim()).map(([goal_id, v]) => ({ goal_id, ...v, title: v.title.trim() }))
  const planned = costOf(picked) + gp.reduce((s, g) => s + DIFFICULTY[g.difficulty].cost, 0)
  const over = planned > checkin.ap
  const toggle = (id) => setUnpicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const setGP = (id, patch) => setGoalPlans((m) => ({ ...m, [id]: { ...m[id], ...patch } }))

  async function askAI() {
    setBusy(true)
    try {
      const activity = await db.goalActivity(uid, today(-14)).catch(() => ({}))
      const p = await makeDailyPlan({ date, checkin, tasks, goals, activity, yesterdayHint: hint }, true)
      const byId = Object.fromEntries(open.map((t) => [t.id, t]))
      const diffs = []
      p.postpone.filter((x) => !unpicked.has(x.task_id)).forEach((x) => diffs.push({ kind: 'drop', id: x.task_id, text: `'${byId[x.task_id]?.title}'은(는) 내일로 미루면 어때요?`, reason: x.reason }))
      p.today.filter((x) => unpicked.has(x.task_id)).forEach((x) => diffs.push({ kind: 'add', id: x.task_id, text: `'${byId[x.task_id]?.title}'은(는) 오늘 하면 어때요?`, reason: x.reason }))
      p.new_tasks.filter((x) => x.goal_id && !goalPlans[x.goal_id]?.title.trim()).forEach((x) => diffs.push({ kind: 'goal', goal_id: x.goal_id, task: x, text: `목표 작업으로 '${x.title}'은(는) 어때요?`, reason: x.reason }))
      setFeedback({ source: p.source, diffs })
    } finally { setBusy(false) }
  }
  function acceptDiff(d, i) {
    if (d.kind === 'drop') toggle(d.id)
    if (d.kind === 'add') toggle(d.id)
    if (d.kind === 'goal') setGP(d.goal_id, { title: d.task.title, difficulty: d.task.difficulty })
    setAccepted((n) => n + 1)
    setFeedback((f) => ({ ...f, diffs: f.diffs.map((x, j) => (j === i ? { ...x, done: true } : x)) }))
  }
  function check() {
    setQuestions(selfCheckQuestions({ date, ap: checkin.ap, picked, open, goals, goalPlans: gp, hint, weeklyFocus }))
  }

  async function confirm() {
    setBusy(true)
    try {
      const newRows = []
      for (const g of gp) newRows.push(await db.addTask(uid, { title: g.title.slice(0, 120), difficulty: g.difficulty, due_date: date, goal_id: g.goal_id }))
      const plan = {
        source: 'self', author: 'self', level,
        order: [...picked.map((t) => t.id), ...newRows.map((r) => r.id)],
        planned_ap: planned, ai_accepted: accepted,
        overrides: feedback ? feedback.diffs.filter((d) => !d.done).length : 0,
        questions: questions ?? [], greeting: '', goal_notes: [], tip: '', today: [],
        applied_at: new Date().toISOString(),
      }
      await db.savePlan(uid, date, plan)
      onApplied(plan, newRows)
      await award(XP.selfPlan, '스스로 짠 오늘 계획')
    } catch (err) { notify(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="stack self-plan v-plan">
      <h1 className="v-headline">오늘 계획을<br />직접 짜 볼까요?</h1>
      <Section strong label={`AI 도움 ${level}단계 · ${LEVELS[level].name}`} aside={<span className="v-mono" style={over ? { color: 'var(--accent-text)' } : undefined}>{planned} / {checkin.ap} AP</span>}>
        <div style={{ marginTop: 12 }}><ProgressRule value={Math.min(1, planned / Math.max(1, checkin.ap))} label={`계획 ${planned} AP, 오늘 ${checkin.ap} AP`} /></div>
        <p className="v-caption" style={{ marginTop: 8 }}>{over ? '오늘 힘보다 조금 많아요. 하나를 내일로 넘겨 볼까요?' : `${checkin.ap - planned} AP가 남아요.`}</p>
      </Section>
      {(hint || weeklyFocus) && (
        <ul className="goal-notes small">
          {weeklyFocus && <li>이번 주 한 가지 · {weeklyFocus}</li>}
          {hint && <li>어젯밤 메모 · {hint}</li>}
        </ul>
      )}

      <h3 className="list-h">오늘 할 일 고르기</h3>
      <ul className="line-list">
        {open.map((t) => (
          <li key={t.id} className={unpicked.has(t.id) ? 'soft' : ''}>
            <input type="checkbox" checked={!unpicked.has(t.id)} onChange={() => toggle(t.id)} aria-label={`${t.title} 오늘 하기`} />
            <span className="grow">{t.title}{t.due_date < date && <span className="small muted"> · 이어진 일</span>}</span>
            <span className={`cost diff d${t.difficulty} num`}>{DIFFICULTY[t.difficulty].cost}</span>
          </li>
        ))}
        {!open.length && <li className="muted small">오늘 적어 둔 일이 없어요.</li>}
      </ul>
      <AddTask setTasks={setTasks} goals={active} />

      {!!active.length && (
        <>
          <h3 className="list-h">목표를 위해 오늘 할 한 걸음</h3>
          {active.map((g) => {
            const p = goalPace(g, date)
            return (
              <div key={g.id} className="goal-step">
                <p className="small"><strong>{g.title}</strong> · <span className={`pace-${PACE_LABEL[p.status].cls} pill`}>{PACE_LABEL[p.status].label}</span> · D-{p.daysLeft}{p.next && ` · 다음 단계: ${p.next.title}`}</p>
                <div className="row">
                  <input className="grow" value={goalPlans[g.id]?.title ?? ''} maxLength={80} aria-label={`${g.title} 오늘 할 일`}
                    placeholder={g.routine?.title ? `예: ${g.routine.title}` : '오늘은 쉬어도 괜찮아요'} onChange={(e) => setGP(g.id, { title: e.target.value })} />
                  <select value={goalPlans[g.id]?.difficulty ?? 1} onChange={(e) => setGP(g.id, { difficulty: Number(e.target.value) })} aria-label="난이도">
                    {Object.entries(DIFFICULTY).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
                  </select>
                </div>
              </div>
            )
          })}
        </>
      )}

      {level === 2 && !feedback && <button className="btn" onClick={askAI} disabled={busy}>{busy ? 'AI가 살펴보는 중…' : '다 짰어요, AI 의견 보기'}</button>}
      {feedback && (
        <div className="ai-diff stack">
          <p className="eyebrow">{feedback.source === 'ai' ? 'AI와 다른 점' : '규칙으로 본 다른 점 (AI 연결 안 됨)'}</p>
          {!feedback.diffs.length && <p className="small">AI도 같은 생각이에요. 잘 짰어요.</p>}
          {feedback.diffs.map((d, i) => (
            <div key={i} className={`diff-item${d.done ? ' done' : ''}`}>
              <p className="small">{d.text}<br /><span className="muted">{d.reason}</span></p>
              {!d.done && <button className="btn small" onClick={() => acceptDiff(d, i)}>받아들이기</button>}
            </div>
          ))}
          <p className="fineprint">받아들이지 않아도 괜찮아요. 내 판단대로 간 것도 성장 기록에 남아요.</p>
        </div>
      )}

      {level === 3 && !questions && <button className="btn" onClick={check}>다 짰어요, 점검 질문 보기</button>}
      {questions && (
        <div className="ai-diff stack">
          <p className="eyebrow">스스로 점검</p>
          {questions.length ? questions.map((q) => <p key={q} className="small q">{q}</p>) : <p className="small">걸리는 점이 없어요. 그대로 가도 좋아요.</p>}
        </div>
      )}

      <div className="row">
        {onSkip && <button className="btn" onClick={onSkip} disabled={busy}>취소</button>}
        <button className="btn primary grow" onClick={confirm} disabled={busy || (!picked.length && !gp.length)}>이 계획으로 시작</button>
      </div>
    </div>
  )
}

// 아침 체크인 (design-reference/0-checkin.html): 심박 + 기분 하나 → 오늘 예상 AP
function CheckinScreen({ onDone, onSkip, isRedo }) {
  const { uid, notify } = useApp()
  const date = today()
  const hrs = device.listHeartRates(uid)
  const base = baselineHR(hrs, date)
  const todays = hrs.find((r) => r.date === date)
  const [bpm, setBpm] = useState(todays ? String(todays.bpm) : '')
  const [pick, setPick] = useState(null)
  const [busy, setBusy] = useState(false)
  const [measure, setMeasure] = useState(false)
  const hr = Number(bpm) >= 35 && Number(bpm) <= 150 ? Number(bpm) : null
  const ap = checkinAP(pick, hr, base)
  const d = new Date()
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

  async function submit() {
    if (!pick) { notify('기분을 하나 골라 주세요'); return }
    setBusy(true)
    try {
      const mood = MOODS.find((m) => m.key === pick).mood
      // 심박 원본은 이 기기에만 남기고, 서버에는 AP 와 기분 단계만 보내요
      if (hr && device.prefs(uid).keepHR) device.addHeartRate(uid, date, hr)
      device.saveSurvey(uid, date, { mood: pick })
      const row = await db.saveCheckin(uid, { date, ap, mood })
      const prev = await db.getMyStatus(uid)
      await db.setMyStatus(uid, { weather: weatherFromMood(mood), resting: prev?.resting ?? false, message: prev?.message ?? null })
      onDone(row, !isRedo)
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className="v-screen">
      <main className="v-screen-main">
        <div className="v-header">
          <button type="button" className="v-back" onClick={onSkip}>← {isRedo ? '돌아가기' : '건너뛰기'}</button>
          <span className="v-mono">{clock} · 아침 체크인</span>
        </div>
        <h1 className="v-headline" style={{ marginTop: 16 }}>좋은 아침이에요.<br />지금 몸은 어떤가요?</h1>

        <Section strong label="심박" aside={<button type="button" className="v-link" onClick={() => setMeasure(!measure)}>{measure ? '닫기' : '15초 맥박 재기'}</button>} className="v-gap26" aria-label="심박">
          <div className="v-hr-row">
            <label className="v-hr">
              <input type="number" inputMode="numeric" min={35} max={150} value={bpm} placeholder="—" style={{ width: `${Math.max(2, bpm.length) * 0.56}em` }}
                aria-label="기상 직후 심박수 (bpm)" onChange={(e) => setBpm(e.target.value)} />
              <span>bpm</span>
            </label>
            <HeartLine />
          </div>
          {measure && <PulseTap onResult={(v) => { setBpm(String(v)); setMeasure(false) }} />}
          <p className="v-caption" style={{ marginTop: 10 }}>{hrNoteFor(hr, base)}</p>
        </Section>

        <section className="v-gap26" aria-label="기분">
          <div className="v-label"><span>기분 — 하나만 골라 주세요</span></div>
          <div className="v-mood-list">
            {MOODS.map((m) => (
              <MoodOption key={m.key} label={m.label} effect={`${fmtDelta(m.d)} AP`} selected={pick === m.key} onClick={() => setPick(m.key)} />
            ))}
          </div>
          <p className="v-caption" style={{ marginTop: 10 }}>심박 숫자와 기분 원본은 이 기기에만 남아요.</p>
        </section>
      </main>

      <div className="v-dock">
        <div className="v-dock-row">
          <div>
            <div className="v-dock-label">오늘 예상 AP</div>
            <div className="v-dock-ap">{ap}</div>
          </div>
          <APBattery ap={ap} size="sm" />
        </div>
        <button type="button" className="v-btn" onClick={submit} disabled={busy}>{busy ? '저장 중…' : '이 컨디션으로 오늘 짜기'}</button>
      </div>
    </div>,
    document.body,
  )
}

// 워치가 없어도 심박을 잴 수 있게: 손목이나 목에 손가락을 대고 15초 동안 맥박마다 탭 → ×4
const PULSE_SECONDS = 15
function PulseTap({ onResult }) {
  const [open, setOpen] = useState(false)
  const [phase, setPhase] = useState('ready') // ready → counting → done
  const [taps, setTaps] = useState(0)
  const [left, setLeft] = useState(PULSE_SECONDS)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (phase !== 'counting') return
    const started = Date.now()
    const t = setInterval(() => {
      const remain = PULSE_SECONDS - Math.floor((Date.now() - started) / 1000)
      setLeft(Math.max(0, remain))
      if (remain <= 0) { clearInterval(t); setPhase('done') }
    }, 200)
    return () => clearInterval(t)
  }, [phase])

  useEffect(() => {
    if (phase !== 'done') return
    const bpm = taps * (60 / PULSE_SECONDS)
    if (bpm < 40 || bpm > 140) { setMsg(`${bpm}bpm은 너무 ${bpm < 40 ? '낮아요' : '높아요'}. 맥박이 잘 느껴지는 곳에서 다시 재 볼까요?`); return }
    setMsg(`${bpm}bpm으로 넣었어요.`)
    onResult(bpm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  if (!open) return <button type="button" className="link-btn" onClick={() => setOpen(true)}>워치가 없나요? 15초 동안 맥박 직접 재기</button>
  const tap = () => {
    if (phase === 'ready') { setTaps(1); setLeft(PULSE_SECONDS); setMsg(''); setPhase('counting'); return }
    if (phase === 'counting') setTaps((n) => n + 1)
  }
  return (
    <div className="stack">
      <p className="small muted">손목 안쪽이나 목 옆에 두 손가락을 대고, 맥박이 뛸 때마다 아래를 눌러 주세요. 첫 탭부터 {PULSE_SECONDS}초를 세요.</p>
      <button type="button" className={`pulse-tap${phase === 'counting' ? ' on' : ''}`} onClick={tap} disabled={phase === 'done'}>
        {phase === 'ready' && '첫 맥박에 누르면 시작'}
        {phase === 'counting' && <><span className="num">{taps}</span>남은 시간 {left}초</>}
        {phase === 'done' && <><span className="num">{taps * (60 / PULSE_SECONDS)}</span>bpm</>}
      </button>
      {msg && <p className="small" role="status">{msg}</p>}
      {phase === 'done' && <button type="button" className="btn small" onClick={() => { setPhase('ready'); setTaps(0); setMsg('') }}>다시 재기</button>}
    </div>
  )
}

// 할 일 완료·미루기·지우기 (시안들도 같이 씀)
function useTaskActions(setTasks) {
  const { uid, notify, award } = useApp()
  async function patch(id, p) {
    const row = await db.updateTask(uid, id, p)
    setTasks((list) => list.map((t) => (t.id === id ? row : t)))
    return row
  }
  async function complete(t) {
    try {
      await patch(t.id, { done: true, done_at: new Date().toISOString() })
      await award(XP.task[t.difficulty], '할 일 완료')
    } catch (err) { notify(err.message) }
  }
  async function postpone(t) {
    try {
      await db.updateTask(uid, t.id, { due_date: today(1) })
      setTasks((list) => list.filter((x) => x.id !== t.id))
      await award(XP.postpone, '나를 위한 미루기도 괜찮아요')
    } catch (err) { notify(err.message) }
  }
  async function remove(t) {
    try {
      await db.deleteTask(uid, t.id)
      setTasks((list) => list.filter((x) => x.id !== t.id))
      notify(`'${t.title}' 을(를) 지웠어요`, {
        label: '되돌리기',
        run: async () => {
          try {
            const row = await db.addTask(uid, { title: t.title, difficulty: t.difficulty, due_date: t.due_date, ...(t.goal_id ? { goal_id: t.goal_id, reason: t.reason, minutes: t.minutes } : {}) })
            setTasks((list) => [...list, row])
          } catch (err) { notify(err.message) }
        },
      })
    } catch (err) { notify(err.message) }
  }

  async function reopen(t) {
    try { await patch(t.id, { done: false, done_at: null }) } catch (err) { notify(err.message) }
  }

  return { complete, postpone, remove, reopen }
}

function AddTask({ setTasks, goals = [] }) {
  const { uid, notify } = useApp()
  const [title, setTitle] = useState('')
  const [difficulty, setDifficulty] = useState(2)
  const [goalId, setGoalId] = useState('')
  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      const row = await db.addTask(uid, { title: title.trim(), difficulty, due_date: today(), ...(goalId ? { goal_id: goalId } : {}) })
      setTasks((list) => [...list, row])
      setTitle('')
    } catch (err) { notify(err.message) }
  }
  return (
    <form className="add-task" onSubmit={add}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일 추가 (예: 과제 보고서 초안)" aria-label="할 일 이름" maxLength={120} />
      <div className="row">
      <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} aria-label="난이도">
        {Object.entries(DIFFICULTY).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
      </select>
      {!!goals.length && (
        <select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="연결할 목표">
          <option value="">목표 없음</option>
          {goals.map((g) => <option key={g.id} value={g.id}>목표: {g.title.slice(0, 12)}</option>)}
        </select>
      )}
      <button className="btn primary">추가</button>
      </div>
    </form>
  )
}

// 오늘 화면 (design-reference/1-today.html)
//   계획 합계는 AP 를 넘지 않게. 평소보다 낮은 날은 무거운 일을 오후로 돌리고,
//   '지금 할 한 가지'는 목표와 이어진 일 중 AP 가 가장 큰 것.
function TodayPlan({ date, checkin, history, tasks, setTasks, goals, onRedo, onReplan }) {
  const { uid, notify, award } = useApp()
  const ai = checkin.plan ?? null
  const { complete, postpone, remove, reopen } = useTaskActions(setTasks)
  const [editing, setEditing] = useState(false)
  const recKey = `sentiplan:${uid}:recovery:${date}`
  const [recDone, setRecDone] = useState(() => localStorage.getItem(recKey) === '1')
  const [timer, setTimer] = useState(null) // { id, end }
  const [, tick] = useState(0)

  useEffect(() => {
    if (!timer) return
    const t = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [timer])

  const open = tasks.filter((t) => !t.done)
  const done = tasks.filter((t) => t.done)
  const goalName = Object.fromEntries(goals.map((g) => [g.id, g.title]))
  const cost = (t) => DIFFICULTY[t.difficulty].cost

  let inToday, later
  if (ai) {
    const order = ai.order ?? []
    inToday = order.map((id) => open.find((t) => t.id === id)).filter(Boolean)
    later = []
    open.filter((t) => !order.includes(t.id)).forEach((t) => (t.due_date === date && t.created_at > (ai.applied_at ?? '') ? inToday : later).push(t))
  } else {
    const { plan } = planTasks(tasks, checkin.ap)
    const fit = plan.filter((t) => t.recommended)
    inToday = fit
    later = open.filter((t) => !fit.some((x) => x.id === t.id))
  }

  const past = history.filter((c) => c.date < date && c.date >= today(-7))
  const avg = past.length ? past.reduce((s, c) => s + c.ap, 0) / past.length : null
  const lowDay = avg != null ? checkin.ap < avg - 2 : apLevel(checkin.ap).key === 'low'
  if (lowDay) inToday = [...inToday.filter((t) => cost(t) < 12), ...inToday.filter((t) => cost(t) >= 12)]

  // 계획 합계는 AP 를 넘지 않게 (내가 직접 짠 계획은 그대로 둬요)
  if (ai?.author !== 'self') {
    let room = checkin.ap - done.reduce((s, t) => s + cost(t), 0)
    const keep = []
    inToday.forEach((t) => { if (cost(t) <= room || !keep.length) { keep.push(t); room -= cost(t) } else later.unshift(t) })
    inToday = keep
  }

  // 일기 → 오늘: 피곤·불안이 이틀 이어졌으면 첫 일은 15분 이하, 일 사이에 30분 빈칸
  const prefs = device.prefs(uid)
  const diary = device.listDiary(uid)
  const heavy = (d) => diary.some((e) => e.date === d && (e.selfEmotions ?? []).some((f) => ['피곤함', '불안', '지침'].includes(f)))
  const gentle = prefs.diaryToPlan && heavy(today(-1)) && heavy(today(-2))
  const hint = prefs.diaryToPlan ? device.getHint(uid, today(-1)) : null

  const goalLinked = inToday.filter((t) => t.goal_id)
  const light = inToday.filter((t) => minutesOf(t) <= 15)
  const focus = gentle && light.length
    ? (light.find((t) => t.goal_id) ?? light[0])
    : goalLinked.length ? goalLinked.reduce((a, b) => (cost(b) > cost(a) ? b : a)) : inToday[0] ?? later[0] ?? null
  const budget = checkin.ap + (recDone ? RECOVERY_AP : 0)
  const used = [...inToday, ...done].reduce((s, t) => s + cost(t), 0)
  const no = history.filter((c) => c.date <= date).length || 1

  const hr = device.listHeartRates(uid).find((r) => r.date === date)?.bpm
  const mood = moodByLevel(checkin.mood)
  const facts = [hr && `심박 ${hr}`, mood && `기분 ‘${mood.short}’`].filter(Boolean).join(' · ')
  const reason = checkin.provisional
    ? '체크인 전이라 기준값으로 계산했어요.'
    : lowDay ? '평소보다 낮은 날이라 무거운 일은 오후로 옮겼어요.'
    : avg != null && checkin.ap > avg + 2 ? '평소보다 여유 있는 날이라 목표 일을 앞에 두었어요.'
    : '평소와 비슷한 날이에요. 하던 속도대로 가요.'

  const running = timer && focus && timer.id === focus.id
  const leftSec = running ? Math.max(0, Math.round((timer.end - Date.now()) / 1000)) : 0
  useEffect(() => {
    if (running && leftSec === 0) { notify(`${minutesOf(focus)}분이 지났어요. 다 했으면 완료를 눌러 주세요.`) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running && leftSec === 0])

  function toggleRecovery() {
    const v = !recDone
    setRecDone(v)
    localStorage.setItem(recKey, v ? '1' : '0')
    if (v) award(XP.task[1], '회복 활동').catch(() => {})
  }

  const rowFor = (t) => (
    <TaskRow key={t.id} id={`task-${t.id}`} checked={t.done} onToggle={() => (t.done ? reopen(t) : complete(t))}
      title={t.title} note={lowDay && !t.done && cost(t) >= 12 ? '오후' : null}
      tag={t.goal_id ? '목표' : null} value={cost(t)}>
      {editing && !t.done && <button type="button" className="v-row-btn" onClick={() => postpone(t)} aria-label={`${t.title} 내일로`}>내일로</button>}
      {editing && <button type="button" className="v-row-btn" onClick={() => remove(t)} aria-label={`${t.title} 지우기`}>지우기</button>}
    </TaskRow>
  )

  return (
    <div className="v-today">
      <ScreenHeader left={longDate(date)} right={`No. ${String(no).padStart(3, '0')}`} />
      <Headline lines={headlineFor(checkin.ap)} underline />

      <Section strong label="오늘의 활동 포인트" aria-label="오늘의 활동 포인트"
        aside={<button type="button" className="v-link" onClick={onRedo}>{checkin.provisional ? '체크인 하기' : '체크인 다시 하기'}</button>}>
        <div className="v-ap-row">
          <div className="v-hero">{checkin.ap}<small>AP</small></div>
          <APBattery ap={checkin.ap} />
        </div>
        <p className="v-caption">{facts ? `${facts}. ` : ''}{reason}</p>
        {gentle && <p className="v-caption v-diary-note">이틀 동안 일기에 피곤함이 보여서, 첫 일은 15분짜리로 골랐어요. 일 사이에 30분씩 쉬어 가요.</p>}
        {!gentle && hint && <p className="v-caption v-diary-note">어젯밤 메모 · {hint}</p>}
      </Section>

      <Section label="지금 할 한 가지" mark aria-label="지금 할 한 가지">
        {focus ? (
          <>
            <p className="v-focus-title">{focus.title}</p>
            <p className="v-caption v-focus-meta">
              {minutesOf(focus)}분 · <span className="v-mono">−{cost(focus)} AP</span>
              {focus.goal_id && goalName[focus.goal_id] && ` · 목표 ‘${goalName[focus.goal_id]}’`}
            </p>
            <div className="v-btn-row">
              {running ? (
                <button type="button" className="v-btn" onClick={() => { setTimer(null); complete(focus) }}>
                  다 했어요 <span className="v-mono" style={{ marginLeft: 6, fontWeight: 400 }}>{Math.floor(leftSec / 60)}:{String(leftSec % 60).padStart(2, '0')}</span>
                </button>
              ) : (
                <button type="button" className="v-btn" onClick={() => setTimer({ id: focus.id, end: Date.now() + minutesOf(focus) * 60000 })}>{minutesOf(focus)}분 시작하기</button>
              )}
              <button type="button" className="v-btn-2" onClick={() => { setTimer(null); postpone(focus) }}>미루기</button>
            </div>
          </>
        ) : (
          <>
            <p className="v-focus-title">{done.length ? '오늘 할 일을 다 마쳤어요.' : '아직 할 일이 없어요.'}</p>
            <p className="v-caption v-focus-meta">{done.length ? '남은 힘은 쉬는 데 써도 좋아요.' : '아래에 오늘 할 일을 하나 적어 볼까요?'}</p>
          </>
        )}
      </Section>

      <Section label="오늘 할 일" flush aria-label="오늘 할 일" aside={<span className="v-mono">{used} / {budget} AP</span>}>
        <ul className="v-list">
          {inToday.map(rowFor)}
          {done.map(rowFor)}
          <TaskRow id="task-recovery" checked={recDone} onToggle={toggleRecovery}
            title={missionsFor(checkin.ap, checkin.date)[0]} tag="회복" value={`+${RECOVERY_AP}`} recovery />
        </ul>
        <VAddTask setTasks={setTasks} goals={goals.filter((g) => g.status === 'active')} />
      </Section>

      {!!later.length && (
        <Section label="오늘은 넘겨도 되는 일" aria-label="오늘은 넘겨도 되는 일" aside={<span className="v-mono">AP 밖</span>}>
          <ul className="v-list">{later.map(rowFor)}</ul>
        </Section>
      )}

      <div className="v-foot-links">
        <button type="button" className="v-link ink" onClick={() => setEditing(!editing)}>{editing ? '편집 끝내기' : '할 일 편집'}</button>
        {!checkin.provisional && <button type="button" className="v-link ink" onClick={onReplan}>계획 다시 짜기</button>}
      </div>
      {ai?.greeting && ai.author !== 'self' && <p className="v-caption v-note">{ai.source === 'ai' ? 'AI 메모' : '오늘 메모'} · {ai.greeting}</p>}
    </div>
  )
}

function VAddTask({ setTasks, goals = [] }) {
  const { uid, notify } = useApp()
  const [title, setTitle] = useState('')
  const [difficulty, setDifficulty] = useState(1)
  const [goalId, setGoalId] = useState('')
  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      const row = await db.addTask(uid, { title: title.trim(), difficulty, due_date: today(), ...(goalId ? { goal_id: goalId } : {}) })
      setTasks((list) => [...list, row])
      setTitle('')
    } catch (err) { notify(err.message) }
  }
  return (
    <form className="v-add" onSubmit={add}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일 더하기" aria-label="할 일 이름" maxLength={120} />
      <div className="v-add-opts">
        <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} aria-label="무게">
          {Object.entries(DIFFICULTY).map(([k, d]) => <option key={k} value={k}>{d.label} · {d.cost} AP</option>)}
        </select>
        {!!goals.length && (
          <select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="연결할 목표">
            <option value="">목표 없음</option>
            {goals.map((g) => <option key={g.id} value={g.id}>{g.title.slice(0, 14)}</option>)}
          </select>
        )}
        <button className="v-link ink" disabled={!title.trim()}>더하기</button>
      </div>
    </form>
  )
}
