'use strict';

/* ───────── 학습 기록 (계산만 한다. 저장은 app/learn-store.js) ─────────
   기기 하나의 몫을 한 덩어리로 두고, 여러 기기의 몫을 더해서 보여 준다.
   k: 유형별 · l: 난이도별 · u: 단원별 첫 시도 [푼 수, 맞힌 수]
   e: 오답 원인별 횟수 · d: 한국 날짜별 [푼 수, 맞힌 수] · q: 문제별 [푼 수, 맞힌 수]
   a: 업적 { 번호: 얻은 시각 } · b: 모드별 최고 기록 · c: 그 밖의 횟수 · r: 최근 플레이 [{ m, s, x, t }] */
const LEARN_DAYS = 60;      // 날짜별 기록을 며칠까지 남기는지
const LEARN_QMAX = 400;     // 문제별 기록을 몇 문제까지 남기는지 (오래 안 본 것부터 뺀다)
const RECENT_MAX = 8;
const COUNTERS = ['boss', 'similar', 'fixed', 'deep', 'weekly', 'runs'];
const BEST_MODES = ['endless', 'survival', 'time', 'weekly'];

function emptyLearn() { return { v: 1, k: {}, l: {}, u: {}, e: {}, d: {}, q: {}, a: {}, b: {}, c: {}, r: [] }; }

// 저장소나 서버에서 읽은 값을 믿지 않고 모양을 맞춘다
function sanitizeLearn(raw) {
  const L = emptyLearn();
  if (!raw || typeof raw !== 'object') return L;
  const pairs = (src, ok, max) => {
    const out = {};
    if (!src || typeof src !== 'object') return out;
    for (const [key, v] of Object.entries(src)) {
      if (!ok(key) || !Array.isArray(v)) continue;
      const n = clampInt(v[0], 1e7);
      if (n) out[key] = [n, clampInt(v[1], n), clampInt(v[2], 9e15)];
      if (max && Object.keys(out).length >= max) break;
    }
    return out;
  };
  L.k = pairs(raw.k, key => !!KINDS[key]);
  L.l = pairs(raw.l, key => !!LEVELS[key]);
  L.u = pairs(raw.u, key => !!UNITS[key]);
  L.d = pairs(raw.d, key => /^\d{1,6}$/.test(key));
  L.q = pairs(raw.q, key => /^[a-z]{3,8}:[a-z0-9:]{2,24}$/.test(key), LEARN_QMAX);
  if (raw.e && typeof raw.e === 'object') for (const [key, v] of Object.entries(raw.e)) if (ERRORS[key]) { const n = clampInt(v, 1e7); if (n) L.e[key] = n; }
  if (raw.a && typeof raw.a === 'object') for (const [key, v] of Object.entries(raw.a)) if (ACH_BY_ID[key]) { const t = clampInt(v, 9e15); if (t) L.a[key] = t; }
  if (raw.b && typeof raw.b === 'object') for (const m of BEST_MODES) { const n = clampInt(raw.b[m], 1e6); if (n) L.b[m] = n; }
  if (raw.c && typeof raw.c === 'object') for (const key of COUNTERS) { const n = clampInt(raw.c[key], 1e7); if (n) L.c[key] = n; }
  if (Array.isArray(raw.r)) {
    L.r = raw.r.filter(x => x && MODE_NAMES[x.m] && typeof x.t === 'number')
      .map(x => ({ m: x.m, s: clampInt(x.s, 1e6), x: typeof x.x === 'string' ? x.x.slice(0, 12) : '', t: clampInt(x.t, 9e15) }))
      .sort((a, b) => b.t - a.t).slice(0, RECENT_MAX);
  }
  if (raw.t) L.t = clampInt(raw.t, 9e15);
  return L;
}

