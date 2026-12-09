import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function AuthPage() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg('')
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { nickname: nickname.trim() || '새싹' }, emailRedirectTo: window.location.origin },
        })
        if (error) throw error
        if (!data.session) setMsg('확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.')
      }
    } catch (err) {
      setMsg(translate(err.message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="auth-hero">
        <div className="brand big">Sentiplan<span className="spark">✦</span></div>
        <p>내 마음과 컨디션에 맞춘 AI 플래너<br />어제보다 건강한 오늘을 계획해요.</p>
      </div>
      <form className="card" onSubmit={submit}>
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>로그인</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => setMode('signup')}>회원가입</button>
        </div>
        {mode === 'signup' && (
          <label>닉네임
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={12} placeholder="친구에게 보일 이름" />
          </label>
        )}
        <label>이메일
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label>비밀번호
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        <button className="btn primary" disabled={busy}>{busy ? '잠시만요…' : mode === 'login' ? '로그인' : '가입하기'}</button>
        {msg && <p className="hint">{msg}</p>}
      </form>
      <p className="fineprint">🔒 일기와 심박수 원본은 이 기기에만 저장되고 서버로 전송되지 않아요.</p>
    </div>
  )
}

function translate(m) {
  if (/Invalid login/i.test(m)) return '이메일 또는 비밀번호가 맞지 않아요.'
  if (/already registered/i.test(m)) return '이미 가입된 이메일이에요. 로그인해 주세요.'
  if (/Email not confirmed/i.test(m)) return '메일 인증을 먼저 완료해 주세요.'
  return m
}
