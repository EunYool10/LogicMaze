// 문제 출제 검사: 잘못된 문제를 사용자에게 내지 않도록
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';

const C = loadCore();
const { BANK, KINDS, LEVELS, UNITS, MAKE, ROOM_MAKERS, GENERATORS, T3_GENS, COND_GENS, COUNTER_GENS, COND_LABEL, TYPES, ERRORS } = C;
const N = 400;   // 생성기마다 만들어 볼 횟수

// 샌드박스에서 만든 배열은 프로토타입이 달라 그대로 비교하면 다르다고 나오므로 JSON으로 옮겨 비교한다
const plain = x => JSON.parse(JSON.stringify(x));
function assertValid(room, where) {
  const bad = plain(C.validateRoom(room));
  assert.deepEqual(bad, [], `${where}: ${bad.join(' / ')}\n${JSON.stringify(room.options.map(o => o.text))}`);
}
const CONTRA_LISTS = ['t1', 't2', 't3'];

test('문제 은행: 모든 문항으로 만든 방이 형식 검사를 통과한다', () => {
  for (const k of CONTRA_LISTS) for (const it of BANK[k]) {
    assertValid(C.contraRoom(it), `대우 ${it.p}`);
    assertValid(C.vtruthRoom(it), `역의 참거짓 ${it.p}`);
    if (k !== 't3') assertValid(C.converseRoom(it), `역 ${it.p}`);
  }
  for (const it of BANK.neg) assertValid(C.negRoom(it), `부정 ${it.p}`);
  for (const it of BANK.cond) assertValid(C.condRoom(it), `조건 ${it.p}`);
  for (const it of BANK.counter) assertValid(C.counterRoom(it), `반례 ${it.p}`);
  for (const it of BANK.truth) assertValid(C.truthRoom(it), `참거짓 ${it.t}`);
});

test('문제 은행: 난이도 · 단원 · 역의 참거짓이 빠짐없이 적혀 있다', () => {
  for (const [k, list] of Object.entries(BANK)) for (const it of list) {
    assert.ok(LEVELS[it.lv], `${k} 난이도 없음: ${it.p || it.t}`);
    assert.ok(UNITS[it.u], `${k} 단원 없음: ${it.p || it.t}`);
    if (CONTRA_LISTS.includes(k)) {
      assert.equal(typeof it.vt, 'boolean', `역의 참거짓 없음: ${it.p}`);
      assert.ok(typeof it.vx === 'string' && it.vx.length > 8, `역의 반례 · 까닭 없음: ${it.p}`);
    }
  }
  // 유형마다 두 가지 넘는 난이도가 있어야 난이도별로 낼 수 있다
  for (const k of ['neg', 'cond', 'counter', 'truth']) assert.ok(new Set(BANK[k].map(it => it.lv)).size >= 2, k);
  assert.ok(new Set([...BANK.t1, ...BANK.t2, ...BANK.t3].map(it => it.lv)).size === 4);
});

test('대우 문항: 가정과 결론 사이 쉼표가 하나이고 대우 · 역 · 함정이 서로 다르다', () => {
  for (const k of CONTRA_LISTS) for (const it of BANK[k]) {
    for (const s of [it.p, it.c, it.v]) assert.equal(s.split(', ').length, 2, `쉼표: ${s}`);
    assert.notEqual(it.c, it.v);
    assert.notEqual(it.c, it.p);
    assert.notEqual(it.v, it.p);
    if (it.b) assert.ok(![it.c, it.v, it.p].includes(it.b), `잘못된 부정이 정답과 같음: ${it.b}`);
    for (let r = 0; r < 6; r++) {
      const part = C.partialOf(it);
      assert.ok(![it.c, it.v, it.p].includes(part), `한쪽만 부정 보기가 다른 보기와 같음: ${part}`);
    }
  }
});

test('겹치는 문항이 없다 (같은 유형 안에서 띄어쓰기와 문장 부호를 빼고 비교)', () => {
  const norm = s => String(s).replace(/[\s.,·“”‘’]/g, '');
  const groups = { contra: CONTRA_LISTS.flatMap(k => BANK[k]), neg: BANK.neg, cond: BANK.cond, counter: BANK.counter, truth: BANK.truth };
  for (const [g, list] of Object.entries(groups)) {
    const seen = new Map();
    for (const it of list) {
      const key = norm([it.d, it.p || it.t, it.q || ''].join('|'));
      assert.ok(!seen.has(key), `${g} 겹침: ${it.p || it.t}`);
      seen.set(key, it);
    }
  }
});

