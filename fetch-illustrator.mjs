#!/usr/bin/env node
/**
 * artofpkm.com 繪師頁卡片抓取器 — 走真實 Chrome，過 Cloudflare
 *
 *   node fetch-illustrator.mjs ooyama                  # 抓繪師 ooyama 的全部卡 → JSON
 *   node fetch-illustrator.mjs ooyama --inspect        # 只印頁面結構／API 候選，不寫檔（調 selector 用）
 *   node fetch-illustrator.mjs ooyama --headless       # 無頭（profile 已有 CF clearance 才會過）
 *   node fetch-illustrator.mjs ooyama --lang en        # 預設 ja
 *   node fetch-illustrator.mjs ooyama --out foo.json   # 自訂輸出檔
 *
 * 為什麼不用 fetch()：artofpkm 掛 Cloudflare challenge，純 HTTP 一律 403
 * （回的是 "Just a moment..." 挑戰頁）。要一個真的瀏覽器跑完 JS 挑戰。
 *
 * 抓法：
 *   1. 用 playwright-core 開「本機已安裝的 Chrome」（channel: chrome，不另外下載 chromium）
 *   2. persistent profile 放 .cache/pw-artofpkm/，CF clearance cookie 會留著，之後可 --headless
 *   3. 攔所有 JSON response：站台若有 API，直接吃 API 的資料（最準）
 *   4. 沒 API 就退回 DOM 爬：捲到底觸發 lazy-load／按「載入更多」，再抽卡片
 *
 * 需求：Node 18+、本機裝有 Chrome
 *   npm i playwright-core        # 不會下載 chromium，只有 driver
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.join(ROOT, '.cache');
const PROFILE_DIR = path.join(CACHE_DIR, 'pw-artofpkm');
const API_DUMP_DIR = path.join(CACHE_DIR, 'artofpkm-api');

const args = process.argv.slice(2);
const INSPECT = args.includes('--inspect');
const HEADLESS = args.includes('--headless');
const LANG = valOf('--lang') || 'ja';
const SLUG = args.find(a => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--lang'
                                                && args[args.indexOf(a) - 1] !== '--out');
const OUT = valOf('--out') || path.join(ROOT, 'data', `illustrator-${SLUG || 'unknown'}.json`);

function valOf(flag) {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
}

const log = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!SLUG) {
  log('用法：node fetch-illustrator.mjs <illustrator-slug> [--inspect] [--headless] [--lang ja] [--out file.json]');
  process.exit(1);
}

const PAGE_URL = `https://www.artofpkm.com/illustrators/${SLUG}?lang=${LANG}`;

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  log('缺 playwright-core。先安裝（不會下載 chromium，只有 driver）：\n');
  log('  cd pokemon-binder && npm i playwright-core\n');
  process.exit(1);
}

/* ---------- Cloudflare 等待 ----------
 * 不能只看英文標題：CF 挑戰頁會跟著 Accept-Language 變成「しばらくお待ちください...」。
 * 改用挑戰頁本身的 DOM 特徵判斷，語言無關。
 */
async function waitPastCloudflare(page, budgetMs = 90_000) {
  const deadline = Date.now() + budgetMs;
  while (Date.now() < deadline) {
    const blocked = await page.evaluate(() => !!document.querySelector(
      '#challenge-form, #challenge-running, #cf-chl-widget, [id^="cf-chl"], script[src*="challenges.cloudflare.com"]'
    )).catch(() => true);
    if (!blocked) return true;
    log('  … Cloudflare 挑戰中，等待（有勾選框就手動點一下，視窗是開著的）');
    await sleep(3000);
  }
  return false;
}

