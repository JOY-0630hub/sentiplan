import { useState } from 'react'
import { useApp } from '../AppContext'
import { db } from '../lib/db'
import { device } from '../lib/device'
import { supabase, isDemo } from '../lib/supabase'

export default function SettingsPage() {
  const { uid, session, profile, setProfile, notify } = useApp()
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
        {!isDemo && <p className="small muted">{session.user.email}</p>}
        <div className="row">
          <input value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} />
          <button className="btn" onClick={() => update({ nickname: nickname.trim() || '새싹' })}>저장</button>
        </div>
      </section>

      <section className="card">
        <h2>AI 도움 정도</h2>
        <label className="toggle">
          <input type="checkbox" checked={!profile.ai_enabled} onChange={(e) => update({ ai_enabled: !e.target.checked })} />
          자기주도 모드 (AI 추천·질문 끄기)
        </label>
        <p className="small muted">AI 에 너무 기대지 않도록, 원할 때는 추천 없이 스스로 계획할 수 있어요.</p>
      </section>

      <section className="card">
        <h2>🔒 내 데이터</h2>
        <ul className="small">
          <li><strong>이 기기에만:</strong> 일기 본문, 성찰 답변, 심박수·설문 원본</li>
          <li><strong>서버에:</strong> 활동 포인트, 기분 단계, 일정, 퀘스트, 경험치, 공유한 마음 날씨</li>
        </ul>
        <div className="row">
          <button className="btn" onClick={exportLocal}>기기 데이터 내보내기</button>
          <button className="btn danger" onClick={wipeLocal}>기기 데이터 지우기</button>
        </div>
      </section>

      {!isDemo && <button className="btn ghost" onClick={() => supabase.auth.signOut()}>로그아웃</button>}
    </div>
  )
}
