import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { levelInfo, XP } from '../lib/growth'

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

      <details className="card">
        <summary><h2 style={{ margin: 0 }}>경험치 받는 법</h2></summary>
        <ul className="rewards small">
          <li>아침 체크인 +{XP.checkin}</li>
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
