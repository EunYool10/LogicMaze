'use strict';

function unitText(u) { const x = UNITS[u]; return x ? `${x.book} · ${x.name}` : ''; }

// 숫자를 바꿔 끝없이 만들어 내는 대우 문제 (방 Ⅲ·Ⅳ에 섞여 나온다)
const GENERATORS = [
  () => {
    const a = randInt(0, 6), b = a + randInt(1, 6);
    return rand() < 0.5
      ? { u: 'eq', d: '실수 x에 대하여', p: `x > ${b}이면, x > ${a}이다.`, c: `x ≤ ${a}이면, x ≤ ${b}이다.`, v: `x > ${a}이면, x > ${b}이다.`, n: '‘>’의 부정은 ‘≤’입니다.' }
      : { u: 'eq', d: '실수 x에 대하여', p: `x ≥ ${b}이면, x ≥ ${a}이다.`, c: `x < ${a}이면, x < ${b}이다.`, v: `x ≥ ${a}이면, x ≥ ${b}이다.`, n: '‘≥’의 부정은 ‘<’입니다.' };
  },
  () => {
    const k = pick([2, 3, 4, 5]), big = k * pick([2, 3, 4]);
    return { u: 'set', d: '자연수 n에 대하여', p: `n이 ${big}의 배수이면, n은 ${k}의 배수이다.`, c: `n이 ${k}의 배수가 아니면, n은 ${big}의 배수가 아니다.`, v: `n이 ${k}의 배수이면, n은 ${big}의 배수이다.` };
  },
  () => {
    const a = randInt(2, 9), sq = a * a;
    return { u: 'eq', d: '실수 x에 대하여', p: `x = ${a}이면, x² = ${sq}이다.`, c: `x² ≠ ${sq}이면, x ≠ ${a}이다.`, v: `x² = ${sq}이면, x = ${a}이다.` };
  },
  () => {
    const a = randInt(1, 5), r = randInt(1, 9), by = `x − ${a}${euro(a)}`;
    return { u: 'poly', d: '다항식 P(x)에 대하여', p: `P(x)를 ${by} 나눈 나머지가 ${r}이면, P(${a}) = ${r}이다.`, c: `P(${a}) ≠ ${r}이면, P(x)를 ${by} 나눈 나머지는 ${r}${iga(r)} 아니다.`, v: `P(${a}) = ${r}이면, P(x)를 ${by} 나눈 나머지는 ${r}이다.`, n: '나머지정리에 따라 이 명제와 역은 모두 참입니다.' };
  },
];
// 숫자를 바꿔 만드는 ‘그리고’ · ‘또는’ 대우 문제 (방 Ⅴ)
const T3_GENS = [
  () => {
    const a = randInt(1, 5), b = a + randInt(1, 4), f = `(x − ${a})(x − ${b})`;
    return { u: 'eq', d: '실수 x에 대하여', p: `${a} < x < ${b}이면, ${f} < 0이다.`, c: `${f} ≥ 0이면, x ≤ ${a}이거나 x ≥ ${b}이다.`, v: `${f} < 0이면, ${a} < x < ${b}이다.`, b: `${f} ≥ 0이면, x ≤ ${a}이고 x ≥ ${b}이다.`, n: `${a} < x < ${b}${eunNeun(b)} ‘x > ${a}이고 x < ${b}’라는 뜻이므로 그 부정은 ‘x ≤ ${a}이거나 x ≥ ${b}’입니다.` };
  },
];
// 숫자를 바꿔 만드는 필요·충분조건 문제
const COND_GENS = [
  () => {
    const a = randInt(0, 5), b = a + randInt(2, 5), m = a + 1;   // a < m < b
    return rand() < 0.5
      ? { u: 'eq', d: '실수 x에 대하여', p: `x > ${b}`, q: `x > ${a}`, ans: 'suf', n: `x > ${b}인 수는 모두 x > ${a}이므로 p ⇒ q는 참입니다. 하지만 x = ${m}이면 q는 참, p는 거짓이므로 q ⇒ p는 거짓입니다.` }
      : { u: 'eq', d: '실수 x에 대하여', p: `x > ${a}`, q: `x > ${b}`, ans: 'nec', n: `x > ${b}인 수는 모두 x > ${a}이므로 q ⇒ p는 참입니다. 하지만 x = ${m}이면 p는 참, q는 거짓이므로 p ⇒ q는 거짓입니다.` };
  },
  () => {
    const k = pick([2, 3, 4, 5]), big = k * pick([2, 3]);
    return rand() < 0.5
      ? { u: 'set', d: '자연수 n에 대하여', p: `n은 ${big}의 배수`, q: `n은 ${k}의 배수`, ans: 'suf', n: `${big}의 배수는 모두 ${k}의 배수이므로 p ⇒ q는 참입니다. 하지만 n = ${k}이면 q는 참, p는 거짓이므로 q ⇒ p는 거짓입니다.` }
      : { u: 'set', d: '자연수 n에 대하여', p: `n은 ${k}의 배수`, q: `n은 ${big}의 배수`, ans: 'nec', n: `${big}의 배수는 모두 ${k}의 배수이므로 q ⇒ p는 참입니다. 하지만 n = ${k}이면 p는 참, q는 거짓이므로 p ⇒ q는 거짓입니다.` };
  },
  () => {
    const a = randInt(1, 4), b = a + randInt(1, 4), eq = `x² − ${a + b}x + ${a * b} = 0`;
    const r = pick([a, b]), other = r === a ? b : a;
    return rand() < 0.5
      ? { u: 'eq', d: '실수 x에 대하여', p: `x = ${r}`, q: eq, ans: 'suf', n: `x = ${r}이면 ${eq}이 성립하므로 p ⇒ q는 참입니다. 하지만 x = ${other}이면 q는 참, p는 거짓이므로 q ⇒ p는 거짓입니다.` }
      : { u: 'eq', d: '실수 x에 대하여', p: eq, q: `x = ${r}`, ans: 'nec', n: `x = ${r}이면 ${eq}이 성립하므로 q ⇒ p는 참입니다. 하지만 x = ${other}이면 p는 참, q는 거짓이므로 p ⇒ q는 거짓입니다.` };
  },
];
// 숫자를 바꿔 만드는 반례 문제
const COUNTER_GENS = [
  () => { const a = randInt(2, 9); return { id: 'sq', a, u: 'eq', d: '실수 x에 대하여', p: `x² = ${a * a}이면, x = ${a}이다.`, ce: `x = −${a}`, ok: `x = ${a}`, out: `x = ${a * a}` }; },
  () => { const a = randInt(1, 6); return { id: 'gt', a, u: 'eq', d: '실수 x에 대하여', p: `x² > ${a * a}이면, x > ${a}이다.`, ce: `x = −${a + 1}`, ok: `x = ${a + 1}`, out: 'x = 0' }; },
  () => { const k = pick([2, 3, 4, 5]), m = pick([2, 3]); return { id: 'mul', k, m, u: 'set', d: '자연수 n에 대하여', p: `n이 ${k}의 배수이면, n은 ${k * m}의 배수이다.`, ce: `n = ${k}`, ok: `n = ${k * m}`, out: `n = ${k + 1}` }; },
];

