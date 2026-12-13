import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { today, prettyDate } from '../lib/date'
import { SURVEY, baselineHR, computeAP, apLevel, DIFFICULTY, planTasks, missionsFor, weatherFromMood } from '../lib/condition'
import { makeDailyPlan } from '../lib/ai'
import { aiLevel, LEVELS, selfCheckQuestions, costOf, weekStart } from '../lib/autonomy'
import { XP } from '../lib/growth'
import { goalPace, PACE_LABEL } from '../lib/goals'
import { setMood } from '../lib/fx'
import WeekMoons from '../WeekMoons'

export default function TodayPage() {
  const { uid, profile, notify, award, setTab } = useApp()
  const date = today()
  const [checkin, setCheckin] = useState(undefined)
  const [tasks, setTasks] = useState([])
  const [goals, setGoals] = useState([])
  const [step, setStep] = useState('schedule') // schedule → condition (체크인 전)
  const [redo, setRedo] = useState(false)
  const [replan, setReplan] = useState(false)

  useEffect(() => {
    db.getCheckin(uid, date).then(setCheckin).catch((e) => notify(e.message))
    db.listTasks(uid, date).then(setTasks).catch((e) => notify(e.message))
    db.listGoals(uid).then(setGoals).catch(() => setGoals([]))
  }, [uid, date, notify])

  // 감성 효과의 물감 색이 오늘 컨디션을 따라가요
  useEffect(() => { setMood(checkin?.ap != null ? apLevel(checkin.ap).key : null) }, [checkin?.ap])

  if (checkin === undefined) return <p className="muted">불러오는 중…</p>
  const level = aiLevel(profile)
  const activeGoals = goals.filter((g) => g.status === 'active')

  // ① 일정 정리 → ② 컨디션 체크
  if (!checkin || redo) {
    return (
      <div className="stack">
        <h1 className="page-title">{prettyDate(date)}</h1>
        <Steps current={step === 'schedule' && !redo ? 0 : 1} />
        {step === 'schedule' && !redo ? (
          <section className="card stack">
            <h2>오늘 일정부터 정리해요</h2>
            <p className="small muted">오늘 꼭 해야 할 일, 약속, 마감을 적어 주세요. 어제 못 끝낸 일은 자동으로 이어져요.</p>
            <TaskList setTasks={setTasks} plan={tasks.filter((t) => !t.done)} soft={false} goals={goals} />
            <AddTask setTasks={setTasks} goals={activeGoals} />
            {!activeGoals.length && (
              <p className="hint small">아직 중장기 목표가 없어요. <button className="link-btn" onClick={() => setTab('goals')}>목표를 세우면</button> 매일 아침 오늘 할 몫을 AI가 같이 챙겨 줘요.</p>
            )}
            <button className="btn primary" onClick={() => setStep('condition')}>다음: 컨디션 체크</button>
          </section>
        ) : (
          <CheckinCard
            onDone={async (row, first) => {
              setCheckin(row)
              setRedo(false)
              setReplan(true)
              if (first) await award(XP.checkin, '아침 체크인')
            }}
            onBack={redo ? () => setRedo(false) : () => setStep('schedule')}
            isRedo={!!checkin}
          />
        )}
      </div>
    )
  }

  // ③ 오늘 계획: 1단계는 AI 가 제안, 2~4단계는 내가 먼저 짜요
  if (!checkin.plan || replan) {
    const onApplied = (plan, newRows, postponedIds = []) => {
      setCheckin({ ...checkin, plan })
      setTasks((list) => [...list.filter((t) => !postponedIds.includes(t.id)), ...newRows])
      setReplan(false)
    }
    return (
      <div className="stack">
        <h1 className="page-title">{prettyDate(date)}</h1>
        <Steps current={2} label={level === 1 ? 'AI 오늘 계획' : '내 오늘 계획'} />
        {level === 1
          ? <PlanReview date={date} checkin={checkin} tasks={tasks} goals={goals} onApplied={onApplied}
              onSkip={checkin.plan ? () => setReplan(false) : null} />
          : <SelfPlan level={level} date={date} checkin={checkin} tasks={tasks} setTasks={setTasks} goals={goals} onApplied={onApplied}
              onSkip={checkin.plan ? () => setReplan(false) : null} />}
      </div>
    )
  }

  return <TodayPlan date={date} checkin={checkin} tasks={tasks} setTasks={setTasks} goals={goals}
    onRedo={() => setRedo(true)} onReplan={() => setReplan(true)} />
}

