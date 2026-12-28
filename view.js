/* 寶可夢卡冊 — 唯讀瀏覽頁
 * 讀 data/binder.json 的快照（由編輯頁「匯出 JSON」產生），不寫 localStorage、不能編輯。
 * 可做的事：切卡冊、翻頁（按鈕／兩側點擊／左右滑／方向鍵）、縮放、點卡片看大圖與資訊。
 */
(() => {
'use strict';

const DB = window.CARD_DB || {};
const DATA_URL = 'data/binder.json';

let state = null;
let zoom = 1;
let zoomLocked = false;

const $ = s => document.querySelector(s);
const el = (t, c) => { const d = document.createElement(t); if (c) d.className = c; return d; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const spread = $('#spread');

const TYPES = [
  { id: 'grass', name: '草', color: '#5fbf6a' }, { id: 'fire', name: '火', color: '#ff6b4a' },
  { id: 'water', name: '水', color: '#4fa3ff' }, { id: 'lightning', name: '雷', color: '#ffd23f' },
  { id: 'psychic', name: '超', color: '#c07bff' }, { id: 'fighting', name: '鬥', color: '#d9762b' },
  { id: 'darkness', name: '惡', color: '#7b8794' }, { id: 'metal', name: '鋼', color: '#9fb3c8' },
  { id: 'dragon', name: '龍', color: '#c9a227' }, { id: 'fairy', name: '妖', color: '#ff8ac4' },
  { id: 'colorless', name: '無', color: '#cfd6e0' }, { id: 'trainer', name: '訓練家', color: '#e07a5f' },
  { id: 'energy', name: '能量', color: '#8ecae6' },
];
const typeOf = id => TYPES.find(t => t.id === id);
const labelOf = id => (state.labels || []).find(l => l.id === id);

function rarityColor(r) {
  const map = { C: '#9fb3c8', U: '#7fd1b9', R: '#6fa8ff', RR: '#9b7bff', RRR: '#b06bff',
    AR: '#ffcb05', SAR: '#ff8ac4', SR: '#ffa94d', UR: '#ffd700', MUR: '#ff6b6b',
    CHR: '#64d2ff', CSR: '#64ffd2', BWR: '#c0c0c0', HR: '#ff9f43' };
  return map[r] || '#8e99ab';
}

function card(code) {
  const base = state.cards[code] || { code, set: '', number: '', labels: [] };
  const f = DB[code] || {};
  return {
    ...base,
    ja: base.ja || f.nameJa || f.name || '',
    en: base.en || f.nameEn || '',
    zh: base.zh || f.nameZhAuto || '',
    artist: base.artist || f.artist || '',
    type: base.type || f.typeAuto || '',
    rarity: base.rarity || f.rarity || '',
    img: f.img || (base.imgFrom && DB[base.imgFrom] && DB[base.imgFrom].img) || null,
    page: f.page || '',
  };
}
function title(c) {
  const order = { 'zh-TW': ['zh', 'ja', 'en'], ja: ['ja', 'zh', 'en'], en: ['en', 'ja', 'zh'] };
  const picked = (order[state.lang] || order['zh-TW']).map(k => c[k]).find(Boolean);
  return picked || `${c.set} ${c.number}`.trim() || c.code;
}
const binder = () => state.binders.find(b => b.id === state.active) || state.binders[0];
const slotCount = l => (l === '2x2' ? 4 : 9);
/* 窄螢幕一次只顯示一頁 */
const isNarrow = () => window.innerWidth < 820;
const pageStep = () => (isNarrow() ? 1 : 2);

/* ---------- 載入快照 ---------- */
async function boot() {
  try {
    const res = await fetch(DATA_URL, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    state = await res.json();
  } catch (e) {
    spread.innerHTML = `<p class="hint">讀不到 ${DATA_URL}：${esc(e.message)}<br>
      用編輯頁的「匯出 JSON」產生檔案，改名成 binder.json 放進 data/ 即可。<br>
      （用 file:// 直接開這頁會被瀏覽器擋，請用 GitHub Pages 或本機 server）</p>`;
    return;
  }
  state.lang = state.lang || 'zh-TW';
  zoom = state.zoom || 1;
  if (!state.binders || !state.binders.length) {
    spread.innerHTML = '<p class="hint">快照裡沒有任何卡冊。</p>';
    return;
  }
  if (!state.binders.some(b => b.id === state.active)) state.active = state.binders[0].id;
  $('#langSelect').value = state.lang;
  wire();
  render();
}

/* ---------- 畫面 ---------- */
function render() {
  $('#binderSelect').innerHTML = state.binders
    .map(b => `<option value="${b.id}" ${b.id === state.active ? 'selected' : ''}>${esc(b.name)}</option>`)
    .join('');
  renderSpread();
}

function renderSpread() {
  const b = binder();
  const total = b.pages.length;
  const step = pageStep();
  if (b.cursor === undefined) b.cursor = 0;
  if (b.cursor >= total) b.cursor = Math.max(0, total - step);
  if (step === 2 && b.cursor % 2 === 1) b.cursor -= 1;

  const left = b.pages[b.cursor];
  const right = step === 2 ? b.pages[b.cursor + 1] : null;
  $('#pageLabel').textContent = total ? `/ 共 ${total} 頁` : '尚無頁面';

  const jump = $('#pageJump');
  jump.innerHTML = b.pages.map((p, i) => {
    const nm = p.name && !/^第 \d+ 頁$/.test(p.name) ? `　${p.name}` : '';
    return `<option value="${i}">第 ${i + 1} 頁${esc(nm)}</option>`;
  }).join('');
  jump.value = String(b.cursor);
  jump.onchange = e => { const i = +e.target.value; b.cursor = pageStep() === 2 ? i - (i % 2) : i; renderSpread(); };

  spread.innerHTML = '';
  const body = el('div', 'binder-body' + (step === 1 ? ' single' : ''));
  if (left) body.appendChild(pageEl(left, b.cursor));
  if (step === 2) {
    const rings = el('div', 'rings');
    for (let i = 0; i < 6; i++) rings.appendChild(el('div', 'ring'));
    body.appendChild(rings);
    body.appendChild(right ? pageEl(right, b.cursor + 1) : ghostPage(b.layout));
  }
  spread.appendChild(body);
  applyZoom();
}

function ghostPage(layout) {
  const p = el('div', 'page empty-slot-page');
  p.dataset.layout = layout || '3x3';
  for (let i = 0; i < slotCount(layout); i++) p.appendChild(el('div', 'slot'));
  return p;
}

function pageEl(page, index) {
  const b = binder();
  const p = el('div', 'page');
  p.dataset.layout = b.layout || '3x3';

  const meta = el('div', 'page-meta');
  const no = document.createElement('span');
  no.textContent = `P${index + 1}`;
  const name = document.createElement('span');
  name.className = 'ptitle-ro';
  name.textContent = page.name || `第 ${index + 1} 頁`;
  const filled = document.createElement('span');
  filled.textContent = `${page.slots.filter(Boolean).length}/${page.slots.length}`;
  meta.append(no, name, filled);
  p.appendChild(meta);

  page.slots.forEach((code, i) => {
    const slot = el('div', 'slot');
    const n = el('span', 'slot-no');
    n.textContent = i + 1;
    slot.appendChild(n);
    if (code) slot.appendChild(cardEl(code));
    p.appendChild(slot);
  });
  return p;
}

/* 球閃卡的鍍膜遮罩：普通球 → 彩虹，大師球 → 紫粉（CSS 畫，不動圖檔） */
function ballFx(d, c) {
  const ids = c.labels || [];
  if (ids.includes('ball')) d.classList.add('fx-ball');
  if (ids.includes('ballMaster')) d.classList.add('fx-ball', 'fx-ball-master');
}

function cardEl(code) {
  const c = card(code);
  const d = el('div', 'card');
  d.dataset.code = code;
  d.title = `${title(c)}\n${c.set} ${c.number}`;
  if (c.status === 'wanted') d.classList.add('wanted');
  if (c.notFound) d.classList.add('notfound');
  ballFx(d, c);

  if (c.img) {
    const img = document.createElement('img');
    img.src = c.img;
    img.alt = title(c);
    img.loading = 'lazy';
    img.onerror = () => { d.classList.add('placeholder'); img.remove(); d.prepend(phBody(c)); };
    d.appendChild(img);
  } else {
    d.classList.add('placeholder');
    d.appendChild(phBody(c));
  }

  const tags = el('span', 'card-tags');
  if (c.rarity) {
    const t = el('span', 'tag');
    t.textContent = c.rarity;
    t.style.color = rarityColor(c.rarity);
    tags.appendChild(t);
  }
  const lb = el('span', 'lang-badge');
  lb.textContent = c.lang === 'zh-TW' ? '中' : '日';
  tags.appendChild(lb);
  d.appendChild(tags);

  if (c.status === 'wanted') {
    const w = el('span', 'want-badge');
    w.textContent = '缺';
    d.appendChild(w);
  }
  if (c.labels && c.labels.length) {
    const wrap = el('div', 'chips-mini');
    c.labels.forEach(id => {
      const l = labelOf(id);
      if (!l) return;
      const m = el('span', 'chip-mini');
      m.textContent = l.name;
      m.style.color = l.color;
      wrap.appendChild(m);
    });
    d.appendChild(wrap);
  }

  d.addEventListener('click', () => openPreview(code));
  return d;
}

function phBody(c) {
  const b = el('div', 'ph-body');
  b.appendChild(el('div', 'ph-dot'));
  const n = el('div', 'ph-name'); n.textContent = title(c);
  const k = el('div', 'ph-code'); k.textContent = `${c.set} ${c.number}`.trim() || c.code;
  b.append(n, k);
  return b;
}

/* ---------- 翻頁 ---------- */
function flip(dir) {
  const b = binder();
  const next = b.cursor + dir * pageStep();
  if (next < 0 || next >= b.pages.length) return false;

  const src = spread.querySelector('.binder-body');
  const snap = src ? { node: src.cloneNode(true), rect: src.getBoundingClientRect() } : null;

  b.cursor = next;
  renderSpread();
  if (snap) animateFlip(snap, dir);
  return true;
}
function animateFlip({ node, rect }, dir) {
  node.classList.add('flip-clone');
  // CSS zoom 會把 left/top 一起放大，座標要先除回去
  node.style.left = (rect.left / zoom) + 'px';
  node.style.top = (rect.top / zoom) + 'px';
  node.style.zoom = zoom;
  node.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
  document.body.appendChild(node);
  const a = node.animate([
    { transform: 'perspective(2600px) rotateY(0deg)', filter: 'brightness(1)', opacity: 1 },
    { transform: `perspective(2600px) rotateY(${dir > 0 ? -82 : 82}deg)`, filter: 'brightness(.4)', opacity: .15 },
  ], { duration: 340, easing: 'cubic-bezier(.4,.0,.6,1)' });
  a.onfinish = a.oncancel = () => node.remove();
  setTimeout(() => node.remove(), 800);
}

/* ---------- 縮放 ---------- */
function applyZoom() {
  spread.style.setProperty('--z', zoom);
  $('#zoomLabel').textContent = Math.round(zoom * 100) + '%';
}
function setZoom(z) { zoom = Math.min(2, Math.max(0.4, Math.round(z * 100) / 100)); applyZoom(); }

/* ---------- 大圖預覽（唯讀） ---------- */
let pvZoom = 1, pvX = 0, pvY = 0;
function applyPv() {
  $('#pvImg').style.transform = `translate(${pvX}px, ${pvY}px) scale(${pvZoom})`;
  $('#pvZoom').textContent = Math.round(pvZoom * 100) + '%';
}
function resetPv() { pvZoom = 1; pvX = pvY = 0; applyPv(); }
function closePreview() { $('#preview').hidden = true; }

function openPreview(code) {
  const c = card(code);
  const img = $('#pvImg');
  if (c.img) { img.src = c.img; img.style.display = ''; }
  else { img.removeAttribute('src'); img.style.display = 'none'; }
  resetPv();

  const inBinders = state.binders.filter(b => b.pages.some(p => p.slots.includes(code)));
  const row = (k, v) => `<div class="row"><span>${k}</span><b>${esc(v)}</b></div>`;
  const cp = (key, label, value) =>
    `<div class="cp-row"><label>${label}</label>
       <span class="cp-val${value ? '' : ' empty'}" data-val="${esc(value || '')}"
             title="${value ? '點一下複製' : '尚未填寫'}">${esc(value || '—')}</span></div>`;

  $('#pvInfo').innerHTML = `
    <h3>${esc(title(c))}</h3>
    <div class="sub">
      ${esc(c.set)} ${esc(c.number)}
      ${c.rarity ? `<span class="sub-tag" style="color:${rarityColor(c.rarity)}">${esc(c.rarity)}</span>` : ''}
      ${typeOf(c.type) ? `<span class="sub-tag"><i class="dot" style="background:${typeOf(c.type).color}"></i>${esc(typeOf(c.type).name)}</span>` : ''}
      <span class="sub-tag">${c.lang === 'zh-TW' ? '中' : '日'}</span>
    </div>
    <div class="preview-btns top">
      ${c.page ? `<a class="btn" href="${esc(c.page)}" target="_blank" rel="noreferrer">遊遊亭 ↗</a>` : ''}
      <button id="pvClose2" class="btn">關閉</button>
    </div>

    <h4>名稱（點文字即複製）</h4>
    ${cp('en', '英文', c.en)}
    ${cp('ja', '日文', c.ja)}
    ${cp('zh', '繁中', c.zh)}
    ${cp('code', '代碼', c.code)}
    ${cp('artist', '繪師', c.artist)}

    <h4>資訊</h4>
    ${row('set / 卡號', `${c.set} ${c.number}`.trim() || '—')}
    ${row('卡面語言', c.lang === 'zh-TW' ? '繁中版' : '日版')}
    ${row('狀態', c.notFound ? '找不到' : (c.status === 'wanted' ? '缺' : '已有'))}
    <div class="row"><span>已放進</span><b>${inBinders.length
      ? inBinders.map(b => `<span class="in-binder">${esc(b.name)}</span>`).join(' ') : '尚未放入任何卡冊'}</b></div>
    <div class="chips" id="pvChips"></div>
  `;

  const chips = $('#pvChips');
  (c.labels || []).forEach(id => {
    const l = labelOf(id);
    if (!l) return;
    const s = el('span', 'chip on');
    s.style.color = l.color;
    const dot = el('span', 'dot');
    dot.style.background = l.color;
    const t = document.createElement('span');
    t.textContent = l.name;
    t.style.color = 'var(--text)';
    s.append(dot, t);
    chips.appendChild(s);
  });

  $('#pvInfo').querySelectorAll('.cp-val').forEach(span => {
    span.onclick = () => {
      if (!span.dataset.val) return;
      copyText(span.dataset.val);
      span.classList.add('copied');
      setTimeout(() => span.classList.remove('copied'), 900);
    };
  });
  $('#pvClose2').onclick = closePreview;
  $('#preview').hidden = false;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); ta.remove();
  }
  toast('已複製');
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

/* ---------- 事件 ---------- */
function wire() {
  $('#binderSelect').onchange = e => { state.active = e.target.value; render(); };
  $('#langSelect').onchange = e => { state.lang = e.target.value; render(); };
  $('#btnZoomIn').onclick = () => setZoom(zoom + 0.1);
  $('#btnZoomOut').onclick = () => setZoom(zoom - 0.1);
  $('#btnZoomReset').onclick = () => setZoom(1);
  $('#btnZoomLock').onclick = () => {
    zoomLocked = !zoomLocked;
    const b = $('#btnZoomLock');
    b.textContent = zoomLocked ? '🔒' : '🔓';
    b.classList.toggle('locked', zoomLocked);
  };
  $('#btnZoomFit').onclick = () => {
    const body = spread.querySelector('.binder-body');
    if (!body) return;
    const r = body.getBoundingClientRect();
    setZoom(Math.min((spread.clientWidth - 48) / (r.width / zoom), (spread.clientHeight - 48) / (r.height / zoom)));
  };

  const stage = document.querySelector('.stage');
  const sideOf = ev => {
    const r = spread.getBoundingClientRect();
    return ev.clientX < r.left + r.width / 2 ? -1 : 1;
  };
  spread.addEventListener('click', ev => { if (ev.target === spread) flip(sideOf(ev)); });
  spread.addEventListener('mousemove', ev => {
    const blank = ev.target === spread;
    spread.classList.toggle('zone-hover', blank);
    const dir = blank ? sideOf(ev) : 0;
    stage.classList.toggle('hint-left', dir === -1);
    stage.classList.toggle('hint-right', dir === 1);
  });
  spread.addEventListener('mouseleave', () => {
    spread.classList.remove('zone-hover');
    stage.classList.remove('hint-left', 'hint-right');
  });

  let wheelLock = 0;
  spread.addEventListener('wheel', ev => {
    const dx = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : (ev.shiftKey ? ev.deltaY : 0);
    if (!dx) {                                   // 直向滾輪＝縮放（鎖住時不動）
      if (zoomLocked) return;
      ev.preventDefault();
      setZoom(zoom + (ev.deltaY < 0 ? 0.1 : -0.1));
      return;
    }
    if (Math.abs(dx) < 12) return;
    ev.preventDefault();
    const now = Date.now();
    if (now - wheelLock < 350) return;
    wheelLock = now;
    flip(dx > 0 ? 1 : -1);
  }, { passive: false });

  let tx = null, ty = null;
  spread.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1) return;
    tx = ev.touches[0].clientX; ty = ev.touches[0].clientY;
  }, { passive: true });
  spread.addEventListener('touchend', ev => {
    if (tx === null) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - tx, dy = t.clientY - ty;
    tx = ty = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) flip(dx < 0 ? 1 : -1);
  }, { passive: true });

  window.addEventListener('keydown', ev => {
    if (/input|textarea|select/i.test(ev.target.tagName)) return;
    if (ev.key === 'Escape') closePreview();
    else if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); flip(1); }
    else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); flip(-1); }
  });

  $('#preview').addEventListener('click', ev => { if (ev.target === $('#preview')) closePreview(); });

  const pv = $('#pvStage');
  pv.addEventListener('wheel', ev => {
    ev.preventDefault();
    const prev = pvZoom;
    pvZoom = Math.min(6, Math.max(1, pvZoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    if (pvZoom === 1) pvX = pvY = 0;
    else {
      const r = pv.getBoundingClientRect();
      const cx = ev.clientX - (r.left + r.width / 2), cy = ev.clientY - (r.top + r.height / 2);
      const k = pvZoom / prev;
      pvX = cx - (cx - pvX) * k;
      pvY = cy - (cy - pvY) * k;
    }
    applyPv();
  }, { passive: false });
  let drag = false, sx = 0, sy = 0;
  pv.addEventListener('pointerdown', ev => {
    if (pvZoom <= 1) return;
    drag = true; sx = ev.clientX - pvX; sy = ev.clientY - pvY;
    pv.classList.add('panning'); pv.setPointerCapture(ev.pointerId);
  });
  pv.addEventListener('pointermove', ev => {
    if (!drag) return;
    pvX = ev.clientX - sx; pvY = ev.clientY - sy;
    applyPv();
  });
  ['pointerup', 'pointercancel'].forEach(e => pv.addEventListener(e, () => {
    drag = false; pv.classList.remove('panning');
  }));
  pv.addEventListener('dblclick', resetPv);
}

boot();
})();
