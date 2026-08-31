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

// 펫이 창 안에 머무는 경계 — 산책·드래그·복원·리사이즈·데려오기가 모두 이 값을 쓴다.
// w/h를 넘기면 그 값을 기준으로 계산한다: 창 bounds가 막 바뀐 직후에는
// window.innerWidth가 아직 이전 디스플레이 값이라, 메인이 보내준 크기를 써야 한다.
const PET_MARGIN = 8;      // 좌우 여백
const PET_FLOOR = 6;       // 바닥에서 띄우는 최소 거리
const BUBBLE_GAP = 40;     // 펫 위에 말풍선 몫으로 남기는 여유
// 위쪽 한계는 펫 크기를 따라간다 — 고정값이면 큰 스케일에서 펫 머리가 화면 위로 잘린다
const petTopGap = () => petH() + BUBBLE_GAP;
const maxPetX = (w = window.innerWidth) => w - petW() - PET_MARGIN;
const clampPetX = (x, w) => Math.max(PET_MARGIN, Math.min(maxPetX(w), x));
const clampPetY = (y, h = window.innerHeight) => Math.max(PET_FLOOR, Math.min(h - petTopGap(), y));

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
