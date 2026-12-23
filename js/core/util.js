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
