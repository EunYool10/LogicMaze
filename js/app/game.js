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
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '계정 확인 중…'; }
  const until = Date.now() + 5000;
  while (!account.settled && Date.now() < until) await new Promise(r => setTimeout(r, 100));
  if (btn) { btn.disabled = false; btn.textContent = label; }
  state.entering = false;
  return state.screen === screen && !state.run;
}

// 한 판의 상태. mode: maze · daily · weekly · endless · survival · time, open: 방을 그때그때 만드는 모드
function newRun(fields) {
  return Object.assign({
    mode: 'maze', rooms: [], idx: 0, hp: BASE_KEYS, maxHp: BASE_KEYS,
    wrong: 0, cleared: 0, earned: { correct: 0, firstTry: 0 }, locked: false, buttons: [], over: false,
    shield: false, revive: false, candle: false, startedAt: Date.now(),
  }, fields);
}
function startRun(run) {
  state.run = run;
  renderRoom();
  show('game');
  if (run.clock) startClock();
}

// 입장 준비 화면에서 들어간다: 다섯 방 미궁, 또는 무한 미궁 (둘 다 상점 물건을 가져갈 수 있다)
async function enterMaze() {
  if (state.run || state.entering) return;
  if (!(await waitSettled(document.querySelector('[data-act="enter"]')))) return;
  const mode = state.briefMode === 'endless' ? 'endless' : 'maze';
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
  const run = newRun({
    mode, rooms: mode === 'endless' ? growRooms('endless', []) : buildRooms(), open: mode === 'endless',
    hp: BASE_KEYS + extra, maxHp: BASE_KEYS + extra,
    shield: carried.shield, revive: carried.revive, candle: carried.candle,
  });
  if (mode === 'endless') { run.best = learnAll().b.endless || 0; startTicket(run); }
  startRun(run);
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
  startRun(newRun({ mode: 'daily', daily: { day, counted }, rooms: withSeed(dailySeed(day), buildRooms) }));
}

// 도전 모드: 주간 챌린지 · 생존 · 시간 제한 (물건 없이)
async function enterChallenge(mode, btn) {
  if (state.run || state.entering || !['weekly', 'survival', 'time'].includes(mode)) return;
  if (!(await waitSettled(btn))) return;
  const fields = { mode, best: learnAll().b[mode] || 0 };
  if (mode === 'weekly') {
    const week = weekOf(kstDay()), w = readWeekly(), counted = !w.hist[week];
    if (counted) { w.hist[week] = { r: 'left', c: 0, w: 0, s: 0 }; writeWeekly(w); }
    fields.weekly = { week, counted };
    fields.rooms = withSeed(weekSeed(week), buildWeekly);
  } else {
    fields.open = true;
    fields.rooms = growRooms(mode, []);
    fields.hp = fields.maxHp = MODE_RULES[mode].keys;
    if (mode === 'time') fields.clock = { left: TIME_LIMIT * 1000, at: 0, paused: true };
  }
  const run = newRun(fields);
  if (mode !== 'weekly' || fields.weekly.counted) startTicket(run);
  startRun(run);
}

/* ───────── 시간 제한 도전의 시계 ─────────
   답을 고른 뒤 해설을 보는 동안에는 멈춘다. 틀리면 5초가 줄어든다 */
