// ─────────────────────────────────────────────────────────────
// 컨디션핏 AI (온디바이스, 규칙 기반 MVP)
// 기상 직후 심박수 + 감정 설문 → 활동 포인트(AP, 0~100)
//
// [가정] 계획서에 AP 산식이 없어 아래처럼 정했습니다. 베타 테스트 후 조정하세요.
//   1) 설문 5문항(1~5점)의 평균을 0~100 으로 환산 (스트레스·피로는 역채점)
//   2) 최근 7일 기상 심박수 평균(기준선)보다 높으면 1bpm 당 2점 감점 (최대 20점)
//      기준선보다 낮으면 1bpm 당 1점 가점 (최대 5점)
// ─────────────────────────────────────────────────────────────

export const SURVEY = [
  { id: 'sleep', q: '어젯밤 잠은 어땠나요?', low: '뒤척임', high: '푹 잤음' },
  { id: 'mood', q: '지금 기분은 어떤가요?', low: '가라앉음', high: '산뜻함' },
  { id: 'energy', q: '몸에 에너지가 느껴지나요?', low: '방전', high: '충전됨' },
  { id: 'stress', q: '마음이 얼마나 쫓기나요?', low: '여유', high: '많이 쫓김', reverse: true },
  { id: 'fatigue', q: '몸이 얼마나 무겁나요?', low: '가벼움', high: '무거움', reverse: true },
]

export function baselineHR(history, excludeDate) {
  const recent = history.filter((r) => r.date !== excludeDate).slice(0, 7)
  if (recent.length < 3) return null // 3일 이상 쌓여야 기준선 사용
  return recent.reduce((s, r) => s + r.bpm, 0) / recent.length
}

export function computeAP(survey, bpm, baseline) {
  const scores = SURVEY.map(({ id, reverse }) => {
    const v = Number(survey[id] ?? 3)
    return reverse ? 6 - v : v
  })
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length
  let ap = ((avg - 1) / 4) * 100
  let hrNote = '심박 기준선을 만드는 중이에요 (3일 이상 기록 시 반영)'
  if (bpm && baseline) {
    const diff = bpm - baseline
    if (diff > 0) {
      const penalty = Math.min(20, diff * 2)
      ap -= penalty
      hrNote = `평소보다 심박이 ${Math.round(diff)}bpm 높아요. 몸이 회복 중일 수 있어요.`
    } else {
      ap += Math.min(5, -diff)
      hrNote = '심박이 평소처럼 안정적이에요.'
    }
  } else if (!bpm) {
    hrNote = '심박수 없이 설문만으로 계산했어요.'
  }
  ap = Math.max(0, Math.min(100, Math.round(ap)))
  const mood = Math.max(1, Math.min(5, Math.round(avg)))
  return { ap, mood, hrNote }
}

export function apLevel(ap) {
  if (ap >= 70) return { key: 'high', label: '충전 완료', emoji: '☀️', color: 'var(--good)', ink: 'var(--good-ink)',
    message: '컨디션이 좋은 날이에요. 미뤄 둔 집중 업무를 먼저 해 볼까요?' }
  if (ap >= 40) return { key: 'mid', label: '보통', emoji: '🌤️', color: 'var(--accent)', ink: 'var(--accent-ink)',
    message: '무리하지 않는 선에서 보통 난이도 일정을 이어가요.' }
  return { key: 'low', label: '쉬어가기', emoji: '🌧️', color: 'var(--rest)', ink: 'var(--rest-ink)',
    message: '오늘은 회복이 일정이에요. 가벼운 것만 하고, 나머지는 미뤄도 괜찮아요.' }
}

// 난이도별 소모 AP
export const DIFFICULTY = {
  1: { label: '가벼움', cost: 10 },
  2: { label: '보통', cost: 20 },
  3: { label: '집중', cost: 35 },
}

// 오늘 AP 에 맞춰 일정 정렬 + 추천 표시
// budget: 목표 한 걸음 몫을 떼어 둘 때처럼 AP 일부만 쓰고 싶으면 따로 줘요.
export function planTasks(tasks, ap, budgetAP = ap) {
  const lvl = apLevel(ap).key
  const order = lvl === 'high' ? [3, 2, 1] : lvl === 'mid' ? [2, 1, 3] : [1, 2, 3]
  const open = tasks
    .filter((t) => !t.done)
    .sort((a, b) => order.indexOf(a.difficulty) - order.indexOf(b.difficulty))
  let budget = budgetAP
  const plan = open.map((t) => {
    const cost = DIFFICULTY[t.difficulty].cost
    const tooHardToday = lvl === 'low' && t.difficulty === 3
    const fits = !tooHardToday && cost <= budget
    if (fits) budget -= cost
    return { ...t, recommended: fits, suggestPostpone: !fits }
  })
  const used = open.reduce((s, t) => s + DIFFICULTY[t.difficulty].cost, 0)
  return { plan, used, done: tasks.filter((t) => t.done) }
}

