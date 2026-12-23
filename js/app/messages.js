'use strict';

/* ───────── 쪽지: 친구에게 메시지 남기기 ─────────
   messages/<자동 id>: { from, to, text, at } — 서로 친구일 때만, 한 번에 1~100자. 받은 사람과 보낸 사람만 읽고 지울 수 있다.
   msgMeta/<uid>: { at, day, count } — 10초에 한 번, 하루 100개까지 (firestore.rules와 같은 한도)
   읽은 쪽지는 이 기기에 마지막으로 본 시각만 적어 둔다 (msgseen.<기록>) */
const MSG_MAX = 100, MSG_DAY = 100, MSG_KEEP = 50;
// firestore.rules와 같은 말 거르기 (욕설은 서버도 받지 않는다)
const MSG_BLOCK = /(시발|씨발|씨빨|ㅅㅂ|ㅆㅂ|병신|ㅂㅅ|ㅄ|개새끼|개새|좆|존나|ㅈㄴ|지랄|썅|느금마|니애미|fuck|shit|bitch)/i;
const msgs = { inbox: null, sent: null, writing: '', draft: '', busy: false, loadedAt: 0, error: '', showSent: false, armed: '' };

function msgSeenKey() { return LS_PREFIX + 'msgseen.' + slotName(); }
function msgSeen() { try { return Number(localStorage.getItem(msgSeenKey())) || 0; } catch (e) { return 0; } }
function markMsgsSeen() {
  const last = Math.max(0, ...(msgs.inbox || []).map(m => m.at));
  if (last > msgSeen()) { try { localStorage.setItem(msgSeenKey(), String(last)); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ } }
  renderFriendBadge();
}
function unreadMsgs() { const seen = msgSeen(); return (msgs.inbox || []).filter(m => m.at > seen).length; }
function resetMsgs() { Object.assign(msgs, { inbox: null, sent: null, writing: '', draft: '', busy: false, loadedAt: 0, error: '', showSent: false, armed: '' }); }
function cleanMsg(s) { return String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); }
function msgName(uid) { return friends.names.get(uid) || '떠난 플레이어'; }

// 받은 쪽지와 보낸 쪽지를 읽는다 (받은 쪽지는 최근 50개만 남기고 지운다)
function loadMsgs(gen = authGen) {
  if (!account.user || !fb || !account.loaded) return Promise.resolve();
  const uid = account.user.uid, { fsM, db } = fb;
  return singleFlight('msgs:' + uid, async () => {
    const col = fsM.collection(db, 'messages');
    const [inb, out] = await Promise.all([
      fsM.getDocs(fsM.query(col, fsM.where('to', '==', uid), fsM.limit(80))),
      fsM.getDocs(fsM.query(col, fsM.where('from', '==', uid), fsM.limit(80))),
    ]);
    if (gen !== authGen) return;
    const rows = s => s.docs.map(d => ({ id: d.id, from: String(d.data().from || ''), to: String(d.data().to || ''), text: String(d.data().text || ''), at: msOf(d.data().at) }))
      .sort((a, b) => b.at - a.at);
    const inbox = rows(inb), old = inbox.slice(MSG_KEEP);
    if (old.length) {
      const batch = fsM.writeBatch(db);
      old.forEach(m => batch.delete(fsM.doc(db, 'messages', m.id)));
      batch.commit().catch(e => console.warn('오래된 쪽지를 지우지 못했습니다', e));
    }
    msgs.inbox = inbox.slice(0, MSG_KEEP);
    msgs.sent = rows(out).slice(0, MSG_KEEP);
    const unknown = [...new Set([...msgs.inbox.map(m => m.from), ...msgs.sent.map(m => m.to)])].filter(u => u && !friends.names.has(u));
    await Promise.all(unknown.map(u => fsM.getDoc(pubRef(u)).then(s => { if (s.exists()) friends.names.set(u, String(s.data().name)); }).catch(() => {})));
    msgs.loadedAt = Date.now();
    msgs.error = '';
  }).catch(e => {
    if (gen === authGen) { console.warn('쪽지를 불러오지 못했습니다', e); msgs.error = '쪽지를 불러오지 못했습니다. 잠시 후 새로 고쳐 주세요.'; }
  }).finally(() => {
    if (gen !== authGen) return;
    renderFriendBadge();
    if (state.screen === 'friends') { renderFriends(); markMsgsSeen(); }
  });
}
// 메뉴로 올 때 2분이 지났으면 새 쪽지를 확인한다
function maybeLoadMsgs() {
  if (account.user && fb && account.loaded && friends.pub && Date.now() - msgs.loadedAt > 120000) loadMsgs();
}

