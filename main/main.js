const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, Notification, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { readConfig, writeConfig, getRoots } = require('./config');
const { SessionTracker } = require('./sessions');
const { petsDirs, scanPets, petData } = require('./pets');
const { listTargets, focusTarget, systemLoad } = require('./apps');
const { startActivityWatch } = require('./activity');
const { authStatus, listCalendars, todayEvents } = require('./calendar');

let win = null;
let tray = null;
let tracker = null;

// ---------- 알림 (아이콘 = 현재 펫) ----------
// 종류별로 켜고 끈다: done 답변 도착 · cal 일정 임박. 매핑에 없는 종류(미리보기 'test')는 항상 표시.
const NOTIFY_KEYS = { done: 'notifyDone', cal: 'notifyCal' };

function notify(type, title, body) {
  if (readConfig()[NOTIFY_KEYS[type]] === false) return;
  const opts = { title, body };
  const dataUrl = readConfig().petIcon;
  if (dataUrl) {
    try { opts.icon = nativeImage.createFromDataURL(dataUrl); } catch { }
  }
  const n = new Notification(opts);
  n.on('click', () => {
    // 알림 클릭은 막을 수 없이 이 앱을 활성화(포커스 강탈)한다. 보여줄 창이
    // 없으니 즉시 숨겨 이전 앱으로 포커스를 돌려주고, 오버레이는 포커스 없이 복구.
    app.hide();
    setTimeout(() => { if (win && !win.isDestroyed()) win.showInactive(); }, 80);
  });
  n.show();
}

// ---------- 창 / 트레이 ----------
// 작업 영역 전체를 덮는 투명 클릭 통과 레이어 — 펫을 화면 어디로든 옮길 수 있다
// 드래그로 다른 디스플레이에 진입하면 레이어가 그 디스플레이로 점프한다
let currentDisplayId = null;

function moveToDisplay(disp, cursorAbs) {
  const wa = disp.workArea;
  win.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
  currentDisplayId = disp.id;
  writeConfig({ displayId: disp.id });
  if (cursorAbs) {
    win.webContents.send('display:jumped', {
      x: cursorAbs.x - wa.x, y: cursorAbs.y - wa.y, w: wa.width, h: wa.height
    });
  }
}

// 디스플레이 구성이 바뀌어도 창이 실재하는 작업영역을 정확히 덮게 유지한다.
// 창이 사라진 좌표에 남으면 펫도 같이 사라진다.
// macOS는 모니터 연결·해제 도중 중간 상태를 여러 번 보고하므로 디바운스한다.
let ensureTimer = null;
function ensureOnScreen() {
  clearTimeout(ensureTimer);
  ensureTimer = setTimeout(() => {
    if (!win || win.isDestroyed()) return;
    const disp = screen.getAllDisplays().find(d => d.id === currentDisplayId)
      || screen.getPrimaryDisplay();   // 쓰던 디스플레이가 사라졌으면 주 디스플레이로
    const wa = disp.workArea;
    const b = win.getBounds();
    if (disp.id !== currentDisplayId ||
      b.x !== wa.x || b.y !== wa.y || b.width !== wa.width || b.height !== wa.height) {
      // cursorAbs를 넘기지 않는다 — display:jumped는 드래그 좌표 재보정용이라
      // 여기서 보내면 안 된다. setBounds가 유발하는 렌더러 resize가 펫을 클램프한다.
      moveToDisplay(disp);
    }
  }, 300);
}

function createWindow() {
  const saved = screen.getAllDisplays().find(d => d.id === readConfig().displayId);
  const disp = saved || screen.getPrimaryDisplay();
  currentDisplayId = disp.id;
  const wa = disp.workArea;
  win = new BrowserWindow({
    width: wa.width,
    height: wa.height,
    x: wa.x,
    y: wa.y,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 기본은 완전 클릭 통과. forward 모드는 macOS에서 다른 앱의 드래그&드롭을
  // 가로채는 문제가 있어 쓰지 않고, 커서 폴링(아래 hit:regions)으로 전환한다.
  win.setIgnoreMouseEvents(true);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

// ---------- 클릭 통과 제어: 커서가 펫/패널/토스트 영역 안일 때만 인터랙티브 ----------
let hitRegions = [];       // 렌더러가 보내주는 클릭 가능 영역(창 좌표)
let forceInteractive = false; // 드래그 중 강제 유지
let interactiveNow = false;

function pollCursor() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const b = win.getBounds();
  const p = screen.getCursorScreenPoint();
  const x = p.x - b.x;
  const y = p.y - b.y;
  const inside = forceInteractive ||
    hitRegions.some(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (inside !== interactiveNow) {
    interactiveNow = inside;
    win.setIgnoreMouseEvents(!inside);
  }
}

function createTray() {
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle('👾');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '👾 펫 데려오기', click: rescuePet },
    { type: 'separator' },
    { label: '펫 보이기/숨기기', click: () => (win.isVisible() ? win.hide() : win.show()) },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() }
  ]));
}

// 트레이에서 부르는 최후의 수단 — 커서가 있는 화면의 가로 중앙·바닥으로 펫을 데려온다
function rescuePet() {
  if (!win || win.isDestroyed()) return;
  const disp = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  moveToDisplay(disp);                       // 이미 그 화면이어도 안전 — bounds 재설정 + displayId 저장
  if (!win.isVisible()) win.showInactive();  // 트레이로 숨겨둔 걸 잊은 경우도 같이 구제
  const wa = disp.workArea;
  // 작업영역 크기를 실어 보낸다 — setBounds 직후 렌더러의 window.innerWidth는
  // 아직 이전 값이라, 렌더러가 자기 값으로 중앙을 계산하면 한 틱 어긋난다
  win.webContents.send('pet:recenter', { w: wa.width, h: wa.height });
}

