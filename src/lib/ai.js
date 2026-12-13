// ─────────────────────────────────────────────────────────────
// AI 호출 (Netlify 함수 → Gemini). 실패하거나 AI 를 끈 경우 규칙 기반으로 대신해요.
// ─────────────────────────────────────────────────────────────
import { supabase, isDemo } from './supabase'
import { today, prettyDate } from './date'
import { apLevel, planTasks, DIFFICULTY } from './condition'
import { analyzeDiary } from './emotion'
import { goalPace } from './goals'

// 무료 등급은 가끔 바쁘거나 느려요. 서버가 시간 초과(502/504)를 내면 한 번만 다시 시도해요.
async function callAI(action, input) {
  try {
    return await callOnce(action, input)
  } catch (e) {
    if (!/^(502|504|AI 응답 실패)/.test(e.message)) throw e
    return callOnce(action, input)
  }
}

async function callOnce(action, input) {
  if (isDemo) throw new Error('demo')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const r = await fetch('/.netlify/functions/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, input }),
  })
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error || `${r.status}`)
  return body.out
}

const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(y, m - 1, d + n)
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
}

// ── 1) 목표 쪼개기 ──────────────────────────────────────────
export async function breakdownGoal({ title, why, deadline, hoursPerWeek }, useAI = true) {
  const now = today()
  if (useAI) {
    try {
      const out = await callAI('goal_breakdown', { title, why, deadline, hoursPerWeek, today: now })
      const milestones = (out.milestones ?? []).slice(0, 8)
        .filter((m) => m?.title)
        .map((m) => ({ id: crypto.randomUUID(), title: String(m.title).slice(0, 80), due: /^\d{4}-\d{2}-\d{2}$/.test(m.due) && m.due <= deadline ? m.due : deadline, done: false }))
        .sort((a, b) => a.due.localeCompare(b.due))
      if (milestones.length) {
        return { milestones, routine: out.routine ?? null, advice: out.advice ?? '', source: 'ai' }
      }
    } catch { /* 규칙으로 */ }
  }
  // 규칙: 기간을 4등분
  const span = Math.max(4, Math.round((new Date(deadline) - new Date(now)) / 864e5))
  const names = ['현재 수준 파악하고 계획 세우기', '기본기 다지기', '실전 연습으로 끌어올리기', '마무리 점검']
  const milestones = names.map((n, i) => ({ id: crypto.randomUUID(), title: n, due: i === 3 ? deadline : addDays(now, Math.round((span * (i + 1)) / 4)), done: false }))
  return { milestones, routine: { title: `${title.slice(0, 15)} 30분`, minutes: 30, perWeek: 5 }, advice: '', source: 'rule' }
}

// ── 2) 아침 계획 ────────────────────────────────────────────
export function goalSnapshot(goals, activity, now = today()) {
  return goals.filter((g) => g.status === 'active').map((g) => {
    const p = goalPace(g, now)
    return {
      id: g.id, title: g.title, deadline: g.deadline, daysLeft: p.daysLeft, status: p.status,
      progress: Math.round(p.progress * 100), nextMilestone: p.next ? `${p.next.title} (~${p.next.due})` : null,
      routine: g.routine?.title ?? null, recentSessions: activity[g.id] ?? 0,
    }
  })
}

export async function makeDailyPlan({ date, checkin, tasks, goals, activity, yesterdayHint }, useAI = true) {
  const open = tasks.filter((t) => !t.done)
  const snap = goalSnapshot(goals, activity, date)
  const lvl = apLevel(checkin.ap)
  if (useAI) {
    try {
      const out = await callAI('daily_plan', {
        date, weekday: prettyDate(date), ap: checkin.ap, mood: checkin.mood, level: lvl.label, yesterdayHint,
        tasks: open.map((t) => ({ id: t.id, title: t.title, difficulty: t.difficulty, from: t.due_date, goal_id: t.goal_id ?? null })),
        goals: snap,
      })
      const ids = new Set(open.map((t) => t.id))
      const goalIds = new Set(snap.map((g) => g.id))
      return {
        source: 'ai',
        greeting: String(out.greeting ?? lvl.message),
        today: (out.today ?? []).filter((x) => ids.has(x.task_id)),
        postpone: (out.postpone ?? []).filter((x) => ids.has(x.task_id)),
        new_tasks: (out.new_tasks ?? []).filter((x) => x?.title).slice(0, 3).map((x) => ({
          title: String(x.title).slice(0, 120), goal_id: goalIds.has(x.goal_id) ? x.goal_id : null,
          difficulty: [1, 2, 3].includes(Number(x.difficulty)) ? Number(x.difficulty) : 1,
          minutes: Number(x.minutes) > 0 ? Math.min(600, Math.round(Number(x.minutes))) : null,
          reason: String(x.reason ?? '').slice(0, 120),
        })),
        goal_notes: (out.goal_notes ?? []).filter((x) => goalIds.has(x.goal_id)),
        tip: String(out.tip ?? ''),
      }
    } catch (e) { console.warn('AI plan fallback:', e.message) }
  }
  return rulePlan({ checkin, open, snap, lvl, yesterdayHint })
}

