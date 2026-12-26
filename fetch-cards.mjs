#!/usr/bin/env node
/**
 * 遊遊亭 (yuyu-tei.jp) 卡圖抓取器 — 低速、有禮貌、可續跑
 *
 *   node fetch-cards.mjs                 # 依 codes.txt 抓圖
 *   node fetch-cards.mjs --inspect       # 只比對、印候選，不下載（調 query 用）
 *   node fetch-cards.mjs --list m2a      # 印出某個 set 的全部卡（找卡號用）
 *   node fetch-cards.mjs --force         # 已有圖也重抓
 *   node fetch-cards.mjs --refresh       # 忽略 set 頁快取，重抓清單
 *   node fetch-cards.mjs --game poc      # 切換遊戲分類（預設 poc = 寶可夢卡）
 *
 * 抓法：
 *   1. 抓該 set 的清單頁 https://yuyu-tei.jp/sell/<game>/s/<ver>（存進 .cache/，預設 7 天內不重抓）
 *   2. 從清單解析每張卡的 卡號 / 稀有度 / 卡名 / 圖片 id
 *   3. 比對 codes.txt 的 query（卡號或日文卡名）+ rarity，下載全尺寸圖
 *      https://card.yuyu-tei.jp/<game>/front/<ver>/<cid>.jpg
 *
 * 防封：單執行緒、request 間隔 2.5–4.0s 隨機、429/5xx 指數退避、已抓過跳過、set 頁快取。
 * 需求：Node 18+
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IMG_DIR = path.join(ROOT, 'images');
const CACHE_DIR = path.join(ROOT, '.cache');
const CODES_FILE = path.join(ROOT, 'codes.txt');
const OUT_JS = path.join(ROOT, 'cards.js');
const OUT_JSON = path.join(ROOT, 'cards.json');

/* ---------- 節流設定 ---------- */
const MIN_DELAY = 2500;        // 兩次 request 最短間隔 (ms)
const JITTER    = 1500;        // 額外隨機 0–1.5s
const MAX_RETRY = 4;
const BACKOFF   = 10_000;      // 重試等待 BACKOFF * 2^(n-1)
const TIMEOUT   = 30_000;
const CACHE_TTL = 7 * 24 * 3600 * 1000;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
           '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const args    = process.argv.slice(2);
const INSPECT = args.includes('--inspect');
const FORCE   = args.includes('--force');
const REFRESH = args.includes('--refresh');
const GAME    = valOf('--game') || 'poc';
const LIST    = valOf('--list');

function valOf(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
}

const setUrl   = ver => `https://yuyu-tei.jp/sell/${GAME}/s/${ver}`;
const frontUrl = (ver, cid) => `https://card.yuyu-tei.jp/${GAME}/front/${ver}/${cid}.jpg`;

const log = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- 單執行緒節流閘 ---------- */
let lastHit = 0;
async function gate() {
  const wait = lastHit + MIN_DELAY + Math.random() * JITTER - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit = Date.now();
}

async function polite(url, { binary = false } = {}) {
  for (let attempt = 1; attempt <= MAX_RETRY; attempt++) {
    await gate();
    let res;
    try {
      res = await fetch(url, {
        signal: AbortSignal.timeout(TIMEOUT),
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'ja,zh-TW;q=0.8,en;q=0.6',
          'Accept': binary ? 'image/avif,image/webp,image/*,*/*;q=0.8'
                           : 'text/html,application/xhtml+xml,*/*;q=0.8',
          'Referer': `https://yuyu-tei.jp/sell/${GAME}/s/search`,
        },
      });
    } catch (e) {
      log(`    ! 連線失敗 (${attempt}/${MAX_RETRY}): ${e.message}`);
      if (attempt === MAX_RETRY) throw e;
      await sleep(BACKOFF * 2 ** (attempt - 1));
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const back = BACKOFF * 2 ** (attempt - 1);
      log(`    ! HTTP ${res.status}，退避 ${back / 1000}s (${attempt}/${MAX_RETRY})`);
      if (attempt === MAX_RETRY) throw new Error(`HTTP ${res.status}`);
      await sleep(back);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return binary ? Buffer.from(await res.arrayBuffer()) : await res.text();
  }
}

/* ---------- set slug 正規化：數字補成 2 位 ----------
 * m2a → m02a, m4 → m04, sm9a → sm09a, sv4k → sv04k
 * 已是 2 位的不動：sv11w, s10b, m02a
 */
function normVer(v) {
  if (!v) return '';
  const s = String(v).trim().toLowerCase();
  const m = /^([a-z]+)(\d+)([a-z]*)$/.exec(s);
  if (!m) return s;
  const [, pre, num, suf] = m;
  return `${pre}${num.padStart(2, '0')}${suf}`;
}

