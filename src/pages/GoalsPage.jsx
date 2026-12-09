import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { today, prettyDate } from '../lib/date'
import { breakdownGoal } from '../lib/ai'
import { goalPace, PACE_LABEL } from '../lib/goals'
import { XP } from '../lib/growth'

export default function GoalsPage() {
  const { uid, notify } = useApp()
  const [goals, setGoals] = useState(null)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    db.listGoals(uid).then(setGoals).catch((e) => notify(e.message))
  }, [uid, notify])

  if (!goals) return <p className="muted">불러오는 중…</p>
  const active = goals.filter((g) => g.status !== 'done')
  const done = goals.filter((g) => g.status === 'done')

  return (
    <div className="stack">
      <div className="row between">
        <h1 className="page-title">나의 목표</h1>
        {!adding && <button className="btn primary small" onClick={() => setAdding(true)}>목표 추가</button>}
      </div>
      {adding && (
        <GoalForm onSaved={(g) => { setGoals([...goals, g]); setAdding(false) }} onCancel={() => setAdding(false)} />
      )}
      {!active.length && !adding && (
        <section className="card empty-goal">
          <p>아직 목표가 없어요.</p>
          <p className="small muted">3개월, 6개월 뒤에 이루고 싶은 것을 적으면 AI가 단계로 나누고, 매일 아침 오늘 할 몫을 일정에 끼워 넣어 줘요.</p>
          <button className="btn primary" onClick={() => setAdding(true)}>첫 목표 정하기</button>
        </section>
      )}
      {active.map((g) => (
        <GoalCard key={g.id} goal={g}
          onChange={(row) => setGoals(goals.map((x) => (x.id === row.id ? row : x)))}
          onDelete={() => setGoals(goals.filter((x) => x.id !== g.id))} />
      ))}
      {!!done.length && (
        <details className="done-box">
          <summary className="small muted">이룬 목표 {done.length}개</summary>
          {done.map((g) => <p key={g.id} className="small">🏁 {g.title}</p>)}
        </details>
      )}
    </div>
  )
}

const plusDays = (n) => today(n)

// 목표 입력 → AI 가 단계로 쪼갬 → 확인·수정 후 저장
export function GoalForm({ onSaved, onCancel, cancelLabel = '취소' }) {
  const { uid, profile, notify } = useApp()
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [deadline, setDeadline] = useState(plusDays(90))
  const [hours, setHours] = useState(5)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)

  async function plan(e) {
    e.preventDefault()
    if (!title.trim()) return
    if (deadline <= today()) return notify('마감일은 오늘 이후로 정해 주세요')
    setBusy(true)
    try {
      setDraft(await breakdownGoal({ title: title.trim(), why: why.trim(), deadline, hoursPerWeek: hours }, profile.ai_enabled))
    } finally { setBusy(false) }
  }

  async function save() {
    setBusy(true)
    try {
      const row = await db.addGoal(uid, {
        title: title.trim(), why: why.trim() || null, deadline,
        milestones: draft.milestones.filter((m) => m.title.trim()),
        routine: draft.routine?.title ? draft.routine : null,
      })
      notify('목표를 세웠어요. 내일 아침부터 계획에 반영돼요.')
      onSaved(row)
    } catch (err) { notify(err.message) } finally { setBusy(false) }
  }

  const setMs = (id, patch) => setDraft({ ...draft, milestones: draft.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)) })

  if (draft) {
    return (
      <section className="card stack">
        <p className="eyebrow">{draft.source === 'ai' ? 'AI가 나눈 단계' : '기본 단계 (AI 연결 안 됨)'}</p>
        <h2>{title}</h2>
        <p className="small muted">마감 {prettyDate(deadline)} · 고치고 싶은 곳은 바로 고치세요.</p>
        <ol className="ms-edit">
          {draft.milestones.map((m) => (
            <li key={m.id}>
              <input value={m.title} maxLength={80} aria-label="단계 이름" onChange={(e) => setMs(m.id, { title: e.target.value })} />
              <input type="date" value={m.due} max={deadline} aria-label="단계 마감" onChange={(e) => setMs(m.id, { due: e.target.value })} />
              <button className="btn ghost small" aria-label="단계 지우기"
                onClick={() => setDraft({ ...draft, milestones: draft.milestones.filter((x) => x.id !== m.id) })}>✕</button>
            </li>
          ))}
        </ol>
        <button className="link-btn" onClick={() => setDraft({ ...draft, milestones: [...draft.milestones, { id: crypto.randomUUID(), title: '', due: deadline, done: false }] })}>+ 단계 추가</button>
        {draft.routine && (
          <label>반복 습관 (매일 아침 계획에 넣을 작은 행동)
            <input value={draft.routine.title} maxLength={40}
              onChange={(e) => setDraft({ ...draft, routine: { ...draft.routine, title: e.target.value } })} />
            <span className="small muted">주 {draft.routine.perWeek ?? 5}회 · 한 번에 {draft.routine.minutes ?? 30}분</span>
          </label>
        )}
        {draft.advice && <p className="hint">{draft.advice}</p>}
        <div className="row">
          <button className="btn" onClick={() => setDraft(null)}>다시 입력</button>
          <button className="btn primary grow" onClick={save} disabled={busy || !draft.milestones.length}>이대로 목표 세우기</button>
        </div>
      </section>
    )
  }

  return (
    <form className="card stack" onSubmit={plan}>
      <label>이루고 싶은 목표
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="예: 3월까지 토익 850점" autoFocus />
      </label>
      <label>왜 이루고 싶나요? (선택)
        <input value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="예: 상반기 인턴 지원" />
      </label>
      <div className="row">
        <label className="grow">마감일
          <input type="date" value={deadline} min={plusDays(1)} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        <label className="grow">일주일에 쓸 시간
          <select value={hours} onChange={(e) => setHours(Number(e.target.value))}>
            {[2, 3, 5, 7, 10, 14].map((h) => <option key={h} value={h}>{h}시간</option>)}
          </select>
        </label>
      </div>
      <div className="row">
        {onCancel && <button type="button" className="btn" onClick={onCancel}>{cancelLabel}</button>}
        <button className="btn primary grow" disabled={busy || !title.trim()}>{busy ? 'AI가 단계를 나누는 중…' : '단계로 나눠 보기'}</button>
      </div>
    </form>
  )
}

