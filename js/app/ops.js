'use strict';

/* ───────── 운영자 (문의 처리 · 사용자 관리) ─────────
   운영진 계정에만 보인다. 서버도 운영진인지 확인하므로(firestore.rules의 isAdmin) 화면을 열어도 남은 읽지 못한다.
   운영진에게도 이메일 · Google 이름은 보이지 않고, uid와 친구 이름(친구 기능을 켠 사람만)만 보인다. */
const OPS_PAGE = 30;
const OPS_STATE = { new: ['s-new', '새 문의', '새 문의로'], doing: ['s-doing', '확인 중', '확인 중으로'], done: ['s-done', '완료', '완료로'] };
const OPS_FIELDS = [
  ['coins', '금화'], ['runs', '판 수'], ['clears', '탈출'], ['perfect', '완벽 탈출'], ['rooms', '지나온 방'],
  ...Object.keys(WARES).map(id => [id, WARES[id].name]),
];
// detail: 사용자 자세히 보기 { uid, from, loading, error, user: { profile, updatedAt } | null, pub, ban, feedback, pairs, editing, draft, banDraft }
const ops = {
  tab: 'inbox',
  inbox: { list: null, last: null, more: false, loading: false, error: '', filter: 'open', cat: 'all', drafts: {} },
  users: { list: null, last: null, more: false, loading: false, error: '', q: '', found: null },
  detail: null, detailSeq: 0, scroll: 0,
  names: new Map(),   // uid → 친구 공개 프로필 (없으면 null)
  bans: new Map(),    // uid → 이용 제한
  busy: false, armed: '', armedUntil: 0, seq: 0,
};
function resetOps() {
  Object.assign(ops, { tab: 'inbox', detail: null, busy: false, armed: '', seq: ops.seq + 1 });
  Object.assign(ops.inbox, { list: null, last: null, more: false, loading: false, error: '', drafts: {} });
  Object.assign(ops.users, { list: null, last: null, more: false, loading: false, error: '', q: '', found: null });
  ops.names.clear();
  ops.bans.clear();
  renderOpsBadge();
}
function opsError(e) {
  return e && e.code === 'permission-denied'
    ? '권한이 없어 처리하지 못했습니다. 운영진 계정인지, 새 보안 규칙이 서버에 적용됐는지 확인해 주세요.'
    : '처리하지 못했습니다. 연결을 확인한 뒤 다시 시도해 주세요.';
}
function newCount() { return (ops.inbox.list || []).filter(f => f.status === 'new').length; }
function renderOpsBadge() {
  const n = account.admin ? newCount() : 0;
  for (const id of ['ops-badge', 'ops-tab-badge']) {
    const b = $(id);
    if (!b) continue;
    b.hidden = !n;
    b.textContent = n || '';
    b.setAttribute('aria-label', `새 문의 ${n}개`);
  }
}
function shortUid(uid) { return uid.length > 10 ? uid.slice(0, 8) + '…' : uid; }
function nameOf(uid) { const p = ops.names.get(uid); return p ? p.name : ''; }
// 친구 이름을 붙인다 (한 번 읽은 것은 기억한다)
async function loadNames(uids) {
  const { fsM, db } = fb;
  const need = [...new Set(uids)].filter(u => u && !ops.names.has(u));
  await Promise.all(need.map(u => fsM.getDoc(fsM.doc(db, 'players', u))
    .then(s => { ops.names.set(u, s.exists() ? pickPub(s.data()) : null); })
    .catch(() => {})));
}

// 문의: 최근 것부터 OPS_PAGE개씩. 처리 상태와 종류는 불러온 것 안에서 거른다.
async function loadInbox(more) {
  if (!account.admin || !fb || ops.inbox.loading) return;
  const box = ops.inbox, seq = ops.seq, { fsM, db } = fb;
  box.loading = true;
  if (state.screen === 'admin') renderOps();
  try {
    const cons = [fsM.orderBy('createdAt', 'desc')];
    if (more && box.last) cons.push(fsM.startAfter(box.last));
    const snap = await fsM.getDocs(fsM.query(fsM.collection(db, 'feedback'), ...cons, fsM.limit(OPS_PAGE)));
    if (seq !== ops.seq) return;
    const rows = snap.docs.map(d => pickFeedback(d.id, d.data()));
    await loadNames(rows.map(f => f.uid));
    if (seq !== ops.seq) return;
    const old = more ? box.list || [] : [];
    box.list = [...old, ...rows.filter(r => !old.some(f => f.id === r.id))];
    if (snap.docs.length) box.last = snap.docs[snap.docs.length - 1];
    else if (!more) box.last = null;
    box.more = snap.docs.length === OPS_PAGE;
    box.error = '';
  } catch (e) {
    if (seq !== ops.seq) return;
    console.warn('문의를 불러오지 못했습니다', e);
    box.error = opsError(e).replace('처리하지', '불러오지');
  } finally {
    if (seq === ops.seq) box.loading = false;
  }
  if (seq !== ops.seq) return;
  renderOpsBadge();
  if (state.screen === 'admin') renderOps();
}
// 사용자: 최근에 저장한 순서로 OPS_PAGE명씩 (처음 불러올 때 이용 제한 목록도 함께)
async function loadUsers(more) {
  if (!account.admin || !fb || ops.users.loading) return;
  const box = ops.users, seq = ops.seq, { fsM, db } = fb;
  box.loading = true;
  if (state.screen === 'admin') renderOps();
  try {
    const cons = [fsM.orderBy('updatedAt', 'desc')];
    if (more && box.last) cons.push(fsM.startAfter(box.last));
    const [snap, bans] = await Promise.all([
      fsM.getDocs(fsM.query(fsM.collection(db, 'users'), ...cons, fsM.limit(OPS_PAGE))),
      more ? null : fsM.getDocs(fsM.query(fsM.collection(db, 'bans'), fsM.limit(500))).catch(() => null),
    ]);
    if (seq !== ops.seq) return;
    const rows = snap.docs.map(d => ({ uid: d.id, profile: sanitize(d.data()), updatedAt: msOf(d.data().updatedAt) }));
    await loadNames(rows.map(r => r.uid));
    if (seq !== ops.seq) return;
    if (bans) ops.bans = new Map(bans.docs.map(d => [d.id, { reason: String(d.data().reason || ''), at: msOf(d.data().at) }]));
    const old = more ? box.list || [] : [];
    box.list = [...old, ...rows.filter(r => !old.some(x => x.uid === r.uid))];
    if (snap.docs.length) box.last = snap.docs[snap.docs.length - 1];
    else if (!more) box.last = null;
    box.more = snap.docs.length === OPS_PAGE;
    box.error = '';
  } catch (e) {
    if (seq !== ops.seq) return;
    console.warn('사용자를 불러오지 못했습니다', e);
    box.error = opsError(e).replace('처리하지', '불러오지');
  } finally {
    if (seq === ops.seq) box.loading = false;
  }
  if (seq === ops.seq && state.screen === 'admin') renderOps();
}