test('정답과 해설이 맞는다', () => {
  for (const k of CONTRA_LISTS) for (const it of BANK[k]) {
    const r = C.contraRoom(it);
    assert.equal(r.answer, it.c);
    assert.ok(r.note.includes(TYPES.contra.desc));
    const v = C.vtruthRoom(it);
    assert.ok(v.note.startsWith(it.vt ? '역도 참입니다.' : '역은 거짓입니다.'), v.note);
    assert.equal(v.answer, it.vt ? '역도 참이다.' : '역은 거짓이다.');
  }
  for (const it of BANK.cond) {
    const r = C.condRoom(it);
    assert.equal(r.answer, COND_LABEL[it.ans]);
    const pq = it.n.includes('p ⇒ q는 참'), qp = it.n.includes('q ⇒ p는 참');
    const pqF = it.n.includes('p ⇒ q는 거짓'), qpF = it.n.includes('q ⇒ p는 거짓');
    if (it.ans === 'suf') assert.ok(pq && qpF, `충분조건 해설: ${it.n}`);
    if (it.ans === 'nec') assert.ok(qp && pqF, `필요조건 해설: ${it.n}`);
    if (it.ans === 'both') assert.ok(!pqF && !qpF, `필요충분조건 해설: ${it.n}`);
  }
  for (const it of BANK.counter) {
    const r = C.counterRoom(it);
    assert.equal(r.answer, it.ce);
    assert.equal(new Set([it.ce, it.ok, it.out]).size, 3);
  }
  for (const it of BANK.truth) assert.ok(it.f.every(f => f.why && f.t !== it.t));
});

test('오답 보기마다 원인이 정해져 있다', () => {
  for (const kind of Object.keys(MAKE)) {
    for (let i = 0; i < 80; i++) {
      const room = ROOM_MAKERS[kind]();
      for (const o of room.options) if (!o.correct) assert.ok(ERRORS[o.e], `${kind}: ${o.text} → ${o.e}`);
    }
  }
});

// 생성기의 수학을 따로 계산해 맞춰 본다
const num = s => Number(String(s).replace('−', '-'));
test('대우 생성기: 원래 명제가 참이고 역의 반례가 정말 반례다', () => {
  for (let i = 0; i < N; i++) {
    const g = C.GENERATORS;
    let m;
    const a0 = C.runGen(g[0]);
    m = a0.p.match(/^x (>|≥) (\d+)이면, x \1 (\d+)이다\.$/);
    assert.ok(m, a0.p);
    const [b, a] = [num(m[2]), num(m[3])];
    assert.ok(b > a, a0.p);                               // x > b ⇒ x > a 가 참
    const x = num(a0.vx.match(/x = (−?\d+)/)[1]);
    const ge = m[1] === '≥';
    assert.ok(ge ? x >= a && !(x >= b) : x > a && !(x > b), `역의 반례: ${a0.vx}`);
    const a1 = C.runGen(g[1]);
    m = a1.p.match(/^n이 (\d+)의 배수이면, n은 (\d+)의 배수이다\.$/);
    assert.ok(num(m[1]) % num(m[2]) === 0 && num(m[1]) > num(m[2]), a1.p);
    const a2 = C.runGen(g[2]);
    m = a2.p.match(/^x = (\d+)이면, x² = (\d+)이다\.$/);
    assert.equal(num(m[1]) ** 2, num(m[2]));
    const a3 = C.runGen(g[3]);
    assert.equal(a3.vt, true);
    const t3 = C.runGen(T3_GENS[0]);
    m = t3.p.match(/^(\d+) < x < (\d+)이면, \(x − (\d+)\)\(x − (\d+)\) < 0이다\.$/);
    assert.ok(m && num(m[1]) < num(m[2]) && m[1] === m[3] && m[2] === m[4], t3.p);
  }
});

