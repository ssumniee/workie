// 설정 저장 (userData/config.json)
const { app } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

const DEFAULT_ROOTS = [
  path.join(os.homedir(), '.claude', 'projects'),
  path.join(os.homedir(), '.codex', 'sessions')
];

const configPath = () => path.join(app.getPath('userData'), 'config.json');

// 앱 이름 변경(work-pet → workie)으로 설정 폴더가 바뀌어도 기존 설정을 이어받는다
let migrated = false;
function migrateOldConfig() {
  if (migrated) return;
  migrated = true;
  try {
    const cur = configPath();
    if (fs.existsSync(cur)) return;
    const old = path.join(app.getPath('userData'), '..', 'work-pet', 'config.json');
    if (fs.existsSync(old)) {
      fs.mkdirSync(path.dirname(cur), { recursive: true });
      fs.copyFileSync(old, cur);
    }
  } catch { }
}

function readConfig() {
  migrateOldConfig();
  try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch { return {}; }
}

function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2));
  return next;
}

function getRoots() {
  const cfg = readConfig();
  return Array.isArray(cfg.roots) && cfg.roots.length ? cfg.roots : DEFAULT_ROOTS;
}

module.exports = { readConfig, writeConfig, getRoots, DEFAULT_ROOTS };
