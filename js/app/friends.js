'use strict';

/* ───────── 친구 ─────────
   players/<uid>: 친구에게 보이는 공개 프로필 { code, name, skin, stats, updatedAt }. skin · stats는 계정 기록과 같아야 한다(규칙이 확인).
   codes/<코드>: 친구 코드 → { uid }. friendships/<작은 uid>_<큰 uid>: { users, from, status: 'pending' | 'accepted', createdAt, acceptedAt? } */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // 헷갈리는 I · O · 0 · 1은 뺐다
const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const NAME_RE = /^[가-힣ㄱ-ㅣA-Za-z0-9._-][가-힣ㄱ-ㅣA-Za-z0-9 ._-]{0,10}[가-힣ㄱ-ㅣA-Za-z0-9._-]$/;   // firestore.rules와 같은 규칙
const MAX_FRIENDS = 50;
// pub: undefined(아직 모름) · null(친구 기능 꺼짐) · { code, name, skin, stats }
// giving: 금화를 보내려고 연 친구(id), giftDraft: 보낼 금화, sentToday: 오늘 보낸 금화(null = 모름), inbox: 받은 금화 기록
const friends = {
  pub: undefined, list: null, loading: false, busy: false, error: '', invite: '', codeDraft: '', nameDraft: '', renaming: false, renameDraft: '', armed: '', armedUntil: 0,
  giving: '', giftDraft: '50', sentToday: null, inbox: [], claiming: false, names: new Map(),
};

