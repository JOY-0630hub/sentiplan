import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { device } from '../lib/device'
import { reflectDiary } from '../lib/ai'
import { db } from '../lib/db'
import { today, longDate } from '../lib/date'
import { XP } from '../lib/growth'
import { aiLevel } from '../lib/autonomy'
import { ScreenHeader, Section, EmotionGrid } from '../ui'

const FEELINGS = ['뿌듯함', '안도', '설렘', '피곤함', '불안', '서운함']
const isHeavy = (list = []) => list.some((f) => f === '피곤함' || f === '불안' || f === '지침')

// 일기 → 내일 계획 (HANDOFF 6장): 피곤·불안이 이틀 이상이면 첫 일을 15분 이하로, 일 사이에 30분 빈칸
export function tomorrowRule(selected, yesterday) {
  if (isHeavy(selected)) {
    const twice = isHeavy(yesterday?.selfEmotions)
    const what = selected.includes('불안') && !selected.includes('피곤함') ? '불안' : '피곤함'
    return twice
      ? `${what}이 이틀째예요. 내일 오전은 15분짜리 가벼운 일로 시작하고, 일 사이에 30분 빈칸을 둘게요.`
      : `오늘은 ${what}이 컸어요. 내일 아침엔 무거운 일을 오후로 돌리고 가볍게 시작할게요.`
  }
  return '오늘의 흐름을 이어서, 내일 오전에 목표 몫 하나를 먼저 넣어 둘게요.'
}

// 일기 화면은 밤 색 (탭바까지)
function useNight() {
  useEffect(() => {
    document.documentElement.classList.add('v-night-mode')
    return () => document.documentElement.classList.remove('v-night-mode')
  }, [])
}

export default function DiaryPage() {
  useNight()
  const [mode, setMode] = useState('write')
  const d = new Date()
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return (
    <div className="v-page v-diary">
      <ScreenHeader left={`${longDate(today())} · ${clock}`} right={mode === 'write' ? '저녁 기록' : '흘려보내기'} />
      <h1 className="v-headline" style={{ marginTop: 14 }}>{mode === 'write' ? <>오늘 하루는<br />어땠나요?</> : <>말하기 힘든 마음은<br />여기 두고 가요.</>}</h1>
      {mode === 'write' ? <Write /> : <Purify />}
      <div className="v-foot-links">
        <button type="button" className="v-link ink" onClick={() => setMode(mode === 'write' ? 'purify' : 'write')}>{mode === 'write' ? '감정 흘려보내기' : '일기로 돌아가기'}</button>
      </div>
      <p className="v-caption v-note">일기는 이 기기에만 저장돼요. AI 회고를 누를 때만 분석을 위해 잠깐 보내요.</p>
    </div>
  )
}

