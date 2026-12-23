'use strict';

const BASE_KEYS = 3;
const MAX_EXTRA_KEYS = 2;
const REWARD = { correct: 10, firstTry: 5, clear: 30, perfect: 20 };

// 상점 물건. obj: 목적격 조사, carry: 입장 전에 골라 가져가는 물건 (한 도전에 하나씩)
const WARES = {
  key: { name: '여분의 열쇠', obj: '를', price: 80, max: 9, desc: '다음 도전에 열쇠를 하나 더 가져갑니다. 한 번에 2개까지 쓸 수 있습니다.' },
  lens: { name: '통찰의 렌즈', obj: '를', price: 50, max: 9, desc: '방 안에서 쓰면 오답 하나를 지워 줍니다. 방마다 한 번 쓸 수 있습니다.' },
  shield: { name: '보호의 인장', obj: '을', price: 70, max: 9, carry: true, note: '첫 실수 한 번 막기', desc: '가져간 도전에서 처음 틀렸을 때 한 번, 열쇠를 잃지 않게 막아 줍니다.' },
  revive: { name: '불사조 깃털', obj: '을', price: 120, max: 9, carry: true, note: '열쇠를 다 잃으면 한 번 부활', desc: '가져간 도전에서 열쇠를 모두 잃으면 한 번 되살아나 열쇠 하나로 이어 갑니다.' },
  candle: { name: '지혜의 촛대', obj: '를', price: 40, max: 9, carry: true, note: '방마다 실마리', desc: '가져간 도전 동안 방마다 실마리를 밝혀 줍니다. 원래 명제의 가정과 결론을 나눠 보여 주는 식입니다.' },
};
const CARRY = Object.keys(WARES).filter(id => WARES[id].carry);
const SKINS = {
  emerald: { name: '에메랄드 금고', price: 0, desc: '짙은 녹색 가죽과 황동 장식. 미궁의 기본 테마입니다.', swatch: ['#0a100e', '#15201c', '#c9a35b'] },
  sapphire: { name: '사파이어 천문대', price: 300, desc: '한밤의 남색 위에 은빛 계기판을 얹었습니다.', swatch: ['#080c14', '#131b2a', '#b7c2d6'] },
  garnet: { name: '가넷 서고', price: 300, desc: '오래된 적갈색 서고와 로즈골드 장식.', swatch: ['#110a0b', '#221519', '#d5a088'] },
  obsidian: { name: '흑요석 전당', price: 400, desc: '검은 흑요석 벽에 샴페인 금빛 장식을 둘렀습니다.', swatch: ['#08080a', '#18181c', '#d8c08a'] },
  amber: { name: '호박 공방', price: 400, desc: '호박색 등불 아래의 오래된 시계 공방.', swatch: ['#120c06', '#241a0f', '#e0a24a'] },
};
