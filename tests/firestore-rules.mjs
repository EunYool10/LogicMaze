// Firestore 규칙 테스트 (에뮬레이터에서 실행)
// firebase emulators:exec --only firestore --project demo-lm "node tests/firestore-rules.mjs firestore.rules"
// 필요한 패키지: @firebase/rules-unit-testing, firebase
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, serverTimestamp, increment,
  Timestamp, collection, query, where,
} from 'firebase/firestore';

const RULES = process.argv[2];
const env = await initializeTestEnvironment({ projectId: 'demo-lm', firestore: { rules: fs.readFileSync(RULES, 'utf8') } });

const now = Date.now();
const day = Math.floor((now + 9 * 3600e3) / 86400e3);
const t = new Date(now + 9 * 3600e3);
const season = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
const week = String(Math.floor((day + 3) / 7));
const ago = s => Timestamp.fromMillis(Date.now() - s * 1000);

let pass = 0, fail = 0;
async function check(name, p, ok) {
  try { await (ok ? assertSucceeds(p) : assertFails(p)); pass++; }
  catch (e) { fail++; console.log('FAIL', name, '-', e.message.split('\n')[0]); }
}
async function seed(fn) { await env.withSecurityRulesDisabled(async c => fn(c.firestore())); }

const A = 'alice', B = 'bob', C = 'carol', X = 'xban';
const dbs = new Map();
const db = uid => dbs.get(uid) || (dbs.set(uid, env.authenticatedContext(uid).firestore()), dbs.get(uid));
const anon = env.unauthenticatedContext().firestore();

await seed(async s => {
  for (const [u, name] of [[A, '앨리스'], [B, '밥'], [C, '캐럴'], [X, '엑스']]) {
    await setDoc(doc(s, 'players', u), { code: 'ABCDEF', name, skin: 'emerald', stats: {}, updatedAt: Timestamp.now() });
  }
  await setDoc(doc(s, 'friendships', [A, B].sort().join('_')), { users: [A, B].sort(), from: A, status: 'accepted' });
  await setDoc(doc(s, 'friendships', [A, C].sort().join('_')), { users: [A, C].sort(), from: A, status: 'pending' });
  await setDoc(doc(s, 'bans', X), { reason: 'test', at: Timestamp.now() });
});

// ── tickets ──
const EB = 'endless-' + season, TB = 'time-' + season, WB = 'weekly-' + week, SB = 'survival-' + season;
await check('ticket current board', setDoc(doc(db(A), 'tickets', A), { board: EB, at: serverTimestamp() }), true);
await check('ticket weekly board', setDoc(doc(db(A), 'tickets', A), { board: WB, at: serverTimestamp() }), true);
await check('ticket old season', setDoc(doc(db(A), 'tickets', A), { board: 'endless-2020-01', at: serverTimestamp() }), false);
await check('ticket client time', setDoc(doc(db(A), 'tickets', A), { board: EB, at: Timestamp.now() }), false);
await check('ticket for other', setDoc(doc(db(A), 'tickets', B), { board: EB, at: serverTimestamp() }), false);
await check('ticket banned', setDoc(doc(db(X), 'tickets', X), { board: EB, at: serverTimestamp() }), false);
await check('ticket read other', getDoc(doc(db(B), 'tickets', A)), false);

// ── board entries ──
const entry = (score, name = '앨리스') => ({ name, skin: 'emerald', score, at: serverTimestamp() });
function submit(uid, board, data, dropTicket = true) {
  const b = writeBatch(db(uid));
  b.set(doc(db(uid), 'boards', board, 'entries', uid), data);
  if (dropTicket) b.delete(doc(db(uid), 'tickets', uid));
  return b.commit();
}
const ticket = (uid, board, secs) => seed(s => setDoc(doc(s, 'tickets', uid), { board, at: ago(secs) }));