function Write() {
  const { uid, profile, award, notify } = useApp()
  const [text, setText] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [answers, setAnswers] = useState({})
  const [entries, setEntries] = useState(() => device.listDiary(uid))
  const [ctx, setCtx] = useState({ ap: null, done: [] })
  const [mine, setMine] = useState([])
  const [custom, setCustom] = useState('')
  const level = aiLevel(profile)
  const toggleFeel = (f) => setMine((m) => (m.includes(f) ? m.filter((x) => x !== f) : [...m, f]))
  const yesterday = entries.find((e) => e.date === today(-1))
  const rule = tomorrowRule(mine, yesterday)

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
    if (!text.trim() && !mine.length) { notify('한 줄이라도 적거나 감정을 하나 골라 주세요'); return }
    const entry = {
      id: crypto.randomUUID(),
      date: today(),
      text,
      emotions: result?.emotions ?? [],
      selfEmotions: mine,
      selfNote: '',
      summary: result?.summary ?? '',
      feedback: result?.feedback ?? '',
      reflections: (result?.questions ?? []).map((q, i) => ({ q, a: answers[i] ?? '' })).filter((r) => r.a),
      createdAt: new Date().toISOString(),
    }
    device.saveDiary(uid, entry)
    if (device.prefs(uid).diaryToPlan) device.saveHint(uid, today(), result?.tomorrow_hint || rule)
    setEntries(device.listDiary(uid))
    setText(''); setResult(null); setAnswers({}); setMine([])
    notify('오늘 기록을 저장했어요. 내일 아침 계획에 반영할게요.')
    await award(XP.diary, '오늘의 기록')
  }
  function remove(id) {
    device.deleteDiary(uid, id)
    setEntries(device.listDiary(uid))
  }

  const options = [...FEELINGS, ...mine.filter((m) => !FEELINGS.includes(m))]
  return (
    <>
      <Section strong>
        <label htmlFor="diary-text" className="v-label"><span>오늘의 기록</span></label>
        <textarea id="diary-text" className="v-lined" rows={5} value={text} onChange={(e) => { setText(e.target.value); setResult(null) }}
          placeholder="오늘 있었던 일과 마음을 편하게 적어 보세요." />
      </Section>

      <Section flush label="오늘의 감정" aside={<span>여러 개 골라도 돼요</span>} aria-label="오늘의 감정">
        <div style={{ marginTop: 6 }}><EmotionGrid options={options} selected={mine} onToggle={toggleFeel} /></div>
        <form className="v-add-opts" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { toggleFeel(custom.trim().slice(0, 8)); setCustom('') } }}>
          <input className="v-inline-input" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={8} placeholder="다른 감정 직접 쓰기" aria-label="다른 감정" />
          <button className="v-link ink" disabled={!custom.trim()}>더하기</button>
        </form>
      </Section>

      {result && result.source !== 'self' && (
        <Section label={result.source === 'ai' ? 'AI 회고' : '돌아볼 질문'}>
          {result.feedback && <p className="v-body" style={{ marginTop: 8 }}>{result.feedback}</p>}
          {result.questions.map((q, i) => (
            <label key={q} className="v-q">{q}
              <textarea rows={2} value={answers[i] ?? ''} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })} />
            </label>
          ))}
        </Section>
      )}

      <section className="v-reflect" aria-label="내일 계획 반영">
        <div className="v-reflect-label">내일 계획에 이렇게 반영할게요</div>
        <p>{device.prefs(uid).diaryToPlan ? (result?.tomorrow_hint || rule) : '설정에서 일기를 계획에 반영하지 않기로 했어요. 기록만 남겨요.'}</p>
      </section>

      <button type="button" className="v-btn v-btn-night" onClick={save}>기록 저장하고 마무리</button>
      {!result && text.trim() && level <= 3 && (
        <div className="v-foot-links">
          {level <= 2 && <button type="button" className="v-link" onClick={() => analyze(true)} disabled={busy}>{busy ? 'AI가 읽는 중…' : 'AI 회고 받기 (Gemini로 보내요)'}</button>}
          <button type="button" className="v-link" onClick={() => analyze(false)} disabled={busy}>기기 안에서 질문만 받기</button>
        </div>
      )}

      {!!entries.length && (
        <Section label="지난 기록" aside={<span className="v-mono">{entries.length}</span>}>
          <ul className="v-entries">
            {entries.slice(0, 14).map((e) => (
              <li key={e.id}>
                <details>
                  <summary><span className="v-mono">{e.date.slice(5).replace('-', '.')}</span><span className="t">{e.text.split('\n')[0] || '(글 없이 감정만)'}</span><span className="f">{(e.selfEmotions ?? []).slice(0, 2).join(' · ')}</span></summary>
                  <p className="pre">{e.text}</p>
                  {e.feedback && <p className="v-caption">{e.feedback}</p>}
                  {e.reflections.map((r) => <p key={r.q} className="v-caption">{r.q}<br />{r.a}</p>)}
                  <button type="button" className="v-link" onClick={() => remove(e.id)}>이 기록 지우기</button>
                </details>
              </li>
            ))}
          </ul>
        </Section>
      )}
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
    <Section strong>
      <p className="v-caption" style={{ marginTop: 0 }}>누구에게도 말하기 힘든 감정을 마음껏 적어 보세요. 흘려보내면 내용은 어디에도 남지 않아요.</p>
      <textarea rows={6} value={text} aria-label="흘려보낼 감정" className={`v-lined${phase === 'flowing' ? ' flow-away' : ''}`}
        onChange={(e) => { setText(e.target.value); setPhase('idle') }}
        placeholder="화나는 일, 억울한 일, 불안한 마음…" disabled={phase === 'flowing'} />
      <button className="v-btn v-btn-night" onClick={release} disabled={!text.trim() || phase === 'flowing'}>흘려보내기</button>
      {phase === 'done' && <p className="v-caption">잘 흘려보냈어요. 지금 마음은 조금 가벼워졌나요?</p>}
    </Section>
  )
}
