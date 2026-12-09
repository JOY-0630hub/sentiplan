import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { today, prettyDate } from '../lib/date'
import { SURVEY, baselineHR, computeAP, apLevel, DIFFICULTY, planTasks, missionsFor, weatherFromMood } from '../lib/condition'
import { XP } from '../lib/growth'

export default function TodayPage() {
  const { uid, profile, notify, award } = useApp()
  const date = today()
  const [checkin, setCheckin] = useState(undefined)
  const [tasks, setTasks] = useState([])
  const [redo, setRedo] = useState(false)

  useEffect(() => {
    db.getCheckin(uid, date).then(setCheckin).catch((e) => notify(e.message))
    db.listTasks(uid, date).then(setTasks).catch((e) => notify(e.message))
  }, [uid, date, notify])

  if (checkin === undefined) return <p className="muted">불러오는 중…</p>

  return (
    <div className="stack">
      <h1 className="page-title">{prettyDate(date)}</h1>
      {!checkin || redo ? (
        <CheckinCard
          onDone={async (row, first) => {
            setCheckin(row)
            setRedo(false)
            if (first) await award(XP.checkin, '아침 체크인')
          }}
          isRedo={!!checkin}
        />
      ) : (
        <ConditionCard checkin={checkin} onRedo={() => setRedo(true)} aiOn={profile.ai_enabled} />
      )}
      <Planner tasks={tasks} setTasks={setTasks} ap={checkin?.ap ?? 50} aiOn={profile.ai_enabled && !!checkin} />
    </div>
  )
}

function CheckinCard({ onDone, isRedo }) {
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
      <h2>☀️ 아침 체크인</h2>
      <p className="muted">일어나자마자 1분이면 돼요. 오늘의 활동 포인트(AP)를 계산해 드릴게요.</p>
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
      <button className="btn primary" disabled={busy}>{busy ? '분석 중…' : '오늘의 AP 계산하기'}</button>
      <p className="fineprint">🔒 심박수와 설문 원본은 이 기기에서만 분석돼요.</p>
    </form>
  )
}

function ConditionCard({ checkin, onRedo, aiOn }) {
  const lvl = apLevel(checkin.ap)
  return (
    <section className="card condition">
      <div className="ap-ring" style={{ '--p': checkin.ap, '--c': lvl.color }}>
        <div><strong>{checkin.ap}</strong><span>AP</span></div>
      </div>
      <div className="grow">
        <div className="pill" style={{ background: lvl.color }}>{lvl.emoji} {lvl.label}</div>
        <p>{aiOn ? lvl.message : '자기주도 모드예요. 오늘의 일정은 직접 정해 보세요.'}</p>
        <button className="btn ghost small" onClick={onRedo}>다시 체크인</button>
      </div>
      {aiOn && (
        <div className="missions">
          <h3>오늘의 적응형 미션</h3>
          <ul>{missionsFor(checkin.ap, checkin.date).map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
    </section>
  )
}

function Planner({ tasks, setTasks, ap, aiOn }) {
  const { uid, notify, award } = useApp()
  const [title, setTitle] = useState('')
  const [difficulty, setDifficulty] = useState(2)
  const { plan, used, done } = planTasks(tasks, ap)
  const date = today()

  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      const row = await db.addTask(uid, { title: title.trim(), difficulty, due_date: date })
      setTasks([...tasks, row])
      setTitle('')
    } catch (err) { notify(err.message) }
  }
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
    } catch (err) { notify(err.message) }
  }

  const over = used > ap
  return (
    <section className="card">
      <h2>📝 오늘의 일정</h2>
      {aiOn && (
        <div className="budget">
          <div className="bar"><span style={{ width: `${Math.min(100, (used / Math.max(ap, 1)) * 100)}%`, background: over ? 'var(--rest)' : 'var(--accent)' }} /></div>
          <p className="small muted">계획한 일정 {used} AP / 오늘 컨디션 {ap} AP {over && '· 조금 많아요. 몇 개는 내일로 미뤄도 괜찮아요.'}</p>
        </div>
      )}
      <form className="row" onSubmit={add}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="할 일 추가" maxLength={120} />
        <select value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value))} aria-label="난이도">
          {Object.entries(DIFFICULTY).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
        </select>
        <button className="btn primary">추가</button>
      </form>
      <ul className="tasks">
        {plan.map((t) => (
          <li key={t.id} className={aiOn && t.suggestPostpone ? 'soft' : ''}>
            <button className="check" aria-label="완료" onClick={() => complete(t)} />
            <div className="grow">
              <div>{t.title}</div>
              <div className="small muted">
                <span className={`diff d${t.difficulty}`}>{DIFFICULTY[t.difficulty].label}</span>
                {t.due_date < date && ' · 이어서 하는 일'}
                {aiOn && (t.recommended ? ' · ✨ 오늘 추천' : ' · 내일로 미뤄도 괜찮아요')}
              </div>
            </div>
            <button className="btn ghost small" onClick={() => postpone(t)}>내일로</button>
            <button className="btn ghost small" aria-label="삭제" onClick={() => remove(t)}>✕</button>
          </li>
        ))}
        {!plan.length && <li className="muted">아직 할 일이 없어요. 오늘은 가볍게 시작해요.</li>}
      </ul>
      {!!done.length && (
        <details>
          <summary className="small muted">완료한 일 {done.length}개</summary>
          <ul className="tasks done">{done.map((t) => <li key={t.id}>✔ {t.title}</li>)}</ul>
        </details>
      )}
    </section>
  )
}
