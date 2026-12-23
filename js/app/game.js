'use strict';

/* ───────── 도전 ───────── */
function toggleTake(id) {
  if (!CARRY.includes(id) || profile.items[id] <= 0) return;
  state.take[id] = !state.take[id];
  renderBrief();
}

// 로그인 상태를 확인하기 전에 시작하면 그 판의 기록이 손님 쪽에 쌓이므로 잠깐 기다린다.
// 기다리는 동안 다른 화면으로 갔으면 false (시작하지 않는다)
async function waitSettled(btn) {
  if (account.settled) return true;
  const screen = state.screen;
  state.entering = true;
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '계정 확인 중…';
  const until = Date.now() + 5000;
  while (!account.settled && Date.now() < until) await new Promise(r => setTimeout(r, 100));
  btn.disabled = false;
  btn.textContent = label;
  state.entering = false;
  return state.screen === screen && !state.run;
}

async function enterMaze() {
  if (state.run || state.entering) return;
  if (!(await waitSettled(document.querySelector('[data-act="enter"]')))) return;
  const extra = Math.max(0, Math.min(state.extra, profile.items.key, MAX_EXTRA_KEYS));
  profile.items.key -= extra;
  // 가져가기로 고른 물건을 하나씩 꺼낸다
  const carried = {};
  for (const id of CARRY) {
    carried[id] = !!state.take[id] && profile.items[id] > 0;
    if (carried[id]) profile.items[id] -= 1;
  }
  if (extra || CARRY.some(id => carried[id])) commit();
  state.extra = Math.min(state.extra, profile.items.key);
  for (const id of CARRY) state.take[id] = state.take[id] && profile.items[id] > 0;   // 남은 게 있으면 다음에도 챙긴다
  state.run = {
    rooms: buildRooms(), idx: 0, hp: BASE_KEYS + extra, maxHp: BASE_KEYS + extra,
    wrong: 0, cleared: 0, earned: { correct: 0, firstTry: 0 }, locked: false, buttons: [], over: false,
    shield: carried.shield, revive: carried.revive, candle: carried.candle,
  };
  renderRoom();
  show('game');
}

// 오늘의 미궁: 날짜로 정한 난수로 방을 만들어 누구에게나 같은 다섯 방을 낸다. 물건 없이 열쇠 3개.
// 오늘 처음 들어갈 때만 금화와 기록이 쌓인다. 들어가는 순간 '중단'으로 적어 두므로, 도중에 창을 닫고 다시 열어도 첫 도전은 한 번뿐이다
async function enterDaily() {
  if (state.run || state.entering) return;
  if (!(await waitSettled($('btn-daily')))) return;
  const day = giftDay();
  const d = readDaily();
  const counted = !d.hist[day];
  if (counted) {
    d.hist[day] = { r: 'left', w: 0, c: 0, m: '' };
    writeDaily(d);
  }
  state.run = {
    daily: { day, counted }, rooms: withSeed(dailySeed(day), buildRooms), idx: 0, hp: BASE_KEYS, maxHp: BASE_KEYS,
    wrong: 0, cleared: 0, earned: { correct: 0, firstTry: 0 }, locked: false, buttons: [], over: false,
    shield: false, revive: false, candle: false,
  };
  renderRoom();
  show('game');
}