function Steps({ current, label = '오늘 계획' }) {
  const names = ['일정 정리', '컨디션 체크', label]
  return (
    <ol className="steps" aria-label="아침 루틴">
      {names.map((n, i) => <li key={n} className={i === current ? 'on' : i < current ? 'past' : ''} aria-current={i === current ? 'step' : undefined}>{n}</li>)}
    </ol>
  )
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
      <section className="card plan-loading">
        <p className="now-title">AI가 오늘 계획을 짜는 중…</p>
        <p className="small muted">컨디션 {checkin.ap} AP, 오늘 일정 {tasks.filter((t) => !t.done).length}개, 목표 {goals.filter((g) => g.status === 'active').length}개를 함께 보고 있어요.</p>
      </section>
    )
  }

  return (
    <section className="card stack plan-review">
      <p className="eyebrow">{plan.source === 'ai' ? 'AI 오늘 계획' : '오늘 계획 (기본 규칙, AI 연결 안 됨)'}</p>
      <p className="plan-greeting">{plan.greeting}</p>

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
    <section className="card stack self-plan">
      <p className="eyebrow">AI 도움 {level}단계 · {LEVELS[level].name}</p>
      <h2>오늘 계획을 직접 짜 볼까요?</h2>
      <div className="budget">
        <div className="bar"><span style={{ width: `${Math.min(100, (planned / Math.max(1, checkin.ap)) * 100)}%`, background: over ? 'var(--danger)' : undefined }} /></div>
        <p className="small muted num">계획 {planned} / 오늘 컨디션 {checkin.ap} AP{over ? ' · 조금 많아요' : ''}</p>
      </div>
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
    </section>
  )
}