function openMsg(id) {
  if (!friendsReady()) return;
  msgs.writing = msgs.writing === id ? '' : id;
  if (msgs.writing) friends.giving = '';
  renderFriends();
  if ($('msg-text')) $('msg-text').focus();
}
// 받은 쪽지에 답장: 보낸 사람이 친구 목록에 있으면 그 줄의 쪽지 칸을 연다
function replyMsg(fromUid) {
  const f = (friends.list || []).find(x => x.uid === fromUid && x.status === 'accepted' && x.player);
  if (!f) { toast('친구 목록에 없는 사람에게는 쪽지를 보낼 수 없습니다.'); return; }
  openMsg(f.id);
}
async function sendMsg(id) {
  if (msgs.busy || !friendsReady()) return;
  const f = (friends.list || []).find(x => x.id === id && x.status === 'accepted' && x.player);
  if (!f) return;
  if (mine.ban) { toast(banText()); return; }
  const text = cleanMsg($('msg-text') ? $('msg-text').value : msgs.draft);
  if (!text) { toast('쪽지 내용을 적어 주세요.'); return; }
  if (text.length > MSG_MAX) { toast(`쪽지는 ${MSG_MAX}자까지 쓸 수 있습니다.`); return; }
  if (MSG_BLOCK.test(text.replace(/\s/g, ''))) { toast('욕설이나 남을 불쾌하게 하는 말은 보낼 수 없습니다.'); return; }
  msgs.busy = true;
  renderFriends();
  const gen = authGen, uid = account.user.uid, { fsM, db } = fb;
  try {
    const metaRef = fsM.doc(db, 'msgMeta', uid), meta = await fsM.getDoc(metaRef);
    const day = giftDay(), m = meta.exists() ? meta.data() : null;
    const count = m && m.day === day ? (Number(m.count) || 0) + 1 : 1;
    if (count > MSG_DAY) { toast(`쪽지는 하루 ${MSG_DAY}개까지 보낼 수 있습니다.`); return; }
    if (m && msOf(m.at) && Date.now() - msOf(m.at) < 10000) { toast('쪽지는 10초에 한 번 보낼 수 있습니다. 잠시 뒤에 다시 보내 주세요.'); return; }
    const batch = fsM.writeBatch(db);
    batch.set(fsM.doc(fsM.collection(db, 'messages')), { from: uid, to: f.uid, text, at: fsM.serverTimestamp() });
    batch.set(metaRef, { at: fsM.serverTimestamp(), day, count });
    await batch.commit();
    if (gen !== authGen) return;
    msgs.writing = '';
    msgs.draft = '';
    toast(`${f.player.name}에게 쪽지를 보냈습니다.`);
    msgs.loadedAt = 0;
    loadMsgs(gen);
  } catch (e) {
    console.warn('쪽지를 보내지 못했습니다', e);
    if (gen === authGen) {
      toast(e && e.code === 'permission-denied'
        ? '쪽지를 보내지 못했습니다. 서로 친구인지 확인하고, 10초 뒤에 다시 보내 주세요.'
        : '쪽지를 보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  } finally {
    msgs.busy = false;
    if (state.screen === 'friends') renderFriends();
  }
}
async function deleteMsg(id) {
  if (msgs.busy || !account.user || !fb) return;
  if (msgs.armed !== id) {
    msgs.armed = id;
    renderFriends();
    setTimeout(() => { if (msgs.armed === id) { msgs.armed = ''; if (state.screen === 'friends') renderFriends(); } }, 3000);
    return;
  }
  msgs.armed = '';
  msgs.busy = true;
  renderFriends();
  try {
    await fb.fsM.deleteDoc(fb.fsM.doc(fb.db, 'messages', id));
    msgs.inbox = (msgs.inbox || []).filter(m => m.id !== id);
    msgs.sent = (msgs.sent || []).filter(m => m.id !== id);
    toast('쪽지를 지웠습니다.');
  } catch (e) {
    console.warn('쪽지를 지우지 못했습니다', e);
    toast('쪽지를 지우지 못했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    msgs.busy = false;
    renderFriendBadge();
    if (state.screen === 'friends') renderFriends();
  }
}
// 받은 쪽지 신고: 의견 보내기 화면에 내용을 채워 연다
function reportMsg(id) {
  const m = (msgs.inbox || []).find(x => x.id === id);
  if (!m) return;
  navigate('feedback');
  if ($('fb-category')) $('fb-category').value = 'etc';
  if ($('fb-text')) {
    $('fb-text').value = `[쪽지 신고] 보낸 사람: ${msgName(m.from)} (${m.from.slice(0, 8)})\n받은 시각: ${new Date(m.at).toLocaleString('ko-KR')}\n내용: ${m.text}\n\n신고하는 까닭: `;
    updateCount();
    $('fb-text').focus();
  }
}

function msgForm(f) {
  const busy = msgs.busy ? ' disabled' : '';
  return `
    <li class="gift-form msg-form">
      <label class="field-label" for="msg-text">${esc(f.player.name)}에게 남길 쪽지</label>
      <div class="field-row">
        <input id="msg-text" class="input" maxlength="${MSG_MAX}" autocomplete="off" value="${esc(msgs.draft)}" placeholder="오늘의 미궁 같이 풀자!">
        <button type="button" class="btn btn-brass" data-act="msg-send" data-id="${esc(f.id)}"${busy}>${msgs.busy ? '보내는 중…' : '보내기'}</button>
        <button type="button" class="btn btn-ghost" data-act="msg-cancel"${busy}>취소</button>
      </div>
      <p class="counter"><span id="msg-count">${cleanMsg(msgs.draft).length}</span> / ${MSG_MAX}자 · 10초에 한 번, 하루 ${MSG_DAY}개까지 · 받은 친구와 나, 운영진만 볼 수 있습니다</p>
    </li>`;
}
function msgItem(m, sent) {
  const busy = msgs.busy ? ' disabled' : '';
  const who = sent ? `${esc(msgName(m.to))}에게` : esc(msgName(m.from));
  const fresh = !sent && m.at > msgSeen() ? '<span class="state s-new">새 쪽지</span>' : '';
  return `
    <li class="msg${sent ? ' is-sent' : ''}">
      <div class="msg-head"><b>${who}</b>${fresh}<span class="f-sub">${when(m.at)}</span></div>
      <p class="msg-text">${esc(m.text)}</p>
      <div class="f-actions">
        ${sent ? '' : `<button type="button" class="btn btn-text btn-sm" data-act="msg-reply" data-uid="${esc(m.from)}"${busy}>답장</button><button type="button" class="btn btn-text btn-sm" data-act="msg-report" data-id="${esc(m.id)}"${busy}>신고</button>`}
        <button type="button" class="btn btn-text btn-sm" data-act="msg-del" data-id="${esc(m.id)}"${busy}>${msgs.armed === m.id ? '정말 지울까요?' : '지우기'}</button>
      </div>
    </li>`;
}
function msgBoxHTML() {
  const inbox = msgs.inbox, sent = msgs.sent || [];
  if (inbox === null) return `<h3 class="section-label">쪽지함</h3><p class="list-note">${msgs.error ? esc(msgs.error) : '쪽지를 불러오는 중…'}</p>`;
  const unread = unreadMsgs();
  return `
    <h3 class="section-label">쪽지함${unread ? `<span class="badge">${unread}</span>` : ''}</h3>
    ${inbox.length ? `<ul class="msg-list">${inbox.map(m => msgItem(m, false)).join('')}</ul>` : '<p class="list-note">받은 쪽지가 없습니다. 친구 줄의 ‘쪽지’를 눌러 먼저 남겨 보세요.</p>'}
    ${sent.length ? `<button type="button" class="btn btn-text btn-sm" data-act="msg-sent-toggle" aria-expanded="${msgs.showSent}">${msgs.showSent ? '보낸 쪽지 접기' : `보낸 쪽지 ${sent.length}개 보기`}</button>
      ${msgs.showSent ? `<ul class="msg-list">${sent.map(m => msgItem(m, true)).join('')}</ul>` : ''}` : ''}`;
}
