// 펫: 스프라이트 엔진 + 행동 머신 + 드래그/클릭 + 말풍선 + 크기/알림 아이콘

// ---------- Codex 스프라이트 (1536x1872, 8열x9행, 셀 192x208) ----------
const CELL_W = 192, CELL_H = 208;
const SPRITE_ROWS = {
  idle: { row: 0, frames: 6 }, 'running-right': { row: 1, frames: 8 },
  'running-left': { row: 2, frames: 8 }, waving: { row: 3, frames: 4 },
  jumping: { row: 4, frames: 5 }, failed: { row: 5, frames: 8 },
  waiting: { row: 6, frames: 6 }, running: { row: 7, frames: 6 }, review: { row: 8, frames: 6 }
};
let frameIdx = 0;
let spriteTimer = null;
const petCtx = $('#pet-canvas').getContext('2d');

function rowForState(state) {
  switch (state) {
    case 'walk': return S.dir > 0 ? 'running-right' : 'running-left';
    case 'work': return 'running';
    case 'alert': case 'drag': return 'jumping';
    case 'pat': return 'waving';
    case 'meeting': return 'review'; // 회의 중 = 검토하는 모습
    default: return 'idle'; // idle | nap
  }
}

function spriteFps(state) {
  if (state === 'nap') return 480;
  if (state === 'walk' || state === 'alert' || state === 'drag' || state === 'pat') return 110;
  if (state === 'work') { const t = busyTier(); return t >= 3 ? 80 : t === 2 ? 110 : 140; }
  return 250; // idle — 하루 중 가장 오래 머무는 상태라 그리기 빈도가 곧 상시 부하
}

function drawFrame() {
  if (!S.sheet) return;
  let name = rowForState(S.curState);
  let mirror = false;
  if (S.curState === 'walk') {
    if (S.cfg.swapRun) {
      // 시트가 한 방향(왼쪽)만 그려진 경우: 왼쪽 행을 기준으로, 오른쪽 이동은 좌우 반전
      name = 'running-left'; mirror = S.dir > 0;
    } else if (S.sameRunRows && name === 'running-left') {
      // 두 행이 동일한 시트: 오른쪽 행을 반전해서 왼쪽 걷기로
      name = 'running-right'; mirror = true;
    }
  }
  const anim = SPRITE_ROWS[name];
  frameIdx = frameIdx % anim.frames;
  petCtx.clearRect(0, 0, CELL_W, CELL_H);
  if (mirror) {
    petCtx.save();
    petCtx.translate(CELL_W, 0); petCtx.scale(-1, 1);
    petCtx.drawImage(S.sheet, frameIdx * CELL_W, anim.row * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    petCtx.restore();
  } else {
    petCtx.drawImage(S.sheet, frameIdx * CELL_W, anim.row * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
  }
  frameIdx++;
}

// running-right/left 두 행이 사실상 같은 그림인지 감지 (게으른 시트 대응)
function detectSameRunRows() {
  S.sameRunRows = false;
  if (!S.sheet) return;
  try {
    const c = document.createElement('canvas');
    c.width = CELL_W * 2; c.height = CELL_H;
    const g = c.getContext('2d');
    g.drawImage(S.sheet, 0, SPRITE_ROWS['running-right'].row * CELL_H, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    g.drawImage(S.sheet, 0, SPRITE_ROWS['running-left'].row * CELL_H, CELL_W, CELL_H, CELL_W, 0, CELL_W, CELL_H);
    const a = g.getImageData(0, 0, CELL_W, CELL_H).data;
    const b = g.getImageData(CELL_W, 0, CELL_W, CELL_H).data;
    let diff = 0, total = 0;
    for (let i = 0; i < a.length; i += 64) {
      total++;
      if (Math.abs(a[i] - b[i]) > 12 || Math.abs(a[i + 1] - b[i + 1]) > 12 ||
          Math.abs(a[i + 2] - b[i + 2]) > 12 || Math.abs(a[i + 3] - b[i + 3]) > 12) diff++;
    }
    S.sameRunRows = diff / total < 0.02;
  } catch { }
}

function restartSpriteLoop() {
  clearInterval(spriteTimer);
  if (!S.sheet) return;
  frameIdx = 0;
  spriteTimer = setInterval(drawFrame, spriteFps(S.curState));
  drawFrame();
}

// ---------- 크기 ----------
function applyScale() {
  S.scale = S.cfg.petScale || 1;
  $('#pet-wrap').style.width = petW() + 'px';
  const canvas = $('#pet-canvas');
  canvas.style.width = petW() + 'px';
  canvas.style.height = petH() + 'px';
  const svg = $('#pet');
  svg.setAttribute('width', petW());
  svg.setAttribute('height', Math.round(150 * S.scale));
}

// ---------- 알림 아이콘 = 현재 펫 ----------
async function updatePetIcon() {
  try {
    const c = document.createElement('canvas');
    c.width = 192; c.height = 208;
    const g = c.getContext('2d');
    if (S.sheet) {
      g.drawImage(S.sheet, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H); // idle 첫 프레임
    } else {
      const clone = $('#pet').cloneNode(true);
      // standalone SVG에는 상태 CSS가 없으므로 소품(노트북·뱃지·반짝이)은 숨긴다
      ['laptop', 'alert-mark', 'sparkles', 'meeting-mark'].forEach(id => {
        const el = clone.querySelector('#' + id);
        if (el) el.setAttribute('style', 'display:none');
      });
      clone.setAttribute('width', 150); clone.setAttribute('height', 150);
      const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(clone))));
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      g.drawImage(img, 21, 29, 150, 150);
    }
    S.cfg = await api.setConfig({ petIcon: c.toDataURL('image/png') });
  } catch { }
}

