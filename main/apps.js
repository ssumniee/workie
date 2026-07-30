// 실행 중인 앱 목록(CPU 순, 사용자 상호작용 앱만) + 포커스 전환 + 시스템 부하
const { app } = require('electron');
const { execFile } = require('child_process');
const path = require('path');
const os = require('os');

const fs = require('fs');
const iconCache = new Map();

function exec(cmd, args) {
  return new Promise(res => execFile(cmd, args, { timeout: 4000 }, (e, out) => res(e ? null : out)));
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

// GUI 앱 이름 목록 — Siri, 각종 Agent/데몬 등 background-only 프로세스 제외
function visibleAppNames() {
  return new Promise(resolve => {
    execFile('osascript',
      ['-e', 'tell application "System Events" to get name of every application process whose background only is false'],
      { timeout: 3000 },
      (err, stdout) => resolve(err ? null : new Set(stdout.trim().split(',').map(s => s.trim()))));
  });
}

function psApps() {
  return new Promise(resolve => {
    execFile('ps', ['-Ao', 'pcpu=,comm='], (err, stdout) => {
      if (err) return resolve(new Map());
      const agg = new Map(); // name -> { cpu, bundle }
      for (const line of stdout.split('\n')) {
        const m = line.match(/^\s*([\d.]+)\s+(.+?\.app)\//); // 첫 .app 기준 → 헬퍼는 부모 앱으로 합산
        if (!m) continue;
        const bundle = m[2];
        const name = path.basename(bundle, '.app');
        if (name === 'Electron' || name === 'work-pet') continue;
        const cur = agg.get(name) || { cpu: 0, bundle };
        cur.cpu += parseFloat(m[1]);
        agg.set(name, cur);
      }
      resolve(agg);
    });
  });
}

async function listApps() {
  const [agg, visible] = await Promise.all([psApps(), visibleAppNames()]);
  let entries = [...agg.entries()];
  if (visible) {
    entries = entries.filter(([name]) => visible.has(name));
  } else {
    // 권한 등으로 조회 실패 시 근사 필터
    entries = entries.filter(([name, v]) =>
      !v.bundle.startsWith('/System/') && !v.bundle.startsWith('/usr/') &&
      !/(Helper|Agent|Renderer|Daemon)/i.test(name));
  }
  const top = entries
    .map(([name, v]) => ({ name, cpu: Math.round(v.cpu * 10) / 10, bundle: v.bundle }))
    .sort((a, b) => b.cpu - a.cpu)
    .slice(0, 6);
  return Promise.all(top.map(async a => ({
    name: a.name, cpu: a.cpu, icon: await appIcon(a.name, a.bundle)
  })));
}

function focusApp(name) {
  const safe = String(name).replace(/["\\]/g, '');
  execFile('osascript', ['-e', `tell application "${safe}" to activate`], () => { });
}

// 시스템 전체 부하 (0~1, 코어당 loadavg) — 펫의 "열일 강도" 동기화용
function systemLoad() {
  return Math.min(1, os.loadavg()[0] / os.cpus().length);
}

module.exports = { listApps, focusApp, systemLoad };
