'use strict';

/* ───────── 금화 선물 ─────────
   giftbox/<uid>: { total } 친구들이 보낸 금화 합계 (보낸 사람이 올린다). 계정 기록의 got까지 받아 넣었다.
   giftMeta/<uid>: { day, total, to, amount } 오늘(한국 시간) 보낸 양. gifts/<자동 id>: { from, to, amount, at } 받은 기록 */
const GIFT_MIN = 10, GIFT_MAX = 100, GIFT_DAY = 300;   // firestore.rules와 같은 한도 (운영진은 한도 없음)
const GIFT_KEEP = 20;   // 받은 기록은 최근 것만 남긴다
function giftDay() { return Math.floor((Date.now() + 9 * 3600e3) / 86400e3); }
function giftError(code) { return Object.assign(new Error(code), { code }); }

// 친구가 보낸 금화를 계정 기록에 넣고(got을 상자의 total까지 올린다), 받은 기록을 읽는다
async function claimGifts(gen = authGen) {
  if (!account.user || !fb || !account.loaded || friends.claiming) return;
  const uid = account.user.uid, { fsM, db } = fb;
  friends.claiming = true;
  try {
    const [box, logs] = await Promise.all([
      fsM.getDoc(fsM.doc(db, 'giftbox', uid)),
      fsM.getDocs(fsM.query(fsM.collection(db, 'gifts'), fsM.where('to', '==', uid), fsM.limit(50))),
    ]);
    if (gen !== authGen) return;
    const rows = logs.docs.map(d => ({ id: d.id, from: String(d.data().from || ''), amount: Number(d.data().amount) || 0, at: msOf(d.data().at) }))
      .sort((a, b) => b.at - a.at);
    const old = rows.slice(GIFT_KEEP);
    if (old.length) {
      const batch = fsM.writeBatch(db);
      old.forEach(r => batch.delete(fsM.doc(db, 'gifts', r.id)));
      batch.commit().catch(e => console.warn('오래된 선물 기록을 지우지 못했습니다', e));
    }
    friends.inbox = rows.slice(0, GIFT_KEEP);
    const unknown = [...new Set(friends.inbox.map(g => g.from))].filter(u => u && !friends.names.has(u));
    await Promise.all(unknown.map(u => fsM.getDoc(pubRef(u)).then(s => { if (s.exists()) friends.names.set(u, String(s.data().name)); }).catch(() => {})));
    if (gen !== authGen) return;
    const total = box.exists() ? Number(box.data().total) || 0 : 0;
    const add = total - profile.got;
    if (add > 0 && !state.run && account.loaded) {
      profile.coins = Math.min(10000000, profile.coins + add);
      profile.got = total;
      commit();
      afterProfileChange();
      toast(`친구가 보낸 금화 ${fmt(add)}개를 받았습니다.`);
    }
  } catch (e) {
    if (gen === authGen) console.warn('금화 선물을 확인하지 못했습니다', e);
  } finally {
    if (gen === authGen) friends.claiming = false;
  }
  if (gen === authGen && state.screen === 'friends') renderFriends();
}
// 금화 보내기 칸을 연다. 오늘 보낸 양을 읽어 남은 양을 보여 준다.
async function openGift(id) {
  if (!friendsReady()) return;
  friends.giving = id;
  msgs.writing = '';
  if (!/^\d+$/.test(String(friends.giftDraft))) friends.giftDraft = '50';
  renderFriends();
  if ($('gift-amount')) $('gift-amount').focus();
  if (account.admin) return;
  const gen = authGen;
  try {
    const m = await fb.fsM.getDoc(fb.fsM.doc(fb.db, 'giftMeta', account.user.uid));
    if (gen !== authGen) return;
    friends.sentToday = m.exists() && m.data().day === giftDay() ? Number(m.data().total) || 0 : 0;
  } catch (e) {
    friends.sentToday = null;
  }
  if (state.screen === 'friends' && friends.giving === id) renderFriends();
}
// 금화 보내기: 내 계정 기록의 금화를 줄이고, 오늘 보낸 양을 올리고, 친구 상자를 올리고, 기록을 남긴다 (한 트랜잭션).
// 서버는 줄인 금화와 보낸 금화가 같은지, 그 저장에서 다른 것이 바뀌지 않았는지 확인한다. 운영진은 금화가 줄지 않는다.
async function sendGift(id) {
  if (friends.busy || !friendsReady()) return;
  const f = (friends.list || []).find(x => x.id === id && x.status === 'accepted' && x.player);
  if (!f) return;
  const admin = account.admin, raw = String($('gift-amount') ? $('gift-amount').value : friends.giftDraft).trim();
  const amount = /^\d{1,7}$/.test(raw) ? Number(raw) : NaN;
  if (admin ? !(amount >= 1) : !(amount >= GIFT_MIN && amount <= GIFT_MAX)) {
    toast(admin ? '보낼 금화를 1 이상의 정수로 적어 주세요.' : `한 번에 ${GIFT_MIN}~${GIFT_MAX}개를 보낼 수 있습니다.`);
    return;
  }
  if (!admin && friends.sentToday !== null && friends.sentToday + amount > GIFT_DAY) { toast(`오늘은 ${fmt(Math.max(0, GIFT_DAY - friends.sentToday))}개만 더 보낼 수 있습니다.`); return; }
  if (!admin && profile.coins < amount) { toast('금화가 모자랍니다.'); return; }
  friends.busy = true;
  renderFriends();
  const gen = authGen, uid = account.user.uid, to = f.uid, { fsM, db } = fb;
  try {
    await flushSave();   // 금화를 줄이는 저장은 계정 기록 그대로에서 금화만 줄여야 하므로 기다리던 저장부터 보낸다
    if (gen !== authGen) return;
    if (!account.loaded || isDirty()) throw giftError('gift/unsaved');
    const before = account.base;
    let next = null, sent = 0;
    await fsM.runTransaction(db, async tx => {
      next = null;
      if (!admin) {
        const uref = fsM.doc(db, 'users', uid), mref = fsM.doc(db, 'giftMeta', uid);
        const u = await tx.get(uref);
        const m = await tx.get(mref);
        const cur = sanitize(u.data());
        const day = giftDay();
        sent = m.exists() && m.data().day === day ? Number(m.data().total) || 0 : 0;
        if (cur.coins < amount) throw giftError('gift/coins');
        if (sent + amount > GIFT_DAY) throw giftError('gift/limit');
        next = { ...cur, coins: cur.coins - amount };
        tx.set(uref, { ...next, updatedAt: fsM.serverTimestamp() });
        tx.set(mref, { day, total: sent + amount, to, amount });
      }
      tx.set(fsM.doc(db, 'giftbox', to), { total: fsM.increment(amount) }, { merge: true });
      tx.set(fsM.doc(fsM.collection(db, 'gifts')), { from: uid, to, amount, at: fsM.serverTimestamp() });
    });
    if (gen !== authGen) return;
    if (next) {
      // 줄인 계정 기록이 새 기준이 된다 (보내는 동안 이 기기에서 바뀐 것이 있으면 그 위에 얹는다)
      account.base = next;
      profile = sameProfile(profile, before) ? sanitize(next) : (rebase(profile, before, next) || sanitize(next));
      writeLocal(slotName(), profile);
      markSync();
      friends.sentToday = sent + amount;
      afterProfileChange();
    }
    friends.giving = '';
    toast(`${f.player.name}에게 금화 ${fmt(amount)}개를 보냈습니다.`);
  } catch (e) {
    console.warn('금화를 보내지 못했습니다', e);
    const code = e && e.code;
    if (gen === authGen) {
      toast(code === 'gift/coins' ? '금화가 모자랍니다.'
        : code === 'gift/limit' ? `오늘은 더 보낼 수 없습니다. 하루 ${GIFT_DAY}개까지 보낼 수 있습니다.`
        : code === 'permission-denied' ? '보내지 못했습니다. 서로 친구인지, 오늘 보낼 수 있는 금화가 남았는지 확인해 주세요.'
        : '보내지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  } finally {
    friends.busy = false;
    if (state.screen === 'friends') renderFriends();
  }
}
