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

  if (!checkin || redo) {
    return (
      <div className="stack">
        <h1 className="page-title">{prettyDate(date)}</h1>
        <CheckinCard
          onDone={async (row, first) => {
            setCheckin(row)
            setRedo(false)
            if (first) await award(XP.checkin, '아침 체크인')
          }}
          isRedo={!!checkin}
        />
        {/* 체크인 전에도 할 일은 적어 둘 수 있어요 */}
        <section className="stack">
          <h2 className="list-h">오늘의 일정</h2>
          <TaskList tasks={tasks} setTasks={setTasks} plan={planTasks(tasks, 50).plan} soft={false} />
          <AddTask setTasks={setTasks} />
        </section>
      </div>
    )
  }
  return <TodayPlan date={date} checkin={checkin} tasks={tasks} setTasks={setTasks} aiOn={profile.ai_enabled} onRedo={() => setRedo(true)} />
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
      <h2>아침 체크인</h2>
      <p className="muted">1분이면 오늘의 활동 포인트(AP)가 나와요.</p>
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
            const row = await db.addTask(uid, { title: t.title, difficulty: t.difficulty, due_date: t.due_date })
            setTasks((list) => [...list, row])
          } catch (err) { notify(err.message) }
        },
      })
    } catch (err) { notify(err.message) }
  }

  return { complete, postpone, remove }
}

function AddTask({ setTasks }) {
  const { uid, notify } = useApp()
  const [title, setTitle] = useState('')
  const [difficulty, setDifficulty] = useState(2)
  async function add(e) {
    e.preventDefault()
    if (!title.trim()) return
    try {
      const row = await db.addTask(uid, { title: title.trim(), difficulty, due_date: today() })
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
      <button className="btn primary">추가</button>
    </form>
  )
}

// 오늘 화면 (디자인 리뷰 시안 D: '지금 한 가지' + 에너지 배터리)
//   1) 오늘 AP 와 배터리: 오늘 담은 일이 칸을 채워요
//   2) 지금 하면 좋은 일 하나를 크게
//   3) 그다음 / 내일로 미뤄도 괜찮은 일
function TodayPlan({ date, checkin, tasks, setTasks, aiOn, onRedo }) {
  const lvl = apLevel(checkin.ap)
  const { plan, done } = planTasks(tasks, checkin.ap)
  const { complete, postpone } = useTaskActions(setTasks)
  const inToday = aiOn ? plan.filter((t) => t.recommended) : plan
  const later = aiOn ? plan.filter((t) => !t.recommended) : []
  const [now, ...next] = inToday.length ? inToday : plan
  const nextList = inToday.length ? next : []
  const laterList = inToday.length ? later : later.filter((t) => t.id !== now?.id)
  const usedIn = inToday.reduce((s, t) => s + DIFFICULTY[t.difficulty].cost, 0)
  const left = Math.max(0, checkin.ap - usedIn)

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

      {now ? (
        <section className="now-card">
          <p className="now-eyebrow">{aiOn ? '지금 하면 좋은 일' : '다음 할 일'}</p>
          <p className="now-title">{now.title}</p>
          <p className="small now-meta">
            <span className={`diff d${now.difficulty}`}>{DIFFICULTY[now.difficulty].label}</span> · 배터리 {DIFFICULTY[now.difficulty].cost} AP
            {now.due_date < date && ' · 이어서 하는 일'}
            {aiOn && ` · ${lvl.message}`}
          </p>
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

      {aiOn && <p className="mission">오늘의 작은 미션 · {missionsFor(checkin.ap, checkin.date)[0]}</p>}

      <section>
        {!!nextList.length && (
          <>
            <h2 className="list-h">그다음</h2>
            <TaskList tasks={tasks} setTasks={setTasks} plan={nextList} soft={false} />
          </>
        )}
        {!!laterList.length && (
          <>
            <h2 className="list-h">내일로 미뤄도 괜찮은 일</h2>
            <TaskList tasks={tasks} setTasks={setTasks} plan={laterList} soft />
          </>
        )}
        <AddTask setTasks={setTasks} />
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

function TaskList({ setTasks, plan, soft }) {
  const { complete, postpone, remove } = useTaskActions(setTasks)
  return (
    <ul className="line-list">
      {plan.map((t) => (
        <li key={t.id} className={soft ? 'soft' : ''}>
          <button className="check" aria-label={`${t.title} 완료`} onClick={() => complete(t)} />
          <span className="grow">{t.title}</span>
          <span className={`cost diff d${t.difficulty} num`}>{DIFFICULTY[t.difficulty].cost}</span>
          {!soft && <button className="btn ghost small" onClick={() => postpone(t)} aria-label={`${t.title} 내일로`}>내일로</button>}
          <button className="btn ghost small" aria-label={`${t.title} 지우기`} onClick={() => remove(t)}>✕</button>
        </li>
      ))}
    </ul>
  )
}
