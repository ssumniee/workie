// 일반화된 세션 트래커
// "세션" = 감시 폴더 아래에서 실시간으로 append되는 파일 하나.
// 어떤 AI 툴이든 로그를 파일로 쓰기만 하면 감지된다.
//   - 파일이 계속 갱신됨      → 일하는 중
//   - 갱신이 멈춤(IDLE_MS)    → 답변 도착(done 이벤트)
const fs = require('fs');
const path = require('path');
const os = require('os');
const { EventEmitter } = require('events');

const IDLE_MS = 15 * 1000;      // 이 시간 동안 변경 없으면 세션 종료로 판정
const MIN_WORK_MS = 4 * 1000;   // 이보다 짧은 활동은 노이즈로 무시
const PRUNE_MS = 12 * 60 * 60 * 1000;

// 툴별 라벨 규칙 (없으면 generic으로 처리)
const home = os.homedir();
const LABELERS = [
  {
    // Claude Code: ~/.claude/projects/-Users-me-my-project/<uuid>.jsonl
    // 폴더명은 경로 인코딩(/·비ASCII → '-')이라 프리픽스를 벗기고 뭉개진 대시를 정리
    match: p => p.startsWith(path.join(home, '.claude', 'projects')),
    label: (root, rel) => {
      const dir = rel.split(path.sep)[0] || rel;
      const name = dir
        .replace(/^-Users-[^-]+-/, '')
        .replace(/^orca-workspaces-/, '') // Orca 워크트리 경로
        .replace(/-{2,}/g, '-')
        .replace(/^-+|-+$/g, '');
      return 'Claude · ' + name;
    }
  },
  {
    // Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl
    match: p => p.startsWith(path.join(home, '.codex')),
    label: (root, rel) => 'Codex · ' + path.basename(rel, path.extname(rel)).replace(/^rollout-/, '').slice(0, 24)
  }
];

function makeLabel(root, rel) {
  const full = path.join(root, rel);
  for (const l of LABELERS) if (l.match(full)) return l.label(root, rel);
  const parts = rel.split(path.sep);
  const base = path.basename(rel, path.extname(rel));
  return parts.length > 1 ? `${parts[0]} · ${base}` : base;
}

class SessionTracker extends EventEmitter {
  constructor() {
    super();
    this.sessions = new Map(); // filePath -> session
    this.recent = [];          // 최근 완료 목록
    this.watchers = new Map(); // root -> fs.FSWatcher
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.tick(), 2000);
  }

  setRoots(roots) {
    const expand = p => p.replace(/^~(?=\/|$)/, home);
    const wanted = new Set(roots.map(expand));
    for (const [root, w] of this.watchers) {
      if (!wanted.has(root)) { w.close(); this.watchers.delete(root); }
    }
    for (const root of wanted) {
      if (this.watchers.has(root)) continue;
      if (!fs.existsSync(root)) continue;
      try {
        const w = fs.watch(root, { recursive: true }, (_ev, filename) => {
          if (filename) this.onFsEvent(root, filename.toString());
        });
        w.on('error', () => this.watchers.delete(root));
        this.watchers.set(root, w);
      } catch { /* 권한 등으로 실패한 폴더는 건너뜀 */ }
    }
    this.emit('update');
  }

  watchedRoots() { return [...this.watchers.keys()]; }

  onFsEvent(root, rel) {
    const base = path.basename(rel);
    if (base.startsWith('.')) return;
    const full = path.join(root, rel);
    const now = Date.now();

    // 이미 아는 세션은 stat 없이 갱신 — 활발한 세션은 append마다 이벤트가 오므로
    // 매번 stat하면 그게 곧 상시 부하가 된다
    const s = this.sessions.get(full);
    if (s) {
      s.lastActivity = now;
      if (!s.active) { s.active = true; s.startedAt = now; this.emit('update'); }
      return;
    }

    let st;
    try { st = fs.statSync(full); } catch { return; }
    if (!st.isFile()) return;
    this.sessions.set(full, { key: full, label: makeLabel(root, rel), startedAt: now, lastActivity: now, active: true });
    this.emit('update');
  }

  tick() {
    const now = Date.now();
    let changed = false;
    for (const s of this.sessions.values()) {
      if (s.active && now - s.lastActivity > IDLE_MS) {
        s.active = false;
        changed = true;
        if (s.lastActivity - s.startedAt >= MIN_WORK_MS) {
          const done = { label: s.label, at: now, durationMs: s.lastActivity - s.startedAt };
          this.recent.unshift(done);
          this.recent = this.recent.slice(0, 10);
          this.emit('done', done);
        }
      }
      if (!s.active && now - s.lastActivity > PRUNE_MS) {
        this.sessions.delete(s.key);
        changed = true;
      }
    }
    if (changed) this.emit('update');
  }

  snapshot() {
    const active = [...this.sessions.values()]
      .filter(s => s.active)
      .map(s => ({ label: s.label, startedAt: s.startedAt }))
      .sort((a, b) => a.startedAt - b.startedAt);
    return { active, recent: this.recent, roots: this.watchedRoots() };
  }

  dispose() {
    clearInterval(this.timer);
    for (const w of this.watchers.values()) w.close();
  }
}

module.exports = { SessionTracker };
