import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { today, prettyDate } from '../lib/date'
import { breakdownGoal } from '../lib/ai'
import { goalPace } from '../lib/goals'
import { XP } from '../lib/growth'
import { aiLevel, weekStart } from '../lib/autonomy'
import { ScreenHeader, Section, ProgressRule, TaskRow } from '../ui'

const md = (iso) => iso.slice(5).replace('-', '.')
const paceNote = (p) => {
  if (p.status === 'done') return '모든 단계를 마쳤어요. 수고했어요.'
  if (p.status === 'behind') return p.overdue ? `기한이 지난 단계가 ${p.overdue}개 있어요. AP 여유가 있는 날 아침 계획에 먼저 넣을게요.` : '기간보다 진도가 조금 느려요. 여유 있는 날에 몫을 하나씩 더 넣을게요.'
  if (p.status === 'ahead') return '기간보다 앞서 가고 있어요. 힘든 날엔 쉬어 가도 괜찮아요.'
  return p.next ? `다음 단계는 ‘${p.next.title}’예요. 아침마다 컨디션에 맞춰 몫을 넣을게요.` : '아침마다 컨디션에 맞춰 오늘 몫을 넣을게요.'
}

export default function GoalsPage() {
  const { uid, notify } = useApp()
  const [goals, setGoals] = useState(null)
  const [week, setWeek] = useState({})
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState(null)

  useEffect(() => {
    db.listGoals(uid).then(setGoals).catch((e) => notify(e.message))
    db.goalActivity(uid, weekStart(today())).then(setWeek).catch(() => setWeek({}))
  }, [uid, notify])

  if (!goals) return <p className="muted">불러오는 중…</p>
  const active = goals.filter((g) => g.status !== 'done').sort((a, b) => a.deadline.localeCompare(b.deadline))
  const done = goals.filter((g) => g.status === 'done')
  const focus = active.find((g) => g.id === openId) ?? active[0]
  const others = active.filter((g) => g !== focus)
  const change = (row) => setGoals(goals.map((x) => (x.id === row.id ? row : x)))

  return (
    <div className="v-page">
      <ScreenHeader left="중장기 목표" right={`${active.length}개 진행 중`} />
      <h1 className="v-headline" style={{ marginTop: 14 }}>멀리 있는 목표도<br />오늘 몫으로 나눠요.</h1>

      {adding && (
        <Section strong label="새 목표" className="v-gap26">
          <GoalForm onSaved={(g) => { setGoals([...goals, g]); setAdding(false); setOpenId(g.id) }} onCancel={() => setAdding(false)} />
        </Section>
      )}

      {!adding && !focus && (
        <Section strong label="아직 목표가 없어요" className="v-gap26">
          <p className="v-caption" style={{ marginTop: 10 }}>3개월, 6개월 뒤에 이루고 싶은 것을 적고 단계로 나눠 두면, 매일 아침 컨디션에 맞춰 오늘 할 몫을 챙겨 줘요.</p>
          <button type="button" className="v-btn" style={{ width: '100%', marginTop: 16 }} onClick={() => setAdding(true)}>첫 목표 세우기</button>
        </Section>
      )}

      {!adding && focus && <GoalFocus key={focus.id} goal={focus} nearest={focus === active[0]} weekDone={week[focus.id] ?? 0}
        onChange={change} onDelete={() => { setGoals(goals.filter((x) => x.id !== focus.id)); setOpenId(null) }} />}

      {!adding && (
        <section className="v-gap26" aria-label="다른 목표">
          {!!others.length && (
            <>
              <div className="v-label"><span>다른 목표</span></div>
              <ul className="v-goal-list">
                {others.map((g) => {
                  const p = goalPace(g)
                  const n = active.indexOf(g) + 1
                  return (
                    <li key={g.id}>
                      <button type="button" onClick={() => { setOpenId(g.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }} aria-label={`${g.title} 자세히 보기`}>
                        <span className="v-mono no">{String(n).padStart(2, '0')}</span>
                        <span className="name">{g.title}</span>
                        <span className="pct">{Math.round(p.progress * 100)}%</span>
                        <span />
                        <span className="sub"><ProgressRule value={p.progress} /><span>D-{Math.max(0, p.daysLeft)}</span></span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {focus && <button type="button" className="v-link ink" style={{ marginTop: 10, minHeight: 44 }} onClick={() => setAdding(true)}>+ 새 목표 세우기</button>}
          {!!done.length && (
            <details className="v-done">
              <summary className="v-caption">이룬 목표 {done.length}개</summary>
              <ul className="v-list">{done.map((g) => <li key={g.id} className="v-task done"><label>{g.title}</label></li>)}</ul>
            </details>
          )}
        </section>
      )}
    </div>
  )
}

function GoalFocus({ goal, nearest, weekDone, onChange, onDelete }) {
  const { uid, notify, award } = useApp()
  const p = goalPace(goal)
  const pct = Math.round(p.progress * 100)
  const perWeek = goal.routine?.perWeek ?? null

  async function toggle(m) {
    const milestones = goal.milestones.map((x) => (x.id === m.id ? { ...x, done: !x.done } : x))
    const allDone = milestones.every((x) => x.done)
    try {
      const row = await db.updateGoal(uid, goal.id, { milestones, status: allDone ? 'done' : 'active' })
      onChange(row)
      if (!m.done) await award(allDone ? XP.quest * 6 : XP.quest * 2, allDone ? '목표 달성' : '단계 하나 완료')
    } catch (err) { notify(err.message) }
  }
  async function remove() {
    if (!confirm(`'${goal.title}' 목표를 지울까요?`)) return
    try { await db.deleteGoal(uid, goal.id); onDelete() } catch (err) { notify(err.message) }
  }

  return (
    <Section strong label={nearest ? '가장 가까운 목표' : '보고 있는 목표'} className="v-gap26" aria-label={goal.title}
      aside={<span className="v-mono" style={{ color: 'var(--accent-text)' }}>{p.daysLeft >= 0 ? `D-${p.daysLeft}` : `${-p.daysLeft}일 지남`}</span>}>
      <p className="v-goal-title">{goal.title}</p>
      <div className="v-goal-hero">
        <div className="big">{pct}<small>%</small></div>
        <div className="week">{perWeek ? '이번 주 몫' : '이번 주 한 일'}<br /><span className="v-mono">{perWeek ? `${weekDone} / ${perWeek}` : weekDone}</span></div>
      </div>
      <div style={{ marginTop: 14 }}><ProgressRule value={p.progress} large label={`진행률 ${pct}%`} /></div>
      <div className="v-goal-dates v-mono"><span>{md(goal.created_at?.slice(0, 10) ?? today())} 시작</span><span>{md(goal.deadline)} 마감</span></div>
      <p className="v-caption" style={{ marginTop: 12 }}>{paceNote(p)}</p>

      {!!goal.milestones?.length && (
        <>
          <div className="v-label" style={{ marginTop: 22 }}><span>단계</span><span className="v-mono">{p.doneCount} / {p.total}</span></div>
          <ul className="v-list" style={{ marginTop: 6, borderTop: '1px solid var(--rule)' }}>
            {goal.milestones.map((m) => (
              <TaskRow key={m.id} id={`ms-${m.id}`} checked={m.done} onToggle={() => toggle(m)} title={m.title}
                tag={!m.done && m.due < today() ? '지남' : null} value={md(m.due)} />
            ))}
          </ul>
        </>
      )}
      {(goal.routine?.title || goal.why) && (
        <p className="v-caption" style={{ marginTop: 10 }}>
          {goal.routine?.title && <>반복 습관 · {goal.routine.title}{perWeek ? ` (주 ${perWeek}번)` : ''}</>}
          {goal.routine?.title && goal.why && <br />}
          {goal.why && <>이유 · {goal.why}</>}
        </p>
      )}
      <button type="button" className="v-link" style={{ color: 'var(--ink-muted)' }} onClick={remove}>이 목표 지우기</button>
    </Section>
  )
}

const plusDays = (n) => today(n)

// 오늘부터 마감일까지를 n 칸으로 나눈 날짜들 (마지막 칸은 마감 7일 전, 기간이 짧으면 마감일)
export function spreadDues(deadline, n) {
  const span = Math.max(1, Math.round((new Date(deadline) - new Date(today())) / 864e5))
  const end = span > 21 ? span - 7 : span
  return Array.from({ length: n }, (_, i) => today(Math.max(1, Math.round((end * (i + 1)) / n))))
}

// 목표 입력 → AI 가 단계로 쪼갬 → 확인·수정 후 저장
export function GoalForm({ onSaved, onCancel, cancelLabel = '취소' }) {
  const { uid, profile, notify } = useApp()
  const [title, setTitle] = useState('')
  const [why, setWhy] = useState('')
  const [deadline, setDeadline] = useState(plusDays(90))
  const [hours, setHours] = useState(5)
  const [draft, setDraft] = useState(null)
  const [aiIdea, setAiIdea] = useState(null)
  const [checks, setChecks] = useState(null)
  const [busy, setBusy] = useState(false)
  const level = aiLevel(profile)

  // 내가 먼저: 빈 단계 3칸에서 시작해요
  function plan(e) {
    e.preventDefault()
    if (!title.trim()) return
    if (deadline <= today()) return notify('마감일은 오늘 이후로 정해 주세요')
    // 단계 마감일은 오늘~마감일 사이에 고르게 나눠 두고, 마지막 단계는 마감 1주 전으로 여유를 둬요.
    setDraft({ milestones: spreadDues(deadline, 3).map((due) => ({ id: crypto.randomUUID(), title: '', due, done: false })), routine: { title: '', minutes: 30, perWeek: 5 } })
  }

  async function askAI() {
    setBusy(true)
    try { setAiIdea(await breakdownGoal({ title: title.trim(), why: why.trim(), deadline, hoursPerWeek: hours }, true)) } finally { setBusy(false) }
  }
  function selfCheck() {
    const ms = draft.milestones.filter((m) => m.title.trim()).sort((a, b) => a.due.localeCompare(b.due))
    const q = []
    if (ms.length < 2) q.push('단계가 하나뿐이에요. 중간에 확인할 지점을 하나 더 둘 수 있을까요?')
    if (ms[0] && (new Date(ms[0].due) - new Date(today())) / 864e5 > 21) q.push('첫 단계가 3주보다 멀어요. 이번 주에 시작할 수 있을 만큼 작은 첫 단계가 있나요?')
    if (ms.length && ms.at(-1).due === deadline) q.push('마지막 단계가 마감일과 같아요. 혹시 모를 일에 대비해 며칠 여유를 둘까요?')
    if (ms.some((m) => !/\d/.test(m.title))) q.push('숫자가 없는 단계가 있어요. "끝났다"를 어떻게 알 수 있을지 기준을 적어 볼까요?')
    if (!draft.routine?.title.trim()) q.push('매일 또는 자주 할 작은 습관이 있으면 아침마다 챙기기 쉬워요. 무엇이 좋을까요?')
    setChecks(q)
  }
  const addFromAI = (m) => setDraft((d) => ({ ...d, milestones: [...d.milestones.filter((x) => x.title.trim()), { ...m, id: crypto.randomUUID() }].sort((a, b) => a.due.localeCompare(b.due)) }))

  async function save() {
    setBusy(true)
    try {
      const row = await db.addGoal(uid, {
        title: title.trim(), why: why.trim() || null, deadline,
        milestones: draft.milestones.filter((m) => m.title.trim()).sort((a, b) => a.due.localeCompare(b.due)),
        routine: draft.routine?.title.trim() ? draft.routine : null,
      })
      notify('목표를 세웠어요. 오늘 아침 계획부터 반영돼요.')
      onSaved(row)
    } catch (err) { notify(err.message) } finally { setBusy(false) }
  }

  const setMs = (id, patch) => setDraft({ ...draft, milestones: draft.milestones.map((m) => (m.id === id ? { ...m, ...patch } : m)) })

  if (draft) {
    const filled = draft.milestones.filter((m) => m.title.trim()).length
    return (
      <section className="card stack">
        <p className="eyebrow">내가 먼저 나눠 보기</p>
        <h2>{title}</h2>
        <p className="small muted">마감 {prettyDate(deadline)} · 이 목표까지 가는 중간 단계를 직접 적어 보세요.</p>
        <ol className="ms-edit">
          {draft.milestones.map((m, i) => (
            <li key={m.id}>
              <input value={m.title} maxLength={80} aria-label="단계 이름" placeholder={['예: 기출 1회 풀고 현재 점수 확인', '예: 단어 1500개', '예: 모의고사 3회 800점'][i] ?? '단계'}
                onChange={(e) => setMs(m.id, { title: e.target.value })} />
              <input type="date" value={m.due} max={deadline} aria-label="단계 마감" onChange={(e) => setMs(m.id, { due: e.target.value })} />
              <button className="btn ghost small" aria-label="단계 지우기"
                onClick={() => setDraft({ ...draft, milestones: draft.milestones.filter((x) => x.id !== m.id) })}>✕</button>
            </li>
          ))}
        </ol>
        <button className="link-btn" onClick={() => setDraft({ ...draft, milestones: [...draft.milestones, { id: crypto.randomUUID(), title: '', due: spreadDues(deadline, draft.milestones.length + 1).at(-1), done: false }] })}>+ 단계 추가</button>
        <label>반복 습관 (아침 계획 때 챙길 작은 행동)
          <input value={draft.routine.title} maxLength={40} placeholder="예: 단어 20개"
            onChange={(e) => setDraft({ ...draft, routine: { ...draft.routine, title: e.target.value } })} />
        </label>

        {level <= 2 && !aiIdea && <button className="btn" onClick={askAI} disabled={busy || !filled}>{busy ? 'AI가 보는 중…' : filled ? '다 적었어요, AI 안과 비교하기' : '한 단계 이상 적으면 AI 안과 비교할 수 있어요'}</button>}
        {aiIdea && (
          <div className="ai-diff stack">
            <p className="eyebrow">{aiIdea.source === 'ai' ? 'AI라면 이렇게 나눠요' : '기본 예시 (AI 연결 안 됨)'}</p>
            {aiIdea.milestones.map((m) => (
              <div key={m.id} className="diff-item">
                <p className="small">{m.title} <span className="muted num">~{m.due.slice(5).replace('-', '/')}</span></p>
                <button className="btn small" onClick={() => addFromAI(m)}>넣기</button>
              </div>
            ))}
            {aiIdea.routine?.title && <p className="small muted">습관 제안: {aiIdea.routine.title}</p>}
            {aiIdea.advice && <p className="small">{aiIdea.advice}</p>}
          </div>
        )}
        {level >= 3 && !checks && <button className="btn" onClick={selfCheck} disabled={!filled}>다 적었어요, 점검 질문 보기</button>}
        {checks && (
          <div className="ai-diff stack">
            <p className="eyebrow">스스로 점검</p>
            {checks.length ? checks.map((q) => <p key={q} className="small q">{q}</p>) : <p className="small">탄탄해 보여요.</p>}
          </div>
        )}

        <div className="row">
          <button className="btn" onClick={() => { setDraft(null); setAiIdea(null); setChecks(null) }}>다시 입력</button>
          <button className="btn primary grow" onClick={save} disabled={busy || !filled}>이대로 목표 세우기</button>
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
        <button className="btn primary grow" disabled={!title.trim()}>다음: 단계 나누기</button>
      </div>
    </form>
  )
}
