'use strict';

/* ───────── 도전 모드 화면 ─────────
   weekly.<기록>: { hist: { 주 번호: { r: 결과, c: 지난 방, w: 오답, s: 점수 } } } (이 기기에만) */
const WEEKLY_RESULT = { perfect: '완벽 완주', clear: '완주', fail: '탈락', abandon: '포기', left: '중단' };
function weeklyKey() { return LS_PREFIX + 'weekly.' + slotName(); }
function readWeekly() {
  const raw = readJSON(weeklyKey()), hist = {};
  if (raw.hist && typeof raw.hist === 'object') {
    for (const [k, v] of Object.entries(raw.hist)) {
      if (!/^\d{1,5}$/.test(k) || !v || !WEEKLY_RESULT[v.r]) continue;
      hist[k] = { r: v.r, c: clampInt(v.c, WEEKLY_ROOMS), w: clampInt(v.w, 99), s: clampInt(v.s, 999) };
    }
  }
  return { hist };
}
function writeWeekly(w) {
  const keep = weekOf(kstDay()) - 12;
  for (const k of Object.keys(w.hist)) if (Number(k) < keep) delete w.hist[k];
  writeJSON(weeklyKey(), w);
}
function weeklyLine(h) { return `${WEEKLY_RESULT[h.r]} · 방 ${h.c}/${WEEKLY_ROOMS} · ${h.s}점`; }

function renderModes() {
  const L = learnAll(), week = weekOf(kstDay()), h = readWeekly().hist[week];
  const best = m => (L.b[m] ? `최고 ${scoreText(m, L.b[m])}` : '아직 기록 없음');
  const row = (mode, title, rules, sub, action, label) => `
    <article class="frame mode-card" data-mode="${mode}">
      <div class="mode-head">
        <h3>${title}</h3>
        <span class="mode-best">${sub}</span>
      </div>
      <p class="mode-rules">${rules}</p>
      <div class="mode-foot">
        <button type="button" class="btn btn-brass btn-sm" ${action} id="btn-mode-${mode}">${label}</button>
        ${RANKED_MODES.includes(mode) || mode === 'weekly' ? `<button type="button" class="btn btn-text btn-sm" data-act="ranks-open" data-board="${mode}">순위 보기</button>` : ''}
      </div>
    </article>`;
  $('modes-season').textContent = `${seasonLabel(seasonOf())} 시즌 · ${weekLabel(week)} 주`;
  $('modes-list').innerHTML = [
    row('weekly', '주간 챌린지', `이번 주 모든 사람에게 같은 열 개의 방이 나옵니다. 난이도가 차례로 오르고, 마지막 세 방은 한 명제로 대우 → 역 → 역의 참 · 거짓을 묻는 수문장입니다. 열쇠 3개, 물건 없이 풉니다. 이번 주 첫 도전만 금화와 순위에 들어갑니다.`,
      h ? `이번 주 ${weeklyLine(h)}` : '이번 주 아직 도전하지 않음', 'data-act="mode-enter" data-mode="weekly"', h ? '다시 풀기 (금화 없이)' : '주간 챌린지 들어가기'),
    row('endless', '무한 미궁', '열쇠가 남아 있는 한 방이 끝없이 이어지고, 내려갈수록 어려워집니다. 방 네 개마다 수문장이 지킵니다. 입장 전에 상점 물건을 챙길 수 있습니다.',
      best('endless'), 'data-act="mode-endless"', '입장 준비'),
    row('survival', '생존 모드', '열쇠 하나로 시작합니다. 한 번 틀리면 끝이고, 방을 지날수록 빠르게 어려워집니다. 물건을 쓸 수 없습니다.',
      best('survival'), 'data-act="mode-enter" data-mode="survival"', '생존 모드 시작'),
    row('time', '시간 제한 도전', `${TIME_LIMIT}초 동안 몇 문제를 맞히는지 겨룹니다. 방마다 한 번만 고를 수 있고, 틀리면 ${TIME_PENALTY}초가 줄어듭니다. 해설을 읽는 동안에는 시계가 멈춥니다.`,
      best('time'), 'data-act="mode-enter" data-mode="time"', '시간 제한 도전 시작'),
  ].join('');
}

// 입장 준비 화면: 미궁(다섯 방)과 무한 미궁이 같이 쓴다
function openBrief(mode) {
  state.briefMode = mode === 'endless' ? 'endless' : 'maze';
  navigate('brief');
}
function renderBriefMode() {
  const endless = state.briefMode === 'endless';
  $('brief-title').textContent = endless ? '무한 미궁 입장 전에' : '입장 전에';
  $('brief-rules').innerHTML = endless ? `
    <div><dt>열쇠</dt><dd>3개로 시작합니다. 틀릴 때마다 하나를 잃고, 모두 잃으면 거기서 끝납니다.</dd></div>
    <div><dt>방</dt><dd>끝없이 이어지고 내려갈수록 어려워집니다(입문 → 심화). 방 네 개마다 한 명제로 대우 → 역 → 역의 참 · 거짓을 묻는 수문장이 나옵니다.</dd></div>
    <div><dt>금화</dt><dd>앞의 다섯 방까지만 정답 10 · 첫 시도 +5. 방 10개를 지나면 탈출 +30, 틀리지 않았으면 +20</dd></div>
    <div><dt>순위</dt><dd>지나온 방 수로 이번 시즌(한 달) 순위에 오릅니다.</dd></div>` : `
    <div><dt>열쇠</dt><dd>3개로 시작합니다. 틀릴 때마다 하나를 잃고, 모두 잃으면 미궁에 갇힙니다.</dd></div>
    <div><dt>방</dt><dd>모두 다섯 개입니다. 대우를 찾는 방을 중심으로 역 찾기, 부정, 필요·충분조건, 반례, 참·거짓, 진리집합 방이 섞여 나오고, 마지막 방은 ‘그리고’·‘또는’이 섞인 명제입니다. 문제는 매번 무작위로 바뀝니다.</dd></div>
    <div><dt>금화</dt><dd>정답 10 · 첫 시도 +5 · 탈출 +30 · 열쇠를 하나도 잃지 않으면 +20</dd></div>`;
  $('brief-enter').textContent = endless ? '무한 미궁 들어가기' : '미궁 진입하기';
  $('brief-back').dataset.go = endless ? 'modes' : 'menu';
}
