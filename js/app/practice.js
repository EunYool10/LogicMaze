'use strict';

/* ───────── 유형별 연습 ───────── */
const PRACTICE = [
  ['contra', '원래 명제 p → q의 대우 ~q → ~p를 고릅니다.', ['t1', 't2', 't3']],
  ['converse', '가정과 결론의 자리만 바꾼 역 q → p를 고릅니다.', ['t1', 't2']],
  ['vtruth', '참인 명제의 역이 참인지 거짓인지 가립니다. 거짓이면 반례가 있습니다.', ['t1', 't2', 't3']],
  ['neg', '‘모든’ ↔ ‘어떤’, ‘그리고’ ↔ ‘또는’으로 명제의 부정을 만듭니다.', ['neg']],
  ['cond', 'p가 q이기 위한 충분 · 필요 · 필요충분조건인지 가립니다.', ['cond']],
  ['counter', '가정은 만족하지만 결론은 만족하지 않는 반례를 찾습니다.', ['counter']],
  ['truth', '세 명제 가운데 참인 것 하나를 고릅니다.', ['truth']],
  ['tset', '전체집합 U에서 조건을 참이 되게 하는 원소를 모읍니다.', []],
];
let practiceLv = 0;   // 고른 난이도 (0 = 섞어서)
function renderPractice() {
  const L = learnAll();
  $('practice-lv').innerHTML = [[0, '섞어서'], ...Object.entries(LEVELS)].map(([lv, name]) =>
    `<button type="button" class="toggle" data-act="practice-lv" data-lv="${lv}" aria-pressed="${practiceLv === Number(lv)}">${name}</button>`).join('');
  $('drill-grid').innerHTML = PRACTICE.map(([kind, desc, lists]) => {
    const n = lists.reduce((s, k) => s + BANK[k].filter(it => !practiceLv || (it.lv || 2) === practiceLv).length, 0);
    const [tries, first] = L.k[kind] || [0, 0];
    const stat = tries ? `<span class="drill-stat">첫 시도 정답률 ${pct(tries, first)}% · ${fmt(first)} / ${fmt(tries)}</span>` : '';
    const bar = tries ? `<span class="meter" aria-hidden="true"><i style="width:${pct(tries, first)}%"></i></span>` : '';
    return `<button type="button" class="drill" data-act="practice" data-kind="${kind}" data-lv="${practiceLv || ''}"><b>${KINDS[kind].label}</b><small>${desc}</small>${n ? `<span class="chip">${n}문항${GEN_KINDS.includes(kind) ? ' + 숫자 바꾸는 문제' : ''}</span>` : '<span class="chip">숫자 바꾸는 문제</span>'}${stat}${bar}</button>`;
  }).join('');
  // 다섯 번 넘게 푼 유형 가운데 첫 시도 정답률이 가장 낮은 것을 알려 준다
  const weak = weakest(L.k)[0];
  const meta = $('drill-meta');
  meta.textContent = !weak
    ? '미궁 · 연습 · 오늘의 미궁 · 도전 모드에서 방마다 처음 고른 보기로 유형별 첫 시도 정답률을 셉니다. 로그인하면 계정에도 저장됩니다.'
    : weak[1][1] === weak[1][0]
      ? '다섯 번 넘게 푼 유형은 모두 첫 시도에 맞히고 있습니다.'
      : `첫 시도 정답률이 가장 낮은 유형은 ‘${KINDS[weak[0]].label}’(${pct(weak[1][0], weak[1][1])}%)입니다.`;
  $('drill-weak').hidden = !weak || weak[1][1] === weak[1][0];
  if (weak) { $('drill-weak').dataset.kind = weak[0]; $('drill-weak').dataset.lv = practiceLv || ''; $('drill-weak').textContent = `‘${KINDS[weak[0]].label}’ 연습하기`; }
}
// 숫자를 바꿔 만드는 문제가 있는 유형
const GEN_KINDS = ['contra', 'converse', 'vtruth', 'cond', 'counter'];