// uid · 친구 코드 6자리 · 친구 이름(정확히)으로 찾는다. 한 명이면 바로 자세히 본다.
async function searchUser() {
  if (!account.admin || !fb || ops.busy) return;
  const raw = String($('ops-search') ? $('ops-search').value : ops.users.q).trim();
  ops.users.q = raw;
  if (!raw) { ops.users.found = null; renderOps(); return; }
  const seq = ops.seq, { fsM, db } = fb;
  ops.busy = true;
  renderOps();
  let uids = [];
  try {
    const code = cleanCode(raw);
    if (CODE_RE.test(code) && raw.replace(/[\s-]/g, '').length === 6) {
      const c = await fsM.getDoc(fsM.doc(db, 'codes', code));
      if (c.exists()) uids = [String(c.data().uid)];
    }
    if (!uids.length && /^[A-Za-z0-9]{16,64}$/.test(raw)) {
      const [u, p] = await Promise.all([fsM.getDoc(fsM.doc(db, 'users', raw)), fsM.getDoc(fsM.doc(db, 'players', raw))]);
      if (u.exists() || p.exists()) uids = [raw];
    }
    if (!uids.length) {
      const snap = await fsM.getDocs(fsM.query(fsM.collection(db, 'players'), fsM.where('name', '==', cleanName(raw)), fsM.limit(20)));
      snap.docs.forEach(d => ops.names.set(d.id, pickPub(d.data())));
      uids = snap.docs.map(d => d.id);
    }
  } catch (e) {
    console.warn('사용자를 찾지 못했습니다', e);
    if (seq === ops.seq) toast(opsError(e).replace('처리하지', '찾지'));
    uids = null;
  }
  if (seq !== ops.seq) return;
  ops.busy = false;
  if (uids && uids.length === 1) { ops.users.found = null; openUser(uids[0]); return; }
  if (uids) {
    ops.users.found = uids;
    if (!uids.length) toast('찾지 못했습니다. uid, 친구 코드 6자리, 친구 이름(정확히)으로 찾을 수 있습니다.');
  }
  renderOps();
}

async function openUser(uid) {
  if (!account.admin || !fb || !uid) return;
  if (!ops.detail) ops.scroll = window.scrollY;
  const from = ops.detail ? ops.detail.from : ops.tab;
  ops.detail = { uid, from, loading: true, error: '', user: null, pub: null, ban: null, feedback: [], pairs: [], editing: false, draft: null, banDraft: '' };
  ops.tab = 'users';
  ops.armed = '';
  if (state.screen === 'admin') { renderOps(); window.scrollTo(0, 0); }
  await loadDetail();
}
function closeUser() {
  const from = ops.detail ? ops.detail.from : 'users';
  ops.detail = null;
  ops.armed = '';
  ops.tab = from === 'inbox' ? 'inbox' : 'users';
  renderOps();
  window.scrollTo(0, ops.scroll);
  if (ops.tab === 'users' && ops.users.list === null) loadUsers();
}
async function loadDetail() {
  const d = ops.detail;
  if (!d || !fb) return;
  const token = ++ops.detailSeq, seq = ops.seq, uid = d.uid, { fsM, db } = fb;
  const one = col => fsM.getDoc(fsM.doc(db, col, uid));
  d.loading = true;
  if (state.screen === 'admin') renderOps();
  try {
    const [u, p, b, f, fr] = await Promise.all([
      one('users'), one('players'), one('bans'),
      fsM.getDocs(fsM.query(fsM.collection(db, 'feedback'), fsM.where('uid', '==', uid), fsM.limit(50))),
      fsM.getDocs(fsM.query(fsM.collection(db, 'friendships'), fsM.where('users', 'array-contains', uid), fsM.limit(200))),
    ]);
    if (token !== ops.detailSeq || seq !== ops.seq) return;
    Object.assign(d, {
      loading: false, error: '',
      user: u.exists() ? { profile: sanitize(u.data()), updatedAt: msOf(u.data().updatedAt) } : null,
      pub: p.exists() ? pickPub(p.data()) : null,
      ban: b.exists() ? { reason: String(b.data().reason || ''), at: msOf(b.data().at) } : null,
      feedback: f.docs.map(x => pickFeedback(x.id, x.data())).sort(newestFirst),
      pairs: fr.docs.map(x => ({ id: x.id, status: x.data().status })),
    });
    ops.names.set(uid, d.pub);
    if (d.ban) ops.bans.set(uid, d.ban); else ops.bans.delete(uid);
    const row = (ops.users.list || []).find(r => r.uid === uid);
    if (row && d.user) Object.assign(row, d.user);
  } catch (e) {
    if (token !== ops.detailSeq || seq !== ops.seq) return;
    console.warn('사용자 정보를 불러오지 못했습니다', e);
    d.loading = false;
    d.error = opsError(e).replace('처리하지', '불러오지');
  }
  if (state.screen === 'admin') renderOps();
}
// 작업 뒤: 보고 있는 사용자를 다시 불러오고, 내 계정이었다면 내 기록 · 친구 · 의견도 다시 불러온다
async function afterUserOp(uid, ok) {
  if (ops.detail && ops.detail.uid === uid) { ops.detail.editing = false; await loadDetail(); }
  if (!ok || !account.user || uid !== account.user.uid || state.run) return;
  friends.pub = undefined;
  friends.list = null;
  mine.list = null;
  mine.ban = null;
  account.loaded = false;
  loadAccount(authGen);
}