/* ---------- 把所有可能是卡片清單的 JSON 攔下來 ---------- */
function attachApiSniffer(page, bucket) {
  page.on('response', async res => {
    try {
      const ct = res.headers()['content-type'] || '';
      if (!ct.includes('json')) return;
      const url = res.url();
      if (/\/_next\/static\//.test(url)) return;           // 建置產物，不是資料
      const body = await res.json().catch(() => null);
      if (!body) return;
      bucket.push({ url, status: res.status(), body });
    } catch { /* response 已被 GC 或非 JSON，忽略 */ }
  });
}

/* ---------- 把 JSON 裡「長得像卡片陣列」的節點找出來 ---------- */
const CARD_HINT = /(card|illustration|artwork|set|rarity|number|image)/i;

function findCardArrays(node, pathStr = '$', out = [], depth = 0) {
  if (depth > 8 || node == null) return out;
  if (Array.isArray(node)) {
    const objs = node.filter(x => x && typeof x === 'object' && !Array.isArray(x));
    if (objs.length >= 3) {
      const keys = [...new Set(objs.flatMap(o => Object.keys(o)))];
      if (keys.some(k => CARD_HINT.test(k))) {
        out.push({ path: pathStr, count: node.length, keys, sample: objs[0] });
      }
    }
    node.slice(0, 3).forEach((v, i) => findCardArrays(v, `${pathStr}[${i}]`, out, depth + 1));
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) findCardArrays(v, `${pathStr}.${k}`, out, depth + 1);
  }
  return out;
}

/* ---------- 等卡片 tile 出現（整頁 server-render，沒有分頁／載入更多） ---------- */
async function waitForTiles(page) {
  await page.waitForSelector('a.card-tile', { timeout: 30_000 }).catch(() => {});
  // tile 是全量輸出的，捲動只為了讓 lazy 圖進場；資料本身讀 data-lightbox-* 不靠 <img>
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
  await sleep(600);
  return page.$$eval('a.card-tile', els => els.length).catch(() => 0);
}

/* ---------- DOM 爬卡 ----------
 * 版面（2026-12 實測）：
 *   <details><summary>TCG (65)</summary>
 *     <a class="group card-tile" href="/sets/592/card/37"
 *        data-lightbox-src="https://cdn.artofpkm.com/<key>"   ← 全尺寸圖
 *        data-lightbox-width/height data-lightbox-orientation
 *        data-lightbox-title="Pikachu, 30th CELEBRATION · Poké Ball Mirror">
 *       <img src="…">                              ← 縮圖
 *       <div class="card-title card-tile-title">Pikachu</div>
 *       <p class="card-tile-native" lang="ja">ピカチュウ</p>
 *       <div class="card-tile-meta">
 *         <div class="card-subtitle card-tile-number">037/103</div>
 *         <div class="card-subtitle">30th CELEBRATION</div>   ← set 名（可能多一個變體名）
 */
