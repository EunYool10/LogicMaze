'use strict';

/* ───────── 앱으로 설치 ───────── */
let installPrompt = null;
function isStandalone() { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; }
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function updateInstall() { $('btn-install').hidden = isStandalone() || !(installPrompt || isIOS()); }
async function installApp() {
  if (installPrompt) {
    const p = installPrompt;
    installPrompt = null;
    p.prompt();
    await p.userChoice.catch(() => null);
    updateInstall();
  } else if (isIOS()) {
    toast('브라우저의 공유 버튼을 누른 뒤 ‘홈 화면에 추가’를 고르면 설치됩니다.');
  }
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; updateInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; updateInstall(); toast('앱으로 설치했습니다. 홈 화면에서 바로 열 수 있습니다.'); });

/* ───────── 이벤트 ───────── */
document.addEventListener('click', e => {
  const go = e.target.closest('[data-go]');
  if (go && !go.disabled) { navigate(go.dataset.go); return; }
  const act = e.target.closest('[data-act]');
  if (!act || act.disabled) return;
  switch (act.dataset.act) {
    case 'login': login(); break;
    case 'logout': logout(); break;
    case 'enter': enterMaze(); break;
    case 'brief-maze': openBrief('maze'); break;
    case 'mode-endless': openBrief('endless'); break;
    case 'mode-enter': enterChallenge(act.dataset.mode, act); break;
    case 'similar-run': startSimilar(state.lastMissed, 'practice'); break;
    case 'practice-lv': practiceLv = Number(act.dataset.lv) || 0; renderPractice(); break;
    case 'notes-similar': notesSimilar(); break;
    case 'note-similar': notesSimilar(act.dataset.key); break;
    case 'notes-reset': Object.assign(notesF, { kind: '', unit: '', lv: '', err: '', period: '', sort: 'new' }); notesKind = ''; renderNotes(); break;
    case 'ranks-open': openRanks(act.dataset.board); break;
    case 'ranks-tab': ranks.tab = act.dataset.tab; ranks.prev = false; renderRanks(); loadRanks(); break;
    case 'ranks-prev': ranks.prev = act.dataset.prev === '1'; renderRanks(); loadRanks(); break;
    case 'ranks-refresh': loadRanks(true); break;
    case 'report-print': printReport(); break;
    case 'friend-compare': openCompare(act.dataset.uid); break;
    case 'msg-open': openMsg(act.dataset.id); break;
    case 'msg-cancel': msgs.writing = ''; renderFriends(); break;
    case 'msg-send': sendMsg(act.dataset.id); break;
    case 'msg-del': deleteMsg(act.dataset.id); break;
    case 'msg-reply': replyMsg(act.dataset.uid); break;
    case 'msg-report': reportMsg(act.dataset.id); break;
    case 'msg-sent-toggle': msgs.showSent = !msgs.showSent; renderFriends(); break;
    case 'ops-q-refresh': loadQstats(); break;
    case 'extra-down': state.extra = Math.max(0, state.extra - 1); renderBrief(); break;
    case 'extra-up': state.extra = Math.min(state.extra + 1, profile.items.key, MAX_EXTRA_KEYS); renderBrief(); break;
    case 'take': toggleTake(act.dataset.id); break;
    case 'send-feedback': sendFeedback(); break;
    case 'install': installApp(); break;
    case 'lens': useLens(); break;
    case 'abandon': onAbandon(); break;
    case 'buy': buy(act.dataset.id); break;
    case 'equip': equip(act.dataset.id); break;
    case 'practice': startPractice(act.dataset.kind, act.dataset.lv); break;
    case 'hint': $('hint').hidden = false; act.disabled = true; break;
    case 'clear-notes': clearNotes(); break;
    case 'notes-filter': notesKind = act.dataset.kind || ''; renderNotes(); break;
    case 'review': startReview(act.dataset.key); break;
    case 'daily-enter': enterDaily(); break;
    case 'daily-share': shareDaily(Number(act.dataset.day)); break;
    case 'friends-on': enableFriends(); break;
    case 'friend-send': sendRequest(); break;
    case 'friend-accept': friendAct('accept', act.dataset.id); break;
    case 'friend-decline': friendAct('remove', act.dataset.id); break;
    case 'friend-remove': if (armFriend(act.dataset.id)) friendAct('remove', act.dataset.id); break;
    case 'friend-rename-open': friends.renaming = true; friends.renameDraft = ''; renderFriends(); $('friend-rename').focus(); break;
    case 'friend-rename-cancel': friends.renaming = false; renderFriends(); break;
    case 'friend-rename-save': renameMe(); break;
    case 'copy-code': copyText(friends.pub.code, '친구 코드를 복사했습니다.'); break;
    case 'share-invite': shareInvite(); break;
    case 'friends-refresh': if (friends.pub === undefined) loadFriendsState(authGen); else refreshFriends(); break;
    case 'friends-off': if (armFriend('off')) disableFriends(); break;
    case 'mine-refresh': mine.error = false; loadMine(); renderMine(); break;
    case 'ops-tab': opsTab(act.dataset.tab); break;
    case 'ops-filter': ops.inbox.filter = act.dataset.f; renderOps(); break;
    case 'ops-refresh': loadInbox(); break;
    case 'ops-more': loadInbox(true); break;
    case 'ops-users-more': loadUsers(true); break;
    case 'ops-users-refresh': loadUsers(); break;
    case 'ops-reply': handleTicket(act.dataset.id, 'done', true); break;
    case 'ops-status': handleTicket(act.dataset.id, act.dataset.s, false); break;
    case 'ops-del': if (opsArm('del:' + act.dataset.id)) deleteTicket(act.dataset.id); break;
    case 'ops-user': openUser(act.dataset.uid); break;
    case 'ops-back': closeUser(); break;
    case 'ops-reload': if (ops.detail) { ops.detail.error = ''; loadDetail(); } break;
    case 'ops-search': searchUser(); break;
    case 'ops-search-clear': ops.users.found = null; ops.users.q = ''; renderOps(); break;
    case 'ops-copy': if (ops.detail) copyText(ops.detail.uid, 'uid를 복사했습니다.'); break;
    case 'ops-edit': startEdit(); break;
    case 'ops-edit-cancel': if (ops.detail) { ops.detail.editing = false; renderOps(); } break;
    case 'ops-edit-save': saveEdit(); break;
    case 'ops-skin': toggleDraftSkin(act.dataset.id); break;
    case 'ops-ban': banUser(); break;
    case 'ops-unban': unbanUser(); break;
    case 'ops-unpub': if (opsArm('unpub')) unpublishUser(); break;
    case 'ops-reset': if (opsArm('reset')) resetUser(); break;
    case 'ops-wipe': if (opsArm('wipe')) wipeUser(); break;
    case 'ops-give': giveCoins(); break;
    case 'gift-open': openGift(act.dataset.id); break;
    case 'gift-cancel': friends.giving = ''; renderFriends(); break;
    case 'gift-preset': friends.giftDraft = act.dataset.n; renderFriends(); break;
    case 'gift-send': sendGift(act.dataset.id); break;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'ops-cat') { ops.inbox.cat = e.target.value; renderOps(); }
  else if (e.target.dataset && e.target.dataset.nf) setNoteFilter(e.target.dataset.nf, e.target.value);
});

