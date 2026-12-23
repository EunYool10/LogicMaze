'use strict';

/* ───────── 도전 모드 (화면과 떨어진 계산) ─────────
   maze: 다섯 방 미궁 · daily: 오늘의 미궁 · weekly: 주간 챌린지(열 개 방, 마지막은 수문장)
   endless: 무한 미궁(방 네 개마다 수문장) · survival: 생존(열쇠 하나) · time: 시간 제한(90초)

   금화와 판 기록은 어느 모드든 한 판으로 센다 (계정 기록의 서버 확인 규칙을 그대로 지키기 위해서):
   금화는 앞의 다섯 방까지만(정답 10 · 첫 시도 +5), 탈출 +30, 완벽 +20. 지나온 방은 다섯 개까지 더한다. */
const MODE_NAMES = { maze: '미궁', daily: '오늘의 미궁', weekly: '주간 챌린지', endless: '무한 미궁', survival: '생존 모드', time: '시간 제한 도전' };
const PAID_ROOMS = 5;
const TIME_LIMIT = 90;       // 초
const TIME_PENALTY = 5;      // 틀리면 줄어드는 초
const WEEKLY_ROOMS = 10;
const OPEN_MODES = ['endless', 'survival', 'time'];   // 끝없이 이어지는 모드 (방을 그때그때 만든다)
const RANKED_MODES = ['endless', 'survival', 'time'];
// 모드마다: 처음 열쇠 · 물건을 쓸 수 있는지 · 탈출로 치는 기준
const MODE_RULES = {
  maze: { keys: BASE_KEYS, items: true },
  daily: { keys: BASE_KEYS, items: false },
  weekly: { keys: BASE_KEYS, items: false, clearAt: WEEKLY_ROOMS },
  endless: { keys: BASE_KEYS, items: true, clearAt: 10 },
  survival: { keys: 1, items: false, clearAt: 10 },
  time: { keys: 0, items: false, clearAt: 15 },
};
// 끝없는 모드에서 나오는 방의 비율
const OPEN_MIX = [['contra', 3], ['converse', 1], ['vtruth', 1], ['neg', 1], ['cond', 1], ['counter', 1], ['truth', 1], ['tset', 1]];
const WEEK_SPECIAL = ['cond', 'counter', 'neg', 'truth', 'tset', 'vtruth'];

// 지난 방 수(n)에 따라 낼 난이도
function rampLv(mode, n) {
  if (mode === 'survival') return n < 3 ? [1, 2] : n < 6 ? [2, 3] : n < 10 ? [3] : [3, 4];
  if (mode === 'time') return n < 5 ? [1, 2] : n < 12 ? [2, 3] : [3, 4];
  return n < 4 ? [1, 2] : n < 10 ? [2] : n < 20 ? [2, 3] : n < 30 ? [3] : [3, 4];
}
// 무한 미궁: 보통 방 네 개 뒤에 수문장(방 세 개)이 나온다
const ENDLESS_CYCLE = 7;
function isBossSlot(mode, made) { return mode === 'endless' && made % ENDLESS_CYCLE === 4; }

// 끝없는 모드의 다음 방(수문장이면 세 개)을 만든다. 바로 앞 방과 같은 유형은 되도록 피한다
function growRooms(mode, rooms) {
  const made = rooms.length;
  if (isBossSlot(mode, made)) return bossRooms(drawBoss(rampLv(mode, made + 6)));
  const prev = made ? rooms[made - 1].kind : '';
  let kind = pickWeighted(OPEN_MIX);
  if (kind === prev) kind = pickWeighted(OPEN_MIX);
  return [makeRoom(kind, { lv: rampLv(mode, made) })];
}

// 주간 챌린지: 주 번호로 정한 난수로 누구에게나 같은 열 개 방 (마지막 세 방은 수문장)
function weekSeed(week) { return (Math.imul(week, 2246822519) ^ 0x57656b6c) >>> 0; }
function buildWeekly() {
  const special = lv => makeRoom(pick(WEEK_SPECIAL), { lv });
  const rooms = [
    makeRoom('contra', { lv: 1 }), special([1, 2]), makeRoom('converse', { lv: 2 }), special(2),
    makeRoom('contra', { lv: 3 }), special(3), makeRoom('contra', { lv: [3, 4] }),
    ...bossRooms(drawBoss([3, 4])),
  ];
  return rooms.map(r => (validateRoom(r).length ? fallbackRoom(r.kind) : r));
}

// 한 판을 정리한다: 받을 금화, 계정 기록에 더할 것, 순위 점수
// run: { mode, rooms, cleared, wrong, hp, earned }, end: clear · fail · abandon · timeup
function settleRun(run, end) {
  const mode = run.mode || 'maze', rule = MODE_RULES[mode] || MODE_RULES.maze;
  const cleared = run.cleared;
  const clear = mode === 'maze' || mode === 'daily' ? end === 'clear'
    : mode === 'weekly' ? end === 'clear' && cleared >= WEEKLY_ROOMS
    : cleared >= rule.clearAt;
  const perfect = clear && run.wrong === 0;
  const lines = [];
  let total = 0;
  if (run.earned.correct) { lines.push(`정답 ${run.earned.correct}`); total += run.earned.correct; }
  if (run.earned.firstTry) { lines.push(`첫 시도 ${run.earned.firstTry}`); total += run.earned.firstTry; }
  if (clear) { lines.push(`탈출 ${REWARD.clear}`); total += REWARD.clear; }
  if (perfect) { lines.push(`완벽 ${REWARD.perfect}`); total += REWARD.perfect; }
  const score = mode === 'weekly' ? cleared * 10 + Math.max(0, run.hp) : cleared;
  return {
    clear, perfect, total, lines, score,
    stats: { runs: 1, rooms: Math.min(cleared, PAID_ROOMS), clears: clear ? 1 : 0, perfect: perfect ? 1 : 0 },
  };
}
// 방 하나를 맞혔을 때 받을 금화 (앞의 다섯 방까지만)
function roomReward(run, first) {
  if (run.cleared >= PAID_ROOMS) return { correct: 0, firstTry: 0 };
  return { correct: REWARD.correct, firstTry: first ? REWARD.firstTry : 0 };
}
// 순위표 이름: 무한 · 생존 · 시간은 시즌(한국 시간 달)마다, 주간 챌린지는 주마다
function boardOf(mode, ms) {
  if (mode === 'weekly') return 'weekly-' + weekOf(kstDay(ms));
  return RANKED_MODES.includes(mode) ? `${mode}-${seasonOf(ms)}` : '';
}
function scoreText(mode, score) {
  if (mode === 'weekly') return `${score}점`;
  if (mode === 'time') return `${score}문제`;
  return `방 ${score}개`;
}
