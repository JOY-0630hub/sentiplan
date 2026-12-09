import { useEffect, useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { isDemo } from '../lib/supabase'
import { WEATHER } from '../lib/condition'
import { XP } from '../lib/growth'
import { today } from '../lib/date'

const CHEERS = ['👏', '🫶', '☕', '🌱', '💤']

export default function FriendsPage() {
  const { uid, profile, notify, award } = useApp()
  const [friends, setFriends] = useState([])
  const [status, setStatus] = useState(null)
  const [cheers, setCheers] = useState([])
  const [code, setCode] = useState('')

  async function load() {
    try {
      const [f, s, c] = await Promise.all([db.listFriends(uid), db.getMyStatus(uid), db.listCheers(uid)])
      setFriends(f)
      setStatus(s ?? { weather: 'cloudy', resting: false, message: '' })
      setCheers(c)
    } catch (e) { notify(e.message) }
  }
  useEffect(() => { load() }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  async function saveStatus(patch) {
    const next = { weather: status.weather, resting: status.resting, message: status.message || null, ...patch }
    try {
      setStatus(await db.setMyStatus(uid, next))
      // 쉬어가기 선언 보상은 하루 한 번
      const k = `sentiplan:${uid}:restAward`
      if (patch.resting && localStorage.getItem(k) !== today()) {
        localStorage.setItem(k, today())
        await award(XP.rest, '쉬어가기도 용기예요')
      }
    } catch (e) { notify(e.message) }
  }

  async function addFriend(e) {
    e.preventDefault()
    try {
      const f = await db.addFriend(uid, code)
      notify(`${f.nickname} 님과 친구가 되었어요`)
      setCode('')
      load()
    } catch (err) { notify(err.message) }
  }
  async function cheer(f, emoji) {
    try {
      await db.sendCheer(uid, f.id, emoji)
      notify(`${f.nickname} 님에게 ${emoji} 응원을 보냈어요`)
      await award(XP.cheer, '응원 보내기')
    } catch (err) { notify(err.message) }
  }
  async function unfriend(f) {
    if (!confirm(`${f.nickname} 님과 친구를 끊을까요?`)) return
    try { await db.removeFriend(uid, f.id); load() } catch (err) { notify(err.message) }
  }

  if (!status) return <p className="muted">불러오는 중…</p>
  const nameOf = (id) => friends.find((f) => f.id === id)?.nickname ?? '친구'

  return (
    <div className="stack">
      <h1 className="page-title">비교 없는 친구</h1>
      <p className="muted small">달성률은 공유하지 않아요. 오늘의 마음 날씨와 쉼만 나눠요.</p>

      <section className="card">
        <h2>내 마음 날씨</h2>
        <div className="weather-row">
          {Object.entries(WEATHER).map(([k, w]) => (
            <button key={k} className={status.weather === k ? 'wx on' : 'wx'} onClick={() => saveStatus({ weather: k })} aria-label={w.label}>
              <span>{w.emoji}</span><small>{w.label}</small>
            </button>
          ))}
        </div>
        <label className="toggle">
          <input type="checkbox" checked={status.resting} onChange={(e) => saveStatus({ resting: e.target.checked })} />
          💤 오늘은 쉬어가요 (친구에게 휴식을 공유해요)
        </label>
        <div className="row">
          <input value={status.message ?? ''} maxLength={60} placeholder="한 줄 메시지 (선택)"
            onChange={(e) => setStatus({ ...status, message: e.target.value })} />
          <button className="btn" onClick={() => saveStatus({})}>공유</button>
        </div>
      </section>

      {isDemo ? (
        <section className="card"><p className="muted">데모 모드에서는 친구 기능이 꺼져 있어요. 배포된 앱에서는 친구와 마음 날씨를 나눌 수 있어요.</p></section>
      ) : (
        <>
          <section className="card">
            <h2>친구 추가</h2>
            <p className="small">내 코드 <strong className="code">{profile.friend_code}</strong> 를 친구에게 알려 주세요.</p>
            <form className="row" onSubmit={addFriend}>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="친구 코드 8자리" maxLength={8} />
              <button className="btn primary">추가</button>
            </form>
          </section>

          <section className="card">
            <h2>친구들의 오늘</h2>
            <ul className="friends">
              {friends.map((f) => {
                const w = f.status ? WEATHER[f.status.weather] : null
                return (
                  <li key={f.id}>
                    <div className="wx-big">{w?.emoji ?? '❔'}</div>
                    <div className="grow">
                      <strong>{f.nickname}</strong> {f.status?.resting && <span className="pill pill-rest">💤 쉬는 중</span>}
                      <div className="small muted">{f.status?.message || (w ? w.label : '아직 공유 전')}</div>
                      <div className="cheers">
                        {CHEERS.map((c) => <button key={c} onClick={() => cheer(f, c)} aria-label={`${c} 응원`}>{c}</button>)}
                      </div>
                    </div>
                    <button className="btn ghost small" onClick={() => unfriend(f)} aria-label="친구 끊기">✕</button>
                  </li>
                )
              })}
              {!friends.length && <li className="muted">아직 친구가 없어요.</li>}
            </ul>
          </section>

          {!!cheers.length && (
            <section className="card">
              <h2>받은 응원 (최근 7일)</h2>
              <ul className="small">
                {cheers.map((c) => <li key={c.id}>{c.emoji} {nameOf(c.from_id)}</li>)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