async function scrapeDom(page) {
  return page.evaluate(() => {
    const abs = u => { try { return new URL(u, location.href).href; } catch { return u || null; } };
    const txt = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();

    const cards = [...document.querySelectorAll('a.card-tile')].map(a => {
      const href = a.getAttribute('href') || '';
      const m = /\/sets\/(\d+)\/card\/(\d+)/.exec(href);
      const subs = [...a.querySelectorAll('.card-tile-meta .card-subtitle')].map(txt);
      const number = txt(a.querySelector('.card-tile-number')) || null;
      const rest = subs.filter(s => s && s !== number);
      const lbTitle = a.getAttribute('data-lightbox-title') || '';
      // 「Cubchoo, Black Bolt · Poké Ball Mirror」= 卡名, set · 變體
      // 變體卡的 .card-subtitle 只印變體名、不印 set，所以 set 一律從 lightbox title 取，
      // 取不到才退回 subtitle。
      const afterName = lbTitle.includes(',') ? lbTitle.slice(lbTitle.indexOf(',') + 1).trim() : '';
      const [lbSet, ...lbRest] = afterName.split('·').map(s => s.trim()).filter(Boolean);
      const variant = lbRest.length ? lbRest.join(' · ') : null;
      const section = txt(a.closest('details')?.querySelector('summary'));

      return {
        url: abs(href),
        setId: m ? Number(m[1]) : null,
        cardId: m ? Number(m[2]) : null,
        name: txt(a.querySelector('.card-tile-title')) || null,
        nativeName: txt(a.querySelector('.card-tile-native')) || null,
        nativeLang: a.querySelector('.card-tile-native')?.getAttribute('lang') || null,
        number,                                   // 037/103
        set: lbSet || rest[0] || null,            // 30th CELEBRATION
        variant,                                  // Poké Ball Mirror / null
        section: section ? section.replace(/\s*\(\d+\)\s*$/, '') : null,   // TCG / Pocket
        img: a.getAttribute('data-lightbox-src') || null,                  // 全尺寸
        thumb: a.querySelector('img')?.getAttribute('src') || null,
        width: Number(a.getAttribute('data-lightbox-width')) || null,
        height: Number(a.getAttribute('data-lightbox-height')) || null,
        orientation: a.getAttribute('data-lightbox-orientation') || null,
        lightboxTitle: lbTitle || null,
      };
    });

    // 繪師本人：h1 是英文名，隔壁是母語名；Cards / Artwork / Products 是各自一組
    // 「label + 數字」的小區塊，標籤與數字分屬不同元素，所以找到標籤葉節點再讀它父層的文字。
    const h1 = document.querySelector('h1');
    const stat = label => {
      for (const el of document.querySelectorAll('div, span, p, dt, dd, li')) {
        if (el.children.length || txt(el) !== label) continue;
        const mm = /(\d[\d,]*)/.exec(txt(el.parentElement));
        if (mm) return Number(mm[1].replace(/,/g, ''));
      }
      return null;
    };
    const sections = [...document.querySelectorAll('summary')]
      .map(txt)
      .map(t => /^(.+?)\s*\((\d+)\)$/.exec(t))
      .filter(Boolean)
      .map(mm => ({ name: mm[1], count: Number(mm[2]) }));

    const profile = {
      url: location.href,
      title: document.title,
      name: txt(h1),
      nativeName: txt(h1?.nextElementSibling) ||
                  (txt(h1?.parentElement).replace(txt(h1), '').trim() || null),
      counts: { cards: stat('Cards'), artwork: stat('Artwork'), products: stat('Products') },
      sections,
    };

    return { profile, cards };
  });
}

/* ---------- inspect：把頁面長相印出來，方便調 selector ---------- */
async function inspectPage(page) {
  const info = await page.evaluate(() => {
    const txt = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
    const classHist = {};
    for (const el of document.querySelectorAll('[class]')) {
      for (const c of el.classList) {
        if (/card|grid|item|list|tile/i.test(c)) classHist[c] = (classHist[c] || 0) + 1;
      }
    }
    const hrefHist = {};
    for (const a of document.querySelectorAll('a[href]')) {
      const seg = (a.getAttribute('href') || '').split('/').filter(Boolean)[0] || '/';
      hrefHist[seg] = (hrefHist[seg] || 0) + 1;
    }
    const nextData = document.getElementById('__NEXT_DATA__');
    const tile = document.querySelector('.card-tile');
    return {
      title: document.title,
      h1: txt(document.querySelector('h1')),
      imgCount: document.querySelectorAll('img').length,
      tileCount: document.querySelectorAll('.card-tile').length,
      hasNextData: !!nextData,
      nextDataBytes: nextData ? nextData.textContent.length : 0,
      topCardClasses: Object.entries(classHist).sort((a, b) => b[1] - a[1]).slice(0, 25),
      hrefSegments: Object.entries(hrefHist).sort((a, b) => b[1] - a[1]).slice(0, 15),
      // 分頁／載入更多的線索
      pagingText: [...document.querySelectorAll('nav, [class*="pagin" i], [class*="page" i], button')]
        .map(txt).filter(t => t && t.length < 80).slice(0, 30),
      firstTileHTML: (tile?.closest('li, article') || tile)?.outerHTML?.slice(0, 2000) || '',
    };
  });
  return info;
}

