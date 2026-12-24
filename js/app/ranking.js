'use strict';

/* ───────── 순위표 (시즌 = 한국 시간 한 달, 주간 챌린지는 주마다) ─────────
   boards/<순위표>/entries/<uid>: { name, skin, score, at } — 이름 · 테마는 친구 기능의 공개 프로필과 같아야 한다(규칙이 확인).
   tickets/<uid>: { board, at } — 판을 시작할 때 서버 시각으로 적어 두고, 기록을 올릴 때 지운다.
   서버는 시작한 지 충분한 시간이 지났는지(방 하나에 2초 이상, 시간 제한은 80초 이상)와 점수의 한도를 확인한다. */
const RANK_TABS = [['weekly', '주간 챌린지'], ['endless', '무한 미궁'], ['survival', '생존 모드'], ['time', '시간 제한']];
const RANK_LIMIT = 50;
const ranks = { tab: 'weekly', prev: false, list: null, mine: null, myRank: 0, loading: false, error: '', board: '' };

function ticketRef(uid) { return fb.fsM.doc(fb.db, 'tickets', uid); }
function entryRef(board, uid) { return fb.fsM.doc(fb.db, 'boards', board, 'entries', uid); }
// 판을 시작할 때: 순위표에 올릴 수 있는 판이면 시작 시각을 서버에 적는다
function startTicket(run) {
  run.board = boardOf(run.mode);
  if (!account.user || !fb || !account.loaded || !run.board) return;
  const gen = authGen;
  run.ticket = fb.fsM.setDoc(ticketRef(account.user.uid), { board: run.board, at: fb.fsM.serverTimestamp() })
    .then(() => gen === authGen)
    .catch(e => { console.warn('순위표 시작 기록을 남기지 못했습니다', e); return false; });
}
function dropTicket() {
  if (!account.user || !fb) return Promise.resolve();
  return fb.fsM.deleteDoc(ticketRef(account.user.uid)).catch(() => {});
}
// 판이 끝났을 때: 이번 시즌(주) 기록보다 좋으면 순위표를 고친다
async function submitScore(run, score) {
  const gen = authGen, board = run.board, mode = run.mode;
  const say = text => { if (gen === authGen && state.screen === 'result') { $('result-rank').hidden = !text; $('result-rank').textContent = text; } };
  const ok = await run.ticket;
  if (!ok || gen !== authGen || !account.user || !fb) { say('순위표에 올리지 못했습니다. 로그인 상태와 연결을 확인해 주세요.'); return; }
  const uid = account.user.uid, { fsM, db } = fb, when = board.startsWith('weekly-') ? '이번 주' : '이번 시즌';
  try {
    await singleFlight('score:' + board, async () => {
      const [pub, cur] = await Promise.all([fsM.getDoc(pubRef(uid)), fsM.getDoc(entryRef(board, uid))]);
      if (gen !== authGen) return;
      if (!pub.exists()) {
        await dropTicket();
        say('순위표에는 친구 기능에 쓰는 이름으로 오릅니다. 친구 기능을 켜면 다음 판부터 순위에 오릅니다.');
        return;
      }
      const old = cur.exists() ? Number(cur.data().score) || 0 : 0;
      if (cur.exists() && (board.startsWith('weekly-') || score <= old)) {
        await dropTicket();
        say(`${when} 내 기록은 ${scoreText(mode, old)}입니다.`);
        return;
      }
      const batch = fsM.writeBatch(db);
      batch.set(entryRef(board, uid), { name: String(pub.data().name), skin: String(pub.data().skin), score, at: fsM.serverTimestamp() });
      batch.delete(ticketRef(uid));
      await batch.commit();
      if (gen !== authGen) return;
      let rank = 0;
      try {
        const c = await fsM.getCountFromServer(fsM.query(fsM.collection(db, 'boards', board, 'entries'), fsM.where('score', '>', score)));
        rank = c.data().count + 1;
      } catch (e) { rank = 0; }
      say(`${when} 순위표에 ${scoreText(mode, score)}로 ${old ? '기록을 고쳤습니다' : '올랐습니다'}${rank ? ` · 지금 ${rank}위` : ''}.`);
      if (ranks.board === board) ranks.list = null;
    });
  } catch (e) {
    console.warn('순위표에 올리지 못했습니다', e);
    say(e && e.code === 'permission-denied' ? '서버가 이 기록을 받지 않았습니다. 판을 시작한 뒤 걸린 시간이 너무 짧거나, 순위표가 바뀌는 시각을 지났을 수 있습니다.' : '순위표에 올리지 못했습니다. 잠시 후 다시 해 보세요.');
  }
}

