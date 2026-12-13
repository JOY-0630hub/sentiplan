// 감성 효과 층: 'off' 면 기본 '새벽 종이', 나머지는 그 위에 질감을 입혀요. (DESIGN.md 9장)
// CSS 변수·그라데이션·애니메이션만 써서 일반 휴대폰 브라우저에서도 가벼워요.
export const FX = {
  night: '달밤',
  day: '아침 달',
  clean: '산뜻',
  clear: '맑음',
}
export const FX_DEFAULT = 'night'
const KEY = 'sentiplan:fx'

export function loadFx() {
  const q = new URLSearchParams(location.search).get('fx')
  if (q && (q === 'off' || FX[q])) return q
  const saved = localStorage.getItem(KEY)
  return saved === 'off' || FX[saved] ? saved : FX_DEFAULT
}
export function applyFx(name) {
  document.documentElement.dataset.fx = name
  localStorage.setItem(KEY, name)
}
// 오늘 컨디션(high/mid/low)에 따라 '지금 한 가지' 하늘색이 바뀌어요.
export function setMood(key) {
  if (key) document.documentElement.dataset.mood = key
  else delete document.documentElement.dataset.mood
}
