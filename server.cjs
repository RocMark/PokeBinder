#!/usr/bin/env node
/**
 * 本機開發用小 server。
 *
 *   node server.cjs          # http://localhost:4173
 *   node server.cjs 8080     # 換 port
 *
 * 兩個用途：
 *  1. 提供靜態檔 —— view.html 用 fetch() 讀 data/binder.json，file:// 會被瀏覽器擋，必須走 http。
 *  2. POST /api/save —— 編輯頁改動時自動把卡冊資料寫回 data/binder.json，
 *     這樣唯讀頁（view.html）跟 git 裡的快照就會同步，不必手動「匯出 JSON」。
 *
 * 只聽 127.0.0.1，不對外。寫檔前會先備份成 data/binder.prev.json。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const DATA = path.join(ROOT, 'data', 'binder.json');
const PORT = +process.argv[2] || 4173;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  // ---- 存檔 API ----
  if (req.method === 'POST' && req.url === '/api/save') {
    let raw = '';
    req.on('data', c => {
      raw += c;
      if (raw.length > 20e6) { req.destroy(); }      // 20MB 上限，擋壞掉的請求
    });
    req.on('end', () => {
      try {
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.binders)) throw new Error('不是卡冊資料');
        fs.mkdirSync(path.dirname(DATA), { recursive: true });
        if (fs.existsSync(DATA)) fs.copyFileSync(DATA, DATA.replace('.json', '.prev.json'));
        fs.writeFileSync(DATA, JSON.stringify(data, null, 2));
        const n = Object.keys(data.cards || {}).length;
        console.log(`[save] ${new Date().toLocaleTimeString()} 卡冊 ${data.binders.length} 本／卡片 ${n} 張`);
        send(res, 200, JSON.stringify({ ok: true, cards: n }), TYPES['.json']);
      } catch (e) {
        console.error('[save] 失敗：', e.message);
        send(res, 400, JSON.stringify({ ok: false, error: e.message }), TYPES['.json']);
      }
    });
    return;
  }

  // ---- 靜態檔 ----
  let rel = decodeURIComponent(req.url.split('?')[0]);
  if (rel === '/') rel = '/index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden');

  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'not found');
    send(res, 200, buf, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`寶可夢卡冊 server → http://localhost:${PORT}`);
  console.log(`  編輯頁  http://localhost:${PORT}/index.html   （改動會自動寫回 data/binder.json）`);
  console.log(`  唯讀頁  http://localhost:${PORT}/view.html`);
});
