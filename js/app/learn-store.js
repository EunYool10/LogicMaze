'use strict';

/* ───────── 학습 기록 저장 ─────────
   이 기기의 몫은 learn.<기록>에 두고, 로그인하면 learn/<uid> 문서의 dv.<기기 번호>에도 올린다.
   다른 기기의 몫은 받아 두었다가 더해서 보여 준다 (기기마다 따로 세므로 겹쳐 세지 않는다). */
function readJSON(key) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
}
function drillKey() { return LS_PREFIX + 'drill.' + slotName(); }
function learnKey() { return LS_PREFIX + 'learn.' + slotName(); }
const DEVICE_RE = /^[a-z0-9]{10}$/;
const LEARN_DEVICES = 12;   // 계정 하나에 남기는 기기 수 (firestore.rules와 같은 한도)
let deviceCache = '';
function deviceId() {
  if (deviceCache) return deviceCache;
  let id = '';
  try { id = localStorage.getItem(LS_PREFIX + 'device') || ''; } catch (e) { id = ''; }
  if (!DEVICE_RE.test(id)) {
    const a = new Uint32Array(10);
    crypto.getRandomValues(a);
    id = Array.from(a, n => 'abcdefghijklmnopqrstuvwxyz0123456789'[n % 36]).join('');
    try { localStorage.setItem(LS_PREFIX + 'device', id); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
  }
  deviceCache = id;
  return id;
}
// others: 다른 기기의 몫, loaded: 계정의 학습 기록을 받았는지
const learnSync = { others: {}, loaded: false, timer: null, error: false };

function hasMyLearn() { try { return localStorage.getItem(learnKey()) !== null; } catch (e) { return false; } }
// 이 기기의 몫. 처음이면 지난 버전의 유형별 정답률과 오답 노트에서 옮겨 온다
function readMyLearn() {
  if (!hasMyLearn()) {
    const L = migrateLearn(readJSON(drillKey()), readNotes());
    writeJSON(learnKey(), L);
    return L;
  }
  return sanitizeLearn(readJSON(learnKey()));
}
function writeMyLearn(L) {
  L.t = Date.now();
  writeJSON(learnKey(), L);
  scheduleLearnSync();
}
// 모든 기기의 몫을 더한 학습 기록
function learnAll() { return sumLearn([readMyLearn(), ...Object.values(learnSync.others)]); }
function changeLearn(fn) {
  const L = readMyLearn();
  fn(L);
  writeMyLearn(L);
  return L;
}

// 방에서 처음 고른 보기 하나 (유형 · 난이도 · 단원 · 날짜 · 문제별)
function recordTry(room, ok) {
  if (!room || !KINDS[room.kind]) return;
  changeLearn(L => learnAnswer(L, { kind: room.kind, lv: room.lv, unit: room.unit, qid: room.qid, ok }));
  queueQstat(room.qid, ok);
}
function recordError(code) { if (ERRORS[code]) changeLearn(L => learnError(L, code)); }
function recordCount(key, n) { changeLearn(L => learnCount(L, key, n)); }

// 업적: 새로 얻은 것이 있으면 알려 준다
function checkAwards() {
  const mine = readMyLearn();
  const ctx = { L: learnAll(), stats: profile.stats, dailyBest: Math.max(readDaily().best, dailyStreak(readDaily())) };
  const got = checkAchievements(mine, ctx);
  if (!got.length) return [];
  writeMyLearn(mine);
  for (const id of got) toast(`업적 ‘${ACH_BY_ID[id].name}’을 얻었습니다.`);
  return got;
}

/* ───────── 계정에 올리기 ───────── */
function resetLearnSync() {
  clearTimeout(learnSync.timer);
  learnSync.timer = null;
  learnSync.others = {};
  learnSync.loaded = false;
  learnSync.error = false;
  qQueue.clear();
}
async function loadLearnCloud(gen) {
  if (!account.user || !fb) return;
  const uid = account.user.uid, me = deviceId();
  try {
    const snap = await fb.fsM.getDoc(fb.fsM.doc(fb.db, 'learn', uid));
    if (gen !== authGen) return;
    const dv = snap.exists() && snap.data().dv && typeof snap.data().dv === 'object' ? snap.data().dv : {};
    learnSync.others = {};
    for (const [id, v] of Object.entries(dv)) if (id !== me && DEVICE_RE.test(id)) learnSync.others[id] = sanitizeLearn(v);
    // 이 기기의 저장소를 지웠다면 계정에 남은 이 기기의 몫을 되살린다
    if (dv[me] && !hasMyLearn()) writeJSON(learnKey(), sanitizeLearn(dv[me]));
    learnSync.loaded = true;
    learnSync.error = false;
    // 기기가 너무 많으면 가장 오래 안 쓴 기기의 몫을 하나로 합쳐 둔다
    const ids = Object.keys(learnSync.others);
    if (ids.length >= LEARN_DEVICES) {
      ids.sort((a, b) => (dv[a].t || 0) - (dv[b].t || 0));
      const merged = sumLearn(ids.slice(0, 2).map(id => learnSync.others[id]));
      merged.t = Date.now();
      const keep = ids[0], drop = ids[1];
      await fb.fsM.updateDoc(fb.fsM.doc(fb.db, 'learn', uid), { ['dv.' + keep]: merged, ['dv.' + drop]: fb.fsM.deleteField(), updatedAt: fb.fsM.serverTimestamp() });
      if (gen !== authGen) return;
      learnSync.others[keep] = merged;
      delete learnSync.others[drop];
    }
    pushLearn();
    if (state.screen === 'menu') renderMenu();
    else renderScreen(state.screen);
  } catch (e) {
    if (gen === authGen) { learnSync.error = true; console.warn('학습 기록을 불러오지 못했습니다', e); }
  }
}
function scheduleLearnSync() {
  if (!account.user || !fb || !learnSync.loaded) return;
  clearTimeout(learnSync.timer);
  learnSync.timer = setTimeout(pushLearn, 4000);
}
// 이 기기의 몫만 바꾼다 (다른 기기의 몫은 건드리지 않는다)
function pushLearn() {
  clearTimeout(learnSync.timer);
  learnSync.timer = null;
  if (!account.user || !fb || !learnSync.loaded) return Promise.resolve();
  const uid = account.user.uid, gen = authGen;
  return singleFlight('learn:' + uid, async () => {
    const { fsM, db } = fb, ref = fsM.doc(db, 'learn', uid), mine = readMyLearn();
    mine.t = mine.t || Date.now();
    try {
      await fsM.updateDoc(ref, { ['dv.' + deviceId()]: mine, updatedAt: fsM.serverTimestamp() });
    } catch (e) {
      if (gen !== authGen) return;
      if (e && e.code === 'not-found') await fsM.setDoc(ref, { dv: { [deviceId()]: mine }, updatedAt: fsM.serverTimestamp() });
      else throw e;
    }
  }).catch(e => { if (gen === authGen) console.warn('학습 기록을 올리지 못했습니다', e); });
}

/* ───────── 문제별 정답률 (모든 플레이어를 더한 것) ─────────
   qstats/<문제 번호>: { n: 처음 푼 사람 수, ok: 한 번에 맞힌 사람 수 }. 서버 규칙: 한 번에 1씩, 15초에 한 번 */
const qQueue = new Map();     // 문제 번호 → [맞힘 여부, ...]
const qRates = new Map();     // 문제 번호 → { n, ok } (읽어 둔 것)
let qTimer = null, qLast = 0;
const QSTAT_GAP = 16000, QSTAT_BATCH = 8;
const QID_RE = /^[a-z]{3,8}:[a-z0-9:]{2,24}$/;
function queueQstat(qid, ok) {
  if (!account.user || !fb || !QID_RE.test(qid || '')) return;
  const list = qQueue.get(qid) || [];
  if (list.length < 5) list.push(ok ? 1 : 0);
  qQueue.set(qid, list);
  if (!qTimer) qTimer = setTimeout(flushQstats, Math.max(1500, qLast + QSTAT_GAP - Date.now()));
}
function flushQstats() {
  qTimer = null;
  if (!account.user || !fb || !qQueue.size) return Promise.resolve();
  const uid = account.user.uid, gen = authGen;
  return singleFlight('qstats', async () => {
    const { fsM, db } = fb, batch = fsM.writeBatch(db), sent = [];
    for (const [qid, list] of qQueue) {
      if (sent.length >= QSTAT_BATCH) break;
      const ok = list[0];
      batch.set(fsM.doc(db, 'qstats', qid), { n: fsM.increment(1), ok: fsM.increment(ok) }, { merge: true });
      sent.push([qid, ok]);
    }
    batch.set(fsM.doc(db, 'qmeta', uid), { at: fsM.serverTimestamp() });
    qLast = Date.now();
    await batch.commit();
    if (gen !== authGen) return;
    for (const [qid, ok] of sent) {
      const list = qQueue.get(qid);
      if (list) { list.shift(); if (!list.length) qQueue.delete(qid); }
      const r = qRates.get(qid);
      if (r) qRates.set(qid, { n: r.n + 1, ok: r.ok + ok });
    }
  }).catch(e => {
    if (gen === authGen) console.warn('문제 정답률을 올리지 못했습니다', e);
  }).finally(() => {
    if (qQueue.size && !qTimer && gen === authGen) qTimer = setTimeout(flushQstats, QSTAT_GAP);
  });
}
// 이 문제를 처음 푼 사람 가운데 한 번에 맞힌 비율 (로그인했을 때만 읽는다)
function loadQrate(qid) {
  if (!account.user || !fb || !QID_RE.test(qid || '') || qRates.has(qid)) return;
  qRates.set(qid, null);
  fb.fsM.getDoc(fb.fsM.doc(fb.db, 'qstats', qid))
    .then(s => { qRates.set(qid, s.exists() ? { n: Number(s.data().n) || 0, ok: Number(s.data().ok) || 0 } : { n: 0, ok: 0 }); })
    .catch(() => qRates.delete(qid));
}
function qrateText(qid) {
  const r = qRates.get(qid);
  return r && r.n >= 10 ? `이 문제를 처음 푼 ${fmt(r.n)}명 가운데 ${pct(r.n, r.ok)}%가 한 번에 맞혔습니다.` : '';
}
