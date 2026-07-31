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
  if (on) { renderPetCurrent(); renderRoots(); renderCalSettings(); }
}
$('#open-settings').addEventListener('click', () => showSettings(true));
$('#back-main').addEventListener('click', () => showSettings(false));

function panelOpenChanged() {
  if (S.panelOpen) {
    $('#view-cal-picker').hidden = true; // 피커를 연 채 패널을 닫았다 열어도 메인부터
    $('#view-pet-picker').hidden = true;
    showPicker(false);
    showSettings(false);
    renderGoals();
    renderFavs();
    renderCal();
  }
}

// ---------- 공통: 드래그 정렬 ----------
// 행 왼쪽의 ⠿ 핸들을 잡아 끌면 순서가 바뀐다. 행에는 data-i(원래 인덱스)가 필요.
// HTML5 DnD는 클릭 통과 오버레이 창에서 동작이 불안정해 포인터 이벤트로 직접 구현.
function makeSortable(box, onReorder) {
  box._onReorder = onReorder;
}

function attachDragHandle(row, box) {
  const h = document.createElement('span');
  h.className = 'drag-handle';
  h.textContent = '⠿';
  h.addEventListener('click', e => e.stopPropagation()); // 잡기만 한 경우 행 클릭(포커스 이동)으로 번지지 않게
  h.addEventListener('pointerdown', e => {
    e.preventDefault(); // 행 안 텍스트 입력의 포커스·선택을 뺏지 않게
    e.stopPropagation();
    // 포인터 캡처는 DOM 위치가 안 바뀌는 컨테이너(box)에 건다 — 행에 걸면
    // insertBefore로 행이 재삽입되는 순간 캡처가 풀린다. 캡처 중 커서는
    // 캡처 요소의 스타일을 따르므로 box에 grabbing을 씌워 주먹을 유지한다.
    box.setPointerCapture(e.pointerId);
    box.classList.add('drag-capture');
    const rows = () => [...box.querySelectorAll('[data-i]')];
    row.classList.add('dragging');
    document.body.classList.add('row-dragging');
    api.setInteractive(true); // 커서가 패널 히트 영역을 살짝 벗어나도 드래그 유지
    const onMove = ev => {
      const others = rows().filter(r => r !== row);
      const next = others.find(r => ev.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
      if (next) box.insertBefore(row, next);
      else if (others.length) box.insertBefore(row, others[others.length - 1].nextSibling);
    };
    const onUp = () => {
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onUp);
      box.removeEventListener('pointercancel', onUp);
      box.classList.remove('drag-capture');
      row.classList.remove('dragging');
      document.body.classList.remove('row-dragging');
      api.setInteractive(false);
      const order = rows().map(r => +r.dataset.i);
      if (order.some((v, idx) => v !== idx)) box._onReorder(order);
    };
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onUp);
    box.addEventListener('pointercancel', onUp);
  });
  return h;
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
  makeSortable(box, order => {
    S.cfg.goals.items = order.map(i => S.cfg.goals.items[i]);
    api.setConfig({ goals: S.cfg.goals });
    renderGoals();
  });
  box.innerHTML = '';
  S.cfg.goals.items.forEach((g, i) => {
    const row = document.createElement('div');
    row.className = 'goal' + (g.done ? ' done' : '');
    row.dataset.i = i;
    const cb = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = g.done;
    const tx = document.createElement('input');
    tx.type = 'text'; tx.value = g.text; tx.placeholder = i === 0 ? '오늘의 목표' : `목표 ${i + 1}`;
    cb.onchange = () => { g.done = cb.checked; onGoalChange(); };
    tx.onchange = () => { g.text = tx.value; onGoalChange(); };
    if (S.cfg.goals.items.length > 1) row.append(attachDragHandle(row, box));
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
      api.notify('오늘 목표 달성 🎉', `${total}개 목표를 모두 완료했어요!`);
    }
  }
  api.setConfig({ goals: S.cfg.goals, streak: S.cfg.streak, lastStreakDate: S.cfg.lastStreakDate, celebrated: S.cfg.celebrated });
  renderGoals();
}

