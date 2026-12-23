'use strict';

/* ───────── 패치노트 · 의견 보내기 ───────── */
function renderPatch() {
  $('patch-list').innerHTML = PATCH_NOTES.map(p => `
    <section class="doc-sec">
      <h3 class="patch-head"><span class="patch-v">v${p.v}</span><span class="patch-date">${p.date}</span></h3>
      <ul>${p.items.map(t => `<li>${t}</li>`).join('')}</ul>
    </section>`).join('');
}
function updateCount() { $('fb-count').textContent = $('fb-text').value.length; }
function renderFeedback() {
  const signed = !!account.user, banned = signed && !!mine.ban;
  $('feedback-form').hidden = !signed || banned;
  $('feedback-login').hidden = signed;
  $('feedback-ban').hidden = !banned;
  $('feedback-ban').textContent = banned ? banText() : '';
  $('feedback-back').hidden = !banned;
  updateCount();
  renderMine();
}
function deviceInfo() {
  return `${navigator.userAgent} · ${window.screen ? screen.width + 'x' + screen.height : ''}`.slice(0, 300);
}
const FEEDBACK_GAP = 60000;   // 의견은 1분에 한 번 (firestore.rules와 같은 간격)
let feedbackReadyAt = 0;
async function sendFeedback() {
  const text = $('fb-text').value.trim();
  if (text.length < 5) { toast('내용을 5자 이상 적어 주세요.'); return; }
  if (!account.user || !fb) { toast('의견을 보내려면 먼저 Google 계정으로 로그인해 주세요.'); renderFeedback(); return; }
  if (mine.ban) { toast(banText()); renderFeedback(); return; }
  const left = Math.ceil((feedbackReadyAt - Date.now()) / 1000);
  if (left > 0) { toast(`의견은 1분에 한 번 보낼 수 있습니다. ${left}초 뒤에 다시 보내 주세요.`); return; }
  const btn = document.querySelector('[data-act="send-feedback"]');
  btn.disabled = true;
  const { fsM, db } = fb, uid = account.user.uid;
  const data = { uid, category: $('fb-category').value, text: text.slice(0, 1000), version: APP_VERSION, device: deviceInfo() };
  let sentId = '';
  try {
    // 보낸 횟수 기록(feedbackMeta)과 의견을 한 번에 쓴다. 의견 번호는 '<uid>_<횟수>'라서 서버가 한 번에 하나만 받는다.
    await fsM.runTransaction(db, async tx => {
      const metaRef = fsM.doc(db, 'feedbackMeta', uid);
      const meta = await tx.get(metaRef);
      const count = ((meta.exists() && Number(meta.data().count)) || 0) + 1;
      sentId = uid + '_' + count;
      tx.set(fsM.doc(db, 'feedback', sentId), { ...data, createdAt: fsM.serverTimestamp() });
      tx.set(metaRef, { count, last: fsM.serverTimestamp() });
    });
    feedbackReadyAt = Date.now() + FEEDBACK_GAP;
    $('fb-text').value = '';
    updateCount();
    if (mine.list && account.user && account.user.uid === uid) {
      mine.list = [pickFeedback(sentId, { ...data, createdAt: Date.now() }), ...mine.list.filter(f => f.id !== sentId)];
      if (state.screen === 'feedback') renderMine();
    }
    toast('의견을 보냈습니다. 고맙습니다! 답변은 아래 ‘보낸 의견 · 답변’에 나옵니다.');
  } catch (e) {
    console.warn('의견을 보내지 못했습니다', e);
    toast(e && e.code === 'permission-denied'
      ? '의견은 1분에 한 번 보낼 수 있습니다. 잠시 후 다시 보내 주세요.'
      : '보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    btn.disabled = false;
  }
}

/* ───────── 보낸 의견 · 답변, 이용 제한 ─────────
   feedback/<uid>_<n>: 보낸 사람이 쓴 { uid, category, text, version, device, createdAt }에
   운영진이 { status: 'new' | 'doing' | 'done', reply, repliedAt, handledAt }를 더한다. bans/<uid>: { reason, at } */
const FB_CATS = { bug: '버그 신고', problem: '문제 오류', idea: '아이디어', delete: '계정 기록 삭제 요청', etc: '기타' };
// list: 내가 보낸 의견 (null = 아직 모름), ban: 이용 제한 { reason, at } 또는 null
const mine = { list: null, ban: null, loading: false, error: false };

function msOf(t) { return t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : 0; }
function when(ms) {
  if (!ms) return '방금';
  const d = new Date(ms), opt = { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' };
  if (d.getFullYear() !== new Date().getFullYear()) opt.year = 'numeric';
  return d.toLocaleString('ko-KR', opt);
}
function pickFeedback(id, x) {
  return {
    id, uid: String(x.uid || ''), category: FB_CATS[x.category] ? x.category : 'etc', text: String(x.text || ''),
    version: String(x.version || ''), device: String(x.device || ''), createdAt: msOf(x.createdAt),
    status: ['doing', 'done'].includes(x.status) ? x.status : 'new',
    reply: typeof x.reply === 'string' ? x.reply : '', repliedAt: msOf(x.repliedAt),
  };
}
function newestFirst(a, b) { return b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1); }
function banText() { return `운영진이 이 계정의 의견 보내기와 친구 기능을 막았습니다. 사유: ${mine.ban ? mine.ban.reason : ''}`; }
function resetMine() {
  Object.assign(mine, { list: null, ban: null, loading: false, error: false });
  renderReplyBadge();
}
// 계정 기록을 불러온 뒤 한 번: 내가 보낸 의견(답변 포함)과 이용 제한을 읽는다
async function loadMine(gen = authGen) {
  if (!account.user || !fb || mine.loading) return;
  const uid = account.user.uid, { fsM, db } = fb;
  mine.loading = true;
  try {
    const [ban, snap] = await Promise.all([
      // 이용 제한을 못 읽으면 막히지 않은 것으로 보여 준다 (막혔다면 보낼 때 서버가 거부한다)
      fsM.getDoc(fsM.doc(db, 'bans', uid)).catch(e => { console.warn('이용 제한을 확인하지 못했습니다', e); return null; }),
      fsM.getDocs(fsM.query(fsM.collection(db, 'feedback'), fsM.where('uid', '==', uid), fsM.limit(30))),
    ]);
    if (gen !== authGen) return;
    mine.ban = ban && ban.exists() ? { reason: String(ban.data().reason || ''), at: msOf(ban.data().at) } : null;
    mine.list = snap.docs.map(d => pickFeedback(d.id, d.data())).sort(newestFirst);
    mine.error = false;
  } catch (e) {
    if (gen !== authGen) return;
    console.warn('보낸 의견을 불러오지 못했습니다', e);
    mine.error = true;
  } finally {
    if (gen === authGen) mine.loading = false;
  }
  if (gen !== authGen) return;
  const fresh = unseenReplies();
  renderReplyBadge();
  if (state.screen === 'feedback') renderFeedback();
  else if (fresh) toast('운영진이 보낸 의견에 답변했습니다. 메뉴 아래 ‘의견 보내기’에서 볼 수 있습니다.');
  if (state.screen === 'friends') renderFriends();
}
// 새 답변 알림: 이 기기에서 마지막으로 본 답변 시각(seen.<uid>)보다 나중에 온 답변 수
function seenKey() { return LS_PREFIX + 'seen.' + account.user.uid; }
function readSeen() { try { return Number(localStorage.getItem(seenKey())) || 0; } catch (e) { return 0; } }
function unseenReplies() {
  if (!account.user || !mine.list) return 0;
  const seen = readSeen();
  return mine.list.filter(f => f.reply && f.repliedAt > seen).length;
}
function markRepliesSeen() {
  if (!account.user || !mine.list) return;
  const last = Math.max(0, ...mine.list.filter(f => f.reply).map(f => f.repliedAt));
  if (last > readSeen()) { try { localStorage.setItem(seenKey(), String(last)); } catch (e) { /* 저장소를 쓸 수 없는 환경 */ } }
  renderReplyBadge();
}
function renderReplyBadge() {
  const badge = $('reply-badge');
  if (!badge) return;
  const n = unseenReplies();
  badge.hidden = !n;
  badge.textContent = n || '';
  badge.setAttribute('aria-label', `새 답변 ${n}개`);
}
function myState(f) {
  if (f.status === 'done') return ['s-done', f.reply ? '답변 완료' : '처리 완료'];
  if (f.status === 'doing') return ['s-doing', '확인 중'];
  return ['s-new', '접수됨'];
}
function renderMine() {
  const box = $('feedback-mine'), list = $('mine-list');
  if (!account.user || (mine.list && !mine.list.length)) { box.hidden = true; return; }
  box.hidden = false;
  if (!mine.list) {
    list.innerHTML = mine.error
      ? '<p class="list-note">보낸 의견을 불러오지 못했습니다. <button type="button" class="inline-link" data-act="mine-refresh">다시 불러오기</button></p>'
      : '<p class="list-note">보낸 의견을 불러오는 중…</p>';
    return;
  }
  list.innerHTML = mine.list.map(f => {
    const [cls, label] = myState(f);
    return `
      <article class="mine-item">
        <div class="t-head"><span class="chip">${FB_CATS[f.category]}</span><span class="state ${cls}">${label}</span><span>${when(f.createdAt)}</span></div>
        <p class="t-text">${esc(f.text)}</p>
        ${f.reply ? `<div class="t-reply"><span class="t-reply-k">운영진 답변 · ${when(f.repliedAt)}</span><p>${esc(f.reply)}</p></div>` : ''}
      </article>`;
  }).join('');
  markRepliesSeen();
}
