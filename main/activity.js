// 사용자 활동 감지 — Electron powerMonitor의 시스템 유휴 시간으로
// "지금 어떤 앱에서든 열심히 일하는 중"을 판정한다. (in-process, 부하 거의 0)
const { powerMonitor } = require('electron');

const TICK_MS = 5000;   // 5초마다 샘플
const WINDOW = 24;      // 최근 2분(24샘플) 기준
const hist = [];

// cb({ ratio, idle }) — ratio: 최근 2분 중 입력이 있던 비율(0~1)
// app ready 이후에 호출할 것 (powerMonitor 요구사항)
function startActivityWatch(cb) {
  setInterval(() => {
    const idle = powerMonitor.getSystemIdleTime(); // 초 단위
    hist.push(idle < TICK_MS / 1000);
    if (hist.length > WINDOW) hist.shift();
    const ratio = hist.filter(Boolean).length / hist.length;
    cb({ ratio, idle });
  }, TICK_MS);
}

module.exports = { startActivityWatch };
