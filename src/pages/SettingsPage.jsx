import { useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { isDemo } from '../lib/supabase'
import { aiLevel, LEVELS } from '../lib/autonomy'
import { ScreenHeader, Section, StepTimeline, SquareSwitch } from '../ui'
import { LEVEL_STEPS } from './GrowthPage'

export default function SettingsPage() {
  const { uid, profile, setProfile, notify, setTab } = useApp()
  const [nickname, setNickname] = useState(profile.nickname)
  const [prefs, setPrefs] = useState(() => device.prefs(uid))
  const level = aiLevel(profile)

  async function update(patch, msg = '저장했어요') {
    try {
      setProfile(await db.updateProfile(uid, patch))
      notify(msg)
    } catch (e) { notify(e.message) }
  }
  const setPref = (k, v) => { device.setPrefs(uid, { [k]: v }); setPrefs(device.prefs(uid)) }

  function exportLocal() {
    const blob = new Blob([JSON.stringify(device.exportAll(uid), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `sentiplan-my-device-data.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  function wipeLocal() {
    if (!confirm('이 기기에 저장된 일기, 심박, 회고 기록을 모두 지울까요? 되돌릴 수 없어요.')) return
    device.wipe(uid)
    setPrefs(device.prefs(uid))
    notify('이 기기의 기록을 지웠어요')
  }

  return (
    <div className="v-page">
      <ScreenHeader left="설정" right="v1.0" />
      <h1 className="v-headline" style={{ marginTop: 14 }}>AI는 얼마나<br />도와줄까요?</h1>
      <p className="v-caption" style={{ margin: '8px 0 0' }}>아래로 갈수록 내가 직접 짜는 부분이 늘어나요.</p>

      <section className="v-section strong v-tight" aria-label="AI 도움 단계">
        <StepTimeline steps={LEVEL_STEPS} current={level} recommended={level < 4 ? level + 1 : null}
          onPick={(n) => n !== level && update({ ai_level: n, ai_enabled: true }, `AI 도움을 ‘${LEVELS[n].name}’ 단계로 바꿨어요`)} />
      </section>

      <section className="v-gap14" aria-label="개인정보">
        <div className="v-label"><span>개인정보</span></div>
        <div className="v-switches">
          <SquareSwitch label="심박 기록은 이 기기에만 저장" checked={prefs.keepHR} onChange={(v) => setPref('keepHR', v)}
            note={prefs.keepHR ? null : '끄면 심박 숫자를 남기지 않아서 평소 심박과 비교할 수 없어요.'} />
          <SquareSwitch label="일기를 다음 날 계획에 반영" checked={prefs.diaryToPlan} onChange={(v) => setPref('diaryToPlan', v)} />
          <SquareSwitch label="주간 회고를 친구와 공유" checked={prefs.shareReview} onChange={(v) => setPref('shareReview', v)} />
        </div>
        <div className="v-foot-links" style={{ marginTop: 4 }}>
          <button type="button" className="v-link ink v-link-14" onClick={exportLocal}>내 기록 내려받기</button>
          <button type="button" className="v-link v-link-14" onClick={wipeLocal}>모든 기록 지우기</button>
        </div>
        <p className="v-caption" style={{ margin: '4px 0 0' }}>일기, 회고, 심박 숫자는 이 기기에만 있어요. 서버에는 AP, 기분 단계, 할 일, 경험치, 친구에게 보이는 마음 날씨만 가요.{!isDemo && ' 회원가입 없이 이 브라우저에 연결된 계정을 써요.'}</p>
      </section>

      <Section label="이름" aria-label="이름">
        <form className="v-add" onSubmit={(e) => { e.preventDefault(); update({ nickname: nickname.trim() || '새싹' }) }}>
          <div className="v-add-opts">
            <input className="v-inline-input" value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} aria-label="친구에게 보이는 이름" />
            <button className="v-link ink" disabled={nickname.trim() === profile.nickname}>저장</button>
          </div>
        </form>
      </Section>

      <Section label="친구" aria-label="친구">
        <p className="v-caption" style={{ marginTop: 8 }}>오늘의 마음 날씨와 쉼만 나누는 친구 목록이에요.</p>
        <button type="button" className="v-link ink" style={{ minHeight: 44 }} onClick={() => setTab('friends')}>친구 화면 열기</button>
      </Section>
    </div>
  )
}