// 친구 화면의 입력칸: 다시 그려도 쓰던 내용이 남게 기억하고, Enter로 보낸다
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'friend-code') {
    const v = cleanCode(el.value);
    if (el.value !== v) el.value = v;
    friends.codeDraft = v;
  } else if (el.id === 'friend-name') friends.nameDraft = el.value;
  else if (el.id === 'friend-rename') friends.renameDraft = el.value;
  // 운영자 화면의 입력칸도 다시 그려도 남게 기억한다
  else if (el.dataset && el.dataset.draft) ops.inbox.drafts[el.dataset.draft] = el.value;
  else if (el.id === 'ops-search') ops.users.q = el.value;
  else if (el.id === 'ops-ban-reason' && ops.detail) ops.detail.banDraft = el.value;
  else if (el.id === 'ops-give' && ops.detail) ops.detail.giveDraft = el.value;
  else if (el.id === 'gift-amount') friends.giftDraft = el.value;
  else if (el.id === 'msg-text') { msgs.draft = el.value; if ($('msg-count')) $('msg-count').textContent = cleanMsg(el.value).length; }
  else if (el.dataset && el.dataset.field && ops.detail && ops.detail.draft) ops.detail.draft[el.dataset.field] = el.value;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) {
    if (e.target.id === 'friend-code') { e.preventDefault(); sendRequest(); }
    else if (e.target.id === 'friend-name') { e.preventDefault(); enableFriends(); }
    else if (e.target.id === 'friend-rename') { e.preventDefault(); renameMe(); }
    else if (e.target.id === 'ops-search') { e.preventDefault(); searchUser(); }
    else if (e.target.id === 'ops-give') { e.preventDefault(); giveCoins(); }
    else if (e.target.id === 'gift-amount') { e.preventDefault(); sendGift(friends.giving); }
    else if (e.target.id === 'msg-text') { e.preventDefault(); sendMsg(msgs.writing); }
    return;
  }
  // 방에서 1 · 2 · 3으로 보기 고르기
  if (state.screen !== 'game' || !state.run || e.altKey || e.ctrlKey || e.metaKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
  const k = ['1', '2', '3', '4'].indexOf(e.key);
  const entry = k >= 0 ? state.run.buttons[k] : null;
  if (entry && !entry.b.disabled) { e.preventDefault(); entry.b.click(); }
});