// ---------- 오늘 일정 ----------
// 상태별 분기: 권한 전 → 안내+연동하기 / 캘린더 미연결 → 안내 / 일정 없음 → 안내 / 있음 → 목록
function renderCal() {
  const sec = $('#cal-sec');
  const status = S.cal.status;
  if (status === null) { sec.hidden = true; return; } // 아직 조회 전 — 곧 push로 갱신됨
  // 권한까지 받고 연동을 껐다면 의도한 off — 숨긴다. 연동 전이면 온보딩을 보여준다.
  sec.hidden = !S.cfg.calendarOn && status === 3;
  if (sec.hidden) return;
  const box = $('#cal-list');
  box.innerHTML = '';

  if (status !== 3) { // 권한 허용 전 (미결정·거부)
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = status === 0
      ? '캘린더를 연동하면 오늘 일정이 여기 보여요'
      : '캘린더 접근이 거부돼 있어요 — 시스템 설정에서 허용해주세요';
    const btn = document.createElement('button');
    btn.className = 'add-goal';
    btn.textContent = '연동하기';
    btn.onclick = async () => {
      if (!S.cfg.calendarOn) S.cfg = await api.setConfig({ calendarOn: true });
      if (status !== 0) { api.openCalendarPrivacy(); return; }
      btn.disabled = true;
      btn.textContent = '권한 요청 중…';
      await api.listCalendars(); // 프롬프트 트리거 — 끝나면 메인이 status를 push
      S.cal = await api.getCalendar();
      renderCal();
    };
    box.append(e, btn);
    return;
  }

  if (!(S.cfg.calendars || []).length) {
    box.innerHTML = '<div class="empty">연결된 캘린더가 없어요 — 설정 → 캘린더에서 추가해주세요</div>';
    return;
  }

  const now = Date.now();
  const evs = S.cal.events.filter(ev => ev.allDay || ev.end > now); // 끝난 일정은 숨김
  if (!evs.length) {
    box.innerHTML = '<div class="empty">오늘 남은 일정이 없어요</div>';
    return;
  }
  for (const ev of evs) {
    const ing = !ev.allDay && ev.start <= now;
    const soon = !ev.allDay && !ing && ev.start - now <= 10 * 60 * 1000; // 임박(10분 전부터)
    const d = document.createElement('div');
    d.className = 'item' + (ing ? ' working' : soon ? ' soon' : '');
    const time = document.createElement('span');
    time.className = 'meta cal-time';
    time.textContent = ev.allDay ? '종일' : fmtTime(ev.start);
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = ev.title;
    l.title = `${ev.title} · ${ev.cal}`;
    d.append(time, l);
    if (ing || soon) {
      const m = document.createElement('span');
      m.className = 'meta ing';
      m.textContent = ing ? '진행 중' : `${Math.max(1, Math.ceil((ev.start - now) / 60000))}분 뒤`;
      d.append(m);
    }
    box.appendChild(d);
  }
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
  makeSortable(box, async order => {
    S.cfg = await api.setConfig({ favorites: order.map(i => (S.cfg.favorites || [])[i]) });
    renderFavs();
  });
  box.innerHTML = '';
  const favs = S.cfg.favorites || [];
  if (!favs.length) {
    box.innerHTML = '<div class="empty">자주 쓰는 앱·창·크롬 탭을 추가해두면 한 번에 이동해요</div>';
    return;
  }
  favs.forEach((f, i) => {
    const d = document.createElement('div');
    d.className = 'item clickable';
    d.dataset.i = i;
    if (favs.length > 1) d.append(attachDragHandle(d, box));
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
    e.textContent = '창 목록을 보려면 시스템 설정 → 개인정보 보호 → 손쉬운 사용에서 Workie를 허용해주세요';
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

// ---------- 캘린더 설정 ----------
// 바로가기와 같은 문법: 추가한 캘린더만 목록에 보이고(✕로 삭제),
// '추가'를 누르면 피커에서 고른다. 선택은 config.calendars([{id,title,source}])에 저장.
let calSettingsSeq = 0; // 토글 연타 시 늦게 온 응답이 화면을 덮지 않게
async function renderCalSettings() {
  const seq = ++calSettingsSeq;
  const box = $('#cal-cals');
  $('#cal-on').checked = !!S.cfg.calendarOn;
  $('#cal-add').hidden = true;
  box.innerHTML = '';
  if (!S.cfg.calendarOn) return;

  // 권한이 없으면 목록 자리에 '연동하기' 버튼 — 미결정이면 권한 프롬프트,
  // 이미 거부됐으면 시스템 설정의 캘린더 권한 화면을 연다
  const status = await api.calendarStatus(); // 0 미결정 · 2 거부 · 3 허용
  if (seq !== calSettingsSeq) return;
  if (status !== 3) {
    const btn = document.createElement('button');
    btn.className = 'add-goal';
    btn.textContent = '연동하기';
    btn.onclick = async () => {
      if (status === 0) {
        btn.disabled = true;
        btn.textContent = '권한 요청 중…';
        await api.listCalendars(); // 프롬프트 트리거, 응답까지 대기
      } else {
        api.openCalendarPrivacy();
      }
      renderCalSettings();
    };
    box.appendChild(btn);
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = status === 0
      ? '캘린더를 읽을 권한이 필요해요'
      : '접근이 거부돼 있어요 — 시스템 설정에서 허용 후 다시 열어주세요';
    box.appendChild(e);
    return;
  }

  $('#cal-add').hidden = false;
  const cals = S.cfg.calendars || [];
  if (!cals.length) {
    box.innerHTML = '<div class="empty">추가를 눌러 보여줄 캘린더를 골라주세요</div>';
    return;
  }
  cals.forEach(c => {
    const row = document.createElement('div');
    row.className = 'cal-row';
    const t = document.createElement('span');
    t.className = 'cal-title'; t.textContent = c.title;
    const s = document.createElement('span');
    s.className = 'meta'; s.textContent = c.source;
    const del = document.createElement('button');
    del.className = 'del'; del.textContent = '✕';
    del.onclick = async () => {
      S.cfg = await api.setConfig({ calendars: cals.filter(x => x.id !== c.id) });
      renderCalSettings();
    };
    row.append(t, s, del);
    box.appendChild(row);
  });
}

$('#cal-on').addEventListener('change', async e => {
  S.cfg = await api.setConfig({ calendarOn: e.target.checked });
  renderCalSettings();
});

// 캘린더 피커: 설정 ↔ 피커 전환. 여러 개를 연달아 추가할 수 있게 열려 있는다.
function showCalPicker(on) {
  $('#view-settings').hidden = on;
  $('#view-cal-picker').hidden = !on;
  if (on) loadCalPicker();
  else renderCalSettings();
}

async function loadCalPicker() {
  const box = $('#cal-picker-list');
  box.innerHTML = '<div class="empty">불러오는 중… (처음엔 권한 요청이 떠요)</div>';
  const r = await api.listCalendars();
  box.innerHTML = '';
  if (r.denied || !r.calendars) {
    box.innerHTML = '<div class="empty">캘린더 접근 권한이 필요해요. 시스템 설정 → 개인정보 보호 및 보안 → 캘린더에서 Workie를 허용한 뒤 다시 열어주세요</div>';
    return;
  }
  const added = new Set((S.cfg.calendars || []).map(c => c.id));
  const remain = r.calendars.filter(c => !added.has(c.id));
  if (!remain.length) {
    box.innerHTML = '<div class="empty">추가할 수 있는 캘린더를 모두 추가했어요</div>';
    return;
  }
  let lastSource = null;
  for (const c of remain) {
    if (c.source !== lastSource) { // 계정(소스)별 그룹 헤더
      lastSource = c.source;
      const h = document.createElement('div');
      h.className = 'picker-group'; h.textContent = c.source;
      box.appendChild(h);
    }
    const d = document.createElement('div');
    d.className = 'item clickable';
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = c.title;
    d.appendChild(l);
    d.onclick = async () => {
      S.cfg = await api.setConfig({ calendars: [...(S.cfg.calendars || []), c] });
      d.remove(); // 피커는 열어둔 채 — 연달아 추가
    };
    box.appendChild(d);
  }
}

$('#cal-add').addEventListener('click', () => showCalPicker(true));
$('#cal-picker-back').addEventListener('click', () => showCalPicker(false));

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
// 설정엔 지금 펫 한 줄 + '고르기', 목록은 피커 화면에서 (캘린더와 같은 문법).
// 피커에서 클릭하면 즉시 적용 — 바꿔가며 미리보고 뒤로로 돌아온다.
async function refreshPets() {
  S.pets = await api.listPets();
  renderPetsList();
}

function petThumb(thumbUrl) {
  const t = document.createElement('span');
  t.className = 'pet-thumb';
  if (thumbUrl) t.style.backgroundImage = `url("${thumbUrl}")`;
  else t.textContent = '👾';
  return t;
}

function renderPetCurrent() {
  const box = $('#pet-current');
  box.innerHTML = '';
  const cur = S.cfg.petId && S.pets.find(p => p.id === S.cfg.petId);
  const row = document.createElement('div');
  row.className = 'item';
  const l = document.createElement('span');
  l.className = 'label'; l.textContent = cur ? cur.displayName : '워키 (내장)';
  const pick = document.createElement('button');
  pick.textContent = '고르기';
  pick.onclick = () => showPetPicker(true);
  row.append(petThumb(cur && cur.sheetUrl), l, pick);
  box.appendChild(row);
}

function renderPetsList() {
  const box = $('#pet-picker-list');
  box.innerHTML = '';
  const mk = (label, pet, thumbUrl) => {
    const d = document.createElement('div');
    d.className = 'item clickable' + ((pet ? S.cfg.petId === pet.id : !S.cfg.petId) ? ' selected' : '');
    const l = document.createElement('span');
    l.className = 'label'; l.textContent = label;
    if (pet && pet.description) l.title = pet.description;
    d.append(petThumb(thumbUrl), l);
    d.onclick = () => selectPet(pet).then(renderPetsList);
    return d;
  };
  box.appendChild(mk('워키 (내장)', null));
  S.pets.forEach(p => box.appendChild(mk(p.displayName, p, p.sheetUrl)));
  if (!S.pets.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = '~/.codex/pets 또는 앱 펫 폴더에 펫을 넣으면 나타나요';
    box.appendChild(e);
  }
}

function showPetPicker(on) {
  $('#view-settings').hidden = on;
  $('#view-pet-picker').hidden = !on;
  if (on) refreshPets();
  else renderPetCurrent();
}

$('#pet-picker-back').addEventListener('click', () => showPetPicker(false));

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
$('#notify-test').addEventListener('click', () => {
  api.notify('답변 도착 🔔', 'workie — 1분 32초 작업 완료');
  S.alertUntil = Date.now() + 5 * 1000; // 펫 반응도 함께 미리보기
  behaviorTick();
});
$('#pets-refresh').addEventListener('click', refreshPets);
$('#pets-dir').addEventListener('click', () => api.openPetsDir());
