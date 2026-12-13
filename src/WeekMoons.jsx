import { useEffect, useState } from 'react'
import { db } from './lib/db'
import { today } from './lib/date'

// 이번 주 컨디션을 달 모양으로: 활동 포인트(AP)가 높을수록 보름달에 가까워요.
// 감성 효과가 꺼져 있으면 CSS 에서 숨겨요.
function Moon({ ap }) {
  const r = 9
  const lit = ap == null ? 0 : Math.max(0.12, ap / 100)
  const id = `m${Math.round(lit * 100)}`
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <circle cx="11" cy="11" r={r} className="moon-base" />
      {ap != null && (
        <>
          <mask id={id}><circle cx="11" cy="11" r={r} fill="#fff" /><circle cx={11 - 2 * r * lit} cy="11" r={r} fill="#000" /></mask>
          <circle cx="11" cy="11" r={r} className="moon-lit" mask={`url(#${id})`} />
        </>
      )}
    </svg>
  )
}

export default function WeekMoons({ uid, todayAp }) {
  const [byDate, setByDate] = useState({})
  useEffect(() => {
    db.listCheckins(uid, today(-3)).then((rows) => setByDate(Object.fromEntries(rows.map((r) => [r.date, r.ap])))).catch(() => {})
  }, [uid, todayAp])
  const days = [-3, -2, -1, 0, 1, 2, 3].map((o) => {
    const iso = today(o)
    const d = new Date(iso + 'T00:00')
    return { iso, o, w: '일월화수목금토'[d.getDay()], n: d.getDate(), ap: o === 0 ? todayAp : byDate[iso] }
  })
  return (
    <ol className="week-moons" aria-label="이번 주 컨디션">
      {days.map((d) => (
        <li key={d.iso} className={d.o === 0 ? 'on' : d.o > 0 ? 'later' : ''} aria-label={`${d.n}일 ${d.ap != null ? d.ap + ' AP' : '기록 없음'}`}>
          <span className="wm-w">{d.w}</span>
          <Moon ap={d.o > 0 ? null : d.ap} />
          <span className="wm-n">{d.n}</span>
        </li>
      ))}
    </ol>
  )
}
