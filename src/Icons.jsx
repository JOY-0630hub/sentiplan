// 단색 선 아이콘 한 세트 (이모지 대신). 굵기 1.6, 24 격자, currentColor. 경로는 핸드오프 design-reference 탭바와 같아요.
const P = {
  today: <><path d="M3 17h18" /><path d="M7 17a5 5 0 0 1 10 0" /><path d="M12 6v3M5.6 9.6l1.8 1.8M18.4 9.6l-1.8 1.8" /></>,
  goals: <><path d="M5 21V4" /><path d="M5 4h11l-2 4 2 4H5" /></>,
  diary: <><path d="M6 3h11a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6z" /><path d="M9 3v18" /><path d="M12 8h3M12 12h3" /></>,
  growth: <><path d="M12 21v-9" /><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z" /><path d="M12 14c0-3-2-5-6-5 0 3 2 5 6 5z" /></>,
  friends: <><circle cx="9" cy="9" r="3" /><circle cx="16.5" cy="10" r="2.5" /><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5M15 14.6c2.6-.2 4.6 1.2 5.2 4.4" /></>,
  settings: <><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></>,
}
export function Icon({ name, size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{P[name]}</svg>
  )
}
