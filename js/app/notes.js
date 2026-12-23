'use strict';

/* ───────── 오답 노트 (이 기기에만, 기록마다 따로) ───────── */
const NOTE_MAX = 50;
function notesKey() { return LS_PREFIX + 'notes.' + slotName(); }
function readNotes() {
  try {
    const list = JSON.parse(localStorage.getItem(notesKey()));
    return Array.isArray(list) ? list.filter(n => n && typeof n.p === 'string' && typeof n.w === 'string' && KINDS[n.k]) : [];
  } catch (e) { return []; }
}
function writeNotes(list) {
  try { localStorage.setItem(notesKey(), JSON.stringify(list.slice(0, NOTE_MAX))); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
}
// 틀린 보기를 맨 위에 적는다. 같은 문제에서 같은 보기를 또 틀리면 위로 올리기만 한다.
// 다시 풀 수 있게 보기(o: 글 t · 정답 c · 표시 g · 해설 y · 원인 e), 정답 해설(n), 실마리(h), 진리집합 방의 물음(m)도 적어 둔다.
// 비슷한 문제를 내려고 난이도(l), 오답 원인(e), 문제 번호(q), 생성기 번호(gi), 문항 열쇠(ik)도 적는다 (5.0.0부터)
function addNote(room, opt) {
  const list = readNotes().filter(n => !(n.p === room.prop && n.d === room.domain && n.w === opt.text));
  const note = {
    k: room.kind, u: room.unit, d: room.domain, p: room.prop, a: room.answer, w: opt.text, y: opt.why || '', t: Date.now(),
    o: room.options.map(x => {
      const o = { t: x.text, c: x.correct ? 1 : 0, g: x.tag || '', y: x.why || '' };
      if (x.e) o.e = x.e;
      return o;
    }), n: room.note || '', h: room.hint || '',
  };
  if (room.mode) note.m = room.mode;
  if (LEVELS[room.lv]) note.l = room.lv;
  if (ERRORS[opt.e]) note.e = opt.e;
  if (room.qid) note.q = room.qid;
  if (room.gid) note.gi = room.gid;
  if (room.item) note.ik = itemKey(room.item);
  else if (room.ik) note.ik = room.ik;
  list.unshift(note);
  writeNotes(list);
}
// 같은 문제(유형 · 범위 · 명제 · 정답이 같은 것)를 하나로 묶는 열쇠
function noteProblem(n) { return [n.k, n.d, n.p, n.a].join('|'); }
// 보기가 적혀 있는 노트만 다시 풀 수 있다 (4.3.0보다 먼저 담긴 노트에는 보기가 없다)
function canRetry(n) {
  return Array.isArray(n.o) && n.o.length >= 2 && n.o.length <= 4 && n.o.every(o => o && typeof o.t === 'string') &&
    n.o.filter(o => o.c === 1).length === 1 && (n.k !== 'tset' || !!TSET_ASK[n.m]);
}
// 지난 버전 노트의 난이도: 문제 은행에서 같은 명제를 찾아 본다 (못 찾으면 기본)
let propLevels = null;
function noteLevel(n) {
  if (LEVELS[n.l]) return Number(n.l);
  if (!propLevels) {
    propLevels = new Map();
    for (const list of Object.values(BANK)) for (const it of list) if (it.p) propLevels.set(`“${it.p}”`, it.lv || 2);
  }
  return propLevels.get(n.p) || 2;
}
function roomFromNote(n) {
  const ask = n.k === 'tset' ? TSET_ASK[n.m] : null;
  return {
    kind: n.k, unit: UNITS[n.u] ? n.u : 'set', lv: noteLevel(n), qid: typeof n.q === 'string' ? n.q : '', gid: typeof n.gi === 'string' ? n.gi : '',
    ik: typeof n.ik === 'string' ? n.ik : '', domain: n.d || '', prop: n.p, answer: n.a || '',
    note: typeof n.n === 'string' ? n.n : '', hint: typeof n.h === 'string' ? n.h : '',
    eyebrow: ask ? ask.eyebrow : '', prompt: ask ? ask.prompt : '', chip: ask ? ask.chip : '', mode: n.m,
    options: shuffle(n.o.map(o => ({ text: o.t, correct: o.c === 1, tag: typeof o.g === 'string' ? o.g : '', why: typeof o.y === 'string' ? o.y : '', e: ERRORS[o.e] ? o.e : '' }))),
    status: null, wrongHere: 0, lensUsed: false, key: noteProblem(n),
  };
}
// 노트 한 줄로 비슷한 문제를 낼 조건
function noteSpec(n) {
  return { kind: n.k, lv: noteLevel(n), unit: UNITS[n.u] ? n.u : '', gid: typeof n.gi === 'string' ? n.gi : '', mode: n.m || '', key: typeof n.ik === 'string' ? n.ik : '' };
}
function removeProblem(key) { writeNotes(readNotes().filter(n => noteProblem(n) !== key)); }

/* ───────── 거르기 · 정렬 ───────── */
let notesArmed = 0;
const notesF = { kind: '', unit: '', lv: '', err: '', period: '', sort: 'new' };
let notesKind = '';   // (지난 버전과 같은 이름: 고른 유형)
function filteredNotes() {
  const now = Date.now(), f = notesF;
  let list = readNotes().filter(n =>
    (!f.kind || n.k === f.kind) && (!f.unit || n.u === f.unit) && (!f.lv || String(noteLevel(n)) === f.lv)
    && (!f.err || noteError(n) === f.err) && (!f.period || (n.t && now - n.t <= Number(f.period) * 86400e3)));
  if (f.sort === 'old') list = list.reverse();
  else if (f.sort === 'kind') list.sort((a, b) => Object.keys(KINDS).indexOf(a.k) - Object.keys(KINDS).indexOf(b.k) || (b.t || 0) - (a.t || 0));
  else if (f.sort === 'lv') list.sort((a, b) => noteLevel(b) - noteLevel(a) || (b.t || 0) - (a.t || 0));
  return list;
}
function setNoteFilter(key, value) {
  if (!(key in notesF)) return;
  notesF[key] = String(value || '');
  if (key === 'kind') notesKind = notesF.kind;
  renderNotes();
}
function noteSelect(key, label, options, all) {
  const opts = options.map(([v, t, c]) => `<option value="${esc(v)}"${notesF[key] === String(v) ? ' selected' : ''}>${esc(t)}${c === undefined ? '' : ` (${c})`}</option>`).join('');
  return `<label class="nf"><span>${label}</span><select class="select select-sm" data-nf="${key}">${all === false ? '' : `<option value="">${all || '전체'}</option>`}${opts}</select></label>`;
}
function renderNotes() {
  const all = readNotes();
  if (notesKind !== notesF.kind) notesF.kind = notesKind;
  const count = (fn, v) => all.filter(n => fn(n) === v).length;
  const kinds = Object.keys(KINDS).filter(k => all.some(n => n.k === k));
  const units = Object.keys(UNITS).filter(u => all.some(n => n.u === u));
  const errs = Object.keys(ERRORS).filter(e => all.some(n => noteError(n) === e));
  for (const [key, ok] of [['kind', kinds], ['unit', units], ['err', errs]]) if (notesF[key] && !ok.includes(notesF[key])) notesF[key] = '';
  notesKind = notesF.kind;
  const list = filteredNotes();
  const problems = new Set(list.filter(canRetry).map(noteProblem)).size;
  const filtered = list.length !== all.length;
  $('notes-meta').textContent = all.length
    ? `틀린 문제 ${all.length}개${filtered ? ` 가운데 ${list.length}개를 보고 있습니다` : ''} · 이 기기에만 저장되고 최근 ${NOTE_MAX}개까지 남습니다. 다시 풀어 한 번에 맞히면 노트에서 빠집니다.` +
      (all.some(n => !canRetry(n)) ? ' 지난 버전에서 담긴 문제 가운데 보기가 저장되지 않은 것은 다시 풀 수 없고, 비슷한 문제는 풀 수 있습니다.' : '')
    : '미궁이나 연습에서 틀린 문제가 해설과 함께 여기에 모입니다.';
  // 오답 원인 요약 (지금 보고 있는 노트에서)
  const causes = {};
  for (const n of list) { const e = noteError(n); if (e) causes[e] = (causes[e] || 0) + 1; }
  const top = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const bar = $('notes-bar');
  bar.hidden = !all.length;
  bar.innerHTML = !all.length ? '' : `
    <div class="note-filters">
      ${noteSelect('kind', '유형', kinds.map(k => [k, KINDS[k].label, count(n => n.k, k)]))}
      ${noteSelect('unit', '단원', units.map(u => [u, UNITS[u].name, count(n => n.u, u)]))}
      ${noteSelect('lv', '난이도', Object.keys(LEVELS).map(l => [l, LEVELS[l], count(n => String(noteLevel(n)), l)]).filter(x => x[2]))}
      ${noteSelect('err', '오답 원인', errs.map(e => [e, ERRORS[e].name, count(noteError, e)]))}
      ${noteSelect('period', '기간', [['7', '최근 7일'], ['30', '최근 30일']])}
      ${noteSelect('sort', '정렬', [['new', '최근 것부터'], ['old', '오래된 것부터'], ['kind', '유형 순서'], ['lv', '어려운 것부터']], false)}
    </div>
    ${top.length ? `<p class="note-causes"><b>자주 한 실수</b> ${top.map(([e, c]) => `${esc(ERRORS[e].name)} ${c}`).join(' · ')}</p>` : ''}
    <div class="notes-actions">
      <button type="button" class="btn btn-brass btn-sm" data-act="review"${problems ? '' : ' disabled'}>${problems ? `다시 풀기 · ${problems}문제` : '다시 풀 문제 없음'}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-act="notes-similar"${list.length ? '' : ' disabled'}>비슷한 문제 풀기${list.length ? ` · ${Math.min(list.length, 5)}문제` : ''}</button>
      ${filtered ? '<button type="button" class="btn btn-text btn-sm" data-act="notes-reset">거르기 풀기</button>' : ''}
    </div>`;
  const box = $('notes-list');
  box.innerHTML = !all.length ? '<p class="empty">아직 틀린 문제가 없습니다.</p>' : !list.length ? '<p class="empty">고른 조건에 맞는 노트가 없습니다.</p>' : '';
  list.forEach(n => {
    const el = document.createElement('article');
    el.className = 'frame note';
    const e = noteError(n), lv = noteLevel(n);
    el.innerHTML = `
      <div class="note-head"><span class="chip"></span><span class="note-lv lv lv-${lv}">${LEVELS[lv]}</span><span class="note-unit"></span><span class="note-date"></span></div>
      <p class="note-d"></p><p class="note-p"></p>
      <dl class="note-dl">
        <div class="note-row bad"><dt>고른 답</dt><dd><span class="note-w"></span><span class="note-why"></span>${e ? '<span class="note-cause"></span>' : ''}</dd></div>
        <div class="note-row good"><dt>정답</dt><dd class="note-a"></dd></div>
      </dl>
      <div class="note-foot"><button type="button" class="btn btn-text btn-sm" data-act="review" hidden>이 문제 다시 풀기</button><button type="button" class="btn btn-text btn-sm" data-act="note-similar">비슷한 문제</button><button type="button" class="btn btn-text btn-sm" data-act="practice">이 유형 연습하기</button></div>`;
    el.querySelector('.chip').textContent = KINDS[n.k].label;
    el.querySelector('.note-unit').textContent = unitText(n.u);
    el.querySelector('.note-date').textContent = n.t ? new Date(n.t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '';
    el.querySelector('.note-d').textContent = n.d || '';
    el.querySelector('.note-d').hidden = !n.d;
    el.querySelector('.note-p').textContent = n.p;
    el.querySelector('.note-w').textContent = n.w;
    el.querySelector('.note-why').textContent = n.y || '';
    if (e) el.querySelector('.note-cause').textContent = `오답 원인 · ${ERRORS[e].name}: ${ERRORS[e].tip}`;
    el.querySelector('.note-a').textContent = n.a || '';
    el.querySelector('[data-act="practice"]').dataset.kind = n.k;
    el.querySelector('[data-act="note-similar"]').dataset.key = noteProblem(n);
    if (canRetry(n)) {
      const again = el.querySelector('[data-act="review"]');
      again.hidden = false;
      again.dataset.key = noteProblem(n);
    }
    box.appendChild(el);
  });
  const btn = $('btn-clear-notes');
  btn.hidden = !all.length;
  btn.textContent = notesArmed > Date.now() ? '한 번 더 누르면 모두 지웁니다' : '모두 지우기';
}
// 노트에서 비슷한 문제 풀기: key가 있으면 그 문제와 비슷한 것 셋, 없으면 지금 보고 있는 노트에서 다섯
function notesSimilar(key) {
  const list = key ? readNotes().filter(n => noteProblem(n) === key) : filteredNotes();
  if (!list.length) return;
  const specs = key ? [0, 1, 2].map(() => noteSpec(list[0])) : list.slice(0, 5).map(noteSpec);
  startSimilar(specs, 'notes');
}
function clearNotes() {
  if (notesArmed > Date.now()) {
    notesArmed = 0;
    writeNotes([]);
    renderNotes();
    toast('오답 노트를 비웠습니다.');
    return;
  }
  notesArmed = Date.now() + 3000;
  renderNotes();
  setTimeout(() => { if (state.screen === 'notes') renderNotes(); }, 3100);
}
