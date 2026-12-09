// ─────────────────────────────────────────────────────────────
// 데이터 계층: Supabase 가 연결되면 서버에, 아니면 데모 모드로 이 기기에 저장
// 화면 코드는 이 파일의 함수만 사용합니다.
// ─────────────────────────────────────────────────────────────
import { supabase, isDemo } from './supabase'
import { today } from './date'

function must({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

// ── Supabase 백엔드 ─────────────────────────────────────────
const remote = {
  async getProfile(uid) {
    return must(await supabase.from('profiles').select('*').eq('id', uid).maybeSingle())
  },
  async updateProfile(uid, patch) {
    return must(await supabase.from('profiles').update(patch).eq('id', uid).select().single())
  },

  async getCheckin(uid, date) {
    return must(await supabase.from('checkins').select('*').eq('date', date).maybeSingle())
  },
  async saveCheckin(uid, row) {
    return must(await supabase.from('checkins').upsert(row, { onConflict: 'user_id,date' }).select().single())
  },

  async savePlan(uid, date, plan) {
    return must(await supabase.from('checkins').update({ plan }).eq('date', date).select().single())
  },

  async listCheckins(uid, since) {
    return must(await supabase.from('checkins').select('*').gte('date', since).order('date'))
  },
  async tasksByIds(uid, ids) {
    if (!ids.length) return []
    return must(await supabase.from('tasks').select('id,done,difficulty,goal_id,due_date').in('id', ids))
  },

  // 중장기 목표
  async listGoals() {
    return must(await supabase.from('goals').select('*').order('deadline'))
  },
  async addGoal(uid, g) {
    return must(await supabase.from('goals').insert(g).select().single())
  },
  async updateGoal(uid, id, patch) {
    return must(await supabase.from('goals').update(patch).eq('id', id).select().single())
  },
  async deleteGoal(uid, id) {
    must(await supabase.from('goals').delete().eq('id', id))
  },
  // 최근 n일 동안 목표별로 끝낸 할 일 수
  async goalActivity(uid, sinceDate) {
    const rows = must(await supabase.from('tasks').select('goal_id')
      .eq('done', true).not('goal_id', 'is', null).gte('due_date', sinceDate))
    return rows.reduce((m, r) => ({ ...m, [r.goal_id]: (m[r.goal_id] ?? 0) + 1 }), {})
  },

  // 오늘 일정 + 지난 날 못 끝낸 일정(자동으로 이어짐, 벌점 없음)
  async listTasks(uid, date) {
    return must(
      await supabase.from('tasks').select('*')
        .or(`due_date.eq.${date},and(due_date.lt.${date},done.eq.false)`)
        .order('created_at'),
    )
  },
  async addTask(uid, task) {
    return must(await supabase.from('tasks').insert(task).select().single())
  },
  async updateTask(uid, id, patch) {
    return must(await supabase.from('tasks').update(patch).eq('id', id).select().single())
  },
  async deleteTask(uid, id) {
    must(await supabase.from('tasks').delete().eq('id', id))
  },

  async listQuests() {
    return must(await supabase.from('quests').select('*').order('created_at'))
  },
  async addQuest(uid, q) {
    return must(await supabase.from('quests').insert(q).select().single())
  },
  async updateQuest(uid, id, patch) {
    return must(await supabase.from('quests').update(patch).eq('id', id).select().single())
  },
  async deleteQuest(uid, id) {
    must(await supabase.from('quests').delete().eq('id', id))
  },

  async listFriends(uid) {
    const links = must(await supabase.from('friendships').select('friend_id').eq('user_id', uid))
    const ids = links.map((l) => l.friend_id)
    if (!ids.length) return []
    const [profiles, statuses] = await Promise.all([
      supabase.from('profiles').select('id,nickname').in('id', ids).then(must),
      supabase.from('shared_status').select('*').in('user_id', ids).then(must),
    ])
    return profiles.map((p) => ({ ...p, status: statuses.find((s) => s.user_id === p.id) ?? null }))
  },
  async addFriend(uid, code) {
    return must(await supabase.rpc('add_friend', { code }))
  },
  async removeFriend(uid, friendId) {
    must(await supabase.from('friendships').delete()
      .or(`and(user_id.eq.${uid},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${uid})`))
  },
  async getMyStatus(uid) {
    return must(await supabase.from('shared_status').select('*').eq('user_id', uid).maybeSingle())
  },
  async setMyStatus(uid, status) {
    return must(await supabase.from('shared_status')
      .upsert({ ...status, user_id: uid, updated_at: new Date().toISOString() }).select().single())
  },
  async sendCheer(uid, toId, emoji) {
    must(await supabase.from('cheers').insert({ to_id: toId, emoji }))
  },
  async listCheers(uid) {
    const since = new Date(Date.now() - 7 * 864e5).toISOString()
    const rows = must(await supabase.from('cheers').select('*').eq('to_id', uid)
      .gte('created_at', since).order('created_at', { ascending: false }).limit(20))
    return rows
  },
}

// ── 데모 백엔드 (localStorage) ────────────────────────────────
const store = {
  get(name, fallback) {
    try { return JSON.parse(localStorage.getItem(`sentiplan-demo:${name}`)) ?? fallback } catch { return fallback }
  },
  set(name, v) { localStorage.setItem(`sentiplan-demo:${name}`, JSON.stringify(v)) },
}
const uuid = () => crypto.randomUUID()
const noFriends = () => { throw new Error('데모 모드에서는 친구 기능을 쓸 수 없어요. Supabase 를 연결해 주세요.') }

const demo = {
  async getProfile() {
    return store.get('profile', { id: 'demo', nickname: '데모', friend_code: 'DEMO0000', xp: 0, ai_enabled: true, ai_level: 1 })
  },
  async updateProfile(uid, patch) {
    const p = { ...(await demo.getProfile()), ...patch }
    store.set('profile', p)
    return p
  },
  async getCheckin(uid, date) {
    return store.get('checkins', {})[date] ?? null
  },
  async saveCheckin(uid, row) {
    const all = store.get('checkins', {})
    all[row.date] = row
    store.set('checkins', all)
    return row
  },
  async savePlan(uid, date, plan) {
    const all = store.get('checkins', {})
    all[date] = { ...all[date], plan }
    store.set('checkins', all)
    return all[date]
  },
  async listCheckins(uid, since) {
    return Object.values(store.get('checkins', {})).filter((c) => c.date >= since).sort((a, b) => a.date.localeCompare(b.date))
  },
  async tasksByIds(uid, ids) { return store.get('tasks', []).filter((t) => ids.includes(t.id)) },
  async listGoals() { return store.get('goals', []).sort((a, b) => a.deadline.localeCompare(b.deadline)) },
  async addGoal(uid, g) {
    const row = { id: uuid(), status: 'active', milestones: [], created_at: new Date().toISOString(), ...g }
    store.set('goals', [...store.get('goals', []), row])
    return row
  },
  async updateGoal(uid, id, patch) {
    const list = store.get('goals', []).map((g) => (g.id === id ? { ...g, ...patch } : g))
    store.set('goals', list)
    return list.find((g) => g.id === id)
  },
  async deleteGoal(uid, id) { store.set('goals', store.get('goals', []).filter((g) => g.id !== id)) },
  async goalActivity(uid, sinceDate) {
    return store.get('tasks', []).filter((t) => t.done && t.goal_id && t.due_date >= sinceDate)
      .reduce((m, r) => ({ ...m, [r.goal_id]: (m[r.goal_id] ?? 0) + 1 }), {})
  },
  async listTasks(uid, date) {
    return store.get('tasks', []).filter((t) => t.due_date === date || (t.due_date < date && !t.done))
  },
  async addTask(uid, task) {
    const row = { id: uuid(), done: false, done_at: null, created_at: new Date().toISOString(), due_date: today(), ...task }
    store.set('tasks', [...store.get('tasks', []), row])
    return row
  },
  async updateTask(uid, id, patch) {
    const list = store.get('tasks', []).map((t) => (t.id === id ? { ...t, ...patch } : t))
    store.set('tasks', list)
    return list.find((t) => t.id === id)
  },
  async deleteTask(uid, id) {
    store.set('tasks', store.get('tasks', []).filter((t) => t.id !== id))
  },
  async listQuests() { return store.get('quests', []) },
  async addQuest(uid, q) {
    const row = { id: uuid(), progress: 0, created_at: new Date().toISOString(), ...q }
    store.set('quests', [...store.get('quests', []), row])
    return row
  },
  async updateQuest(uid, id, patch) {
    const list = store.get('quests', []).map((q) => (q.id === id ? { ...q, ...patch } : q))
    store.set('quests', list)
    return list.find((q) => q.id === id)
  },
  async deleteQuest(uid, id) {
    store.set('quests', store.get('quests', []).filter((q) => q.id !== id))
  },
  async listFriends() { return [] },
  addFriend: noFriends,
  removeFriend: noFriends,
  async getMyStatus() { return store.get('status', null) },
  async setMyStatus(uid, status) {
    const s = { ...status, user_id: uid, updated_at: new Date().toISOString() }
    store.set('status', s)
    return s
  },
  sendCheer: noFriends,
  async listCheers() { return [] },
}

export const db = isDemo ? demo : remote