// ---------- 테마 색: 펫 스프라이트에서 지배색 추출 ----------
const DEFAULT_ACCENT = '#9b8cff'; // 내장 👾 보라색

function setAccent(color) {
  document.documentElement.style.setProperty('--accent', color);
}

function extractAccent() {
  if (!S.sheet) { setAccent(DEFAULT_ACCENT); return; }
  try {
    const c = document.createElement('canvas');
    c.width = CELL_W; c.height = CELL_H;
    const g = c.getContext('2d');
    g.drawImage(S.sheet, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H); // idle 첫 프레임
    const data = g.getImageData(0, 0, CELL_W, CELL_H).data;
    const buckets = new Map(); // hue 버킷 → 채도·명도 가중 합
    for (let i = 0; i < data.length; i += 16) {
      const a = data[i + 3];
      if (a < 200) continue;
      const R = data[i], G = data[i + 1], B = data[i + 2];
      const max = Math.max(R, G, B), min = Math.min(R, G, B);
      const v = max / 255, s = max ? (max - min) / max : 0;
      if (s < 0.25 || v < 0.25) continue; // 무채색·어두운 픽셀 제외
      const d = max - min;
      let h = 0;
      if (d) h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
      const key = Math.round((h * 60) / 24) % 15;
      const w = s * v;
      const bkt = buckets.get(key) || { w: 0, r: 0, g: 0, b: 0 };
      bkt.w += w; bkt.r += R * w; bkt.g += G * w; bkt.b += B * w;
      buckets.set(key, bkt);
    }
    let best = null;
    for (const bkt of buckets.values()) if (!best || bkt.w > best.w) best = bkt;
    if (!best) { setAccent(DEFAULT_ACCENT); return; }
    setAccent(`rgb(${Math.round(best.r / best.w)}, ${Math.round(best.g / best.w)}, ${Math.round(best.b / best.w)})`);
  } catch { setAccent(DEFAULT_ACCENT); }
}

// ---------- 펫 선택 ----------
async function selectPet(pet) {
  if (!pet) {
    S.sheet = null;
    clearInterval(spriteTimer);
    S.cfg = await api.setConfig({ petId: null });
    behaviorTick();
    extractAccent();
    updatePetIcon();
    return;
  }
  const dataUrl = await api.petData(pet.id); // data URL이면 캔버스 픽셀 분석 가능
  const img = new Image();
  try {
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = dataUrl || pet.sheetUrl;
    });
  } catch {
    S.sheet = null;
    extractAccent();
    return;
  }
  S.sheet = img;
  detectSameRunRows();
  S.cfg = await api.setConfig({ petId: pet.id }); // 저장까지 끝난 뒤 반환 → 목록 하이라이트 정확
  restartSpriteLoop();
  behaviorTick();
  extractAccent();
  updatePetIcon();
}

// ---------- 행동 머신 ----------
function pickBehavior() {
  const now = Date.now();
  if (isNight()) {
    return Math.random() < 0.7
      ? { type: 'nap', until: now + rand(60, 150) * 1000 }
      : { type: 'idle', until: now + rand(8, 20) * 1000 };
  }
  const r = Math.random();
  if (r < 0.35) { S.dir = Math.random() < 0.5 ? 1 : -1; return { type: 'walk', until: now + rand(3, 9) * 1000 }; }
  if (r < 0.88) return { type: 'idle', until: now + rand(4, 12) * 1000 };
  return { type: 'nap', until: now + rand(15, 45) * 1000 };
}

