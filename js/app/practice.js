'use strict';

/* ───────── 유형별 연습 ───────── */
const PRACTICE = [
  ['contra', '원래 명제 p → q의 대우 ~q → ~p를 고릅니다.', ['t1', 't2', 't3']],
  ['converse', '가정과 결론의 자리만 바꾼 역 q → p를 고릅니다.', ['t1', 't2']],
  ['neg', '‘모든’ ↔ ‘어떤’, ‘그리고’ ↔ ‘또는’으로 명제의 부정을 만듭니다.', ['neg']],
  ['cond', 'p가 q이기 위한 충분 · 필요 · 필요충분조건인지 가립니다.', ['cond']],
  ['counter', '가정은 만족하지만 결론은 만족하지 않는 반례를 찾습니다.', ['counter']],
  ['truth', '세 명제 가운데 참인 것 하나를 고릅니다.', ['truth']],
  ['tset', '전체집합 U에서 조건을 참이 되게 하는 원소를 모읍니다.', []],
];
function renderPractice() {
  const drill = readDrill();
  $('drill-grid').innerHTML = PRACTICE.map(([kind, desc, lists]) => {
    const n = lists.reduce((s, k) => s + BANK[k].length, 0);
    const [tries, first] = drill[kind] || [0, 0];
    const stat = tries ? `<span class="drill-stat">첫 시도 정답률 ${pct(tries, first)}% · ${fmt(first)} / ${fmt(tries)}</span>` : '';
    return `<button type="button" class="drill" data-act="practice" data-kind="${kind}"><b>${KINDS[kind].label}</b><small>${desc}</small>${n ? `<span class="chip">${n}문항</span>` : ''}${stat}</button>`;
  }).join('');
  // 다섯 번 넘게 푼 유형 가운데 첫 시도 정답률이 가장 낮은 것을 알려 준다
  const ranked = Object.entries(drill).filter(([, [t]]) => t >= 5).sort((a, b) => a[1][1] / a[1][0] - b[1][1] / b[1][0]);
  const weak = ranked[0];
  $('drill-meta').textContent = !weak
    ? '미궁 · 연습 · 오늘의 미궁에서 방마다 처음 고른 보기로 유형별 첫 시도 정답률을 셉니다. 이 기기에만 저장됩니다.'
    : weak[1][1] === weak[1][0]
      ? '다섯 번 넘게 푼 유형은 모두 첫 시도에 맞히고 있습니다.'
      : `첫 시도 정답률이 가장 낮은 유형은 ‘${KINDS[weak[0]].label}’(${pct(weak[1][0], weak[1][1])}%)입니다. 이 유형부터 연습해 보세요.`;
}
