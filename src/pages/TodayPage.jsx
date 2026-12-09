import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { today, prettyDate } from '../lib/date'
import { SURVEY, baselineHR, computeAP, apLevel, DIFFICULTY, planTasks, missionsFor, weatherFromMood } from '../lib/condition'
import { makeDailyPlan } from '../lib/ai'
import { XP } from '../lib/growth'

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

  if (checkin === undefined) return <p className="muted">불러오는 중…</p>
  const aiOn = profile.ai_enabled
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

  // ③ AI 가 오늘 계획을 제안 → 확인
  if (aiOn && (!checkin.plan || replan)) {
    return (
      <div className="stack">
        <h1 className="page-title">{prettyDate(date)}</h1>
        <Steps current={2} />
        <PlanReview date={date} checkin={checkin} tasks={tasks} goals={goals}
          onApplied={(plan, newRows, postponedIds) => {
            setCheckin({ ...checkin, plan })
            setTasks((list) => [...list.filter((t) => !postponedIds.includes(t.id)), ...newRows])
            setReplan(false)
          }}
          onSkip={checkin.plan ? () => setReplan(false) : null} />
      </div>
    )
  }

  return <TodayPlan date={date} checkin={checkin} tasks={tasks} setTasks={setTasks} goals={goals} aiOn={aiOn}
    onRedo={() => setRedo(true)} onReplan={() => setReplan(true)} />
}

function Steps({ current }) {
  const names = ['일정 정리', '컨디션 체크', 'AI 오늘 계획']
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
      const saved = { ...plan, new_tasks: chosen, order: [...plan.today.map((x) => x.task_id), ...newRows.map((r) => r.id)], applied_at: new Date().toISOString() }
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
                  <br /><span className="small muted">{goalName[t.goal_id] ? `🎯 ${goalName[t.goal_id]} · ` : ''}{t.minutes ? `${t.minutes}분 · ` : ''}{t.reason}</span>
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
          onChange={(e) => setBpm(e.target.value)} placeholder="스마트워치나 맥박 측정 앱 값을 입력" />
      </label>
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
      <p className="fineprint">🔒 심박수와 설문 원본은 이 기기에서만 분석돼요.</p>
    </form>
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
    <form className="row" onSubmit={add}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일 추가" aria-label="할 일 이름" maxLength={120} />
      <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} aria-label="난이도">
        {Object.entries(DIFFICULTY).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
      </select>
      {!!goals.length && (
        <select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="연결할 목표">
          <option value="">목표 없음</option>
          {goals.map((g) => <option key={g.id} value={g.id}>🎯 {g.title.slice(0, 12)}</option>)}
        </select>
      )}
      <button className="btn primary">추가</button>
    </form>
  )
}

// 오늘 화면 (시안 D: '지금 한 가지' + 에너지 배터리) + AI 아침 브리핑
//   AI 계획이 있으면 그 순서를, 없으면(자기주도 모드) 난이도 규칙을 따라요.
function TodayPlan({ date, checkin, tasks, setTasks, goals, aiOn, onRedo, onReplan }) {
  const lvl = apLevel(checkin.ap)
  const ai = aiOn ? checkin.plan : null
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
      <section className="energy" aria-label="오늘의 에너지">
        <div className="row between">
          <p className="small muted">{prettyDate(date)} · {lvl.emoji} {lvl.label}</p>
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

      {ai && (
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
          <p className="now-eyebrow">{aiOn ? '지금 하면 좋은 일' : '다음 할 일'}</p>
          <p className="now-title">{now.title}</p>
          <p className="small now-meta">
            <span className={`diff d${now.difficulty}`}>{DIFFICULTY[now.difficulty].label}</span> · 배터리 {DIFFICULTY[now.difficulty].cost} AP
            {now.minutes && ` · ${now.minutes}분`}
            {now.goal_id && goalName[now.goal_id] && ` · 🎯 ${goalName[now.goal_id]}`}
            {now.due_date < date && ' · 이어서 하는 일'}
          </p>
          {aiOn && <p className="small now-why">{why(now) ?? lvl.message}</p>}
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

      {aiOn && !ai?.tip && <p className="mission">오늘의 작은 미션 · {missionsFor(checkin.ap, checkin.date)[0]}</p>}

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
        const sub = [t.goal_id && goalName[t.goal_id] && `🎯 ${goalName[t.goal_id]}`, t.minutes && `${t.minutes}분`, t.reason || reasons[t.id]].filter(Boolean).join(' · ')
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