// 진리집합: 전체집합 U = {1, 2, …, 10}에서 조건을 참이 되게 하는 원소의 집합을 고른다
const UNIVERSE = Array.from({ length: 10 }, (_, k) => k + 1);
const SET_CONDS = [
  () => { const k = pick([2, 3, 4]); return { t: `x는 ${k}의 배수`, f: x => x % k === 0 }; },
  () => { const m = pick([6, 8, 10, 12]); return { t: `x는 ${m}의 약수`, f: x => m % x === 0 }; },
  () => {
    const a = randInt(3, 7);
    return pick([
      { t: `x ≤ ${a}`, f: x => x <= a }, { t: `x < ${a}`, f: x => x < a },
      { t: `x ≥ ${a}`, f: x => x >= a }, { t: `x > ${a}`, f: x => x > a },
    ]);
  },
  () => ({ t: 'x는 소수', f: x => [2, 3, 5, 7].includes(x) }),
  () => ({ t: 'x는 홀수', f: x => x % 2 === 1 }),
  () => { const a = randInt(1, 4), b = a + randInt(1, 5); return { t: `x² − ${a + b}x + ${a * b} = 0`, f: x => (x - a) * (x - b) === 0 }; },
];
function setText(xs) { return xs.length ? `{${xs.join(', ')}}` : '∅'; }
const TSET_ASK = {
  p: { label: 'p', eyebrow: '조건 · <span class="mono">p</span>', prompt: '조건 p의 <b>진리집합</b>을 고르세요', chip: 'P' },
  not: { label: '~p', eyebrow: '조건 · <span class="mono">p</span>', prompt: '조건 <b>~p</b>의 진리집합을 고르세요', chip: 'Pᶜ' },
  and: { label: '‘p 그리고 q’', eyebrow: '두 조건 · <span class="mono">p, q</span>', prompt: '조건 <b>‘p 그리고 q’</b>의 진리집합을 고르세요', chip: 'P ∩ Q' },
  or: { label: '‘p 또는 q’', eyebrow: '두 조건 · <span class="mono">p, q</span>', prompt: '조건 <b>‘p 또는 q’</b>의 진리집합을 고르세요', chip: 'P ∪ Q' },
};
// 정답 집합에서 원소 하나를 빼거나 더한 함정 보기
function nearMiss(ans, label, taken) {
  for (const x of shuffle(UNIVERSE)) {
    const has = ans.includes(x);
    const s = has ? ans.filter(y => y !== x) : [...ans, x].sort((a, b) => a - b);
    if (!s.length || taken.includes(setText(s))) continue;
    return {
      s, tag: has ? '원소 빠짐' : '원소 더함',
      why: has ? `${x}도 조건 ${label}를 만족하는데 빠져 있습니다.` : `${x}${eunNeun(x)} 조건 ${label}를 만족하지 않는데 들어가 있습니다.`,
    };
  }
  return null;
}
function tsetItem() {
  for (let tries = 0; tries < 100; tries++) {
    const mode = pick(Object.keys(TSET_ASK));
    const two = mode === 'and' || mode === 'or';
    const pc = pick(SET_CONDS)(), qc = two ? pick(SET_CONDS)() : null;
    if (qc && qc.t === pc.t) continue;
    const P = UNIVERSE.filter(pc.f), Q = qc ? UNIVERSE.filter(qc.f) : [];
    const notP = UNIVERSE.filter(x => !pc.f(x));
    const cap = P.filter(x => Q.includes(x)), cup = UNIVERSE.filter(x => P.includes(x) || Q.includes(x));
    const ask = TSET_ASK[mode];
    let ans, wrong, note;
    if (mode === 'p') {
      ans = P;
      wrong = [{ s: notP, tag: 'Pᶜ', why: '이 집합은 조건 p를 만족하지 않는 원소를 모은 Pᶜ, 곧 ~p의 진리집합입니다.' }];
      note = `U의 원소 가운데 조건 p를 참이 되게 하는 것을 모두 모으면 P = ${setText(P)}입니다.`;
    } else if (mode === 'not') {
      ans = notP;
      wrong = [{ s: P, tag: 'P', why: '이 집합은 조건 p의 진리집합 P입니다. ~p의 진리집합은 P에 속하지 않는 원소를 모은 Pᶜ입니다.' }];
      note = `P = ${setText(P)}이므로 ~p의 진리집합은 Pᶜ = ${setText(notP)}입니다.`;
    } else if (mode === 'and') {
      ans = cap;
      wrong = [{ s: cup, tag: 'P ∪ Q', why: '이 집합은 ‘p 또는 q’의 진리집합 P ∪ Q입니다. ‘그리고’의 진리집합은 교집합 P ∩ Q입니다.' }];
      note = `P = ${setText(P)}, Q = ${setText(Q)}이므로 ‘p 그리고 q’의 진리집합은 P ∩ Q = ${setText(cap)}입니다.`;
    } else {
      ans = cup;
      wrong = [{ s: cap, tag: 'P ∩ Q', why: '이 집합은 ‘p 그리고 q’의 진리집합 P ∩ Q입니다. ‘또는’의 진리집합은 합집합 P ∪ Q입니다.' }];
      note = `P = ${setText(P)}, Q = ${setText(Q)}이므로 ‘p 또는 q’의 진리집합은 P ∪ Q = ${setText(cup)}입니다.`;
    }
    // 너무 뻔한 문제(빈 집합 · U 전체가 답)와 겹치는 보기는 다시 만든다
    if (!ans.length || ans.length === UNIVERSE.length) continue;
    const taken = [setText(ans), ...wrong.map(w => setText(w.s))];
    if (new Set(taken).size !== taken.length || wrong.some(w => !w.s.length)) continue;
    const miss = nearMiss(ans, ask.label, taken);
    if (!miss) continue;
    wrong.push(miss);
    return {
      u: 'set', d: '전체집합 U = {1, 2, 3, …, 10}에 대하여', mode,
      p: qc ? `p: ${pc.t}\nq: ${qc.t}` : `p: ${pc.t}`,
      ans: setText(ans), n: note, w: wrong.map(w => ({ t: setText(w.s), tag: w.tag, why: w.why })),
    };
  }
  return null;
}

