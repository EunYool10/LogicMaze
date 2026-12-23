'use strict';

function renderBrief() {
  const owned = profile.items.key;
  state.extra = Math.max(0, Math.min(state.extra, owned, MAX_EXTRA_KEYS));
  const max = Math.min(owned, MAX_EXTRA_KEYS);
  for (const id of CARRY) if (profile.items[id] <= 0) state.take[id] = false;
  const carryRows = CARRY.map(id => {
    const w = WARES[id], n = profile.items[id], on = !!state.take[id];
    return `
    <div class="loadout-row">
      <svg aria-hidden="true"><use href="#i-${id}"/></svg>
      <div><b>${w.name}</b><small>보유 ${n}개 · ${w.note}</small></div>
      <button type="button" class="toggle" data-act="take" data-id="${id}" aria-pressed="${on}"${n ? '' : ' disabled'}>${on ? '가져감' : '두고 감'}</button>
    </div>`;
  }).join('');
  $('loadout').innerHTML = `
    <div class="loadout-row">
      <svg aria-hidden="true"><use href="#i-key"/></svg>
      <div><b>여분의 열쇠</b><small>보유 ${owned}개 · 한 번에 ${MAX_EXTRA_KEYS}개까지</small></div>
      <div class="stepper">
        <button type="button" data-act="extra-down" aria-label="여분의 열쇠 하나 덜 가져가기"${state.extra <= 0 ? ' disabled' : ''}>−</button>
        <output aria-live="polite">${state.extra}</output>
        <button type="button" data-act="extra-up" aria-label="여분의 열쇠 하나 더 가져가기"${state.extra >= max ? ' disabled' : ''}>+</button>
      </div>
    </div>${carryRows}
    <div class="loadout-row">
      <svg aria-hidden="true"><use href="#i-lens"/></svg>
      <div><b>통찰의 렌즈</b><small>보유 ${profile.items.lens}개 · 방 안에서 사용</small></div>
      <span class="auto-note">자동으로 챙김</span>
    </div>`;
}

// 물건을 쓸 수 있는 곳 (오늘의 미궁 · 주간 챌린지 · 생존 · 시간 제한은 물건 없이 푼다)
const WARE_WHERE = {
  key: '미궁 · 무한 미궁 · 입장 전에 챙김',
  lens: '미궁 · 무한 미궁 · 방 안에서 버튼으로',
  shield: '미궁 · 무한 미궁 · 입장 전에 챙김',
  revive: '미궁 · 무한 미궁 · 입장 전에 챙김',
  candle: '미궁 · 무한 미궁 · 입장 전에 챙김',
};
function priceHTML(price) {
  return `<span class="price"><svg aria-hidden="true"><use href="#i-coin"/></svg>${fmt(price)}</span>`;
}

function renderShop() {
  $('shop-purse').innerHTML = walletHTML();
  $('admin-note').hidden = !account.admin;
  $('wares-items').innerHTML = Object.entries(WARES).map(([id, w]) => {
    const n = profile.items[id];
    const full = n >= w.max, poor = profile.coins < costOf(w.price);
    return `
      <article class="frame ware">
        <div class="ware-head">
          <span class="ico" aria-hidden="true"><svg><use href="#i-${id}"/></svg></span>
          <div><h3>${w.name}</h3><span class="owned">보유 ${n} / ${w.max}개</span></div>
        </div>
        <p>${w.desc}</p>
        <p class="ware-where"><b>쓰는 곳</b> ${WARE_WHERE[id]}</p>
        <div class="ware-foot">
          ${priceHTML(w.price)}
          <button type="button" class="btn btn-ghost btn-sm" data-act="buy" data-id="${id}"${full || poor ? ' disabled' : ''}>${full ? '가득 찼습니다' : poor ? '금화 부족' : '구입'}</button>
        </div>
      </article>`;
  }).join('');
  $('wares-skins').innerHTML = Object.entries(SKINS).map(([id, s]) => {
    const owned = profile.skins.includes(id), using = profile.skin === id, poor = profile.coins < costOf(s.price);
    let foot;
    if (using) foot = '<span class="in-use">사용 중</span>';
    else if (owned) foot = `<button type="button" class="btn btn-ghost btn-sm" data-act="equip" data-id="${id}">적용</button>`;
    else foot = `<button type="button" class="btn btn-ghost btn-sm" data-act="buy" data-id="${id}"${poor ? ' disabled' : ''}>${poor ? '금화 부족' : '구입'}</button>`;
    return `
      <article class="frame ware">
        <div class="swatch" aria-hidden="true">${s.swatch.map(c => `<span data-c="${c}"></span>`).join('')}</div>
        <div class="ware-head"><div><h3>${s.name}</h3><span class="owned">${owned ? '보유' : '미보유'}</span></div></div>
        <p>${s.desc}</p>
        <div class="ware-foot">
          ${s.price ? priceHTML(s.price) : '<span class="price">기본</span>'}
          ${foot}
        </div>
      </article>`;
  }).join('');
  // 색 견본은 style 속성 대신 스크립트로 칠한다 (style 속성을 막는 보안 정책 대비)
  document.querySelectorAll('#wares-skins .swatch span').forEach(el => { el.style.background = el.dataset.c; });
}

function buy(id) {
  if (WARES[id]) {
    const w = WARES[id];
    const cost = costOf(w.price);
    if (profile.coins < cost || profile.items[id] >= w.max) return;
    profile.coins -= cost;
    profile.items[id] += 1;
    commit();
    toast(account.admin
      ? `${w.name}${w.obj} 샀습니다. 운영자 금화는 줄지 않습니다. 보유 ${profile.items[id]}개`
      : `${w.name}${w.obj} 샀습니다. 보유 ${profile.items[id]}개`);
  } else if (SKINS[id]) {
    const s = SKINS[id];
    const cost = costOf(s.price);
    if (profile.skins.includes(id) || profile.coins < cost) return;
    profile.coins -= cost;
    profile.skins.push(id);
    profile.skin = id;
    commit();
    applySkin();
    toast(account.admin ? `${s.name} 테마를 사서 적용했습니다. 운영자 금화는 줄지 않습니다.` : `${s.name} 테마를 사서 적용했습니다.`);
  }
  renderShop();
}
function equip(id) {
  if (!profile.skins.includes(id)) return;
  profile.skin = id;
  commit();
  applySkin();
  renderShop();
  toast(`${SKINS[id].name} 테마를 적용했습니다.`);
}

function renderCredits() {
  const handmade = Object.values(BANK).reduce((s, list) => s + list.length, 0);
  $('credit-numbers').innerHTML = [
    ['직접 쓴 문제', handmade + '문항'], ['문제 유형', Object.keys(KINDS).length + '종'],
    ['공통수학 단원', Object.keys(UNITS).length + '개'], ['테마', Object.keys(SKINS).length + '종'],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
}
