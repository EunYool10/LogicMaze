'use strict';

/* ───────── 오늘의 미궁 (기록은 이 기기에만) ─────────
   daily.<기록>: { hist: { 한국 날짜 번호: { r: 결과, w: 오답 수, c: 통과한 방 수, m: 방마다 표시 } }, best: 가장 길게 이어 간 날 수 }
   r: perfect · clear · fail · abandon · left(들어갔지만 끝내지 않음). m: ○ 한 번에 · △ 틀린 뒤 통과 · × 실패 · · 못 감 */
const DAILY_RESULT = { perfect: '완벽', clear: '탈출', fail: '실패', abandon: '포기', left: '중단' };
const DAILY_KEEP = 60;   // 최근 며칠까지 남기는지
function dailyKey() { return LS_PREFIX + 'daily.' + slotName(); }
function readDaily() {
  const raw = readJSON(dailyKey()), hist = {};
  if (raw.hist && typeof raw.hist === 'object') {
    for (const [k, v] of Object.entries(raw.hist)) {
      if (!/^\d{1,6}$/.test(k) || !v || !DAILY_RESULT[v.r]) continue;
      hist[k] = { r: v.r, w: clampInt(v.w, 99), c: clampInt(v.c, 5), m: typeof v.m === 'string' ? v.m.replace(/[^○△×·]/g, '').slice(0, 5) : '' };
    }
  }
  return { hist, best: clampInt(raw.best, 1e5) };
}
function writeDaily(d) {
  const keep = giftDay() - DAILY_KEEP;
  for (const k of Object.keys(d.hist)) if (Number(k) < keep) delete d.hist[k];
  d.best = Math.max(d.best, dailyStreak(d));
  writeJSON(dailyKey(), d);
}
// 오늘(오늘 아직 안 했으면 어제)부터 거슬러 하루도 빠짐없이 도전한 날 수
function dailyStreak(d) {
  const today = giftDay();
  let day = d.hist[today] ? today : today - 1, n = 0;
  while (d.hist[day]) { n += 1; day -= 1; }
  return n;
}
function dailySeed(day) { return (Math.imul(day, 2654435761) ^ 0x4c6f6769) >>> 0; }
// 한국 날짜 번호 → '11월 29일' (withWeek면 '11월 29일 일요일')
function dayLabel(day, withWeek) {
  const t = new Date(day * 86400e3);
  const s = `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일`;
  return withWeek ? `${s} ${'일월화수목금토'[t.getUTCDay()]}요일` : s;
}
function roomMarks(run) {
  return run.rooms.map(r => (r.status === 'ok' ? (r.wrongHere ? '△' : '○') : r.status === 'fail' ? '×' : '·')).join('');
}
// 다시 푼 오늘의 미궁만 금화와 기록을 쌓지 않는다
function paysCoins(run) { return !run.daily || run.daily.counted; }
function dailyLine(h) { return `${DAILY_RESULT[h.r]} · 방 ${h.c}/5 · 오답 ${h.w}회`; }
function renderDaily() {
  const today = giftDay(), d = readDaily(), h = d.hist[today];
  $('daily-lede').textContent = `${dayLabel(today, true)}의 미궁입니다. 물건 없이 열쇠 3개로 다섯 개의 방을 지나 보세요.`;
  const week = Array.from({ length: 7 }, (_, k) => today - 6 + k).map(day => {
    const x = d.hist[day], t = new Date(day * 86400e3);
    const cls = [x ? (x.r === 'perfect' || x.r === 'clear' ? 'is-ok' : 'is-bad') : '', day === today ? 'is-today' : ''].join(' ').trim();
    const label = `${dayLabel(day, true)} ${x ? DAILY_RESULT[x.r] : '도전하지 않음'}`;
    return `<li class="${cls}" aria-label="${label}"><span aria-hidden="true">${'일월화수목금토'[t.getUTCDay()]}</span><span class="wk-date" aria-hidden="true">${t.getUTCDate()}</span><span class="wk-r" aria-hidden="true">${x ? DAILY_RESULT[x.r] : '–'}</span></li>`;
  }).join('');
  const streak = dailyStreak(d);
  const streakText = !streak ? '오늘 도전하면 연속 기록이 시작됩니다.'
    : !h ? `${streak}일째 이어 왔습니다. 오늘도 도전하면 ${streak + 1}일째가 됩니다.`
    : streak === 1 ? '오늘부터 연속 기록이 시작됐습니다.' : `${streak}일째 이어서 도전하고 있습니다.`;
  $('daily-body').innerHTML = `
    ${h ? `<div class="daily-today">
      <p><b>오늘 결과</b> ${dailyLine(h)}${h.m ? `<span class="daily-marks" aria-label="방마다 결과">${h.m.split('').map((m, k) => `${ROMAN[k]} ${m}`).join('  ')}</span>` : ''}</p>
      <button type="button" class="btn btn-ghost btn-sm" data-act="daily-share" data-day="${today}">결과 보내기</button>
    </div>` : ''}
    <h3 class="section-label">최근 7일</h3>
    <ol class="week">${week}</ol>
    <p class="streak">${streakText}${d.best > 1 ? ` 가장 길게 이어 간 기록은 ${d.best}일입니다.` : ''} 이 기록은 이 기기에만 저장됩니다.</p>`;
  $('btn-daily').textContent = h ? '다시 풀기 (금화 없이)' : '오늘의 미궁 들어가기';
}
function renderDailySub() {
  const d = readDaily(), h = d.hist[giftDay()], streak = dailyStreak(d);
  $('daily-sub').textContent = h
    ? `오늘 ${DAILY_RESULT[h.r]}${streak > 1 ? ` · ${streak}일째 도전` : ''}`
    : '오늘 들어오는 모든 사람에게 같은 다섯 개의 방';
}
// 오늘의 미궁 결과를 글로 만들어 공유하거나 복사한다 (그날 첫 도전의 결과)
function shareDaily(day) {
  const h = readDaily().hist[day];
  if (!h) { toast('보낼 결과가 없습니다.'); return; }
  const text = [
    `논리 미궁 · 오늘의 미궁 ${dayLabel(day)}`,
    dailyLine(h),
    h.m ? h.m.split('').map((m, k) => `${ROMAN[k]} ${m}`).join('  ') : '',
    h.m ? '○ 한 번에 · △ 다시 골라 통과 · × 실패' : '',
    location.origin + location.pathname,
  ].filter(Boolean).join('\n');
  const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.share) navigator.share({ text }).catch(() => {});
  else copyText(text, '결과를 복사했습니다. 친구에게 붙여 넣어 보내 보세요.');
}