let clockTimer = null;
function clockLeft(run) { const c = run.clock; return c.paused ? c.left : c.left - (Date.now() - c.at); }
function resumeClock(run) { const c = run && run.clock; if (c && c.paused && !run.over) { c.paused = false; c.at = Date.now(); } }
function pauseClock(run) { const c = run && run.clock; if (c && !c.paused) { c.left = clockLeft(run); c.paused = true; } }
function startClock() { stopClock(); resumeClock(state.run); clockTimer = setInterval(tickClock, 100); tickClock(); }
function stopClock() { clearInterval(clockTimer); clockTimer = null; }
function tickClock() {
  const run = state.run;
  if (!run || !run.clock || run.over) { stopClock(); return; }
  const left = Math.max(0, clockLeft(run));
  $('clock-fill').style.transform = `scaleX(${(left / (TIME_LIMIT * 1000)).toFixed(4)})`;
  $('clock-text').textContent = `${Math.ceil(left / 1000)}초`;
  $('clock').classList.toggle('is-low', left < 15000);
  if (left <= 0 && !run.clock.paused) timeUp();
}
function timeUp() {
  const run = state.run;
  if (!run || run.over || run.timeUp) return;
  run.timeUp = true;
  pauseClock(run);
  stopClock();
  run.locked = true;
  run.buttons.forEach(({ b, opt }) => { b.disabled = true; if (opt.correct) b.classList.add('is-answer'); });
  showVerdict({ kind: 'bad', mark: 'Tempus', title: '시간이 다 됐습니다.', desc: `${run.cleared}문제를 맞혔습니다. 점선으로 표시된 보기가 이 방의 정답입니다.`, action: '결과 보기', onAction: () => finishRun('timeup') });
}

