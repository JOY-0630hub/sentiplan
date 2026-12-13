// v5 공통 부품 (HANDOFF.md 4장). 값은 theme.css 변수를 따라요.
// 구역은 카드가 아니라 괘선과 여백으로 나눠요.

export function ScreenHeader({ left, right }) {
  return (
    <div className="v-header">
      <span>{left}</span>
      {right != null && <span className="v-mono">{right}</span>}
    </div>
  )
}

// 2줄 세리프 제목. underline 을 주면 둘째 줄 마지막 말 아래에 손으로 그은 듯한 주황 곡선이 생겨요.
export function Headline({ lines, underline = false }) {
  const [a, b = ''] = lines
  let tail = null
  let head = b
  if (underline && b) {
    const i = b.lastIndexOf(' ')
    head = i >= 0 ? b.slice(0, i + 1) : ''
    tail = i >= 0 ? b.slice(i + 1) : b
  }
  return (
    <h1 className="v-headline">
      {a}<br />{head}
      {tail && (
        <span className="v-underline">
          {tail}
          <svg aria-hidden="true" viewBox="0 0 120 10" preserveAspectRatio="none">
            <path d="M2 6 C 28 1, 62 9, 118 3" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
        </span>
      )}
    </h1>
  )
}

export function SectionLabel({ children, aside, mark = false }) {
  return (
    <div className="v-label">
      <span>{mark && <i className="v-mark" />}{children}</span>
      {aside}
    </div>
  )
}

// 섹션: 위쪽 선으로 시작. 화면 첫 섹션은 strong(1.5px ink), 나머지는 1px rule.
export function Section({ strong = false, label, aside, mark, flush = false, className = '', children, ...rest }) {
  return (
    <section className={`v-section${strong ? ' strong' : ''}${flush ? ' flush' : ''} ${className}`} {...rest}>
      {label && <SectionLabel aside={aside} mark={mark}>{label}</SectionLabel>}
      {children}
    </section>
  )
}

// 배터리: 10칸, 칸마다 10AP. 일부만 찬 칸은 가로 비율로 채워요.
export function APBattery({ ap, size = 'lg' }) {
  const v = Math.max(0, Math.min(100, Math.round(ap ?? 0)))
  return (
    <div className={`v-battery ${size}`} role="img" aria-label={`배터리 100 중 ${v}`}>
      <div className="v-battery-body">
        {Array.from({ length: 10 }, (_, i) => {
          const fill = Math.max(0, Math.min(1, v / 10 - i))
          return <span key={i} style={{ '--fill': `${Math.round(fill * 100)}%` }} />
        })}
      </div>
      <i className="v-battery-tip" />
    </div>
  )
}

export function TaskRow({ id, checked = false, onToggle, title, note, tag, value, recovery = false, children }) {
  return (
    <li className={`v-task${checked ? ' done' : ''}`}>
      <input type="checkbox" id={id} checked={checked} onChange={onToggle} />
      <label htmlFor={id}>{title}{note && <span className="v-task-note"> {note}</span>}</label>
      {tag && <span className="v-tag">{tag}</span>}
      {value != null && <span className={`v-task-ap${recovery ? ' plus' : ''}`}>{value}</span>}
      {children}
    </li>
  )
}

// 진행 막대: 2px 트랙 + 4px 채움. large 면 25/50/75% 눈금과 현재 위치 사각 마커.
export function ProgressRule({ value, large = false, label }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)))
  return (
    <div className={`v-progress${large ? ' large' : ''}`} role="img" aria-label={label ?? `진행 ${pct}%`}>
      <span className="fill" style={{ width: `${pct}%` }} />
      {large && [25, 50, 75].map((t) => <i key={t} className="tick" style={{ left: `${t}%` }} />)}
      {large && <b className="marker" style={{ left: `${pct}%` }} />}
    </div>
  )
}

export function MoodOption({ selected, label, effect, onClick }) {
  return (
    <button type="button" className={`v-mood${selected ? ' on' : ''}`} aria-pressed={selected} onClick={onClick}>
      <span className="v-dot" />
      <span className="lbl">{label}</span>
      <span className="eff">{effect}</span>
    </button>
  )
}

export function EmotionGrid({ options, selected, onToggle }) {
  return (
    <div className="v-emotions">
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={selected.includes(o)} className={selected.includes(o) ? 'on' : ''} onClick={() => onToggle(o)}>{o}</button>
      ))}
    </div>
  )
}

export function StepTimeline({ steps, current, recommended, onPick }) {
  return (
    <div className="v-timeline" role="radiogroup" aria-label="AI 도움 단계">
      {steps.map((s) => (
        <div key={s.id}>
          <button type="button" role="radio" aria-checked={s.id === current} className={s.id === current ? 'on' : ''} onClick={() => onPick?.(s.id)}>
            <span className="node" />
            <span className="body">
              <span className="t">{s.title}</span>
              <span className="d">{s.desc}</span>
            </span>
            <span className="v-mono tag">{s.id === current ? '사용 중' : s.id === recommended ? '추천' : ''}</span>
          </button>
        </div>
      ))}
    </div>
  )
}

export function SquareSwitch({ checked, onChange, label, note }) {
  return (
    <div className="v-switch-row">
      <span className="txt">{label}{note && <small>{note}</small>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`v-switch${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}><i /></button>
    </div>
  )
}

export function HeartLine() {
  return (
    <svg className="v-heartline" aria-hidden="true" viewBox="0 0 180 44" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 30 H40 L48 30 L54 8 L62 40 L68 22 L74 30 H110 L118 30 L124 10 L132 40 L138 24 L144 30 H180" />
    </svg>
  )
}