function rulePlan({ checkin, open, snap, lvl, yesterdayHint }) {
  const pri = { behind: 0, on_track: 1, ahead: 2 }
  const ranked = [...snap].filter((g) => g.status !== 'done').sort((a, b) => pri[a.status] - pri[b.status] || a.daysLeft - b.daysLeft)
  const already = new Set(open.map((t) => t.goal_id).filter(Boolean))
  // 컨디션이 낮은 날에도 목표가 통째로 빠지지 않게, 가벼운 한 걸음(10 AP) 몫을 먼저 떼어 둬요.
  const reserve = ranked.some((g) => !already.has(g.id)) ? DIFFICULTY[1].cost : 0
  const { plan } = planTasks(open, checkin.ap, Math.max(0, checkin.ap - reserve))
  let budget = checkin.ap - plan.filter((t) => t.recommended).reduce((s, t) => s + DIFFICULTY[t.difficulty].cost, 0)
  const new_tasks = []
  for (const g of ranked) {
    if (new_tasks.length >= (lvl.key === 'low' ? 1 : 2) || already.has(g.id)) continue
    const diff = lvl.key === 'low' ? 1 : g.status === 'behind' && lvl.key === 'high' ? 3 : 2
    const min = lvl.key === 'low' ? 10 : g.routine ? 30 : 25
    if (budget < DIFFICULTY[1].cost) break
    new_tasks.push({
      title: g.routine ? `${g.routine}` : `${g.nextMilestone?.split(' (')[0] ?? g.title} ${min}분`,
      goal_id: g.id, difficulty: Math.min(diff, budget >= 35 ? 3 : budget >= 20 ? 2 : 1), minutes: min,
      reason: g.status === 'behind' ? '뒤처진 목표 따라잡기' : `마감까지 ${g.daysLeft}일`,
    })
    budget -= DIFFICULTY[new_tasks.at(-1).difficulty].cost
  }
  return {
    source: 'rule',
    greeting: yesterdayHint ? `${lvl.message} 어젯밤 기록: ${yesterdayHint}` : lvl.message,
    today: plan.filter((t) => t.recommended).map((t) => ({ task_id: t.id, reason: t.due_date < today() ? '어제에서 이어짐' : '오늘 컨디션에 맞음' })),
    postpone: plan.filter((t) => !t.recommended).map((t) => ({ task_id: t.id, reason: '오늘 에너지를 넘어서요' })),
    new_tasks,
    goal_notes: snap.map((g) => ({ goal_id: g.id, note: g.status === 'behind' ? `조금 뒤처졌어요. 마감까지 ${g.daysLeft}일, 오늘 한 걸음이면 충분해요.` : `진도 ${g.progress}% · 마감까지 ${g.daysLeft}일` })),
    tip: '',
  }
}

// ── 3) 일기 회고 ────────────────────────────────────────────
export async function reflectDiary({ text, ap, done, mine }, useAI = true) {
  if (useAI) {
    try {
      const out = await callAI('diary_reflect', { text, ap, done, mine })
      return {
        source: 'ai',
        emotions: (out.emotions ?? []).slice(0, 3).map((e, i) => ({ key: `ai${i}`, label: String(e.label ?? ''), emoji: String(e.emoji ?? '🙂'), intensity: Number(e.intensity) || 3 })),
        summary: String(out.summary ?? ''),
        feedback: String(out.feedback ?? ''),
        questions: (out.questions ?? []).slice(0, 2).map(String),
        energy: ['low', 'mid', 'high'].includes(out.energy) ? out.energy : 'mid',
        tomorrow_hint: String(out.tomorrow_hint ?? '').slice(0, 200),
      }
    } catch (e) { console.warn('AI diary fallback:', e.message) }
  }
  const r = analyzeDiary(text)
  const neg = r.tone === '부정'
  return {
    source: 'rule', emotions: r.emotions, summary: '', feedback: '', questions: r.questions,
    energy: neg ? 'low' : 'mid', tone: r.tone,
    tomorrow_hint: neg ? `전날 ${r.emotions.map((e) => e.label).join('·') || '지친'} 감정이 컸어요. 가볍게 시작하기.` : '',
  }
}

// ── 4) 주간 회고: 내가 먼저 쓴 회고 + 이번 주 숫자 → AI 는 놓친 점만 보태요 ──
export async function weeklyInsight({ self, stats, goals }) {
  const out = await callAI('weekly_review', { self, stats, goals })
  return {
    noticed: String(out.noticed ?? ''),
    suggestion: String(out.suggestion ?? ''),
    question: String(out.question ?? ''),
  }
}