function roomNo(run, k) { return run.rooms.length <= ROMAN.length ? ROMAN[k] : String(k + 1); }
function renderHud(hit) {
  const run = state.run;
  const practice = !!run.practice, mode = run.mode, room = run.rooms[run.idx];
  $('doors').hidden = practice || !!run.open;
  $('charms').hidden = practice;
  $('keys').hidden = practice || mode === 'time';
  $('tally').hidden = !practice && !run.open;
  $('clock').hidden = practice || mode !== 'time';
  $('run-purse').hidden = practice || !paysCoins(run);
  if (practice) {
    // 연습: 열쇠 · 금화 대신 푼 문제 수를 보여 준다
    // 오답 다시 풀기: 노트에서 꺼낸 문제를 차례로 푼다
    const lv = room && LEVELS[room.lv] ? ` · ${LEVELS[room.lv]}` : '';
    if (run.review) {
      $('room-title').textContent = '오답 다시 풀기';
      $('room-of').textContent = `· ${KINDS[room.kind].label} · ${run.idx + 1} / ${run.rooms.length}`;
    } else if (run.similar) {
      $('room-title').textContent = '비슷한 문제';
      $('room-of').textContent = `· ${KINDS[room.kind].label}${lv} · ${run.idx + 1} / ${run.similar.length}`;
    } else {
      $('room-title').textContent = '연습';
      $('room-of').textContent = `· ${KINDS[run.practice].label}${run.lv ? ' · ' + LEVELS[run.lv] : ''} · ${run.idx + 1}번째 문제`;
    }
    $('tally').textContent = `한 번에 맞힘 ${run.firstTry} / ${run.cleared}`;
    return;
  }
  const boss = room && room.boss ? ` · 수문장 ${room.boss.n} / ${room.boss.of}` : '';
  if (mode === 'endless') {
    $('room-title').innerHTML = `지하 <span class="num">${run.idx + 1}</span>층`;
    $('room-of').textContent = '· 무한 미궁' + boss;
  } else if (mode === 'survival') {
    $('room-title').innerHTML = `방 <span class="num">${run.idx + 1}</span>`;
    $('room-of').textContent = '· 생존 모드';
  } else if (mode === 'time') {
    $('room-title').innerHTML = `맞힘 <span class="num">${run.cleared}</span>`;
    $('room-of').textContent = '· 시간 제한 도전';
  } else {
    $('room-title').innerHTML = `방 <span class="num">${roomNo(run, run.idx)}</span>`;
    $('room-of').textContent = `/ ${roomNo(run, run.rooms.length - 1)}` + (mode === 'daily' ? ' · 오늘의 미궁' : mode === 'weekly' ? ' · 주간 챌린지' : '') + boss;
  }
  if (run.open) $('tally').textContent = run.best ? `최고 ${scoreText(mode, run.best)}` : '첫 기록 도전';
  $('doors').innerHTML = run.open ? '' : run.rooms.map((r, k) => {
    const cls = [r.status === 'ok' ? 'is-done' : '', r.status === 'fail' ? 'is-failed' : '', k === run.idx && !r.status ? 'is-current' : '', r.boss ? 'is-boss' : ''].join(' ').trim();
    const label = r.status === 'ok' ? '통과' : r.status === 'fail' ? '실패' : k === run.idx ? '지금 방' : '남은 방';
    return `<li class="${cls}" aria-label="방 ${roomNo(run, k)}${r.boss ? ' 수문장' : ''} ${label}"></li>`;
  }).join('');
  const charms = CARRY.filter(id => run[id]);
  $('charms').innerHTML = charms.map(id => `<svg aria-hidden="true"><use href="#i-${id}"/></svg>`).join('') +
    (charms.length ? `<span class="sr-only">지닌 물건: ${charms.map(id => WARES[id].name).join(', ')}</span>` : '');
  const keys = $('keys');
  keys.innerHTML = Array.from({ length: run.maxHp }, (_, k) =>
    `<svg class="${k < run.hp ? '' : 'is-lost'}" aria-hidden="true"><use href="#i-key"/></svg>`).join('') +
    `<span class="sr-only">남은 열쇠 ${run.hp}개</span>`;
  if (hit) {
    const target = mode === 'time' ? $('clock') : keys;
    target.classList.remove('hit');
    void target.offsetWidth;
    target.classList.add('hit');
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
  $('room-eyebrow').innerHTML = (room.boss ? `<span class="boss-mark">수문장 · 관문 ${room.boss.n}</span> ` : '') + (room.eyebrow || kind.eyebrow);
  $('prompt-text').innerHTML = room.prompt || kind.prompt;
  $('prompt-chip').textContent = room.chip || kind.chip;
  const unit = UNITS[room.unit] || UNITS.set;
  $('unit-tag').innerHTML = `<b>${unit.book}</b>${unit.name}` +
    (LEVELS[room.lv] ? `<span class="lv lv-${room.lv}" title="난이도">${LEVELS[room.lv]}</span>` : '') +
    (room.similar ? '<span class="lv lv-sim">비슷한 문제</span>' : '');
  document.querySelector('#screen-game .plaque').classList.toggle('is-boss', !!room.boss);
  $('domain').textContent = room.domain;
  $('domain').hidden = !room.domain;
  $('prop').textContent = room.prop;
  $('hint-text').textContent = room.hint;
  $('hint').hidden = !(run.candle && room.hint);
  // 렌즈는 물건을 쓸 수 있는 모드(미궁 · 무한 미궁)에서만. 연습에서는 실마리를 원할 때 볼 수 있다
  $('btn-lens').hidden = !!run.practice || !(MODE_RULES[run.mode] || {}).items;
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
  loadQrate(room.qid);
  if (run.clock) { resumeClock(run); tickClock(); }
}

function revealTag(b) { b.querySelector('.tag').hidden = false; }

function answer(btn, opt) {
  const run = state.run;
  if (!run || run.locked || btn.disabled || Date.now() < state.lockUntil) return;
  const room = run.rooms[run.idx];
  if (!room.tried) { room.tried = true; recordTry(room, !!opt.correct); }   // 방마다 처음 고른 보기로 정답률을 센다
  btn.disabled = true;   // 같은 오답을 다시 눌러 열쇠를 또 잃지 않도록
  revealTag(btn);
  if (!opt.correct) { addNote(room, opt); recordError(opt.e); }
  if (run.practice) { answerPractice(btn, opt, room); return; }
  if (run.mode === 'time') { answerTimed(btn, opt, room); return; }

  if (opt.correct) {
    run.locked = true;
    room.status = 'ok';
    btn.classList.add('is-correct');
    run.buttons.forEach(({ b }) => { b.disabled = true; revealTag(b); });
    const first = room.wrongHere === 0;
    const gain = roomReward(run, first);
    run.earned.correct += gain.correct;
    run.earned.firstTry += gain.firstTry;
    run.cleared += 1;
    if (room.boss && room.boss.n === room.boss.of) recordCount('boss');
    $('keyhole').classList.add('is-open');
    glint();
    renderHud();
    const last = !run.open && run.idx === run.rooms.length - 1;
    const title = !room.boss ? '정답! 논리 회로가 일치하여 잠금 장치가 해제되었습니다.'
      : room.boss.n === room.boss.of ? '정답! 수문장의 세 관문을 모두 열었습니다.' : `정답! 수문장의 관문 ${room.boss.n}이 열렸습니다.`;
    showVerdict({
      kind: 'ok', mark: 'Apertum', title,
      desc: room.note, extra: qrateText(room.qid),
      reward: paysCoins(run) ? gain.correct + gain.firstTry : 0,
      bonus: first && gain.firstTry > 0,
      action: last ? (run.mode === 'weekly' ? '챌린지 마치기' : '미궁 탈출하기') : '다음 방으로',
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
        cause: opt.e,
        action: '결과 보기',
        onAction: () => finishRun('fail'),
      });
    } else {
      showVerdict({
        kind: 'bad', mark: 'Clausum',
        title: '오답! 잘못된 조건 논리로 기계 시스템이 오작동했습니다.',
        desc: why + ` 남은 열쇠는 ${run.hp}개입니다. 다른 열쇠를 골라 보세요.`,
        cause: opt.e,
      });
      $('choices').focus({ preventScroll: true });
    }
  }
  updateLens();
}

