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
  if (S.panelOpen) {
    showPicker(false);
    showSettings(false);
    renderGoals();
    renderFavs();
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
  add.textContent = '추가';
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

// ---------- 바로가기 (등록한 앱/창/크롬 탭) ----------
function favIcon(fav) {
  const placeholder = () => {
    const s = document.createElement('span');
    s.className = 'app-icon placeholder';
    s.textContent = fav.type === 'tab' ? '🌐' : ((fav.app || '?')[0]);
    return s;
  };
  // 사용자가 지정한 이모지 최우선
  if (fav.emoji) {
    const s = document.createElement('span');
    s.className = 'app-icon emoji';
    s.textContent = fav.emoji;
    return s;
  }
  // 탭은 사이트 파비콘
  if (fav.type === 'tab' && fav.url) {
    try {
      const host = new URL(fav.url).hostname;
      const ic = document.createElement('img');
      ic.className = 'app-icon favicon';
      ic.src = `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
      ic.onerror = () => ic.replaceWith(placeholder()); // 오프라인 등
      return ic;
    } catch { return placeholder(); }
  }
  // 앱/창은 앱 아이콘
  if (fav.icon) {
    const ic = document.createElement('img');
    ic.className = 'app-icon'; ic.src = fav.icon;
    return ic;
  }
  return placeholder();
}

function favLabel(fav) {
  if (fav.label) return fav.label; // 사용자가 붙인 이름 우선
  if (fav.type === 'tab') return fav.title || fav.url;
  if (fav.type === 'window') return `${fav.app} · ${fav.title}`;
  return fav.app;
}

function renderFavs() {
  const box = $('#favs-list');
  box.innerHTML = '';
  const favs = S.cfg.favorites || [];
  if (!favs.length) {
    box.innerHTML = '<div class="empty">자주 쓰는 앱·창·크롬 탭을 추가해두면 한 번에 이동해요</div>';
    return;
  }
  favs.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'item clickable';
    // 아이콘 클릭 → 이모지 지정 (비우면 원래 아이콘으로)
    // img에는 ::after(툴팁)가 안 붙어서 span 래퍼에 툴팁을 단다
    const ic = document.createElement('span');
    ic.className = 'icon-wrap';
    ic.appendChild(favIcon(f));
    ic.dataset.tip = '아이콘 변경';
    ic.style.cursor = 'pointer';
    ic.onclick = e => {
      e.stopPropagation();
      const inp = document.createElement('input');
      inp.className = 'emoji-edit'; inp.maxLength = 2;
      inp.value = f.emoji || '';
      inp.onclick = ev => ev.stopPropagation();
      inp.onkeydown = ev => {
        if (ev.key === 'Enter') inp.blur();
        if (ev.key === 'Escape') { inp.value = f.emoji || ''; inp.blur(); }
      };
      inp.onblur = async () => {
        const v = inp.value.trim();
        if (v) f.emoji = v; else delete f.emoji;
        S.cfg = await api.setConfig({ favorites: favs });
        renderFavs();
      };
      ic.replaceWith(inp);
      inp.focus(); inp.select();
    };
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = favLabel(f);
    l.title = f.type === 'tab' ? f.url : favLabel(f);
    const m = document.createElement('span');
    m.className = 'meta';
    m.textContent = f.type === 'tab' ? '탭' : f.type === 'window' ? '창' : '앱';
    const edit = document.createElement('button');
    edit.className = 'del'; edit.textContent = '✎'; edit.dataset.tip = '이름 변경';
    edit.onclick = e => {
      e.stopPropagation();
      const inp = document.createElement('input');
      inp.className = 'rename'; inp.value = f.label || '';
      inp.placeholder = favLabel({ ...f, label: '' });
      inp.onclick = ev => ev.stopPropagation();
      inp.onkeydown = ev => {
        if (ev.key === 'Enter') inp.blur();
        if (ev.key === 'Escape') { inp.value = f.label || ''; inp.blur(); }
      };
      inp.onblur = async () => {
        const v = inp.value.trim();
        if (v) f.label = v; else delete f.label; // 비우면 원래 이름으로
        S.cfg = await api.setConfig({ favorites: favs });
        renderFavs();
      };
      l.replaceWith(inp);
      inp.focus(); inp.select();
    };
    const del = document.createElement('button');
    del.className = 'del'; del.textContent = '✕';
    del.onclick = async e => {
      e.stopPropagation();
      const next = favs.filter((_, j) => j !== i);
      S.cfg = await api.setConfig({ favorites: next });
      renderFavs();
    };
    d.append(ic, l, m, edit, del);
    // 이름/이모지 편집 중에는 행 클릭으로 포커스 이동하지 않음
    d.onclick = () => { if (!d.querySelector('input.rename, input.emoji-edit')) api.focusTarget(f); };
    box.appendChild(d);
  });
}

async function addFav(fav) {
  const favs = S.cfg.favorites || [];
  const key = f => f.type + '|' + (f.type === 'tab' ? f.url : f.app + '|' + (f.title || ''));
  if (favs.some(f => key(f) === key(fav))) { showPicker(false); return; }
  S.cfg = await api.setConfig({ favorites: [...favs, fav] });
  showPicker(false);
  renderFavs();
}

// 피커는 설정처럼 패널 전체를 쓰는 별도 뷰 — 내부 스크롤 없이 패널 스크롤 하나만
function showPicker(on) {
  $('#view-main').hidden = on;
  $('#view-picker').hidden = !on;
  if (on) loadPicker();
}

async function loadPicker() {
  const box = $('#fav-picker-list');
  box.innerHTML = '<div class="empty">불러오는 중…</div>';
  const t = await api.listTargets();
  box.innerHTML = '';
  const group = label => {
    const h = document.createElement('div');
    h.className = 'picker-group'; h.textContent = label;
    box.appendChild(h);
  };
  const row = (fav, label, sub) => {
    const d = document.createElement('div');
    d.className = 'item clickable';
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = label;
    if (sub) l.title = sub;
    d.append(favIcon(fav), l);
    d.onclick = () => addFav(fav);
    box.appendChild(d);
  };
  // URL 직접 등록 (아사나 티켓 등 — 열려 있지 않아도 등록 가능)
  group('URL로 추가');
  const urlRow = document.createElement('div');
  urlRow.className = 'url-add';
  const urlInp = document.createElement('input');
  urlInp.placeholder = 'https:// 링크 붙여넣기';
  const urlBtn = document.createElement('button');
  urlBtn.textContent = '추가';
  const submitUrl = () => {
    const v = urlInp.value.trim();
    if (!/^https?:\/\//.test(v)) { urlInp.focus(); return; }
    addFav({ type: 'tab', url: v, title: '' });
  };
  urlBtn.onclick = submitUrl;
  urlInp.onkeydown = e => { if (e.key === 'Enter') submitUrl(); };
  urlRow.append(urlInp, urlBtn);
  box.appendChild(urlRow);
  if (t.tabs.length) {
    group('크롬 탭');
    t.tabs.forEach(tab => row({ type: 'tab', url: tab.url, title: tab.title }, tab.title || tab.url, tab.url));
  }
  group('창');
  if (t.windowsDenied) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = '창 목록을 보려면 시스템 설정 → 개인정보 보호 → 손쉬운 사용에서 work-pet을 허용해주세요';
    box.appendChild(e);
  } else if (!t.windows.length) {
    box.insertAdjacentHTML('beforeend', '<div class="empty">열려 있는 창이 없어요</div>');
  } else {
    t.windows.forEach(w => row({ type: 'window', app: w.app, title: w.title, icon: w.icon }, `${w.app} · ${w.title}`));
  }
  if (t.apps.length) {
    group('앱');
    t.apps.forEach(a => row({ type: 'app', app: a.name, icon: a.icon }, a.name));
  }
}

$('#fav-add').addEventListener('click', () => showPicker(true));
$('#picker-back').addEventListener('click', () => showPicker(false));

// ---------- 감시 폴더 ----------
function renderRoots() {
  const roots = $('#roots-list');
  roots.innerHTML = '';
  (S.cfg.roots || []).forEach(r => {
    const row = document.createElement('div');
    row.className = 'root-row';
    const watching = S.snap.roots.some(w => w === r || shortPath(w) === shortPath(r));
    row.innerHTML = '<span class="path"></span><button class="del">✕</button>';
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
    else t.textContent = '👾';
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = label;
    if (pet && pet.description) l.title = pet.description;
    d.append(t, l);
    d.onclick = () => selectPet(pet).then(renderPetsList);
    return d;
  };
  box.appendChild(mk('기본 펫 (내장)', null));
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
$('#swap-run').addEventListener('change', async e => { S.cfg = await api.setConfig({ swapRun: e.target.checked }); });
$('#track-activity').addEventListener('change', async e => { S.cfg = await api.setConfig({ trackActivity: e.target.checked }); });
$('#quit').addEventListener('click', () => api.quit());
$('#toast-test').addEventListener('click', () => {
  showToast('🔔 ssumniee-work-pet 답변 도착 · 1분 32초 작업');
  S.alertUntil = Date.now() + 5 * 1000; // 펫 반응도 함께 미리보기
  behaviorTick();
});
$('#pets-refresh').addEventListener('click', refreshPets);
$('#pets-dir').addEventListener('click', () => api.openPetsDir());
