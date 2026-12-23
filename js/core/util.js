'use strict';

// 숫자 뒤 조사: 받침이 있는 숫자(영 · 일 · 삼 · 육 · 칠 · 팔 · 십)와 없는 숫자를 가른다
function hasBatchim(n) { return [0, 1, 3, 6, 7, 8].includes(Math.abs(n) % 10); }
function iga(n) { return hasBatchim(n) ? '이' : '가'; }
function eunNeun(n) { return hasBatchim(n) ? '은' : '는'; }
function euro(n) { return [0, 3, 6].includes(Math.abs(n) % 10) ? '으로' : '로'; }   // ㄹ 받침(일 · 칠 · 팔)과 받침 없는 수는 '로'

// 문제를 만들 때 쓰는 난수. 오늘의 미궁은 날짜로 정한 난수(withSeed)를 써서 모두에게 같은 방을 낸다
let rand = Math.random;
// 날짜로 정한 난수를 쓰는 동안에는 기기마다 다른 '최근에 낸 문제' 대신, 이번에 만든 방들끼리만 겹치지 않게 한다
let seededDraw = null;
function seededRandom(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function withSeed(seed, fn) {
  const prev = rand;
  rand = seededRandom(seed);
  seededDraw = [];
  try { return fn(); } finally { rand = prev; seededDraw = null; }
}
function randInt(min, max) { return min + Math.floor(rand() * (max - min + 1)); }
function pick(arr) { return arr[Math.floor(rand() * arr.length)]; }
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function fmt(n) { return Number(n).toLocaleString('ko-KR'); }

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

/* ───────── 날짜 (한국 시간) ───────── */
// 1970-01-01부터 센 한국 날짜 번호
function kstDay(ms) { return Math.floor(((ms === undefined ? Date.now() : ms) + 9 * 3600e3) / 86400e3); }
// 주 번호: 월요일에 바뀐다 (1970-01-01은 목요일)
function weekOf(day) { return Math.floor((day + 3) / 7); }
function weekStart(week) { return week * 7 - 3; }
// 시즌 = 한국 시간 기준 달 'YYYY-MM'
function seasonOf(ms) {
  const t = new Date((ms === undefined ? Date.now() : ms) + 9 * 3600e3);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
}
function prevSeason(season) {
  const [y, m] = season.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
function seasonLabel(season) { const [y, m] = season.split('-').map(Number); return `${y}년 ${m}월`; }
// 한국 날짜 번호 → '11월 29일' (withWeek면 '11월 29일 일요일')
function dayLabel(day, withWeek) {
  const t = new Date(day * 86400e3);
  const s = `${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일`;
  return withWeek ? `${s} ${'일월화수목금토'[t.getUTCDay()]}요일` : s;
}
function weekLabel(week) {
  const a = weekStart(week), b = a + 6;
  return `${dayLabel(a)} ~ ${dayLabel(b)}`;
}

/* ───────── 그 밖의 도구 ───────── */
// 짧은 해시 (FNV-1a 32비트, 16진수 8자리): 문제 번호를 문장에서 만든다
function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
function clampInt(x, max) { return Math.max(0, Math.min(max, Math.floor(Number(x)) || 0)); }
function pct(n, f) { return n ? Math.round((f / n) * 100) : 0; }
// 같은 일을 겹쳐 돌리지 않는다: 진행 중이면 그 약속을 돌려준다
const flights = new Map();
function singleFlight(key, fn) {
  if (flights.has(key)) return flights.get(key);
  const p = Promise.resolve().then(fn).finally(() => { flights.delete(key); });
  flights.set(key, p);
  return p;
}
// 가중치로 하나 고르기 [[값, 무게], ...]
function pickWeighted(pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [v, w] of pairs) { r -= w; if (r < 0) return v; }
  return pairs[pairs.length - 1][0];
}
