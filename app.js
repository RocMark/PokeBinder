/* 寶可夢卡冊 — 本機 binder 管理
 * 資料存 localStorage；圖片由 fetch-cards.mjs 抓進 images/ 並寫出 cards.js
 * set 代碼帶 F = 繁中版（遊遊亭只有日版，圖以同號日版代用，卡面語言另標）
 */
(() => {
'use strict';

const LS_KEY = 'pkmn-binder-v2';
const DEFAULT_PAGES = 20;          // 新卡冊預設頁數（必須在 load() 之前宣告，否則 TDZ）
/* 卡池分群：卡片用 card.pool 指定屬於哪個卡池，預設 main。
 * 卡池只影響左側清單怎麼分，每本卡冊都能從任何卡池挑卡（切卡池就看得到）。*/
/* 大山卡冊的排列順序（必須在 load() 之前宣告，否則 TDZ） */
const OOYAMA_ORDER = [
  'oy-m6a-037', 'oy-sm9-099', 'oy-s8a-025', 'oy-smp-099', 'oy-sv11b-029',
  'oy-sv2a-122', 'oy-sm12-050', 'oy-sm10-035', 'oy-sm2l-011', 'oy-sm7-078',
  'oy-sm7a-044', 'oy-sm7b-041', 'oy-sm1m-025', 'oy-sml-017', 'oy-sm3n-016',
  'oy-sv11b-028', 'oy-smp-298', 'oy-sm4s-003', 'oy-sm4a-005', 'oy-sm5s-006',
  'oy-sm5m-021', 'oy-sm2k-017', 'oy-sm3h-035', 'oy-cp6-101', 'oy-xy10-008',
  'oy-cp5-005', 'oy-xy11-001', 'oy-xy9-039',
];

const SABOTERI = ['m7-051', 'm1l-053', 'm1s-028', 'm2-066', 'm4-018', 'm5-061', 'm3-025', 'm6-053'];
const DEFAULT_POOLS = [
  { id: 'main',  name: '主卡池' },
  { id: 'group', name: '組圖' },
  { id: 'p30',   name: '30th皮卡丘' },
  { id: 'oyama', name: '大山 OOYAMA' },
  { id: 'arPool', name: 'AR 卡池' },
  { id: 'highValue', name: '高價卡池' },
  { id: 'wantPool', name: '想要的卡池' },
  { id: 'normalPool', name: '普卡卡池' },
  { id: 'triage', name: '待整理卡池' },
];
const ZOOM_MIN = 0.4, ZOOM_MAX = 2;
const DB = window.CARD_DB || {};   // cards.js 注入：{ code: {ja, img, set, number, rarity, ...} }

/* ---------- 預設標籤（zh-TW） ---------- */
const SEED_LABELS = [
  { id: 'ball',       name: '普通球閃',  color: '#ffcb05' },
  { id: 'ballMaster', name: '大師球閃',  color: '#b06bff' },
  { id: 'mirror',     name: '鏡閃',      color: '#7fd1b9' },
  { id: 'pokemonGo', name: '寶可夢GO',  color: '#4fa3ff' },
  { id: 'ar',        name: '異圖',      color: '#9b7bff' },
  { id: 'p30',       name: '30th皮卡丘', color: '#ffe066' },
  { id: 'vunion',    name: 'V-UNION',  color: '#ffb703' },
  { id: 'collector', name: '收藏家組合', color: '#e0a3ff' },
  { id: 'notFound',  name: '找不到',    color: '#ff6b6b' },
];

/* 屬性（寶可夢卡能量屬性）。遊遊亭沒有這個欄位，所以由使用者在卡片面板點選 */
const TYPES = [
  { id: 'grass',    name: '草',   color: '#5fbf6a' },
  { id: 'fire',     name: '火',   color: '#ff6b4a' },
  { id: 'water',    name: '水',   color: '#4fa3ff' },
  { id: 'lightning',name: '雷',   color: '#ffd23f' },
  { id: 'psychic',  name: '超',   color: '#c07bff' },
  { id: 'fighting', name: '鬥',   color: '#d9762b' },
  { id: 'darkness', name: '惡',   color: '#7b8794' },
  { id: 'metal',    name: '鋼',   color: '#9fb3c8' },
  { id: 'dragon',   name: '龍',   color: '#c9a227' },
  { id: 'fairy',    name: '妖',   color: '#ff8ac4' },
  { id: 'colorless',name: '無',   color: '#cfd6e0' },
  { id: 'trainer',  name: '訓練家', color: '#e07a5f' },
  { id: 'energy',   name: '能量', color: '#8ecae6' },
];
const typeOf = id => TYPES.find(t => t.id === id);

/* 文字 → 標籤 id（新增代碼時自動套用） */
const LABEL_ALIAS = {
  /* 只寫「球閃」一律當普通球（モンスターボール柄）；大師球要明寫 */
  ball: 'ball', 球閃: 'ball', 'ball閃': 'ball', 普通球閃: 'ball',
  monsterball: 'ball', モンスターボール: 'ball', 普通球: 'ball',
  ballmaster: 'ballMaster', masterball: 'ballMaster', 大師球閃: 'ballMaster',
  大師球: 'ballMaster', マスターボール: 'ballMaster',
  mirror: 'mirror', 鏡閃: 'mirror', ミラー: 'mirror', 'mirror仕様': 'mirror',
  pokemongo: 'pokemonGo', pokemon_go: 'pokemonGo', go: 'pokemonGo', 寶可夢go: 'pokemonGo',
  ar: 'ar', 異圖: 'ar',
  p30: 'p30', '30th': 'p30', '30thpikachu': 'p30', '30th皮卡丘': 'p30', '30picachu': 'p30',
  hyogonosuke: 'g2hyogonosuke', g2: 'g2hyogonosuke',
  teeziro: 'g3teeziro', g3: 'g3teeziro',
  secretstairway: 'secretStairway', stairway: 'secretStairway',
};

/* 舊存檔沒有的預設標籤補進去；cards 參照到的未知標籤也補一個 */
function ensureLabels(s) {
  s.labels = s.labels || [];
  const removed = new Set(s.removedLabels || []);
  // 舊存檔的「球閃」改名為「普通球閃」（大師球閃／鏡閃是另外兩個標籤）
  const oldBall = s.labels.find(l => l.id === 'ball' && l.name === '球閃');
  if (oldBall) oldBall.name = '普通球閃';
  SEED_LABELS.forEach(l => {
    if (!removed.has(l.id) && !s.labels.some(x => x.id === l.id)) s.labels.push({ ...l });
  });
  const known = new Set(s.labels.map(l => l.id));
  Object.values(s.cards || {}).forEach(c => {
    if (c.labels) c.labels = c.labels.filter(id => !removed.has(id));
    (c.labels || []).forEach(id => {
      if (!known.has(id)) { s.labels.push({ id, name: id, color: '#8e99ab' }); known.add(id); }
    });
  });
  return s;
}

/* ---------- 初始卡片 ---------- */
/* lang: 'ja' 日版 / 'zh-TW' 繁中版；srcVer = 遊遊亭取圖用的日版 set slug */
const SEED_CARDS = [
  { code:'m2a-ar-psyduck', set:'M2a',     srcVer:'m2a',   number:'199', rarity:'AR', lang:'ja',    ja:'コダック',  zh:'可達鴨',     labels:['ar'] },
  { code:'m5-ar-slowbro',  set:'M5',      srcVer:'m5',    number:'087', rarity:'AR', lang:'ja',    ja:'ヤドラン',  zh:'呆殼獸',     labels:['ar'] },
  { code:'m4-089',         set:'M4',      srcVer:'m4',    number:'089', rarity:'AR', lang:'ja',    ja:'ゼルネアス', zh:'哲爾尼亞斯', labels:['ar'] },
  { code:'m2f-081',        set:'M2F',     srcVer:'m2',    number:'081', rarity:'AR', lang:'zh-TW', ja:'ルンパッパ', zh:'樂天河童',   labels:['ar'] },

  { code:'sm9a-021',       set:'SM9a',    srcVer:'sm9a',  number:'021', rarity:'',   lang:'ja',    ja:'', zh:'', labels:[] },
  { code:'m2f-015',        set:'M2F',     srcVer:'m2',    number:'015', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:[] },
  { code:'sv4k-001',       set:'SV4K',    srcVer:'sv4k',  number:'001', rarity:'',   lang:'ja',    ja:'', zh:'', labels:[] },
  { code:'sv11w-f-014',    set:'SV11W F', srcVer:'sv11w', number:'014', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:['ball'] },
  { code:'sv11b-f-005',    set:'SV11B F', srcVer:'sv11b', number:'005', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:[] },
  { code:'sv11w-f-015',    set:'SV11W F', srcVer:'sv11w', number:'015', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:['ball'] },
  { code:'sv11w-f-060',    set:'SV11W F', srcVer:'sv11w', number:'060', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:['ball'] },
  { code:'sv11w-f-061',    set:'SV11W F', srcVer:'sv11w', number:'061', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:['ball'] },
  { code:'s10b-f-020',     set:'S10b F',  srcVer:'s10b',  number:'020', rarity:'',   lang:'zh-TW', ja:'', zh:'', labels:['pokemonGo'] },
  { code:'as5a-141',       set:'AS5a',    srcVer:'as5a',  number:'141', rarity:'',   lang:'ja',    ja:'', zh:'', labels:[] },
];

/* ---------- state ---------- */
let state = load();
let selected = null;
/* 三組篩選，每格三態：1 = 只看、-1 = 隱藏、沒有 = 不篩 */
const filters = { label: new Map(), type: new Map(), rarity: new Map() };
function cycleFilter(facet, key) {
  const m = filters[facet];
  const v = m.get(key);
  if (v === 1) m.set(key, -1);
  else if (v === -1) m.delete(key);
  else m.set(key, 1);
}
function facetPass(facet, values) {
  const m = filters[facet];
  if (!m.size) return true;
  const inc = [...m].filter(([, v]) => v === 1).map(([k]) => k);
  const exc = [...m].filter(([, v]) => v === -1).map(([k]) => k);
  if (exc.some(k => values.includes(k))) return false;
  if (inc.length && !inc.some(k => values.includes(k))) return false;
  return true;
}
let poolTab = 'all';          // all | owned | wanted | recent
let curPool = localStorage.getItem('pkmn-cur-pool') || 'all';   // 'all' 或 pool id
const RECENT_LIMIT = 40;      // 「最近」分頁最多列幾張
/* 放進本冊的卡預設從卡池隱藏；按「已放入」可以把它們叫回來 */
let showPlaced = localStorage.getItem('pkmn-show-placed') === '1';
/* 「缺」的卡遮蓋（灰階＋斜紋）：預設關閉，要看遮蓋自己按按鈕開 */
let wantMask = localStorage.getItem('pkmn-want-mask') === '1';

function applyWantMask() {
  document.body.classList.toggle('no-want-mask', !wantMask);
  const b = document.getElementById('btnWantMask');
  if (b) b.classList.toggle('on', wantMask);
}
let groupBy = 'none';         // none | set | label | status | lang | rarity
let collapsed = new Set();

function newPage(layout = '3x3', name = '') {
  return { id: uid(), name, slots: new Array(slotCount(layout)).fill(null) };
}
/* 一本卡冊只有一種尺寸；新卡冊預設 20 頁 */
function newBinder(name = '我的卡冊', layout = '3x3', pages = DEFAULT_PAGES) {
  return {
    id: uid(), name, layout, cursor: 0,
    pages: Array.from({ length: pages }, (_, i) => newPage(layout, `第 ${i + 1} 頁`)),
  };
}
/* cards.js（抓圖腳本產出）是卡池的來源：裡面有的卡自動進卡池，
 * 使用者在 UI 改過的欄位不會被覆蓋，只補沒有的欄位。*/
function mergeDB(cards, deleted = [], removedLabels = []) {
  const gone = new Set(deleted);
  const noLabel = new Set(removedLabels);
  const clean = ls => (ls || []).filter(x => !noLabel.has(x));
  Object.entries(DB).forEach(([code, d]) => {
    if (gone.has(code)) return;            // 使用者刪掉的卡不要再被 cards.js 塞回來
    if (!cards[code]) {
      cards[code] = {
        code,
        set: d.setDisp || (d.set || '').toUpperCase(),
        srcVer: d.set || '',
        number: (d.number || '').split('/')[0],
        rarity: d.rarity || '',
        lang: d.lang || 'ja',
        labels: clean(d.labels),
        status: d.status === 'wanted' ? 'wanted' : 'owned',
        ja: d.name || '',
        zh: d.zh || '',
        pool: d.pool || 'main',
        addedAt: Date.now(),
        notFound: !!d.notFound,
        reason: d.reason || '',
      };
    } else {
      const c = cards[code];
      if (!c.set) c.set = d.setDisp || (d.set || '').toUpperCase();
      if (!c.number) c.number = (d.number || '').split('/')[0];
      if (!c.rarity) c.rarity = d.rarity || '';
      if (!c.ja) c.ja = d.name || '';
      if (!c.zh) c.zh = d.zh || '';
      c.notFound = !!d.notFound;
      c.reason = d.reason || '';
      if (!(c.labels || []).length && clean(d.labels).length) c.labels = clean(d.labels);
    }
  });
  return cards;
}

/* 一次性：把 p30（30th 皮卡丘）依編號填進「第三本」卡冊，3x3、至少 20 頁。
 * 第三本不存在才新建；先前自動建的「皮卡丘 30th」若還在就收掉，避免重複。*/
function seedP30Binder(s) {
  if (s.seededP30v2) return s;
  s.seededP30v2 = true;
  if (!Object.keys(s.cards).some(c => (s.cards[c].labels || []).includes('p30'))) return s;

  const autoIdx = s.binders.findIndex(b => b.name === '皮卡丘 30th');
  let b = s.binders[2];
  if (!b) {
    b = autoIdx >= 0 ? s.binders[autoIdx] : newBinder('皮卡丘 30th', '3x3');
    if (autoIdx < 0) s.binders.push(b);
  } else if (autoIdx >= 0 && s.binders[autoIdx] !== b) {
    s.binders.splice(autoIdx, 1);          // 移除先前自動建的重複卡冊
  }

  b.layout = '3x3';
  while (b.pages.length < DEFAULT_PAGES) b.pages.push(newPage('3x3', `第 ${b.pages.length + 1} 頁`));
  fillBinderWithLabel(b, 'p30', s.cards);
  s.active = b.id;
  return s;
}

/* ---------- 卡池分群 ----------
 * 卡片用 card.pool 指定屬於哪個卡池，預設 main（主卡池）。
 * 卡池只影響左側清單怎麼分；每本卡冊還是能從任何卡池挑卡（切卡池就看得到）。*/
/* 一次性：把組圖卡冊裡的卡與 30th 皮卡丘各自分到自己的卡池 */
function seedPools(s) {
  s.pools = s.pools && s.pools.length ? s.pools : DEFAULT_POOLS.map(p => ({ ...p }));
  DEFAULT_POOLS.forEach(p => { if (!s.pools.some(x => x.id === p.id)) s.pools.push({ ...p }); });

  if (!s.seededPools) {
    s.seededPools = true;
    const gb = s.binders.find(b => b.name === '組圖卡冊');
    const inGroup = new Set();
    if (gb) gb.pages.forEach(p => p.slots.forEach(c => c && inGroup.add(c)));

    Object.entries(s.cards).forEach(([code, c]) => {
      if ((c.labels || []).includes('p30')) c.pool = 'p30';
      else if (inGroup.has(code)) c.pool = 'group';
      else if (!c.pool) c.pool = 'main';
    });
  }
  Object.values(s.cards).forEach(c => { if (!c.pool) c.pool = 'main'; });

  // 同名卡池合併（例如內建的「高價卡池」與你自己建的同名）：留第一個，其餘的卡併過去
  const seen = new Map();
  const drop = [];
  s.pools.forEach(p => {
    const key = (p.name || '').trim();
    if (seen.has(key)) drop.push({ from: p.id, to: seen.get(key) });
    else seen.set(key, p.id);
  });
  if (drop.length) {
    const map = Object.fromEntries(drop.map(d => [d.from, d.to]));
    Object.values(s.cards).forEach(c => { if (map[c.pool]) c.pool = map[c.pool]; });
    s.pools = s.pools.filter(p => !map[p.id]);
  }
  return s;
}

/* 一次性：徹底移除三個組圖標籤（頁面本身已經是分組，標籤多餘），卡片其他欄位不動 */
function dropGroupLabels(s) {
  if (s.groupLabelsGone2) return s;
  s.groupLabelsGone2 = true;
  const ids = ['g2hyogonosuke', 'g3teeziro', 'secretStairway'];
  s.removedLabels = [...new Set([...(s.removedLabels || []), ...ids])];   // 擋 cards.js 回填
  s.labels = (s.labels || []).filter(l => !ids.includes(l.id));
  Object.values(s.cards || {}).forEach(c => {
    if (c.labels) c.labels = c.labels.filter(x => !ids.includes(x));
  });
  return s;
}

/* 一次性：把「當前卡冊」排到最前面 */
function liftCurrentBinder(s) {
  if (s.liftedCurrent) return s;
  s.liftedCurrent = true;
  const i = (s.binders || []).findIndex(b => b.name === '當前卡冊');
  if (i > 0) s.binders.unshift(s.binders.splice(i, 1)[0]);
  return s;
}

/* 一次性：在組圖卡冊加兩頁御三家（每一直行一條進化線） */
function seedStarterPages(s) {
  if (s.seededStarters) return s;
  s.seededStarters = true;
  const b = s.binders.find(x => x.name === '組圖卡冊');
  if (!b) return s;

  const pages = [
    { name: '151 御三家', codes: ['sv2a-166', 'sv2a-168', 'sv2a-170',
                                 'sv2a-167', 'sv2a-169', 'sv2a-171',
                                 'sv2a-200', 'sv2a-201', 'sv2a-202'] },
    { name: '朱紫御三家', codes: ['sv1a-075', 'sv1a-078', 'sv1a-081',
                                 'sv1a-076', 'sv1a-079', 'sv1a-082',
                                 'sv1a-096', 'sv1a-097', 'sv1a-098'] },
  ];
  pages.forEach(p => {
    const codes = p.codes.filter(c => s.cards[c]);
    if (!codes.length) return;
    if (b.pages.some(x => x.name === p.name)) return;       // 已經有同名頁就不重複加
    // 先找完全空白的頁來用，沒有才新增
    let page = b.pages.find(x => x.slots.every(v => !v));
    if (!page) { page = newPage(b.layout, p.name); b.pages.push(page); }
    page.name = p.name;
    page.slots = new Array(slotCount(b.layout)).fill(null);
    codes.slice(0, page.slots.length).forEach((c, i) => page.slots[i] = c);
  });
  return s;
}

/* 一次性：SV8a F 030（水伊布繁中）改標想要 */
function seedSv8aWanted(s) {
  if (s.seededSv8aWanted) return s;
  s.seededSv8aWanted = true;
  if (s.cards['sv8a-f-030']) s.cards['sv8a-f-030'].status = 'wanted';
  return s;
}

/* 一次性：Saboteri 9 缺 1 —— 歸組圖卡池，並在組圖卡冊開一頁（左下第 9 張未出，留空） */
function seedSaboteri(s) {
  if (s.seededSaboteri) return s;
  s.seededSaboteri = true;
  const codes = SABOTERI.filter(c => s.cards[c]);
  if (!codes.length) return s;
  codes.forEach(c => s.cards[c].pool = 'group');

  const b = s.binders.find(x => x.name === '組圖卡冊');
  if (!b) return s;
  if (b.pages.some(p => p.name === 'Saboteri 9缺1')) return s;

  let page = b.pages.find(p => p.slots.every(v => !v));
  if (!page) { page = newPage(b.layout, 'Saboteri 9缺1'); b.pages.push(page); }
  page.name = 'Saboteri 9缺1';
  const n = slotCount(b.layout);
  page.slots = new Array(n).fill(null);
  // 左下（index 6）留空，其餘依序擺
  const order = [0, 1, 2, 3, 4, 5, 7, 8];
  codes.slice(0, order.length).forEach((c, i) => page.slots[order[i]] = c);
  return s;
}

/* 一次性：伊布球閃繁中版歸「想要的卡池」（含既有的水伊布 030）*/
function seedEeveeZh(s) {
  if (s.seededEeveeZh2) return s;
  s.seededEeveeZh2 = true;
  // 卡池可能被同名合併掉，先用名稱找回真正的 id
  const pool = (s.pools || []).find(p => p.id === 'wantPool')
            || (s.pools || []).find(p => (p.name || '').includes('想要'));
  const pid = pool ? pool.id : 'main';
  const zhName = { '125': '伊布', '030': '水伊布', '051': '雷伊布', '021': '火伊布', '062': '太陽伊布',
                   '092': '月亮伊布', '002': '葉伊布', '040': '冰伊布', '068': '仙子伊布' };
  Object.keys(s.cards).forEach(code => {
    if (!/^sv8af-eev-/.test(code) && code !== 'sv8a-f-030') return;
    const c = s.cards[code];
    c.pool = pid;
    c.status = 'wanted';
    c.labels = [...new Set([...(c.labels || []), 'ball'])];
    const n = (c.number || '').split('/')[0];
    if (zhName[n]) c.zh = zhName[n];
  });
  return s;
}

/* 一次性：把 cards.js 指定為 AR 卡池的卡歸位 */
function seedArPool(s) {
  if (s.seededArPool) return s;
  s.seededArPool = true;
  Object.entries(DB).forEach(([code, d]) => {
    if (d.pool === 'arPool' && s.cards[code]) s.cards[code].pool = 'arPool';
  });
  return s;
}

/* 一次性：大山卡池改名、清掉舊版卡表、建「大山 OOYAMA」卡冊並依 set／卡號排好 */
function seedOoyama(s) {
  if (s.seededOoyama2) return s;
  s.seededOoyama2 = true;

  const pool = (s.pools || []).find(p => p.id === 'oyama');
  if (pool) pool.name = '大山 OOYAMA';

  // 舊版大山卡（代碼不是 oy- 開頭、也已從 cards.js 移除）直接刪掉
  Object.entries(s.cards).forEach(([code, c]) => {
    if (c.pool === 'oyama' && !code.startsWith('oy-') && !DB[code]) {
      delete s.cards[code];
      s.deleted = [...new Set([...(s.deleted || []), code])];
      s.binders.forEach(b => b.pages.forEach(p =>
        p.slots.forEach((x, i) => { if (x === code) p.slots[i] = null; })));
    }
  });

  const codes = Object.keys(s.cards)
    .filter(c => s.cards[c].pool === 'oyama')
    .sort((a, b) => sortKeyOf(a, s.cards).localeCompare(sortKeyOf(b, s.cards)));
  if (!codes.length) return s;

  let b = s.binders.find(x => x.name === '大山 OOYAMA');
  if (!b) { b = newBinder('大山 OOYAMA', '3x3'); s.binders.push(b); }
  b.layout = '3x3';
  while (b.pages.length < DEFAULT_PAGES) b.pages.push(newPage('3x3', `第 ${b.pages.length + 1} 頁`));
  const n = slotCount('3x3');
  b.pages.forEach(p => p.slots = new Array(n).fill(null));
  codes.forEach((c, i) => { b.pages[Math.floor(i / n)].slots[i % n] = c; });
  return s;
}

function seedOoyamaOrder(s) {
  if (s.seededOoyamaOrder) return s;
  s.seededOoyamaOrder = true;
  const b = s.binders.find(x => x.name === '大山 OOYAMA');
  if (!b) return s;

  const known = OOYAMA_ORDER.filter(c => s.cards[c]);
  const rest = Object.keys(s.cards)
    .filter(c => s.cards[c].pool === 'oyama' && !known.includes(c))
    .sort((x, y) => sortKeyOf(x, s.cards).localeCompare(sortKeyOf(y, s.cards)));
  const codes = [...known, ...rest];

  const n = slotCount(b.layout);
  while (b.pages.length < Math.max(DEFAULT_PAGES, Math.ceil(codes.length / n))) {
    b.pages.push(newPage(b.layout, `第 ${b.pages.length + 1} 頁`));
  }
  b.pages.forEach(p => p.slots = new Array(n).fill(null));
  codes.forEach((c, i) => { b.pages[Math.floor(i / n)].slots[i % n] = c; });
  b.cursor = 0;
  return s;
}

/* 一次性：把已知繪師填進卡片（組圖卡冊的前兩頁就是依繪師分的） */
function seedArtists(s) {
  if (s.seededArtists2) return s;
  s.seededArtists2 = true;
  const b = s.binders.find(x => x.name === '組圖卡冊');
  if (!b) return s;
  // 用「頁名包含繪師名」比對，使用者自己改過頁名也抓得到
  const KNOWN = ['HYOGONOSUKE', 'Teeziro'];
  b.pages.forEach(p => {
    const artist = KNOWN.find(a => (p.name || '').toLowerCase().includes(a.toLowerCase()));
    if (!artist) return;
    p.slots.forEach(code => {
      if (code && s.cards[code] && !s.cards[code].artist) s.cards[code].artist = artist;
    });
  });
  return s;
}

/* 一次性：建「組圖卡冊」3x3，每頁一組。
 * P1 第2組 HYOGONOSUKE(9) / P2 第3組 Teeziro(9) / P3 Secret Stairway(6)
 * P4 皮卡丘 V-UNION：4 片擺成左上 2x2 區塊（slot 0,1,3,4）才拼得出圖。
 * 放完就把三個「組圖」標籤刪掉（頁面本身已經是分組）。*/
function seedGroupBinder(s) {
  if (s.seededGroups) return s;
  s.seededGroups = true;

  const byLabel = id => Object.keys(s.cards)
    .filter(c => (s.cards[c].labels || []).includes(id))
    .sort((x, y) => sortKeyOf(x, s.cards).localeCompare(sortKeyOf(y, s.cards)));

  const plan = [
    { label: 'g2hyogonosuke', slots: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    { label: 'g3teeziro',     slots: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    { label: 'secretStairway',slots: [0, 1, 2, 3, 4, 5, 6, 7, 8] },
    { label: 'vunion',        slots: [0, 1, 3, 4] },
  ];
  if (!plan.some(p => byLabel(p.label).length)) return s;

  const b = newBinder('組圖卡冊', '3x3');
  s.binders.push(b);
  plan.forEach((p, i) => {
    const codes = byLabel(p.label);
    const names = { g2hyogonosuke: '第2組 HYOGONOSUKE', g3teeziro: '第3組 Teeziro',
                    secretStairway: 'Secret Stairway', vunion: '皮卡丘 V-UNION' };
    b.pages[i].name = names[p.label];
    codes.forEach((code, j) => {
      if (j >= p.slots.length) return;
      b.pages[i].slots[p.slots[j]] = code;
      s.cards[code].binder = b.id;
    });
  });

  // 三個組圖標籤收工，從標籤清單與卡片上一起移除（V-UNION 標籤保留）
  ['g2hyogonosuke', 'g3teeziro', 'secretStairway'].forEach(id => {
    s.labels = s.labels.filter(l => l.id !== id);
    Object.values(s.cards).forEach(c => {
      if (c.labels) c.labels = c.labels.filter(x => x !== id);
    });
  });

  s.active = b.id;
  return s;
}

function defaultState() {
  const cards = {};
  SEED_CARDS.forEach(c => cards[c.code] = { status: 'owned', ...c, labels: [...(c.labels || [])] });
  mergeDB(cards);
  return seedEeveeZh(seedSv8aWanted(seedSaboteri(seedArPool(seedOoyamaOrder(seedOoyama(seedStarterPages(seedPools(liftCurrentBinder(dropGroupLabels(seedArtists(seedGroupBinder(seedP30Binder(ensureLabels({
    cards,
    labels: SEED_LABELS.map(l => ({ ...l })),
    binders: [newBinder('我的卡冊', '3x3')],
    active: null,
    lang: 'zh-TW',
    zoom: 1,
  }))))))))))))));
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (!s || !s.binders || !s.binders.length) return defaultState();
    s.labels = s.labels || SEED_LABELS.map(l => ({ ...l }));
    s.lang = s.lang || 'zh-TW';
    s.zoom = s.zoom || 1;
    // 舊存檔：尺寸原本綁在每一頁 → 升級成綁整本（取第一頁的尺寸）
    s.binders.forEach(b => {
      if (!b.layout) b.layout = (b.pages[0] && b.pages[0].layout) || '3x3';
      const n = slotCount(b.layout);
      b.pages.forEach((p, i) => {
        if (p.name === undefined) p.name = `第 ${i + 1} 頁`;
        delete p.layout;
        if (p.slots.length !== n) {
          const keep = p.slots.filter(Boolean).slice(0, n);
          p.slots = new Array(n).fill(null);
          keep.forEach((c, j) => p.slots[j] = c);
        }
      });
    });
    Object.values(s.cards).forEach(c => {
      if (!c.labels) c.labels = [];
      if (!c.status) c.status = 'owned';
    });
    // 卡池改成每本獨立：已放進某本的卡歸那本，其餘維持「未分配」
    if (!s.poolSplit) {
      s.poolSplit = true;
      const owner = {};
      s.binders.forEach(b => b.pages.forEach(p => p.slots.forEach(c => { if (c) owner[c] = b.id; })));
      Object.entries(s.cards).forEach(([code, c]) => { if (c.binder === undefined) c.binder = owner[code] || ''; });
    }
    s.deleted = s.deleted || [];
    s.removedLabels = s.removedLabels || [];
    mergeDB(s.cards, s.deleted, s.removedLabels);
    ensureLabels(s);
    return seedEeveeZh(seedSv8aWanted(seedSaboteri(seedArPool(seedOoyamaOrder(seedOoyama(seedStarterPages(seedPools(liftCurrentBinder(dropGroupLabels(seedArtists(seedGroupBinder(seedP30Binder(s)))))))))))));
  } catch (e) {
    console.warn('load failed, reset', e);
    return defaultState();
  }
}
function save() {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
  syncToFile();
}

/* 若是透過 server.cjs 開的（http://localhost…），改動自動寫回 data/binder.json，
 * 讓唯讀頁 view.html 與 git 裡的快照跟著更新。用 file:// 開則略過。*/
let syncTimer = null, syncWarned = false;
let allowSync = false;          // 開頁的第一次 render 不寫檔，避免覆蓋掉硬碟上的資料
function syncToFile() {
  if (!allowSync) return;
  if (!/^https?:$/.test(location.protocol)) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(async () => {
    try {
      const res = await fetch('/api/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      setSyncBadge('已同步到 data/binder.json', true);
    } catch (e) {
      if (!syncWarned) {
        syncWarned = true;
        toast('自動存檔失敗（沒跑 server.cjs？）改用「匯出 JSON」');
      }
      setSyncBadge('未同步', false);
    }
  }, 800);
}
function setSyncBadge(text, ok) {
  const b = $('#syncBadge');
  if (!b) return;
  b.hidden = false;
  b.textContent = ok ? '✓ 已存檔' : '⚠ 未存檔';
  b.title = text;
  b.classList.toggle('bad', !ok);
}

/* 這四個在 load() 期間就會被呼叫 → 必須用 function 宣告（有 hoisting），
 * 寫成 const 箭頭函式會踩 TDZ：Cannot access 'uid' before initialization */
function uid() { return Math.random().toString(36).slice(2, 9); }
function slotCount(l) { return l === '2x2' ? 4 : 9; }
function binder() { return state.binders.find(b => b.id === state.active) || state.binders[0]; }
function labelOf(id) { return state.labels.find(l => l.id === id); }

/* ---------- 卡片資料：合併 cards.js 抓回來的圖 ---------- */
function card(code) {
  const base = state.cards[code] ||
    { code, set: '', number: '', rarity: '', lang: 'ja', labels: [], status: 'owned' };
  const f = DB[code] || {};
  return {
    ...base,
    ja: base.ja || f.nameJa || f.name || '',
    en: base.en || f.nameEn || '',
    zh: base.zh || f.nameZhAuto || '',
    artist: base.artist || f.artist || '',
    type: base.type || f.typeAuto || '',
    // 複製出來的分身沒有自己的圖檔，借用本尊的
    img: f.img || (base.imgFrom && DB[base.imgFrom] && DB[base.imgFrom].img) || null,
    srcSet: f.set || '',
    srcNumber: f.number || '',
    page: f.page || '',
    rarity: base.rarity || f.rarity || '',
  };
}
/* 顯示用卡名：依語言設定挑主要語言，沒有就往後遞補 */
function title(c) {
  const order = { 'zh-TW': ['zh', 'ja', 'en'], ja: ['ja', 'zh', 'en'], en: ['en', 'ja', 'zh'] };
  const picked = (order[state.lang] || order['zh-TW']).map(k => c[k]).find(Boolean);
  return picked || `${c.set} ${c.number}`.trim() || c.code;
}

/* ---------- 已放置 / 卡池 ----------
 * 卡池是全域共用的「卡片目錄」：每本卡冊看到的清單完全一樣，
 * 同一張卡可以同時放進多本卡冊（卡片不會因為被放進某本而從卡池消失）。*/
function placedIn(b) {
  const s = new Set();
  b.pages.forEach(p => p.slots.forEach(c => c && s.add(c)));
  return s;
}
function placedCodes() {
  const s = new Set();
  state.binders.forEach(b => b.pages.forEach(p => p.slots.forEach(c => c && s.add(c))));
  return s;
}
function poolCodes() { return Object.keys(state.cards); }
/* 這張卡是否已經放在目前這本卡冊的某一格 */
function inCurrentBinder(code) { return placedIn(binder()).has(code); }

/* ---------- DOM ---------- */
const $ = s => document.querySelector(s);
const spread = $('#spread');
const poolEl = $('#pool');

/* ---------- render ---------- */
function render() {
  if (!state.active || !state.binders.some(b => b.id === state.active))
    state.active = state.binders[0].id;
  $('#langSelect').value = state.lang;
  renderBinderSelect();
  renderPagerCtl();
  renderLabelBar();
  renderSpread();
  renderPool();
  renderStash();
  renderPending();
  save();
}

/* topbar 單一下拉：上半是卡冊、下半是卡池。
 * 選卡冊 → 看卡冊；選卡池 → 切到卡池瀏覽。旁邊的名稱欄可直接改名。 */
function renderCtx() {
  const counts = {};
  Object.values(state.cards).forEach(c => counts[c.pool || 'main'] = (counts[c.pool || 'main'] || 0) + 1);

  // 按鈕顯示目前所在位置
  const curLabel = galleryMode
    ? (curPool === 'all' ? '全部卡池'
       : (state.pools.find(p => p.id === curPool) || {}).name || '卡池')
    : binder().name;
  $('#ctxBtn').innerHTML = `${esc(curLabel)}<i>▾</i>`;

  const panel = $('#ctxPanel');
  panel.innerHTML = '';

  const addRow = (opts) => {
    const { label, sub, on, onPick, kind, index } = opts;
    const row = el('div', 'pj-row' + (on ? ' cur' : ''));
    if (kind) { row.draggable = true; row.dataset.kind = kind; row.dataset.i = index; }
    row.innerHTML =
      (kind ? `<span class="pj-grip" title="拖曳調整順序">⠿</span>` : `<span class="pj-grip" style="opacity:0">⠿</span>`) +
      `<span class="pj-name">${esc(label)}</span>` +
      (sub ? `<span class="pj-n">${esc(sub)}</span>` : '');
    row.onclick = ev => {
      if (ev.target.closest('.pj-grip')) return;
      $('#ctxSelect').classList.remove('open');
      onPick();
    };
    if (kind) {
      row.addEventListener('dragstart', ev => {
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', `${kind}:${index}`);
        row.classList.add('dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('dragover', ev => { ev.preventDefault(); row.classList.add('drop-to'); });
      row.addEventListener('dragleave', () => row.classList.remove('drop-to'));
      row.addEventListener('drop', ev => {
        ev.preventDefault();
        ev.stopPropagation();
        row.classList.remove('drop-to');
        const raw = ev.dataTransfer.getData('text/plain') || '';
        const [k, fromStr] = raw.split(':');
        if (k !== kind) return;                       // 卡冊只能跟卡冊換，卡池同理
        const from = +fromStr, to = index;
        if (from === to) return;
        const list = kind === 'b' ? state.binders : state.pools;
        list.splice(to, 0, list.splice(from, 1)[0]);
        save();
        render();
        toast(`已移到第 ${to + 1} 位`);
      });
    }
    panel.appendChild(row);
  };

  panel.appendChild(Object.assign(el('div', 'ctx-head'), { textContent: '卡冊' }));
  state.binders.forEach((b, i) => addRow({
    label: b.name, sub: `${b.pages.length} 頁`,
    on: !galleryMode && b.id === state.active, kind: 'b', index: i,
    onPick: () => {
      state.active = b.id;
      if (galleryMode) { galleryMode = false; localStorage.setItem('pkmn-gallery', '0'); applyGalleryMode(); }
      render();
      requestAnimationFrame(fitIfUnset);
    },
  }));

  panel.appendChild(Object.assign(el('div', 'ctx-head'), { textContent: '卡池' }));
  addRow({
    label: '全部卡池', sub: String(Object.keys(state.cards).length),
    on: galleryMode && curPool === 'all',
    onPick: () => pickPool('all'),
  });
  state.pools.forEach((p, i) => addRow({
    label: p.name, sub: String(counts[p.id] || 0),
    on: galleryMode && curPool === p.id, kind: 'p', index: i,
    onPick: () => pickPool(p.id),
  }));

  const nameBox = $('#ctxName');
  if (document.activeElement !== nameBox) {
    if (galleryMode) {
      const p = state.pools.find(x => x.id === curPool);
      nameBox.value = p ? p.name : '全部卡池';
      nameBox.disabled = !p;                       // 「全部卡池」不是真的卡池，不能改名
    } else {
      nameBox.value = binder().name;
      nameBox.disabled = false;
    }
  }
}

function renderBinderSelect() {
  renderCtx();
}

function renderPagerCtl() { /* 尺寸切換已移除；新卡冊建立時決定 2x2 或 3x3 */ }

/* 側邊欄常駐標籤列：一顆一顆點（只看／隱藏／取消），外加「全部」清掉標籤篩選 */
function renderLabelChipBar() {
  const bar = $('#labelBar');
  if (!bar) return;
  bar.innerHTML = '';

  const all = el('span', 'chip all-chip' + (filters.label.size ? ' off' : ' on'));
  all.textContent = `全部（${state.labels.length}）`;
  all.title = filters.label.size ? '清掉標籤篩選，看全部' : '目前就是全部';
  all.onclick = () => { filters.label.clear(); renderLabelBar(); renderPool(); };
  bar.appendChild(all);

  // 每個標籤標出這個卡池裡有幾張，0 張的淡出但仍可點
  const inPool = Object.keys(state.cards)
    .filter(c => curPool === 'all' || (state.cards[c].pool || 'main') === curPool);
  const n = {};
  inPool.forEach(c => (state.cards[c].labels || []).forEach(id => n[id] = (n[id] || 0) + 1));

  state.labels.forEach(l => {
    const s3 = filters.label.get(l.id) || 0;
    const c = chip({ ...l, name: `${l.name}${n[l.id] ? '（' + n[l.id] + '）' : ''}` }, s3);
    if (!n[l.id]) c.classList.add('empty');
    c.title = s3 === 1 ? '目前：只看這個標籤　再點＝隱藏'
            : s3 === -1 ? '目前：隱藏這個標籤　再點＝取消'
            : '點一下＝只看這個標籤';
    c.onclick = () => { cycleFilter('label', l.id); renderLabelBar(); renderPool(); };
    bar.appendChild(c);
  });
}

function renderLabelBar() {
  renderLabelChipBar();
  // 標籤（下拉裡那份，留著做新增／刪除標籤）
  fillChips($('#labelFilter'), 'label', state.labels, l => {
    const x = el('span', 'x');
    x.textContent = '×';
    x.title = '刪除標籤';
    x.onclick = ev => { ev.stopPropagation(); deleteLabel(l.id); };
    return x;
  });
  // 所在卡冊
  const bf = $('#binderFilter');
  const keepBf = bf.value;
  bf.innerHTML = `
    <option value="">卡冊：全部</option>
    <option value="none">未放入任何卡冊</option>
    <option value="other">已在其他卡冊</option>
    <option value="any">已放入任何卡冊</option>
    ${state.binders.map(b => `<option value="${b.id}">在「${esc(b.name)}」</option>`).join('')}`;
  bf.value = keepBf;
  bf.onchange = renderPool;

  // 屬性、稀有度：單選下拉。稀有度只列「目前選定卡池」裡真的有的
  fillSelect($('#typeSelect'), 'type', '屬性：全部', TYPES.map(t => [t.id, t.name]));
  const inPool = Object.keys(state.cards)
    .filter(c => curPool === 'all' || (state.cards[c].pool || 'main') === curPool);
  const counts = {};
  inPool.forEach(c => { const r = card(c).rarity; if (r) counts[r] = (counts[r] || 0) + 1; });
  // 已選的稀有度就算這池沒有也留著，不然下拉會跟實際套用的篩選對不上
  const picked = [...filters.rarity.keys()];
  picked.forEach(r => { if (!(r in counts)) counts[r] = 0; });
  const rs = Object.keys(counts).sort((a, b) => a.localeCompare(b));
  fillSelect($('#raritySelect'), 'rarity', '稀有度：全部',
    rs.map(r => [r, counts[r] ? `${r}（${counts[r]}）` : `${r}（這池沒有）`]));
  renderFilterSummary();
}

function fillSelect(sel, facet, allText, pairs) {
  const cur = [...filters[facet]].find(([, v]) => v === 1);
  sel.innerHTML = `<option value="">${allText}</option>` +
    pairs.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('');
  sel.value = cur ? cur[0] : '';
  sel.onchange = e => {
    filters[facet].clear();
    if (e.target.value) filters[facet].set(e.target.value, 1);
    renderLabelBar(); renderPool();
  };
}

/* 下拉按鈕上的數字 + 下方「目前套用」的標籤列 */
function renderFilterSummary() {
  const names = { label: id => (labelOf(id) || {}).name || id,
                  type: id => (typeOf(id) || {}).name || id,
                  rarity: id => id };
  const colors = { label: id => (labelOf(id) || {}).color || '#8e99ab',
                   type: id => (typeOf(id) || {}).color || '#8e99ab',
                   rarity: id => rarityColor(id) };
  document.querySelectorAll('.dd[data-facet]').forEach(dd => {
    const f = dd.dataset.facet;
    const n = filters[f].size;
    const badge = dd.querySelector('.dd-n');
    badge.textContent = n;
    badge.classList.toggle('show', n > 0);
  });
  const bar = $('#activeFilters');
  bar.innerHTML = '';
  Object.entries(filters).forEach(([f, m]) => {
    m.forEach((v, id) => {
      const c = chip({ id, name: (v === -1 ? '不看 ' : '') + names[f](id), color: colors[f](id) }, v);
      c.onclick = () => { m.delete(id); renderLabelBar(); renderPool(); };
      c.title = '點一下取消這個篩選';
      bar.appendChild(c);
    });
  });
}
function rarityColor(r) {
  const map = { C: '#9fb3c8', U: '#7fd1b9', R: '#6fa8ff', RR: '#9b7bff', RRR: '#b06bff',
    AR: '#ffcb05', SAR: '#ff8ac4', SR: '#ffa94d', UR: '#ffd700', MUR: '#ff6b6b',
    CHR: '#64d2ff', CSR: '#64ffd2', BWR: '#c0c0c0', HR: '#ff9f43' };
  return map[r] || '#8e99ab';
}
function fillChips(box, facet, items, extra) {
  box.innerHTML = '';
  items.forEach(it => {
    const state3 = filters[facet].get(it.id) || 0;
    const c = chip(it, state3);
    c.title = state3 === 1 ? '目前：只看　再點＝隱藏'
            : state3 === -1 ? '目前：隱藏　再點＝取消'
            : '點一下＝只看';
    c.onclick = () => { cycleFilter(facet, it.id); renderLabelBar(); renderPool(); };
    if (extra) c.appendChild(extra(it));
    box.appendChild(c);
  });
}
function chip(l, state3) {
  const cls = state3 === 1 ? 'on' : state3 === -1 ? 'ex' : 'off';
  const c = el('span', 'chip ' + cls);
  c.style.color = l.color;
  const d = el('span', 'dot' + (state3 === 1 ? ' ring' : ''));
  d.style.background = l.color;
  const t = document.createElement('span');
  t.textContent = l.name;
  t.style.color = 'var(--text)';
  c.append(d, t);
  return c;
}

/* 版面：auto 依視窗寬度、mobile 強制手機版、desktop 強制桌機版 */
let layoutMode = localStorage.getItem('pkmn-layout') || 'auto';
function isNarrow() {
  if (layoutMode === 'mobile') return true;
  if (layoutMode === 'desktop') return false;
  return window.innerWidth < 820;
}
function applyLayoutMode() {
  const narrow = isNarrow();
  document.body.classList.toggle('narrow', narrow);
  $('#segDesktop').classList.toggle('on', !narrow);
  $('#segMobile').classList.toggle('on', narrow);
}
function pageStep() { return isNarrow() ? 1 : 2; }

/* 目前卡池 + 所有篩選條件（分頁／卡冊／標籤／屬性／稀有度／搜尋）後的卡片清單 */
function filteredPoolCodes(placedNow = placedIn(binder())) {
  const q = ($('#poolSearch').value || '').trim().toLowerCase();
  let codes = poolCodes();

  if (curPool !== 'all') codes = codes.filter(c => (state.cards[c].pool || 'main') === curPool);
  if (!showPlaced && !galleryMode) codes = codes.filter(c => !placedNow.has(c));

  const bfv = $('#binderFilter').value;
  if (bfv) {
    const here = binder().id;
    codes = codes.filter(code => {
      const inB = state.binders.filter(b => b.pages.some(p => p.slots.includes(code)));
      if (bfv === 'none') return inB.length === 0;
      if (bfv === 'any') return inB.length > 0;
      if (bfv === 'other') return inB.some(b => b.id !== here);
      return inB.some(b => b.id === bfv);
    });
  }
  if (poolTab === 'owned' || poolTab === 'wanted')
    codes = codes.filter(c => (state.cards[c].status === 'wanted') === (poolTab === 'wanted'));
  if (poolTab === 'recent') {
    // 有時間戳的照時間排；舊卡沒有時間戳，用加進卡池的先後順序倒著補
    const order = Object.keys(state.cards);
    const rank = c => order.indexOf(c);
    codes = codes.slice().sort((a, b) => {
      const ta = state.cards[a].addedAt || 0, tb = state.cards[b].addedAt || 0;
      return tb - ta || rank(b) - rank(a);
    }).slice(0, RECENT_LIMIT);
  }
  codes = codes.filter(code => {
    const c = card(code);
    return facetPass('label', c.labels || [])
        && facetPass('type', c.type ? [c.type] : [])
        && facetPass('rarity', c.rarity ? [c.rarity] : []);
  });
  if (q) codes = codes.filter(c => {
    const d = card(c);
    const labelNames = (d.labels || []).map(id => (labelOf(id) || {}).name || '').join(' ');
    return `${c} ${d.ja} ${d.zh} ${d.en} ${d.set} ${d.number} ${d.rarity} ${d.artist} ${labelNames}`
      .toLowerCase().includes(q);
  });
  return codes;
}

/* ---------- 卡池瀏覽：把目前卡池（含篩選）的卡全部攤開 ---------- */
let galleryMode = localStorage.getItem('pkmn-gallery') === '1';
function renderGallery() {
  const codes = filteredPoolCodes();
  $('#pageLabel').textContent = `${codes.length} 張`;
  $('#pjBtn').innerHTML = '卡池瀏覽中<i>▾</i>';
  $('#pjPanel').innerHTML = '';

  spread.innerHTML = '';
  const wrap = el('div', 'gallery');
  if (!codes.length) {
    wrap.innerHTML = '<p class="hint">這個卡池／篩選條件下沒有卡片。</p>';
  } else {
    const grid = el('div', 'gallery-grid');
    codes.forEach(c => grid.appendChild(cardEl(c, { from: 'gallery' })));
    wrap.appendChild(grid);
  }
  spread.appendChild(wrap);
}

/* 預覽模式下空白頁不顯示；編輯模式照舊顯示全部 */
function pageIsEmpty(p) { return !p.slots.some(Boolean); }
function viewPages(b) {
  if (!previewMode) return b.pages;
  const kept = b.pages.filter(p => !pageIsEmpty(p));
  return kept.length ? kept : b.pages;   // 整本都空就別把畫面清光
}
function origPageIndex(b, p) { return b.pages.indexOf(p); }

function renderSpread() {
  if (galleryMode) return renderGallery();
  const b = binder();
  const pages = viewPages(b);
  const total = pages.length;
  const step = scrollMode && isNarrow() ? 1 : pageStep();
  if (b.cursor >= total) b.cursor = Math.max(0, total - step);
  if (step === 2 && b.cursor % 2 === 1) b.cursor -= 1;

  const left = pages[b.cursor];
  const right = step === 2 ? pages[b.cursor + 1] : null;
  $('#pageLabel').textContent = total
    ? (previewMode && total < b.pages.length ? `/ 共 ${total} 頁（略過 ${b.pages.length - total} 空頁）` : `/ 共 ${total} 頁`)
    : '尚無頁面';

  // 卡頁下拉：顯示目前跨頁的名稱，可直接跳頁
  renderPageJump(b);

  spread.innerHTML = '';
  if (!total) {
    spread.innerHTML = '<p class="hint">這本卡冊沒有頁面，按上方「＋ 2×2 頁 / ＋ 3×3 頁」新增。</p>';
    return;
  }

  // 手機捲動模式：所有頁面直向排成一條，一路捲到最後一頁
  if (scrollMode && isNarrow()) {
    const col = el('div', 'scroll-col');
    pages.forEach(p => col.appendChild(pageEl(p, origPageIndex(b, p))));
    spread.appendChild(col);
    applyZoom();
    return;
  }

  const body = el('div', 'binder-body' + (step === 1 ? ' single' : ''));
  if (left) body.appendChild(pageEl(left, origPageIndex(b, left)));
  if (step === 2) {
    body.appendChild(ringsEl());
    body.appendChild(right ? pageEl(right, origPageIndex(b, right)) : ghostPage());
  }
  spread.appendChild(body);
  applyZoom();
}

/* ---------- 手機：左右滑翻頁 ⟷ 上下捲動一路到底 ---------- */
let scrollMode = localStorage.getItem('pkmn-scroll-mode') === '1';
function applyScrollMode() {
  document.body.classList.toggle('scroll-mode', scrollMode);
  const b = $('#btnScrollMode');
  if (!b) return;
  b.textContent = scrollMode ? '⇄ 翻頁' : '↕ 捲動';
  b.title = scrollMode
    ? '目前：上下捲動看完整本。點一下改回左右滑翻頁'
    : '目前：左右滑翻頁。點一下改成上下捲動一路看到最後一頁';
  b.classList.toggle('primary', scrollMode);
}

/* ---------- 預覽模式：藏掉卡池與編輯工具，只留卡冊 ---------- */
let previewMode = localStorage.getItem('pkmn-preview-mode') === '1';
function applyPreviewMode() {
  document.body.classList.toggle('preview-mode', previewMode);
  $('#btnPreviewMode').textContent = previewMode ? '✎ 編輯' : '👁 預覽';
  $('#btnPreviewMode').classList.toggle('primary', previewMode);
}
function setPreviewMode(on) {
  previewMode = on;
  localStorage.setItem('pkmn-preview-mode', on ? '1' : '0');
  applyPreviewMode();
  render();
  requestAnimationFrame(zoomToFit);      // 版面寬度變了，重新套符合視窗
}
$('#btnPreviewMode').onclick = () => setPreviewMode(!previewMode);

$('#btnScrollMode').onclick = () => {
  scrollMode = !scrollMode;
  localStorage.setItem('pkmn-scroll-mode', scrollMode ? '1' : '0');
  binder().cursor = 0;
  applyScrollMode();
  render();
  requestAnimationFrame(zoomToFit);
  toast(scrollMode ? '上下捲動看完整本' : '左右滑翻頁');
};

document.querySelectorAll('.seg-btn').forEach(b => {
  b.onclick = () => {
    layoutMode = b.dataset.layout;
    localStorage.setItem('pkmn-layout', layoutMode);
    applyLayoutMode();
    render();
    requestAnimationFrame(zoomToFit);
  };
});

/* 卡池瀏覽模式（由 topbar 下拉選到卡池時自動進入） */
function applyGalleryMode() {
  document.body.classList.toggle('gallery-mode', galleryMode);
}

/* ---------- 手機：卡池抽屜 + 視窗尺寸變化時重畫 ---------- */
$('#btnDrawer').onclick = () => {
  document.body.classList.toggle('drawer-open');
  document.body.classList.remove('nav-open');
};
/* 漢堡選單 */
$('#btnBurger').onclick = ev => {
  ev.stopPropagation();
  document.body.classList.toggle('nav-open');
};
document.addEventListener('click', ev => {
  if (!ev.target.closest('.burger')) document.body.classList.remove('nav-open');
});
document.querySelector('.pool-panel').addEventListener('click', ev => {
  // 手機上從卡池拖卡不好做，點一下就收起抽屜方便看卡冊
  if (isNarrow() && ev.target.closest('.card')) document.body.classList.remove('drawer-open');
});
let resizeTimer, lastNarrow = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const n = isNarrow();
    if (n !== lastNarrow) { lastNarrow = n; applyLayoutMode(); render(); requestAnimationFrame(zoomToFit); }
  }, 150);
});

/* ---------- 縮放 ---------- */
let zoomLocked = localStorage.getItem('pkmn-zoom-lock') === '1';
function setZoomLock(on) {
  zoomLocked = on;
  localStorage.setItem('pkmn-zoom-lock', on ? '1' : '0');
  const b = $('#btnZoomLock');
  b.textContent = on ? '🔒' : '🔓';
  b.classList.toggle('locked', on);
  b.title = on ? '縮放已鎖定：滾輪不會縮放（點一下解鎖）' : '鎖定縮放：鎖住後滾輪不會縮放';
}
/* 縮放比例每本卡冊各自記住（沒設過的才套「符合視窗」） */
function curZoom() {
  const b = binder();
  return (b && b.zoom) || state.zoom || 1;
}
function applyZoom() {
  const z = curZoom();
  spread.style.setProperty('--z', z);
  const l = $('#zoomLabel');
  if (l) l.textContent = Math.round(z * 100) + '%';
}
function setZoom(z) {
  const v = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
  state.zoom = v;
  const b = binder();
  if (b) b.zoom = v;
  applyZoom();
  save();
}
/* 這本沒記過縮放才自動套符合視窗 */
function fitIfUnset() {
  const b = binder();
  if (b && b.zoom) { applyZoom(); return; }
  zoomToFit();
}
/* 把跨頁縮到剛好塞進視窗 */
function zoomToFit() {
  // 捲動模式：高度由整條決定，只能依單頁寬度算「符合視窗」
  const col = spread.querySelector('.scroll-col');
  if (col) {
    const page = col.querySelector('.page');
    if (!page) return;
    const z0 = curZoom();
    const w = page.getBoundingClientRect().width / z0;
    if (w) setZoom((spread.clientWidth - 24) / w);
    return;
  }
  const body = spread.querySelector('.binder-body');
  if (!body) return;
  const z = curZoom();
  const r = body.getBoundingClientRect();        // 含 zoom，除回去才是 1x 尺寸
  const baseW = r.width / z, baseH = r.height / z;
  if (!baseW || !baseH) return;
  setZoom(Math.min((spread.clientWidth - 48) / baseW, (spread.clientHeight - 48) / baseH));
}

/* 卡頁下拉：點一列跳頁，拖 ⠿ 可調整整本的卡頁順序 */
const pageLabelOf = (p, i) => {
  const nm = p.name && !/^第 \d+ 頁$/.test(p.name) ? `　${p.name}` : '';
  return `第 ${i + 1} 頁${nm}`;
};
function renderPageJump(b) {
  const btn = $('#pjBtn'), panel = $('#pjPanel');
  const list = viewPages(b);                 // 預覽模式只列非空頁
  const cur = list[b.cursor];
  btn.innerHTML = `${esc(cur ? pageLabelOf(cur, origPageIndex(b, cur)) : '—')}<i>▾</i>`;

  panel.innerHTML = '';
  list.forEach((p, i) => {
    const row = el('div', 'pj-row' + (i === b.cursor ? ' cur' : ''));
    row.draggable = !previewMode;            // 預覽模式不給拖曳排序（索引會對不上原始頁序）
    row.dataset.i = i;
    row.innerHTML =
      `<span class="pj-grip" title="拖曳調整順序">⠿</span>` +
      `<span class="pj-name">${esc(pageLabelOf(p, origPageIndex(b, p)))}</span>` +
      `<span class="pj-n">${p.slots.filter(Boolean).length}/${p.slots.length}</span>`;

    row.onclick = ev => {
      if (ev.target.closest('.pj-grip')) return;
      b.cursor = pageStep() === 2 ? i - (i % 2) : i;
      document.body.classList.remove('nav-open');
      $('#pageJump').classList.remove('open');
      render();
    };
    row.addEventListener('dragstart', ev => {
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', 'page:' + i);
      row.classList.add('dragging');
    });
    row.addEventListener('dragend', () => row.classList.remove('dragging'));
    row.addEventListener('dragover', ev => {
      if (!/^page:/.test(ev.dataTransfer.types.includes('text/plain') ? 'page:' : '')) { /* 仍允許 */ }
      ev.preventDefault();
      row.classList.add('drop-to');
    });
    row.addEventListener('dragleave', () => row.classList.remove('drop-to'));
    row.addEventListener('drop', ev => {
      ev.preventDefault();
      ev.stopPropagation();
      row.classList.remove('drop-to');
      const raw = ev.dataTransfer.getData('text/plain') || '';
      if (!raw.startsWith('page:')) return;
      const from = +raw.slice(5);
      const to = i;
      if (from === to) return;
      const [moved] = b.pages.splice(from, 1);
      b.pages.splice(to, 0, moved);
      b.cursor = pageStep() === 2 ? to - (to % 2) : to;
      render();
      toast(`已把「${pageLabelOf(moved, to)}」移到第 ${to + 1} 頁`);
    });
    panel.appendChild(row);
  });
  // 捲到目前這頁
  const curRow = panel.querySelector('.pj-row.cur');
  if (curRow) curRow.scrollIntoView({ block: 'nearest' });
}

function ringsEl() {
  const r = el('div', 'rings');
  for (let i = 0; i < 6; i++) r.appendChild(el('div', 'ring'));
  return r;
}
function ghostPage() {
  const p = el('div', 'page empty-slot-page');
  p.dataset.layout = '3x3';
  for (let i = 0; i < 9; i++) p.appendChild(el('div', 'slot'));
  return p;
}

function pageEl(page, index) {
  const p = el('div', 'page');
  p.dataset.layout = binder().layout;
  p.dataset.pageId = page.id;

  const meta = el('div', 'page-meta');
  const name = document.createElement('input');
  name.type = 'text';
  name.className = 'ptitle';
  name.value = page.name || '';
  name.placeholder = `第 ${index + 1} 頁`;
  name.title = '頁面名稱';
  name.onchange = () => { page.name = name.value.trim(); save(); renderBinderSelect(); };
  name.onkeydown = e => { if (e.key === 'Enter') name.blur(); };

  const no = document.createElement('span');
  no.textContent = `P${index + 1}`;

  const filled = document.createElement('span');
  const used = page.slots.filter(Boolean).length;
  filled.textContent = `${used}/${page.slots.length}`;

  // 複製整頁到其他卡冊
  const copyBtn = document.createElement('button');
  copyBtn.className = 'pcopy';
  copyBtn.textContent = '⧉';
  copyBtn.title = '複製這一頁（之後在任一卡頁按 ⤵ 匯入）';
  copyBtn.onclick = ev => { ev.stopPropagation(); copyPage(index); };

  // 匯入剪貼的卡頁（有複製過才出現）
  let pasteBtn = null;
  if (pageClip) {
    const cap = slotCount(binder().layout);
    const over = pageClip.codes.length > cap;
    pasteBtn = document.createElement('button');
    pasteBtn.className = 'pcopy paste' + (over ? ' warn' : '');
    pasteBtn.textContent = '⤵';
    pasteBtn.title = `匯入剪貼的卡頁「${pageClip.name}」（${pageClip.codes.length} 張，來自 ${pageClip.from}）`
      + (over ? `\n⚠ 本冊是 ${binder().layout}，只放得下 ${cap} 張` : '')
      + '\n右鍵＝清掉剪貼內容';
    pasteBtn.onclick = ev => { ev.stopPropagation(); pastePageInto(index); };
    pasteBtn.oncontextmenu = ev => { ev.preventDefault(); ev.stopPropagation(); clearClip(); };
  }

  // 搬動整頁（含頁名與卡片）到前／後一頁
  const move = el('span', 'pmove');
  const total = binder().pages.length;
  [['‹', -1, '往前移一頁'], ['›', 1, '往後移一頁']].forEach(([txt, d, tip]) => {
    const btn = document.createElement('button');
    btn.textContent = txt;
    btn.title = tip;
    btn.disabled = index + d < 0 || index + d >= total;
    btn.onclick = ev => { ev.stopPropagation(); movePage(index, d); };
    move.appendChild(btn);
  });

  meta.append(no, move, name, copyBtn);
  if (pasteBtn) meta.appendChild(pasteBtn);
  meta.appendChild(filled);
  p.appendChild(meta);

  page.slots.forEach((code, i) => {
    const slot = el('div', 'slot');
    slot.dataset.pageId = page.id;
    slot.dataset.idx = i;
    const n = el('span', 'slot-no');
    n.textContent = i + 1;
    slot.appendChild(n);
    if (code) slot.appendChild(cardEl(code, { from: 'slot', pageId: page.id, idx: i }));
    wireSlot(slot);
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

function cardEl(code, origin) {
  const c = card(code);
  const d = el('div', 'card');
  d.draggable = !previewMode;          // 預覽模式不給拖
  d.dataset.code = code;
  if (selected === code) d.classList.add('sel');
  if (c.status === 'wanted') d.classList.add('wanted');
  if (c.notFound) d.classList.add('notfound');
  ballFx(d, c);
  if (origin.from === 'pool' && inCurrentBinder(code)) {
    d.classList.add('placed');
    const b = el('span', 'placed-badge');
    b.textContent = '已放入';
    b.title = '這張卡已經在目前這本卡冊裡';
    d.appendChild(b);
  }
  d.title = `${title(c)}\n${c.set} ${c.number}${c.rarity ? ' ' + c.rarity : ''}\n${code}`;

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

  // 左上角一排：稀有度 + 語言（中／日）
  const tags = el('span', 'card-tags');
  if (c.rarity) {
    const t = el('span', 'tag');
    t.textContent = c.rarity;
    t.style.color = rarityColor(c.rarity);
    tags.appendChild(t);
  }
  const lb = el('span', 'lang-badge');
  lb.textContent = c.lang === 'zh-TW' ? '中' : '日';
  lb.title = c.lang === 'zh-TW'
    ? (c.img ? '繁中版（圖為同號日版代用）' : '繁中版')
    : '日版';
  tags.appendChild(lb);
  d.appendChild(tags);

  if (c.notFound) {
    const nf = el('span', 'nf-badge');
    nf.textContent = '找不到';
    nf.title = c.reason || '遊遊亭查無此卡';
    d.appendChild(nf);
  } else if (c.status === 'wanted') {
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

  d.addEventListener('click', () => { selected = code; render(); });
  d.addEventListener('dblclick', ev => { ev.preventDefault(); openPreview(code); });
  wireLongPress(d, code, origin);
  d.addEventListener('dragstart', ev => {
    d.classList.add('dragging');
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', JSON.stringify({ code, ...origin }));
  });
  d.addEventListener('dragend', () => d.classList.remove('dragging'));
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

function renderPool() {
  const q = ($('#poolSearch').value || '').trim().toLowerCase();
  const all = poolCodes();

  // 分頁計數看的是「整個收藏」，不只卡池
  const every = Object.keys(state.cards)
    .filter(c => curPool === 'all' || (state.cards[c].pool || 'main') === curPool);
  const cnt = {
    all: every.length,
    owned: every.filter(c => state.cards[c].status !== 'wanted').length,
    wanted: every.filter(c => state.cards[c].status === 'wanted').length,
    recent: Math.min(RECENT_LIMIT, every.length),
  };
  document.querySelectorAll('#poolTabs .count').forEach(s => s.textContent = cnt[s.dataset.c]);
  document.querySelectorAll('#poolTabs .tab').forEach(t =>
    t.classList.toggle('on', t.dataset.tab === poolTab));

  if (!state.pools.some(p => p.id === curPool) && curPool !== 'all') curPool = 'all';

  // 側邊欄的卡池選單（只換左側清單，不會切到卡池瀏覽）
  const psel = $('#poolSelect');
  const pc = {};
  Object.values(state.cards).forEach(c => pc[c.pool || 'main'] = (pc[c.pool || 'main'] || 0) + 1);
  psel.innerHTML = `<option value="all">全部卡池 (${Object.keys(state.cards).length})</option>` +
    state.pools.map(p => `<option value="${p.id}">${esc(p.name)} (${pc[p.id] || 0})</option>`).join('');
  psel.value = curPool;
  psel.onchange = e => {
    curPool = e.target.value;
    localStorage.setItem('pkmn-cur-pool', curPool);
    render();
  };

  const placedNow = placedIn(binder());
  $('#placedCount').textContent = placedNow.size;
  $('#btnShowPlaced').classList.toggle('on', showPlaced);
  $('#btnWantMask').classList.toggle('on', wantMask);

  const codes = filteredPoolCodes(placedNow);
  poolEl.innerHTML = '';
  const groups = groupCodes(codes);
  groups.forEach(([key, list]) => {
    const g = el('div', 'group' + (collapsed.has(key) ? ' collapsed' : ''));
    if (key) {
      const h = el('div', 'ghead');
      h.innerHTML = `<b>${esc(key)}</b><span class="n">${list.length}</span>`;
      h.onclick = () => {
        collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
        renderPool();
      };
      g.appendChild(h);
    }
    const grid = el('div', 'grid');
    list.forEach(c => grid.appendChild(cardEl(c, { from: 'pool' })));
    g.appendChild(grid);
    poolEl.appendChild(g);
  });
}

/* 分組：回傳 [[groupName, codes[]], ...] */
function groupCodes(codes) {
  if (groupBy === 'none') return [['', codes]];
  const map = new Map();
  const push = (k, c) => { if (!map.has(k)) map.set(k, []); map.get(k).push(c); };

  codes.forEach(code => {
    const c = card(code);
    if (groupBy === 'set') push(c.set || '未分類', code);
    else if (groupBy === 'status') push(c.status === 'wanted' ? '缺' : '已有', code);
    else if (groupBy === 'lang') push(c.lang === 'zh-TW' ? '繁中版' : '日版', code);
    else if (groupBy === 'rarity') push(c.rarity || '無稀有度', code);
    else if (groupBy === 'type') push((typeOf(c.type) || {}).name || '未設屬性', code);
    else if (groupBy === 'label') {
      const ls = (c.labels || []).map(id => (labelOf(id) || {}).name).filter(Boolean);
      if (!ls.length) push('未標籤', code);
      else ls.forEach(n => push(n, code));
    }
  });

  return [...map.entries()].sort((a, b) => {
    const last = ['未標籤', '未分類', '未設屬性', '無稀有度'];
    if (last.includes(a[0])) return 1;
    if (last.includes(b[0])) return -1;
    return a[0].localeCompare(b[0], 'zh-Hant');
  });
}


/* ---------- 長按：滑鼠＝放大預覽、觸控＝拿起來拖 ---------- */
const LONG_PRESS = 400;   // ms

function wireLongPress(node, code, origin) {
  let timer = null, startX = 0, startY = 0, fired = false;

  const cancel = () => {
    clearTimeout(timer);
    timer = null;
    node.classList.remove('pressing');
  };

  node.addEventListener('pointerdown', ev => {
    if (ev.button !== undefined && ev.button !== 0) return;
    startX = ev.clientX; startY = ev.clientY; fired = false;
    node.classList.add('pressing');
    timer = setTimeout(() => {
      fired = true;
      node.classList.remove('pressing');
      if (ev.pointerType === 'touch') startTouchDrag(node, code, origin, startX, startY);
      else openPreview(code);
    }, LONG_PRESS);
  });
  node.addEventListener('pointermove', ev => {
    if (timer && (Math.abs(ev.clientX - startX) > 8 || Math.abs(ev.clientY - startY) > 8)) cancel();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(e => node.addEventListener(e, cancel));
  // 長按後放開不要再觸發 click（避免同時選取）
  node.addEventListener('click', ev => { if (fired) { ev.stopPropagation(); fired = false; } }, true);
  node.addEventListener('contextmenu', ev => { if (origin) ev.preventDefault(); });
}

/* 觸控：HTML5 drag 在手機不能用，自己做一套 */
function startTouchDrag(node, code, origin, x, y) {
  const c = card(code);
  const ghost = el('div', 'drag-ghost');
  ghost.innerHTML = c.img
    ? `<img src="${esc(c.img)}" alt="">`
    : `<div style="background:#2b3240;padding:14px;text-align:center;font-size:11px">${esc(title(c))}</div>`;
  ghost.style.left = x + 'px';
  ghost.style.top = y + 'px';
  document.body.appendChild(ghost);
  node.style.opacity = '.3';
  if (navigator.vibrate) navigator.vibrate(15);

  let lastSlot = null;
  const move = ev => {
    const t = ev.touches ? ev.touches[0] : ev;
    ghost.style.left = t.clientX + 'px';
    ghost.style.top = t.clientY + 'px';
    ghost.style.display = 'none';
    const under = document.elementFromPoint(t.clientX, t.clientY);
    ghost.style.display = '';
    const slot = under && under.closest('.slot');
    if (lastSlot !== slot) {
      if (lastSlot) lastSlot.classList.remove('touch-over');
      if (slot) slot.classList.add('touch-over');
      lastSlot = slot;
    }
    ev.preventDefault();
  };
  const end = ev => {
    document.removeEventListener('touchmove', move);
    document.removeEventListener('touchend', end);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', end);
    const t = (ev.changedTouches && ev.changedTouches[0]) || ev;
    ghost.style.display = 'none';
    const under = document.elementFromPoint(t.clientX, t.clientY);
    ghost.remove();
    node.style.opacity = '';
    if (lastSlot) lastSlot.classList.remove('touch-over');

    const slot = under && under.closest('.slot');
    if (slot) dropIntoSlot({ code, ...origin }, slot.dataset.pageId, +slot.dataset.idx);
    else if (under && under.closest('#pool') && origin.from === 'slot') {
      const p = findPage(origin.pageId);
      if (p) p.slots[origin.idx] = null;
      render();
    }
  };
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end);
  document.addEventListener('pointermove', move, { passive: false });
  document.addEventListener('pointerup', end);
}

/* ---------- 放大預覽（滾輪縮放 + 可複製欄位 + 編輯） ---------- */
let pvCode = null;
let pvZoom = 1, pvX = 0, pvY = 0;

function applyPvTransform() {
  const img = $('#pvImg');
  img.style.transform = `translate(${pvX}px, ${pvY}px) scale(${pvZoom})`;
  $('#pvZoom').textContent = Math.round(pvZoom * 100) + '%';
}
function resetPvZoom() { pvZoom = 1; pvX = pvY = 0; applyPvTransform(); }

function openPreview(code) {
  pvCode = code;
  const c = card(code);
  const raw = state.cards[code];
  const img = $('#pvImg');
  if (c.img) { img.src = c.img; img.style.display = ''; }
  else { img.removeAttribute('src'); img.style.display = 'none'; }
  resetPvZoom();

  const row = (k, v) => `<div class="row"><span>${k}</span><b>${esc(v)}</b></div>`;
  // 資訊欄位：純顯示，點一下就複製
  const cp = (key, label, value) =>
    `<div class="cp-row">
       <label>${label}</label>
       <span class="cp-val${value ? '' : ' empty'}" data-cp="${key}" data-val="${esc(value || '')}"
             title="${value ? '點一下複製' : '尚未填寫'}">${esc(value || '—')}</span>
     </div>`;

  const inBinders = state.binders.filter(b => b.pages.some(p => p.slots.includes(code)));

  $('#pvInfo').innerHTML = `
    <h3>${esc(title(c))}</h3>
    <div class="sub">
      ${esc(c.set)} ${esc(c.number)}
      ${c.rarity ? `<span class="sub-tag" style="color:${rarityColor(c.rarity)}">${esc(c.rarity)}</span>` : ''}
      ${typeOf(c.type) ? `<span class="sub-tag"><i class="dot" style="background:${typeOf(c.type).color}"></i>${esc(typeOf(c.type).name)}</span>` : ''}
      <span class="sub-tag">${c.lang === 'zh-TW' ? '中' : '日'}</span>
    </div>

    <div class="preview-btns top">
      <button id="pvWant" class="btn">${c.status === 'wanted' ? '✓ 標為已入手' : '☆ 標為缺'}</button>
      <button id="pvDup" class="btn" title="同一張卡的另一個版本（不同稀有度／球閃等），共用同一張圖">⧉ 複製一張</button>
      <button id="pvRemove" class="btn danger" ${inBinders.length ? '' : 'hidden'}
        title="把這張卡從卡冊格子上拿掉（卡片仍留在卡池，不會刪除）">⤴ 移出卡冊格子</button>
      <button id="pvDelete" class="btn danger" ${inBinders.length ? 'disabled' : ''}
        title="${inBinders.length
          ? '這張卡還在「' + esc(inBinders.map(b => b.name).join('、')) + '」裡，先移出卡冊才能從卡池刪除'
          : '從卡池永久刪除這張卡'}">🗑 從卡池刪除</button>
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
      ? inBinders.map(b => `<span class="in-binder">${esc(b.name)}</span>`).join(' ')
      : '尚未放入任何卡冊'}</b></div>
    ${c.notFound ? row('找不到原因', c.reason || '遊遊亭查無') : ''}

    <h4>編輯</h4>
    <label class="hint">繪師</label>
    <input type="text" data-k="artist" value="${esc(c.artist || '')}" placeholder="可自行填寫">
    <label class="hint">所屬卡池</label>
    <select data-k="pool">
      ${state.pools.map(p => `<option value="${p.id}" ${(c.pool || 'main') === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
    </select>
    <label class="hint">卡面語言</label>
    <select data-k="lang">
      <option value="ja" ${c.lang !== 'zh-TW' ? 'selected' : ''}>日版</option>
      <option value="zh-TW" ${c.lang === 'zh-TW' ? 'selected' : ''}>繁中版</option>
    </select>
    <label class="hint">稀有度</label>
    <select data-k="rarity">
      <option value="">—</option>
      ${[...new Set(Object.keys(state.cards).map(x => card(x).rarity).filter(Boolean))]
        .sort().map(r => `<option value="${esc(r)}" ${c.rarity === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}
    </select>
    <label class="hint">標籤（點擊切換）</label>
    <div class="chips" id="pvChips"></div>
    ${inBinders.length ? `<p class="hint">已在 ${inBinders.length} 本卡冊中，無法從卡池刪除</p>` : ''}
  `;

  const chips = $('#pvChips');
  state.labels.forEach(l => {
    const on = (raw.labels || []).includes(l.id);
    const el2 = chip(l, on ? 1 : 0);
    el2.onclick = () => {
      raw.labels = raw.labels || [];
      const i = raw.labels.indexOf(l.id);
      i >= 0 ? raw.labels.splice(i, 1) : raw.labels.push(l.id);
      render();
      openPreview(code);
    };
    chips.appendChild(el2);
  });

  // 欄位編輯
  $('#pvInfo').querySelectorAll('input[data-k]:not([readonly]),select[data-k]').forEach(inp => {
    inp.onchange = () => {
      raw[inp.dataset.k] = inp.value.trim ? inp.value.trim() : inp.value;
      render();
      if (inp.dataset.k === 'lang') openPreview(code);   // 上方膠囊要跟著換
    };
  });
  // 點文字即複製
  $('#pvInfo').querySelectorAll('.cp-val').forEach(span => {
    span.onclick = () => {
      if (!span.dataset.val) return;
      copyText(span.dataset.val);
      span.classList.add('copied');
      setTimeout(() => span.classList.remove('copied'), 900);
    };
  });
  $('#pvWant').onclick = () => {
    raw.status = raw.status === 'wanted' ? 'owned' : 'wanted';
    render();
    openPreview(code);
  };
  $('#pvRemove').onclick = () => {
    state.binders.forEach(b => b.pages.forEach(p =>
      p.slots.forEach((x, i) => { if (x === code) p.slots[i] = null; })));
    closePreview();
    render();
    toast('已移出卡冊，退回卡池');
  };
  $('#pvClose2').onclick = closePreview;
  $('#pvDup').onclick = () => {
    const suffix = prompt('這個版本叫什麼？（會接在代碼後面，例如 ball、rr、2nd）', 'ball');
    if (suffix === null) return;
    const newCode = dupCard(code, suffix.trim());
    if (!newCode) return;
    render();
    openPreview(newCode);
    toast('已複製一張，可在下方改稀有度與標籤');
  };
  $('#pvDelete').onclick = () => {
    if (inBinders.length) return;                 // 保險：在卡冊裡就不給刪
    if (!confirm(`從卡池永久刪除「${title(c)}」？\n（圖檔留在 images/，之後重跑 fetch-cards.mjs 不會自動回來）`)) return;
    deleteCard(code);
    closePreview();
    render();
    toast('已從卡池刪除');
  };

  $('#preview').hidden = false;
}

async function copyText(text, btn) {
  if (!text) return toast('這個欄位是空的');
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  if (btn) {
    const old = btn.textContent;
    btn.textContent = '已複製';
    btn.classList.add('done');
    setTimeout(() => { btn.textContent = old; btn.classList.remove('done'); }, 1200);
  }
  toast('已複製');
}
function isPlaced(code) {
  return state.binders.some(b => b.pages.some(p => p.slots.includes(code)));
}
/* 複製一張到卡池：同一張卡的不同版本（稀有度／球閃…），共用本尊的圖檔 */
function dupCard(code, suffix) {
  const src = state.cards[code];
  if (!src) return null;
  const base = `${code}-${(suffix || 'copy').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'copy'}`;
  let newCode = base, n = 2;
  while (state.cards[newCode]) newCode = `${base}-${n++}`;
  state.cards[newCode] = {
    ...JSON.parse(JSON.stringify(src)),
    code: newCode,
    addedAt: Date.now(),
    imgFrom: src.imgFrom || code,     // 借用本尊的圖
  };
  return newCode;
}

/* 從卡池永久刪除；記進黑名單，避免 cards.js 下次又把它合併回來 */
function deleteCard(code) {
  delete state.cards[code];
  state.deleted = state.deleted || [];
  if (!state.deleted.includes(code)) state.deleted.push(code);
  pending.delete(code);
  savePending();
  if (selected === code) selected = null;
}

/* 這張卡目前放在哪幾本卡冊 */
function bindersWith(code) {
  return state.binders
    .filter(b => b.pages.some(p => p.slots.includes(code)))
    .map(b => b.name).join('、');
}
function closePreview() { $('#preview').hidden = true; pvCode = null; }

$('#preview').addEventListener('click', ev => { if (ev.target === $('#preview')) closePreview(); });
$('#pvCloseX').onclick = closePreview;   // 窄螢幕右上角 ✕
window.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  if (!$('#preview').hidden) closePreview();     // 先關大圖
  else if (previewMode) setPreviewMode(false);   // 再離開預覽模式
});

/* 圖片：滾輪縮放、拖曳移動、雙擊還原 */
(() => {
  const stage = $('#pvStage');
  stage.addEventListener('wheel', ev => {
    ev.preventDefault();
    const prev = pvZoom;
    pvZoom = Math.min(6, Math.max(1, pvZoom * (ev.deltaY < 0 ? 1.15 : 1 / 1.15)));
    if (pvZoom === 1) { pvX = pvY = 0; }
    else {
      // 以游標位置為中心縮放
      const r = stage.getBoundingClientRect();
      const cx = ev.clientX - (r.left + r.width / 2);
      const cy = ev.clientY - (r.top + r.height / 2);
      const k = pvZoom / prev;
      pvX = cx - (cx - pvX) * k;
      pvY = cy - (cy - pvY) * k;
    }
    applyPvTransform();
  }, { passive: false });

  /* 滑鼠拖曳 + 手機雙指縮放／單指平移 */
  const pts = new Map();
  let dragging = false, sx = 0, sy = 0;
  let pinchDist = 0, pinchZoom = 1;

  stage.addEventListener('pointerdown', ev => {
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    stage.setPointerCapture(ev.pointerId);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      pinchZoom = pvZoom;
      dragging = false;
      return;
    }
    if (pvZoom <= 1 && ev.pointerType !== 'touch') return;   // 沒放大時滑鼠不需要拖
    dragging = true;
    sx = ev.clientX - pvX; sy = ev.clientY - pvY;
    stage.classList.add('panning');
  });

  stage.addEventListener('pointermove', ev => {
    if (!pts.has(ev.pointerId)) return;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

    if (pts.size === 2) {                                     // 雙指縮放
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) {
        pvZoom = Math.min(6, Math.max(1, pinchZoom * (d / pinchDist)));
        if (pvZoom === 1) pvX = pvY = 0;
        applyPvTransform();
      }
      ev.preventDefault();
      return;
    }
    if (!dragging || pvZoom <= 1) return;                     // 單指平移（放大後才動）
    pvX = ev.clientX - sx; pvY = ev.clientY - sy;
    applyPvTransform();
    ev.preventDefault();
  });

  ['pointerup', 'pointercancel', 'pointerleave'].forEach(e => stage.addEventListener(e, ev => {
    pts.delete(ev.pointerId);
    if (pts.size < 2) pinchDist = 0;
    if (!pts.size) { dragging = false; stage.classList.remove('panning'); }
  }));
  stage.addEventListener('dblclick', resetPvZoom);
  // 手機沒有 dblclick 的話，連點兩下也還原
  let lastTap = 0;
  stage.addEventListener('pointerup', ev => {
    if (ev.pointerType !== 'touch') return;
    const now = Date.now();
    if (now - lastTap < 300) resetPvZoom();
    lastTap = now;
  });
})();


/* ---------- 暫存區：先把卡放旁邊，翻到別頁再拖出去 ---------- */
const STASH_KEY = 'pkmn-stash';
let stash = JSON.parse(localStorage.getItem(STASH_KEY) || '[]');
function saveStash() { localStorage.setItem(STASH_KEY, JSON.stringify(stash)); }

function renderStash() {
  stash = stash.filter(c => state.cards[c]);          // 卡被刪掉就不留
  const grid = $('#stashGrid');
  $('#stashCount').textContent = stash.length;
  $('#stash').classList.toggle('empty', !stash.length);
  grid.innerHTML = '';
  stash.forEach(code => grid.appendChild(cardEl(code, { from: 'stash' })));
}

function stashAdd(code) {
  if (!stash.includes(code)) stash.push(code);
  saveStash();
}
function stashRemove(code) {
  stash = stash.filter(c => c !== code);
  saveStash();
}

(() => {
  const box = $('#stash');
  box.addEventListener('dragover', ev => { ev.preventDefault(); box.classList.add('drag-over'); });
  box.addEventListener('dragleave', () => box.classList.remove('drag-over'));
  box.addEventListener('drop', ev => {
    ev.preventDefault();
    ev.stopPropagation();
    box.classList.remove('drag-over');
    const d = parsePayload(ev);
    if (!d) return;
    if (d.from === 'slot') {                           // 從卡冊格子收進暫存區
      const p = findPage(d.pageId);
      if (p) p.slots[d.idx] = null;
    }
    stashAdd(d.code);
    render();
    toast('已放進暫存區');
  });
  $('#btnClearStash').onclick = () => {
    if (!stash.length) return;
    stash = [];
    saveStash();
    render();
    toast('暫存區已清空');
  };
})();

/* ---------- drag & drop ---------- */
function wireSlot(slot) {
  slot.addEventListener('dragover', ev => { ev.preventDefault(); slot.classList.add('drag-over'); });
  slot.addEventListener('dragleave', () => slot.classList.remove('drag-over'));
  slot.addEventListener('drop', ev => {
    ev.preventDefault();
    slot.classList.remove('drag-over');
    const d = parsePayload(ev);
    if (d) dropIntoSlot(d, slot.dataset.pageId, +slot.dataset.idx);
  });
}
poolEl.addEventListener('dragover', ev => { ev.preventDefault(); poolEl.classList.add('drag-over'); });
poolEl.addEventListener('dragleave', () => poolEl.classList.remove('drag-over'));
poolEl.addEventListener('drop', ev => {
  ev.preventDefault();
  poolEl.classList.remove('drag-over');
  const d = parsePayload(ev);
  if (!d || d.from !== 'slot') return;
  const p = findPage(d.pageId);
  if (p) p.slots[d.idx] = null;
  render();
});
function parsePayload(ev) {
  try { return JSON.parse(ev.dataTransfer.getData('text/plain')); } catch { return null; }
}
function findPage(id) {
  for (const b of state.binders) {
    const p = b.pages.find(p => p.id === id);
    if (p) return p;
  }
  return null;
}
function dropIntoSlot(data, pageId, idx) {
  const target = findPage(pageId);
  if (!target) return;
  const occupant = target.slots[idx];
  if (data.from === 'slot') {
    const src = findPage(data.pageId);
    if (!src) return;
    if (src === target && data.idx === idx) return;
    src.slots[data.idx] = occupant;        // 交換
    target.slots[idx] = data.code;
  } else {
    if (data.from === 'stash') stashRemove(data.code);
    // 從卡池放入。同一本卡冊內不重複：原本已經放在別格的話，先清掉那一格
    const b = binder();
    b.pages.forEach(p => p.slots.forEach((c, i) => {
      if (c === data.code && !(p === target && i === idx)) p.slots[i] = null;
    }));
    target.slots[idx] = data.code;
  }
  render();
}

/* ---------- 頁面 ---------- */
/* 尺寸綁整本卡冊：一次換掉所有頁，塞不下的卡退回卡池 */
function changeBinderLayout(layout) {
  const b = binder();
  if (b.layout === layout) return;
  const n = slotCount(layout);
  let dropped = 0;
  b.pages.forEach(p => {
    const keep = p.slots.filter(Boolean);
    dropped += Math.max(0, keep.length - n);
    p.slots = new Array(n).fill(null);
    keep.slice(0, n).forEach((c, i) => p.slots[i] = c);
  });
  b.layout = layout;
  if (dropped) toast(`整本改成 ${layout}，擠出 ${dropped} 張已退回卡池`);
  render();
}
/* ---------- 整頁剪貼：這裡複製，切到別本卡冊再貼上 ---------- */
const CLIP_KEY = 'pkmn-page-clip';
let pageClip = JSON.parse(localStorage.getItem(CLIP_KEY) || 'null');

function copyPage(index) {
  const b = binder();
  const page = b.pages[index];
  if (!page) return;
  const codes = page.slots.filter(Boolean);
  if (!codes.length) return toast('這一頁是空的');
  pageClip = { name: page.name || `第 ${index + 1} 頁`, codes, from: b.name };
  localStorage.setItem(CLIP_KEY, JSON.stringify(pageClip));
  render();
  toast(`已複製「${pageClip.name}」${codes.length} 張，切到其他卡冊按「貼上卡頁」`);
}

/* 把剪貼的卡頁匯入「這一頁」（直接填進這頁，不另開新頁） */
function pastePageInto(index) {
  if (!pageClip) return;
  const b = binder();
  const page = b.pages[index];
  if (!page) return;
  const cap = slotCount(b.layout);
  const codes = pageClip.codes.filter(c => state.cards[c]).slice(0, cap);
  const used = page.slots.filter(Boolean).length;
  if (used && !confirm(`這一頁已經有 ${used} 張卡，匯入「${pageClip.name}」會覆蓋掉。確定？`)) return;

  // 同一本卡冊內不重複：先清掉這些卡在本冊的舊位置
  b.pages.forEach(p => p.slots.forEach((c, i) => { if (codes.includes(c)) p.slots[i] = null; }));
  page.slots = new Array(cap).fill(null);
  codes.forEach((c, i) => page.slots[i] = c);
  if (!page.name || /^第 \d+ 頁$/.test(page.name)) page.name = pageClip.name;
  render();
  const dropped = pageClip.codes.length - codes.length;
  toast(`已匯入 ${codes.length} 張${dropped ? `，${dropped} 張放不下` : ''}`);
}

function clearClip() {
  pageClip = null;
  localStorage.removeItem(CLIP_KEY);
  render();
  toast('已清掉剪貼的卡頁');
}

/* 把第 index 頁往前／往後搬一格，跨頁顯示自動跟著移動 */
function movePage(index, dir) {
  const b = binder();
  const to = index + dir;
  if (to < 0 || to >= b.pages.length) return;
  const [p] = b.pages.splice(index, 1);
  b.pages.splice(to, 0, p);
  b.cursor = Math.max(0, to - (to % 2));     // 讓搬過去的那頁留在畫面上
  render();
  toast(`已移到第 ${to + 1} 頁`);
}

$('#btnAddPage').onclick = () => {
  const b = binder();
  b.pages.push(newPage(b.layout, `第 ${b.pages.length + 1} 頁`));
  b.cursor = Math.max(0, b.pages.length - (b.pages.length % 2 === 0 ? 2 : 1));
  render();
};
$('#btnDelPage').onclick = () => {
  const b = binder();
  const page = b.pages[b.cursor];
  if (!page) return;
  if (page.slots.some(Boolean) && !confirm('本頁還有卡片，刪除後卡片會退回卡池。確定？')) return;
  b.pages.splice(b.cursor, 1);
  render();
};
$('#btnZoomIn').onclick = () => setZoom((state.zoom || 1) + 0.1);
$('#btnZoomOut').onclick = () => setZoom((state.zoom || 1) - 0.1);
$('#btnZoomReset').onclick = () => setZoom(1);
$('#btnZoomFit').onclick = zoomToFit;
$('#btnZoomLock').onclick = () => setZoomLock(!zoomLocked);
spread.addEventListener('wheel', ev => {
  if (zoomLocked) return;                       // 鎖住就不縮放
  const horiz = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) || ev.shiftKey;
  if (horiz) return;                            // 橫向滑動留給翻頁
  ev.preventDefault();
  setZoom(curZoom() + (ev.deltaY < 0 ? 0.1 : -0.1));
}, { passive: false });
window.addEventListener('keydown', ev => {
  if (!ev.ctrlKey || /input|textarea|select/i.test(ev.target.tagName)) return;
  if (ev.key === '=' || ev.key === '+') { ev.preventDefault(); setZoom((state.zoom || 1) + 0.1); }
  else if (ev.key === '-') { ev.preventDefault(); setZoom((state.zoom || 1) - 0.1); }
  else if (ev.key === '0') { ev.preventDefault(); setZoom(1); }
});

/* ---------- 翻頁（按鈕 / 左右滑 / 方向鍵） ---------- */
function flip(dir) {
  if (scrollMode && isNarrow()) return false;   // 捲動模式不翻頁
  const b = binder();
  const next = b.cursor + dir * pageStep();
  if (next < 0 || next >= viewPages(b).length) return false;

  // 翻頁動畫：一次翻兩頁，所以複製整個跨頁疊在原位再轉走
  const src = spread.querySelector('.binder-body');
  const snap = src ? { node: src.cloneNode(true), rect: src.getBoundingClientRect() } : null;

  b.cursor = next;
  render();
  if (snap) animateFlip(snap, dir);
  return true;
}

function animateFlip({ node, rect }, dir) {
  const z = curZoom();
  node.classList.add('flip-clone');
  // CSS zoom 會把 left/top 一起放大，所以座標要先除回去才對得準
  node.style.left = (rect.left / z) + 'px';
  node.style.top = (rect.top / z) + 'px';
  node.style.zoom = z;
  // 以書脊（中間）為軸，整個跨頁往翻的方向倒下去
  node.style.transformOrigin = dir > 0 ? 'left center' : 'right center';
  document.body.appendChild(node);

  const anim = node.animate([
    { transform: 'perspective(2600px) rotateY(0deg)', filter: 'brightness(1)', opacity: 1 },
    { transform: `perspective(2600px) rotateY(${dir > 0 ? -82 : 82}deg)`, filter: 'brightness(.4)', opacity: .15 },
  ], { duration: 340, easing: 'cubic-bezier(.4,.0,.6,1)' });
  anim.onfinish = anim.oncancel = () => node.remove();
  setTimeout(() => node.remove(), 800);                 // 保險，避免殘留
}

/* 卡冊區：空白處按住拖曳可平移（放大後用來看細節），拖過就不觸發翻頁 */
(() => {
  let panning = false, moved = false, sx = 0, sy = 0, sl = 0, st = 0;
  spread.addEventListener('pointerdown', ev => {
    if (ev.button) return;
    // 卡片有自己的拖放；頁首的按鈕／輸入框也不能被 pointer capture 攔走，
    // 否則它們的 click 會被導到 #spread，被誤判成「點空白翻頁」
    if (ev.target.closest('.card, button, input, select, a, .page-meta')) return;
    panning = true; moved = false;
    sx = ev.clientX; sy = ev.clientY;
    sl = spread.scrollLeft; st = spread.scrollTop;
    try { spread.setPointerCapture(ev.pointerId); } catch {}
  });
  spread.addEventListener('pointermove', ev => {
    if (!panning) return;
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      moved = true;
      spread.classList.add('panning');
    }
    if (moved) { spread.scrollLeft = sl - dx; spread.scrollTop = st - dy; }
  });
  ['pointerup', 'pointercancel'].forEach(e => spread.addEventListener(e, () => {
    panning = false;
    spread.classList.remove('panning');
  }));
  // 拖曳結束的那一下 click 不要翻頁
  spread.addEventListener('click', ev => {
    if (!moved) return;
    moved = false;
    ev.stopPropagation();
  }, true);
})();

// 兩側空白處點一下就翻頁
const stage = document.querySelector('.stage');
function sideOf(ev) {
  const r = spread.getBoundingClientRect();
  return ev.clientX < r.left + r.width / 2 ? -1 : 1;
}
spread.addEventListener('click', ev => {
  if (ev.target !== spread) return;            // 只有點到空白底才翻
  flip(sideOf(ev));
});
spread.addEventListener('mousemove', ev => {
  const onBlank = ev.target === spread;
  spread.classList.toggle('zone-hover', onBlank);
  const dir = onBlank ? sideOf(ev) : 0;
  stage.classList.toggle('hint-left', dir === -1);
  stage.classList.toggle('hint-right', dir === 1);
});
spread.addEventListener('mouseleave', () => {
  spread.classList.remove('zone-hover');
  stage.classList.remove('hint-left', 'hint-right');
});

// 觸控板左右滑 / Shift+滾輪
let wheelLock = 0;
spread.addEventListener('wheel', ev => {
  const dx = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : (ev.shiftKey ? ev.deltaY : 0);
  if (Math.abs(dx) < 12) return;
  ev.preventDefault();
  const now = Date.now();
  if (now - wheelLock < 350) return;            // 防止一次滑動翻好幾頁
  wheelLock = now;
  flip(dx > 0 ? 1 : -1);
}, { passive: false });

// 觸控滑動
let touchX = null, touchY = null;
spread.addEventListener('touchstart', ev => {
  if (ev.touches.length !== 1) return;
  touchX = ev.touches[0].clientX;
  touchY = ev.touches[0].clientY;
}, { passive: true });
spread.addEventListener('touchend', ev => {
  if (touchX === null) return;
  const t = ev.changedTouches[0];
  const dx = t.clientX - touchX, dy = t.clientY - touchY;
  touchX = touchY = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) flip(dx < 0 ? 1 : -1);
}, { passive: true });

// 方向鍵
window.addEventListener('keydown', ev => {
  if (ev.ctrlKey || ev.altKey || /input|textarea|select/i.test(ev.target.tagName)) return;
  if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); flip(1); }
  else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); flip(-1); }
});

/* ---------- 依標籤填入本冊 ---------- */
/* 不讀 global state：load() 期間也會用到（此時 state 還在 TDZ） */
function sortKeyOf(code, cards) {
  const c = cards[code] || {}, d = DB[code] || {};
  const set = c.set || d.setDisp || d.set || '';
  const num = String(c.number || d.number || '').split('/')[0];
  return `${set}|${num.padStart(4, '0')}`;
}
function fillBinderWithLabel(b, labelId, cards) {
  const codes = Object.keys(cards)
    .filter(c => (cards[c].labels || []).includes(labelId))
    .sort((x, y) => sortKeyOf(x, cards).localeCompare(sortKeyOf(y, cards)));
  if (!codes.length) return 0;

  const n = slotCount(b.layout);
  const need = Math.ceil(codes.length / n);
  while (b.pages.length < need) b.pages.push(newPage(b.layout, `第 ${b.pages.length + 1} 頁`));
  b.pages.forEach(p => p.slots = new Array(n).fill(null));
  codes.forEach((code, i) => { b.pages[Math.floor(i / n)].slots[i % n] = code; });
  b.cursor = 0;
  return codes.length;
}

/* 選到卡池 → 切到卡池瀏覽 */
function pickPool(id) {
  curPool = id;
  localStorage.setItem('pkmn-cur-pool', curPool);
  if (!galleryMode) { galleryMode = true; localStorage.setItem('pkmn-gallery', '1'); applyGalleryMode(); }
  render();
}

/* 名稱欄：直接改目前卡冊或卡池的名字 */
$('#ctxName').oninput = e => {
  const v = e.target.value;
  if (galleryMode) {
    const p = state.pools.find(x => x.id === curPool);
    if (p) p.name = v;
  } else {
    binder().name = v;
  }
  save();
  renderCtx();
};
$('#ctxName').onblur = () => { renderCtx(); render(); };
$('#ctxName').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
document.querySelectorAll('[data-newbinder]').forEach(btn => {
  btn.onclick = () => {
    const layout = btn.dataset.newbinder;
    const n = prompt(`新 ${layout} 卡冊名稱（預設 ${DEFAULT_PAGES} 頁）`, `卡冊 ${state.binders.length + 1}`);
    if (!n) return;
    const b = newBinder(n, layout);
    state.binders.push(b);
    state.active = b.id;
    render();
  };
});
/* 卡冊排序：這本往前／往後移一格 */
function moveBinder(dir) {
  const i = state.binders.findIndex(b => b.id === binder().id);
  const to = i + dir;
  if (i < 0 || to < 0 || to >= state.binders.length) return;
  state.binders.splice(to, 0, state.binders.splice(i, 1)[0]);
  render();
  toast(`已移到第 ${to + 1} 本`);
}
$('#btnBinderUp').onclick = () => moveBinder(-1);
$('#btnBinderDown').onclick = () => moveBinder(1);

$('#btnDeleteBinder').onclick = () => {
  if (state.binders.length <= 1) return toast('至少要留一本卡冊');
  const b = binder();
  if (!confirm(`刪除「${b.name}」？卡片會退回卡池。`)) return;
  state.binders = state.binders.filter(x => x.id !== b.id);
  state.active = state.binders[0].id;
  render();
};
$('#langSelect').onchange = e => { state.lang = e.target.value; render(); };

/* ---------- 標籤管理 ---------- */
/* 篩選下拉開合 */
document.querySelectorAll('.dd').forEach(dd => {
  dd.querySelector('.dd-btn').onclick = ev => {
    ev.stopPropagation();
    const open = dd.classList.contains('open');
    document.querySelectorAll('.dd').forEach(x => x.classList.remove('open'));
    dd.classList.toggle('open', !open);
  };
  dd.querySelector('.dd-panel').addEventListener('click', ev => ev.stopPropagation());
});
document.addEventListener('click', () =>
  document.querySelectorAll('.dd').forEach(x => x.classList.remove('open')));

/* 側邊欄寬度：按住中間那條拖曳 */
(() => {
  const bar = $('#resizer');
  const MINW = 200, MAXW = 560;
  const apply = w => document.documentElement.style.setProperty('--sidebar', w + 'px');
  const saved = +localStorage.getItem('pkmn-sidebar') || 280;
  apply(Math.min(MAXW, Math.max(MINW, saved)));

  let dragging = false;
  bar.addEventListener('pointerdown', ev => {
    dragging = true;
    bar.classList.add('dragging');
    document.body.classList.add('resizing');
    bar.setPointerCapture(ev.pointerId);
  });
  bar.addEventListener('pointermove', ev => {
    if (!dragging) return;
    const w = Math.min(MAXW, Math.max(MINW, ev.clientX));
    apply(w);
  });
  const stop = ev => {
    if (!dragging) return;
    dragging = false;
    bar.classList.remove('dragging');
    document.body.classList.remove('resizing');
    localStorage.setItem('pkmn-sidebar', Math.round(ev.clientX));
    try { bar.releasePointerCapture(ev.pointerId); } catch {}
  };
  bar.addEventListener('pointerup', stop);
  bar.addEventListener('pointercancel', stop);
  bar.addEventListener('dblclick', () => { apply(280); localStorage.setItem('pkmn-sidebar', 280); });
})();

$('#btnClearFilter').onclick = () => {
  Object.values(filters).forEach(m => m.clear());
  renderLabelBar(); renderPool();
  toast('已清除篩選');
};
$('#btnNewLabel').onclick = () => {
  const name = prompt('標籤名稱（zh-TW）');
  if (!name) return;
  const color = prompt('顏色（hex）', '#ff9f43') || '#ff9f43';
  state.labels.push({ id: uid(), name: name.trim(), color: color.trim() });
  render();
};
function deleteLabel(id) {
  const l = labelOf(id);
  if (!l || !confirm(`刪除標籤「${l.name}」？`)) return;
  state.removedLabels = [...new Set([...(state.removedLabels || []), id])];   // 不讓 cards.js 回填
  state.labels = state.labels.filter(x => x.id !== id);
  Object.values(state.cards).forEach(c => c.labels = (c.labels || []).filter(x => x !== id));
  filters.label.delete(id);
  render();
}

/* ---------- 新增卡片代碼 ---------- */
/* 可解析：「sv11W F 014 ball」「sm9a 021」「s10b F 020 pokemonGo」「as5a141」 */
function parseCardLine(line) {
  const parts = line.replace(/[|,]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;

  let setTok = parts.shift();
  let zhTW = false, labels = [], numbers = [], rarity = '', words = [];

  // 代碼本身黏著數字：sm9a021 → sm9a + 021
  const glued = /^([a-z]+\d*[a-z]*?)(\d{3})$/i.exec(setTok);
  if (glued) { setTok = glued[1]; numbers.push(glued[2]); }
  if (/f$/i.test(setTok) && !/^sv\d+$/i.test(setTok)) {
    // 結尾 F 直接黏在 set：m2F → m2 + 繁中
    const m = /^(.*?)f$/i.exec(setTok);
    if (m && m[1]) { setTok = m[1]; zhTW = true; }
  }

  parts.forEach(tok => {
    const t = tok.toLowerCase();
    if (t === 'f') { zhTW = true; return; }
    if (t === 'label') return;
    if (/^\d{1,3}$/.test(t)) { numbers.push(t.padStart(3, '0')); return; }
    if (/^(ar|sar|sr|ur|mur|rr|hr|csr|chr)$/.test(t)) { rarity = t.toUpperCase(); return; }
    if (LABEL_ALIAS[t]) { labels.push(LABEL_ALIAS[t]); return; }
    words.push(tok);
  });

  if (!numbers.length) numbers.push('');
  const setDisp = zhTW ? `${setTok.toUpperCase()} F` : setTok.toUpperCase();

  const wanted = true;              // 新增的卡預設標「想要」
  return numbers.map(num => ({
    status: wanted ? 'wanted' : 'owned',
    code: `${setTok}${zhTW ? '-f' : ''}${num ? '-' + num : ''}`.toLowerCase(),
    set: setDisp,
    srcVer: setTok.toLowerCase(),
    number: num,
    rarity,
    lang: zhTW ? 'zh-TW' : 'ja',
    ja: '',
    zh: words.join(' '),
    labels: [...new Set(labels)],
  }));
}


/* 搜尋框 = 新增框：查不到就按 Enter 直接建卡（圖片之後跑 fetch-cards.mjs 補） */
const searchBox = $('#poolSearch');
searchBox.addEventListener('input', () => { renderPool(); updateAddHint(); });
searchBox.addEventListener('keydown', ev => {
  if (ev.key !== 'Enter') return;
  const q = searchBox.value.trim();
  if (!q || poolMatches(q).length) return;
  addFromQuery(q);
});

function poolMatches(q) {
  const s = q.toLowerCase();
  return Object.keys(state.cards).filter(code => {
    const d = card(code);
    const labelNames = (d.labels || []).map(id => (labelOf(id) || {}).name || '').join(' ');
    return `${code} ${d.ja} ${d.zh} ${d.en} ${d.set} ${d.number} ${d.rarity} ${d.artist} ${labelNames}`
      .toLowerCase().includes(s);
  });
}
function updateAddHint() {
  const box = $('#addHint');
  const q = searchBox.value.trim();
  if (!q || poolMatches(q).length) { box.hidden = true; return; }
  const parsed = parseCardLine(q) || [];
  box.hidden = false;
  box.innerHTML = parsed.length
    ? `卡池沒有這張。按 <b>Enter</b> 新增 ${parsed.length} 張：${parsed.map(p => esc(p.code)).join('、')}`
    : '看不懂這個代碼，格式像 <b>sv11W F 014</b>';
}
function addFromQuery(q) {
  const parsed = parseCardLine(q) || [];
  if (!parsed.length) return toast('看不懂這個代碼');
  let added = 0;
  parsed.forEach(c => {
    if (state.cards[c.code]) return;
    state.cards[c.code] = { ...c, addedAt: Date.now(), pool: curPool === 'all' ? 'main' : curPool };
    pending.add(c.code);
    added++;
  });
  searchBox.value = '';
  savePending();
  render();
  updateAddHint();
  toast(added ? `已加入 ${added} 張，記得跑 fetch-cards.mjs 抓圖` : '這張已經在卡池裡');
}

/* 還沒抓圖的卡：列在側邊欄，可一鍵複製成 codes.txt 內容 */
const pending = new Set(JSON.parse(localStorage.getItem('pkmn-pending') || '[]'));
function savePending() { localStorage.setItem('pkmn-pending', JSON.stringify([...pending])); }
function renderPending() {
  [...pending].forEach(c => { if (DB[c] && DB[c].img) pending.delete(c); });   // 抓到圖就移出
  savePending();
  const box = $('#pending');
  if (!pending.size) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  box.innerHTML = `
    <div class="pending-head">待抓圖 <b>${pending.size}</b> 張</div>
    <div class="pending-list">${[...pending].map(esc).join('、')}</div>
    <div class="pending-btns">
      <button id="pdCopy" class="btn tiny">複製 codes.txt 行</button>
      <button id="pdClear" class="btn tiny danger">清除清單</button>
    </div>`;
  $('#pdCopy').onclick = ev => copyText([...pending].map(code => {
    const c = state.cards[code] || {};
    return [code, c.srcVer || '', c.number || '', c.rarity || '', c.lang || 'ja',
            (c.labels || []).join('+'), c.status || 'owned', c.zh || ''].join(',');
  }).join('\n'), ev.currentTarget);
  $('#pdClear').onclick = () => { pending.clear(); savePending(); renderPending(); };
}
document.querySelectorAll('#poolTabs .tab[data-tab]').forEach(t => {
  t.onclick = () => { poolTab = t.dataset.tab; renderPool(); };
});
/* ---------- 卡池管理 ---------- */
$('#btnNewPool').onclick = () => {
  const n = prompt('新卡池名稱', `卡池 ${state.pools.length + 1}`);
  if (!n) return;
  const p = { id: uid(), name: n.trim() };
  state.pools.push(p);
  curPool = p.id;
  localStorage.setItem('pkmn-cur-pool', curPool);
  render();
};
$('#btnDeletePool').onclick = () => {
  const p = state.pools.find(x => x.id === curPool);
  if (!p) return toast('先選一個卡池');
  if (p.id === 'main') return toast('主卡池不能刪');
  const n = Object.values(state.cards).filter(c => c.pool === p.id).length;
  if (!confirm(`刪除卡池「${p.name}」？裡面的 ${n} 張卡會回到主卡池（卡片不會不見）。`)) return;
  Object.values(state.cards).forEach(c => { if (c.pool === p.id) c.pool = 'main'; });
  state.pools = state.pools.filter(x => x.id !== p.id);
  curPool = 'all';
  localStorage.setItem('pkmn-cur-pool', curPool);
  render();
  toast(`已刪除卡池，${n} 張卡回到主卡池`);
};

$('#btnShowPlaced').onclick = () => {
  showPlaced = !showPlaced;
  localStorage.setItem('pkmn-show-placed', showPlaced ? '1' : '0');
  renderPool();
  toast(showPlaced ? '顯示已放入本冊的卡' : '已放入的卡從卡池隱藏');
};

$('#btnWantMask').onclick = () => {
  wantMask = !wantMask;
  localStorage.setItem('pkmn-want-mask', wantMask ? '1' : '0');
  applyWantMask();
  toast(wantMask ? '「缺」的卡加上灰階遮蓋' : '已移除「缺」的卡遮蓋，顯示原圖');
};

/* ---------- 匯出 / 匯入 ---------- */
$('#btnExport').onclick = () =>
  download('binder-export.json', JSON.stringify(state, null, 2), 'application/json');
$('#fileImport').onchange = e => {
  const f = e.target.files[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = JSON.parse(r.result);
      if (!s.binders) throw new Error('格式不符');
      state = s;
      state.labels = state.labels || SEED_LABELS.map(l => ({ ...l }));
      state.lang = state.lang || 'zh-TW';
      render();
      toast('匯入完成');
    } catch (err) { alert('匯入失敗：' + err.message); }
  };
  r.readAsText(f);
  e.target.value = '';
};
$('#btnReset').onclick = () => {
  if (!confirm('清空所有卡冊、卡池與標籤，回到預設？')) return;
  localStorage.removeItem(LS_KEY);
  state = defaultState();
  selected = null;
  Object.values(filters).forEach(m => m.clear());
  render();
};

/* ---------- utils ---------- */
function el(tag, cls) { const d = document.createElement(tag); if (cls) d.className = cls; return d; }
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- 與 repo 快照（data/binder.json）對齊 ----------
 * 本機是唯一真相源：改完推上 git，線上第一次開啟的人就會吃到同一份排版。
 * 這台瀏覽器已經有資料時不會動它，要強制同步請按選單的「⟳ 從快照重載」。*/
async function fetchSnapshot() {
  const res = await fetch('data/binder.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const d = await res.json();
  if (!d || !Array.isArray(d.binders)) throw new Error('快照格式不對');
  return d;
}
$('#btnReloadSnapshot').onclick = async () => {
  if (!/^https?:$/.test(location.protocol))
    return alert('用 file:// 開啟時讀不到快照，請改用 node server.cjs 或線上網址。');
  if (!confirm('用 repo 裡的 data/binder.json 覆蓋這台瀏覽器的資料？\n（本機未推上去的改動會不見）')) return;
  try {
    const d = await fetchSnapshot();
    localStorage.setItem(LS_KEY, JSON.stringify(d));
    location.reload();
  } catch (e) {
    alert('讀不到快照：' + e.message);
  }
};

(async () => {
  // 第一次開啟（這台瀏覽器還沒有資料）就直接套用 repo 的快照
  if (!localStorage.getItem(LS_KEY) && /^https?:$/.test(location.protocol)) {
    try {
      const d = await fetchSnapshot();
      localStorage.setItem(LS_KEY, JSON.stringify(d));
      state = load();
    } catch { /* 沒有快照就用預設種子 */ }
  }

  applyPreviewMode();
  applyGalleryMode();
  applyLayoutMode();
  applyWantMask();
  applyScrollMode();
  render();
  // 開啟時預設套用「符合視窗」；圖片載入後尺寸才穩，所以延後一拍再算
  requestAnimationFrame(() => requestAnimationFrame(fitIfUnset));
  window.addEventListener('load', () => setTimeout(fitIfUnset, 80));
  // 載入穩定後才開始自動寫檔
  setTimeout(() => { allowSync = true; }, 1200);
})();
})();
