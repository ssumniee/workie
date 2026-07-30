// 패널 UI: 목표 / 앱 전환 / 세션 / 펫 선택 / 설정

// ---------- 접이식 섹션 (열림 상태 기억) ----------
document.querySelectorAll('details.sec').forEach(d => {
  const key = 'sec-' + d.dataset.sec;
  const saved = localStorage.getItem(key);
  if (saved !== null) d.open = saved === '1';
  d.addEventListener('toggle', () => localStorage.setItem(key, d.open ? '1' : '0'));
});

// ---------- 메인 ↔ 설정 뷰 ----------
function showSettings(on) {
  $('#view-main').hidden = on;
  $('#view-settings').hidden = !on;
  if (on) { renderPetsList(); renderRoots(); }
}
$('#open-settings').addEventListener('click', () => showSettings(true));
$('#back-main').addEventListener('click', () => showSettings(false));

function panelOpenChanged() {
  setAppsPolling(S.panelOpen);
  if (S.panelOpen) {
    showSettings(false);
    renderGoals();
    renderSessions();
  }
}

// ---------- 오늘의 목표 (기본 1개 + 추가) ----------
function ensureGoals() {
  const t = todayStr();
  if (!S.cfg.goals || S.cfg.goals.date !== t) {
    const y = new Date(Date.now() - 864e5).toLocaleDateString('sv');
    if (S.cfg.lastStreakDate !== y && S.cfg.lastStreakDate !== t) S.cfg.streak = 0;
    S.cfg.goals = { date: t, items: [{ text: '', done: false }] };
    S.cfg.celebrated = null;
    api.setConfig({ goals: S.cfg.goals, streak: S.cfg.streak || 0, celebrated: null });
  }
}

function goalProgress() {
  const items = (S.cfg.goals?.items || []).filter(g => g.text.trim());
  return { done: items.filter(g => g.done).length, total: items.length };
}

function renderGoals() {
  const box = $('#goals');
  box.innerHTML = '';
  S.cfg.goals.items.forEach((g, i) => {
    const row = document.createElement('div');
    row.className = 'goal' + (g.done ? ' done' : '');
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = g.done;
    const tx = document.createElement('input');
    tx.type = 'text'; tx.value = g.text; tx.placeholder = i === 0 ? '오늘의 목표' : `목표 ${i + 1}`;
    cb.onchange = () => { g.done = cb.checked; onGoalChange(); };
    tx.onchange = () => { g.text = tx.value; onGoalChange(); };
    row.append(cb, tx);
    if (S.cfg.goals.items.length > 1) {
      const del = document.createElement('button');
      del.className = 'del'; del.textContent = '✕';
      del.onclick = () => { S.cfg.goals.items.splice(i, 1); onGoalChange(); };
      row.append(del);
    }
    box.appendChild(row);
  });
  const add = document.createElement('button');
  add.className = 'add-goal';
  add.textContent = '+ 목표 추가';
  add.onclick = () => {
    S.cfg.goals.items.push({ text: '', done: false });
    onGoalChange();
    const inputs = box.querySelectorAll('input[type=text]');
    if (inputs.length) inputs[inputs.length - 1].focus();
  };
  box.appendChild(add);

  const s = S.cfg.streak || 0;
  $('#streak').textContent = s > 0 ? `🔥 ${s}일 연속 목표 달성 중` : '';

  // 펫 발밑 목표 진행 바
  const { done, total } = goalProgress();
  const dots = $('#goal-dots');
  dots.innerHTML = '';
  if (total > 0) {
    const bar = document.createElement('span');
    bar.className = 'bar';
    const fill = document.createElement('span');
    fill.className = 'fill';
    fill.style.width = Math.round(done / total * 100) + '%';
    bar.appendChild(fill);
    dots.appendChild(bar);
  }
}

function onGoalChange() {
  const { done, total } = goalProgress();
  if (total > 0 && done === total) {
    if (S.cfg.lastStreakDate !== todayStr()) {
      const y = new Date(Date.now() - 864e5).toLocaleDateString('sv');
      S.cfg.streak = (S.cfg.lastStreakDate === y ? (S.cfg.streak || 0) : 0) + 1;
      S.cfg.lastStreakDate = todayStr();
    }
    if (S.cfg.celebrated !== todayStr()) {
      S.cfg.celebrated = todayStr();
      S.celebrateUntil = Date.now() + 10 * 1000;
      showToast(`🎉 오늘 목표 ${total}개 모두 달성!`);
      api.notify('오늘 목표 달성 🎉', `${total}개 목표를 모두 완료했어요!`);
    }
  }
  api.setConfig({ goals: S.cfg.goals, streak: S.cfg.streak, lastStreakDate: S.cfg.lastStreakDate, celebrated: S.cfg.celebrated });
  renderGoals();
}

