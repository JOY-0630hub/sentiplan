// 감성 효과 층: 'off' 면 기본 '새벽 종이', 나머지는 그 위에 질감을 입혀요. (DESIGN.md 9장)
// 실험 기능(HTML-in-Canvas)이 아니라 SVG 필터·CSS 질감이라 일반 휴대폰 브라우저에서도 돼요.
export const FX = {
  wash: '새벽 수채',
  riso: '리소 인쇄',
  hanji: '한지와 먹',
}
export const FX_DEFAULT = 'wash'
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
// 오늘 컨디션(high/mid/low)에 따라 물감 색이 바뀌어요.
export function setMood(key) {
  if (key) document.documentElement.dataset.mood = key
  else delete document.documentElement.dataset.mood
}
