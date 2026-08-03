// 공유 상태 + 공용 헬퍼 (모든 렌더러 스크립트가 사용)
const S = {
  cfg: {},
  snap: { active: [], recent: [], roots: [] },
  cal: { events: [], status: null },   // 오늘 일정 + 권한 상태 (메인이 5분마다 갱신, status 3 = 허용)
  pets: [],
  sheet: null,          // 로드된 스프라이트시트 Image (null = 내장 고양이)
  panelOpen: false,
  petX: 60, petY: 6,    // petY = 화면 아래에서부터의 거리
  dir: 1,
  scale: 1,
  behavior: { type: 'idle', until: 0 },
  curState: 'idle',
  alertUntil: 0,
  celebrateUntil: 0,
  patUntil: 0,          // 쓰담쓰담 반응이 유지되는 시각
  dragging: false,
  cpuLoad: 0,           // 시스템 부하 0~1 — 펫의 열일 강도
  activity: 0           // 사용자 입력 활동 비율 0~1 (최근 2분)
};

const $ = s => document.querySelector(s);
const todayStr = () => new Date().toLocaleDateString('sv');
const rand = (a, b) => a + Math.random() * (b - a);
const isNight = () => { const h = new Date().getHours(); return h >= 22 || h < 6; };
const fmtDur = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s}초` : `${Math.floor(s / 60)}분 ${s % 60}초`; };
const fmtTime = t => new Date(t).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });
const shortPath = p => p.replace(/^\/Users\/[^/]+/, '~');

const BASE_W = 150, BASE_H = 163;
const petW = () => Math.round(BASE_W * S.scale);
const petH = () => Math.round(BASE_H * S.scale);

// 지금 진행 중인 (종일 아닌) 일정 — 회의 중 상태 판정
// (캘린더를 연결하지 않았으면 events가 늘 비어 있으므로 별도 on/off 확인 불필요)
function currentMeeting() {
  const now = Date.now();
  return S.cal.events.find(ev => !ev.allDay && ev.start <= now && now < ev.end) || null;
}

// 열일 강도: 세션 수 / 시스템 부하 / 사용자 활동 중 큰 쪽 (0~3)
function busyTier() {
  const n = S.snap.active.length;
  const sessionTier = n >= 3 ? 3 : n;
  const cpuTier = S.cpuLoad > 0.85 ? 3 : S.cpuLoad > 0.55 ? 2 : S.cpuLoad > 0.3 ? 1 : 0;
  const act = S.cfg.trackActivity === false ? 0 : S.activity;
  const actTier = act > 0.85 ? 3 : act > 0.5 ? 2 : act > 0.3 ? 1 : 0;
  return Math.max(sessionTier, cpuTier, actTier);
}
