# Work Pet 🐾

일하는 사람의 하루를 나타내는 데스크톱 펫. 화면 위를 자유롭게 산책하고,
AI 세션·시스템 부하·하루 목표에 반응하며, 답변이 도착하면 알려줍니다.

## 펫의 상태

| 상태 | 조건 | 모습 |
|---|---|---|
| 🚶 산책/빈둥 | 한가할 때 | 좌우 산책, 하품, 랜덤 말풍선 |
| 😴 낮잠 | 밤(22~6시) 또는 가끔 | 눈 감고 zZ |
| 💻 일하는 중 | AI 세션 활성, 시스템 부하 높음, 또는 사용자가 키보드·마우스를 활발히 쓰는 중 | 노트북 타이핑, 강도만큼 분주 + 배지 |
| 🔔 답변 도착 | 세션 로그 갱신이 멈춤 | 신나는 점프 + 네이티브 알림(펫 아이콘) |
| 🎉 목표 달성 | 오늘 목표 전부 완료 | 축하 점프 + 알림 |

펫 클릭 → 패널: 오늘의 목표(추가 가능), 바로가기(등록한 앱·창·크롬 탭으로 한 번에 이동),
진행 중인 세션, 최근 완료. ⚙️ 설정에서 펫 선택/크기, 감시 폴더 관리.

### 바로가기

"+ 앱·창·크롬 탭 등록"을 누르면 지금 열려 있는 크롬 탭 / 개별 창 / 실행 중인 앱
목록이 뜨고, 고르면 등록됩니다. 등록된 항목을 클릭하면 해당 탭·창으로 바로 포커스가
이동합니다. 크롬 탭은 URL 기준(제목 폴백, 없으면 새 탭으로 열기), 창은 제목
기준(정확일치 → 부분일치)으로 찾습니다.

개별 창 목록·창 단위 포커스에는 macOS **손쉬운 사용** 권한이 필요합니다
(시스템 설정 → 개인정보 보호 및 보안 → 손쉬운 사용에서 허용). 크롬 탭은
최초 사용 시 뜨는 자동화(Automation) 권한만 허용하면 됩니다.

## 배포 (친구에게 나눠주기)

```bash
npm install        # 처음 한 번
npm run dist       # dist/ 아래에 dmg 생성 (Apple Silicon + Intel)
```

- 결과물: `dist/Work Pet-<버전>-arm64.dmg` (Apple Silicon), `dist/Work Pet-<버전>.dmg` (Intel)
- 서명/공증 없이 배포하면 받은 쪽에서 처음 열 때 Gatekeeper 경고가 떠요.
  **우클릭 → 열기**로 실행하거나, 터미널에서
  `xattr -cr "/Applications/Work Pet.app"` 후 열면 됩니다.
- 경고 없이 배포하려면 Apple Developer Program(연 $99) 가입 후
  코드 서명 + 공증(notarize)이 필요해요.

## 프로젝트 구조

```
main/            # Electron 메인 프로세스
  main.js        #   창/트레이/IPC 배선
  config.js      #   설정 저장
  sessions.js    #   AI 세션 트래커 (파일 감시)
  pets.js        #   Codex 호환 펫 스캔
  apps.js        #   실행 앱 목록·포커스·시스템 부하
preload.js       # 렌더러 ↔ 메인 브리지
renderer/
  index.html     # 마크업
  styles.css     # 스타일
  js/state.js    #   공유 상태·헬퍼
  js/pet.js      #   스프라이트·행동 머신·드래그
  js/panel.js    #   패널 UI
  js/boot.js     #   초기화·이벤트 배선
```

## 세션 감지 원리 (툴 독립적)

"세션 = 감시 폴더 아래에서 실시간으로 append되는 로그 파일 하나"로 일반화했습니다.
파일이 계속 갱신되면 **일하는 중**, 15초간 멈추면 **답변 도착**으로 판정합니다.
로그를 파일로 쓰는 툴이라면 무엇이든 폴더만 추가하면 감지됩니다.

기본 감시 폴더:

- `~/.claude/projects` — Claude Code (Orca 워크트리에서 돌린 것 포함)
- `~/.codex/sessions` — Codex CLI

설정의 "AI 세션 감지"에서 다른 툴의 로그 폴더를 자유롭게 추가/삭제할 수 있고,
답변 도착 알림도 같은 곳에서 켜고 끕니다.
Claude Code / Codex 로그는 프로젝트명이 보이도록 라벨을 자동으로 정리합니다.

## Codex 커뮤니티 펫 사용하기

Codex 펫 표준 포맷(`pet.json` + `spritesheet.webp`, 1536×1872 아틀라스, 8열×9행)을 그대로 지원합니다.

- `~/.codex/pets/<이름>/` — Codex `/hatch`로 만들었거나 갤러리에서 설치한 펫이 자동으로 목록에 나타남
- 앱 전용 폴더 — 현황판의 **펫 폴더 열기**로 열고, 받은 펫 폴더(압축 해제)를 넣기

펫 받을 곳: [Petdex](https://petdex.crafter.run), [codexpets.net](https://codexpets.net), [codex-pet.org](https://codex-pet.org) 등.
`.codex-pet.zip`은 압축을 풀어 `pet.json`과 `spritesheet.webp`가 폴더 바로 아래 오도록 넣으면 됩니다.

상태 매핑: 잠자기 → `idle`, 일하는 중 → `running`(작업 몰두 행, 세션 많을수록 빠르게 재생), 답변 도착 → `jumping`.
펫 선택은 현황판의 "펫 선택"에서 하고, 내장 고양이로 언제든 되돌릴 수 있습니다.

## 실행

```bash
cd ~/ssumniee/work-pet
npm install && npm start
```

Node.js 22.12+ 필요. 화면 오른쪽 아래에 펫이 나타납니다.

패키지 매니저는 npm으로 고정했습니다(package-lock.json). electron의 postinstall 바이너리 다운로드가
pnpm(v10+)·bun에서는 스크립트 승인 설정이 따로 필요한 반면 npm은 설정 없이 동작하고,
의존성이 1개뿐이라 다른 매니저의 속도·디스크 이점이 의미가 없기 때문입니다.

## 조작

- 펫 드래그: 위치 이동 (펫 주변 빈 공간)
- 펫 클릭: 알림 확인 / 현황판 열기·닫기
- 메뉴바 🐾: 보이기/숨기기, 종료

## 앱으로 패키징 (선택)

```bash
npm install --save-dev electron-builder
npx electron-builder --mac
```
