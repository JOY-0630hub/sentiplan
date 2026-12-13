// ─────────────────────────────────────────────────────────────
// 온디바이스 저장소: 이 기기 브라우저 안에만 남는 민감 데이터
//   - 일기 본문, 성찰 답변
//   - 기상 심박수 원본, 감정 설문 원본
// 서버(Supabase)로는 절대 전송하지 않습니다.
// ─────────────────────────────────────────────────────────────
const key = (uid, name) => `sentiplan:${uid}:${name}`

function read(uid, name, fallback) {
  try {
    const raw = localStorage.getItem(key(uid, name))
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}
function write(uid, name, value) {
  localStorage.setItem(key(uid, name), JSON.stringify(value))
}

export const device = {
  // 일기
  listDiary: (uid) => read(uid, 'diary', []),
  saveDiary(uid, entry) {
    const list = read(uid, 'diary', [])
    write(uid, 'diary', [entry, ...list.filter((e) => e.id !== entry.id)])
  },
  deleteDiary(uid, id) {
    write(uid, 'diary', read(uid, 'diary', []).filter((e) => e.id !== id))
  },

  // 기상 심박수 기록 (기준선 계산용, 최근 30개)
  listHeartRates: (uid) => read(uid, 'hr', []),
  addHeartRate(uid, date, bpm) {
    const list = read(uid, 'hr', []).filter((r) => r.date !== date)
    write(uid, 'hr', [{ date, bpm }, ...list].slice(0, 30))
  },

  // 설문 원본
  saveSurvey(uid, date, survey) {
    const all = read(uid, 'survey', {})
    all[date] = survey
    write(uid, 'survey', all)
  },

  // 저녁 회고가 남긴 '내일 아침 메모' (일기 원문 아님)
  saveHint(uid, date, hint) {
    const all = read(uid, 'hints', {})
    all[date] = hint
    write(uid, 'hints', all)
  },
  getHint: (uid, date) => read(uid, 'hints', {})[date] ?? null,

  // 주간 회고 (이 기기에만)
  listReviews: (uid) => read(uid, 'reviews', []),
  saveReview(uid, review) {
    write(uid, 'reviews', [review, ...read(uid, 'reviews', []).filter((r) => r.week !== review.week)].slice(0, 52))
  },

  // 개인정보 스위치 (설정 화면)
  prefs: (uid) => ({ keepHR: true, diaryToPlan: true, shareReview: false, ...read(uid, 'prefs', {}) }),
  setPrefs(uid, patch) { write(uid, 'prefs', { ...device.prefs(uid), ...patch }) },

  exportAll(uid) {
    return {
      diary: read(uid, 'diary', []),
      heartRates: read(uid, 'hr', []),
      surveys: read(uid, 'survey', {}),
      weeklyReviews: read(uid, 'reviews', []),
    }
  },
  wipe(uid) {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(`sentiplan:${uid}:`))
      .forEach((k) => localStorage.removeItem(k))
  },
}