function bump(map, key, ok, t) {
  const cur = map[key] || [0, 0, 0];
  map[key] = [cur[0] + 1, cur[1] + (ok ? 1 : 0), Math.max(cur[2] || 0, t || 0)];
}
// 방마다 처음 고른 보기 하나를 센다
function learnAnswer(L, a) {
  const day = a.day === undefined ? kstDay() : a.day;
  if (KINDS[a.kind]) bump(L.k, a.kind, a.ok);
  if (LEVELS[a.lv]) bump(L.l, String(a.lv), a.ok);
  if (UNITS[a.unit]) bump(L.u, a.unit, a.ok);
  bump(L.d, String(day), a.ok);
  if (a.qid && /^[a-z]{3,8}:[a-z0-9:]{2,24}$/.test(a.qid)) {
    bump(L.q, a.qid, a.ok, a.t || Date.now());
    const keys = Object.keys(L.q);
    if (keys.length > LEARN_QMAX) {
      keys.sort((x, y) => (L.q[x][2] || 0) - (L.q[y][2] || 0));
      for (const key of keys.slice(0, keys.length - LEARN_QMAX)) delete L.q[key];
    }
  }
  if (a.ok && a.lv === 4) L.c.deep = (L.c.deep || 0) + 1;
  for (const key of Object.keys(L.d)) if (Number(key) < day - LEARN_DAYS) delete L.d[key];
  return L;
}
// 틀린 보기의 원인 (방마다 여러 번 틀리면 그만큼 센다)
function learnError(L, code) {
  if (ERRORS[code]) L.e[code] = (L.e[code] || 0) + 1;
  return L;
}
function learnCount(L, key, n) {
  if (COUNTERS.includes(key)) L.c[key] = (L.c[key] || 0) + (n === undefined ? 1 : n);
  return L;
}
// 한 판이 끝났을 때: 최고 기록과 최근 플레이
function learnRun(L, mode, score, extra, t) {
  if (BEST_MODES.includes(mode)) L.b[mode] = Math.max(L.b[mode] || 0, clampInt(score, 1e6));
  L.r.unshift({ m: mode, s: clampInt(score, 1e6), x: String(extra || '').slice(0, 12), t: t || Date.now() });
  L.r = L.r.slice(0, RECENT_MAX);
  L.c.runs = (L.c.runs || 0) + 1;
  return L;
}

// 여러 기기의 몫을 더한다 (최고 기록은 큰 것, 업적은 먼저 얻은 시각, 최근 플레이는 시각순)
function sumLearn(list) {
  const S = emptyLearn();
  const addPairs = (dst, src) => {
    for (const [key, v] of Object.entries(src)) {
      const cur = dst[key] || [0, 0, 0];
      dst[key] = [cur[0] + v[0], cur[1] + v[1], Math.max(cur[2] || 0, v[2] || 0)];
    }
  };
  for (const raw of list) {
    const L = sanitizeLearn(raw);
    for (const f of ['k', 'l', 'u', 'd', 'q']) addPairs(S[f], L[f]);
    for (const [key, n] of Object.entries(L.e)) S.e[key] = (S.e[key] || 0) + n;
    for (const [key, n] of Object.entries(L.c)) S.c[key] = (S.c[key] || 0) + n;
    for (const [key, n] of Object.entries(L.b)) S.b[key] = Math.max(S.b[key] || 0, n);
    for (const [key, t] of Object.entries(L.a)) S.a[key] = S.a[key] ? Math.min(S.a[key], t) : t;
    S.r.push(...L.r);
  }
  S.r.sort((a, b) => b.t - a.t);
  S.r = S.r.slice(0, RECENT_MAX);
  return S;
}

// 지난 버전의 유형별 첫 시도 기록(drill)과 오답 노트에서 처음 한 번 옮겨 온다
function migrateLearn(drill, notes) {
  const L = emptyLearn();
  if (drill && typeof drill === 'object') {
    for (const [kind, v] of Object.entries(drill)) {
      if (!KINDS[kind] || !Array.isArray(v)) continue;
      const n = clampInt(v[0], 1e7);
      if (n) L.k[kind] = [n, clampInt(v[1], n), 0];
    }
  }
  for (const n of Array.isArray(notes) ? notes : []) {
    const code = noteError(n);
    if (code) learnError(L, code);
  }
  return L;
}

