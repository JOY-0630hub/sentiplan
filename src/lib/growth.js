// 캐릭터 성장 시스템: 실패해도 경험치가 깎이지 않습니다.
// 쉬는 것, 감정을 털어놓는 것에도 보상을 줍니다 (불이익 없는 보상).
export const XP = {
  checkin: 10,
  selfPlan: 10, // 스스로 짠 계획 보너스
  weekly: 20,
  task: { 1: 5, 2: 10, 3: 15 },
  postpone: 2, // 미루기도 '나를 돌본 선택'으로 소소한 보상
  diary: 10,
  purify: 5,
  rest: 10,
  quest: 5,
  cheer: 2,
}

const STAGES = [
  { min: 1, name: '씨앗', emoji: '🌰' },
  { min: 2, name: '새싹', emoji: '🌱' },
  { min: 4, name: '잎새', emoji: '🌿' },
  { min: 6, name: '꽃봉오리', emoji: '🌷' },
  { min: 9, name: '작은 나무', emoji: '🌳' },
  { min: 13, name: '숲', emoji: '🌲' },
]

// 레벨 n 에 도달하는 데 필요한 누적 XP = 25 * n * (n - 1)
export function levelInfo(xp) {
  let level = 1
  while (25 * (level + 1) * level <= xp) level++
  const cur = 25 * level * (level - 1)
  const next = 25 * (level + 1) * level
  const stage = [...STAGES].reverse().find((s) => level >= s.min)
  return { level, progress: (xp - cur) / (next - cur), toNext: next - xp, stage }
}