function computeState() {
  const now = Date.now();
  if (S.dragging) return 'drag';
  if (now < S.alertUntil || now < S.celebrateUntil) return 'alert';
  if (now < S.patUntil) return 'pat';
  if (currentMeeting()) return 'meeting'; // 일정 진행 중이면 열일보다 회의가 우선
  if (S.snap.active.length > 0 || busyTier() >= 2) return 'work'; // 세션 또는 높은 시스템 부하 = 열일 중
  if (S.panelOpen) return 'idle'; // 패널 열려 있으면 얌전히 대기
  if (now > S.behavior.until) S.behavior = pickBehavior();
  return S.behavior.type; // idle | walk | nap
}

// 100ms 틱이 상시 돌므로, 값이 안 변한 틱에는 DOM을 건드리지 않는다
// (매 틱 스타일·className을 다시 쓰면 그때마다 스타일 재계산이 돈다)
let lastWrapPos = '', lastPanelPos = '', lastBodyClass = '';

function behaviorTick() {
  const prev = S.curState;
  S.curState = computeState();

  if (S.curState === 'walk' && !S.dragging) {
    S.petX += S.dir * 4.5; // 100ms당 4.5px
    // 값을 자르는 게 아니라 경계에 닿으면 방향을 뒤집는다 — 경계값만 공유한다
    const maxX = maxPetX();
    if (S.petX <= PET_MARGIN) { S.petX = PET_MARGIN; S.dir = 1; }
    if (S.petX >= maxX) { S.petX = maxX; S.dir = -1; }
  }
  const wrapPos = S.petX + '|' + S.petY;
  if (wrapPos !== lastWrapPos) {
    lastWrapPos = wrapPos;
    const wrap = $('#pet-wrap');
    wrap.style.left = S.petX + 'px';
    wrap.style.bottom = S.petY + 'px';
  }

  // 패널은 펫 옆쪽에 (말풍선과 겹치지 않게) — 공간 없으면 반대편
  if (S.panelOpen) {
    if (wrapPos !== lastPanelPos) {
      lastPanelPos = wrapPos;
      const panel = $('#panel');
      let left = S.petX + petW() + 16;                       // 기본: 오른쪽
      if (left + 320 > window.innerWidth - 8) left = S.petX - 320 - 16; // 넘치면 왼쪽
      panel.style.left = Math.max(8, left) + 'px';
      panel.style.bottom = Math.max(8, Math.min(S.petY, window.innerHeight - 490)) + 'px';
    }
  } else {
    lastPanelPos = '';
  }

  const t = busyTier();
  const cls =
    'state-' + S.curState +
    (S.panelOpen ? ' panel-open' : '') +
    (S.sheet ? ' sprite' : '') +
    (!S.sheet && S.curState === 'walk' && S.dir < 0 ? ' flip' : '') +
    (t >= 3 ? ' busy-3' : t === 2 ? ' busy-2' : '');
  if (cls !== lastBodyClass) {
    lastBodyClass = cls;
    document.body.className = cls;
  }

  if (prev !== S.curState) { restartSpriteLoop(); updateBubbleForState(); }

  sendHitRegions(); // 클릭 가능 영역 갱신 (변경 시에만 계산·전송)
}

// ---------- 말풍선 ----------
let bubbleTimer = null;
function showBubble(text, ms) {
  const b = $('#bubble');
  b.textContent = text;
  b.classList.add('show');
  clearTimeout(bubbleTimer);
  if (ms) bubbleTimer = setTimeout(() => b.classList.remove('show'), ms);
}
function hideBubble() { clearTimeout(bubbleTimer); $('#bubble').classList.remove('show'); }

function updateBubbleForState() {
  if (Date.now() < S.celebrateUntil) {
    showBubble('오늘 목표 전부 달성! 최고예요 🎉', 0);
  } else if (S.curState === 'meeting') {
    const m = currentMeeting();
    showBubble(`회의 시간이에요! ${m ? m.title : ''} 🤝`, 8000); // 상태 진입 시 한 번
  } else {
    hideBubble();
  }
}

