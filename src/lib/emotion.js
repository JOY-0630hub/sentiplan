// ─────────────────────────────────────────────────────────────
// AI 감정 다이어리 (온디바이스, 키워드 사전 기반 MVP)
// 일기 본문은 이 함수 안에서만 분석되고 서버로 가지 않습니다.
// 질문형 AI: 답을 주지 않고 스스로 생각할 질문을 돌려줍니다 (주도성 유지).
//
// [가정] 계획서의 "온디바이스 AI" 는 MVP 에서 키워드 사전으로 대신합니다.
// 다음 단계에서 브라우저 내 소형 모델(예: transformers.js)로 바꿀 수 있게
// analyzeDiary() 의 입·출력 형태만 지키면 됩니다.
// ─────────────────────────────────────────────────────────────

const LEXICON = {
  joy: { label: '기쁨', emoji: '😊', valence: 1,
    words: ['기쁘', '기뻤', '행복', '좋았', '좋아', '신나', '설레', '뿌듯', '재밌', '재미있', '웃었', '즐거'] },
  grateful: { label: '감사', emoji: '🙏', valence: 1,
    words: ['고마', '감사', '덕분', '다행'] },
  calm: { label: '평온', emoji: '🍃', valence: 1,
    words: ['편안', '평온', '여유', '차분', '느긋', '쉬었', '괜찮'] },
  sad: { label: '슬픔', emoji: '😢', valence: -1,
    words: ['슬프', '슬펐', '우울', '눈물', '울었', '외로', '허전', '서운', '그리워'] },
  anxious: { label: '불안', emoji: '😟', valence: -1,
    words: ['불안', '걱정', '초조', '긴장', '두려', '무서', '막막', '조마조마'] },
  angry: { label: '화남', emoji: '😤', valence: -1,
    words: ['화나', '화가', '짜증', '억울', '열받', '분하', '답답'] },
  tired: { label: '지침', emoji: '😮‍💨', valence: -1,
    words: ['피곤', '지쳤', '지친', '힘들', '번아웃', '졸려', '무기력', '귀찮', '버거'] },
  guilty: { label: '자책', emoji: '🫠', valence: -1,
    words: ['자괴감', '한심', '못했', '실패', '망했', '후회', '자책'] },
}

const QUESTIONS = {
  joy: ['그 기쁨을 만든 건 무엇이었나요? 내일도 작게 반복할 수 있을까요?'],
  grateful: ['고마운 마음을 그 사람에게 어떻게 전해 보고 싶나요?'],
  calm: ['오늘의 여유는 어디서 왔나요? 그 조건을 기억해 두면 어떨까요?'],
  sad: ['지금 그 마음에게 친구라면 어떤 말을 건네고 싶나요?', '오늘 나를 조금이라도 돌본 순간이 있었나요?'],
  anxious: ['걱정하는 일 중 내가 바꿀 수 있는 부분과 없는 부분은 무엇인가요?', '가장 작은 다음 한 걸음은 무엇일까요?'],
  angry: ['그 감정이 지키고 싶었던 나의 가치는 무엇이었을까요?'],
  tired: ['오늘 에너지를 가장 많이 쓴 일은 무엇이었나요? 내일은 무엇을 덜어낼 수 있을까요?'],
  guilty: ['오늘 해내지 못한 것 말고, 해낸 것 하나를 적어 본다면요?', '같은 상황의 친구에게도 똑같이 엄격할 건가요?'],
  neutral: ['오늘 하루를 한 단어로 표현한다면 무엇인가요?', '내일의 나에게 하고 싶은 말이 있나요?'],
}

export function analyzeDiary(text) {
  const t = text.replace(/\s+/g, '')
  const scores = Object.entries(LEXICON)
    .map(([key, { words }]) => [key, words.reduce((n, w) => n + (t.split(w).length - 1), 0)])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])

  const emotions = scores.slice(0, 3).map(([key]) => ({ key, ...LEXICON[key] }))
  const valence = scores.reduce((s, [key, n]) => s + LEXICON[key].valence * n, 0)
  const primary = emotions[0]?.key ?? 'neutral'
  const questions = [...QUESTIONS[primary]]
  if (emotions[1] && QUESTIONS[emotions[1].key]) questions.push(QUESTIONS[emotions[1].key][0])
  if (questions.length < 2) questions.push(QUESTIONS.neutral[1])

  return {
    emotions: emotions.map(({ key, label, emoji }) => ({ key, label, emoji })),
    tone: valence > 0 ? '긍정' : valence < 0 ? '부정' : '중립',
    questions: questions.slice(0, 2),
  }
}