function GoalCard({ goal, onChange, onDelete }) {
  const { uid, notify, award } = useApp()
  const p = goalPace(goal)
  const pace = PACE_LABEL[p.status]

  async function toggle(m) {
    const milestones = goal.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x))
    const allDone = milestones.every((x) => x.done)
    try {
      const row = await db.updateGoal(uid, goal.id, { milestones, status: allDone ? 'done' : 'active' })
      onChange(row)
      if (!m.done) await award(allDone ? XP.quest * 6 : XP.quest * 2, allDone ? '목표 달성! 🎉' : '단계 하나 완료')
    } catch (err) { notify(err.message) }
  }
  async function remove() {
    if (!confirm(`'${goal.title}' 목표를 지울까요?`)) return
    try { await db.deleteGoal(uid, goal.id); onDelete() } catch (err) { notify(err.message) }
  }

  return (
    <article className="card goal">
      <header className="row between">
        <h2 className="goal-title">{goal.title}</h2>
        <span className={`pill pace-${pace.cls}`}>{pace.label}</span>
      </header>
      <p className="small muted num">
        {p.daysLeft >= 0 ? `D-${p.daysLeft}` : `마감 ${-p.daysLeft}일 지남`} · {prettyDate(goal.deadline)} · 단계 {p.doneCount}/{p.total}
      </p>
      <div className="bar goal-bar" role="img" aria-label={`진도 ${Math.round(p.progress * 100)}%, 기간 ${Math.round(p.elapsed * 100)}% 지남`}>
        <span style={{ width: `${p.progress * 100}%` }} />
        <i className="time-mark" style={{ left: `${p.elapsed * 100}%` }} />
      </div>
      <p className="fineprint">막대는 진도, 세로선은 지금까지 지난 기간이에요.</p>
      <ul className="ms-list">
        {goal.milestones.map((m) => (
          <li key={m.id} className={m.done ? 'done' : m.due < today() ? 'late' : ''}>
            <button className={`check${m.done ? ' on' : ''}`} aria-label={`${m.title} ${m.done ? '완료 취소' : '완료'}`} onClick={() => toggle(m)} />
            <span className="grow">{m.title}</span>
            <span className="small muted num">~{m.due.slice(5).replace('-', '/')}</span>
          </li>
        ))}
      </ul>
      {goal.routine?.title && <p className="small">반복 습관 · {goal.routine.title}</p>}
      {goal.why && <p className="small muted">왜: {goal.why}</p>}
      <button className="btn ghost small" onClick={remove}>목표 지우기</button>
    </article>
  )
}
