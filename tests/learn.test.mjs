// 학습 기록: 세기 · 여러 기기 더하기 · 옮겨 오기 · 업적
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';

const C = loadCore();
const plain = x => JSON.parse(JSON.stringify(x));

test('처음 고른 보기를 유형 · 난이도 · 단원 · 날짜 · 문제별로 센다', () => {
  const L = C.emptyLearn();
  C.learnAnswer(L, { kind: 'contra', lv: 2, unit: 'set', qid: 'contra:q12345678', ok: true, day: 20000 });
  C.learnAnswer(L, { kind: 'contra', lv: 4, unit: 'eq', qid: 'contra:q12345678', ok: false, day: 20000 });
  C.learnAnswer(L, { kind: 'neg', lv: 4, unit: 'eq', ok: true, day: 20001 });
  assert.deepEqual(plain(L.k.contra.slice(0, 2)), [2, 1]);
  assert.deepEqual(plain(L.l['4'].slice(0, 2)), [2, 1]);
  assert.deepEqual(plain(L.u.eq.slice(0, 2)), [2, 1]);
  assert.deepEqual(plain(L.d['20000'].slice(0, 2)), [2, 1]);
  assert.equal(L.q['contra:q12345678'][0], 2);
  assert.equal(L.c.deep, 1);
  C.learnError(L, 'swap');
  C.learnError(L, 'swap');
  C.learnError(L, '없는원인');
  assert.deepEqual(plain(L.e), { swap: 2 });
});

test('오래된 날짜와 오래 안 본 문제는 지운다', () => {
  const L = C.emptyLearn();
  C.learnAnswer(L, { kind: 'cond', lv: 1, unit: 'set', ok: true, day: 1000 });
  C.learnAnswer(L, { kind: 'cond', lv: 1, unit: 'set', ok: true, day: 1000 + C.LEARN_DAYS + 1 });
  assert.equal(Object.keys(L.d).length, 1);
  for (let i = 0; i < C.LEARN_QMAX + 30; i++) C.learnAnswer(L, { kind: 'cond', lv: 1, unit: 'set', qid: 'cond:q' + String(i).padStart(8, '0'), ok: true, t: i + 1 });
  assert.equal(Object.keys(L.q).length, C.LEARN_QMAX);
  assert.ok(!L.q['cond:q00000000'], '가장 오래 안 본 문제가 남음');
});

test('여러 기기의 몫을 겹치지 않게 더한다', () => {
  const a = C.emptyLearn(), b = C.emptyLearn();
  for (let i = 0; i < 3; i++) C.learnAnswer(a, { kind: 'truth', lv: 2, unit: 'set', ok: true, day: 20000 });
  for (let i = 0; i < 2; i++) C.learnAnswer(b, { kind: 'truth', lv: 2, unit: 'set', ok: false, day: 20000 });
  C.learnRun(a, 'endless', 12, 'fail', 100);
  C.learnRun(b, 'endless', 20, 'fail', 200);
  a.a.first = 500; b.a.first = 300;
  const S = C.sumLearn([a, b]);
  assert.deepEqual(plain(S.k.truth.slice(0, 2)), [5, 3]);
  assert.equal(S.b.endless, 20);
  assert.equal(S.a.first, 300);
  assert.deepEqual(plain(S.r.map(r => r.s)), [20, 12]);
});

test('손상된 기록은 버리고 모양을 맞춘다', () => {
  const L = C.sanitizeLearn({ k: { contra: [5, 9], nope: [1, 1], neg: 'x' }, e: { swap: -3, half: 2 }, b: { endless: 'abc', time: 7 }, r: [{ m: 'hack', s: 1, t: 1 }, { m: 'time', s: 3, t: 5 }], a: { first: 10, fake: 1 } });
  assert.deepEqual(plain(L.k.contra.slice(0, 2)), [5, 5]);
  assert.equal(L.k.nope, undefined);
  assert.deepEqual(plain(L.e), { half: 2 });
  assert.deepEqual(plain(L.b), { time: 7 });
  assert.equal(L.r.length, 1);
  assert.deepEqual(plain(L.a), { first: 10 });
});

test('지난 버전의 유형별 정답률과 오답 노트를 옮겨 온다', () => {
  const notes = [
    { k: 'contra', w: 'b', o: [{ t: 'a', c: 1, g: '대우 · ~q → ~p' }, { t: 'b', c: 0, g: '역 · q → p' }] },
    { k: 'contra', w: 'b', o: [{ t: 'a', c: 1, g: '대우 · ~q → ~p' }, { t: 'b', c: 0, g: '한쪽만 부정' }] },
    { k: 'neg', w: 'b', o: [{ t: 'a', c: 1, g: '올바른 부정' }, { t: 'b', c: 0, g: '드모르간 위반' }] },
    { k: 'counter', w: 'b', o: [{ t: 'a', c: 1, g: '가정 ○ · 결론 ×' }, { t: 'b', c: 0, g: '가정 ×' }] },
    { k: 'cond', w: '필요충분조건', a: '충분조건', o: [] },
  ];
  const L = C.migrateLearn({ contra: [10, 7], neg: [3, 9], bad: [1, 1] }, notes);
  assert.deepEqual(plain(L.k.contra.slice(0, 2)), [10, 7]);
  assert.deepEqual(plain(L.k.neg.slice(0, 2)), [3, 3]);
  assert.equal(L.k.bad, undefined);
  assert.deepEqual(plain(L.e), { swap: 1, half: 1, demorgan: 1, 'ce-hyp': 1, 'cond-both': 1 });
});

test('업적: 조건을 채우면 한 번만 얻는다', () => {
  const L = C.emptyLearn();
  const ctx = { L, stats: { runs: 3, clears: 1, perfect: 0, rooms: 12 }, dailyBest: 0 };
  assert.deepEqual(plain(C.checkAchievements(L, ctx, 1)), ['first']);
  assert.deepEqual(plain(C.checkAchievements(L, ctx, 2)), []);
  L.b.endless = 25;
  L.c.boss = 1;
  const got = plain(C.checkAchievements(L, ctx, 3));
  assert.ok(got.includes('deep20') && got.includes('boss') && !got.includes('deep50'));
  assert.equal(C.ACHIEVEMENTS.length, new Set(C.ACHIEVEMENTS.map(a => a.id)).size);
});

test('성적표 등급과 이어서 공부한 날', () => {
  assert.equal(C.gradeOf([4, 4]), '기록 부족');
  assert.equal(C.gradeOf([10, 9]), '탁월');
  assert.equal(C.gradeOf([20, 15]), '우수');
  assert.equal(C.gradeOf([10, 6]), '보통');
  assert.equal(C.gradeOf([10, 2]), '노력');
  const L = C.emptyLearn();
  for (const d of [99, 100, 101, 103]) C.learnAnswer(L, { kind: 'neg', lv: 1, unit: 'set', ok: true, day: d });
  assert.equal(C.studyStreak(L, 103), 1);
  assert.equal(C.studyStreak(L, 102), 3);
});
