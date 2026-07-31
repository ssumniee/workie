// macOS 캘린더 연동 — EventKit(JXA)으로 캘린더 목록·오늘 일정 조회
// AppleScript(Calendar 앱)가 아닌 EventKit을 쓰는 이유: 반복 일정이 오늘 날짜로
// 전개되어 나온다 (회의는 대부분 반복 일정). macOS 캘린더 앱에 연결된 계정
// (iCloud·Google·Exchange…)의 캘린더가 전부 보이므로 소스 선택도 자연히 된다.
// 권한: 책임 프로세스(이 앱)의 Info.plist에 NSCalendarsFullAccessUsageDescription
// 필요 — dev는 scripts/patch-electron-plist.js, 배포는 build.mac.extendInfo가 넣는다.
const { execFile } = require('child_process');

// mode 'calendars' → 권한 요청(최초 프롬프트)까지 하고 캘린더 목록 반환
// mode 'events'    → 권한이 이미 있을 때만 오늘 일정 반환 (프롬프트를 띄우지 않음)
// 두 번째 인자     → 선택된 캘린더 id 배열(JSON). 'null'이면 전체.
const JXA = `
ObjC.import('EventKit');
function run(argv) {
  const mode = argv[0] || 'calendars';
  const store = $.EKEventStore.alloc.init;
  const authStatus = () => Number($.EKEventStore.authorizationStatusForEntityType(0));

  let status = authStatus();
  if (status === 0 && mode === 'calendars') { // 미결정 → 요청 (프롬프트는 목록 조회 때만)
    let done = false;
    const handler = () => { done = true; };
    if (store.respondsToSelector('requestFullAccessToEventsWithCompletion:')) {
      store.requestFullAccessToEventsWithCompletion(handler);
    } else {
      store.requestAccessToEntityTypeCompletion(0, handler);
    }
    const deadline = Date.now() + 120000; // 사용자가 프롬프트에 답할 때까지
    while (!done && Date.now() < deadline) {
      $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
      if (authStatus() !== 0) break; // 콜백이 유실돼도 TCC 상태가 결정되면 즉시 진행
    }
    status = authStatus();
  }
  if (status !== 3) return JSON.stringify({ denied: true, status });

  const cals = ObjC.unwrap(store.calendarsForEntityType(0)) || [];

  if (mode === 'calendars') {
    return JSON.stringify({
      calendars: cals.map(c => ({
        id: ObjC.unwrap(c.calendarIdentifier),
        title: ObjC.unwrap(c.title),
        source: ObjC.unwrap(c.source.title)
      }))
    });
  }

  let wanted = null;
  try { wanted = JSON.parse(argv[1]); } catch { }
  const useCals = Array.isArray(wanted)
    ? cals.filter(c => wanted.includes(ObjC.unwrap(c.calendarIdentifier)))
    : cals; // null = 전체
  if (!useCals.length) return JSON.stringify({ events: [] });

  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  const ns = t => $.NSDate.dateWithTimeIntervalSince1970(t / 1000);
  const pred = store.predicateForEventsWithStartDateEndDateCalendars(
    ns(dayStart.getTime()), ns(dayStart.getTime() + 864e5), $(useCals));
  const evs = ObjC.unwrap(store.eventsMatchingPredicate(pred)) || [];
  return JSON.stringify({
    events: evs.map(e => ({
      title: ObjC.unwrap(e.title) || '(제목 없음)',
      start: Math.round(e.startDate.timeIntervalSince1970 * 1000),
      end: Math.round(e.endDate.timeIntervalSince1970 * 1000),
      allDay: !!Number(e.allDay),
      cal: ObjC.unwrap(e.calendar.title)
    }))
  });
}`;

function runJxa(args, timeout) {
  return new Promise(resolve => {
    execFile('osascript', ['-l', 'JavaScript', '-e', JXA, ...args], { timeout },
      (err, out) => {
        if (err) return resolve(null);
        try { resolve(JSON.parse(out)); } catch { resolve(null); }
      });
  });
}

// 권한 상태만 조회 (프롬프트를 띄우지 않음) — 0 미결정 · 1 제한 · 2 거부 · 3 허용
async function authStatus() {
  const r = await new Promise(resolve => {
    execFile('osascript', ['-l', 'JavaScript', '-e',
      'ObjC.import("EventKit"); JSON.stringify({ s: Number($.EKEventStore.authorizationStatusForEntityType(0)) })'
    ], { timeout: 10000 }, (err, out) => {
      if (err) return resolve(null);
      try { resolve(JSON.parse(out)); } catch { resolve(null); }
    });
  });
  return r ? r.s : 2;
}

// 캘린더 목록 (설정 화면에서 호출 — 최초엔 권한 프롬프트가 뜨므로 넉넉한 타임아웃)
async function listCalendars() {
  return await runJxa(['calendars'], 150000) || { denied: true };
}

// 오늘 일정 (ids: 추가된 캘린더 id 배열)
async function todayEvents(ids) {
  const r = await runJxa(['events', JSON.stringify(ids || [])], 20000);
  if (!r) return { events: [], denied: false };
  if (r.denied) return { events: [], denied: true };
  return { events: (r.events || []).sort((a, b) => a.start - b.start), denied: false };
}

module.exports = { authStatus, listCalendars, todayEvents };
