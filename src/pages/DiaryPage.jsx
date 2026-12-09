import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { device } from '../lib/device'
import { reflectDiary } from '../lib/ai'
import { db } from '../lib/db'
import { today, prettyDate } from '../lib/date'
import { XP } from '../lib/growth'
import { aiLevel } from '../lib/autonomy'

const FEELINGS = ['기쁨', '뿌듯', '설렘', '감사', '평온', '지침', '불안', '답답', '슬픔', '외로움', '화남', '자책']

export default function DiaryPage() {
  const [mode, setMode] = useState('write')
  return (
    <div className="stack">
      <h1 className="page-title">AI 감정 다이어리</h1>
      <div className="seg">
        <button className={mode === 'write' ? 'on' : ''} onClick={() => setMode('write')}>기록과 성찰</button>
        <button className={mode === 'purify' ? 'on' : ''} onClick={() => setMode('purify')}>감정 정화</button>
      </div>
      {mode === 'write' ? <Write /> : <Purify />}
      <p className="fineprint">🔒 일기는 이 기기에만 저장돼요. AI 회고를 누를 때만 분석을 위해 잠깐 보내요.</p>
    </div>
  )
}

function Write() {
  const { uid, profile, award } = useApp()
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [answers, setAnswers] = useState({})
  const [entries, setEntries] = useState(() => device.listDiary(uid))
  const [ctx, setCtx] = useState({ ap: null, done: [] })
  const [mine, setMine] = useState([]) // 내가 먼저 붙인 감정 이름
  const [custom, setCustom] = useState('')
  const [note, setNote] = useState('') // 오늘의 나에게 한 마디
  const level = aiLevel(profile)
  const toggleFeel = (f) => setMine((m) => (m.includes(f) ? m.filter((x) => x !== f) : [...m, f]))

  useEffect(() => {
    const d = today()
    Promise.all([db.getCheckin(uid, d).catch(() => null), db.listTasks(uid, d).catch(() => [])])
      .then(([c, t]) => setCtx({ ap: c?.ap ?? null, done: t.filter((x) => x.done).map((x) => x.title) }))
  }, [uid])

  async function analyze(useAI) {
    if (!text.trim()) return
    setBusy(true)
    try { setResult(await reflectDiary({ text, ...ctx }, useAI)) } finally { setBusy(false) }
  }
  async function save() {
    const entry = {
      id: crypto.randomUUID(),
      date: today(),
      text,
      emotions: result?.emotions ?? [],
      selfEmotions: mine,
      selfNote: note.trim(),
      summary: result?.summary ?? '',
      feedback: result?.feedback ?? '',
      reflections: (result?.questions ?? []).map((q, i) => ({ q, a: answers[i] ?? '' })).filter((r) => r.a),
      createdAt: new Date().toISOString(),
    }
    device.saveDiary(uid, entry)
    if (result?.tomorrow_hint) device.saveHint(uid, today(), result.tomorrow_hint)
    setEntries(device.listDiary(uid))
    setText('')
    setResult(null)
    setAnswers({})
    setMine([])
    setNote('')
    await award(XP.diary, '오늘의 기록')
  }
  function remove(id) {
    device.deleteDiary(uid, id)
    setEntries(device.listDiary(uid))
  }

  return (
    <>
      <section className="card">
        <label className="field-label" htmlFor="diary-text">오늘의 기록</label>
        <textarea id="diary-text" rows={6} value={text} onChange={(e) => { setText(e.target.value); setResult(null) }}
          placeholder="오늘 있었던 일, 느낀 감정을 편하게 적어 보세요." />
        {!result ? (
          <div className="stack">
            <fieldset className="feel">
              <legend className="small">먼저, 지금 마음에 직접 이름을 붙여 보세요</legend>
              <div className="chips">
                {[...FEELINGS, ...mine.filter((m) => !FEELINGS.includes(m))].map((f) => (
                  <button type="button" key={f} className={`chip pick${mine.includes(f) ? ' on' : ''}`} aria-pressed={mine.includes(f)} onClick={() => toggleFeel(f)}>{f}</button>
                ))}
              </div>
              <form className="row" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { toggleFeel(custom.trim().slice(0, 8)); setCustom('') } }}>
                <input value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={8} placeholder="다른 감정 직접 쓰기" aria-label="다른 감정" />
                <button className="btn small">추가</button>
              </form>
            </fieldset>
            <label className="small">오늘의 나에게 한 마디 (선택)
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} placeholder="예: 그래도 끝까지 해냈다" />
            </label>
            {level <= 2 ? (
              <>
                <button className="btn primary" onClick={() => analyze(true)} disabled={!text.trim() || !mine.length || busy}>
                  {busy ? 'AI가 읽는 중…' : mine.length ? 'AI 회고 받기' : '감정을 하나 이상 고르면 AI 회고를 받을 수 있어요'}
                </button>
                <button className="btn" onClick={() => analyze(false)} disabled={!text.trim() || busy}>기기 안에서 질문만 받기</button>
                <p className="fineprint">AI 회고를 누르면 이 일기 내용이 Google Gemini로 보내져 분석돼요. 무료 등급이라 Google이 서비스 개선에 쓸 수 있어요.</p>
              </>
            ) : level === 3 ? (
              <button className="btn primary" onClick={() => analyze(false)} disabled={!text.trim()}>스스로 돌아볼 질문 받기</button>
            ) : (
              <button className="btn primary" onClick={() => setResult({ source: 'self', emotions: [], questions: [] })} disabled={!text.trim()}>저장 준비</button>
            )}
          </div>
        ) : (
          <div className="stack">
            {result.source !== 'self' && (
              <>
                {!!mine.length && <p className="small">내가 붙인 감정 · {mine.join(', ')}</p>}
                {result.source === 'ai' && <p className="small muted">AI가 읽은 감정</p>}
                <div className="chips">
                  {result.emotions.length
                    ? result.emotions.map((e) => <span key={e.key} className="chip">{e.emoji} {e.label}{e.intensity ? ` ${'•'.repeat(Math.min(5, e.intensity))}` : ''}</span>)
                    : <span className="chip">🙂 잔잔한 하루</span>}
                  {result.tone && <span className="chip muted">톤: {result.tone}</span>}
                </div>
                {result.summary && <p className="small muted">{result.summary}</p>}
                {result.feedback && <p className="ai-feedback">{result.feedback}</p>}
                <p className="muted small">정답은 없어요. 떠오르는 대로 답해 보세요.</p>
                {result.questions.map((q, i) => (
                  <label key={q} className="reflect">💭 {q}
                    <textarea rows={2} value={answers[i] ?? ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
                  </label>
                ))}
                {result.tomorrow_hint && <p className="hint small">내일 아침 계획에 반영할게요 · {result.tomorrow_hint}</p>}
              </>
            )}
            <button className="btn primary" onClick={save}>기기에 저장하기</button>
          </div>
        )}
      </section>
      <section className="stack">
        {entries.map((e) => (
          <article key={e.id} className="card entry">
            <header className="row between">
              <strong>{prettyDate(e.date)}</strong>
              <span>{e.emotions.map((x) => x.emoji).join(' ')}</span>
            </header>
            {!!e.selfEmotions?.length && <p className="small muted">내가 붙인 감정 · {e.selfEmotions.join(', ')}</p>}
            <p className="pre">{e.text}</p>
            {e.selfNote && <p className="small">나에게 · {e.selfNote}</p>}
            {e.feedback && <p className="small ai-feedback">{e.feedback}</p>}
            {e.reflections.map((r) => (
              <p key={r.q} className="small"><span className="muted">💭 {r.q}</span><br />{r.a}</p>
            ))}
            <button className="btn ghost small" onClick={() => remove(e.id)}>삭제</button>
          </article>
        ))}
      </section>
    </>
  )
}

// 정화 시스템: 털어놓고 흘려보내면 내용은 어디에도 저장되지 않습니다.
function Purify() {
  const { award } = useApp()
  const [text, setText] = useState('')
  const [phase, setPhase] = useState('idle')

  async function release() {
    setPhase('flowing')
    setTimeout(async () => {
      setText('')
      setPhase('done')
      await award(XP.purify, '감정 흘려보내기')
    }, 1800)
  }

  return (
    <section className="card">
      <p className="muted">누구에게도 말하기 힘든 감정을 마음껏 적어 보세요. 흘려보내면 내용은 어디에도 남지 않아요.</p>
      <textarea rows={6} value={text} aria-label="흘려보낼 감정" className={phase === 'flowing' ? 'flow-away' : ''}
        onChange={(e) => { setText(e.target.value); setPhase('idle') }}
        placeholder="화나는 일, 억울한 일, 불안한 마음…" disabled={phase === 'flowing'} />
      <button className="btn primary" onClick={release} disabled={!text.trim() || phase === 'flowing'}>🌊 흘려보내기</button>
      {phase === 'done' && <p className="hint">잘 흘려보냈어요. 지금 마음은 조금 가벼워졌나요?</p>}
    </section>
  )
}
