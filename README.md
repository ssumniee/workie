# Work Pet 🐾 v2

화면 위에 항상 떠 있는 고양이 펫. **연동된 AI 에이전트가 얼마나 열심히 일하고 있는지**를 보여주고,
답변이 도착하면 알려줍니다.

## 펫의 상태

| 상태 | 조건 | 모습 |
|---|---|---|
| 😴 잠자기 | 활성 세션 없음 | 눈 감고 zZ |
| 💻 일하는 중 | 세션 1개 이상 활성 | 노트북 타이핑, 세션 수만큼 더 분주 + 개수 배지 |
| 🔔 답변 도착 | 세션의 로그 갱신이 멈춤 | 점프 + macOS 알림, 클릭하면 확인 |

펫 클릭 → 현황판: 진행 중인 세션(경과 시간), 최근 완료 내역, 감시 폴더 관리.

## 세션 감지 원리 (툴 독립적)

"세션 = 감시 폴더 아래에서 실시간으로 append되는 로그 파일 하나"로 일반화했습니다.
파일이 계속 갱신되면 **일하는 중**, 15초간 멈추면 **답변 도착**으로 판정합니다.
로그를 파일로 쓰는 툴이라면 무엇이든 폴더만 추가하면 감지됩니다.

기본 감시 폴더:

- `~/.claude/projects` — Claude Code (Orca 워크트리에서 돌린 것 포함)
- `~/.codex/sessions` — Codex CLI

현황판의 "감시 폴더"에서 다른 툴의 로그 폴더를 자유롭게 추가/삭제할 수 있습니다.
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