/* ───────── 방 만들기 ───────── */
function tagOf(type) { const t = TYPES[type]; return t.form ? `${t.name} · ${t.form}` : t.name; }
function formOf(type) { const t = TYPES[type]; return t.form ? `(${t.form.replace(/ /g, ' ')})` : ''; }
// 촛대 실마리: 원래 명제를 처음 나오는 쉼표에서 가정과 결론으로 나눈다
function splitHint(p) {
  const at = p.indexOf(', ');
  return at > 0 ? `가정 p: ${p.slice(0, at)}\n결론 q: ${p.slice(at + 2)}` : '';
}
// extra로 명판 문장(prop) · 질문(prompt) · 논리식(chip) · 명판 제목(eyebrow) · 실마리(hint)를 방마다 바꿀 수 있다
function newRoom(kind, item, answer, note, options, extra) {
  return Object.assign({
    kind, unit: UNITS[item.u] ? item.u : 'set', domain: item.d || '', prop: item.p ? `“${item.p}”` : '', answer, note,
    hint: kind === 'neg' ? NEG_HINT : kind === 'cond' ? COND_HINT : item.p ? splitHint(item.p) : '',
    options, status: null, wrongHere: 0, lensUsed: false,
  }, extra || {});
}
function whyOf(type) {
  const t = TYPES[type];
  return type === 'partial' ? `고른 문장은 ${t.desc}` : `고른 문장은 ‘${t.name}’${formOf(type)}입니다. ${t.desc}`;
}
// 오답 보기: 대우와 역의 앞뒤 절을 엇갈려 붙여, 자리는 바꿨지만 한쪽만 부정한 문장(~q → p 또는 q → ~p)을 만든다
function clausesOf(s) { const at = s.indexOf(', '); return [s.slice(0, at), s.slice(at + 2)]; }
function partialOf(item) {
  const [c1, c2] = clausesOf(item.c), [v1, v2] = clausesOf(item.v);
  return rand() < 0.5 ? `${c1}, ${v2}` : `${v1}, ${c2}`;
}
function contraRoom(item) {
  const wrong = item.b
    ? [{ text: item.b, type: 'bad' }, pick([{ text: item.v, type: 'converse' }, { text: partialOf(item), type: 'partial' }])]
    : [{ text: item.v, type: 'converse' }, { text: partialOf(item), type: 'partial' }];
  const notes = [TYPES.contra.desc];
  if (item.b) notes.push(DEMORGAN);
  if (item.n) notes.push(item.n);
  return newRoom('contra', item, item.c, notes.join(' '), shuffle([
    { text: item.c, correct: true, tag: tagOf('contra') },
    ...wrong.map(w => ({ text: w.text, correct: false, tag: tagOf(w.type), why: whyOf(w.type) })),
  ]));
}
// 역 찾기: 같은 명제에서 대우 대신 역(q → p)을 고른다
function converseRoom(item) {
  const make = TYPES.converse.make;
  return newRoom('converse', item, item.v,
    `${make} 원래 명제가 참이어도 역은 거짓일 수 있습니다. 참·거짓이 언제나 같은 것은 대우뿐입니다.`,
    shuffle([
      { text: item.v, correct: true, tag: tagOf('converse') },
      { text: item.c, correct: false, tag: tagOf('contra'), why: `고른 문장은 ‘대우’${formOf('contra')}입니다. 이번 방은 ‘역’을 찾는 방입니다. ${make}` },
      { text: partialOf(item), correct: false, tag: tagOf('partial'), why: `고른 문장은 자리를 바꾸면서 한쪽만 부정했습니다. 이번 방은 ‘역’을 찾는 방입니다. ${make}` },
    ]));
}
function negRoom(item) {
  return newRoom('neg', item, item.neg, '부정은 원래 명제와 참·거짓이 정반대입니다. ' + item.n, shuffle([
    { text: item.neg, correct: true, tag: '올바른 부정' },
    ...item.w.map(w => ({ text: w.t, correct: false, tag: w.tag, why: w.why })),
  ]));
}
function condRoom(item) {
  // 보기 순서는 충분 · 필요 · 필요충분으로 고정
  return newRoom('cond', item, COND_LABEL[item.ans], item.n,
    ['suf', 'nec', 'both'].map(k => ({ text: COND_LABEL[k], correct: k === item.ans, tag: COND_TAG[k], why: `${COND_WHY[k]} ${item.n}` })),
    { prop: `p: ${item.p}\nq: ${item.q}` });
}
function counterRoom(item) {
  return newRoom('counter', item, item.ce, '반례는 가정은 만족하지만 결론은 만족하지 않는 예입니다. 반례가 하나라도 있으면 명제는 거짓입니다.', shuffle([
    { text: item.ce, correct: true, tag: '가정 ○ · 결론 ×' },
    { text: item.ok, correct: false, tag: '가정 ○ · 결론 ○', why: '이 값은 가정과 결론을 모두 만족하므로 명제가 성립하는 예입니다. 반례는 가정은 만족하지만 결론은 만족하지 않아야 합니다.' },
    { text: item.out, correct: false, tag: '가정 ×', why: '이 값은 가정을 만족하지 않습니다. 가정을 만족하지 않는 값으로는 명제가 거짓임을 보일 수 없습니다.' },
  ]));
}
function truthRoom(item) {
  return newRoom('truth', item, item.t, item.n, shuffle([
    { text: item.t, correct: true, tag: '참' },
    ...item.f.map(f => ({ text: f.t, correct: false, tag: '거짓', why: `고른 명제는 거짓입니다. ${f.why}` })),
  ]), { prop: '다음 세 명제 가운데 참인 것은 하나뿐입니다.', hint: TRUTH_HINT });
}
function tsetRoom(item) {
  const ask = TSET_ASK[item.mode];
  return newRoom('tset', item, item.ans, item.n, shuffle([
    { text: item.ans, correct: true, tag: `${ask.chip} · 정답` },
    ...item.w.map(w => ({ text: w.t, correct: false, tag: w.tag, why: w.why })),
  ]), { prop: item.p, eyebrow: ask.eyebrow, prompt: ask.prompt, chip: ask.chip, hint: TSET_HINT, mode: item.mode });
}

