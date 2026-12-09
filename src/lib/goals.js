// 목표 진도 계산: 중간 단계 완료 비율 vs 지나간 기간 비율
import { today } from './date'

const DAY = 864e5
const toDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d) }

export function daysBetween(a, b) {
  return Math.round((toDate(b) - toDate(a)) / DAY)
}

export function goalPace(goal, now = today()) {
  const ms = goal.milestones ?? []
  const total = ms.length
  const doneCount = ms.filter((m) => m.done).length
  const progress = total ? doneCount / total : 0
  const start = goal.created_at ? goal.created_at.slice(0, 10) : now
  const span = Math.max(1, daysBetween(start, goal.deadline))
  const elapsed = Math.min(1, Math.max(0, daysBetween(start, now) / span))
  const daysLeft = daysBetween(now, goal.deadline)
  // 지금쯤 끝났어야 할 단계 중 안 끝난 것
  const overdue = ms.filter((m) => !m.done && m.due < now).length
  let status = 'on_track'
  if (progress >= 1) status = 'done'
  else if (overdue > 0 || progress + 0.15 < elapsed) status = 'behind'
  else if (progress > elapsed + 0.15) status = 'ahead'
  const next = ms.find((m) => !m.done) ?? null
  return { progress, elapsed, daysLeft, status, next, doneCount, total, overdue }
}

export const PACE_LABEL = {
  ahead: { label: '앞서 가는 중', cls: 'good' },
  on_track: { label: '순조로움', cls: 'ok' },
  behind: { label: '조금 뒤처짐', cls: 'warn' },
  done: { label: '달성!', cls: 'good' },
}