function CheckinCard({ onDone, onBack, isRedo }) {
  const { uid, notify } = useApp()
  const date = today()
  const [bpm, setBpm] = useState('')
  const [survey, setSurvey] = useState(Object.fromEntries(SURVEY.map((s) => [s.id, 3])))
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const hr = bpm ? Number(bpm) : null
      const history = device.listHeartRates(uid)
      // ▼ 여기서부터 기기 안에서만 계산 (온디바이스)
      const { ap, mood, hrNote } = computeAP(survey, hr, baselineHR(history, date))
      if (hr) device.addHeartRate(uid, date, hr)
      device.saveSurvey(uid, date, survey)
      // ▲ 서버로는 결과(AP, 기분 단계)만 보냄
      const row = await db.saveCheckin(uid, { date, ap, mood })
      // 친구에게 보이는 감정 날씨도 자동 갱신 (달성률은 공유하지 않음)
      const prev = await db.getMyStatus(uid)
      await db.setMyStatus(uid, { weather: weatherFromMood(mood), resting: prev?.resting ?? false, message: prev?.message ?? null })
      notify(hrNote)
      onDone(row, !isRedo)
    } catch (err) {
      notify(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>컨디션 체크</h2>
      <p className="muted">1분이면 오늘의 활동 포인트(AP)가 나와요. AI가 이걸 보고 오늘 강도를 정해요.</p>
      <label>
        기상 직후 심박수 (bpm, 선택)
        <input type="number" inputMode="numeric" min={35} max={150} value={bpm}
          onChange={(e) => setBpm(e.target.value)} placeholder="워치 값을 넣거나 아래에서 직접 재요" />
      </label>
      <PulseTap onResult={(v) => setBpm(String(v))} />
      {SURVEY.map((s) => (
        <fieldset key={s.id} className="likert">
          <legend>{s.q}</legend>
          <div className="likert-row">
            <span className="muted small">{s.low}</span>
            {[1, 2, 3, 4, 5].map((v) => (
              <button type="button" key={v} aria-label={`${v}점`}
                className={survey[s.id] === v ? 'dot on' : 'dot'}
                onClick={() => setSurvey({ ...survey, [s.id]: v })}>{v}</button>
            ))}
            <span className="muted small">{s.high}</span>
          </div>
        </fieldset>
      ))}
      <div className="row">
        {onBack && <button type="button" className="btn" onClick={onBack}>이전</button>}
        <button className="btn primary grow" disabled={busy}>{busy ? '분석 중…' : '컨디션 저장하고 계획 받기'}</button>
      </div>
      <p className="fineprint">심박수와 설문 원본은 이 기기에서만 분석돼요.</p>
    </form>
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

  return { complete, postpone, remove }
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

// 오늘 화면 (시안 D: '지금 한 가지' + 에너지 배터리) + AI 아침 브리핑
//   AI 계획이 있으면 그 순서를, 없으면(자기주도 모드) 난이도 규칙을 따라요.
function TodayPlan({ date, checkin, tasks, setTasks, goals, onRedo, onReplan }) {
  const { uid } = useApp()
  const lvl = apLevel(checkin.ap)
  const ai = checkin.plan ?? null
  const isSelf = ai?.author === 'self'
  const { complete, postpone } = useTaskActions(setTasks)
  const open = tasks.filter((t) => !t.done)
  const done = tasks.filter((t) => t.done)
  const goalName = Object.fromEntries(goals.map((g) => [g.id, g.title]))
  const reasons = Object.fromEntries((ai?.today ?? []).map((x) => [x.task_id, x.reason]))

  let inToday, later
  if (ai) {
    const order = ai.order ?? []
    inToday = order.map((id) => open.find((t) => t.id === id)).filter(Boolean)
    // 계획 뒤에 새로 적은 일도 오늘 목록 끝에 붙여요
    later = []
    open.filter((t) => !order.includes(t.id)).forEach((t) => (t.due_date === date && t.created_at > (ai.applied_at ?? '') ? inToday : later).push(t))
  } else {
    const { plan } = planTasks(tasks, checkin.ap)
    inToday = plan
    later = []
  }
  const [now, ...nextList] = inToday.length ? inToday : later
  const laterList = inToday.length ? later : later.slice(1)
  const usedIn = inToday.reduce((s, t) => s + DIFFICULTY[t.difficulty].cost, 0)
  const left = Math.max(0, checkin.ap - usedIn)
  const why = (t) => t.reason || reasons[t.id]

  return (
    <div className="stack">
      <WeekMoons uid={uid} todayAp={checkin.ap} />
      <section className="energy" aria-label="오늘의 에너지">
        <div className="row between">
          <p className="small muted">{prettyDate(date)} · {lvl.label}</p>
          <button className="link-btn" onClick={onRedo}>다시 체크인</button>
        </div>
        <div className="energy-row">
          <strong className="energy-ap num">{checkin.ap}<small> AP</small></strong>
          <div className="grow">
            <div className="battery" role="img" aria-label={`오늘 에너지 ${checkin.ap} AP 중 ${usedIn} AP 계획, ${left} AP 여유`}>
              {inToday.map((t) => (
                <span key={t.id} className={`seg s${t.difficulty}${now && t.id === now.id ? ' now' : ''}`} style={{ flexGrow: DIFFICULTY[t.difficulty].cost }} />
              ))}
              {left > 0 && <span className="seg free" style={{ flexGrow: left }} />}
            </div>
            <p className="small muted num">계획 {usedIn} · 여유 {left} AP</p>
          </div>
        </div>
      </section>

      {ai && isSelf && (
        <div className="row between briefing-self">
          <span className="small muted">내가 짠 계획 · {ai.planned_ap ?? usedIn} AP</span>
          <button className="link-btn" onClick={onReplan}>계획 다시 짜기</button>
        </div>
      )}
      {ai && !isSelf && (
        <details className="briefing">
          <summary>
            <span className="eyebrow">{ai.source === 'ai' ? 'AI 브리핑' : '오늘 브리핑'}</span>
            <span className="briefing-text">{ai.greeting}</span>
          </summary>
          {!!ai.goal_notes?.length && (
            <ul className="goal-notes small">
              {ai.goal_notes.map((n) => <li key={n.goal_id}><strong>{goalName[n.goal_id] ?? '목표'}</strong> · {n.note}</li>)}
            </ul>
          )}
          {ai.tip && <p className="small">팁 · {ai.tip}</p>}
          <button className="link-btn" onClick={onReplan}>계획 다시 짜기</button>
        </details>
      )}

      {now ? (
        <section className="now-card">
          <p className="now-eyebrow">{isSelf ? '내가 정한 다음 일' : '지금 하면 좋은 일'}</p>
          <p className="now-title">{now.title}</p>
          <p className="small now-meta">
            <span className={`diff d${now.difficulty}`}>{DIFFICULTY[now.difficulty].label}</span> · 배터리 {DIFFICULTY[now.difficulty].cost} AP
            {now.minutes && ` · ${now.minutes}분`}
            {now.goal_id && goalName[now.goal_id] && ` · ${goalName[now.goal_id]}`}
            {now.due_date < date && ' · 이어서 하는 일'}
          </p>
          {!isSelf && <p className="small now-why">{why(now) ?? lvl.message}</p>}
          <div className="row">
            <button className="btn primary grow" onClick={() => complete(now)}>다 했어요</button>
            <button className="btn" onClick={() => postpone(now)}>내일로</button>
          </div>
        </section>
      ) : (
        <section className="now-card empty">
          <p className="now-title">{done.length ? '오늘 담은 일을 다 마쳤어요' : '아직 할 일이 없어요'}</p>
          <p className="small muted">{done.length ? '남은 에너지는 쉬는 데 써도 좋아요.' : '아래에 오늘 할 일을 가볍게 하나 적어 볼까요?'}</p>
        </section>
      )}

      {!isSelf && !ai?.tip && <p className="mission">오늘의 작은 미션 · {missionsFor(checkin.ap, checkin.date)[0]}</p>}

      <section>
        {!!nextList.length && (
          <>
            <h2 className="list-h">그다음</h2>
            <TaskList setTasks={setTasks} plan={nextList} soft={false} goals={goals} reasons={reasons} />
          </>
        )}
        {!!laterList.length && (
          <>
            <h2 className="list-h">{ai ? '계획 밖의 일' : '내일로 미뤄도 괜찮은 일'}</h2>
            <TaskList setTasks={setTasks} plan={laterList} soft goals={goals} />
          </>
        )}
        <AddTask setTasks={setTasks} goals={goals.filter((g) => g.status === 'active')} />
        {!!done.length && (
          <details className="done-box">
            <summary className="small muted">완료한 일 {done.length}개</summary>
            <ul className="tasks done">{done.map((t) => <li key={t.id}>✔ {t.title}</li>)}</ul>
          </details>
        )}
      </section>
    </div>
  )
}

function TaskList({ setTasks, plan, soft, goals = [], reasons = {} }) {
  const { complete, postpone, remove } = useTaskActions(setTasks)
  const goalName = Object.fromEntries(goals.map((g) => [g.id, g.title]))
  return (
    <ul className="line-list">
      {plan.map((t) => {
        const sub = [t.goal_id && goalName[t.goal_id] && goalName[t.goal_id], t.minutes && `${t.minutes}분`, t.reason || reasons[t.id]].filter(Boolean).join(' · ')
        return (
          <li key={t.id} className={soft ? 'soft' : ''}>
            <button className="check" aria-label={`${t.title} 완료`} onClick={() => complete(t)} />
            <span className="grow">{t.title}{sub && <><br /><span className="small muted">{sub}</span></>}</span>
            <span className={`cost diff d${t.difficulty} num`}>{DIFFICULTY[t.difficulty].cost}</span>
            {!soft && <button className="btn ghost small" onClick={() => postpone(t)} aria-label={`${t.title} 내일로`}>내일로</button>}
            <button className="btn ghost small" aria-label={`${t.title} 지우기`} onClick={() => remove(t)}>✕</button>
          </li>
        )
      })}
    </ul>
  )
}