// ---------- 마우스: 클릭 통과 제어 ----------
// 클릭 가능 영역(펫·패널)의 창 좌표를 메인에 보내고,
// 메인이 커서 폴링으로 창의 클릭 통과를 전환한다. (forward 모드는 타 앱 드래그&드롭을 방해)
// 히트 영역의 입력(펫 위치·크기·패널 상태)이 안 변했으면 레이아웃 계산 자체를 생략
// — getBoundingClientRect를 매 틱 부르면 강제 레이아웃이 상시 돈다.
// 패널 높이는 내용에 따라 변하므로 열려 있는 동안만 시그니처에 포함해 감지한다.
let lastHitKey = '';
function sendHitRegions() {
  const key = S.petX + '|' + S.petY + '|' + S.scale + '|' +
    (S.panelOpen ? 'p' + $('#panel').offsetHeight + '|' + $('#panel').style.left + '|' + $('#panel').style.bottom : '');
  if (key === lastHitKey) return;
  lastHitKey = key;
  const regions = [];
  const pad = 8;
  const p = $('#pet-wrap').getBoundingClientRect();
  regions.push({ x: p.x - pad, y: p.y - pad, w: p.width + pad * 2, h: p.height + pad * 2 });
  if (S.panelOpen) {
    const b = $('#panel').getBoundingClientRect();
    regions.push({ x: b.x, y: b.y, w: b.width, h: b.height });
  }
  api.sendHitRegions(regions);
}

// ---------- 쓰담쓰담: 펫 위에서 마우스를 좌우로 문지르면 좋아한다 ----------
// 문지르는 동안엔 계속 이어진다 — 왕복할 때마다 반응 시간이 연장되고 하트가 나오고,
// 오래 쓰다듬으면 몇 초에 한 번씩 새 문구가 나온다.
const PAT_LINES = [
  '헤헤, 간지러워요 😊', '쓰담쓰담 최고예요 💜', '기분 좋아요~', '한 번만 더요!',
  '녹아내릴 것 같아요 🫠', '오늘 최고의 순간이에요', '더 더!', '행복해요…'
];
const PAT_LINE_MS = 4000; // 쓰다듬는 동안 문구 갱신 간격
let rubDir = 0, rubTurns = 0, rubLastX = 0, rubLastT = 0, lastHeartAt = 0;
let lastPatLineAt = 0, lastPatLineIdx = -1;

function patLine() {
  let i;
  do { i = Math.floor(Math.random() * PAT_LINES.length); } while (i === lastPatLineIdx);
  lastPatLineIdx = i;
  return PAT_LINES[i];
}

$('#pet-body').addEventListener('mousemove', e => {
  if (S.dragging) return;
  const now = Date.now();
  if (now - rubLastT > 600) { rubTurns = 0; rubDir = 0; } // 손길이 끊기면 처음부터
  rubLastT = now;
  const dx = e.clientX - rubLastX;
  rubLastX = e.clientX;
  if (Math.abs(dx) < 3) return;
  const dir = Math.sign(dx);
  if (dir === rubDir) return;
  if (rubDir !== 0) { // 방향이 꺾임 = 한 번 쓰다듬음
    rubTurns++;
    if (now < S.patUntil) {
      S.patUntil = now + 600; // 문지르는 동안 계속 연장 — 손을 멈추면 금방 끝나게 짧게
      if (now - lastHeartAt > 250) { lastHeartAt = now; spawnHearts(1); }
      if (now - lastPatLineAt > PAT_LINE_MS) { // 오래 쓰다듬으면 문구도 새로
        lastPatLineAt = now;
        showBubble(patLine(), 3000);
      }
    } else if (rubTurns >= 4) { // 좌우 두 번 왕복이면 쓰담쓰담 시작
      rubTurns = 0;
      startPat();
    }
  }
  rubDir = dir;
});

function startPat() {
  const now = Date.now();
  S.patUntil = now + 800;
  lastPatLineAt = now;
  behaviorTick(); // 상태 전환(말풍선 정리)을 먼저 — 그 뒤에 띄우는 말풍선이 살아남게
  spawnHearts(4);
  showBubble(patLine(), 3000);
}

const HEART_CHARS = ['💗', '💜', '💛'];
function spawnHearts(n) {
  const body = $('#pet-body');
  for (let i = 0; i < n; i++) {
    const h = document.createElement('span');
    h.className = 'heart';
    h.textContent = HEART_CHARS[Math.floor(Math.random() * HEART_CHARS.length)];
    h.style.left = rand(12, 76) + '%';
    h.style.animationDelay = (i * 0.16) + 's';
    body.appendChild(h);
    setTimeout(() => h.remove(), 1700 + i * 160);
  }
}