/* ───────── 순위 화면 ───────── */
function rankBoard() {
  if (ranks.tab === 'weekly') return 'weekly-' + (weekOf(kstDay()) - (ranks.prev ? 1 : 0));
  return `${ranks.tab}-${ranks.prev ? prevSeason(seasonOf()) : seasonOf()}`;
}
function openRanks(tab) {
  if (tab && RANK_TABS.some(([t]) => t === tab)) { ranks.tab = tab; ranks.prev = false; }
  navigate('ranks');
}
function loadRanks(force) {
  const board = rankBoard();
  if (!account.user || !fb || !account.loaded) { renderRanks(); return; }
  if (!force && ranks.board === board && ranks.list) { renderRanks(); return; }
  ranks.board = board;
  ranks.list = null;
  ranks.mine = null;
  ranks.myRank = 0;
  ranks.error = '';
  ranks.loading = true;
  renderRanks();
  const gen = authGen, uid = account.user.uid, { fsM, db } = fb;
  singleFlight('ranks:' + board, async () => {
    const col = fsM.collection(db, 'boards', board, 'entries');
    const [top, mine] = await Promise.all([
      fsM.getDocs(fsM.query(col, fsM.orderBy('score', 'desc'), fsM.limit(RANK_LIMIT))),
      fsM.getDoc(entryRef(board, uid)),
    ]);
    if (gen !== authGen || ranks.board !== board) return;
    ranks.list = top.docs.map(d => ({ uid: d.id, name: String(d.data().name || ''), skin: String(d.data().skin || ''), score: Number(d.data().score) || 0, at: msOf(d.data().at) }))
      .sort((a, b) => b.score - a.score || a.at - b.at);
    ranks.mine = mine.exists() ? { score: Number(mine.data().score) || 0 } : null;
    if (ranks.mine && !ranks.list.some(r => r.uid === uid)) {
      const c = await fsM.getCountFromServer(fsM.query(col, fsM.where('score', '>', ranks.mine.score))).catch(() => null);
      ranks.myRank = c ? c.data().count + 1 : 0;
    }
  }).catch(e => {
    console.warn('순위표를 불러오지 못했습니다', e);
    if (gen === authGen) ranks.error = '순위표를 불러오지 못했습니다. 잠시 후 새로 고쳐 주세요.';
  }).finally(() => {
    if (gen !== authGen) return;
    ranks.loading = false;
    if (state.screen === 'ranks') renderRanks();
  });
}
function renderRanks() {
  const tab = ranks.tab, weekly = tab === 'weekly';
  $('ranks-tabs').innerHTML = RANK_TABS.map(([t, label]) =>
    `<button type="button" class="seg-btn" role="tab" aria-selected="${t === tab}" data-act="ranks-tab" data-tab="${t}">${label}</button>`).join('');
  const cur = weekly ? weekLabel(weekOf(kstDay())) : seasonLabel(seasonOf());
  const prev = weekly ? weekLabel(weekOf(kstDay()) - 1) : seasonLabel(prevSeason(seasonOf()));
  $('ranks-when').innerHTML = `
    <button type="button" class="toggle" data-act="ranks-prev" data-prev="0" aria-pressed="${!ranks.prev}">${weekly ? '이번 주' : '이번 시즌'} · ${cur}</button>
    <button type="button" class="toggle" data-act="ranks-prev" data-prev="1" aria-pressed="${ranks.prev}">${weekly ? '지난주' : '지난 시즌'} · ${prev}</button>`;
  const body = $('ranks-body');
  if (!account.user) {
    body.innerHTML = `<p class="empty">순위표는 Google 계정으로 로그인하면 볼 수 있습니다.</p>
      <div class="actions"><button type="button" class="btn btn-brass" data-act="login"${account.busy ? ' disabled' : ''}>Google 계정으로 로그인</button></div>`;
    return;
  }
  if (ranks.error) { body.innerHTML = `<p class="empty">${esc(ranks.error)}</p>`; return; }
  if (!ranks.list) { body.innerHTML = '<p class="empty">순위표를 불러오는 중…</p>'; return; }
  const me = account.user.uid;
  const rows = ranks.list.map((r, k) => {
    const color = SKINS[r.skin] ? SKINS[r.skin].swatch[2] : '';
    return `<li class="friend${r.uid === me ? ' is-me' : ''}"><span class="rank">${k + 1}</span>
      <div><span class="f-name"><i class="dot" data-c="${color}" aria-hidden="true"></i><span>${esc(r.name)}</span>${r.uid === me ? '<span class="me-chip">나</span>' : ''}</span></div>
      <span class="rank-score">${esc(scoreText(tab, r.score))}</span></li>`;
  }).join('');
  const mine = ranks.mine && !ranks.list.some(r => r.uid === me)
    ? `<p class="list-note">내 기록: ${esc(scoreText(tab, ranks.mine.score))}${ranks.myRank ? ` · ${ranks.myRank}위` : ''}</p>` : '';
  body.innerHTML = (ranks.list.length ? `<ol class="friend-list rank-list">${rows}</ol>` : '<p class="empty">아직 이 순위표에 오른 사람이 없습니다.</p>') + mine +
    `<p class="list-note">${weekly ? '주간 챌린지는 그 주의 첫 도전 점수(지나온 방 × 10 + 남은 열쇠)로' : tab === 'time' ? '시간이 다 될 때까지 맞힌 문제 수로' : '지나온 방 수로'} 줄을 세우고, 같으면 먼저 세운 기록이 위에 옵니다. 순위표에는 친구 기능에 쓰는 이름으로 오르며, 위에서 ${RANK_LIMIT}명까지 보여 줍니다.${friends.pub === null ? ' 지금은 친구 기능이 꺼져 있어 내 기록이 순위표에 오르지 않습니다.' : ''}</p>`;
  body.querySelectorAll('.dot[data-c]').forEach(el => { if (el.dataset.c) el.style.background = el.dataset.c; });
}

