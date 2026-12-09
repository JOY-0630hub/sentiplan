// ─────────────────────────────────────────────────────────────
// 센티플랜 AI 서버 함수 (Netlify Functions)
//   POST /.netlify/functions/ai   { action, input }
//   action: goal_breakdown | daily_plan | diary_reflect
// Gemini API 키(GEMINI_API_KEY)는 Netlify 환경 변수에만 있고, 브라우저로 가지 않아요.
// 로그인한(익명 포함) 센티플랜 사용자만 부를 수 있게 Supabase 토큰을 확인해요.
// ─────────────────────────────────────────────────────────────

const MODELS = [
  process.env.GEMINI_MODEL,
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
].filter(Boolean)

const SYSTEM = `너는 '센티플랜'의 AI 코치야. 사용자는 한국어를 쓰는 사람이고, 중장기 목표를 무리 없이 꾸준히 이뤄 가도록 돕는 게 너의 일이야.
원칙:
- 컨디션(AP 0~100)이 낮은 날은 강도를 줄이고, 좋은 날은 목표에 더 투자해.
- 마감이 임박한 일과 목표 진도를 함께 보고 균형을 잡아. 목표가 뒤처지면 며칠에 나눠 따라잡게 해.
- 실패를 탓하지 말고 따뜻하지만 짧고 구체적으로 말해. 이모지는 최소한으로.
- 반드시 요청한 JSON 형식만 출력해.`

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

async function verifyUser(req) {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const anon = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY
  const auth = req.headers.get('authorization') || ''
  if (!url || !anon || !auth.startsWith('Bearer ')) return false
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, authorization: auth } })
  return r.ok
}

async function gemini(prompt) {
  const key = process.env.GEMINI_API_KEY
  let lastErr = 'no model'
  // Netlify 함수는 10초 안에 끝나야 해요. 모델마다 남은 시간 안에서만 기다려요.
  const deadline = Date.now() + 9000
  for (const model of MODELS) {
    const left = deadline - Date.now()
    if (left < 1500) { lastErr = `${lastErr} · 시간 초과`; break }
    let r
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.6, maxOutputTokens: 1200 },
      }),
      signal: AbortSignal.timeout(left - 500),
    })
    } catch {
      lastErr = `${model}: timeout`
      continue
    }
    if (!r.ok) {
      lastErr = `${model}: ${r.status}`
      // 모델 이름이 없거나(404) 한도 초과(429)면 다음 모델로
      if ([400, 404, 429, 500, 503].includes(r.status)) continue
      break
    }
    const data = await r.json()
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
    try {
      return { model, out: JSON.parse(text.replace(/^```(json)?|```$/g, '').trim()) }
    } catch {
      lastErr = `${model}: bad json`
    }
  }
  throw new Error(lastErr)
}

const clip = (s, n) => String(s ?? '').slice(0, n)

