'use strict';

/* ───────── 설정 ───────── */
// 구글 로그인: Firebase 웹 앱 설정 (공개용 값이며, 데이터 보호는 firestore.rules가 맡는다).
// null로 두면 로그인은 '준비 중'으로 안내하고 이 기기에만 저장한다.
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBUN3A2iB0gmJLiOZWO8GusEiy1BdU-p-o',
  authDomain: 'logicmaze-eunyool.firebaseapp.com',
  projectId: 'logicmaze-eunyool',
  storageBucket: 'logicmaze-eunyool.firebasestorage.app',
  messagingSenderId: '1008064144216',
  appId: '1:1008064144216:web:723990264b9c337d8f7b2d',
};
const FIREBASE_VERSION = '10.12.2';

const APP_VERSION = PATCH_NOTES[0].v;

// 운영자(금화 무한 · 상점에서 금화가 줄지 않음): 공개 저장소에 이메일을 그대로 두지 않도록 SHA-256('logicmaze:' + 소문자 이메일)만 둔다.
// 서버도 같은 목록으로 확인하므로(firestore.rules의 isAdmin) 바꿀 때는 두 곳을 함께 바꾼다.
const ADMIN_HASHES = [
  'd8700fe4292519649687c4ae9036295332c4fc001e980743556a77e56caf23eb',
  'c56fd8778bd83c4b806cbe51b9f3d9d0e458ca85ba944d0dc9df77fa54c078d2',
  '5b21363f857ade65a51184dc9e6e6d687066cdb6e9f96c2adf2c3b85fbceeda8',
  'c2126cd1388f157c732a458ffcd78813a7098394a6ae6887e77c1c4bbcbd2337',
  '6e620453edf266dae8c0608c45a7dfa4ad274e8a2d4776096bd77a7f7cd51786',
  'ed43713d2afe7f941a3b104e23fcdb7ee5c1621c6535bb0cb8ffb7aeb13df4ce',
];