/* ───────── 친구와 비교 (이번 시즌 · 이번 주 기록) ───────── */
const compare = { uid: '', data: null, loading: false };
function currentBoards() { return [['weekly', boardOf('weekly')], ...RANKED_MODES.map(m => [m, boardOf(m)])]; }
// 순위표가 생긴 날(2026-12-24, 한국 시간)부터 지금까지의 모든 판: 운영진이 계정 기록을 지울 때 쓴다
const RANK_START_DAY = 20811, RANK_START_SEASON = '2026-12';
function allBoards() {
  const out = [], week = weekOf(kstDay()), now = seasonOf();
  for (let w = weekOf(RANK_START_DAY); w <= week; w++) out.push(['weekly', 'weekly-' + w]);
  for (let s = RANK_START_SEASON, i = 0; s <= now && i < 1200; i++) {
    RANKED_MODES.forEach(m => out.push([m, `${m}-${s}`]));
    const [y, mo] = s.split('-').map(Number);
    s = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }
  return out;
}
// 순위표 화면에 보이는 모든 판 (이번 · 지난 시즌, 이번 주 · 지난주): 친구 기능을 끄면 여기의 내 이름을 지운다
function shownBoards() {
  return [...currentBoards(), ['weekly', 'weekly-' + (weekOf(kstDay()) - 1)], ...RANKED_MODES.map(m => [m, `${m}-${prevSeason(seasonOf())}`])];
}
async function openCompare(friendUid) {
  if (!friendsReady()) return;
  if (compare.uid === friendUid) { compare.uid = ''; renderFriends(); return; }
  compare.uid = friendUid;
  compare.data = null;
  compare.loading = true;
  renderFriends();
  const gen = authGen, me = account.user.uid, { fsM } = fb;
  try {
    const boards = currentBoards();
    const read = (b, u) => fsM.getDoc(entryRef(b, u)).then(s => (s.exists() ? Number(s.data().score) || 0 : 0)).catch(() => 0);
    const vals = await Promise.all(boards.map(([, b]) => Promise.all([read(b, me), read(b, friendUid)])));
    if (gen !== authGen || compare.uid !== friendUid) return;
    compare.data = boards.map(([m], k) => ({ mode: m, me: vals[k][0], them: vals[k][1] }));
  } finally {
    if (gen === authGen && compare.uid === friendUid) { compare.loading = false; if (state.screen === 'friends') renderFriends(); }
  }
}
function compareHTML(f) {
  const me = account.base ? account.base.stats : profile.stats, them = f.player.stats;
  const line = (label, a, b, fmtFn) => {
    const cls = a > b ? 'is-ahead' : a < b ? 'is-behind' : '';
    return `<tr class="${cls}"><th scope="row">${label}</th><td>${fmtFn(a)}</td><td>${fmtFn(b)}</td></tr>`;
  };
  const n = x => (x ? fmt(x) : '–');
  const rows = [
    line('탈출', me.clears, them.clears, n), line('완벽 탈출', me.perfect, them.perfect, n), line('지나온 방', me.rooms, them.rooms, n),
    line('탈출률', me.runs ? Math.round(me.clears / me.runs * 100) : 0, them.runs ? Math.round(them.clears / them.runs * 100) : 0, x => `${x}%`),
  ];
  if (compare.data) for (const d of compare.data) rows.push(line(`${MODE_NAMES[d.mode]}${d.mode === 'weekly' ? ' (이번 주)' : ' (이번 시즌)'}`, d.me, d.them, x => (x ? scoreText(d.mode, x) : '–')));
  return `
    <li class="compare">
      <table class="compare-table">
        <caption>나와 ${esc(f.player.name)} 비교</caption>
        <thead><tr><th scope="col"></th><th scope="col">나</th><th scope="col">${esc(f.player.name)}</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      ${compare.loading ? '<p class="list-note">이번 시즌 기록을 불러오는 중…</p>' : ''}
    </li>`;
}