// 시간 제한 도전: 방마다 한 번만 고른다. 맞히면 바로 다음 방, 틀리면 5초가 줄고 해설을 본 뒤 넘어간다
function answerTimed(btn, opt, room) {
  const run = state.run;
  run.locked = true;
  pauseClock(run);
  run.buttons.forEach(({ b, opt: o }) => { b.disabled = true; revealTag(b); if (!opt.correct && o.correct) b.classList.add('is-answer'); });
  if (opt.correct) {
    room.status = 'ok';
    btn.classList.add('is-correct');
    const gain = roomReward(run, true);
    run.earned.correct += gain.correct;
    run.earned.firstTry += gain.firstTry;
    run.cleared += 1;
    glint();
    renderHud();
    showVerdict({ kind: 'ok', mark: 'Apertum', title: '정답!', desc: '' });
    run.advance = setTimeout(() => { if (state.run === run && !run.over) nextRoom(); }, 520);
  } else {
    run.wrong += 1;
    room.wrongHere += 1;
    room.status = 'fail';
    btn.classList.add('is-wrong');
    run.clock.left = Math.max(0, run.clock.left - TIME_PENALTY * 1000);
    renderHud(true);
    tickClock();
    const over = run.clock.left <= 0;
    showVerdict({
      kind: 'bad', mark: 'Clausum', title: `오답! ${TIME_PENALTY}초가 줄었습니다.`,
      desc: opt.why + ' 점선으로 표시된 보기가 정답입니다. 해설을 읽는 동안 시계는 멈춥니다.', cause: opt.e,
      action: over ? '결과 보기' : '다음 문제', onAction: over ? () => finishRun('timeup') : nextRoom,
    });
  }
}

