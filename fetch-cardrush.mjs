#!/usr/bin/env node
/**
 * CardRush 補抓器 —— 遊遊亭抓不到的卡才用這支。
 *
 *   node fetch-cardrush.mjs                # 自動挑 cards.json 裡 notFound 的卡來補
 *   node fetch-cardrush.mjs oy-cp6-101     # 只補指定幾張
 *   node fetch-cardrush.mjs --headless     # 無頭（profile 已過 Cloudflare 才會成功）
 *   node fetch-cardrush.mjs --inspect      # 只印搜尋結果，不下載
 *
 * 為什麼要開瀏覽器：cardrush-pokemon.jp 掛 Cloudflare，fetch()／curl 一律 403。
 * 這支用 playwright-core 開「本機已安裝的 Chrome」，profile 放 .cache/pw-cardrush/，
 * clearance cookie 會留著；第一次請用 headed 跑，必要時手動點一下挑戰框。
 *
 * 補到圖的卡會把 notFound 清掉、寫回 cards.json / cards.js，
 * 補不到的維持「找不到」。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IMG_DIR = path.join(ROOT, 'images');
const CACHE = path.join(ROOT, '.cache');
const PROFILE = path.join(CACHE, 'pw-cardrush');
const OUT_JSON = path.join(ROOT, 'cards.json');
const OUT_JS = path.join(ROOT, 'cards.js');

const args = process.argv.slice(2);
const HEADLESS = args.includes('--headless');
const INSPECT = args.includes('--inspect');
const ONLY = args.filter(a => !a.startsWith('--'));

const MIN_DELAY = 3000;          // 每次搜尋間隔
const JITTER = 1500;
const log = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  log('缺 playwright-core。先安裝（不下載 chromium，只有 driver）：\n  npm i playwright-core');
  process.exit(1);
}

/* 卡片資料 → CardRush 搜尋關鍵字。優先用「卡號 + 日文卡名」 */
function keywords(code, c) {
  const out = [];
  const num = (c.number || '').trim();          // 可能是 101 或 101/087
  const name = (c.name || c.zh || '').trim();
  const set = (c.setDisp || c.set || '').trim();
  if (name && num) out.push(`${name} ${num}`);
  if (num.includes('/')) out.push(num);
  if (set && num) out.push(`${set} ${num}`);
  if (name) out.push(name);
  if (num) out.push(num);
  return [...new Set(out.filter(Boolean))];
}

async function main() {
  await fs.mkdir(IMG_DIR, { recursive: true });
  await fs.mkdir(PROFILE, { recursive: true });
  const db = JSON.parse(await fs.readFile(OUT_JSON, 'utf8').catch(() => '{}'));

  const targets = (ONLY.length ? ONLY : Object.keys(db).filter(k => db[k].notFound))
    .filter(k => db[k]);
  if (!targets.length) return log('沒有需要補抓的卡（cards.json 裡沒有 notFound）。');

  log(`要補 ${targets.length} 張：${targets.join(', ')}\n`);

  const ctx = await chromium.launchPersistentContext(PROFILE, {
    channel: 'chrome',
    headless: HEADLESS,
    viewport: { width: 1280, height: 900 },
    locale: 'ja-JP',
  });
  const page = ctx.pages()[0] || await ctx.newPage();

  let ok = 0, miss = 0;
  for (const [i, code] of targets.entries()) {
    const c = db[code];
    log(`[${i + 1}/${targets.length}] ${code} — ${c.name || ''} ${c.number || ''}`);
    let hit = null;

    for (const kw of keywords(code, c)) {
      const url = 'https://www.cardrush-pokemon.jp/product-list?keyword=' + encodeURIComponent(kw);
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
      await page.waitForTimeout(1500);

      // Cloudflare 挑戰頁：headed 時等使用者點過，headless 直接放棄
      if (/しばらくお待ちください|Just a moment/i.test(await page.title())) {
        if (HEADLESS) { log('   ! Cloudflare 擋住（headless）。先用 headed 跑一次過挑戰'); break; }
        log('   ! Cloudflare 挑戰中，等你在視窗點一下（最多 90 秒）…');
        await page.waitForFunction(
          () => !/しばらくお待ちください|Just a moment/i.test(document.title),
          { timeout: 90000 }).catch(() => {});
      }

      const items = await page.evaluate(() => {
        const out = [];
        // 商品圖固定放在 /data/cardrushpokemon/product/ 底下，拿這個擋掉橫幅
        document.querySelectorAll('a').forEach(a => {
          const img = a.querySelector('img');
          if (!img) return;
          const src = img.getAttribute('src') || img.getAttribute('data-src') || '';
          if (!/\.(jpg|jpeg|png)/i.test(src)) return;
          if (!/\/product\//i.test(src)) return;
          out.push({
            src: new URL(src, location.href).href,
            text: (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 120),
            href: a.href,
          });
        });
        return out.slice(0, 20);
      }).catch(() => []);

      log(`   「${kw}」→ ${items.length} 筆`);
      if (INSPECT) {
        items.slice(0, 5).forEach(x => log(`     ${x.text}\n       ${x.src}`));
        continue;
      }
      // 卡號有出現在商品名稱裡的優先
      const num = (c.number || '').split('/')[0];
      hit = items.find(x => num && x.text.includes(num)) || items[0];
      if (hit) break;
      await sleep(MIN_DELAY + Math.random() * JITTER);
    }

    if (INSPECT) continue;
    if (!hit) { log('   × CardRush 也找不到，維持「找不到」'); miss++; continue; }

    try {
      const buf = await (await ctx.request.get(hit.src)).body();
      const file = path.join(IMG_DIR, `${code}.jpg`);
      await fs.writeFile(file, buf);
      db[code] = {
        ...c,
        img: `images/${code}.jpg`,
        source: hit.src,
        page: hit.href,
        notFound: false,
        reason: '',
        via: 'cardrush',
      };
      delete db[code].notFound;
      db[code].labels = (c.labels || []).filter(l => l !== 'notFound');
      log(`   ✓ ${(buf.length / 1024).toFixed(0)}KB → images/${code}.jpg（CardRush）`);
      ok++;
    } catch (e) {
      log(`   × 下載失敗：${e.message}`);
      miss++;
    }
    await sleep(MIN_DELAY + Math.random() * JITTER);
  }

  await ctx.close();
  if (!INSPECT) {
    await fs.writeFile(OUT_JSON, JSON.stringify(db, null, 2));
    await fs.writeFile(OUT_JS, `// 由 fetch-cards.mjs / enrich-names.mjs / fetch-cardrush.mjs 產生\nwindow.CARD_DB = ${JSON.stringify(db, null, 2)};\n`);
    log(`\n補到 ${ok} 張／仍找不到 ${miss} 張`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
