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

// 답변 도착: 네이티브 알림(메인이 발송) + 잠깐 신나는 점프
api.onDone(() => {
  S.alertUntil = Date.now() + 10 * 1000;
  behaviorTick();
});

// 시스템 부하 → 열일 강도
api.onCpu(load => { S.cpuLoad = load; });
api.onActivity(({ ratio }) => { S.activity = ratio; });

// ---------- 캘린더 ----------
api.onCalendar(data => {
  S.cal = data;
  if (S.panelOpen) renderCal();
});

// 일정 임박 알림: 시작 10분 전에 한 번 (네이티브 알림 + 펫 점프·말풍선)
const calNotified = new Set();
setInterval(() => {
  const now = Date.now();
  for (const ev of S.cal.events) {
    if (ev.allDay) continue;
    const key = ev.title + '|' + ev.start;
    const lead = ev.start - now;
    if (lead > 0 && lead <= 10 * 60 * 1000 && !calNotified.has(key)) {
      calNotified.add(key);
      const min = Math.max(1, Math.round(lead / 60000));
      S.alertUntil = now + 8000;
      behaviorTick(); // 상태 전환(말풍선 정리)을 먼저 — 그 뒤 말풍선이 살아남게
      showBubble(`곧 일정이 있어요! ${ev.title}`, 8000);
      api.notify('cal', '일정 임박 📅', `${min}분 뒤 · ${ev.title}`);
    }
  }
  if (S.panelOpen) renderCal(); // 'n분 뒤' 카운트다운·진행 중 표시 갱신
}, 30 * 1000);

// ---------- 말풍선 주기 작업 ----------
const CUTE_LINES = [
  '오늘도 화이팅이에요!', '물 한 잔 마셨어요?', '기지개 한번 켜요~',
  '저는 늘 여기 있어요 🐾', '집중하는 모습 멋져요', '어깨 펴기!'
];
setInterval(() => {
  if ((S.curState === 'idle' || S.curState === 'walk') &&
    !$('#bubble').classList.contains('show') && Math.random() < 0.5) {
    // 기본 멘트 + 사용자가 추가한 '랜덤' 멘트를 한 풀에서
    const pool = [...CUTE_LINES, ...(S.cfg.lines || [])
      .filter(l => (l.when || 'random') === 'random' && l.text.trim()).map(l => l.text)];
    showBubble(pool[Math.floor(Math.random() * pool.length)], 6000);
  }
}, 4 * 60 * 1000);

// 커스텀 멘트: 매 정각 / 매일 지정 시각 (분 단위, 같은 분에 중복 발화 방지)
let lastLineMinute = '';
setInterval(() => {
  const d = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (hm === lastLineMinute) return;
  lastLineMinute = hm;
  for (const l of S.cfg.lines || []) {
    if (!l.text || !l.text.trim()) continue;
    if ((l.when === 'hourly' && d.getMinutes() === 0) || (l.when === 'time' && l.at === hm)) {
      showBubble(l.text, 10000);
      break; // 같은 분에 여러 개면 첫 번째만
    }
  }
}, 20 * 1000);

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
  $('#notify-done').checked = S.cfg.notifyDone !== false;
  $('#notify-cal').checked = S.cfg.notifyCal !== false;
  $('#autostart').checked = await api.getAutostart();
  $('#swap-run').checked = !!S.cfg.swapRun;
  $('#track-activity').checked = S.cfg.trackActivity !== false;
  const scale = S.cfg.petScale || 1;
  $('#pet-scale').value = scale;
  $('#pet-scale-val').textContent = scale.toFixed(1) + '×';
  applyScale();

  S.snap = await api.getSessions();
  prevActive = new Set(S.snap.active.map(a => a.label));
  S.cal = await api.getCalendar();

  ensureGoals();
  renderGoals();

  await refreshPets();
  const saved = S.cfg.petId && S.pets.find(p => p.id === S.cfg.petId);
  if (saved) await selectPet(saved);
  else { extractAccent(); updatePetIcon(); }

  // 저장된 좌표에 클램프를 거는 게 핵심 — 넓은 모니터에서 저장한 값이
  // 좁은 화면에서 그대로 복원되면 펫이 화면 밖에 놓인다
  S.petX = clampPetX(S.cfg.petX ?? window.innerWidth * 0.7);
  S.petY = clampPetY(S.cfg.petY ?? PET_FLOOR);

  setInterval(behaviorTick, 100);
  setInterval(ensureGoals, 60 * 1000);
})();