// 연습: 열쇠를 잃지 않고 금화도 없다. 맞히면 같은 유형의 다음 문제로 넘어간다
// 틀렸던 문제를 맞히면 다음에는 그 문제와 비슷한 문제(같은 유형 · 난이도 · 단원)를 낸다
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
    if (room.similar && room.wrongHere === 0) recordCount('similar');
    $('keyhole').classList.add('is-open');
    glint();
    renderHud();
    let title = room.wrongHere ? '정답입니다.' : '정답! 한 번에 맞혔습니다.';
    if (run.review) {
      if (room.wrongHere) title = '정답입니다. 이 문제는 오답 노트에 남겨 둡니다.';
      else { removeProblem(room.key); recordCount('fixed'); title = '정답! 한 번에 맞혀 오답 노트에서 뺐습니다.'; }
    }
    const last = (run.review || run.similar) && run.idx === run.rooms.length - 1 && !(run.similar && run.idx + 1 < run.similar.length);
    const after = !run.review && !run.similar && room.wrongHere ? ' 다음에는 이 문제와 비슷한 문제가 나옵니다.' : '';
    showVerdict({
      kind: 'ok', mark: 'Apertum', title: title + after, desc: room.note, extra: qrateText(room.qid),
      action: last ? (run.back === 'notes' ? '오답 노트로' : '연습 마치기') : '다음 문제', onAction: last ? finishPractice : nextPractice,
    });
  } else {
    run.wrong += 1;
    room.wrongHere += 1;
    btn.classList.add('is-wrong');
    showVerdict({
      kind: 'bad', mark: 'Clausum', title: '오답입니다. 다시 골라 보세요.', cause: opt.e,
      desc: opt.why + (run.review ? ' 이 문제는 오답 노트에 남겨 둡니다.' : ' 이 문제는 오답 노트에 담았습니다.'),
    });
    $('choices').focus({ preventScroll: true });
  }
}
function practiceRun(fields) {
  return newRun(Object.assign({ hp: 1, maxHp: 1, firstTry: 0 }, fields));
}
function startPractice(kind, lv) {
  if (state.run || !ROOM_MAKERS[kind]) return;
  const level = LEVELS[lv] ? Number(lv) : 0;
  startRun(practiceRun({ practice: kind, lv: level, rooms: [makeRoom(kind, level ? { lv: level } : undefined)] }));
}
// 틀린 문제와 비슷한 문제를 차례로 푼다. specs: specOf로 만든 목록, back: 끝나면 돌아갈 화면
function startSimilar(specs, back) {
  if (state.run || !specs || !specs.length) return;
  const list = specs.slice(0, 5);
  startRun(practiceRun({ practice: 'similar', similar: list, back: back || 'practice', rooms: [similarRoom(list[0])] }));
}
// 오답 노트의 문제를 다시 푼다. key가 있으면 그 문제 하나만, 없으면 지금 고른 조건의 다시 풀 수 있는 문제 모두 (화면 순서대로)
function startReview(key) {
  if (state.run) return;
  const seen = new Set(), rooms = [];
  for (const n of key ? readNotes() : filteredNotes()) {
    if (!canRetry(n)) continue;
    const k = noteProblem(n);
    if (seen.has(k) || (key && k !== key)) continue;
    seen.add(k);
    rooms.push(roomFromNote(n));
  }
  if (!rooms.length) { toast('다시 풀 수 있는 문제가 없습니다.'); renderNotes(); return; }
  startRun(practiceRun({ practice: 'review', review: true, back: 'notes', rooms }));
}
function nextPractice() {
  const run = state.run;
  if (!run || !run.practice) return;
  const room = run.rooms[run.idx];
  if (run.review) {
    if (run.idx + 1 >= run.rooms.length) { finishPractice(); return; }
  } else if (run.similar) {
    if (run.idx + 1 >= run.similar.length) { finishPractice(); return; }
    run.rooms.push(similarRoom(run.similar[run.idx + 1]));
  } else if (room && room.wrongHere) run.rooms.push(similarRoom(specOf(room)));
  else run.rooms.push(makeRoom(run.practice, run.lv ? { lv: run.lv } : undefined));
  run.idx += 1;
  renderRoom();
  window.scrollTo({ top: 0, behavior: scrollMode() });
  $('room-title').focus({ preventScroll: true });
}
function finishPractice() {
  const run = state.run;
  if (!run || !run.practice) return;
  state.run = null;
  checkAwards();
  if (run.review) {
    navigate('notes');
    toast(run.cleared
      ? `${run.cleared}문제를 다시 풀었고, 그중 한 번에 맞힌 ${run.firstTry}문제를 오답 노트에서 뺐습니다.`
      : '다시 풀기를 마쳤습니다.');
  } else {
    navigate(run.back === 'notes' ? 'notes' : 'practice');
    toast(run.cleared
      ? `${run.similar ? '비슷한 문제를' : '연습을'} 마쳤습니다. ${run.cleared}문제를 풀었고, 그중 ${run.firstTry}문제를 한 번에 맞혔습니다.`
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

// 판정. cause: 오답 원인 번호(있으면 원인과 바로잡는 법을 덧붙인다), extra: 덧붙일 한 줄
function showVerdict({ kind, mark, title, desc, reward, bonus, action, onAction, cause, extra }) {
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
  if (desc) add('p', 'verdict-desc', desc);
  if (cause && ERRORS[cause]) {
    const c = document.createElement('p');
    c.className = 'verdict-cause';
    c.innerHTML = '<b></b><span></span>';
    c.querySelector('b').textContent = '오답 원인 · ' + ERRORS[cause].name;
    c.querySelector('span').textContent = ERRORS[cause].tip;
    v.appendChild(c);
  }
  if (extra) add('p', 'verdict-extra', extra);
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
  v.classList.remove('pop');
  void v.offsetWidth;
  v.classList.add('pop');
  revealInViewport(v);
  if (btn) btn.focus({ preventScroll: true });
}

function nextRoom() {
  const run = state.run;
  if (!run || run.over || run.practice) return;
  clearTimeout(run.advance);
  if (run.open && run.idx + 1 >= run.rooms.length) run.rooms.push(...growRooms(run.mode, run.rooms));
  if (run.idx + 1 >= run.rooms.length) return;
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
  if (!run || run.practice || !(MODE_RULES[run.mode] || {}).items || run.locked || Date.now() < state.lockUntil) return;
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
  btn.textContent = run && run.review ? '그만 풀기' : run && run.practice ? '연습 끝내기' : run && run.open ? '여기서 끝내기' : '포기하기';
}
function onAbandon() {
  const run = state.run;
  if (!run || Date.now() < state.lockUntil) return;
  if (run.practice) { finishPractice(); return; }   // 연습은 잃을 것이 없으니 바로 끝낸다
  const btn = $('btn-abandon');
  if (btn.dataset.armed === '1') {
    resetAbandon();
    // 이미 열쇠를 다 잃었거나 마지막 문까지 열었다면 그 결과로 끝낸다
    if (run.mode === 'time') finishRun(run.timeUp ? 'timeup' : 'abandon');
    else finishRun(run.hp <= 0 ? 'fail' : !run.open && run.cleared === run.rooms.length ? 'clear' : 'abandon');
    return;
  }
  btn.dataset.armed = '1';
  btn.textContent = run.open ? '한 번 더 누르면 여기서 끝냅니다' : '한 번 더 누르면 미궁을 나갑니다';
  clearTimeout(btn._timer);
  btn._timer = setTimeout(resetAbandon, 3000);
}

const RESULT_COPY = {
  perfect: { mark: 'Exitus', title: '미궁 완벽 탈출!', desc: '대우 명제의 완벽한 직관력을 증명하셨습니다. 당신의 완벽한 논리력 앞에서는 어떤 미궁의 결계도 무의미합니다.' },
  clear: { mark: 'Exitus', title: '미궁 탈출 성공!', desc: '대우의 열쇠로 다섯 개의 문을 모두 열었습니다. 다음에는 열쇠를 하나도 잃지 않고 빠져나와 보세요.' },
  fail: { mark: 'Clausum', title: '탈락 (논리 붕괴)', desc: '남은 기회를 모두 잃어 미궁 속으로 영원히 격리되었습니다. 대우 규칙(~q → ~p)을 다시 한 번 재정비해 보세요.' },
  abandon: { mark: 'Recessus', title: '미궁에서 물러났습니다', desc: '지나온 방에서 모은 금화는 그대로 받았습니다. 준비가 되면 다시 도전하세요.' },
};
// 모드마다 결과 문구
function resultCopy(run, kind, res) {
  const mode = run.mode, best = run.best || 0, n = run.cleared;
  const beat = n > best && best > 0 ? ` 지난 최고 기록(${scoreText(mode, best)})을 넘었습니다.` : best ? ` 최고 기록은 ${scoreText(mode, best)}입니다.` : '';
  if (mode === 'weekly') {
    if (kind === 'clear') return { mark: 'Exitus', title: res.perfect ? '주간 챌린지 완벽 완주!' : '주간 챌린지 완주!', desc: `수문장까지 열 개의 방을 모두 지났습니다. 점수는 ${res.score}점입니다.` };
    return kind === 'fail'
      ? { mark: 'Clausum', title: '주간 챌린지 탈락', desc: `열쇠를 모두 잃었습니다. 방 ${n}개를 지나 ${res.score}점입니다.` }
      : { mark: 'Recessus', title: '주간 챌린지에서 물러났습니다', desc: `방 ${n}개를 지나 ${res.score}점입니다.` };
  }
  if (mode === 'endless') return { mark: 'Profundum', title: `지하 ${n}층까지 내려갔습니다`, desc: `무한 미궁에서 방 ${n}개를 지났습니다.${beat}` };
  if (mode === 'survival') return { mark: 'Superstes', title: `방 ${n}개를 버텼습니다`, desc: `열쇠 하나로 방 ${n}개를 지났습니다.${beat}` };
  if (mode === 'time') return { mark: 'Tempus', title: `${n}문제를 맞혔습니다`, desc: `${TIME_LIMIT}초 동안 ${n}문제를 맞히고 ${run.wrong}번 틀렸습니다.${beat}` };
  return RESULT_COPY[res.perfect ? 'perfect' : kind] || RESULT_COPY.abandon;
}

function finishRun(kind) {
  const run = state.run;
  if (!run || run.over) return;
  run.over = true;
  stopClock();
  clearTimeout(run.advance);
  const res = settleRun(run, kind);
  const pays = paysCoins(run);
  if (pays) {
    profile.coins += res.total;
    for (const k of Object.keys(res.stats)) profile.stats[k] += res.stats[k];
    commit();
  }
  if (run.daily && run.daily.counted) {
    const d = readDaily();
    d.hist[run.daily.day] = { r: res.perfect ? 'perfect' : kind, w: run.wrong, c: run.cleared, m: roomMarks(run) };
    writeDaily(d);
  }
  if (run.weekly && run.weekly.counted) {
    const w = readWeekly();
    w.hist[run.weekly.week] = { r: res.perfect ? 'perfect' : kind === 'clear' ? 'clear' : kind, c: run.cleared, w: run.wrong, s: res.score };
    writeWeekly(w);
  }
  changeLearn(L => {
    learnRun(L, run.mode, res.score, kind);
    if (run.mode === 'weekly' && kind === 'clear') learnCount(L, 'weekly');
  });
  // 순위표: 무한 · 생존은 끝나면, 시간 제한은 시간이 다 됐을 때, 주간 챌린지는 이번 주 첫 도전만
  const ranked = run.ticket && pays && res.score > 0 && (run.mode !== 'time' || kind === 'timeup');
  if (ranked) submitScore(run, res.score);
  else if (run.ticket) dropTicket();
  checkAwards();

  const copy = resultCopy(run, kind, res);
  $('result-mark').textContent = copy.mark;
  $('result-title').textContent = copy.title;
  $('result-desc').textContent = pays ? copy.desc : copy.desc.replace('지나온 방에서 모은 금화는 그대로 받았습니다. ', '');
  const open = !!run.open, mode = run.mode;
  const rows = mode === 'time' ? [['맞힌 문제', `${run.cleared}개`], ['최고 기록', scoreText(mode, Math.max(run.best || 0, run.cleared))]]
    : open ? [['지나온 방', `${run.cleared}개`], ['최고 기록', scoreText(mode, Math.max(run.best || 0, run.cleared))]]
    : mode === 'weekly' ? [['통과한 방', `${run.cleared} / ${run.rooms.length}`], ['점수', `${res.score}점`]]
    : [['통과한 방', `${run.cleared} / ${run.rooms.length}`], ['남은 열쇠', `${Math.max(run.hp, 0)}개`]];
  rows.push(['오답', `${run.wrong}회`], ['받은 금화', pays ? `+${fmt(res.total)}` : '없음']);
  $('result-ledger').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  const note = open || mode === 'weekly' ? ' · 금화는 앞의 다섯 방까지만 쌓입니다' : '';
  $('result-breakdown').textContent = !pays ? (mode === 'weekly' ? '이번 주 주간 챌린지를 다시 풀어서 금화와 기록은 쌓이지 않았습니다.' : '오늘의 미궁을 다시 풀어서 금화와 기록은 쌓이지 않았습니다.')
    : (run.daily ? '오늘의 미궁 첫 도전 · ' : mode === 'weekly' ? '이번 주 첫 도전 · ' : '') + (res.lines.length ? res.lines.join(' · ') + note : '이번에는 받은 금화가 없습니다.' + (note ? ' 금화는 앞의 다섯 방까지만 쌓입니다.' : ''));
  $('result-rank').hidden = !ranked;
  $('result-rank').textContent = ranked ? '순위표에 올리는 중…' : '';
  // 다시 하기: 오늘의 미궁 · 도전 모드는 그 화면으로
  const again = $('result-again');
  again.dataset.go = run.daily ? 'daily' : mode === 'maze' || mode === 'endless' ? 'brief' : 'modes';
  again.textContent = run.daily ? '오늘의 미궁으로' : mode === 'weekly' || mode === 'survival' || mode === 'time' ? '도전 모드로' : '다시 도전';
  state.briefMode = mode === 'endless' ? 'endless' : 'maze';
  $('result-share').hidden = !run.daily;
  $('result-share').dataset.day = run.daily ? run.daily.day : '';
  // 틀린 문제가 있었으면 비슷한 문제를 바로 풀 수 있게 한다
  const missed = run.rooms.filter(r => r.status && (r.wrongHere || r.status === 'fail'));
  state.lastMissed = missed.slice(-5).map(specOf);
  $('result-similar').hidden = !missed.length;
  $('result-similar').textContent = missed.length ? `틀린 문제와 비슷한 문제 풀기 · ${Math.min(missed.length, 5)}문제` : '';

  const review = $('review');
  review.innerHTML = '';
  run.rooms.forEach((r, k) => {
    if (!r.status) return;
    if (open && r.status === 'ok' && !r.wrongHere) return;   // 긴 판은 틀린 방만 보여 준다
    const li = document.createElement('li');
    li.innerHTML = `<div class="r-head"><span>${open ? `${k + 1}번째 방` : `방 ${roomNo(run, k)}`}</span><span class="${r.status === 'ok' ? 'r-ok' : 'r-fail'}">${r.status === 'ok' ? (r.wrongHere ? '다시 골라 통과' : '통과') : '실패'}</span><span>${unitText(r.unit)}</span><span>${LEVELS[r.lv] || ''}</span></div><p class="r-prop"></p><p class="r-ans"><b>${KINDS[r.kind].label}</b> <span></span></p>`;
    li.querySelector('.r-prop').textContent = (r.domain ? r.domain + ', ' : '') + r.prop.replace(/\n/g, ' · ');
    li.querySelector('.r-ans span').textContent = r.answer;
    review.appendChild(li);
  });
  $('review-wrap').hidden = !review.children.length;
  $('review-wrap').open = kind === 'fail';
  $('review-wrap').querySelector('summary').textContent = open ? '복습 노트 · 틀린 방' : '복습 노트';

  state.run = null;
  show('result');
  applyPendingAuth();
}
