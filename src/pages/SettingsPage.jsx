import { useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { isDemo } from '../lib/supabase'
import { LevelPicker } from './GrowthPage'

export default function SettingsPage() {
  const { uid, profile, setProfile, notify, setTab } = useApp()
  const [nickname, setNickname] = useState(profile.nickname)

  async function update(patch) {
    try {
      setProfile(await db.updateProfile(uid, patch))
      notify('저장했어요')
    } catch (e) { notify(e.message) }
  }

  function exportLocal() {
    const blob = new Blob([JSON.stringify(device.exportAll(uid), null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `sentiplan-my-device-data.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  function wipeLocal() {
    if (!confirm('이 기기에 저장된 일기·심박수 기록을 모두 지울까요? 되돌릴 수 없어요.')) return
    device.wipe(uid)
    notify('기기 데이터를 지웠어요')
  }

  return (
    <div className="stack">
      <h1 className="page-title">설정</h1>
      <section className="card">
        <h2>프로필</h2>
        <div className="row">
          <input value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} />
          <button className="btn" onClick={() => update({ nickname: nickname.trim() || '새싹' })}>저장</button>
        </div>
      </section>

      <section className="card">
        <h2>AI 도움 단계</h2>
        <p className="small muted">AI에 기대는 만큼 내 판단력은 덜 자라요. 익숙해지면 단계를 올려 AI 도움을 줄여 보세요.</p>
        <LevelPicker />
      </section>

      <section className="card">
        <h2>친구</h2>
        <p className="small muted">오늘의 마음 날씨와 쉼만 나누는 친구 목록이에요.</p>
        <button className="btn" onClick={() => setTab('friends')}>친구 화면 열기</button>
      </section>

      <section className="card">
        <h2>내 데이터</h2>
        <ul className="small">
          <li><strong>이 기기에만:</strong> 일기 본문, 성찰 답변, 주간 회고, 심박수·설문 원본</li>
          <li><strong>서버에:</strong> 활동 포인트, 기분 단계, 일정, 퀘스트, 경험치, 공유한 마음 날씨</li>
        </ul>
        {!isDemo && <p className="small muted">회원가입 없이 이 브라우저에 연결된 계정을 써요. 브라우저 기록을 지우거나 다른 기기에서 열면 새 계정으로 시작해요.</p>}
        <div className="row">
          <button className="btn" onClick={exportLocal}>기기 데이터 내보내기</button>
          <button className="btn danger" onClick={wipeLocal}>기기 데이터 지우기</button>
        </div>
      </section>

    </div>
  )
}
