// 감성 효과에 쓰는 SVG 필터 묶음. 화면에는 안 보이고 CSS 의 filter:url(#...) 로만 불러요.
export function FxDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {/* 종이 가장자리: 살짝 들쭉날쭉한 테두리 */}
        <filter id="fx-deckle" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="7" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* 한지 찢긴 가장자리: 더 거칠게 */}
        <filter id="fx-torn" x="-6%" y="-6%" width="112%" height="112%">
          <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="4" seed="3" />
          <feDisplacementMap in="SourceGraphic" scale="11" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* 물감 번짐: 색 덩어리의 경계를 크게 흔들고 부드럽게 */}
        <filter id="fx-bloom" x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="4" seed="11" />
          <feDisplacementMap in="SourceGraphic" scale="70" xChannelSelector="R" yChannelSelector="B" result="d" />
          <feGaussianBlur in="d" stdDeviation="3" />
        </filter>
        {/* 먹 번짐 글자: 획 가장자리만 아주 조금 */}
        <filter id="fx-ink" x="-2%" y="-10%" width="104%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="1" seed="2" />
          <feDisplacementMap in="SourceGraphic" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        {/* 붓 자국 */}
        <filter id="fx-brush" x="-5%" y="-40%" width="110%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 0.4" numOctaves="3" seed="5" />
          <feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  )
}