// 계정 저장: 다시 연결되면 불러오기를 재시도하고, 창을 닫거나 숨길 때는 기다리던 저장을 바로 보낸다
window.addEventListener('online', retryAccount);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { flushSave(); pushLearn(); } });
window.addEventListener('pagehide', () => { flushSave(); pushLearn(); });

// 예상하지 못한 오류: 콘솔에 남기고, 화면에는 짧게 알린다 (확장 프로그램 등 다른 곳에서 난 오류는 넘어간다)
let lastCrashToast = 0;
function onCrash(err, source) {
  const where = String(source || (err && err.stack) || '');
  if (where && !where.includes(location.host) && !where.includes('/js/')) return;
  console.error('예상하지 못한 오류', err);
  if (Date.now() - lastCrashToast < 15000) return;
  lastCrashToast = Date.now();
  toast('문제가 생겼습니다. 같은 일이 되풀이되면 새로고침한 뒤 ‘의견 보내기’로 알려 주세요.');
}
window.addEventListener('error', e => { if (e && e.error) onCrash(e.error, e.filename); });
window.addEventListener('unhandledrejection', e => {
  const r = e && e.reason;
  if (r && /^(auth|firestore)\//.test(String(r.code || ''))) return;   // 서버 쪽 실패는 각 기능이 따로 알린다
  onCrash(r, r && r.stack);
});

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => drawMaze(false), 200);
});

function init() {
  readInvite();
  profile = readLocal('guest');
  applySkin();
  $('app-version').textContent = 'v' + APP_VERSION;
  $('fb-text').addEventListener('input', updateCount);
  renderMenu();
  show('menu', false);
  updateInstall();
  initAuth();
  // 앱 설치용 서비스 워커 (https에서만; 쓸 수 없는 환경이면 조용히 넘어간다)
  // (샌드박스 iframe 같은 곳에서는 navigator.serviceWorker를 읽기만 해도 오류가 나므로 try로 감싼다)
  try {
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').then(reg => {
        let applyAfterControllerChange = false;
        const showUpdate = version => {
          if (!version || document.getElementById('app-update-notice')) return;
          const bar = document.createElement('aside');
          bar.id = 'app-update-notice';
          bar.setAttribute('role', 'status');
          bar.style.cssText = 'position:fixed;z-index:2147483647;inset:auto 16px 16px;margin:auto;max-width:560px;padding:14px 16px;border:1px solid #a7f3d0;border-radius:14px;background:#10241c;color:#f0fff8;box-shadow:0 12px 40px #0008;display:flex;align-items:center;gap:12px;font:14px/1.5 system-ui,sans-serif';
          const text = document.createElement('span'); text.textContent = `논리 미궁 새 버전 v${version}이 준비됐어요.`; text.style.flex = '1';
          const update = document.createElement('button'); update.type = 'button'; update.textContent = '지금 업데이트';
          update.style.cssText = 'border:0;border-radius:9px;padding:9px 13px;background:#a7f3d0;color:#10241c;font-weight:700;cursor:pointer;white-space:nowrap';
          update.addEventListener('click', () => { if (reg.waiting) { applyAfterControllerChange = true; reg.waiting.postMessage('SKIP_WAITING'); } else location.reload(); });
          const later = document.createElement('button'); later.type = 'button'; later.textContent = '나중에'; later.style.cssText = 'border:0;background:transparent;color:inherit;cursor:pointer;white-space:nowrap';
          later.addEventListener('click', () => bar.remove()); bar.append(text, update, later); document.body.append(bar);
        };
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (worker) worker.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdate(APP_VERSION); });
        });
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate(APP_VERSION);
        let reloading = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (applyAfterControllerChange && !reloading) { reloading = true; location.reload(); }
        });
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
        let checking = false;
        const checkVersion = async () => {
          if (checking || document.visibilityState === 'hidden') return; checking = true;
          try {
            const url = new URL('./index.html', location.href); url.searchParams.set('_update_check', String(Date.now()));
            const response = await fetch(url, { cache: 'no-store' }); if (!response.ok) return;
            const html = await response.text();
            const match = html.match(/const PATCH_NOTES = \[\s*\{\s*v:\s*['"]([^'"]+)['"]/);
            if (match && match[1] !== APP_VERSION) showUpdate(match[1]);
          } catch { /* 다음 확인 때 다시 시도 */ } finally { checking = false; }
        };
        window.setInterval(checkVersion, 30 * 60_000);
        window.addEventListener('load', checkVersion, { once: true });
      }).catch(() => {});
    }
  } catch (e) { /* 등록할 수 없는 환경 */ }
}
init();