// 최근에 낸 문제는 한동안 다시 내지 않는다 (판이 바뀌어도, 연습에서도)
const recentItems = [];
function itemKey(item) { return [item.d, item.p || item.t, item.q].join('|'); }
// list(직접 쓴 문제)와 gens(숫자를 바꿔 만드는 문제)에서 하나를 뽑는다.
// 직접 쓴 문제는 최근에 내지 않은 것 가운데서, 모두 최근에 냈으면 가장 오래전에 낸 것을 고른다 (방금 낸 문제는 다시 나오지 않는다)
function draw(list, gens) {
  const avoid = seededDraw || recentItems;
  let item = null;
  if (gens.length && (!list.length || rand() < 0.35)) {
    for (let k = 0; k < 15; k++) {
      item = pick(gens)();
      if (!avoid.includes(itemKey(item))) break;
    }
  } else {
    const fresh = list.filter(it => !avoid.includes(itemKey(it)));
    const age = it => avoid.indexOf(itemKey(it));
    item = fresh.length ? pick(fresh) : list.reduce((best, it) => (age(it) < age(best) ? it : best));
  }
  remember(item);
  return item;
}
function remember(item) {
  const key = itemKey(item), at = recentItems.indexOf(key);
  if (seededDraw) seededDraw.push(key);
  if (at >= 0) recentItems.splice(at, 1);
  recentItems.push(key);
  if (recentItems.length > 40) recentItems.shift();
}
function drawTset() {
  let item = null;
  for (let k = 0; k < 10; k++) {
    item = tsetItem();
    if (!item || !(seededDraw || recentItems).includes(itemKey(item))) break;
  }
  if (item) remember(item);
  return item;
}
// 방 종류마다 새 방을 만든다 (특별한 방과 유형별 연습이 함께 쓴다)
const ROOM_MAKERS = {
  contra: () => contraRoom(draw([...BANK.t1, ...BANK.t2, ...BANK.t3], [...GENERATORS, ...T3_GENS])),
  converse: () => converseRoom(draw([...BANK.t1, ...BANK.t2], GENERATORS)),
  neg: () => negRoom(draw(BANK.neg, [])),
  cond: () => condRoom(draw(BANK.cond, COND_GENS)),
  counter: () => counterRoom(draw(BANK.counter, COUNTER_GENS)),
  truth: () => truthRoom(draw(BANK.truth, [])),
  tset: () => { const item = drawTset(); return item ? tsetRoom(item) : ROOM_MAKERS.cond(); },   // (못 만드는 일은 사실상 없다)
};
const SPECIAL_KINDS = ['cond', 'counter', 'neg', 'truth', 'tset'];
// 방 Ⅰ: 대우, Ⅱ: 대우 또는 역 찾기, Ⅲ·Ⅳ: 수학 대우와 특별한 방(조건·반례·부정·참거짓·진리집합)을 무작위 순서로,
// Ⅴ: ‘그리고’·‘또는’이 섞인 대우 (명제의 ‘이’는 고1 공통수학에서 다루지 않으므로 내지 않는다)
function buildRooms() {
  const r1 = contraRoom(draw(BANK.t1, []));
  const second = draw(BANK.t1, []);
  const r2 = rand() < 0.5 ? contraRoom(second) : converseRoom(second);
  const r3 = contraRoom(draw(BANK.t2, GENERATORS));
  const r4 = ROOM_MAKERS[pick(SPECIAL_KINDS)]();
  const [m1, m2] = shuffle([r3, r4]);
  return [r1, r2, m1, m2, contraRoom(draw(BANK.t3, T3_GENS))];
}
