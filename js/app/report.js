'use strict';

/* ───────── 학습 기록부 ───────── */
// 한 줄: 이름 · 막대 · 정답률 · 푼 수 (적게 풀었으면 막대를 흐리게)
function ledgerRow(label, v, extra) {
  const n = v ? v[0] : 0, ok = v ? v[1] : 0, p = pct(n, ok);
  return `<tr class="${n < 5 ? 'is-thin' : ''}">
    <th scope="row">${label}</th>
    <td class="ledger-bar"><span class="meter" aria-hidden="true"><i style="width:${n ? p : 0}%"></i></span></td>
    <td class="num">${n ? p + '%' : '–'}</td>
    <td class="num">${fmt(ok)} / ${fmt(n)}</td>
    <td>${extra === undefined ? gradeOf(v) : extra}</td>
  </tr>`;
}
function ledgerTable(caption, head, rows) {
  return `<table class="ledger"><caption>${caption}</caption>
    <thead><tr><th scope="col">${head}</th><th scope="col"><span class="sr-only">막대</span></th><th scope="col">정답률</th><th scope="col">맞힘 / 풂</th><th scope="col">평가</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`;
}
function renderReport() {
  const L = learnAll(), today = kstDay();
  const total = totalOf(L.k), days = lastDays(L, 7, today), week = days.reduce((s, d) => [s[0] + d.n, s[1] + d.ok], [0, 0]);
  const streak = studyStreak(L, today), studied = Object.keys(L.d).length;
  const who = account.user ? (friends.pub ? friends.pub.name : account.user.name) : '손님';
  $('report-who').textContent = `${who} · ${dayLabel(today, true)} 기준 · ${account.user ? '이 계정의 모든 기기를 더한 기록' : '이 기기의 기록'}`;
  if (!total[0]) {
    $('report-body').innerHTML = '<p class="empty">아직 푼 문제가 없습니다. 미궁이나 연습에서 문제를 풀면 여기에 학습 기록이 쌓입니다.</p>';
    return;
  }
  // 최근 7일 막대 (위: 푼 문제, 진한 부분: 한 번에 맞힌 문제)
  const max = Math.max(1, ...days.map(d => d.n));
  const bars = days.map(d => {
    const t = new Date(d.day * 86400e3), label = `${dayLabel(d.day, true)}: ${d.n}문제 가운데 ${d.ok}문제를 한 번에 맞힘`;
    return `<li aria-label="${label}"><span class="bar-num">${d.n || ''}</span><span class="bar" style="height:${Math.round(d.n / max * 100)}%"><i style="height:${d.n ? Math.round(d.ok / d.n * 100) : 0}%"></i></span><span class="bar-day${d.day === today ? ' is-today' : ''}">${'일월화수목금토'[t.getUTCDay()]}</span></li>`;
  }).join('');
  const weakKinds = weakest(L.k).filter(([, v]) => v[1] < v[0]).slice(0, 2);
  const errs = Object.entries(L.e).sort((a, b) => b[1] - a[1]);
  const errTotal = errs.reduce((s, [, n]) => s + n, 0);
  const advice = weakKinds.length
    ? weakKinds.map(([k, v]) => `<li><b>${KINDS[k].label}</b> 첫 시도 정답률 ${pct(v[0], v[1])}% · <button type="button" class="inline-link" data-act="practice" data-kind="${k}">연습하기</button></li>`).join('')
    : '<li>다섯 번 넘게 푼 유형 가운데 눈에 띄게 약한 유형이 없습니다.</li>';
  $('report-body').innerHTML = `
    <dl class="result-ledger report-sum">
      <div><dt>푼 문제</dt><dd>${fmt(total[0])}</dd></div>
      <div><dt>첫 시도 정답률</dt><dd>${pct(total[0], total[1])}%</dd></div>
      <div><dt>최근 7일</dt><dd>${fmt(week[0])}문제 · ${week[0] ? pct(week[0], week[1]) + '%' : '–'}</dd></div>
      <div><dt>공부한 날</dt><dd>${studied}일${streak > 1 ? ` · ${streak}일째` : ''}</dd></div>
    </dl>
    <h3 class="section-label">최근 7일</h3>
    <ol class="bars" aria-label="최근 7일 푼 문제">${bars}</ol>
    <p class="list-note">막대 높이는 그날 푼 문제 수, 진한 부분은 한 번에 맞힌 문제입니다.</p>
    <h3 class="section-label">더 연습할 유형</h3>
    <ul class="advice">${advice}</ul>
    <h3 class="section-label">유형별</h3>
    ${ledgerTable('유형별 첫 시도 정답률', '유형', Object.keys(KINDS).map(k => ledgerRow(KINDS[k].label, L.k[k])))}
    <h3 class="section-label">난이도별</h3>
    ${ledgerTable('난이도별 첫 시도 정답률', '난이도', Object.keys(LEVELS).map(l => ledgerRow(LEVELS[l], L.l[l])))}
    <h3 class="section-label">단원별</h3>
    ${ledgerTable('단원별 첫 시도 정답률', '단원', Object.keys(UNITS).filter(u => L.u[u]).map(u => ledgerRow(`${UNITS[u].name}<small>${UNITS[u].book}</small>`, L.u[u])))}
    <h3 class="section-label">오답 원인</h3>
    ${errs.length ? `<table class="ledger causes"><caption>틀린 보기의 원인</caption>
      <thead><tr><th scope="col">원인</th><th scope="col"><span class="sr-only">막대</span></th><th scope="col">횟수</th><th scope="col">바로잡는 법</th></tr></thead>
      <tbody>${errs.map(([e, n]) => `<tr><th scope="row">${esc(ERRORS[e].name)}<small>${esc(KINDS[ERRORS[e].kind].label)}</small></th><td class="ledger-bar"><span class="meter is-bad" aria-hidden="true"><i style="width:${Math.round(n / errTotal * 100)}%"></i></span></td><td class="num">${fmt(n)}</td><td class="tip">${esc(ERRORS[e].tip)}</td></tr>`).join('')}</tbody></table>`
      : '<p class="list-note">아직 틀린 보기가 없습니다.</p>'}
    <p class="list-note">평가는 다섯 문제 넘게 푼 것만 매깁니다: 첫 시도 정답률 90% 이상 탁월 · 75% 이상 우수 · 60% 이상 보통 · 그 밑은 노력.</p>`;
}
function printReport() {
  if (state.screen !== 'report') return;
  window.print();
}

/* ───────── 업적 ───────── */
function renderAwards() {
  const L = learnAll(), got = ACHIEVEMENTS.filter(a => L.a[a.id]).length;
  $('awards-meta').textContent = `${ACHIEVEMENTS.length}개 가운데 ${got}개를 얻었습니다. 업적은 기록을 남길 뿐 금화나 물건을 주지 않습니다.`;
  $('awards-list').innerHTML = ACHIEVEMENTS.map(a => {
    const at = L.a[a.id];
    return `<li class="award${at ? ' is-got' : ''}">
      <svg class="award-seal" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="20" cy="20" r="12.5" fill="none" stroke="currentColor" stroke-width=".7" stroke-dasharray="2 3"/>${at ? '<path d="m14 20.5 4 4 8-9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' : '<circle cx="20" cy="20" r="2" fill="currentColor"/>'}</svg>
      <div><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>
      <span class="award-at">${at ? new Date(at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'short', day: 'numeric' }) : '아직'}</span>
    </li>`;
  }).join('');
}