// 운영진 작업을 하나씩 실행한다. 실패하면 이유를 알려 준다.
async function opsRun(work, done) {
  if (ops.busy || !fb) return false;
  ops.busy = true;
  renderOps();
  const seq = ops.seq;
  try {
    await work();
    if (seq === ops.seq && done) toast(done);
    return seq === ops.seq;
  } catch (e) {
    console.warn('운영자 작업을 하지 못했습니다', e);
    if (seq === ops.seq) {
      toast(e && e.code === 'ops/changed' ? '그 사이에 사용자가 기록을 저장했습니다. 새 기록을 불러왔으니 확인한 뒤 다시 고쳐 주세요.'
        : e && e.code === 'ops/missing' ? '계정 기록이 없습니다.'
        : e && e.code === 'ops/full' ? '이미 금화가 1,000만 개라 더 줄 수 없습니다.' : opsError(e));
    }
    return false;
  } finally {
    if (seq === ops.seq) {
      ops.busy = false;
      ops.armed = '';
      if (state.screen === 'admin') renderOps();
    }
  }
}
// 두 번 눌러야 하는 버튼: 처음 누르면 3초 동안 확인 문구를 보여 준다
function opsArm(key) {
  if (ops.armed === key && ops.armedUntil > Date.now()) return true;
  ops.armed = key;
  ops.armedUntil = Date.now() + 3000;
  renderOps();
  setTimeout(() => { if (ops.armed === key && ops.armedUntil <= Date.now()) { ops.armed = ''; if (state.screen === 'admin') renderOps(); } }, 3100);
  return false;
}
// 여러 문서를 고친다. 500개 제한에 걸리지 않게 나눠 보낸다 (steps: batch를 받아 일을 하나 더하는 함수들)
async function commitSteps(steps) {
  const { fsM, db } = fb;
  for (let k = 0; k < steps.length; k += 400) {
    const batch = fsM.writeBatch(db);
    steps.slice(k, k + 400).forEach(step => step(batch));
    await batch.commit();
  }
}
// 친구 프로필 · 친구 코드 · 친구 목록과 신청을 지우는 일들 (서버에서 지금 것을 다시 읽는다)
async function unpublishSteps(uid) {
  const { fsM, db } = fb;
  const col = fsM.collection(db, 'messages');
  const [p, fr, mIn, mOut] = await Promise.all([
    fsM.getDoc(fsM.doc(db, 'players', uid)),
    fsM.getDocs(fsM.query(fsM.collection(db, 'friendships'), fsM.where('users', 'array-contains', uid))),
    fsM.getDocs(fsM.query(col, fsM.where('to', '==', uid))),
    fsM.getDocs(fsM.query(col, fsM.where('from', '==', uid))),
  ]);
  const steps = fr.docs.map(x => b => b.delete(x.ref));
  // 쪽지와 이번 시즌 · 이번 주 순위표의 이름도 지운다
  [...mIn.docs, ...mOut.docs].forEach(x => steps.push(b => b.delete(x.ref)));
  currentBoards().forEach(([, board]) => steps.push(b => b.delete(entryRef(board, uid))));
  if (p.exists()) {
    steps.push(b => b.delete(fsM.doc(db, 'players', uid)));
    if (CODE_RE.test(String(p.data().code))) steps.push(b => b.delete(fsM.doc(db, 'codes', p.data().code)));
  }
  return steps;
}
// 계정 기록을 바꾼다 (rev가 1 늘어, 그 사용자의 다른 기기에 있던 예전 기록은 서버가 받지 않는다).
// expect를 주면 읽은 뒤 사용자가 그 사이에 저장했는지 확인하고, 바뀌었으면 멈춘다.
async function writeRecord(uid, make, expect) {
  const { fsM, db } = fb, ref = fsM.doc(db, 'users', uid);
  await fsM.runTransaction(db, async tx => {
    const cur = await tx.get(ref);
    if (!cur.exists()) throw Object.assign(new Error('no record'), { code: 'ops/missing' });
    const now = sanitize(cur.data());
    if (expect && !sameProfile(now, expect)) throw Object.assign(new Error('changed'), { code: 'ops/changed' });
    tx.set(ref, { ...sanitize(make(now)), rev: now.rev + 1, updatedAt: fsM.serverTimestamp() });
  });
}

// 문의 처리: 처리 상태를 바꾸고, withReply면 답변도 보낸다
function findTickets(id) {
  return [...(ops.inbox.list || []), ...(ops.detail ? ops.detail.feedback : [])].filter(f => f.id === id);
}
async function handleTicket(id, status, withReply) {
  const t = findTickets(id)[0];
  if (!t || !OPS_STATE[status]) return;
  const { fsM, db } = fb;
  const data = { status, handledAt: fsM.serverTimestamp() };
  let reply = t.reply;
  if (withReply) {
    reply = String(ops.inbox.drafts[id] !== undefined ? ops.inbox.drafts[id] : t.reply).trim().slice(0, 1000);
    if (!reply) { toast('보낼 답변을 적어 주세요.'); const el = $('reply-' + id); if (el) el.focus(); return; }
    if (reply !== t.reply) { data.reply = reply; data.repliedAt = fsM.serverTimestamp(); }
  }
  const ok = await opsRun(() => fsM.updateDoc(fsM.doc(db, 'feedback', id), data),
    withReply ? '답변을 보내고 완료로 바꿨습니다. 보낸 사람의 ‘의견 보내기’ 화면에 나옵니다.' : `${OPS_STATE[status][2]} 바꿨습니다.`);
  if (!ok) return;
  for (const x of findTickets(id)) Object.assign(x, { status, reply, repliedAt: data.reply !== undefined ? Date.now() : x.repliedAt });
  delete ops.inbox.drafts[id];
  renderOpsBadge();
  if (state.screen === 'admin') renderOps();
}
async function deleteTicket(id) {
  const ok = await opsRun(() => fb.fsM.deleteDoc(fb.fsM.doc(fb.db, 'feedback', id)), '의견을 지웠습니다.');
  if (!ok) return;
  if (ops.inbox.list) ops.inbox.list = ops.inbox.list.filter(f => f.id !== id);
  if (ops.detail) ops.detail.feedback = ops.detail.feedback.filter(f => f.id !== id);
  delete ops.inbox.drafts[id];
  renderOpsBadge();
  if (state.screen === 'admin') renderOps();
}

