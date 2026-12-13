// 사용자의 현지 날짜 기준 YYYY-MM-DD (UTC 로 바꾸면 한국 아침 9시 전 날짜가 어긋남)
export function today(offsetDays = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function prettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const w = '일월화수목금토'[date.getDay()]
  return `${m}월 ${d}일 (${w})`
}

// v5 머리말: "12월 14일 월요일"
export function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const w = '일월화수목금토'[new Date(y, m - 1, d).getDay()]
  return `${m}월 ${d}일 ${w}요일`
}
