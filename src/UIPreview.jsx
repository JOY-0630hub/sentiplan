import { useState } from 'react'
import { ScreenHeader, Headline, Section, APBattery, TaskRow, ProgressRule, MoodOption, EmotionGrid, StepTimeline, SquareSwitch, HeartLine } from './ui'

// 부품 미리보기: ?preview=ui 로 열어요. 실제 화면에는 쓰이지 않아요.
export default function UIPreview() {
  const [done, setDone] = useState({ b: true })
  const [mood, setMood] = useState('ok')
  const [emo, setEmo] = useState(['차분함'])
  const [lvl, setLvl] = useState(2)
  const [sw, setSw] = useState(true)
  const toggle = (k) => setDone((d) => ({ ...d, [k]: !d[k] }))
  return (
    <div className="shell"><main className="content" style={{ paddingBottom: 60 }}>
      <ScreenHeader left="12월 13일 일요일" right="No. 034" />
      <Headline lines={['오늘은 천천히,', '하나씩 확실하게.']} underline />

      <Section strong label="APBattery · 큰 / 작은">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16 }}>
          <span className="v-hero">62<small> AP</small></span>
          <APBattery ap={62} />
        </div>
        <APBattery ap={37} size="sm" />
      </Section>

      <Section label="버튼">
        <div className="v-btn-row">
          <button className="v-btn" type="button">25분 시작하기</button>
          <button className="v-btn-2" type="button">미루기</button>
        </div>
      </Section>

      <Section label="TaskRow" aside={<span className="v-mono">38 / 62 AP</span>}>
        <ul className="v-list">
          <TaskRow id="pa" title="영어 단어 30개" tag="목표" value="−8" checked={!!done.a} onToggle={() => toggle('a')} />
          <TaskRow id="pb" title="세탁기 돌리기" value="−4" checked={!!done.b} onToggle={() => toggle('b')} />
          <TaskRow id="pc" title="10분 산책" tag="회복" value="+6" recovery checked={!!done.c} onToggle={() => toggle('c')} />
        </ul>
      </Section>

      <Section label="ProgressRule">
        <ProgressRule value={0.42} />
        <div style={{ height: 20 }} />
        <ProgressRule value={0.42} large />
      </Section>

      <Section label="MoodOption">
        {[['great', '가뿐해요', '+14'], ['ok', '괜찮아요', '+6'], ['tired', '조금 지쳤어요', '−4']].map(([k, l, e]) => (
          <MoodOption key={k} label={l} effect={e} selected={mood === k} onClick={() => setMood(k)} />
        ))}
      </Section>

      <Section label="HeartLine"><HeartLine /></Section>

      <Section label="StepTimeline">
        <StepTimeline current={lvl} recommended={3} onPick={setLvl} steps={[
          { id: 1, title: '코치', desc: 'AI가 계획을 짜 줘요.' },
          { id: 2, title: '피드백', desc: '내가 짜고 AI가 봐 줘요.' },
          { id: 3, title: '질문', desc: 'AI는 질문만 해요.' },
          { id: 4, title: '자립', desc: '혼자 해요.' },
        ]} />
      </Section>

      <Section label="SquareSwitch">
        <SquareSwitch checked={sw} onChange={setSw} label="아침 알림" note="07:30에 체크인을 알려 줘요." />
      </Section>

      <div className="v-night" style={{ margin: '22px -24px 0', padding: '14px 24px 24px' }}>
        <Section strong label="EmotionGrid (밤)">
          <EmotionGrid options={['기쁨', '차분함', '설렘', '피곤함', '불안함', '서운함']} selected={emo}
            onToggle={(o) => setEmo((s) => (s.includes(o) ? s.filter((x) => x !== o) : [...s, o]))} />
        </Section>
      </div>
    </main></div>
  )
}