// 조건 글을 판정 함수로 바꾼다 (생성기가 쓰는 모양만)
function predicate(t) {
  let m;
  if ((m = t.match(/^x (>|≥|<|≤) (−?\d+)$/))) { const a = num(m[2]); return { '>': x => x > a, '≥': x => x >= a, '<': x => x < a, '≤': x => x <= a }[m[1]]; }
  if ((m = t.match(/^x = (−?\d+)$/))) { const a = num(m[1]); return x => x === a; }
  if ((m = t.match(/^n은 (\d+)의 배수$/))) { const k = num(m[1]); return n => n % k === 0; }
  if ((m = t.match(/^x² − (\d+)x \+ (\d+) = 0$/))) { const s = num(m[1]), p = num(m[2]); return x => x * x - s * x + p === 0; }
  throw new Error('모르는 조건: ' + t);
}
test('필요 · 충분조건 생성기: 정답이 실제 포함 관계와 맞는다', () => {
  for (let i = 0; i < N; i++) {
    for (const g of COND_GENS) {
      const it = C.runGen(g);
      const P = predicate(it.p), Q = predicate(it.q);
      const xs = it.d.startsWith('자연수') ? Array.from({ length: 200 }, (_, k) => k + 1) : Array.from({ length: 81 }, (_, k) => (k - 40) / 2);
      const pq = xs.every(x => !P(x) || Q(x)), qp = xs.every(x => !Q(x) || P(x));
      const want = pq && qp ? 'both' : pq ? 'suf' : qp ? 'nec' : 'none';
      assert.equal(it.ans, want, `${it.p} / ${it.q}`);
    }
  }
});
test('반례 생성기: 반례는 가정 ○ 결론 ×, 성립 예는 둘 다 ○, 가정 × 보기는 가정을 만족하지 않는다', () => {
  const parts = it => it.p.match(/^(.+)이면, (.+)이다\.$/).slice(1);
  const pred = s => {
    let m;
    if ((m = s.match(/^x² = (\d+)$/))) { const v = num(m[1]); return x => x * x === v; }
    if ((m = s.match(/^x² > (\d+)$/))) { const v = num(m[1]); return x => x * x > v; }
    if ((m = s.match(/^x = (\d+)$/))) { const v = num(m[1]); return x => x === v; }
    if ((m = s.match(/^x > (\d+)$/))) { const v = num(m[1]); return x => x > v; }
    if ((m = s.match(/^n이 (\d+)의 배수$/)) || (m = s.match(/^n은 (\d+)의 배수$/))) { const v = num(m[1]); return n => n % v === 0; }
    throw new Error('모르는 조건: ' + s);
  };
  const val = s => num(s.split(' = ')[1]);
  for (let i = 0; i < N; i++) {
    for (const g of COUNTER_GENS) {
      const it = C.runGen(g);
      const [h, c] = parts(it).map(pred);
      assert.ok(h(val(it.ce)) && !c(val(it.ce)), `반례: ${it.p} / ${it.ce}`);
      assert.ok(h(val(it.ok)) && c(val(it.ok)), `성립 예: ${it.p} / ${it.ok}`);
      assert.ok(!h(val(it.out)), `가정 ×: ${it.p} / ${it.out}`);
    }
  }
});

// 진리집합: 조건을 다시 계산해 정답 집합을 맞춰 본다
function setCond(t) {
  let m;
  if ((m = t.match(/^x는 (\d+)의 배수$/))) { const k = num(m[1]); return x => x % k === 0; }
  if ((m = t.match(/^x는 (\d+)의 약수$/))) { const k = num(m[1]); return x => k % x === 0; }
  if (t === 'x는 소수') return x => [2, 3, 5, 7].includes(x);
  if (t === 'x는 홀수') return x => x % 2 === 1;
  return predicate(t);
}
test('진리집합: 정답 집합이 조건과 맞고 함정 보기는 모두 다르다', () => {
  const U = Array.from({ length: 10 }, (_, k) => k + 1), txt = xs => (xs.length ? `{${xs.join(', ')}}` : '∅');
  for (const mode of ['p', 'not', 'and', 'or']) {
    for (let i = 0; i < N / 2; i++) {
      const it = C.tsetItem(mode);
      const lines = it.p.split('\n').map(l => l.replace(/^[pq]: /, ''));
      const P = U.filter(setCond(lines[0])), Q = lines[1] ? U.filter(setCond(lines[1])) : [];
      const want = mode === 'p' ? P : mode === 'not' ? U.filter(x => !P.includes(x)) : mode === 'and' ? P.filter(x => Q.includes(x)) : U.filter(x => P.includes(x) || Q.includes(x));
      assert.equal(it.ans, txt(want), it.p);
      assert.ok(it.n.includes(txt(want)), `해설에 정답 집합이 없음: ${it.n}`);
      assert.equal(new Set([it.ans, ...it.w.map(w => w.t)]).size, 1 + it.w.length);
      assertValid(C.tsetRoom(it), it.p);
    }
  }
});

test('생성기로 만든 방이 모두 형식 검사를 통과하고 문제 번호 · 난이도가 붙는다', () => {
  for (const kind of Object.keys(MAKE)) {
    for (let i = 0; i < N; i++) {
      const room = ROOM_MAKERS[kind]();
      assertValid(room, kind);
      assert.match(room.qid, /^[a-z]{3,8}:[a-z0-9:]{2,24}$/);
      assert.ok(LEVELS[room.lv]);
    }
  }
});

