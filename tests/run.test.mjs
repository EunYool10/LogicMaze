// 도전 모드 계산: 금화와 판 기록이 계정 기록의 서버 확인 규칙(firestore.rules)을 늘 지키는지
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCore } from './load.mjs';

const C = loadCore();
const { REWARD, MODE_RULES } = C;
// firestore.rules의 isFairUpdate와 같은 계산: 늘어난 금화 ≤ 15 × 방 + 30 × 탈출 + 20 × 완벽, 방 ≤ 판 × 5
const maxEarned = s => s.rooms * 15 + s.clears * 30 + s.perfect * 20;

// 한 판을 흉내 낸다: 방마다 맞히거나 틀린다
function play(mode, plan) {
  const run = { mode, rooms: [], cleared: 0, wrong: 0, hp: MODE_RULES[mode].keys || 0, earned: { correct: 0, firstTry: 0 } };
  for (const step of plan) {
    if (step === 'x') { run.wrong += 1; run.hp -= 1; continue; }
    const first = step === 'o';
    const g = C.roomReward(run, first);
    run.earned.correct += g.correct;
    run.earned.firstTry += g.firstTry;
    run.cleared += 1;
  }
  return run;
}
const rnd = n => Math.floor(Math.random() * n);

test('어느 모드든 한 판의 금화가 서버 규칙 안에 든다', () => {
  for (const mode of ['maze', 'daily', 'weekly', 'endless', 'survival', 'time']) {
    for (let i = 0; i < 3000; i++) {
      const len = mode === 'maze' || mode === 'daily' ? 5 : mode === 'weekly' ? 10 : rnd(80);
      const plan = Array.from({ length: len }, () => ['o', 'o', 'v', 'x'][rnd(4)]);
      const run = play(mode, plan);
      const end = ['clear', 'fail', 'abandon', 'timeup'][rnd(4)];
      const res = C.settleRun(run, end);
      const s = res.stats;
      assert.equal(s.runs, 1);
      assert.ok(s.rooms <= 5 && s.rooms >= 0, `방 ${s.rooms}`);
      assert.ok(s.clears <= s.runs && s.perfect <= s.clears);
      assert.ok(res.total <= maxEarned(s), `${mode}: 금화 ${res.total} > ${maxEarned(s)}`);
      assert.ok(res.total <= 125, `${mode}: 한 판 금화 ${res.total}`);
    }
  }
});

test('금화는 앞의 다섯 방까지만 쌓인다', () => {
  const run = play('endless', Array(30).fill('o'));
  assert.equal(run.earned.correct, 5 * REWARD.correct);
  assert.equal(run.earned.firstTry, 5 * REWARD.firstTry);
  const res = C.settleRun(run, 'fail');
  assert.equal(res.clear, true);       // 방 10개를 넘겼으니 탈출로 친다
  assert.equal(res.perfect, true);
  assert.equal(res.total, 50 + 25 + 30 + 20);
  assert.equal(res.score, 30);
});

test('탈출 기준: 주간 10방 완주, 무한 · 생존 10방, 시간 15문제', () => {
  assert.equal(C.settleRun(play('weekly', Array(10).fill('o')), 'clear').clear, true);
  assert.equal(C.settleRun(play('weekly', Array(9).fill('o')), 'fail').clear, false);
  assert.equal(C.settleRun(play('survival', Array(9).fill('o')), 'fail').clear, false);
  assert.equal(C.settleRun(play('survival', Array(10).fill('o')), 'fail').clear, true);
  assert.equal(C.settleRun(play('time', Array(14).fill('o')), 'timeup').clear, false);
  assert.equal(C.settleRun(play('time', Array(15).fill('o')), 'timeup').clear, true);
  assert.equal(C.settleRun(play('maze', ['o', 'o', 'o', 'o']), 'abandon').clear, false);
});

test('주간 챌린지 점수 = 지나온 방 × 10 + 남은 열쇠', () => {
  const run = play('weekly', ['o', 'x', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o', 'o']);
  assert.equal(C.settleRun(run, 'clear').score, 10 * 10 + 2);
});

test('난이도는 방을 지날수록 오르고, 무한 미궁은 방 네 개 뒤에 수문장이 나온다', () => {
  for (const mode of ['endless', 'survival', 'time']) {
    let prev = 0;
    for (let n = 0; n < 60; n++) {
      const top = Math.max(...C.rampLv(mode, n));
      assert.ok(top >= prev, `${mode} ${n}`);
      prev = top;
    }
    assert.equal(Math.max(...C.rampLv(mode, 59)), 4);
  }
  const rooms = [];
  while (rooms.length < 21) rooms.push(...C.growRooms('endless', rooms));
  assert.deepEqual(rooms.slice(4, 7).map(r => r.boss && r.boss.n), [1, 2, 3]);
  assert.deepEqual(rooms.slice(11, 14).map(r => r.boss && r.boss.n), [1, 2, 3]);
  assert.ok(rooms.slice(0, 4).every(r => !r.boss));
  for (const r of rooms) assert.equal(JSON.parse(JSON.stringify(C.validateRoom(r))).length, 0);
  // 생존 · 시간 제한에는 수문장이 없다
  const sv = [];
  while (sv.length < 12) sv.push(...C.growRooms('survival', sv));
  assert.ok(sv.every(r => !r.boss));
});

test('순위표 이름: 시즌은 한국 시간 달, 주간은 월요일에 바뀐다', () => {
  // 2026-12-31 15:30 UTC = 2027-01-01 00:30 KST
  assert.equal(C.boardOf('endless', Date.UTC(2026, 11, 31, 15, 30)), 'endless-2027-01');
  assert.equal(C.boardOf('time', Date.UTC(2026, 11, 31, 14, 59)), 'time-2026-12');
  const mon = Date.UTC(2026, 11, 20, 15, 0);   // 2026-12-21 월요일 0시 KST
  assert.equal(C.boardOf('weekly', mon), 'weekly-' + (C.weekOf(C.kstDay(mon - 1)) + 1));
  assert.equal(C.boardOf('maze'), '');
  assert.equal(new Date(C.weekStart(C.weekOf(C.kstDay(mon))) * 86400e3).getUTCDay(), 1);
});
