'use strict';

/* ───────── 이 기기에만 두는 학습 기록 (기록마다 따로) ───────── */
function readJSON(key) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
}
function clampInt(x, max) { return Math.max(0, Math.min(max, Math.floor(Number(x)) || 0)); }
function pct(n, f) { return Math.round((f / n) * 100); }

// 유형별 첫 시도 기록 { 유형: [푼 방 수, 첫 시도에 맞힌 방 수] }. 방마다 처음 고른 보기만 센다
function drillKey() { return LS_PREFIX + 'drill.' + slotName(); }
function readDrill() {
  const raw = readJSON(drillKey()), out = {};
  for (const k of Object.keys(KINDS)) {
    if (!Array.isArray(raw[k])) continue;
    const n = clampInt(raw[k][0], 1e7);
    if (n) out[k] = [n, clampInt(raw[k][1], n)];
  }
  return out;
}
function recordTry(kind, ok) {
  if (!KINDS[kind]) return;
  const d = readDrill();
  const [n, f] = d[kind] || [0, 0];
  d[kind] = [n + 1, f + (ok ? 1 : 0)];
  writeJSON(drillKey(), d);
}
