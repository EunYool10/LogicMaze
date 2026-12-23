'use strict';

/* ───────── 화면 ───────── */
function show(name, focus) {
  document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== 'screen-' + name; });
  state.screen = name;
  window.scrollTo(0, 0);
  if (focus !== false) {
    const target = document.querySelector('#screen-' + name + ' [data-focus]');
    if (target) target.focus({ preventScroll: true });
  }
}
function navigate(to) {
  if (to === 'menu') renderMenu();
  if (to === 'brief') renderBrief();
  if (to === 'shop') renderShop();
  if (to === 'credits') renderCredits();
  if (to === 'patch') renderPatch();
  if (to === 'feedback') renderFeedback();
  if (to === 'practice') renderPractice();
  if (to === 'notes') { notesArmed = 0; renderNotes(); }
  if (to === 'daily') renderDaily();
  if (to === 'friends') { friends.armed = ''; openFriends(); }
  if (to === 'admin') {
    if (!account.admin) { navigate('menu'); return; }
    openOps();
  }
  show(to);
  if (to === 'menu') retryAccount();   // 계정 기록을 못 불러온 상태면 메뉴로 올 때마다 다시 시도
}

function renderMenu() {
  $('menu-purse').innerHTML = walletHTML();
  renderFriendBadge();
  renderReplyBadge();
  $('admin-row').hidden = !account.admin;
  renderOpsBadge();
  renderDailySub();
  const s = profile.stats;
  $('menu-stats').innerHTML = s.runs
    ? [['탈출', s.clears + '회'], ['완벽 탈출', s.perfect + '회'], ['지나온 방', fmt(s.rooms) + '개']]
        .map(([k, v]) => `<div class="stat"><span class="stat-k">${k}</span><span class="stat-v">${v}</span></div>`).join('')
    : '<p class="stats-empty">아직 미궁에 들어간 기록이 없습니다.</p>';
  renderAccount();
}

const GOOGLE_G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';

function renderAccount() {
  const slot = $('account-slot');
  if (account.user) {
    slot.innerHTML = `
      <div class="menu-row">
        <span class="ico ico-avatar" aria-hidden="true">${account.user.photo ? '<img alt="" referrerpolicy="no-referrer">' : '<svg><use href="#i-person"/></svg>'}</span>
        <span class="row-text"><span class="row-label"></span><span class="row-sub"></span></span>
        <button type="button" class="btn btn-text btn-sm" data-act="logout"${account.busy ? ' disabled' : ''}>로그아웃</button>
      </div>`;
    if (account.user.photo) slot.querySelector('img').src = account.user.photo;
    slot.querySelector('.row-label').textContent = account.user.name;
    slot.querySelector('.row-sub').textContent = (account.admin ? '운영자 · 금화 무한 · ' : '') + (SYNC_TEXT[account.sync] || '');
    $('menu-who').textContent = account.user.name + ' 님';
  } else if (FIREBASE_CONFIG && !account.settled) {
    slot.innerHTML = `
      <div class="menu-row">
        <span class="ico ico-google">${GOOGLE_G}</span>
        <span class="row-text"><span class="row-label">계정 확인 중…</span><span class="row-sub">로그인 상태를 확인하고 있습니다</span></span>
      </div>`;
    $('menu-who').textContent = '계정 확인 중…';
  } else {
    slot.innerHTML = `
      <button type="button" class="menu-row" data-act="login"${account.busy ? ' disabled' : ''}>
        <span class="ico ico-google">${GOOGLE_G}</span>
        <span class="row-text">
          <span class="row-label">${account.busy ? '로그인하는 중…' : 'Google 계정으로 로그인'}</span>
          <span class="row-sub">${FIREBASE_CONFIG ? '금화와 기록을 계정에 보관합니다' : '준비 중 · 지금은 이 기기에 저장됩니다'}</span>
        </span>
        <svg class="chev" aria-hidden="true"><use href="#i-chev"/></svg>
      </button>`;
    $('menu-who').textContent = '손님으로 플레이 중';
  }
  $('consent').hidden = !!account.user || !FIREBASE_CONFIG;
}
