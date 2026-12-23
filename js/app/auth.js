'use strict';

/* ───────── 구글 로그인 ───────── */
async function loadFirebase() {
  if (fb) return fb;
  if (!FIREBASE_CONFIG) throw Object.assign(new Error('not configured'), { code: 'app/not-configured' });
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const [appM, authM, fsM] = await Promise.all([
    import(`${base}/firebase-app.js`), import(`${base}/firebase-auth.js`), import(`${base}/firebase-firestore.js`),
  ]);
  const app = appM.initializeApp(FIREBASE_CONFIG);
  fb = { auth: authM.getAuth(app), db: fsM.getFirestore(app), authM, fsM };
  return fb;
}
function settleAuth() {
  if (account.settled) return;
  account.settled = true;
  renderAccount();
  if (friends.invite && state.screen === 'menu' && !state.run) navigate('friends');
}
async function initAuth() {
  if (!FIREBASE_CONFIG) { settleAuth(); return; }
  setTimeout(settleAuth, 6000);   // 로그인 서버가 응답하지 않아도 게임은 시작할 수 있게
  try {
    const f = await loadFirebase();
    f.authM.getRedirectResult(f.auth).catch(handleAuthError);
    f.authM.onAuthStateChanged(f.auth, onUser);
  } catch (e) {
    console.warn('로그인 모듈을 불러오지 못했습니다', e);
    settleAuth();
  }
}
// 기록이 바뀌면 지금 보고 있는 화면도 다시 그린다
function afterProfileChange() {
  applySkin();
  if (state.screen === 'shop') renderShop();
  else if (state.screen === 'brief') renderBrief();
  else if (state.screen === 'feedback') renderFeedback();
  else if (state.screen === 'friends') renderFriends();
  else if (state.screen === 'notes') renderNotes();
  else if (state.screen === 'admin') { if (account.admin) renderOps(); else navigate('menu'); }
  else renderScreen(state.screen);
  renderMenu();
}
async function onUser(user) {
  if (state.run) { pendingAuth = { user }; return; }   // 도전 중에는 기록을 바꾸지 않고, 끝나면 반영
  const gen = ++authGen;
  clearTimeout(saveTimer);
  saveTimer = null;
  saving = null;   // 이전 계정의 저장이 끝나지 않았어도 기다리지 않는다 (끝나면 gen으로 걸러진다)
  account.loaded = false;
  account.admin = false;
  account.rejected = false;
  account.sent = null;
  resetFriends();
  resetMine();
  resetOps();
  resetLearnSync();
  ranks.list = null;
  ranks.board = '';
  if (!user) {
    account.user = null;
    account.base = null;
    account.sync = 'local';
    profile = readLocal('guest');
    afterProfileChange();
    settleAuth();
    return;
  }
  const uid = user.uid;
  account.user = { uid, name: user.displayName || '플레이어', photo: user.photoURL || '' };
  account.sync = 'loading';
  // 계정 기록을 받기 전까지는 이 기기에 남은 이 계정의 기록(없으면 손님 기록)을 보여 준다.
  // 지난번에 올리지 못한 것과 그동안 바뀌는 것은 base와의 차이로 기억했다가, 계정 기록을 받으면 그 위에 얹는다.
  // (그래서 새 기기에서 로그인해도 그 기기의 손님 기록이 계정 기록을 덮어쓰지 않는다)
  const local = hasLocal('u.' + uid) ? readLocal('u.' + uid) : null;
  const mark = local ? readMark(uid) : null;
  profile = local || readLocal('guest');
  account.base = mark ? mark.base : sanitize(profile);
  account.sent = mark ? mark.sent : null;
  afterProfileChange();
  const admin = !!user.emailVerified && await isAdminEmail(user.email);   // 확인된 구글 이메일만
  if (gen !== authGen) return;
  account.admin = admin;
  await loadAccount(gen);
  if (gen === authGen) settleAuth();
}
// 계정 기록을 불러온다. 이 기기에서 아직 올리지 못한 것이 있으면 받은 기록 위에 얹어 올리고,
// adopt면 그것을 버리고 계정 기록을 그대로 따른다. 실패하면 이 기기에 저장하며 기다렸다가 다시 시도한다.
async function loadAccount(gen, adopt) {
  if (!account.user || account.loadingGen === gen) return;
  const uid = account.user.uid;
  account.loadingGen = gen;
  account.loaded = false;
  account.sync = 'loading';
  renderAccount();
  try {
    const ref = fb.fsM.doc(fb.db, 'users', uid);
    const snap = await fb.fsM.getDoc(ref);
    if (gen !== authGen) return;
    if (snap.exists()) {
      const cloud = sanitize(snap.data());
      // 이 기기에서 바뀐 것을 어디서부터 잴지 정한다: 보내던 기록(sent)이 계정에 이미 들어가 있으면 거기서부터,
      // 보낸 적이 없거나 들어가지 않았으면(계정 기록이 base 그대로) base부터. 같은 변화를 두 번 더하지 않기 위해서다.
      // 다른 기기에서도 바뀌어 어느 쪽인지 알 수 없으면 계정 기록을 따른다.
      const from = adopt ? null
        : account.sent && sameProfile(cloud, account.sent) ? account.sent
        : !account.sent || sameProfile(cloud, account.base) ? account.base : null;
      const merged = from && !sameProfile(profile, from) ? rebase(profile, from, cloud) : null;
      // 이 기기에서 쓰던 기록보다 운영진이 고친 횟수(rev)가 늘었으면 알린다
      if (hasLocal('u.' + uid) && account.base && cloud.rev > account.base.rev) {
        toast(cloud.gift > account.base.gift ? `운영진이 금화 ${fmt(cloud.gift - account.base.gift)}개를 보냈습니다!` : '운영진이 계정 기록을 고쳐서, 고친 기록을 불러왔습니다.');
      }
      else if (!merged && !sameProfile(profile, from || cloud)) toast('계정에 저장된 기록과 맞지 않는 변경이 있어 계정 기록을 불러왔습니다.');
      // profile은 게임이 그 자리에서 고치므로 base와 같은 객체를 쓰면 안 된다 (고친 것이 base에도 들어가 '바뀐 것 없음'이 된다)
      profile = merged || sanitize(cloud);
      account.base = cloud;
    } else {
      await createAccount(ref, gen);
      if (gen !== authGen) return;
    }
    account.sent = null;
    account.loaded = true;
    account.sync = 'saved';
  } catch (e) {
    if (gen !== authGen) return;
    console.warn('계정 기록을 불러오지 못했습니다', e);
    account.sync = 'wait';
  } finally {
    if (account.loadingGen === gen) account.loadingGen = 0;
  }
  if (gen !== authGen) return;
  writeLocal('u.' + uid, profile);
  markSync();
  afterProfileChange();
  if (account.loaded && isDirty()) await saveCloud();
  if (account.loaded && friends.pub === undefined && gen === authGen) loadFriendsState(gen);
  if (account.loaded && mine.list === null && gen === authGen) loadMine(gen);
  if (account.loaded && gen === authGen) claimGifts(gen);
  if (account.loaded && gen === authGen && !learnSync.loaded) loadLearnCloud(gen);
  if (account.loaded && account.admin && ops.inbox.list === null && gen === authGen) loadInbox();
}
// 처음 로그인: 이 기기의 기록(손님 기록)을 계정으로 옮긴다.
// 게임 기록과 맞지 않아 서버가 거부하면 옮기지 않고 새 기록으로 시작한다 (손님 기록은 그대로 둔다).
async function createAccount(ref, gen) {
  const moved = sanitize(profile);
  try {
    await fb.fsM.setDoc(ref, { ...moved, updatedAt: fb.fsM.serverTimestamp() });
  } catch (e) {
    if (!e || e.code !== 'permission-denied') throw e;
    const fresh = defaultProfile();
    await fb.fsM.setDoc(ref, { ...fresh, updatedAt: fb.fsM.serverTimestamp() });
    if (gen !== authGen) return;
    profile = defaultProfile();
    account.base = fresh;
    toast('이 기기의 기록이 게임 기록과 맞지 않아 계정으로 옮기지 않고 새로 시작합니다.');
    return;
  }
  writeLocal('guest', defaultProfile());
  if (gen !== authGen) {
    if (!account.user) { profile = readLocal('guest'); afterProfileChange(); }
    return;
  }
  account.base = moved;
  if (moved.coins || moved.stats.runs) toast('이 기기의 손님 기록을 계정으로 옮겼습니다.');
}
// 다시 연결되거나 메뉴로 올 때: 못 불러온 계정 기록은 다시 불러오고, 실패한 저장은 다시 보낸다
function retryAccount() {
  if (!account.user || !fb) return;
  if (account.loaded) { if (account.sync === 'error' && !saving) saveCloud(); }
  else if (!state.run && account.loadingGen !== authGen) loadAccount(authGen);
}
function login() {
  if (!FIREBASE_CONFIG) {
    toast('구글 로그인은 연결을 준비하고 있습니다. 지금은 기록이 이 기기에 저장됩니다.');
    return;
  }
  if (account.busy) return;
  if (!fb) {
    toast('로그인을 준비하는 중입니다. 잠시 후 다시 눌러 주세요.');
    loadFirebase().catch(handleAuthError);
    return;
  }
  account.busy = true;
  const provider = new fb.authM.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  // 팝업은 누른 그 순간에 열어야 브라우저(특히 Safari)가 막지 않는다
  fb.authM.signInWithPopup(fb.auth, provider)
    .catch(e => {
      if (e && (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment')) {
        return fb.authM.signInWithRedirect(fb.auth, provider);
      }
      throw e;
    })
    .catch(handleAuthError)
    .finally(() => { account.busy = false; renderAccount(); });
  renderAccount();
}
function handleAuthError(e) {
  const code = (e && e.code) || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
  const known = {
    'auth/operation-not-allowed': '구글 로그인이 아직 켜져 있지 않습니다. 잠시 후 다시 시도해 주세요.',
    'auth/configuration-not-found': '구글 로그인이 아직 켜져 있지 않습니다. 잠시 후 다시 시도해 주세요.',
    'auth/unauthorized-domain': '이 주소에서는 로그인할 수 없습니다. 게임 공식 주소에서 이용해 주세요.',
    'auth/network-request-failed': '네트워크 연결을 확인한 뒤 다시 시도해 주세요.',
  };
  toast(known[code] || (code.startsWith('auth/')
    ? `로그인하지 못했습니다 (${code.slice(5)}).`
    : '이 환경에서는 로그인을 쓸 수 없습니다. 게임 공식 주소에서 이용해 주세요.'));
}
async function logout() {
  if (!fb || account.busy) return;
  account.busy = true;
  renderAccount();
  try {
    // 기다리던 저장을 먼저 계정에 보낸다. 연결이 끊겨 끝나지 않으면 3초만 기다린다
    // (남은 것은 이 기기에 표시해 두었다가 다음에 로그인할 때 올린다).
    await Promise.race([flushSave(), new Promise(r => setTimeout(r, 3000))]);
    await fb.authM.signOut(fb.auth);
    toast('로그아웃했습니다. 이 기기의 손님 기록으로 돌아왔습니다.');
  } catch (e) {
    toast('로그아웃하지 못했습니다. 다시 시도해 주세요.');
  } finally {
    account.busy = false;
    renderAccount();
  }
}