/* 寫進 cards.js 的非圖片欄位（卡冊會直接吃，卡池自動出現這些卡） */
function meta(c) {
  return {
    setDisp: `${(c.rawVer || '').toUpperCase()}${c.lang === 'zh-TW' ? ' F' : ''}`,
    lang: c.lang,
    labels: c.labels,
    status: c.status,
    zh: c.zh || '',
    pool: c.pool || 'main',   // 'auto' 會在抓到稀有度後改寫
  };
}

/* 抓不到的卡：仍寫進 db（沒有 img），卡冊會顯示空卡並標「找不到」 */
function markNotFound(db, c, why) {
  db[c.code] = {
    ...meta(c),
    labels: [...new Set([...(c.labels || []), 'notFound'])],
    name: '',
    set: c.ver,
    number: c.query,
    rarity: c.rarity || '',
    img: null,
    notFound: true,
    reason: why,
  };
}

/* ---------- 解析 set 清單頁 ---------- */
// <img src=".../100_140/<ver>/<cid>.jpg" alt="199/193 AR コダック" ...>
const CARD_RE = new RegExp(
  `card\\.yuyu-tei\\.jp/${GAME}/100_140/([a-z0-9-]+)/(\\d+)\\.jpg"\\s*alt="([^"]*)"`, 'g');

function parseSet(html) {
  const out = [];
  for (const m of html.matchAll(CARD_RE)) {
    const [, ver, cid, alt] = m;
    const a = alt.replace(/\s+/g, ' ').trim();
    const mm = /^(\S+)\s+(\S+)\s*(.*)$/.exec(a) || [];
    out.push({ ver, cid, num: mm[1] || '', rarity: mm[2] || '', name: (mm[3] || '').trim(), alt: a });
  }
  return out;
}

async function getSet(ver) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `${ver}.html`);
  if (!REFRESH) {
    const st = await fs.stat(file).catch(() => null);
    if (st && Date.now() - st.mtimeMs < CACHE_TTL) {
      return parseSet(await fs.readFile(file, 'utf8'));
    }
  }
  log(`  ↓ 抓 set 清單 ${setUrl(ver)}`);
  const html = await polite(setUrl(ver));
  await fs.writeFile(file, html);
  return parseSet(html);
}

/* PROMO 之類沒有清單頁的 set：退回搜尋頁 */
async function searchCards(q) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `search-${encodeURIComponent(q)}.html`);
  if (!REFRESH) {
    const st = await fs.stat(file).catch(() => null);
    if (st && Date.now() - st.mtimeMs < CACHE_TTL) return parseSet(await fs.readFile(file, 'utf8'));
  }
  const url = `https://yuyu-tei.jp/sell/${GAME}/s/search?search_word=${encodeURIComponent(q)}`;
  log(`  ↓ 改用搜尋頁 ${url}`);
  const html = await polite(url);
  await fs.writeFile(file, html);
  return parseSet(html);
}

/* ---------- 比對 ---------- */
const numKey = n => String(n).split('/')[0].replace(/^0+/, '');

function match(cards, { query, rarity, ver }) {
  const inSet = cards.filter(c => c.ver === ver);          // 排除頁面下方的「其他 set 推薦」
  if (!inSet.length) return { hit: null, pool: [], bad: true };

  const q = String(query || '').trim();
  const byRarity = rarity ? inSet.filter(c => c.rarity.toLowerCase() === rarity.toLowerCase()) : inSet;
  const pool = byRarity.length ? byRarity : inSet;

  let hit = null;
  // cid:10040 → 直接用遊遊亭卡片頁網址裡的 id 比對
  const cid = /^cid:(\d+)$/i.exec(q);
  if (cid) return { hit: inSet.find(c => c.cid === cid[1]) || null, pool: inSet, bad: false };

  if (/^\d+$/.test(q)) {
    hit = pool.find(c => numKey(c.num) === numKey(q));
  }
  if (!hit && q) {
    hit = pool.find(c => c.name === q) || pool.find(c => c.name.includes(q));
  }
  return { hit, pool, bad: false };
}

/* ---------- codes.txt ---------- */
// 格式：code,ver,query,rarity,lang,labels  （query = 卡號 或 日文卡名；lang/labels 可省略）
async function readCodes() {
  const raw = await fs.readFile(CODES_FILE, 'utf8').catch(() => '');
  return raw.split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith('#'))
    .map(l => {
      const [code, ver, query, rarity, lang, labels, status, zh, pool] =
        l.split(',').map(s => (s || '').trim());
      return {
        code: code.toLowerCase(), ver: normVer(ver), rawVer: ver, query, rarity,
        lang: lang || 'ja',
        labels: labels ? labels.split('+').filter(Boolean) : [],
        status: status === 'wanted' ? 'wanted' : 'owned',
        zh: zh || '',
        pool: pool || 'main',
      };
    })
    .filter(c => c.code);
}