await ticket(A, EB, 10);
await check('entry too fast', submit(A, EB, entry(10)), false);
await ticket(A, EB, 60);
await check('entry wrong name', submit(A, EB, entry(10, '가짜')), false);
await check('entry keeps ticket', submit(A, EB, entry(10), false), false);
await check('entry other board than ticket', submit(A, SB, entry(10)), false);
await check('entry score 0', submit(A, EB, entry(0)), false);
await check('entry valid', submit(A, EB, entry(10)), true);
await check('entry without ticket', submit(A, EB, entry(12)), false);
await ticket(A, EB, 60);
await check('entry lower score', submit(A, EB, entry(5)), false);
await check('entry higher score', submit(A, EB, entry(12)), true);
await ticket(A, EB, 4 * 3600);
await check('entry stale ticket', submit(A, EB, entry(13)), false);
await ticket(A, TB, 70);
await check('time score too high', submit(A, TB, entry(61)), false);
await check('time score fits', submit(A, TB, entry(30)), true);
await ticket(B, TB, 3);
await check('time 1 answer after 3 s', submit(B, TB, entry(1, '밥')), true);
await ticket(A, WB, 60);
await check('weekly over max', submit(A, WB, entry(104)), false);
await check('weekly valid', submit(A, WB, entry(73)), true);
await ticket(A, WB, 60);
await check('weekly second try', submit(A, WB, entry(90)), false);
await check('entries read signed in', getDocs(collection(db(C), 'boards', EB, 'entries')), true);
await check('entries read signed out', getDocs(collection(anon, 'boards', EB, 'entries')), false);
await check('entry delete by other', deleteDoc(doc(db(B), 'boards', EB, 'entries', A)), false);
await check('entry delete by owner', deleteDoc(doc(db(A), 'boards', EB, 'entries', A)), true);
await check('entry direct write by other', setDoc(doc(db(B), 'boards', EB, 'entries', A), entry(99, '앨리스')), false);

// ── qstats ──
const QID = 'contra:g:contra:1';
function qbatch(uid, qid, n, ok) {
  const b = writeBatch(db(uid));
  b.set(doc(db(uid), 'qstats', qid), { n: increment(n), ok: increment(ok) }, { merge: true });
  b.set(doc(db(uid), 'qmeta', uid), { at: serverTimestamp() });
  return b.commit();
}
await check('qstat first', qbatch(A, QID, 1, 1), true);
await check('qstat again within 15 s', qbatch(A, QID, 1, 0), false);
await seed(s => setDoc(doc(s, 'qmeta', A), { at: ago(20) }));
await check('qstat n+2', qbatch(A, QID, 2, 0), false);
await check('qstat ok > n step', qbatch(A, QID, 1, 2), false);
await check('qstat bad id', qbatch(A, 'BAD', 1, 1), false);
await check('qstat after gap', qbatch(A, QID, 1, 0), true);
await check('qstat without meta', setDoc(doc(db(B), 'qstats', 'truth:qabcdef12'), { n: 1, ok: 1 }), false);
await check('qstat get', getDoc(doc(db(C), 'qstats', QID)), true);
await check('qstat list', getDocs(collection(db(C), 'qstats')), false);
await check('qstat delete', deleteDoc(doc(db(A), 'qstats', QID)), false);