/* ───────── 정리해서 보여 주기 ───────── */
function rateOf(v) { return v && v[0] ? v[1] / v[0] : 0; }
// 다섯 번 넘게 푼 것 가운데 정답률이 낮은 순서
function weakest(map, min) {
  return Object.entries(map).filter(([, v]) => v[0] >= (min || 5)).sort((a, b) => rateOf(a[1]) - rateOf(b[1]) || b[1][0] - a[1][0]);
}
function totalOf(map) {
  return Object.values(map).reduce((s, v) => [s[0] + v[0], s[1] + v[1]], [0, 0]);
}
// 오늘(한국 시간)부터 거슬러 하루도 빠짐없이 푼 날 수 (오늘 아직 안 풀었으면 어제부터)
function studyStreak(L, today) {
  const t = today === undefined ? kstDay() : today;
  let day = L.d[t] ? t : t - 1, n = 0;
  while (L.d[day]) { n += 1; day -= 1; }
  return n;
}
function lastDays(L, n, today) {
  const t = today === undefined ? kstDay() : today;
  return Array.from({ length: n }, (_, k) => t - n + 1 + k).map(day => ({ day, n: (L.d[day] || [0])[0], ok: (L.d[day] || [0, 0])[1] }));
}
// 성적표의 등급 (첫 시도 정답률)
const GRADES = [[0.9, '탁월'], [0.75, '우수'], [0.6, '보통'], [0, '노력']];
function gradeOf(v) {
  if (!v || v[0] < 5) return '기록 부족';
  const r = rateOf(v);
  return GRADES.find(([min]) => r >= min)[1];
}
// 오답 노트 한 줄의 오답 원인 (지난 버전 노트에는 원인이 없어 고른 보기의 표시로 짐작한다)
const TAG_ERR = {
  '역 · q → p': 'swap', '대우 · ~q → ~p': 'swap', '한쪽만 부정': 'half', '잘못된 부정': 'demorgan', '가정 ○ · 결론 ○': 'ce-holds', '가정 ×': 'ce-hyp', '거짓': 'truth',
  'Pᶜ': 'set-comp', P: 'set-comp', 'P ∪ Q': 'set-op', 'P ∩ Q': 'set-op', '원소 빠짐': 'set-elem', '원소 더함': 'set-elem',
};
function noteError(n) {
  if (!n || typeof n !== 'object') return '';
  if (ERRORS[n.e]) return n.e;
  const chosen = Array.isArray(n.o) ? n.o.find(o => o && o.t === n.w) : null;
  const tag = chosen && typeof chosen.g === 'string' ? chosen.g : '';
  if (n.k === 'vtruth') return 'vt';
  if (n.k === 'neg') return NEG_ERR[tag] || 'notneg';
  if (n.k === 'cond') return n.a === COND_LABEL.both || n.w === COND_LABEL.both ? 'cond-both' : 'cond-dir';
  if (n.k === 'counter') return tag === '가정 ×' ? 'ce-hyp' : 'ce-holds';
  if (n.k === 'truth') return 'truth';
  if (TAG_ERR[tag]) return TAG_ERR[tag];
  if (n.k === 'contra' || n.k === 'converse') return 'half';
  if (n.k === 'tset') return 'set-elem';
  return '';
}