/* ---------- main ---------- */
async function main() {
  if (LIST) {
    const ver = normVer(LIST);
    const cards = await getSet(ver);
    const mine = cards.filter(c => c.ver === ver);
    if (!mine.length) return log(`set「${LIST}」(→${ver}) 不存在或無卡片`);
    log(`${ver}：${mine.length} 張`);
    mine.sort((a, b) => (+numKey(a.num) || 0) - (+numKey(b.num) || 0))
        .forEach(c => log(`  ${c.num.padEnd(10)} ${c.rarity.padEnd(5)} ${c.name}`));
    return;
  }

  await fs.mkdir(IMG_DIR, { recursive: true });
  const list = await readCodes();
  if (!list.length) {
    log(`codes.txt 沒有可抓的項目：\n${CODES_FILE}`);
    return;
  }

  const db = JSON.parse(await fs.readFile(OUT_JSON, 'utf8').catch(() => '{}'));
  log(`遊戲: ${GAME} | 待處理 ${list.length} 張 | 間隔 ${MIN_DELAY}–${MIN_DELAY + JITTER}ms` +
      `${INSPECT ? ' | INSPECT' : ''}\n`);

  let ok = 0, skip = 0, fail = 0;
  const setCache = new Map();

  for (const [i, c] of list.entries()) {
    const file = path.join(IMG_DIR, `${c.code}.jpg`);
    const exists = await fs.access(file).then(() => true, () => false);
    // 圖在、但 db 沒有這筆（例如 code 改過名）→ 不跳過，重建 db 條目
    if (exists && db[c.code] && !FORCE && !INSPECT) {
      log(`[${i + 1}/${list.length}] ${c.code} — 已有圖，跳過`);
      // 不連網，但把 codes.txt 的 meta（語言／標籤／顯示 set）同步進 db
      if (db[c.code]) Object.assign(db[c.code], meta(c));
      skip++;
      continue;
    }

    log(`[${i + 1}/${list.length}] ${c.code} — ${c.rawVer}→${c.ver} 找「${c.query}」${c.rarity ? ' ' + c.rarity : ''}`);
    try {
      if (!setCache.has(c.ver)) setCache.set(c.ver, await getSet(c.ver));
      let cards = setCache.get(c.ver);
      let { hit, pool, bad } = match(cards, c);

      if (bad) {
        // 清單頁查無此 set（PROMO 常見）→ 退回搜尋頁
        cards = await searchCards(c.query);
        ({ hit, pool, bad } = match(cards, c));
      }
      if (bad) {
        log(`  × set「${c.rawVer}」在遊遊亭查無（清單頁與搜尋頁都沒有）→ 標為「找不到」`);
        if (!INSPECT) markNotFound(db, c, `set ${c.rawVer} 查無`);
        fail++;
        continue;
      }
      if (!hit) {
        log(`  × 比對不到卡號／卡名 → 標為「找不到」。該 set ${c.rarity || '全部'} 共 ${pool.length} 張，前 10：`);
        pool.slice(0, 10).forEach(x => log(`     ${x.num.padEnd(10)} ${x.rarity.padEnd(5)} ${x.name}`));
        if (!INSPECT) markNotFound(db, c, `${c.rawVer} 內找不到「${c.query}」`);
        fail++;
        continue;
      }
      log(`  → ${hit.num} ${hit.rarity} ${hit.name}`);
      if (INSPECT) continue;

      const buf = await polite(frontUrl(hit.ver, hit.cid), { binary: true });
      await fs.writeFile(file, buf);
      // pool=auto：依稀有度自動分流（SAR→高價卡池；AR/CSR/CHR/RRR→AR 卡池）
      const autoPool = c.pool === 'auto'
        ? (/^SAR$/i.test(hit.rarity) ? 'highValue'
          : /^(AR|CSR|CHR|RRR)$/i.test(hit.rarity) ? 'arPool' : 'main')
        : c.pool;
      db[c.code] = {
        ...meta({ ...c, pool: autoPool }),
        name: hit.name,
        set: hit.ver,
        number: hit.num,
        rarity: hit.rarity,
        img: `images/${c.code}.jpg`,
        source: frontUrl(hit.ver, hit.cid),
        page: `https://yuyu-tei.jp/sell/${GAME}/card/${hit.ver}/${hit.cid}`,
      };
      log(`  ✓ ${(buf.length / 1024).toFixed(0)}KB → images/${c.code}.jpg`);
      ok++;
    } catch (e) {
      log(`  × 失敗：${e.message} → 標為「找不到」`);
      if (!INSPECT) markNotFound(db, c, e.message);
      fail++;
    }
  }

  if (!INSPECT) {
    await fs.writeFile(OUT_JSON, JSON.stringify(db, null, 2));
    await fs.writeFile(OUT_JS, `// 由 fetch-cards.mjs 產生\nwindow.CARD_DB = ${JSON.stringify(db, null, 2)};\n`);
    log(`\n完成：成功 ${ok}／跳過 ${skip}／失敗 ${fail}`);
    log('已更新 cards.js（重整 index.html 即可看到圖）');
  }
}

main().catch(e => { console.error(e); process.exit(1); });