// ---------- 세션 트래커 ----------
function startTracker() {
  tracker = new SessionTracker();
  tracker.setRoots(getRoots());
  const push = () => win && !win.isDestroyed() && win.webContents.send('sessions:update', tracker.snapshot());
  tracker.on('update', push);
  tracker.on('done', done => {
    notify('done', '답변 도착 🔔', `${done.label} — ${Math.round(done.durationMs / 1000)}초 작업 완료`);
    if (win && !win.isDestroyed()) win.webContents.send('sessions:done', done);
  });
}

// ---------- 캘린더 ----------
// 오늘 일정 + 권한 상태를 주기 조회해서 렌더러에 밀어준다.
// status: 0 미결정 · 2 거부 · 3 허용 (null = 아직 조회 전)
let calCache = { events: [], status: null };
let calFetching = false;

async function refreshCalendar() {
  if (calFetching) return;
  calFetching = true;
  try {
    const cfg = readConfig();
    const status = await authStatus();
    const ids = (cfg.calendars || []).map(c => c.id);
    calCache = (status === 3 && ids.length)
      ? { ...await todayEvents(ids), status }
      : { events: [], status };
  } finally { calFetching = false; }
  pushCalendar();
}

function pushCalendar() {
  if (win && !win.isDestroyed()) win.webContents.send('calendar:update', calCache);
}

// ---------- IPC ----------
ipcMain.handle('config:get', () => ({ ...readConfig(), roots: getRoots() }));
ipcMain.handle('config:set', (_e, patch) => {
  const next = writeConfig(patch);
  if (patch.roots) tracker.setRoots(getRoots());
  if ('calendars' in patch) refreshCalendar();
  return { ...next, roots: getRoots() };
});
ipcMain.handle('calendar:list', async () => {
  const r = await listCalendars();
  refreshCalendar(); // 권한 프롬프트가 여기서 뜨므로, 결과(status 변화)를 곧장 반영
  return r;
});
ipcMain.handle('calendar:get', () => calCache);
ipcMain.on('calendar:refresh', () => refreshCalendar()); // 패널 열 때 즉시 갱신용
ipcMain.handle('sessions:get', () => tracker.snapshot());
ipcMain.handle('pets:list', () => scanPets());
ipcMain.handle('pets:data', (_e, id) => petData(id));
ipcMain.handle('pets:open-dir', () => {
  const dir = petsDirs()[1];
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
ipcMain.handle('targets:list', () => listTargets());
ipcMain.on('targets:focus', (_e, fav) => focusTarget(fav));
ipcMain.on('hit:regions', (_e, regions) => { hitRegions = Array.isArray(regions) ? regions : []; });
ipcMain.on('mouse:interactive', (_e, interactive) => {
  // 펫 드래그 중에는 커서가 영역을 벗어나도 인터랙티브 유지
  forceInteractive = !!interactive;
  pollCursor();
});
ipcMain.on('notify', (_e, { type, title, body }) => notify(type, title, body));
ipcMain.on('drag:at', (_e, { x, y }) => {
  // 드래그 중 커서의 절대 좌표로 디스플레이 이탈 감지
  if (!win) return;
  const b = win.getBounds();
  const abs = { x: Math.round(b.x + x), y: Math.round(b.y + y) };
  const disp = screen.getDisplayNearestPoint(abs);
  if (disp.id !== currentDisplayId) moveToDisplay(disp, abs);
});
ipcMain.on('app:quit', () => app.quit());
// 로그인 시 자동 실행 (dev에선 Electron 바이너리가 등록되므로 패키징 앱에서 의미 있음)
ipcMain.handle('autostart:get', () => app.getLoginItemSettings().openAtLogin);
ipcMain.on('autostart:set', (_e, on) => app.setLoginItemSettings({ openAtLogin: !!on }));

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createWindow();
  createTray();
  startTracker();
  // 디스플레이 구성 변화 → 창 위치·크기 보정 (펫 실종 방지)
  screen.on('display-removed', ensureOnScreen);
  screen.on('display-added', ensureOnScreen);
  screen.on('display-metrics-changed', ensureOnScreen);
  win.webContents.on('did-finish-load', () =>
    win.webContents.send('sessions:update', tracker.snapshot()));
  // 시스템 부하 → 펫의 열일 강도 동기화 (5초마다)
  setInterval(() => {
    if (win && !win.isDestroyed()) win.webContents.send('cpu:update', systemLoad());
  }, 5000);
  // 사용자 입력 활동 → 어떤 앱을 쓰든 "일하는 중" 판정
  startActivityWatch(data => {
    if (win && !win.isDestroyed()) win.webContents.send('activity:update', data);
  });
  // 커서 폴링으로 클릭 통과 전환 (80ms)
  setInterval(pollCursor, 80);
  // 오늘 일정 — 시작 시 1회 + 5분마다 (자정 넘어가면 다음 날 일정으로 자연 갱신)
  // + 패널 열 때(calendar:refresh)와 잠자기에서 깨어날 때 즉시
  refreshCalendar();
  setInterval(refreshCalendar, 5 * 60 * 1000);
  require('electron').powerMonitor.on('resume', () => refreshCalendar());
});

app.on('window-all-closed', () => app.quit());
app.on('quit', () => tracker && tracker.dispose());
