'use strict';

/* ───────── 기록 (손님은 이 기기, 로그인하면 계정에도 저장) ───────── */
const LS_PREFIX = 'logicmaze.v2.';
// rev: 운영진이 이 계정 기록을 고친 횟수. 저장할 때 그대로 보내서, 운영진이 고친 뒤의 옛 기록은 서버가 받지 않는다.
// gift: 운영진이 준 금화, got: 친구들이 보낸 금화 가운데 받아 넣은 양(giftbox의 total까지), friendsOff: 친구 기능을 직접 껐는지
function defaultProfile() {
  const items = Object.fromEntries(Object.keys(WARES).map(id => [id, 0]));
  return { v: 1, coins: 0, items, skins: ['emerald'], skin: 'emerald', stats: { runs: 0, clears: 0, perfect: 0, rooms: 0 }, rev: 0, gift: 0, got: 0, friendsOff: false };
}
function sanitize(p) {
  const d = defaultProfile();
  if (!p || typeof p !== 'object') return d;
  const int = (x, max) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));
  d.coins = int(p.coins, 10000000);
  if (p.items && typeof p.items === 'object') for (const id of Object.keys(WARES)) d.items[id] = int(p.items[id], WARES[id].max);
  if (Array.isArray(p.skins)) d.skins = Array.from(new Set(['emerald', ...p.skins.filter(s => SKINS[s])]));
  d.skin = SKINS[p.skin] && d.skins.includes(p.skin) ? p.skin : 'emerald';
  if (p.stats && typeof p.stats === 'object') for (const k of Object.keys(d.stats)) d.stats[k] = int(p.stats[k], 10000000);
  d.rev = int(p.rev, 1000000);
  d.gift = int(p.gift, 10000000);
  d.got = int(p.got, 10000000);
  d.friendsOff = p.friendsOff === true;
  return d;
}
function readLocal(slot) {
  try {
    const raw = localStorage.getItem(LS_PREFIX + slot);
    return raw ? sanitize(JSON.parse(raw)) : defaultProfile();
  } catch (e) { return defaultProfile(); }
}
function writeLocal(slot, p) {
  try { localStorage.setItem(LS_PREFIX + slot, JSON.stringify(p)); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
}
function removeLocal(slot) {
  try { localStorage.removeItem(LS_PREFIX + slot); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ }
}
// 두 기록이 같은지 (테마 목록의 순서는 따지지 않는다)
function sameProfile(a, b) {
  const key = p => { const s = sanitize(p); s.skins.sort(); return JSON.stringify(s); };
  return key(a) === key(b);
}
// 계정 기록(cloud) 위에 이 기기에서 바뀐 것(local − base)을 얹는다.
// 금화와 판 기록의 변화는 그대로 더하고, 물건은 0~최대 개수 안으로, 새로 산 테마는 목록에 더한다. 금화가 모자라면 null.
// 이 기기에서 받아 넣은 친구 선물(got)은 빼고 더한다. 계정 기록의 got을 기준으로 불러온 뒤 다시 받아 넣는다.
function rebase(local, base, cloud) {
  const m = sanitize(cloud);
  m.coins = cloud.coins + local.coins - base.coins - Math.max(0, local.got - base.got);
  if (m.coins < 0) return null;
  if (local.friendsOff !== base.friendsOff) m.friendsOff = local.friendsOff;
  for (const k of Object.keys(m.stats)) m.stats[k] = cloud.stats[k] + Math.max(0, local.stats[k] - base.stats[k]);
  for (const id of Object.keys(WARES)) m.items[id] = Math.max(0, Math.min(WARES[id].max, cloud.items[id] + local.items[id] - base.items[id]));
  for (const s of local.skins) if (!base.skins.includes(s) && !m.skins.includes(s)) m.skins.push(s);
  if (local.skin !== base.skin && m.skins.includes(local.skin)) m.skin = local.skin;
  return sanitize(m);
}

const state = { screen: 'menu', extra: 0, take: { shield: false, revive: false, candle: false }, run: null, lockUntil: 0, entering: false };
// settled: 처음 로그인 상태 확인이 끝났는지, loaded: 계정 기록을 불러왔는지,
// base: 계정에 들어가 있다고 확인한 마지막 기록 (이 기기에서 바뀌어 아직 올리지 못한 것 = profile − base),
// sent: 보냈지만 들어갔는지 아직 모르는 기록, rejected: 방금 저장이 거부되어 계정 기록을 다시 받아 맞춰 보는 중인지
const account = { user: null, sync: 'local', busy: false, admin: false, settled: false, loaded: false, loadingGen: 0, base: null, sent: null, rejected: false };
const SYNC_TEXT = {
  loading: '계정 기록을 불러오는 중…', saving: '계정에 저장하는 중…', saved: '계정에 저장됨',
  error: '계정 저장 실패 · 이 기기에는 저장됨', wait: '계정에 연결하지 못함 · 이 기기에 저장 중', local: '',
};

async function isAdminEmail(email) {
  if (!email || !(window.crypto && crypto.subtle)) return false;
  const data = new TextEncoder().encode('logicmaze:' + String(email).trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return ADMIN_HASHES.includes(hex);
}
function costOf(price) { return account.admin ? 0 : price; }
let profile = defaultProfile();
let fb = null;
let saveTimer = null;
let saving = null;         // 진행 중인 계정 저장 (한 번에 하나씩만 보낸다)
let authGen = 0;           // 로그인 상태가 바뀔 때마다 늘려, 늦게 끝난 이전 작업이 기록을 덮지 못하게 한다
let pendingAuth = null;    // 도전 중에 바뀐 로그인 상태 (도전이 끝나면 반영)

function slotName() { return account.user ? 'u.' + account.user.uid : 'guest'; }
function hasLocal(slot) { try { return localStorage.getItem(LS_PREFIX + slot) !== null; } catch (e) { return false; } }
// 이 기기에서 바뀌었지만 아직 계정에 올리지 못한 것이 있는지
function isDirty() { return !!account.user && !!account.base && !sameProfile(profile, account.base); }
// 올리지 못한 것이 있으면 출발점(base)과 보내던 기록(sent)을 이 기기에 남겨 둔다.
// 저장이 끝나기 전에 창을 닫거나 연결이 끊긴 채 플레이해도, 다음에 열 때 계정 기록 위에 얹어 올린다.
function markSync() {
  if (!account.user) return;
  if (isDirty() || account.sent) writeLocal('sync.' + account.user.uid, { base: account.base, sent: account.sent });
  else removeLocal('sync.' + account.user.uid);
}
function readMark(uid) {
  try {
    const m = JSON.parse(localStorage.getItem(LS_PREFIX + 'sync.' + uid));
    return m && m.base ? { base: sanitize(m.base), sent: m.sent ? sanitize(m.sent) : null } : null;
  } catch (e) { return null; }
}

function commit() {
  writeLocal(slotName(), profile);
  if (!account.user) return;
  markSync();
  if (!fb) return;
  if (!account.loaded) {
    // 계정 기록을 아직 못 불러왔으면 이 기기에만 저장해 두고, 불러오면 그 위에 얹어 올린다
    if (account.sync !== 'loading') account.sync = 'wait';
    renderAccount();
    return;
  }
  account.sync = 'saving';
  renderAccount();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveCloud, 500);
}
// 계정에 저장한다. 한 번에 하나씩만 보내고, 보내는 동안 바뀐 것은 끝난 뒤 이어서 보낸다.
function saveCloud() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (!account.user || !fb || !account.loaded) return Promise.resolve();
  if (saving) return saving;
  const gen = authGen;
  const job = pushProfile(gen).then(result => {
    if (saving === job) saving = null;
    if (gen !== authGen) return account.loaded && isDirty() ? saveCloud() : undefined;
    if (result === 'rejected') return recoverRejected(gen);
    if (result === 'ok' && isDirty()) return saveCloud();
  });
  saving = job;
  return job;
}
async function pushProfile(gen) {
  const uid = account.user.uid;
  const snap = sanitize(profile);
  account.sent = snap;
  markSync();   // 끝나기 전에 창이 닫히면, 다음에 열 때 이 기록이 계정에 들어갔는지부터 확인한다
  try {
    await fb.fsM.setDoc(fb.fsM.doc(fb.db, 'users', uid), { ...snap, updatedAt: fb.fsM.serverTimestamp() });
  } catch (e) {
    if (gen !== authGen) return 'stale';
    console.warn('계정 저장 실패', e);
    account.sent = null;   // 거부되거나 실패한 저장은 들어가지 않았다
    markSync();
    if (e && e.code === 'permission-denied') return 'rejected';
    account.sync = 'error';
    renderAccount();
    return 'error';
  }
  if (gen !== authGen) return 'stale';
  account.base = snap;
  account.sent = null;
  account.rejected = false;
  markSync();
  account.sync = isDirty() ? 'saving' : 'saved';
  renderAccount();
  publishPub();   // 친구 기능을 켰으면 친구에게 보이는 기록도 맞춘다
  return 'ok';
}
// 서버가 저장을 거부하면(다른 기기에서 계정 기록이 바뀌었거나, 이 기기의 기록이 게임 기록과 맞지 않을 때)
// 계정 기록을 다시 받아 이 기기에서 바뀐 것만 얹어 보고, 그것도 거부되면 계정 기록을 그대로 따른다.
function recoverRejected(gen) {
  const adopt = account.rejected;
  account.rejected = !adopt;
  account.loaded = false;
  return loadAccount(gen, adopt);
}
// 기다리고 있는 저장을 바로 보낸다 (로그아웃하거나 창을 닫을 때)
async function flushSave() {
  if (saving) await saving;
  if (saveTimer || (account.loaded && isDirty())) await saveCloud();
}