// ── messages ──
function send(from, to, text, count = 1) {
  const b = writeBatch(db(from));
  b.set(doc(collection(db(from), 'messages')), { from, to, text, at: serverTimestamp() });
  b.set(doc(db(from), 'msgMeta', from), { at: serverTimestamp(), day, count });
  return b.commit();
}
await check('msg to pending friend', send(A, C, '안녕'), false);
await check('msg swear', send(A, B, '이 시발 문제'), false);
await check('msg swear upper', send(A, B, 'what the FUCK'), false);
await check('msg too long', send(A, B, '가'.repeat(101)), false);
await check('msg empty', send(A, B, ''), false);
await check('msg banned sender', send(X, B, '안녕'), false);
await check('msg valid', send(A, B, '오늘의 미궁 같이 하자'), true);
await check('msg within 10 s', send(A, B, '또 보냄', 2), false);
await seed(s => setDoc(doc(s, 'msgMeta', A), { at: ago(20), day, count: 5 }));
await check('msg count reset same day', send(A, B, '또 보냄', 1), false);
await check('msg count next', send(A, B, '또 보냄', 6), true);
await seed(s => setDoc(doc(s, 'msgMeta', A), { at: ago(20), day, count: 100 }));
await check('msg over 100 a day', send(A, B, '백한 번째', 101), false);
await seed(s => setDoc(doc(s, 'msgMeta', A), { at: ago(20), day: day - 1, count: 100 }));
await check('msg new day', send(A, B, '새 날', 1), true);
await check('msg without meta', setDoc(doc(collection(db(B), 'messages')), { from: B, to: A, text: '안녕', at: serverTimestamp() }), false);
await check('msg spoof from', setDoc(doc(collection(db(C), 'messages')), { from: A, to: B, text: '안녕', at: serverTimestamp() }), false);
await check('msg inbox query', getDocs(query(collection(db(B), 'messages'), where('to', '==', B))), true);
await check('msg sent query', getDocs(query(collection(db(A), 'messages'), where('from', '==', A))), true);
await check('msg others inbox', getDocs(query(collection(db(C), 'messages'), where('to', '==', B))), false);
let inbox; await env.withSecurityRulesDisabled(async c => { inbox = await getDocs(query(collection(c.firestore(), 'messages'), where('to', '==', B))); });
const mid = inbox.docs[0].id;
await check('msg get by third', getDoc(doc(db(C), 'messages', mid)), false);
await check('msg update', updateDoc(doc(db(B), 'messages', mid), { text: '바꿈' }), false);
await check('msg delete by third', deleteDoc(doc(db(C), 'messages', mid)), false);
await check('msg delete by receiver', deleteDoc(doc(db(B), 'messages', mid)), true);
await check('msgMeta read other', getDoc(doc(db(B), 'msgMeta', A)), false);

// ── learn ──
const dv = { d1: { k: { contra: [3, 2] }, t: 5 } };
await check('learn create', setDoc(doc(db(A), 'learn', A), { dv, updatedAt: serverTimestamp() }), true);
await check('learn update device', updateDoc(doc(db(A), 'learn', A), { 'dv.d2': { t: 1 }, updatedAt: serverTimestamp() }), true);
await check('learn extra key', updateDoc(doc(db(A), 'learn', A), { coins: 1, updatedAt: serverTimestamp() }), false);
await check('learn client time', updateDoc(doc(db(A), 'learn', A), { 'dv.d3': { t: 1 }, updatedAt: Timestamp.now() }), false);
const many = {}; for (let i = 0; i < 13; i++) many['d' + i] = { t: 1 };
await check('learn 13 devices', setDoc(doc(db(A), 'learn', A), { dv: many, updatedAt: serverTimestamp() }), false);
await check('learn read other', getDoc(doc(db(B), 'learn', A)), false);
await check('learn write other', setDoc(doc(db(B), 'learn', A), { dv, updatedAt: serverTimestamp() }), false);

// ── regressions (existing collections) ──
const profile = { v: 1, coins: 0, items: { key: 0, lens: 0 }, skins: ['emerald'], skin: 'emerald', stats: { runs: 0, clears: 0, perfect: 0, rooms: 0 }, updatedAt: serverTimestamp() };
await check('users create', setDoc(doc(db(C), 'users', C), profile), true);
await check('users create rich', setDoc(doc(db(B), 'users', B), { ...profile, coins: 500 }), false);
await check('users read other', getDoc(doc(db(A), 'users', C)), false);
await check('players get', getDoc(doc(db(C), 'players', A)), true);
await check('players list', getDocs(collection(db(C), 'players')), false);
await check('users fair update', updateDoc(doc(db(C), 'users', C), { coins: 45, stats: { runs: 1, clears: 0, perfect: 0, rooms: 3 }, updatedAt: serverTimestamp() }), true);
await check('users unfair update', updateDoc(doc(db(C), 'users', C), { coins: 500, stats: { runs: 2, clears: 0, perfect: 0, rooms: 4 }, updatedAt: serverTimestamp() }), false);

console.log(`rules tests: ${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