// 사용자 관리
function startEdit() {
  const d = ops.detail;
  if (!d || !d.user) return;
  const p = d.user.profile;
  d.draft = { coins: p.coins, ...p.stats, ...p.items, skins: [...p.skins] };
  d.editing = true;
  renderOps();
}
function toggleDraftSkin(id) {
  const d = ops.detail;
  if (!d || !d.draft || !SKINS[id] || id === 'emerald') return;
  d.draft.skins = d.draft.skins.includes(id) ? d.draft.skins.filter(s => s !== id) : [...d.draft.skins, id];
  renderOps();
}
async function saveEdit() {
  const d = ops.detail;
  if (!d || !d.user || !d.draft || ops.busy) return;
  const v = {};
  for (const [k, label] of OPS_FIELDS) {
    const raw = String(d.draft[k]).trim();
    if (!/^\d{1,8}$/.test(raw)) { toast(`${label}: 0 이상의 정수로 적어 주세요.`); return; }
    v[k] = Number(raw);
  }
  const over = Object.keys(WARES).find(id => v[id] > WARES[id].max);
  const p = d.user.profile, maxCoins = Math.min(10000000, v.runs * 125 + p.gift + p.got);
  const why = over ? `${WARES[over].name}${WARES[over].obj === '을' ? '은' : '는'} ${WARES[over].max}개까지입니다.`
    : v.runs > 10000000 ? '판 수는 1,000만까지입니다.'
    : v.clears > v.runs ? '탈출은 판 수보다 많을 수 없습니다.'
    : v.perfect > v.clears ? '완벽 탈출은 탈출보다 많을 수 없습니다.'
    : v.rooms > v.runs * 5 ? '지나온 방은 판 수 × 5까지입니다.'
    : v.coins > maxCoins ? `금화는 판 수 × 125 + 받은 금화까지입니다 (지금은 ${fmt(maxCoins)}). 더 주려면 ‘금화 주기’를 쓰세요.`
    : '';
  if (why) { toast(why); return; }
  const next = {
    ...d.user.profile, coins: v.coins, skins: d.draft.skins,
    stats: { runs: v.runs, clears: v.clears, perfect: v.perfect, rooms: v.rooms },
    items: Object.fromEntries(Object.keys(WARES).map(id => [id, v[id]])),
  };
  const uid = d.uid;
  const ok = await opsRun(() => writeRecord(uid, () => next, d.user.profile), '기록을 고쳤습니다. 사용자가 다음에 게임을 열면 고친 기록을 받습니다.');
  await afterUserOp(uid, ok);
}
// 운영자 금화 주기: 판 수와 상관없이 준다 (gift에 더해 두어 그 뒤의 저장도 서버 확인을 통과한다)
async function giveCoins() {
  const d = ops.detail;
  if (!d || !d.user || ops.busy) return;
  const raw = String(d.giveDraft || '').trim();
  const n = /^\d{1,8}$/.test(raw) ? Number(raw) : 0;
  if (n < 1) { toast('줄 금화를 1 이상의 정수로 적어 주세요.'); if ($('ops-give')) $('ops-give').focus(); return; }
  const uid = d.uid;
  let given = 0;
  const ok = await opsRun(() => writeRecord(uid, now => {
    given = Math.min(n, 10000000 - now.coins);
    if (given <= 0) throw Object.assign(new Error('full'), { code: 'ops/full' });
    return { ...now, coins: now.coins + given, gift: now.gift + given };
  }));
  if (ok) {
    d.giveDraft = '';
    toast(given < n ? `금화는 1,000만 개까지라 ${fmt(given)}개만 주었습니다.` : `금화 ${fmt(given)}개를 주었습니다. 사용자가 다음에 게임을 열면 받습니다.`);
  }
  await afterUserOp(uid, ok);
}
// 기록 초기화: 받아 넣은 선물(got)은 그대로 두어, 이미 받은 선물을 다시 받지 않게 한다
async function resetUser() {
  const uid = ops.detail.uid;
  const ok = await opsRun(() => writeRecord(uid, now => ({ ...defaultProfile(), got: now.got, friendsOff: now.friendsOff })), '기록을 처음 상태로 되돌렸습니다.');
  await afterUserOp(uid, ok);
}
async function unpublishUser() {
  const uid = ops.detail.uid;
  const ok = await opsRun(async () => commitSteps(await unpublishSteps(uid)), '친구 프로필과 친구 목록을 지웠습니다.');
  if (ok) ops.names.set(uid, null);
  await afterUserOp(uid, ok);
}
async function banUser() {
  const d = ops.detail;
  if (!d || d.loading || ops.busy) return;
  const reason = String(d.banDraft || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!reason) { toast('사용자에게 보일 사유를 적어 주세요.'); if ($('ops-ban-reason')) $('ops-ban-reason').focus(); return; }
  if (!opsArm('ban')) return;
  const uid = d.uid, { fsM, db } = fb;
  const ok = await opsRun(async () => {
    const steps = await unpublishSteps(uid);
    await commitSteps([b => b.set(fsM.doc(db, 'bans', uid), { reason, at: fsM.serverTimestamp() }), ...steps]);
  }, '의견 보내기와 친구 기능을 막았습니다.');
  if (ok) { d.banDraft = ''; ops.names.set(uid, null); ops.bans.set(uid, { reason, at: Date.now() }); }
  await afterUserOp(uid, ok);
}
async function unbanUser() {
  const uid = ops.detail.uid;
  const ok = await opsRun(() => fb.fsM.deleteDoc(fb.fsM.doc(fb.db, 'bans', uid)), '이용 제한을 풀었습니다.');
  if (ok) ops.bans.delete(uid);
  await afterUserOp(uid, ok);
}
// 계정 기록 삭제 요청 처리: 게임 기록은 처음 상태로(rev를 올려 다른 기기의 예전 기록이 되살아나지 않게, 친구 기능은 꺼 두고,
// 받지 않은 선물도 받은 것으로 쳐서), 친구 프로필 · 친구 코드 · 친구 목록 · 보낸 의견 · 보낸 횟수 · 받은 선물 기록은 지운다.
// 이용 제한은 그대로 둔다.
async function wipeUser() {
  const uid = ops.detail.uid, { fsM, db } = fb;
  const ok = await opsRun(async () => {
    const [u, f, box, g, steps] = await Promise.all([
      fsM.getDoc(fsM.doc(db, 'users', uid)),
      fsM.getDocs(fsM.query(fsM.collection(db, 'feedback'), fsM.where('uid', '==', uid))),
      fsM.getDoc(fsM.doc(db, 'giftbox', uid)),
      fsM.getDocs(fsM.query(fsM.collection(db, 'gifts'), fsM.where('to', '==', uid))),
      unpublishSteps(uid),
    ]);
    f.docs.forEach(x => steps.push(b => b.delete(x.ref)));
    g.docs.forEach(x => steps.push(b => b.delete(x.ref)));
    steps.push(b => b.delete(fsM.doc(db, 'feedbackMeta', uid)));
    for (const c of ['learn', 'tickets', 'qmeta', 'msgMeta']) steps.push(b => b.delete(fsM.doc(db, c, uid)));
    if (u.exists()) {
      const now = sanitize(u.data()), total = box.exists() ? Number(box.data().total) || 0 : 0;
      steps.push(b => b.set(fsM.doc(db, 'users', uid), {
        ...defaultProfile(), got: Math.min(10000000, Math.max(now.got, total)), friendsOff: true, rev: now.rev + 1, updatedAt: fsM.serverTimestamp(),
      }));
    }
    await commitSteps(steps);
  }, '계정 기록을 모두 지웠습니다.');
  if (ok) {
    ops.names.set(uid, null);
    if (ops.inbox.list) ops.inbox.list = ops.inbox.list.filter(t => t.uid !== uid);
    renderOpsBadge();
  }
  await afterUserOp(uid, ok);
}

