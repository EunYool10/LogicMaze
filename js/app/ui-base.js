'use strict';

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const SEALS = ['가', '나', '다', '라'];

const $ = id => document.getElementById(id);

function purseHTML(n, prefix) { return `<svg aria-hidden="true"><use href="#i-coin"/></svg>${prefix || ''}${fmt(n)}<small>금화</small>`; }
// 내 금화: 운영자 계정은 무한
function walletHTML() {
  return account.admin
    ? '<svg aria-hidden="true"><use href="#i-coin"/></svg><span aria-hidden="true">∞</span><small>금화 · 무한</small><span class="sr-only">금화 무한</span>'
    : purseHTML(profile.coins);
}

function scrollMode() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'; }
// scrollIntoView는 다른 페이지 안에 넣었을 때 바깥 페이지까지 스크롤하므로 이 창만 스크롤
function revealInViewport(el) {
  const rect = el.getBoundingClientRect();
  const margin = 16;
  if (rect.bottom > window.innerHeight - margin) {
    window.scrollBy({ top: Math.min(rect.bottom - window.innerHeight + margin, rect.top - margin), behavior: scrollMode() });
  }
}
function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('toasts').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 2800);
}

/* ───────── 배경 미궁 ───────── */
let mazeWidth = 0;
function drawMaze(force) {
  const canvas = $('maze');
  const w = document.documentElement.clientWidth || window.innerWidth;   // 스크롤바를 뺀 너비
  if (!force && w === mazeWidth) return;   // 주소창이 접히며 높이만 바뀔 때는 다시 그리지 않는다
  mazeWidth = w;
  const h = Math.max(window.innerHeight, (window.screen && screen.height) || 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  // 깊이 우선 탐색으로 완전 미로를 만든다
  const cell = w < 600 ? 26 : 34;
  const cols = Math.ceil(w / cell) + 1, rows = Math.ceil(h / cell) + 1, total = cols * rows;
  const seen = new Uint8Array(total), right = new Uint8Array(total).fill(1), down = new Uint8Array(total).fill(1);
  const stack = [randInt(0, total - 1)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1], x = cur % cols, y = (cur - x) / cols;
    const next = [];
    if (x > 0 && !seen[cur - 1]) next.push(cur - 1);
    if (x < cols - 1 && !seen[cur + 1]) next.push(cur + 1);
    if (y > 0 && !seen[cur - cols]) next.push(cur - cols);
    if (y < rows - 1 && !seen[cur + cols]) next.push(cur + cols);
    if (!next.length) { stack.pop(); continue; }
    const n = pick(next);
    if (n === cur + 1) right[cur] = 0;
    else if (n === cur - 1) right[n] = 0;
    else if (n === cur + cols) down[cur] = 0;
    else down[n] = 0;
    seen[n] = 1;
    stack.push(n);
  }
  const color = getComputedStyle(document.body).getPropertyValue('--brass').trim() || '#c9a35b';
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.13;
  ctx.lineWidth = 1;
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (let k = 0; k < total; k++) {
    const x = (k % cols) * cell + 0.5, y = Math.floor(k / cols) * cell + 0.5;
    if (right[k]) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
    if (down[k]) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
  }
  ctx.stroke();
}
function glint() {
  document.body.classList.add('glint');
  setTimeout(() => document.body.classList.remove('glint'), 900);
}
let appliedSkin = null;
function applySkin() {
  if (appliedSkin === profile.skin) return;   // 같은 테마면 배경 미궁을 다시 그리지 않는다
  appliedSkin = profile.skin;
  document.body.dataset.skin = profile.skin;
  drawMaze(true);
}