function renderHud(hit) {
  const run = state.run;
  const practice = !!run.practice;
  for (const id of ['doors', 'charms', 'keys', 'run-purse']) $(id).hidden = practice;
  $('tally').hidden = !practice;
  if (practice) {
    // 연습: 열쇠 · 금화 대신 푼 문제 수를 보여 준다
    // 오답 다시 풀기: 노트에서 꺼낸 문제를 차례로 푼다
    if (run.review) {
      $('room-title').textContent = '오답 다시 풀기';
      $('room-of').textContent = `· ${KINDS[run.rooms[run.idx].kind].label} · ${run.idx + 1} / ${run.rooms.length}`;
    } else {
      $('room-title').textContent = '연습';
      $('room-of').textContent = `· ${KINDS[run.practice].label} · ${run.idx + 1}번째 문제`;
    }
    $('tally').textContent = `한 번에 맞힘 ${run.firstTry} / ${run.cleared}`;
    return;
  }
  $('room-title').innerHTML = `방 <span class="num">${ROMAN[run.idx]}</span>`;
  $('room-of').textContent = `/ ${ROMAN[run.rooms.length - 1]}` + (run.daily ? ' · 오늘의 미궁' : '');
  $('run-purse').hidden = !paysCoins(run);
  $('doors').innerHTML = run.rooms.map((r, k) => {
    const cls = [r.status === 'ok' ? 'is-done' : '', r.status === 'fail' ? 'is-failed' : '', k === run.idx && !r.status ? 'is-current' : ''].join(' ').trim();
    const label = r.status === 'ok' ? '통과' : r.status === 'fail' ? '실패' : k === run.idx ? '지금 방' : '남은 방';
    return `<li class="${cls}" aria-label="방 ${ROMAN[k]} ${label}"></li>`;
  }).join('');
  const charms = CARRY.filter(id => run[id]);
  $('charms').innerHTML = charms.map(id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`).join('') +
    (charms.length ? `<span class="sr-only">지닌 물건: ${charms.map(id => WARES[id].name).join(', ')}</span>` : '');
  const keys = $('keys');
  keys.innerHTML = Array.from({ length: run.maxHp }, (_, k) =>
    `<svg class="${k < run.hp ? '' : 'is-lost'}" aria-hidden="true"><use href="#i-key"/></svg>`).join('') +
    `<span class="sr-only">남은 열쇠 ${run.hp}개</span>`;
  if (hit) {
    keys.classList.remove('hit');
    void keys.offsetWidth;
    keys.classList.add('hit');
  }
  $('run-purse').innerHTML = purseHTML(run.earned.correct + run.earned.firstTry, '+');
}

function renderRoom() {
  const run = state.run;
  const room = run.rooms[run.idx];
  run.locked = false;
  // 앞 화면의 버튼을 연달아 누른 손가락이 새 방의 보기를 바로 누르지 않도록 잠깐 입력을 막는다
  state.lockUntil = Date.now() + 450;
  renderHud();
  const kind = KINDS[room.kind];
  $('room-eyebrow').innerHTML = room.eyebrow || kind.eyebrow;
  $('prompt-text').innerHTML = room.prompt || kind.prompt;
  $('prompt-chip').textContent = room.chip || kind.chip;
  const unit = UNITS[room.unit];
  $('unit-tag').innerHTML = `<b>${unit.book}</b>${unit.name}`;
  $('domain').textContent = room.domain;
  $('domain').hidden = !room.domain;
  $('prop').textContent = room.prop;
  $('hint-text').textContent = room.hint;
  $('hint').hidden = !(run.candle && room.hint);
  // 연습에서는 렌즈를 쓰지 않고, 실마리를 원할 때 볼 수 있다. 오늘의 미궁은 물건 없이 푼다
  $('btn-lens').hidden = !!run.practice || !!run.daily;
  $('btn-hint').hidden = !run.practice || !room.hint;
  $('btn-hint').disabled = false;
  $('keyhole').classList.remove('is-open');

  const box = $('choices');
  box.innerHTML = '';
  run.buttons = room.options.map((opt, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'choice';
    b.innerHTML = `<span class="seal" aria-hidden="true">${SEALS[k]}</span><span class="choice-body"><span class="choice-text"></span><span class="tag" hidden></span></span>`;
    b.querySelector('.choice-text').textContent = opt.text;
    b.querySelector('.tag').textContent = opt.tag;
    b.addEventListener('click', () => answer(b, opt));
    box.appendChild(b);
    return { b, opt };
  });
  const v = $('verdict');
  v.hidden = true;
  v.innerHTML = '';
  resetAbandon();
  updateLens();
}

function revealTag(b) { b.querySelector('.tag').hidden = false; }

function answer(btn, opt) {
  const run = state.run;
  if (!run || run.locked || btn.disabled || Date.now() < state.lockUntil) return;
  const room = run.rooms[run.idx];
  if (!room.tried) { room.tried = true; recordTry(room.kind, !!opt.correct); }   // 유형별 첫 시도 정답률
  btn.disabled = true;   // 같은 오답을 다시 눌러 열쇠를 또 잃지 않도록
  revealTag(btn);
  if (!opt.correct) addNote(room, opt);
  if (run.practice) { answerPractice(btn, opt, room); return; }

  if (opt.correct) {
    run.locked = true;
    room.status = 'ok';
    btn.classList.add('is-correct');
    run.buttons.forEach(({ b }) => { b.disabled = true; revealTag(b); });
    const first = room.wrongHere === 0;
    run.earned.correct += REWARD.correct;
    if (first) run.earned.firstTry += REWARD.firstTry;
    run.cleared += 1;
    $('keyhole').classList.add('is-open');
    glint();
    renderHud();
    const last = run.idx === run.rooms.length - 1;
    showVerdict({
      kind: 'ok', mark: 'Apertum',
      title: '정답! 논리 회로가 일치하여 잠금 장치가 해제되었습니다.',
      desc: room.note,
      reward: paysCoins(run) ? REWARD.correct + (first ? REWARD.firstTry : 0) : 0,
      bonus: first,
      action: last ? '미궁 탈출하기' : '다음 방으로',
      onAction: last ? () => finishRun('clear') : nextRoom,
    });
  } else {
    run.wrong += 1;
    room.wrongHere += 1;
    btn.classList.add('is-wrong');
    // 보호의 인장은 첫 실수를 막고, 불사조 깃털은 열쇠를 모두 잃었을 때 하나를 되살린다
    let charm = '';
    if (run.shield) {
      run.shield = false;
      charm = '보호의 인장이 깨지며 열쇠를 지켜 주었습니다. ';
    } else {
      run.hp -= 1;
      if (run.hp <= 0 && run.revive) {
        run.revive = false;
        run.hp = 1;
        charm = '불사조 깃털이 타올라 열쇠 하나가 되살아났습니다. ';
      }
    }
    renderHud(!charm.startsWith('보호'));
    const why = charm + opt.why;
    if (run.hp <= 0) {
      run.locked = true;
      room.status = 'fail';
      // 열쇠를 모두 잃으면 정답을 점선으로 알려 준다
      run.buttons.forEach(({ b, opt: o }) => {
        b.disabled = true;
        revealTag(b);
        if (o.correct) b.classList.add('is-answer');
      });
      renderHud();
      showVerdict({
        kind: 'bad', mark: 'Clausum',
        title: '오답! 잘못된 조건 논리로 기계 시스템이 오작동했습니다.',
        desc: why + ` 열쇠를 모두 잃었습니다. 점선으로 표시된 보기가 정답(${KINDS[room.kind].label})입니다.`,
        action: '결과 보기',
        onAction: () => finishRun('fail'),
      });
    } else {
      showVerdict({
        kind: 'bad', mark: 'Clausum',
        title: '오답! 잘못된 조건 논리로 기계 시스템이 오작동했습니다.',
        desc: why + ` 남은 열쇠는 ${run.hp}개입니다. 다른 열쇠를 골라 보세요.`,
      });
      $('choices').focus({ preventScroll: true });
    }
  }
  updateLens();
}

// 연습: 열쇠를 잃지 않고 금화도 없다. 맞히면 같은 유형의 다음 문제로 넘어간다
// 오답 다시 풀기: 한 번에 맞힌 문제는 오답 노트에서 빼고, 다시 틀린 문제는 노트에 남긴다
function answerPractice(btn, opt, room) {
  const run = state.run;
  if (opt.correct) {
    run.locked = true;
    room.status = 'ok';
    btn.classList.add('is-correct');
    run.buttons.forEach(({ b }) => { b.disabled = true; revealTag(b); });
    run.cleared += 1;
    if (room.wrongHere === 0) run.firstTry += 1;
    $('keyhole').classList.add('is-open');
    glint();
    renderHud();
    let title = room.wrongHere ? '정답입니다.' : '정답! 한 번에 맞혔습니다.';
    if (run.review) {
      if (room.wrongHere) title = '정답입니다. 이 문제는 오답 노트에 남겨 둡니다.';
      else { removeProblem(room.key); title = '정답! 한 번에 맞혀 오답 노트에서 뺐습니다.'; }
    }
    const last = run.review && run.idx === run.rooms.length - 1;
    showVerdict({ kind: 'ok', mark: 'Apertum', title, desc: room.note, action: last ? '오답 노트로' : '다음 문제', onAction: last ? finishPractice : nextPractice });
  } else {
    run.wrong += 1;
    room.wrongHere += 1;
    btn.classList.add('is-wrong');
    showVerdict({ kind: 'bad', mark: 'Clausum', title: '오답입니다. 다시 골라 보세요.', desc: opt.why + (run.review ? ' 이 문제는 오답 노트에 남겨 둡니다.' : ' 이 문제는 오답 노트에 담았습니다.') });
    $('choices').focus({ preventScroll: true });
  }
}
function startPractice(kind) {
  if (state.run || !ROOM_MAKERS[kind]) return;
  state.run = {
    practice: kind, rooms: [ROOM_MAKERS[kind]()], idx: 0, hp: 1, maxHp: 1,
    wrong: 0, cleared: 0, firstTry: 0, earned: { correct: 0, firstTry: 0 }, locked: false, buttons: [], over: false,
    shield: false, revive: false, candle: false,
  };
  renderRoom();
  show('game');
}
// 오답 노트의 문제를 다시 푼다. key가 있으면 그 문제 하나만, 없으면 지금 고른 유형의 다시 풀 수 있는 문제 모두 (최근 것부터)
function startReview(key) {
  if (state.run) return;
  const seen = new Set(), rooms = [];
  for (const n of readNotes()) {
    if (!canRetry(n)) continue;
    const k = noteProblem(n);
    if (seen.has(k) || (key ? k !== key : notesKind && n.k !== notesKind)) continue;
    seen.add(k);
    rooms.push(roomFromNote(n));
  }
  if (!rooms.length) { toast('다시 풀 수 있는 문제가 없습니다.'); renderNotes(); return; }
  state.run = {
    practice: 'review', review: true, rooms, idx: 0, hp: 1, maxHp: 1,
    wrong: 0, cleared: 0, firstTry: 0, earned: { correct: 0, firstTry: 0 }, locked: false, buttons: [], over: false,
    shield: false, revive: false, candle: false,
  };
  renderRoom();
  show('game');
}
function nextPractice() {
  const run = state.run;
  if (!run || !run.practice) return;
  if (run.review) {
    if (run.idx + 1 >= run.rooms.length) { finishPractice(); return; }
  } else run.rooms.push(ROOM_MAKERS[run.practice]());
  run.idx += 1;
  renderRoom();
  window.scrollTo({ top: 0, behavior: scrollMode() });
  $('room-title').focus({ preventScroll: true });
}
function finishPractice() {
  const run = state.run;
  if (!run || !run.practice) return;
  state.run = null;
  if (run.review) {
    navigate('notes');
    toast(run.cleared
      ? `${run.cleared}문제를 다시 풀었고, 그중 한 번에 맞힌 ${run.firstTry}문제를 오답 노트에서 뺐습니다.`
      : '다시 풀기를 마쳤습니다.');
  } else {
    navigate('practice');
    toast(run.cleared
      ? `연습을 마쳤습니다. ${run.cleared}문제를 풀었고, 그중 ${run.firstTry}문제를 한 번에 맞혔습니다.`
      : '연습을 마쳤습니다.');
  }
  applyPendingAuth();
}
// 도전 중에 바뀐 로그인 상태를 이제 반영
function applyPendingAuth() {
  if (!pendingAuth) return;
  const p = pendingAuth;
  pendingAuth = null;
  onUser(p.user);
}

function showVerdict({ kind, mark, title, desc, reward, bonus, action, onAction }) {
  const v = $('verdict');
  v.className = 'verdict ' + kind;
  v.innerHTML = '';
  const add = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.textContent = text;
    v.appendChild(el);
    return el;
  };
  add('p', 'verdict-mark', mark);
  add('p', 'verdict-title', title);
  add('p', 'verdict-desc', desc);
  if (reward) {
    const r = document.createElement('p');
    r.className = 'verdict-reward purse';
    r.innerHTML = purseHTML(reward, '+') + (bonus ? '<small>첫 시도 보너스 포함</small>' : '');
    v.appendChild(r);
  }
  let btn = null;
  if (action) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-brass';
    btn.textContent = action;
    btn.addEventListener('click', onAction, { once: true });
    v.appendChild(btn);
  }
  v.hidden = false;
  void v.offsetWidth;
  v.classList.add('pop');
  revealInViewport(v);
  if (btn) btn.focus({ preventScroll: true });
}

function nextRoom() {
  const run = state.run;
  if (!run || run.over) return;
  run.idx += 1;
  renderRoom();
  window.scrollTo({ top: 0, behavior: scrollMode() });
  $('room-title').focus({ preventScroll: true });
}

function updateLens() {
  const run = state.run;
  const btn = $('btn-lens');
  $('lens-count').textContent = profile.items.lens;
  if (!run) return;
  const room = run.rooms[run.idx];
  const targets = run.buttons.filter(({ b, opt }) => !opt.correct && !b.disabled);
  btn.disabled = profile.items.lens <= 0 || run.locked || room.lensUsed || targets.length === 0;
}
function useLens() {
  const run = state.run;
  if (!run || run.practice || run.daily || run.locked || Date.now() < state.lockUntil) return;
  const room = run.rooms[run.idx];
  const targets = run.buttons.filter(({ b, opt }) => !opt.correct && !b.disabled);
  if (room.lensUsed || profile.items.lens <= 0 || !targets.length) return;
  const { b } = pick(targets);
  b.disabled = true;
  b.classList.add('is-struck');
  revealTag(b);
  room.lensUsed = true;
  profile.items.lens -= 1;
  commit();
  updateLens();
  toast('통찰의 렌즈가 오답 하나를 지웠습니다.');
}

function resetAbandon() {
  const btn = $('btn-abandon');
  clearTimeout(btn._timer);
  btn.dataset.armed = '';
  const run = state.run;
  btn.textContent = run && run.review ? '그만 풀기' : run && run.practice ? '연습 끝내기' : '포기하기';
}
function onAbandon() {
  const run = state.run;
  if (!run || Date.now() < state.lockUntil) return;
  if (run.practice) { finishPractice(); return; }   // 연습은 잃을 것이 없으니 바로 끝낸다
  const btn = $('btn-abandon');
  if (btn.dataset.armed === '1') {
    resetAbandon();
    // 이미 열쇠를 다 잃었거나 마지막 문까지 열었다면 그 결과로 끝낸다
    finishRun(run.hp <= 0 ? 'fail' : run.cleared === run.rooms.length ? 'clear' : 'abandon');
    return;
  }
  btn.dataset.armed = '1';
  btn.textContent = '한 번 더 누르면 미궁을 나갑니다';
  clearTimeout(btn._timer);
  btn._timer = setTimeout(resetAbandon, 3000);
}

const RESULT_COPY = {
  perfect: { mark: 'Exitus', title: '미궁 완벽 탈출!', desc: '대우 명제의 완벽한 직관력을 증명하셨습니다. 당신의 완벽한 논리력 앞에서는 어떤 미궁의 결계도 무의미합니다.' },
  clear: { mark: 'Exitus', title: '미궁 탈출 성공!', desc: '대우의 열쇠로 다섯 개의 문을 모두 열었습니다. 다음에는 열쇠를 하나도 잃지 않고 빠져나와 보세요.' },
  fail: { mark: 'Clausum', title: '탈락 (논리 붕괴)', desc: '남은 기회를 모두 잃어 미궁 속으로 영원히 격리되었습니다. 대우 규칙(~q → ~p)을 다시 한 번 재정비해 보세요.' },
  abandon: { mark: 'Recessus', title: '미궁에서 물러났습니다', desc: '지나온 방에서 모은 금화는 그대로 받았습니다. 준비가 되면 다시 도전하세요.' },
};

function finishRun(kind) {
  const run = state.run;
  if (!run || run.over) return;
  run.over = true;
  const perfect = kind === 'clear' && run.wrong === 0;
  const lines = [];
  let total = 0;
  if (run.earned.correct) { lines.push(`정답 ${run.earned.correct}`); total += run.earned.correct; }
  if (run.earned.firstTry) { lines.push(`첫 시도 ${run.earned.firstTry}`); total += run.earned.firstTry; }
  if (kind === 'clear') { lines.push(`탈출 ${REWARD.clear}`); total += REWARD.clear; }
  if (perfect) { lines.push(`완벽 ${REWARD.perfect}`); total += REWARD.perfect; }

  // 다시 푼 오늘의 미궁은 금화와 기록을 쌓지 않는다
  const pays = paysCoins(run);
  if (pays) {
    profile.coins += total;
    profile.stats.runs += 1;
    profile.stats.rooms += run.cleared;
    if (kind === 'clear') profile.stats.clears += 1;
    if (perfect) profile.stats.perfect += 1;
    commit();
  }
  if (run.daily && run.daily.counted) {
    const d = readDaily();
    d.hist[run.daily.day] = { r: perfect ? 'perfect' : kind, w: run.wrong, c: run.cleared, m: roomMarks(run) };
    writeDaily(d);
  }

  const copy = RESULT_COPY[perfect ? 'perfect' : kind];
  $('result-mark').textContent = copy.mark;
  $('result-title').textContent = copy.title;
  $('result-desc').textContent = pays ? copy.desc : copy.desc.replace('지나온 방에서 모은 금화는 그대로 받았습니다. ', '');
  $('result-ledger').innerHTML = [
    ['통과한 방', `${run.cleared} / ${run.rooms.length}`],
    ['남은 열쇠', `${Math.max(run.hp, 0)}개`],
    ['오답', `${run.wrong}회`],
    ['받은 금화', pays ? `+${fmt(total)}` : '없음'],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  $('result-breakdown').textContent = !pays ? '오늘의 미궁을 다시 풀어서 금화와 기록은 쌓이지 않았습니다.'
    : (run.daily ? '오늘의 미궁 첫 도전 · ' : '') + (lines.length ? lines.join(' · ') : '이번에는 받은 금화가 없습니다.');
  // 오늘의 미궁이면 '다시 도전' 대신 오늘의 미궁 화면으로, 결과 보내기를 보여 준다
  const again = $('result-again');
  again.dataset.go = run.daily ? 'daily' : 'brief';
  again.textContent = run.daily ? '오늘의 미궁으로' : '다시 도전';
  $('result-share').hidden = !run.daily;
  $('result-share').dataset.day = run.daily ? run.daily.day : '';

  const review = $('review');
  review.innerHTML = '';
  run.rooms.forEach((r, k) => {
    if (!r.status) return;
    const li = document.createElement('li');
    li.innerHTML = `<div class="r-head"><span>방 ${ROMAN[k]}</span><span class="${r.status === 'ok' ? 'r-ok' : 'r-fail'}">${r.status === 'ok' ? '통과' : '실패'}</span><span>${unitText(r.unit)}</span></div><p class="r-prop"></p><p class="r-ans"><b>${KINDS[r.kind].label}</b> <span></span></p>`;
    li.querySelector('.r-prop').textContent = (r.domain ? r.domain + ', ' : '') + r.prop.replace(/\n/g, ' · ');
    li.querySelector('.r-ans span').textContent = r.answer;
    review.appendChild(li);
  });
  $('review-wrap').hidden = !review.children.length;
  $('review-wrap').open = kind === 'fail';

  state.run = null;
  show('result');
  applyPendingAuth();
}