test('난이도를 골라 낼 수 있다', () => {
  for (const kind of Object.keys(MAKE)) {
    for (const lv of [1, 2, 3, 4]) {
      const counts = {};
      for (let i = 0; i < 40; i++) { const r = C.makeRoom(kind, { lv }); counts[r.lv] = (counts[r.lv] || 0) + 1; }
      // 그 난이도의 문항이 있으면 대부분 그 난이도로 나온다
      const has = kind === 'tset' || [...(C.KIND_POOLS[kind] ? C.KIND_POOLS[kind]()[0] : [])].some(it => (it.lv || 2) === lv)
        || (C.KIND_POOLS[kind] && C.KIND_POOLS[kind]()[1].some(g => g.lv === lv));
      if (has) assert.ok((counts[lv] || 0) >= 30, `${kind} 난이도 ${lv}: ${JSON.stringify(counts)}`);
    }
  }
});

test('오늘의 미궁은 같은 날 같은 방, 한 판 안에서 같은 문항이 겹치지 않는다', () => {
  for (let d = 20400; d < 20460; d++) {
    const seed = (Math.imul(d, 2654435761) ^ 0x4c6f6769) >>> 0;
    const a = C.withSeed(seed, C.buildRooms), b = C.withSeed(seed, C.buildRooms);
    assert.deepEqual(plain(a.map(r => [r.prop, r.answer, r.options.map(o => o.text)])), plain(b.map(r => [r.prop, r.answer, r.options.map(o => o.text)])));
    assert.equal(new Set(a.map(r => C.itemKey(r.item))).size, 5);
  }
});

test('주간 챌린지: 주마다 같은 열 개 방, 마지막 세 방은 한 명제의 수문장', () => {
  for (let w = 2900; w < 2930; w++) {
    const a = C.withSeed(C.weekSeed(w), C.buildWeekly), b = C.withSeed(C.weekSeed(w), C.buildWeekly);
    assert.equal(a.length, 10);
    assert.deepEqual(plain(a.map(r => r.prop)), plain(b.map(r => r.prop)));
    const boss = a.slice(7);
    assert.deepEqual(plain(boss.map(r => r.kind)), ['contra', 'converse', 'vtruth']);
    assert.ok(boss.every(r => r.boss && r.item === boss[0].item));
    assert.ok(a.every(r => C.validateRoom(r).length === 0));
    assert.equal(new Set(a.slice(0, 8).map(r => C.itemKey(r.item))).size, 8, '한 판 안에서 같은 문항이 겹침');
  }
});

test('비슷한 문제: 같은 유형 · 같은 난이도, 생성기 문항이면 같은 생성기', () => {
  for (const kind of Object.keys(MAKE)) {
    for (let i = 0; i < 30; i++) {
      const room = ROOM_MAKERS[kind]();
      const sim = C.similarRoom(C.specOf(room));
      assert.equal(sim.kind, room.kind);
      assertValid(sim, 'similar ' + kind);
      if (kind !== 'tset') {
        if (room.gid) assert.equal(sim.gid, room.gid);
        else {
          // 같은 유형 · 같은 난이도에 다른 문항이 있으면 같은 난이도로 낸다
          const [list, gens] = C.KIND_POOLS[kind]();
          const others = list.filter(it => (it.lv || 2) === room.lv && C.itemKey(it) !== C.itemKey(room.item)).length + gens.filter(g => g.lv === room.lv).length;
          if (others) assert.equal(sim.lv, room.lv, `${kind}: ${room.prop}`);
        }
      }
      if (!room.gid && kind !== 'tset') assert.notEqual(C.itemKey(sim.item), C.itemKey(room.item), '같은 문항을 다시 냄');
    }
  }
});

test('검사기가 잘못된 방을 잡아낸다', () => {
  const room = C.contraRoom(BANK.t1[0]);
  const broken = [
    { ...room, options: room.options.map(o => ({ ...o, correct: true })) },
    { ...room, options: room.options.map(o => ({ ...o, correct: false })) },
    { ...room, options: [room.options[0], room.options[0], room.options[1]] },
    { ...room, prop: '“x > undefined이면”' },
    { ...room, note: '' },
    { ...room, prop: room.prop + '(' },
    { ...room, options: room.options.map(o => (o.correct ? o : { ...o, why: '' })) },
    { ...room, options: room.options.map(o => (o.correct ? o : { ...o, e: '' })) },
    { ...room, answer: '다른 답' },
  ];
  for (const b of broken) assert.ok(C.validateRoom(b).length > 0, JSON.stringify(b.options.map(o => o.text)));
});
