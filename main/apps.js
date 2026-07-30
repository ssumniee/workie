// 바로가기 후보(실행 앱·개별 창·크롬 탭) 열거 + 타입별 포커스 전환 + 시스템 부하
const { app } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const os = require('os');

const fs = require('fs');
const iconCache = new Map();
const SEP = String.fromCharCode(31); // AppleScript 출력 필드 구분자 (unit separator)

function exec(cmd, args, timeout = 5000) {
  return new Promise(res => execFile(cmd, args, { timeout }, (e, out) => res(e ? null : out)));
}

function osa(script, timeout = 5000) {
  return exec('osascript', ['-e', script], timeout);
}

function esc(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

// 폴백: 번들의 .icns를 sips로 png 변환 (캐시)
async function icnsIcon(name, bundlePath) {
  try {
    const iconDir = path.join(app.getPath('userData'), 'icons');
    fs.mkdirSync(iconDir, { recursive: true });
    const out = path.join(iconDir, name.replace(/[^\w.-]/g, '_') + '.png');
    if (!fs.existsSync(out)) {
      let iconFile = await exec('defaults', ['read', path.join(bundlePath, 'Contents', 'Info'), 'CFBundleIconFile']);
      iconFile = (iconFile || '').trim();
      if (!iconFile) return null;
      if (!iconFile.endsWith('.icns')) iconFile += '.icns';
      const icns = path.join(bundlePath, 'Contents', 'Resources', iconFile);
      if (!fs.existsSync(icns)) return null;
      await exec('sips', ['-z', '64', '64', '-s', 'format', 'png', icns, '--out', out]);
      if (!fs.existsSync(out)) return null;
    }
    return 'data:image/png;base64,' + fs.readFileSync(out).toString('base64');
  } catch { return null; }
}

async function appIcon(name, bundlePath) {
  if (iconCache.has(name)) return iconCache.get(name);
  let url = null;
  try {
    const img = await app.getFileIcon(bundlePath, { size: 'normal' });
    if (!img.isEmpty()) url = img.resize({ width: 40, height: 40 }).toDataURL();
  } catch { }
  if (!url) url = await icnsIcon(name, bundlePath);
  iconCache.set(name, url);
  return url;
}

// 앱 이름 → 번들 경로 (아이콘 조회용)
function bundlePaths() {
  return new Promise(resolve => {
    execFile('ps', ['-Ao', 'comm='], (err, stdout) => {
      if (err) return resolve(new Map());
      const map = new Map();
      for (const line of stdout.split('\n')) {
        const m = line.match(/^\s*(.+?\.app)\//);
        if (!m) continue;
        const name = path.basename(m[1], '.app');
        if (!map.has(name)) map.set(name, m[1]);
      }
      resolve(map);
    });
  });
}

// GUI 앱 이름 목록 — background-only 프로세스 제외
async function visibleAppNames() {
  const out = await osa('tell application "System Events" to get name of every application process whose background only is false', 3000);
  return out ? out.trim().split(',').map(s => s.trim()) : null;
}

// 열려 있는 창 목록: "앱이름<SEP>창제목" 줄 단위 (손쉬운 사용 권한 필요)
async function listWindows() {
  const out = await osa(`
    set d to character id 31
    set acc to ""
    tell application "System Events"
      repeat with p in (application processes whose background only is false)
        set pn to name of p
        try
          repeat with w in windows of p
            set wn to name of w
            if wn is not missing value and wn is not "" then
              set acc to acc & pn & d & wn & linefeed
            end if
          end repeat
        end try
      end repeat
    end tell
    return acc`, 8000);
  if (out === null) return null; // 권한 없음 등
  return out.split('\n').map(l => l.split(SEP)).filter(f => f.length === 2)
    .map(([appName, title]) => ({ app: appName.trim(), title: title.trim() }))
    .filter(w => w.app && w.title && w.app !== 'Electron' && w.app !== 'work-pet');
}

// 크롬 탭 목록: "창제목<SEP>URL" (크롬이 실행 중일 때만)
async function listChromeTabs() {
  const out = await osa(`
    if application "Google Chrome" is not running then return ""
    set d to character id 31
    set acc to ""
    tell application "Google Chrome"
      repeat with w in windows
        repeat with t in tabs of w
          set acc to acc & (title of t) & d & (URL of t) & linefeed
        end repeat
      end repeat
    end tell
    return acc`, 8000);
  if (!out) return [];
  return out.split('\n').map(l => l.split(SEP)).filter(f => f.length === 2)
    .map(([title, url]) => ({ title: title.trim(), url: url.trim() }))
    .filter(t => t.url && t.url !== 'chrome://newtab/');
}

// 등록 피커용: 실행 앱 / 개별 창 / 크롬 탭 후보를 한 번에
async function listTargets() {
  const [names, windows, tabs, bundles] = await Promise.all([
    visibleAppNames(), listWindows(), listChromeTabs(), bundlePaths()
  ]);
  const apps = await Promise.all((names || [])
    .filter(n => n !== 'Electron' && n !== 'work-pet')
    .map(async n => ({ name: n, icon: bundles.has(n) ? await appIcon(n, bundles.get(n)) : null })));
  const iconOf = name => apps.find(a => a.name === name)?.icon || null;
  return {
    apps,
    windows: (windows || []).map(w => ({ ...w, icon: iconOf(w.app) })),
    windowsDenied: windows === null, // 손쉬운 사용 권한 없음
    tabs: (tabs || []).map(t => ({ ...t, icon: iconOf('Google Chrome') }))
  };
}

// ---------- 포커스 전환 ----------

// 프로세스명 기준 활성화 (System Events 이름과 앱 이름이 다른 경우 대비 폴백 포함)
function focusApp(name) {
  const n = esc(name);
  return osa(`
    try
      tell application "System Events" to set frontmost of process "${n}" to true
    on error
      tell application "${n}" to activate
    end try`);
}

// 특정 창: 제목 정확일치 → 부분일치 → 앱만 활성화
async function focusWindow(appName, title) {
  const a = esc(appName), t = esc(title);
  await osa(`
    tell application "System Events"
      tell process "${a}"
        set frontmost to true
        try
          perform action "AXRaise" of (first window whose name is "${t}")
        on error
          try
            perform action "AXRaise" of (first window whose name contains "${t}")
          end try
        end try
      end tell
    end tell`);
}

// 크롬 탭: URL 정확일치 → 제목 부분일치 → 새 탭으로 열기
async function focusChromeTab(url, title) {
  const u = esc(url), t = esc(title || '');
  await osa(`
    tell application "Google Chrome"
      activate
      repeat with w in windows
        set i to 0
        repeat with tb in tabs of w
          set i to i + 1
          if URL of tb is "${u}" then
            set active tab index of w to i
            set index of w to 1
            return "ok"
          end if
        end repeat
      end repeat
      repeat with w in windows
        set i to 0
        repeat with tb in tabs of w
          set i to i + 1
          if "${t}" is not "" and title of tb contains "${t}" then
            set active tab index of w to i
            set index of w to 1
            return "ok"
          end if
        end repeat
      end repeat
      open location "${u}"
    end tell`, 8000);
}

// 등록된 바로가기 포커스: { type: 'app'|'window'|'tab', app?, title?, url? }
function focusTarget(fav) {
  if (!fav || typeof fav !== 'object') return;
  if (fav.type === 'tab') return focusChromeTab(fav.url, fav.title);
  if (fav.type === 'window') return focusWindow(fav.app, fav.title);
  return focusApp(fav.app || fav.name);
}

// 시스템 전체 부하 (0~1, 코어당 loadavg) — 펫의 "열일 강도" 동기화용
function systemLoad() {
  return Math.min(1, os.loadavg()[0] / os.cpus().length);
}

module.exports = { listTargets, focusTarget, systemLoad };