const PROMPTS = {
  goal_breakdown: (i) => `오늘은 ${i.today}이야. 사용자의 중장기 목표를 실행 가능한 계획으로 쪼개 줘.
목표: ${clip(i.title, 120)}
왜 이루고 싶은지: ${clip(i.why, 300) || '(없음)'}
마감일: ${i.deadline}
일주일에 쓸 수 있는 시간: ${i.hoursPerWeek ? i.hoursPerWeek + '시간' : '(모름, 적당히 가정)'}

다음 JSON 으로만 답해:
{"milestones":[{"title":"중간 단계(30자 이내)","due":"YYYY-MM-DD"}],
 "routine":{"title":"매일 또는 자주 반복할 작은 행동(25자 이내)","minutes":숫자,"perWeek":숫자},
 "advice":"이 목표를 지속하는 요령 한두 문장"}
조건: milestones 는 3~6개, 오늘 이후 마감일 이전 날짜로 고르게, 시간 순서대로.`,

  daily_plan: (i) => `오늘은 ${i.date}(${i.weekday})이야. 아침 컨디션 체크 결과와 일정, 목표를 보고 오늘 계획을 짜 줘.
컨디션: AP ${i.ap}/100 (${i.level}), 기분 ${i.mood}/5
어제 저녁 회고에서 남긴 메모: ${clip(i.yesterdayHint, 200) || '(없음)'}
오늘 할 일 목록(JSON): ${JSON.stringify(i.tasks).slice(0, 4000)}
중장기 목표(JSON): ${JSON.stringify(i.goals).slice(0, 4000)}

할 일의 difficulty 는 1 가벼움(10AP) 2 보통(20AP) 3 집중(35AP) 이야. 오늘 AP 를 크게 넘지 않게 담아.
목표마다 status(ahead/on_track/behind)와 daysLeft, recentSessions(최근 14일 실행 횟수)를 참고해 오늘 목표 관련 작업을 0~2개 새로 제안해. 뒤처진 목표, 마감 임박한 목표를 우선해. 컨디션이 낮으면 아주 작게.

다음 JSON 으로만 답해:
{"greeting":"오늘에 대한 한두 문장(컨디션과 목표를 함께 언급)",
 "today":[{"task_id":"기존 할 일 id","reason":"왜 오늘인지 20자 내외"}],
 "new_tasks":[{"title":"목표를 위한 구체적 행동(30자 이내, 분량 포함)","goal_id":"목표 id","difficulty":1|2|3,"minutes":숫자,"reason":"20자 내외"}],
 "postpone":[{"task_id":"기존 할 일 id","reason":"20자 내외"}],
 "goal_notes":[{"goal_id":"목표 id","note":"이 목표의 현재 속도에 대한 한 문장"}],
 "tip":"오늘 하루 한 줄 팁"}
today 는 하기 좋은 순서대로. 기존 할 일은 today 나 postpone 중 하나에만 넣어.`,

  diary_reflect: (i) => `사용자의 오늘 일기야. 감정을 읽고 짧게 회고를 도와줘. 판단하거나 훈계하지 마.
오늘 컨디션: ${i.ap != null ? `AP ${i.ap}/100` : '(기록 없음)'}
오늘 한 일: ${clip((i.done || []).join(', '), 400) || '(기록 없음)'}
사용자가 먼저 스스로 붙인 감정: ${clip((i.mine || []).join(', '), 100) || '(없음)'}
일기:
"""${clip(i.text, 3000)}"""

다음 JSON 으로만 답해:
{"emotions":[{"label":"감정 이름(2~4자)","emoji":"이모지 하나","intensity":1~5}],
 "summary":"오늘 하루를 한 문장으로 요약",
 "feedback":"공감과 함께 알아차린 점 두세 문장",
 "questions":["스스로 생각해 볼 질문","질문"],
 "energy":"low|mid|high (내일 예상 에너지)",
 "tomorrow_hint":"내일 아침 계획에 반영할 메모 한 문장(일기 원문을 옮기지 말고 요약만)"}
emotions 는 1~3개. 사용자가 붙인 감정을 존중하고, feedback 에서 그 감정 이름을 인정한 뒤 혹시 함께 있을 수 있는 다른 감정이 있으면 질문처럼 부드럽게 짚어 줘.`,

  weekly_review: (i) => `사용자가 이번 주를 먼저 스스로 돌아봤어. 너는 사용자의 회고를 대신 쓰지 말고, 데이터에서 사용자가 놓친 점만 짧게 보태. 결정은 사용자에게 맡기고 답을 주기보다 생각할 거리를 줘.
사용자의 회고(JSON): ${JSON.stringify(i.self).slice(0, 1500)}
이번 주 숫자(JSON): ${JSON.stringify(i.stats).slice(0, 1500)}
목표(JSON): ${JSON.stringify(i.goals).slice(0, 2000)}

다음 JSON 으로만 답해:
{"noticed":"데이터에서 보이는데 회고에 없는 점 한두 문장",
 "suggestion":"다음 주에 시도해 볼 만한 작은 실험 하나(선택은 사용자 몫이라는 어조)",
 "question":"사용자가 스스로 답해 볼 질문 하나"}`,
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'POST only' })
  if (!process.env.GEMINI_API_KEY) return json(501, { error: 'AI 키가 설정되지 않았어요' })
  if (!(await verifyUser(req))) return json(401, { error: '로그인이 필요해요' })

  let body
  try { body = await req.json() } catch { return json(400, { error: 'bad json' }) }
  const make = PROMPTS[body?.action]
  if (!make) return json(400, { error: 'unknown action' })

  try {
    const { model, out } = await gemini(make(body.input || {}))
    return json(200, { model, out })
  } catch (e) {
    return json(502, { error: `AI 응답 실패 (${e.message})` })
  }
}
