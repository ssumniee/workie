// electron-builder afterPack: 앱 번들 ad-hoc 재서명
// 무서명(identity null) 빌드는 Electron 바이너리의 링커 서명(식별자 'Electron')만
// 남아 번들 id와 불일치 → macOS가 알림센터 등록을 거부해 네이티브 알림이 안 온다.
// ad-hoc('-')은 키체인 인증서를 쓰지 않으므로 중복 인증서 빌드 실패와도 무관.
const { execFileSync } = require('child_process');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