/* ───────── 업적 (꾸미기용 기록. 금화나 물건은 주지 않는다) ───────── */
// ctx: { L: 모든 기기를 더한 학습 기록, stats: 계정 기록의 판 기록, dailyBest: 오늘의 미궁을 이어 간 가장 긴 날 수 }
const ACHIEVEMENTS = [
  { id: 'first', name: '첫 탈출', desc: '미궁을 한 번 탈출합니다.', test: c => c.stats.clears >= 1 },
  { id: 'clean', name: '흠 없는 열쇠', desc: '열쇠를 하나도 잃지 않고 탈출합니다.', test: c => c.stats.perfect >= 1 },
  { id: 'clean10', name: '완벽주의자', desc: '완벽 탈출을 10번 합니다.', test: c => c.stats.perfect >= 10 },
  { id: 'rooms100', name: '방 백 개', desc: '지나온 방이 100개가 됩니다.', test: c => c.stats.rooms >= 100 },
  { id: 'daily7', name: '일주일의 미궁', desc: '오늘의 미궁을 7일 이어서 도전합니다.', test: c => c.dailyBest >= 7 },
  { id: 'boss', name: '수문장 앞에서', desc: '수문장의 세 관문을 모두 엽니다.', test: c => (c.L.c.boss || 0) >= 1 },
  { id: 'boss5', name: '수문장 사냥꾼', desc: '수문장을 다섯 번 물리칩니다.', test: c => (c.L.c.boss || 0) >= 5 },
  { id: 'deep20', name: '지하 20층', desc: '무한 미궁에서 방 20개를 지납니다.', test: c => (c.L.b.endless || 0) >= 20 },
  { id: 'deep50', name: '끝없는 계단', desc: '무한 미궁에서 방 50개를 지납니다.', test: c => (c.L.b.endless || 0) >= 50 },
  { id: 'live10', name: '외줄 타기', desc: '생존 모드에서 방 10개를 지납니다.', test: c => (c.L.b.survival || 0) >= 10 },
  { id: 'live25', name: '살아남은 자', desc: '생존 모드에서 방 25개를 지납니다.', test: c => (c.L.b.survival || 0) >= 25 },
  { id: 'fast15', name: '모래시계', desc: '시간 제한 도전에서 15문제를 맞힙니다.', test: c => (c.L.b.time || 0) >= 15 },
  { id: 'fast25', name: '번개 같은 논리', desc: '시간 제한 도전에서 25문제를 맞힙니다.', test: c => (c.L.b.time || 0) >= 25 },
  { id: 'week', name: '이번 주의 도전자', desc: '주간 챌린지의 열 개 방을 모두 지납니다.', test: c => (c.L.c.weekly || 0) >= 1 },
  { id: 'allkinds', name: '모든 문을 두드리다', desc: '여덟 가지 유형을 모두 다섯 번 넘게 풉니다.', test: c => Object.keys(KINDS).every(k => (c.L.k[k] || [0])[0] >= 5) },
  { id: 'similar10', name: '다시 일어서기', desc: '틀린 문제와 비슷한 문제를 10번 맞힙니다.', test: c => (c.L.c.similar || 0) >= 10 },
  { id: 'fixed20', name: '오답 정리', desc: '오답 노트에서 20문제를 한 번에 맞혀 뺍니다.', test: c => (c.L.c.fixed || 0) >= 20 },
  { id: 'deep', name: '심화의 문', desc: '심화 문제를 첫 시도에 20번 맞힙니다.', test: c => (c.L.c.deep || 0) >= 20 },
  { id: 'study7', name: '꾸준한 걸음', desc: '7일 이어서 문제를 풉니다.', test: c => studyStreak(c.L) >= 7 },
];
const ACH_BY_ID = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
// 새로 얻은 업적의 번호들 (얻은 것은 L.a에 적는다)
function checkAchievements(L, ctx, now) {
  const got = [];
  for (const a of ACHIEVEMENTS) {
    if (ctx.L.a[a.id] || L.a[a.id]) continue;
    let ok = false;
    try { ok = !!a.test(ctx); } catch (e) { ok = false; }
    if (ok) { L.a[a.id] = now || Date.now(); got.push(a.id); }
  }
  return got;
}