/* ---------- main ---------- */
async function main() {
  await fs.mkdir(PROFILE_DIR, { recursive: true });
  await fs.mkdir(API_DUMP_DIR, { recursive: true });
  await fs.mkdir(path.dirname(OUT), { recursive: true });

  log(`繪師：${SLUG} | lang=${LANG} | ${HEADLESS ? 'headless' : 'headed'}${INSPECT ? ' | INSPECT' : ''}`);
  log(`網址：${PAGE_URL}\n`);

  const ctx = await chromium.launchPersistentContext(PROFILE_DIR, {
    channel: 'chrome',                 // 用本機已裝的 Chrome，不下載 chromium
    headless: HEADLESS,
    viewport: { width: 1440, height: 1000 },
    locale: LANG === 'ja' ? 'ja-JP' : 'en-US',
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = ctx.pages()[0] || await ctx.newPage();
  const apiHits = [];
  attachApiSniffer(page, apiHits);

  await page.goto(PAGE_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  const passed = await waitPastCloudflare(page);
  if (!passed) {
    log('× Cloudflare 沒過。用 headed 模式手動點一次挑戰（profile 會記住），之後再試 --headless');
    await ctx.close();
    process.exit(1);
  }
  await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {});

  if (INSPECT) {
    // 整頁 HTML 存檔，之後離線用 grep 調 selector，不必每次重開瀏覽器
    const htmlFile = path.join(CACHE_DIR, `artofpkm-${SLUG}-${LANG}.html`);
    await fs.writeFile(htmlFile, await page.content());
    log(`整頁 HTML → ${path.relative(ROOT, htmlFile)}\n`);

    const info = await inspectPage(page);
    log('— 頁面結構 —');
    log(JSON.stringify(info, null, 2));
    log('\n— 攔到的 JSON response —');
    for (const hit of apiHits) {
      const arrays = findCardArrays(hit.body);
      log(`\n  ${hit.status} ${hit.url}`);
      for (const a of arrays) log(`     ${a.path}  ${a.count} 筆  keys=[${a.keys.join(', ')}]`);
      const file = path.join(API_DUMP_DIR, `${SLUG}-${apiHits.indexOf(hit)}.json`);
      await fs.writeFile(file, JSON.stringify(hit.body, null, 2));
      log(`     ↳ 存檔 ${path.relative(ROOT, file)}`);
    }
    log('\n看完上面輸出，把對的 selector／API path 填回腳本的 scrapeDom()／pickApiCards()。');
    await ctx.close();
    return;
  }

  const total = await waitForTiles(page);
  log(`  DOM 內 card-tile ${total} 個`);

  const { profile, cards } = await scrapeDom(page);
  if (profile.counts.cards && cards.length !== profile.counts.cards) {
    log(`  ! 頁面標示 ${profile.counts.cards} 張，實際抓到 ${cards.length} 張 — 版面可能改過，跑 --inspect 確認`);
  }

  // API 有更完整的資料就一併存下，之後可改成主要資料源
  const apiCandidates = apiHits.flatMap(h =>
    findCardArrays(h.body).map(a => ({ url: h.url, path: a.path, count: a.count, keys: a.keys })));

  const out = {
    source: PAGE_URL,
    illustrator: SLUG,
    lang: LANG,
    fetchedAt: new Date().toISOString(),
    profile,
    cardCount: cards.length,
    cards,
    apiCandidates,
  };

  await fs.writeFile(OUT, JSON.stringify(out, null, 2));
  for (const [i, hit] of apiHits.entries()) {
    await fs.writeFile(path.join(API_DUMP_DIR, `${SLUG}-${i}.json`), JSON.stringify(hit.body, null, 2));
  }

  log(`\n完成：${cards.length} 張`);
  log(`輸出：${OUT}`);
  if (apiCandidates.length) log(`另攔到 ${apiCandidates.length} 組疑似卡片 API（見 .cache/artofpkm-api/）`);

  await ctx.close();
}

main().catch(e => { console.error(e); process.exit(1); });