function newCode() {
  const a = new Uint32Array(6);
  crypto.getRandomValues(a);
  return Array.from(a, n => CODE_CHARS[n % CODE_CHARS.length]).join('');
}
function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
function cleanName(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
function randomName() {
  return `${pick(['황동', '은빛', '고요한', '날랜', '슬기로운', '에메랄드'])} ${pick(['열쇠공', '탐험가', '수학자', '파수꾼', '길잡이'])} ${randInt(10, 99)}`;
}
function sameStats(a, b) { return !!a && !!b && ['runs', 'clears', 'perfect', 'rooms'].every(k => a[k] === b[k]); }
function pubRef(uid) { return fb.fsM.doc(fb.db, 'players', uid); }
function pickPub(d) { return { code: d.code, name: d.name, skin: d.skin, stats: sanitize({ stats: d.stats }).stats }; }
function resetFriends() {
  Object.assign(friends, { pub: undefined, list: null, loading: false, busy: false, error: '', renaming: false, armed: '', giving: '', sentToday: null, inbox: [], claiming: false });
  friends.names.clear();
  resetMsgs();
  compare.uid = '';
  compare.data = null;
  renderFriendBadge();
}
function friendsReady() { return !!(account.user && fb && account.loaded && friends.pub); }

// 계정 기록을 불러온 뒤: 친구 기능을 켰는지 보고, 켰다면 공개 기록을 계정 기록에 맞추고 받은 신청을 센다.
// 친구 기능은 처음부터 켜져 있다: 공개 프로필이 없고 직접 끈 적(friendsOff)도 없으면 무작위 이름으로 켠다.
async function loadFriendsState(gen) {
  if (!account.user || !fb || friends.loading) return;
  friends.loading = true;
  try {
    const snap = await fb.fsM.getDoc(pubRef(account.user.uid));
    if (gen !== authGen) return;
    friends.pub = snap.exists() ? pickPub(snap.data()) : null;
    friends.error = '';
  } catch (e) {
    if (gen !== authGen) return;
    console.warn('친구 정보를 불러오지 못했습니다', e);
    friends.error = '친구 정보를 불러오지 못했습니다. 연결을 확인한 뒤 새로 고쳐 주세요.';
  } finally {
    if (gen === authGen) friends.loading = false;
  }
  if (gen !== authGen) return;
  if (friends.pub) { publishPub(); await refreshFriends(gen); loadMsgs(gen); }
  else if (friends.pub === null && !profile.friendsOff) await createPub(randomName(), true);
  else if (state.screen === 'friends') renderFriends();
}
// 공개 프로필의 테마 · 기록을 계정에 저장된 기록(base)에 맞춘다. 실패해도 게임에는 영향이 없고 다음 저장 때 다시 맞춘다.
let publishing = null;   // 진행 중인 공개 프로필 저장
function publishPub(name) {
  const pub = friends.pub, base = account.base;
  if (!pub || !base || !account.loaded || !fb || publishing) return Promise.resolve(false);
  const next = { code: pub.code, name: name || pub.name, skin: base.skin, stats: { ...base.stats } };
  if (next.name === pub.name && next.skin === pub.skin && sameStats(next.stats, pub.stats)) return Promise.resolve(true);
  const gen = authGen;
  let ok = false;
  publishing = fb.fsM.setDoc(pubRef(account.user.uid), { ...next, updatedAt: fb.fsM.serverTimestamp() })
    .then(() => { if (gen === authGen && friends.pub) { friends.pub = next; ok = true; } })
    .catch(e => console.warn('공개 프로필을 고치지 못했습니다', e))
    .then(() => {
      publishing = null;
      if (!ok) return false;
      publishPub();   // 보내는 동안 기록이 또 바뀌었으면 이어서 맞춘다
      if (state.screen === 'friends') renderFriends();
      return true;
    });
  return publishing;
}
async function refreshFriends(gen = authGen) {
  if (!account.user || !fb || !friends.pub) return;
  const uid = account.user.uid, { fsM, db } = fb;
  friends.loading = true;
  if (state.screen === 'friends') renderFriends();
  try {
    const snap = await fsM.getDocs(fsM.query(fsM.collection(db, 'friendships'), fsM.where('users', 'array-contains', uid), fsM.limit(120)));
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const people = await Promise.all(rows.map(r =>
      fsM.getDoc(pubRef(r.users.find(u => u !== uid))).then(s => (s.exists() ? pickPub(s.data()) : null)).catch(() => null)));
    if (gen !== authGen) return;
    friends.list = rows.map((r, k) => ({ id: r.id, uid: r.users.find(u => u !== uid), status: r.status, mine: r.from === uid, player: people[k] }));
    friends.list.forEach(f => { if (f.player) friends.names.set(f.uid, f.player.name); });
    friends.error = '';
  } catch (e) {
    if (gen !== authGen) return;
    console.warn('친구 목록을 불러오지 못했습니다', e);
    friends.error = '친구 목록을 불러오지 못했습니다. 잠시 후 새로 고쳐 주세요.';
  } finally {
    if (gen === authGen) friends.loading = false;
  }
  if (gen !== authGen) return;
  renderFriendBadge();
  if (state.screen === 'friends') renderFriends();
}
function incoming() { return (friends.list || []).filter(f => f.status === 'pending' && !f.mine); }
function renderFriendBadge() {
  const badge = $('friend-badge');
  if (!badge) return;
  const req = account.user ? incoming().length : 0, unread = account.user ? unreadMsgs() : 0, n = req + unread;
  badge.hidden = !n;
  badge.textContent = n;
  badge.setAttribute('aria-label', [req ? `받은 친구 신청 ${req}개` : '', unread ? `새 쪽지 ${unread}개` : ''].filter(Boolean).join(', '));
}

// 친구 기능 다시 켜기 (직접 끈 뒤): 고른 이름으로 켠다
async function enableFriends() {
  if (friends.busy || !account.user || !fb) return;
  if (mine.ban) { toast(banText()); return; }
  const name = cleanName($('friend-name') ? $('friend-name').value : friends.nameDraft);
  if (!NAME_RE.test(name)) { toast('이름은 한글 · 영문 · 숫자로 2~12자로 정해 주세요.'); return; }
  await createPub(name, false);
}
// 공개 프로필과 친구 코드를 한 번에 만든다. 이미 있는 코드와 겹치면(서버가 거부) 다른 코드로 다시 해 본다.
// auto: 로그인하자마자 저절로 켤 때 (이용 제한이면 켜지 않고, 실패해도 조용히 넘어가 다음에 다시 해 본다)
async function createPub(name, auto) {
  if (friends.busy || !account.user || !fb) return;
  friends.busy = true;
  if (state.screen === 'friends') renderFriends();
  const gen = authGen, uid = account.user.uid, { fsM, db } = fb;
  try {
    if (auto && (await fsM.getDoc(fsM.doc(db, 'bans', uid))).exists()) return;
    await flushSave();   // 공개 기록은 계정에 저장된 기록과 같아야 하므로 기다리던 저장부터 보낸다
    if (gen !== authGen) return;
    if (!account.loaded || isDirty()) throw new Error('계정 기록이 아직 저장되지 않았습니다');
    let made = null;
    for (let k = 0; k < 5 && !made; k++) {
      const pub = { code: newCode(), name, skin: account.base.skin, stats: { ...account.base.stats } };
      const batch = fsM.writeBatch(db);
      batch.set(pubRef(uid), { ...pub, updatedAt: fsM.serverTimestamp() });
      batch.set(fsM.doc(db, 'codes', pub.code), { uid });
      try { await batch.commit(); made = pub; } catch (e) { if (!e || e.code !== 'permission-denied') throw e; }
    }
    if (gen !== authGen) return;
    if (!made) throw new Error('친구 코드를 만들지 못했습니다');
    friends.pub = made;
    friends.list = [];
    friends.nameDraft = '';
    if (profile.friendsOff) { profile.friendsOff = false; commit(); }
    toast(auto ? `친구 기능이 켜졌습니다. 내 친구 코드는 ${made.code}이고, 이름은 친구 화면에서 바꿀 수 있습니다.` : `친구 기능을 켰습니다. 내 친구 코드는 ${made.code}입니다.`);
    await refreshFriends(gen);
  } catch (e) {
    console.warn('친구 기능을 켜지 못했습니다', e);
    if (gen === authGen && !auto) toast('친구 기능을 켜지 못했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    friends.busy = false;
    if (state.screen === 'friends') renderFriends();
  }
}
async function sendRequest() {
  if (friends.busy || !friendsReady()) return;
  const code = cleanCode($('friend-code').value);
  if (!CODE_RE.test(code)) { toast('친구 코드 6자리를 확인해 주세요.'); return; }
  if (code === friends.pub.code) { toast('내 친구 코드입니다. 친구의 코드를 넣어 주세요.'); return; }
  if ((friends.list || []).filter(f => f.status === 'accepted' || f.mine).length >= MAX_FRIENDS) {
    toast(`친구와 보낸 신청은 합쳐서 ${MAX_FRIENDS}명까지입니다.`);
    return;
  }
  friends.busy = true;
  renderFriends();
  const gen = authGen, uid = account.user.uid, { fsM, db } = fb;
  try {
    const found = await fsM.getDoc(fsM.doc(db, 'codes', code));
    if (!found.exists() || found.data().uid === uid) { toast('그 친구 코드를 찾지 못했습니다. 다시 확인해 주세요.'); return; }
    const users = [uid, found.data().uid].sort();
    const ref = fsM.doc(db, 'friendships', users.join('_'));
    const cur = await fsM.getDoc(ref);
    if (cur.exists() && cur.data().status === 'accepted') toast('이미 친구입니다.');
    else if (cur.exists() && cur.data().from === uid) toast('이미 친구 신청을 보냈습니다. 상대가 수락하면 친구가 됩니다.');
    else if (cur.exists()) {
      await fsM.updateDoc(ref, { status: 'accepted', acceptedAt: fsM.serverTimestamp() });
      toast('상대도 나에게 신청해 두어서 바로 친구가 되었습니다.');
    } else {
      await fsM.setDoc(ref, { users, from: uid, status: 'pending', createdAt: fsM.serverTimestamp() });
      toast('친구 신청을 보냈습니다. 상대가 수락하면 친구가 됩니다.');
    }
    friends.codeDraft = '';
    friends.invite = '';
    await refreshFriends(gen);
  } catch (e) {
    console.warn('친구 신청을 보내지 못했습니다', e);
    toast(e && e.code === 'permission-denied'
      ? '친구 신청을 보내지 못했습니다. 상대가 친구 기능을 껐을 수 있습니다.'
      : '친구 신청을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    friends.busy = false;
    if (state.screen === 'friends') renderFriends();
  }
}
// 수락(accept), 거절 · 신청 취소 · 친구 삭제(remove)
async function friendAct(kind, id) {
  if (friends.busy || !friendsReady()) return;
  const f = (friends.list || []).find(x => x.id === id);
  if (!f) return;
  friends.busy = true;
  renderFriends();
  const gen = authGen, { fsM, db } = fb, ref = fsM.doc(db, 'friendships', id);
  try {
    if (kind === 'accept') {
      await fsM.updateDoc(ref, { status: 'accepted', acceptedAt: fsM.serverTimestamp() });
      toast('친구가 되었습니다.');
    } else {
      await fsM.deleteDoc(ref);
      toast(f.status === 'accepted' ? '친구 목록에서 지웠습니다.' : f.mine ? '친구 신청을 취소했습니다.' : '친구 신청을 거절했습니다.');
    }
    await refreshFriends(gen);
  } catch (e) {
    console.warn('친구 정보를 바꾸지 못했습니다', e);
    toast('처리하지 못했습니다. 새로 고친 뒤 다시 시도해 주세요.');
  } finally {
    friends.busy = false;
    friends.armed = '';
    if (state.screen === 'friends') renderFriends();
  }
}
async function renameMe() {
  if (friends.busy || !friendsReady()) return;
  const name = cleanName($('friend-rename').value);
  if (!NAME_RE.test(name)) { toast('이름은 한글 · 영문 · 숫자로 2~12자로 정해 주세요.'); return; }
  if (name === friends.pub.name) { friends.renaming = false; renderFriends(); return; }
  friends.busy = true;
  renderFriends();
  await flushSave();
  if (publishing) await publishing;
  const ok = await publishPub(name);
  friends.busy = false;
  if (ok) { friends.renaming = false; toast('이름을 바꿨습니다.'); }
  else toast('이름을 바꾸지 못했습니다. 잠시 후 다시 시도해 주세요.');
  if (state.screen === 'friends') renderFriends();
}
// 친구 기능 끄기: 공개 프로필, 친구 코드, 친구 목록과 신청을 모두 지우고, 끈 것을 계정 기록(friendsOff)에 남겨
// 다시 켤 때까지 저절로 켜지지 않게 한다
async function disableFriends() {
  if (friends.busy || !friendsReady()) return;
  friends.busy = true;
  renderFriends();
  const gen = authGen, uid = account.user.uid, { fsM, db } = fb;
  try {
    const col = fsM.collection(db, 'messages');
    const [snap, mIn, mOut] = await Promise.all([
      fsM.getDocs(fsM.query(fsM.collection(db, 'friendships'), fsM.where('users', 'array-contains', uid))),
      fsM.getDocs(fsM.query(col, fsM.where('to', '==', uid))),
      fsM.getDocs(fsM.query(col, fsM.where('from', '==', uid))),
    ]);
    const batch = fsM.writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    // 쪽지와 순위표(이번 · 지난 시즌, 이번 주 · 지난주)의 내 이름도 지운다
    [...mIn.docs, ...mOut.docs].slice(0, 400).forEach(d => batch.delete(d.ref));
    shownBoards().forEach(([, b]) => batch.delete(entryRef(b, uid)));
    batch.delete(fsM.doc(db, 'codes', friends.pub.code));
    batch.delete(pubRef(uid));
    await batch.commit();
    if (gen !== authGen) return;
    friends.pub = null;
    friends.list = null;
    friends.giving = '';
    resetMsgs();
    profile.friendsOff = true;
    commit();
    toast('친구 기능을 껐습니다. 공개 프로필, 친구 목록, 쪽지와 이번 순위표의 내 기록을 지웠고, 다시 켤 때까지 꺼져 있습니다.');
  } catch (e) {
    console.warn('친구 기능을 끄지 못했습니다', e);
    toast('친구 기능을 끄지 못했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    friends.busy = false;
    friends.armed = '';
    renderFriendBadge();
    if (state.screen === 'friends') renderFriends();
  }
}
// 두 번 눌러야 하는 버튼(친구 삭제 · 친구 기능 끄기): 처음 누르면 3초 동안 확인 문구를 보여 준다
function armFriend(key) {
  if (friends.armed === key && friends.armedUntil > Date.now()) return true;
  friends.armed = key;
  friends.armedUntil = Date.now() + 3000;
  renderFriends();
  setTimeout(() => { if (friends.armed === key && friends.armedUntil <= Date.now()) { friends.armed = ''; if (state.screen === 'friends') renderFriends(); } }, 3100);
  return false;
}
function inviteURL() { return `${location.origin}${location.pathname}?friend=${friends.pub.code}`; }
async function copyText(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch (e) {
    // 클립보드를 쓸 수 없는 환경: 숨긴 입력칸을 골라 복사해 본다
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
    ta.remove();
    toast(ok ? done : `복사하지 못했습니다. 직접 적어 주세요: ${text}`);
  }
}
function shareInvite() {
  const url = inviteURL();
  if (navigator.share) {
    navigator.share({ title: '논리 미궁', text: `논리 미궁에서 친구 해요! 내 친구 코드는 ${friends.pub.code}입니다.`, url }).catch(() => {});
  } else {
    copyText(url, '초대 링크를 복사했습니다. 친구에게 보내 주세요.');
  }
}

function friendLine(f, opts) {
  const p = f.player;
  const name = p ? esc(p.name) : '떠난 플레이어';
  const color = p && SKINS[p.skin] ? SKINS[p.skin].swatch[2] : '';
  return `
    <li class="friend${opts.me ? ' is-me' : ''}">
      <span class="rank">${opts.rank ? opts.rank : '<svg aria-hidden="true"><use href="#i-person"/></svg>'}</span>
      <div>
        <span class="f-name"><i class="dot" data-c="${color}" aria-hidden="true"></i><span>${name}</span>${opts.me ? '<span class="me-chip">나</span>' : ''}</span>
        <span class="f-sub">${opts.sub}</span>
      </div>
      <div class="f-actions">${opts.actions || ''}</div>
    </li>${opts.after || ''}`;
}
// 친구에게 금화 보내기 (친구 줄 바로 아래에 열린다)
function giftForm(f) {
  const busy = friends.busy ? ' disabled' : '';
  const left = friends.sentToday === null ? null : Math.max(0, GIFT_DAY - friends.sentToday);
  const note = account.admin
    ? '운영진은 한도 없이 보낼 수 있고, 보내도 금화가 줄지 않습니다.'
    : `한 번에 ${GIFT_MIN}~${GIFT_MAX}개 · 하루 ${GIFT_DAY}개까지${left === null ? '' : ` · 오늘 ${fmt(left)}개 더 보낼 수 있습니다`} · 내 금화 ${fmt(profile.coins)}개`;
  return `
    <li class="gift-form">
      <label class="field-label" for="gift-amount">${esc(f.player.name)}에게 보낼 금화</label>
      <div class="field-row">
        <input id="gift-amount" class="input" inputmode="numeric" maxlength="7" autocomplete="off" value="${esc(friends.giftDraft)}">
        <button type="button" class="btn btn-brass" data-act="gift-send" data-id="${esc(f.id)}"${busy}>${friends.busy ? '보내는 중…' : '보내기'}</button>
        <button type="button" class="btn btn-ghost" data-act="gift-cancel"${busy}>취소</button>
      </div>
      <div class="gift-quick">${[10, 50, 100].map(n => `<button type="button" class="toggle" data-act="gift-preset" data-n="${n}" aria-pressed="${String(friends.giftDraft) === String(n)}">${n}개</button>`).join('')}</div>
      <p class="counter">${note}</p>
    </li>`;
}
function statLine(p) { return p ? `탈출 ${fmt(p.stats.clears)} · 완벽 ${fmt(p.stats.perfect)} · 방 ${fmt(p.stats.rooms)}` : '친구 기능을 껐습니다'; }
function renderFriends() {
  const body = $('friends-body');
  const busy = friends.busy ? ' disabled' : '';
  let html;
  if (!account.user) {
    html = `
      <div class="frame pad friends-intro">
        <p class="story">친구 코드를 주고받아 친구를 맺고, 서로의 탈출 기록을 순위로 보거나 금화를 보낼 수 있습니다. Google 계정으로 로그인하면 친구 기능이 바로 켜집니다.</p>
        ${friends.invite ? `<p class="admin-note">초대받은 친구 코드 <b class="mono">${esc(friends.invite)}</b> · 로그인하면 바로 신청할 수 있습니다.</p>` : ''}
        <div class="actions"><button type="button" class="btn btn-brass" data-act="login"${account.busy ? ' disabled' : ''}>Google 계정으로 로그인</button></div>
      </div>`;
  } else if (!fb || !account.loaded || friends.pub === undefined) {
    const msg = friends.error || (account.sync === 'wait' ? '계정에 연결하지 못했습니다. 연결되면 친구 정보를 불러옵니다.' : '친구 정보를 불러오는 중…');
    html = `<div class="frame pad friends-intro"><p class="story">${msg}</p>${friends.error ? '<div class="actions"><button type="button" class="btn btn-ghost" data-act="friends-refresh">새로 고침</button></div>' : ''}</div>`;
  } else if (!friends.pub && mine.ban) {
    html = `<div class="frame pad friends-intro"><p class="story">${esc(banText())}</p></div>`;
  } else if (!friends.pub && !profile.friendsOff && friends.busy) {
    html = '<div class="frame pad friends-intro"><p class="story">친구 기능을 켜는 중…</p></div>';
  } else if (!friends.pub) {
    if (!friends.nameDraft) friends.nameDraft = randomName();
    html = `
      <div class="frame pad friends-intro">
        <p class="story">${profile.friendsOff ? '친구 기능을 꺼 두었습니다. 다시 켜면 새 친구 코드가 생깁니다.' : '친구 코드를 주고받아 친구를 맺고, 서로의 탈출 기록을 순위로 보거나 금화를 보낼 수 있습니다.'}</p>
        ${friends.invite ? `<p class="admin-note">초대받은 친구 코드 <b class="mono">${esc(friends.invite)}</b> · 친구 기능을 켜면 바로 신청할 수 있습니다.</p>` : ''}
        <label class="field-label" for="friend-name">친구에게 보일 이름</label>
        <input id="friend-name" class="input" maxlength="12" autocomplete="off" spellcheck="false" value="${esc(friends.nameDraft)}">
        <p class="counter">한글 · 영문 · 숫자 2~12자 · 나중에 바꿀 수 있습니다</p>
        <p class="doc-meta">친구 기능을 켜면 이 이름과 친구 코드, 쓰고 있는 테마, 판 수 · 탈출 · 완벽 탈출 · 지나온 방 수를 친구 코드를 아는 플레이어가 볼 수 있습니다. 이메일, Google 이름과 사진, 금화는 보이지 않습니다. 언제든 끌 수 있습니다.</p>
        <div class="actions"><button type="button" class="btn btn-brass" data-act="friends-on"${busy}>${friends.busy ? '켜는 중…' : '친구 기능 켜기'}</button></div>
      </div>`;
  } else {
    const pub = friends.pub, list = friends.list || [];
    const me = { player: { ...pub, skin: profile.skin, stats: account.base ? account.base.stats : pub.stats } };
    const inbox = incoming(), sent = list.filter(f => f.status === 'pending' && f.mine);
    const mates = list.filter(f => f.status === 'accepted');
    const ranked = [...mates.filter(f => f.player), { ...me, me: true }].sort((a, b) =>
      b.player.stats.clears - a.player.stats.clears || b.player.stats.perfect - a.player.stats.perfect
      || b.player.stats.rooms - a.player.stats.rooms || a.player.name.localeCompare(b.player.name, 'ko'));
    const removeBtn = f => `<button type="button" class="btn btn-text btn-sm" data-act="friend-remove" data-id="${esc(f.id)}"${busy}>${friends.armed === f.id ? '정말 지울까요?' : '삭제'}</button>`;
    const giftBtn = f => (f.player && friends.giving !== f.id ? `<button type="button" class="btn btn-ghost btn-sm" data-act="gift-open" data-id="${esc(f.id)}"${busy}>금화 보내기</button>` : '') +
      (f.player ? `<button type="button" class="btn btn-ghost btn-sm" data-act="msg-open" data-id="${esc(f.id)}" aria-expanded="${msgs.writing === f.id}"${busy}>쪽지</button><button type="button" class="btn btn-text btn-sm" data-act="friend-compare" data-uid="${esc(f.uid)}" aria-expanded="${compare.uid === f.uid}"${busy}>비교</button>` : '');
    html = `
      <article class="frame me-card">
        <div class="me-top">
          <div><span class="f-sub">친구에게 보이는 이름</span><span class="me-name">${esc(pub.name)}</span></div>
          ${friends.renaming ? '' : `<button type="button" class="btn btn-text btn-sm" data-act="friend-rename-open"${busy}>이름 바꾸기</button>`}
        </div>
        ${friends.renaming ? `
        <div>
          <label class="field-label" for="friend-rename">새 이름 (한글 · 영문 · 숫자 2~12자)</label>
          <div class="field-row">
            <input id="friend-rename" class="input" maxlength="12" autocomplete="off" spellcheck="false" value="${esc(friends.renameDraft || pub.name)}">
            <button type="button" class="btn btn-brass" data-act="friend-rename-save"${busy}>저장</button>
            <button type="button" class="btn btn-ghost" data-act="friend-rename-cancel"${busy}>취소</button>
          </div>
        </div>` : ''}
        <div>
          <span class="f-sub">내 친구 코드</span>
          <div class="code-box">
            <span class="code-big">${esc(pub.code)}</span>
            <div class="code-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-act="copy-code">코드 복사</button>
              <button type="button" class="btn btn-ghost btn-sm" data-act="share-invite">초대 링크 보내기</button>
            </div>
          </div>
        </div>
      </article>
      <h3 class="section-label">친구 추가</h3>
      <div class="field-row">
        <input id="friend-code" class="input code" maxlength="7" placeholder="친구 코드 6자리" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="친구 코드" value="${esc(friends.codeDraft)}">
        <button type="button" class="btn btn-brass" data-act="friend-send"${busy}>친구 신청</button>
      </div>
      ${friends.error ? `<p class="list-note">${friends.error}</p>` : ''}
      ${inbox.length ? `
      <h3 class="section-label">받은 신청<span class="badge">${inbox.length}</span></h3>
      <ul class="friend-list">${inbox.map(f => friendLine(f, {
        sub: f.player ? `${esc(f.player.code)} · 나에게 친구 신청을 보냈습니다` : '친구 기능을 껐습니다',
        actions: `${f.player ? `<button type="button" class="btn btn-brass btn-sm" data-act="friend-accept" data-id="${esc(f.id)}"${busy}>수락</button>` : ''}<button type="button" class="btn btn-ghost btn-sm" data-act="friend-decline" data-id="${esc(f.id)}"${busy}>거절</button>`,
      })).join('')}</ul>` : ''}
      ${sent.length ? `
      <h3 class="section-label">보낸 신청</h3>
      <ul class="friend-list">${sent.map(f => friendLine(f, {
        sub: '상대가 수락하기를 기다리는 중',
        actions: `<button type="button" class="btn btn-text btn-sm" data-act="friend-decline" data-id="${esc(f.id)}"${busy}>취소</button>`,
      })).join('')}</ul>` : ''}
      <h3 class="section-label">친구 순위</h3>
      <ul class="friend-list">${ranked.map((f, k) => friendLine(f, {
        me: f.me, rank: k + 1, sub: statLine(f.player), actions: f.me ? '' : giftBtn(f) + removeBtn(f),
        after: f.me ? '' : (friends.giving === f.id ? giftForm(f) : '') + (msgs.writing === f.id ? msgForm(f) : '') + (compare.uid === f.uid ? compareHTML(f) : ''),
      })).join('')}${mates.filter(f => !f.player).map(f => friendLine(f, { sub: statLine(null), actions: removeBtn(f) })).join('')}</ul>
      <p class="list-note">${friends.loading ? '불러오는 중…' : mates.length ? '탈출 → 완벽 탈출 → 지나온 방 순서로 줄을 세웁니다. ‘비교’를 누르면 이번 시즌 기록을 나란히 봅니다.' : '아직 친구가 없습니다. 내 친구 코드나 초대 링크를 친구에게 보내 보세요.'}</p>
      ${msgBoxHTML()}
      ${friends.inbox.length ? `
      <h3 class="section-label">받은 금화</h3>
      <ul class="friend-list">${friends.inbox.map(g => `
        <li class="friend">
          <span class="rank"><svg aria-hidden="true"><use href="#i-coin"/></svg></span>
          <div><span class="f-name"><span>${friends.names.get(g.from) ? esc(friends.names.get(g.from)) : '떠난 플레이어'}</span></span><span class="f-sub">금화 ${fmt(g.amount)}개 · ${when(g.at)}</span></div>
          <div class="f-actions"></div>
        </li>`).join('')}</ul>` : ''}
      <div class="actions">
        <button type="button" class="btn btn-ghost" data-act="friends-refresh"${busy}>새로 고침</button>
        <button type="button" class="btn btn-text" data-act="friends-off"${busy}>${friends.armed === 'off' ? '한 번 더 누르면 친구 기능을 끕니다' : '친구 기능 끄기'}</button>
      </div>`;
  }
  body.innerHTML = html;
  // 테마 색 점은 style 속성 대신 스크립트로 칠한다
  body.querySelectorAll('.dot[data-c]').forEach(el => { if (el.dataset.c) el.style.background = el.dataset.c; });
}
// 친구 화면을 열 때: 아직 모르면 불러오고, 켜져 있으면 목록을 새로 받는다
function openFriends() {
  renderFriends();
  if (!account.user || !fb || !account.loaded) return;
  if (friends.pub === undefined) loadFriendsState(authGen);
  else if (friends.pub) { publishPub(); refreshFriends(); loadMsgs(); }
  claimGifts();
}
// 초대 링크(?friend=코드)로 들어오면 코드를 기억해 두고 주소에서는 지운다
function readInvite() {
  try {
    const params = new URLSearchParams(location.search);
    const code = cleanCode(params.get('friend'));
    if (!params.has('friend')) return;
    params.delete('friend');
    const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    if (CODE_RE.test(code)) { friends.invite = code; friends.codeDraft = code; }
  } catch (e) { /* 주소를 바꿀 수 없는 환경 */ }
}