// ---------- 지금 쓰는 앱 ----------
let appsTimer = null;
async function loadApps() {
  const apps = await api.listApps();
  const box = $('#apps-list');
  box.innerHTML = '';
  if (!apps.length) { box.innerHTML = '<div class="empty">감지된 앱이 없어요</div>'; return; }
  const maxCpu = Math.max(...apps.map(a => a.cpu), 1);
  apps.forEach(a => {
    const d = document.createElement('div');
    d.className = 'item clickable';
    let ic;
    if (a.icon) {
      ic = document.createElement('img');
      ic.className = 'app-icon'; ic.src = a.icon;
    } else {
      ic = document.createElement('span');
      ic.className = 'app-icon placeholder';
      ic.textContent = a.name[0] || '?';
    }
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = a.name;
    const bar = document.createElement('span');
    bar.className = 'cpu-bar';
    bar.style.width = Math.max(4, (a.cpu / maxCpu) * 50) + 'px';
    const m = document.createElement('span');
    m.className = 'meta cpu-meta'; m.textContent = a.cpu + '%';
    d.append(ic, l, bar, m);
    d.onclick = () => api.focusApp(a.name);
    box.appendChild(d);
  });
}
function setAppsPolling(on) {
  clearInterval(appsTimer);
  if (on) { loadApps(); appsTimer = setInterval(loadApps, 8000); }
}

// ---------- 세션 ----------
function renderSessions() {
  const now = Date.now();
  const act = $('#active-list');
  act.innerHTML = '';
  if (!S.snap.active.length) act.innerHTML = '<div class="empty">지금은 조용해요</div>';
  S.snap.active.forEach(s => {
    const d = document.createElement('div');
    d.className = 'item working';
    d.innerHTML = '<span class="label"></span><span class="meta"></span>';
    d.querySelector('.label').textContent = s.label;
    d.querySelector('.meta').textContent = fmtDur(now - s.startedAt) + ' 경과';
    act.appendChild(d);
  });
  const rec = $('#recent-list');
  rec.innerHTML = '';
  if (!S.snap.recent.length) rec.innerHTML = '<div class="empty">아직 없어요</div>';
  S.snap.recent.slice(0, 6).forEach(r => {
    const d = document.createElement('div');
    d.className = 'item done';
    d.innerHTML = '<span class="label"></span><span class="meta"></span>';
    d.querySelector('.label').textContent = r.label;
    d.querySelector('.meta').textContent = `${fmtTime(r.at)} · ${fmtDur(r.durationMs)}`;
    rec.appendChild(d);
  });
  $('#badge').textContent = S.snap.active.length;
}

// ---------- 감시 폴더 ----------
function renderRoots() {
  const roots = $('#roots-list');
  roots.innerHTML = '';
  (S.cfg.roots || []).forEach(r => {
    const row = document.createElement('div');
    row.className = 'root-row';
    const watching = S.snap.roots.some(w => w === r || shortPath(w) === shortPath(r));
    row.innerHTML = '<span class="path"></span><button class="danger">✕</button>';
    const p = row.querySelector('.path');
    p.textContent = shortPath(r);
    p.classList.toggle('off', !watching);
    p.title = watching ? '감시 중' : '폴더가 없거나 접근 불가';
    row.querySelector('button').onclick = async () => {
      S.cfg = await api.setConfig({ roots: S.cfg.roots.filter(x => x !== r) });
      renderRoots();
    };
    roots.appendChild(row);
  });
}

// ---------- 펫 선택 ----------
async function refreshPets() {
  S.pets = await api.listPets();
  renderPetsList();
}

function renderPetsList() {
  const box = $('#pets-list');
  box.innerHTML = '';
  const mk = (label, pet, thumbUrl) => {
    const d = document.createElement('div');
    d.className = 'item clickable pet-pick' + ((pet ? S.cfg.petId === pet.id : !S.cfg.petId) ? ' selected' : '');
    const t = document.createElement('span');
    t.className = 'pet-thumb';
    if (thumbUrl) t.style.backgroundImage = `url("${thumbUrl}")`;
    else t.textContent = '🐱';
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = label;
    if (pet && pet.description) l.title = pet.description;
    d.append(t, l);
    d.onclick = () => selectPet(pet).then(renderPetsList);
    return d;
  };
  box.appendChild(mk('기본 고양이 (내장)', null));
  S.pets.forEach(p => box.appendChild(mk(p.displayName, p, p.sheetUrl)));
  if (!S.pets.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = '~/.codex/pets 또는 앱 펫 폴더에 펫을 넣으면 나타나요';
    box.appendChild(e);
  }
}

// ---------- 설정 컨트롤 ----------
$('#pet-scale').addEventListener('input', async e => {
  const v = parseFloat(e.target.value);
  $('#pet-scale-val').textContent = v.toFixed(1) + '×';
  S.cfg = await api.setConfig({ petScale: v });
  applyScale();
});
$('#add-root').addEventListener('click', async () => {
  const v = $('#new-root').value.trim();
  if (!v) return;
  S.cfg = await api.setConfig({ roots: [...new Set([...(S.cfg.roots || []), v])] });
  $('#new-root').value = '';
  renderRoots();
});
$('#notify').addEventListener('change', async e => { S.cfg = await api.setConfig({ notify: e.target.checked }); });
$('#quit').addEventListener('click', () => api.quit());
$('#toast-test').addEventListener('click', () => {
  showToast('🔔 ssumniee-work-pet 답변 도착 · 1분 32초 작업');
  S.alertUntil = Date.now() + 5 * 1000; // 펫 반응도 함께 미리보기
  behaviorTick();
});
$('#pets-refresh').addEventListener('click', refreshPets);
$('#pets-dir').addEventListener('click', () => api.openPetsDir());
