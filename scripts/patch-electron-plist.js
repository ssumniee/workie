// 개발용 Electron.app에 캘린더 usage description 주입 (postinstall)
// macOS 14+에서는 책임 프로세스의 Info.plist에 이 키가 없으면 EventKit 권한
// 프롬프트가 조용히 무시된다. 패키징 빌드는 package.json의 build.mac.extendInfo가
// 같은 역할을 하고, 이 스크립트는 `npm start`(dev)용이다.
// Info.plist는 코드 서명에 봉인되어 있어 수정 후 ad-hoc 재서명까지 해야 실행된다.
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');

if (process.platform !== 'darwin') process.exit(0);

const app = path.join(__dirname, '..', 'node_modules', 'electron', 'dist', 'Electron.app');
const plist = path.join(app, 'Contents', 'Info.plist');
if (!fs.existsSync(plist)) process.exit(0); // electron 바이너리 미설치 (postinstall 순서 등)

const DESC = 'Workie가 오늘 일정을 표시하고 회의 시작 전에 알려주기 위해 캘린더를 읽습니다.';
const KEYS = ['NSCalendarsUsageDescription', 'NSCalendarsFullAccessUsageDescription'];
// 네이티브 알림이 'Electron' 이름으로 나가지 않게 dev 번들 이름도 교체
// (번들 id는 그대로 둔다 — 바꾸면 이미 허가한 캘린더 권한이 초기화됨)
const NAMES = { CFBundleName: 'Workie', CFBundleDisplayName: 'Workie' };

try {
  let changed = false;
  for (const key of KEYS) {
    try {
      execFileSync('plutil', ['-extract', key, 'raw', plist], { stdio: 'pipe' });
    } catch {
      execFileSync('plutil', ['-insert', key, '-string', DESC, plist]);
      changed = true;
    }
  }
  for (const [key, val] of Object.entries(NAMES)) {
    let cur = null;
    try { cur = execFileSync('plutil', ['-extract', key, 'raw', plist], { stdio: 'pipe' }).toString().trim(); } catch { }
    if (cur !== val) {
      execFileSync('plutil', ['-replace', key, '-string', val, plist]);
      changed = true;
    }
  }
  if (changed) execFileSync('codesign', ['--force', '--sign', '-', app], { stdio: 'pipe' });
} catch (e) {
  console.warn('[workie] Electron plist 패치 실패 (dev 캘린더 권한 프롬프트가 안 뜰 수 있음):', e.message);
}
