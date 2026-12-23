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
// 다시 풀 수 있게 보기(o: 글 t · 정답 c · 표시 g · 해설 y), 정답 해설(n), 실마리(h), 진리집합 방의 물음(m)도 적어 둔다
function addNote(room, opt) {
  const list = readNotes().filter(n => !(n.p === room.prop && n.d === room.domain && n.w === opt.text));
  const note = {
    k: room.kind, u: room.unit, d: room.domain, p: room.prop, a: room.answer, w: opt.text, y: opt.why || '', t: Date.now(),
    o: room.options.map(x => ({ t: x.text, c: x.correct ? 1 : 0, g: x.tag || '', y: x.why || '' })), n: room.note || '', h: room.hint || '',
  };
  if (room.mode) note.m = room.mode;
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
function roomFromNote(n) {
  const ask = n.k === 'tset' ? TSET_ASK[n.m] : null;
  return {
    kind: n.k, unit: UNITS[n.u] ? n.u : 'set', domain: n.d || '', prop: n.p, answer: n.a || '',
    note: typeof n.n === 'string' ? n.n : '', hint: typeof n.h === 'string' ? n.h : '',
    eyebrow: ask ? ask.eyebrow : '', prompt: ask ? ask.prompt : '', chip: ask ? ask.chip : '', mode: n.m,
    options: shuffle(n.o.map(o => ({ text: o.t, correct: o.c === 1, tag: typeof o.g === 'string' ? o.g : '', why: typeof o.y === 'string' ? o.y : '' }))),
    status: null, wrongHere: 0, lensUsed: false, key: noteProblem(n),
  };
}
function removeProblem(key) { writeNotes(readNotes().filter(n => noteProblem(n) !== key)); }
let notesArmed = 0;
let notesKind = '';   // 오답 노트에서 고른 유형 ('' = 전체)
function renderNotes() {
  const all = readNotes();
  const kinds = Object.keys(KINDS).filter(k => all.some(n => n.k === k));
  if (notesKind && !kinds.includes(notesKind)) notesKind = '';
  const list = notesKind ? all.filter(n => n.k === notesKind) : all;
  const problems = new Set(list.filter(canRetry).map(noteProblem)).size;
  $('notes-meta').textContent = all.length
    ? `틀린 문제 ${all.length}개 · 이 기기에만 저장되고 최근 ${NOTE_MAX}개까지 남습니다. 다시 풀어 한 번에 맞히면 노트에서 빠집니다.` +
      (all.some(n => !canRetry(n)) ? ' 지난 버전에서 담긴 문제는 보기가 저장되지 않아 다시 풀 수 없습니다.' : '')
    : '미궁이나 연습에서 틀린 문제가 해설과 함께 여기에 모입니다.';
  const bar = $('notes-bar');
  bar.hidden = !all.length;
  bar.innerHTML = !all.length ? '' : `
    ${kinds.length > 1 ? `<div class="filters" role="group" aria-label="유형">${[['', '전체', all.length], ...kinds.map(k => [k, KINDS[k].label, all.filter(n => n.k === k).length])]
      .map(([k, label, c]) => `<button type="button" class="toggle" data-act="notes-filter" data-kind="${k}" aria-pressed="${notesKind === k}">${label} ${c}</button>`).join('')}</div>` : ''}
    <button type="button" class="btn btn-brass btn-sm" data-act="review"${problems ? '' : ' disabled'}>${problems ? `다시 풀기 · ${problems}문제` : '다시 풀 문제 없음'}</button>`;
  const box = $('notes-list');
  box.innerHTML = all.length ? '' : '<p class="empty">아직 틀린 문제가 없습니다.</p>';
  for (const n of list) {
    const el = document.createElement('article');
    el.className = 'frame note';
    el.innerHTML = `
      <div class="note-head"><span class="chip"></span><span class="note-unit"></span><span class="note-date"></span></div>
      <p class="note-d"></p><p class="note-p"></p>
      <dl class="note-dl">
        <div class="note-row bad"><dt>고른 답</dt><dd><span class="note-w"></span><span class="note-why"></span></dd></div>
        <div class="note-row good"><dt>정답</dt><dd class="note-a"></dd></div>
      </dl>
      <div class="note-foot"><button type="button" class="btn btn-text btn-sm" data-act="review" hidden>이 문제 다시 풀기</button><button type="button" class="btn btn-text btn-sm" data-act="practice">이 유형 연습하기</button></div>`;
    el.querySelector('.chip').textContent = KINDS[n.k].label;
    el.querySelector('.note-unit').textContent = unitText(n.u);
    el.querySelector('.note-date').textContent = n.t ? new Date(n.t).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '';
    el.querySelector('.note-d').textContent = n.d || '';
    el.querySelector('.note-d').hidden = !n.d;
    el.querySelector('.note-p').textContent = n.p;
    el.querySelector('.note-w').textContent = n.w;
    el.querySelector('.note-why').textContent = n.y || '';
    el.querySelector('.note-a').textContent = n.a || '';
    el.querySelector('[data-act="practice"]').dataset.kind = n.k;
    if (canRetry(n)) {
      const again = el.querySelector('[data-act="review"]');
      again.hidden = false;
      again.dataset.key = noteProblem(n);
    }
    box.appendChild(el);
  }
  const btn = $('btn-clear-notes');
  btn.hidden = !all.length;
  btn.textContent = notesArmed > Date.now() ? '한 번 더 누르면 모두 지웁니다' : '모두 지우기';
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