function openOps() {
  ops.armed = '';
  renderOps();
  if (ops.inbox.list === null) loadInbox();
  if (ops.tab === 'users' && ops.users.list === null) loadUsers();
}
function opsTab(tab) {
  if (tab !== 'inbox' && tab !== 'users' && tab !== 'problems') return;
  ops.tab = tab;
  ops.armed = '';
  renderOps();
  if (tab === 'users' && ops.users.list === null) loadUsers();
  if (tab === 'inbox' && ops.inbox.list === null) loadInbox();
  if (tab === 'problems' && opsQ.list === null) loadQstats();
}

/* ───────── 문제별 정답률 (모든 플레이어) ─────────
   처음 푼 사람이 많은 문제부터 200개를 읽어, 첫 시도 정답률이 낮은 것부터 보여 준다 (잘못 낸 문제를 찾는 데 쓴다) */
const opsQ = { list: null, loading: false, error: '' };
let qidIndex = null;
function qidText(qid) {
  if (!qidIndex) {
    qidIndex = new Map();
    for (const [kind, pool] of Object.entries(KIND_POOLS)) for (const it of pool()[0]) qidIndex.set(`${kind}:q${fnv1a(itemKey(it))}`, (it.d ? it.d + ' ' : '') + (it.p || it.t || ''));
  }
  const at = qid.indexOf(':g:');
  return qidIndex.get(qid) || (at > 0 ? `숫자를 바꿔 만드는 문제 (${qid.slice(at + 1)})` : '');
}
function loadQstats() {
  if (!account.admin || !fb) return;
  opsQ.loading = true;
  opsQ.error = '';
  renderOps();
  const gen = authGen, { fsM, db } = fb;
  fsM.getDocs(fsM.query(fsM.collection(db, 'qstats'), fsM.orderBy('n', 'desc'), fsM.limit(200)))
    .then(snap => {
      if (gen !== authGen) return;
      opsQ.list = snap.docs.map(d => ({ qid: d.id, n: Number(d.data().n) || 0, ok: Number(d.data().ok) || 0 })).filter(q => q.n > 0);
      opsQ.list.sort((a, b) => (b.n >= 5) - (a.n >= 5) || a.ok / a.n - b.ok / b.n);
    })
    .catch(e => { console.warn('문제 정답률을 불러오지 못했습니다', e); opsQ.error = '문제 정답률을 불러오지 못했습니다.'; })
    .finally(() => { opsQ.loading = false; if (state.screen === 'admin' && ops.tab === 'problems') renderOps(); });
}
function renderProblems() {
  if (opsQ.loading && !opsQ.list) return '<p class="list-note">불러오는 중…</p>';
  if (opsQ.error) return `<p class="list-note">${esc(opsQ.error)}</p><div class="actions"><button type="button" class="btn btn-ghost" data-act="ops-q-refresh">새로 고침</button></div>`;
  const list = opsQ.list || [];
  return `<p class="doc-meta">처음 푼 사람이 많은 문제 ${list.length}개 가운데, 다섯 명 넘게 푼 문제를 첫 시도 정답률이 낮은 것부터 보여 줍니다. 정답률이 유난히 낮은 문제는 문제나 보기에 오류가 없는지 살펴보세요.</p>
    <table class="ledger"><caption>문제별 첫 시도 정답률</caption>
      <thead><tr><th scope="col">유형</th><th scope="col">문제</th><th scope="col">푼 사람</th><th scope="col">정답률</th></tr></thead>
      <tbody>${list.map(q => `<tr class="${q.n < 5 ? 'is-thin' : ''}"><td>${esc((KINDS[q.qid.split(':')[0]] || { label: q.qid.split(':')[0] }).label)}</td><td class="tip">${esc(qidText(q.qid) || q.qid)}<small class="mono">${esc(q.qid)}</small></td><td class="num">${fmt(q.n)}</td><td class="num">${pct(q.n, q.ok)}%</td></tr>`).join('')}</tbody>
    </table>
    <div class="actions"><button type="button" class="btn btn-ghost" data-act="ops-q-refresh"${opsQ.loading ? ' disabled' : ''}>새로 고침</button></div>`;
}
function ticketHTML(f, inDetail) {
  const [cls, label] = OPS_STATE[f.status], busy = ops.busy ? ' disabled' : '', id = esc(f.id);
  const name = nameOf(f.uid), draft = ops.inbox.drafts[f.id] !== undefined ? ops.inbox.drafts[f.id] : f.reply;
  const btn = (act, text, extra, cls2) => `<button type="button" class="btn ${cls2 || 'btn-ghost'} btn-sm" data-act="${act}" data-id="${id}"${extra || ''}${busy}>${text}</button>`;
  return `
    <article class="frame ticket">
      <div class="t-head"><span class="chip">${FB_CATS[f.category]}</span><span class="state ${cls}">${label}</span><span>${when(f.createdAt)}</span>${f.version ? `<span>v${esc(f.version)}</span>` : ''}</div>
      ${inDetail ? '' : `<div class="t-from"><span>보낸 사람</span><b>${name ? esc(name) : '이름 없음'}</b><span class="mono">${esc(shortUid(f.uid))}</span><button type="button" class="btn btn-text btn-sm" data-act="ops-user" data-uid="${esc(f.uid)}">사용자 보기</button></div>`}
      <p class="t-text">${esc(f.text)}</p>
      ${f.device ? `<details class="t-device"><summary>기기 정보</summary><p>${esc(f.device)}</p></details>` : ''}
      ${f.category === 'delete' && f.status !== 'done' ? `<p class="t-note">계정 기록 삭제 요청입니다. ${inDetail ? '아래' : '‘사용자 보기’의'} ‘계정 기록 모두 지우기’로 처리하면 이 의견도 함께 지워집니다.</p>` : ''}
      ${f.reply ? `<div class="t-reply"><span class="t-reply-k">보낸 답변 · ${when(f.repliedAt)}</span><p>${esc(f.reply)}</p></div>` : ''}
      <label class="field-label" for="reply-${id}">${f.reply ? '답변 고치기' : '답변'} · 보낸 사람에게 보입니다</label>
      <textarea class="textarea sm" id="reply-${id}" data-draft="${id}" maxlength="1000" rows="3" placeholder="답변을 적고 ‘답변 보내고 완료’를 누르세요.">${esc(draft)}</textarea>
      <div class="t-actions">
        ${btn('ops-reply', f.reply ? '고친 답변 보내기' : '답변 보내고 완료', '', 'btn-brass')}
        ${f.status !== 'doing' ? btn('ops-status', '확인 중으로', ' data-s="doing"') : ''}
        ${f.status !== 'done' ? btn('ops-status', '답변 없이 완료', ' data-s="done"') : btn('ops-status', '다시 열기', ' data-s="new"')}
        ${btn('ops-del', ops.armed === 'del:' + f.id ? '한 번 더 누르면 지웁니다' : '지우기', '', 'btn-text btn-danger')}
      </div>
    </article>`;
}
function renderInbox() {
  const box = ops.inbox, list = box.list || [];
  const inCat = list.filter(f => box.cat === 'all' || f.category === box.cat);
  const counts = { open: inCat.filter(f => f.status !== 'done').length, done: inCat.filter(f => f.status === 'done').length, all: inCat.length };
  const shown = inCat.filter(f => box.filter === 'all' || (box.filter === 'done') === (f.status === 'done'));
  const filters = [['open', '처리 전'], ['done', '완료'], ['all', '전체']];
  let body;
  if (box.list === null) body = `<p class="list-note">${box.loading ? '문의를 불러오는 중…' : ''}</p>`;
  else if (!shown.length) body = `<p class="empty">${box.filter === 'open' ? '처리할 문의가 없습니다.' : '해당하는 문의가 없습니다.'}</p>`;
  else body = `<div class="tickets">${shown.map(f => ticketHTML(f)).join('')}</div>`;
  return `
    <div class="ops-bar">
      <div class="filters" role="group" aria-label="처리 상태">${filters.map(([k, text]) => `<button type="button" class="toggle" data-act="ops-filter" data-f="${k}" aria-pressed="${box.filter === k}">${text} ${counts[k]}</button>`).join('')}</div>
      <select class="select" id="ops-cat" aria-label="의견 종류">
        <option value="all">모든 종류</option>${Object.entries(FB_CATS).map(([k, v]) => `<option value="${k}"${box.cat === k ? ' selected' : ''}>${v}</option>`).join('')}
      </select>
      <button type="button" class="btn btn-ghost btn-sm" data-act="ops-refresh"${box.loading ? ' disabled' : ''}>새로 고침</button>
    </div>
    ${box.error ? `<p class="list-note">${esc(box.error)}</p>` : ''}
    ${body}
    ${box.more ? `<div class="ops-more"><button type="button" class="btn btn-ghost" data-act="ops-more"${box.loading ? ' disabled' : ''}>${box.loading ? '불러오는 중…' : '이전 문의 더 보기'}</button></div>` : ''}
    <p class="list-note">최근 문의부터 ${OPS_PAGE}개씩 불러옵니다. 답변은 보낸 사람의 ‘의견 보내기’ 화면에 나오고, 새 답변이 있으면 메뉴에 숫자로 알려 줍니다.</p>`;
}
function userRow(r) {
  const name = nameOf(r.uid), p = r.profile, ban = ops.bans.get(r.uid);
  const sub = p ? ` · 금화 ${fmt(p.coins)} · 판 ${fmt(p.stats.runs)} · 탈출 ${fmt(p.stats.clears)} · ${when(r.updatedAt)}` : '';
  return `
    <li class="friend">
      <span class="rank"><svg aria-hidden="true"><use href="#i-person"/></svg></span>
      <div>
        <span class="f-name"><span>${name ? esc(name) : '이름 없음'}</span>${ban ? '<span class="state s-ban">이용 제한</span>' : ''}</span>
        <span class="f-sub"><span class="mono">${esc(shortUid(r.uid))}</span>${sub}</span>
      </div>
      <div class="f-actions"><button type="button" class="btn btn-ghost btn-sm" data-act="ops-user" data-uid="${esc(r.uid)}">자세히</button></div>
    </li>`;
}
function renderUsersTab() {
  const box = ops.users, busy = ops.busy ? ' disabled' : '';
  let body;
  if (box.list === null) body = `<p class="list-note">${box.loading ? '사용자를 불러오는 중…' : ''}</p>`;
  else if (!box.list.length) body = '<p class="empty">아직 사용자가 없습니다.</p>';
  else body = `<ul class="friend-list ops-users">${box.list.map(userRow).join('')}</ul>`;
  return `
    <div class="field-row ops-search">
      <input id="ops-search" class="input" placeholder="uid · 친구 코드 · 친구 이름" autocomplete="off" spellcheck="false" aria-label="사용자 찾기" value="${esc(box.q)}">
      <button type="button" class="btn btn-brass" data-act="ops-search"${busy}>${ops.busy ? '찾는 중…' : '찾기'}</button>
    </div>
    ${box.found ? `
    <h3 class="section-label">찾은 사용자 ${box.found.length}명</h3>
    ${box.found.length ? `<ul class="friend-list ops-users">${box.found.map(uid => userRow((box.list || []).find(r => r.uid === uid) || { uid })).join('')}</ul>` : '<p class="list-note">찾지 못했습니다.</p>'}
    <div class="ops-more"><button type="button" class="btn btn-text btn-sm" data-act="ops-search-clear">찾기 지우기</button></div>` : ''}
    <h3 class="section-label">최근에 저장한 사용자</h3>
    ${box.error ? `<p class="list-note">${esc(box.error)}</p>` : ''}
    ${body}
    <div class="ops-more">
      ${box.more ? `<button type="button" class="btn btn-ghost" data-act="ops-users-more"${box.loading ? ' disabled' : ''}>${box.loading ? '불러오는 중…' : '더 보기'}</button>` : ''}
      <button type="button" class="btn btn-text btn-sm" data-act="ops-users-refresh"${box.loading ? ' disabled' : ''}>새로 고침</button>
    </div>
    <p class="list-note">이메일과 Google 이름 · 사진은 운영진에게도 보이지 않습니다. 이름은 친구 기능을 켠 사용자만 있습니다.</p>`;
}
function renderDetail(d) {
  const back = `<button type="button" class="btn btn-text btn-sm" data-act="ops-back">← ${d.from === 'inbox' ? '문의로 돌아가기' : '사용자 목록으로'}</button>`;
  if (d.loading && !d.user && !d.pub && !d.feedback.length) return `${back}<p class="list-note">사용자 정보를 불러오는 중…</p>`;
  if (d.error) return `${back}<p class="list-note">${esc(d.error)}</p><div class="actions"><button type="button" class="btn btn-ghost" data-act="ops-reload">다시 불러오기</button></div>`;
  const busy = ops.busy || d.loading ? ' disabled' : '', p = d.user && d.user.profile;
  const accepted = d.pairs.filter(x => x.status === 'accepted').length;
  const armed = (key, idle, sure) => (ops.armed === key ? sure : idle);
  const fact = (k, v, mono, wide) => `<div${wide ? ' class="wide"' : ''}><dt>${k}</dt><dd${mono ? ' class="mono"' : ''}>${v}</dd></div>`;
  let record;
  if (!p) {
    record = '<p class="list-note">계정 기록이 없습니다. 로그인한 뒤 아직 저장한 적이 없거나, 이 uid로 저장된 기록이 없습니다.</p>';
  } else if (d.editing) {
    record = `
      <div class="ops-grid">${OPS_FIELDS.map(([k, label]) => `<label>${label}<input class="input" type="text" inputmode="numeric" data-field="${k}" value="${esc(d.draft[k])}"></label>`).join('')}</div>
      <p class="field-label">테마</p>
      <div class="ops-skins">${Object.entries(SKINS).map(([id, s]) => `<button type="button" class="toggle" data-act="ops-skin" data-id="${id}" aria-pressed="${d.draft.skins.includes(id)}"${id === 'emerald' ? ' disabled' : ''}>${s.name}</button>`).join('')}</div>
      <p class="ops-help">금화는 판 수 × 125 + 받은 금화(운영진 · 친구)까지, 완벽 탈출 ≤ 탈출 ≤ 판 수, 지나온 방 ≤ 판 수 × 5, 물건은 종류마다 0~9개입니다. 금화를 더 주려면 ‘금화 주기’를 쓰세요. 저장하면 이 사용자의 다른 기기에 남은 예전 기록은 서버가 받지 않고, 사용자가 다음에 게임을 열 때 고친 기록 위에 그 뒤의 진행만 더해집니다.</p>
      <div class="actions">
        <button type="button" class="btn btn-brass" data-act="ops-edit-save"${busy}>${ops.busy ? '저장하는 중…' : '고친 기록 저장'}</button>
        <button type="button" class="btn btn-ghost" data-act="ops-edit-cancel"${busy}>취소</button>
      </div>`;
  } else {
    record = `
      <dl class="ops-facts">
        ${fact('금화', fmt(p.coins))}${fact('판 수', fmt(p.stats.runs))}${fact('탈출', fmt(p.stats.clears))}${fact('완벽 탈출', fmt(p.stats.perfect))}${fact('지나온 방', fmt(p.stats.rooms))}
        ${Object.keys(WARES).map(id => fact(WARES[id].name, p.items[id] + '개')).join('')}
        ${fact('테마', p.skins.map(s => esc(SKINS[s].name) + (s === p.skin ? ' (사용 중)' : '')).join(', '), false, true)}
        ${fact('운영진이 준 금화', fmt(p.gift))}${fact('친구에게 받은 금화', fmt(p.got))}${fact('친구 기능', p.friendsOff ? '직접 끔' : '켜 둠')}
        ${fact('마지막 저장', when(d.user.updatedAt))}${fact('운영진 수정', fmt(p.rev) + '회')}
      </dl>
      <label class="field-label" for="ops-give">금화 주기 · 판 수와 상관없이 줄 수 있습니다</label>
      <div class="field-row">
        <input id="ops-give" class="input" inputmode="numeric" maxlength="8" autocomplete="off" placeholder="줄 금화 (예: 500)" value="${esc(d.giveDraft || '')}">
        <button type="button" class="btn btn-brass" data-act="ops-give"${busy}>금화 주기</button>
      </div>
      <p class="ops-help">사용자는 다음에 게임을 열 때 받고, ‘운영진이 금화를 보냈습니다’라는 알림을 봅니다.</p>
      <div class="actions"><button type="button" class="btn btn-ghost" data-act="ops-edit"${busy}>기록 고치기</button></div>`;
  }
  return `
    ${back}
    <article class="frame me-card">
      <div class="me-top">
        <div><span class="f-sub">친구에게 보이는 이름</span><span class="me-name">${d.pub ? esc(d.pub.name) : '친구 프로필이 없습니다'}</span></div>
        ${d.ban ? '<span class="state s-ban">이용 제한 중</span>' : ''}
      </div>
      <dl class="ops-facts">
        <div class="wide"><dt>uid</dt><dd class="mono">${esc(d.uid)} <button type="button" class="btn btn-text btn-sm" data-act="ops-copy">복사</button></dd></div>
        ${fact('친구 코드', d.pub ? esc(d.pub.code) : '없음', !!d.pub)}${fact('친구', `${accepted}명 · 신청 ${d.pairs.length - accepted}개`)}${fact('보낸 의견', d.feedback.length + '개')}
      </dl>
    </article>
    <h3 class="section-label">계정 기록</h3>
    ${record}
    <h3 class="section-label">보낸 의견</h3>
    ${d.feedback.length ? `<div class="tickets">${d.feedback.map(f => ticketHTML(f, true)).join('')}</div>` : '<p class="list-note">보낸 의견이 없습니다.</p>'}
    <h3 class="section-label">이용 제한</h3>
    ${d.ban ? `
      <p class="story">사유: ${esc(d.ban.reason)} · ${when(d.ban.at)}부터</p>
      <p class="ops-help">의견 보내기와 친구 기능이 막혀 있습니다. 게임과 기록 저장은 그대로 할 수 있습니다.</p>
      <div class="actions"><button type="button" class="btn btn-ghost" data-act="ops-unban"${busy}>제한 풀기</button></div>` : `
      <label class="field-label" for="ops-ban-reason">사유 · 사용자에게 보입니다</label>
      <input id="ops-ban-reason" class="input" maxlength="200" autocomplete="off" placeholder="예: 친구 이름에 욕설을 썼습니다" value="${esc(d.banDraft)}">
      <p class="ops-help">의견 보내기와 친구 기능을 막고, 친구 프로필 · 친구 코드 · 친구 목록을 지웁니다. 게임과 기록 저장은 그대로 할 수 있습니다.</p>
      <div class="actions"><button type="button" class="btn btn-ghost btn-danger" data-act="ops-ban"${busy}>${armed('ban', '의견 · 친구 기능 막기', '한 번 더 누르면 막습니다')}</button></div>`}
    <h3 class="section-label">정리</h3>
    <div class="ops-danger">
      <div>
        <span><b>친구 프로필 지우기</b><small>친구에게 보이는 이름이 규칙에 맞지 않을 때. 친구 프로필 · 친구 코드 · 친구 목록과 신청을 지웁니다. 사용자가 다음에 게임을 열면 무작위 이름과 새 코드로 다시 켜집니다.</small></span>
        <button type="button" class="btn btn-ghost btn-sm btn-danger" data-act="ops-unpub"${d.pub || d.pairs.length ? busy : ' disabled'}>${armed('unpub', '지우기', '한 번 더 누르면 지웁니다')}</button>
      </div>
      <div>
        <span><b>기록 초기화</b><small>금화 · 물건 · 테마 · 플레이 기록을 처음 상태로 되돌립니다. 친구와 보낸 의견은 그대로 둡니다.</small></span>
        <button type="button" class="btn btn-ghost btn-sm btn-danger" data-act="ops-reset"${p ? busy : ' disabled'}>${armed('reset', '초기화', '한 번 더 누르면 초기화합니다')}</button>
      </div>
      <div>
        <span><b>계정 기록 모두 지우기</b><small>‘계정 기록 삭제 요청’을 처리할 때. 게임 기록을 처음 상태로 되돌리고 친구 프로필 · 친구 목록 · 보낸 의견 · 받은 선물 기록을 모두 지우며, 친구 기능은 꺼 둡니다. 이용 제한은 그대로 둡니다. Google 로그인 정보까지 지우려면 Firebase 콘솔의 Authentication에서 이 uid를 지워 주세요.</small></span>
        <button type="button" class="btn btn-ghost btn-sm btn-danger" data-act="ops-wipe"${busy}>${armed('wipe', '모두 지우기', '한 번 더 누르면 모두 지웁니다')}</button>
      </div>
    </div>`;
}
function renderOps() {
  for (const t of ['inbox', 'users', 'problems']) $('ops-tab-' + t).setAttribute('aria-selected', String(ops.tab === t));
  renderOpsBadge();
  $('ops-body').innerHTML = ops.tab === 'problems' ? renderProblems() : ops.tab === 'users' ? (ops.detail ? renderDetail(ops.detail) : renderUsersTab()) : renderInbox();
}
