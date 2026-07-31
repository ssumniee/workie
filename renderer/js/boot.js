// 초기화 + 메인 프로세스 이벤트 배선 + 주기 작업

// ---------- 세션 이벤트 ----------
let prevActive = new Set();
api.onSessions(s => {
  const before = prevActive;
  S.snap = s;
  prevActive = new Set(s.active.map(a => a.label));
  for (const a of s.active) {
    if (!before.has(a.label) && Date.now() > S.alertUntil) {
      showBubble(`${a.label} 작업 시작!`, 5000);
      break;
    }
  }
  updateBubbleForState();
});

// 답변 도착: 토스트 + 네이티브 알림(가능한 경우) + 잠깐 신나는 점프
api.onDone(done => {
  showToast(`🔔 ${done.label} 답변 도착 · ${fmtDur(done.durationMs)} 작업`);
  S.alertUntil = Date.now() + 10 * 1000;
  behaviorTick();
});

// 시스템 부하 → 열일 강도
api.onCpu(load => { S.cpuLoad = load; });
api.onActivity(({ ratio }) => { S.activity = ratio; });

// ---------- 말풍선 주기 작업 ----------
const CUTE_LINES = [
  '오늘도 화이팅이에요!', '물 한 잔 마셨어요?', '기지개 한번 켜요~',
  '저는 늘 여기 있어요 🐾', '집중하는 모습 멋져요', '어깨 펴기!'
];
setInterval(() => {
  if ((S.curState === 'idle' || S.curState === 'walk') &&
    !$('#bubble').classList.contains('show') && Math.random() < 0.5) {
    showBubble(CUTE_LINES[Math.floor(Math.random() * CUTE_LINES.length)], 6000);
  }
}, 4 * 60 * 1000);

let lastPart = null;
setInterval(() => {
  const h = new Date().getHours();
  const part = h >= 6 && h < 11 ? 'morning' : h >= 12 && h < 14 ? 'lunch' : h >= 18 && h < 22 ? 'evening' : null;
  if (part && part !== lastPart) {
    lastPart = part;
    showBubble({
      morning: '좋은 아침이에요! 오늘 목표를 정해볼까요? ☀️',
      lunch: '점심시간이에요, 맛있게 드세요 🍚',
      evening: '오늘 하루도 수고했어요 🌙'
    }[part], 10000);
  }
}, 60 * 1000);

// 목표 달성도 넛지 (일과 시간, 45분마다)
let lastNudge = 0;
setInterval(() => {
  const h = new Date().getHours();
  const { done, total } = goalProgress();
  if (h >= 9 && h < 19 && total > 0 && done < total && Date.now() - lastNudge > 45 * 60 * 1000) {
    lastNudge = Date.now();
    showBubble(`오늘 목표 ${done}/${total} 진행 중이에요. 조금만 더!`, 10000);
  }
}, 60 * 1000);

// ---------- init ----------
(async function init() {
  S.cfg = await api.getConfig();
  $('#notify').checked = S.cfg.notify !== false;
  $('#swap-run').checked = !!S.cfg.swapRun;
  $('#track-activity').checked = S.cfg.trackActivity !== false;
  const scale = S.cfg.petScale || 1;
  $('#pet-scale').value = scale;
  $('#pet-scale-val').textContent = scale.toFixed(1) + '×';
  applyScale();

  S.snap = await api.getSessions();
  prevActive = new Set(S.snap.active.map(a => a.label));

  ensureGoals();
  renderGoals();

  await refreshPets();
  const saved = S.cfg.petId && S.pets.find(p => p.id === S.cfg.petId);
  if (saved) await selectPet(saved);
  else { extractAccent(); updatePetIcon(); }

  S.petX = S.cfg.petX ?? Math.min(Math.max(8, window.innerWidth * 0.7), window.innerWidth - petW() - 8);
  S.petY = S.cfg.petY ?? 6;

  setInterval(behaviorTick, 100);
  setInterval(ensureGoals, 60 * 1000);
})();
