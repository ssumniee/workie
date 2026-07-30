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

function readConfig() {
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
