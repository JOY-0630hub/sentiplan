// ─────────────────────────────────────────────────────────────
// AI 의존도 줄이기: 내가 먼저 생각하고, AI 는 단계적으로 물러나요.
//   1 코치   AI 가 계획을 제안 → 내가 고침
//   2 피드백 내가 먼저 짬 → AI 는 다른 점만 이유와 함께
//   3 질문   내가 짬 → 기기 안 규칙이 점검 질문만 (AI 호출 없음)
//   4 자립   내가 짬 → 매일은 아무것도 안 끼어듦, 주간 점검만
// ─────────────────────────────────────────────────────────────
import { today } from './date'
import { DIFFICULTY } from './condition'
import { goalPace } from './goals'

export const LEVELS = {
  1: { name: '코치', desc: 'AI가 오늘 계획을 제안하고, 내가 고쳐요.' },
  2: { name: '피드백', desc: '내가 먼저 짜고, AI는 다른 점만 이유와 함께 짚어요.' },
  3: { name: '질문', desc: '내가 짜고, 앱은 점검 질문만 던져요. AI를 부르지 않아요.' },
  4: { name: '자립', desc: '매일은 내 계획 그대로. 일요일 주간 점검만 해요.' },
}

export function aiLevel(profile) {
  if (!profile.ai_enabled) return 4
  return Math.min(4, Math.max(1, Number(profile.ai_level) || 1))
}

export const costOf = (tasks) => tasks.reduce((s, t) => s + DIFFICULTY[t.difficulty].cost, 0)

// 3단계: 답 대신 질문. 기기 안에서 규칙으로 만들어요.
export function selfCheckQuestions({ date, ap, picked, open, goals, goalPlans, hint, weeklyFocus }) {
  const qs = []
  const planned = costOf(picked) + goalPlans.reduce((s, g) => s + DIFFICULTY[g.difficulty].cost, 0)
  if (planned > ap + 10) qs.push(`계획한 에너지가 ${planned} AP로 오늘 컨디션(${ap} AP)보다 많아요. 하나 덜어 낸다면 무엇일까요?`)
  if (planned < ap * 0.4 && ap >= 60) qs.push(`오늘 컨디션이 좋은데 계획은 ${planned} AP예요. 미뤄 둔 일 중 하나를 당겨 볼까요?`)
  for (const g of goals.filter((x) => x.status === 'active')) {
    const p = goalPace(g, date)
    const has = goalPlans.some((x) => x.goal_id === g.id) || picked.some((t) => t.goal_id === g.id)
    if (!has && p.status === 'behind') qs.push(`'${g.title}'이(가) 조금 뒤처졌어요. 오늘 10분짜리라도 넣어 볼까요?`)
    else if (!has && p.daysLeft <= 14 && p.daysLeft >= 0) qs.push(`'${g.title}' 마감이 ${p.daysLeft}일 남았어요. 오늘 몫이 있을까요?`)
  }
  for (const t of open) {
    const days = Math.round((new Date(date) - new Date(t.due_date)) / 864e5)
    if (days >= 3) qs.push(`'${t.title}'을(를) ${days}일째 미루고 있어요. 더 작게 쪼개거나, 정말 필요한지 다시 볼까요?`)
  }
  const hard = picked.filter((t) => t.difficulty === 3).length + goalPlans.filter((g) => g.difficulty === 3).length
  if (ap < 40 && hard) qs.push('컨디션이 낮은 날인데 집중 업무가 있어요. 가장 쉬운 첫 단계만 해도 괜찮지 않을까요?')
  if (hint) qs.push(`어젯밤 메모: "${hint}" 오늘 계획에 반영됐나요?`)
  if (weeklyFocus) qs.push(`이번 주에 정한 한 가지는 "${weeklyFocus}"예요. 오늘 계획과 이어지나요?`)
  return qs.slice(0, 4)
}

// 이번 주 월요일 (YYYY-MM-DD)
export function weekStart(iso = today()) {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(y, m - 1, d)
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7))
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// 자립 지표: 최근 체크인들의 계획과 실제 완료를 비교
export function autonomyStats(checkins, taskById) {
  const days = checkins.filter((c) => c.plan?.order)
  const rate = (list) => {
    const ids = list.flatMap((c) => c.plan.order)
    if (!ids.length) return null
    return ids.filter((id) => taskById[id]?.done).length / ids.length
  }
  const self = days.filter((c) => c.plan.author === 'self')
  const ai = days.filter((c) => c.plan.author !== 'self')
  // 계획한 양 대비 해낸 양 (AP 기준)
  const calib = days.map((c) => {
    const planned = c.plan.order.reduce((s, id) => s + (taskById[id] ? DIFFICULTY[taskById[id].difficulty].cost : 0), 0)
    const done = c.plan.order.reduce((s, id) => s + (taskById[id]?.done ? DIFFICULTY[taskById[id].difficulty].cost : 0), 0)
    return planned ? done / planned : null
  }).filter((x) => x != null)
  return {
    days: days.length,
    selfDays: self.length,
    selfRatio: days.length ? self.length / days.length : 0,
    selfRate: rate(self),
    aiRate: rate(ai),
    overrides: days.reduce((s, c) => s + (c.plan.overrides ?? 0), 0),
    accepted: days.reduce((s, c) => s + (c.plan.ai_accepted ?? 0), 0),
    calibration: calib.length ? calib.reduce((a, b) => a + b, 0) / calib.length : null,
  }
}

// 다음 단계로 가도 될지: 최근 7일 중 5일 이상 계획했고, 달성률 70% 이상
export function levelSuggestion(level, stats7) {
  if (level >= 4 || stats7.days < 5) return null
  const r = level === 1 ? stats7.aiRate ?? stats7.selfRate : stats7.selfRate
  if (r == null || r < 0.7) return null
  return level + 1
}