// ---------- 드래그 & 클릭 ----------
let dragMoved = false, dragOffX = 0, dragOffY = 0;
$('#pet-body').addEventListener('mousedown', e => {
  S.dragging = true; dragMoved = false;
  dragOffX = e.clientX - S.petX;
  dragOffY = (window.innerHeight - e.clientY) - S.petY;
  api.setInteractive(true); // 드래그 중 커서가 영역을 벗어나도 이벤트 유지
  e.preventDefault();
});
let lastDragSend = 0;
document.addEventListener('mousemove', e => {
  if (!S.dragging) return;
  const nx = clampPetX(e.clientX - dragOffX);
  const ny = clampPetY((window.innerHeight - e.clientY) - dragOffY);
  if (Math.abs(nx - S.petX) > 4 || Math.abs(ny - S.petY) > 4) dragMoved = true;
  S.petX = nx; S.petY = ny;
  // 위치는 즉시 반영 — behaviorTick(100ms)에 맡기면 드래그가 10fps로 뚝뚝 끊긴다
  const wrap = $('#pet-wrap');
  wrap.style.left = nx + 'px';
  wrap.style.bottom = ny + 'px';
  lastWrapPos = nx + '|' + ny;
  // 다른 디스플레이로 넘어갔는지 메인에서 판정 (10Hz)
  if (Date.now() - lastDragSend > 100) {
    lastDragSend = Date.now();
    api.dragAt(e.clientX, e.clientY);
  }
});

// 디스플레이 점프: 새 작업영역 기준으로 펫·드래그 좌표 재보정
api.onDisplayJump(p => {
  // p.w/p.h를 넘기는 게 핵심 — 여기서 window.innerWidth를 쓰면 아직 이전 디스플레이 값이다
  S.petX = clampPetX(p.x - petW() / 2, p.w);
  S.petY = clampPetY(p.h - p.y - petH() / 2, p.h);
  dragOffX = p.x - S.petX;
  dragOffY = (p.h - p.y) - S.petY;
  behaviorTick();
});

// 창 크기가 바뀌면(디스플레이 전환·해상도 변경·도킹) 펫을 새 경계 안으로 끌어온다.
// config에는 저장하지 않는다 — 전환 중 resize가 연달아 터지는데 매번 파일 쓰기를
// 돌릴 이유가 없고, config는 사용자가 의도적으로 정한 위치만 기록하는 편이 일관된다.
window.addEventListener('resize', () => {
  S.petX = clampPetX(S.petX);
  S.petY = clampPetY(S.petY);
  behaviorTick();
});

// 트레이 "펫 데려오기" — 커서가 있는 화면의 가로 중앙·바닥으로.
// p.w를 넘기는 게 핵심: 창이 방금 옮겨졌으면 window.innerWidth는 아직 이전 값이다.
api.onRecenter(async p => {
  S.petX = clampPetX(Math.round((p.w - petW()) / 2), p.w);
  S.petY = PET_FLOOR;
  S.cfg = await api.setConfig({ petX: S.petX, petY: S.petY }); // 데려온 위치를 기억
  behaviorTick();                          // 상태 전환이 말풍선을 정리하므로 먼저
  showBubble('여기 있어요! 👋', 3000);
});

document.addEventListener('mouseup', async () => {
  if (!S.dragging) return;
  S.dragging = false;
  api.setInteractive(false);
  if (!dragMoved) onPetClick();
  else S.cfg = await api.setConfig({ petX: S.petX, petY: S.petY }); // 놓은 위치 기억
});

function onPetClick() {
  if (Date.now() < S.celebrateUntil) { S.celebrateUntil = 0; hideBubble(); return; }
  // 펫 mousedown의 preventDefault가 포커스 이동(blur)을 막으므로, 편집 중이던
  // 입력(목표·이름 변경 등)을 여기서 강제로 커밋 — 안 하면 마지막 입력이 유실된다
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  S.panelOpen = !S.panelOpen;
  if (S.panelOpen) api.refreshCalendar(); // 캐시 먼저 그리고, 조회가 끝나면 push로 갱신됨
  panelOpenChanged(); // panel.js
  behaviorTick();
  if (!S.panelOpen && Math.random() < 0.4) showBubble('😊', 1500); // 쓰다듬기 반응
}