// 적응형 미션 (AP 단계별)
const MISSIONS = {
  high: ['25분 집중 + 5분 휴식 2세트 해 보기', '어려워서 미뤄 둔 일 하나 시작만 해 보기', '오늘 배운 것 한 줄 남기기'],
  mid: ['점심 뒤 10분 산책하기', '할 일 하나를 더 작게 쪼개 보기', '물 한 잔 마시고 스트레칭하기'],
  low: ['창문 열고 깊게 세 번 숨쉬기', '좋아하는 노래 한 곡 듣기', '오늘은 일찍 눕기로 약속하기'],
}
export function missionsFor(ap, date) {
  const list = MISSIONS[apLevel(ap).key]
  const seed = Number(date.replaceAll('-', '')) % list.length
  return [list[seed], list[(seed + 1) % list.length]]
}

// 친구 공유용 감정 날씨
export const WEATHER = {
  sunny: { emoji: '☀️', label: '맑음' },
  partly: { emoji: '🌤️', label: '구름 조금' },
  cloudy: { emoji: '☁️', label: '흐림' },
  rainy: { emoji: '🌧️', label: '비' },
  storm: { emoji: '⛈️', label: '천둥번개' },
}
export function weatherFromMood(mood) {
  return ['storm', 'rainy', 'cloudy', 'partly', 'sunny'][mood - 1] ?? 'cloudy'
}

// ─────────────────────────────────────────────────────────────
// v5 체크인 (HANDOFF 6장): 기준값 66 + 기분 한 가지
//   심박 기준선(최근 7일, 3일 이상)이 있으면 기준값을 조금 조정해요.
//   높으면 1bpm 당 −1 (최대 −10), 낮으면 1bpm 당 +1 (최대 +4)
// ─────────────────────────────────────────────────────────────
export const AP_BASE = 66
export const MOODS = [
  { key: 'great', label: '가뿐해요', short: '가뿐함', d: 14, mood: 5 },
  { key: 'ok', label: '괜찮아요', short: '괜찮음', d: 6, mood: 4 },
  { key: 'meh', label: '그저 그래요', short: '그저 그럼', d: 0, mood: 3 },
  { key: 'tired', label: '조금 지쳤어요', short: '조금 지침', d: -4, mood: 2 },
  { key: 'drained', label: '많이 힘들어요', short: '많이 힘듦', d: -14, mood: 1 },
]
export const moodByLevel = (n) => MOODS.find((m) => m.mood === n) ?? null
export const fmtDelta = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : '±0')

export function hrAdjust(bpm, baseline) {
  if (!bpm || !baseline) return 0
  const diff = Math.round(bpm - baseline)
  return diff > 0 ? -Math.min(10, diff) : Math.min(4, -diff)
}

export function checkinAP(moodKey, bpm, baseline) {
  const m = MOODS.find((x) => x.key === moodKey)
  return Math.max(0, Math.min(100, AP_BASE + hrAdjust(bpm, baseline) + (m?.d ?? 0)))
}

export function hrNoteFor(bpm, baseline) {
  if (!bpm) return '워치 값을 넣거나, 15초 동안 맥박을 직접 재 보세요. 없어도 괜찮아요.'
  if (!baseline) return '사흘 넘게 재면 평소 아침 심박과 비교해 드려요.'
  const b = Math.round(baseline)
  const diff = Math.round(bpm - baseline)
  if (diff >= 3) return `평소 아침 심박 ${b}보다 ${diff} 높아요. 잠이 조금 부족했을 수 있어요.`
  if (diff <= -3) return `평소 아침 심박 ${b}보다 ${-diff} 낮아요. 몸이 잘 쉬었어요.`
  return `평소 아침 심박 ${b}과 비슷해요.`
}

// 오늘 화면 제목: 컨디션 단계별 두 줄
export function headlineFor(ap) {
  const k = apLevel(ap).key
  if (k === 'high') return ['오늘은 가뿐하게,', '하고 싶던 일 먼저.']
  if (k === 'mid') return ['오늘은 천천히,', '하나씩 확실하게.']
  return ['오늘은 쉬어 가며,', '작은 것 하나만.']
}

export const minutesOf = (t) => t.minutes ?? { 1: 10, 2: 25, 3: 50 }[t.difficulty] ?? 25
export const RECOVERY_AP = 6
