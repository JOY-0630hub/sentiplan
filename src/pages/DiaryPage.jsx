import { useState } from 'react'
import { useApp } from '../AppContext'
import { device } from '../lib/device'
import { analyzeDiary } from '../lib/emotion'
import { today, prettyDate } from '../lib/date'
import { XP } from '../lib/growth'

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
      <p className="fineprint">🔒 일기는 이 기기 안에서만 저장·분석돼요. 서버로 보내지 않아요.</p>
    </div>
  )
}

function Write() {
  const { uid, profile, award } = useApp()
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)
  const [answers, setAnswers] = useState({})
  const [entries, setEntries] = useState(() => device.listDiary(uid))

  function analyze() {
    if (!text.trim()) return
    setResult(analyzeDiary(text))
  }
  async function save() {
    const entry = {
      id: crypto.randomUUID(),
      date: today(),
      text,
      emotions: result?.emotions ?? [],
      reflections: (result?.questions ?? []).map((q, i) => ({ q, a: answers[i] ?? '' })).filter((r) => r.a),
      createdAt: new Date().toISOString(),
    }
    device.saveDiary(uid, entry)
    setEntries(device.listDiary(uid))
    setText('')
    setResult(null)
    setAnswers({})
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
          <button className="btn primary" onClick={analyze} disabled={!text.trim()}>
            {profile.ai_enabled ? '감정 살펴보기' : '저장 준비'}
          </button>
        ) : (
          <div className="stack">
            {profile.ai_enabled && (
              <>
                <div className="chips">
                  {result.emotions.length
                    ? result.emotions.map((e) => <span key={e.key} className="chip">{e.emoji} {e.label}</span>)
                    : <span className="chip">🙂 잔잔한 하루</span>}
                  <span className="chip muted">톤: {result.tone}</span>
                </div>
                <p className="muted small">정답은 없어요. 떠오르는 대로 답해 보세요.</p>
                {result.questions.map((q, i) => (
                  <label key={q} className="reflect">💭 {q}
                    <textarea rows={2} value={answers[i] ?? ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
                  </label>
                ))}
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
            <p className="pre">{e.text}</p>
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
