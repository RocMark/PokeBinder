#!/usr/bin/env node
/**
 * 卡冊資料操作 + 可還原記錄
 *
 *   node binder-ops.mjs add <code> <ver> <query> [k=v ...]   # 新增一行到 codes.txt
 *   node binder-ops.mjs set <code> [k=v ...]                 # 改既有行的欄位
 *   node binder-ops.mjs rm  <code>                           # 移除一行（圖檔保留）
 *   node binder-ops.mjs log [n]                              # 列出最近 n 筆操作（預設 20）
 *   node binder-ops.mjs undo [n]                             # 還原到第 n 筆操作之前（預設 1 = 最後一筆）
 *   node binder-ops.mjs show <code>                          # 印出某張卡目前的行與 cards.json 內容
 *
 * k=v 可用欄位：rarity / lang / labels / status / zh / pool
 *   add 未指定時的預設：rarity='' lang=ja labels='' status=wanted zh='' pool=''
 *
 * 每次 add/set/rm 之前會把受影響的檔案整份快照進 .binder-history/<id>/，
 * 並在 .binder-history/ops.jsonl append 一行。undo 本身也會先快照，所以 undo 可再 undo。
 *
 * 不碰 images/：rm 只抽 codes.txt 的行，圖檔留著（重新加回時不用重抓）。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CODES = path.join(ROOT, 'codes.txt');
const HIST = path.join(ROOT, '.binder-history');
const OPS = path.join(HIST, 'ops.jsonl');

/* 快照涵蓋的檔案（不存在就跳過） */
const TRACKED = ['codes.txt', 'cards.json', 'cards.js', 'data/binder.json'];

/* codes.txt 欄位順序 */
const FIELDS = ['code', 'ver', 'query', 'rarity', 'lang', 'labels', 'status', 'zh', 'pool'];
const SETTABLE = ['ver', 'query', 'rarity', 'lang', 'labels', 'status', 'zh', 'pool'];

/* ---------- codes.txt 讀寫 ---------- */

function readLines() {
  return fs.readFileSync(CODES, 'utf8').split('\n');
}

function writeLines(lines) {
  fs.writeFileSync(CODES, lines.join('\n'), 'utf8');
}

function parseRow(line) {
  const parts = line.split(',');
  const row = {};
  FIELDS.forEach((f, i) => { row[f] = parts[i] ?? ''; });
  return row;
}

/** 組回一行，去掉尾端的空欄（codes.txt 慣例：沒值就不留逗號） */
function formatRow(row) {
  const parts = FIELDS.map(f => row[f] ?? '');
  while (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts.join(',');
}

function findRow(lines, code) {
  const idx = lines.findIndex(l => !l.startsWith('#') && l.split(',')[0] === code);
  return idx === -1 ? null : { idx, row: parseRow(lines[idx]) };
}

/* ---------- 快照與記錄 ---------- */

function stamp() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 把 TRACKED 檔案整份複製進 .binder-history/<id>/，回傳實際存到的相對路徑清單 */
function snapshot(id) {
  const dir = path.join(HIST, id);
  const saved = [];
  for (const rel of TRACKED) {
    const src = path.join(ROOT, rel);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    saved.push(rel);
  }
  return saved;
}

function appendOp(entry) {
  fs.mkdirSync(HIST, { recursive: true });
  fs.appendFileSync(OPS, JSON.stringify(entry) + '\n', 'utf8');
}

function readOps() {
  if (!fs.existsSync(OPS)) return [];
  return fs.readFileSync(OPS, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
}

/** 快照 + 寫記錄，回傳 op id */
function record(op, code, detail) {
  const id = `${stamp()}-${op}-${code}`;
  const files = snapshot(id);
  appendOp({ ts: new Date().toISOString(), id, op, code, detail, files });
  return id;
}

/* ---------- 指令 ---------- */

function parseKV(argv) {
  const kv = {};
  for (const a of argv) {
    const i = a.indexOf('=');
    if (i === -1) die(`參數要 k=v 格式：${a}`);
    const k = a.slice(0, i);
    if (!SETTABLE.includes(k)) die(`不認得的欄位「${k}」，可用：${SETTABLE.join(' / ')}`);
    kv[k] = a.slice(i + 1);
  }
  return kv;
}

function cmdAdd(argv) {
  const [code, ver, query, ...rest] = argv;
  if (!code || !ver || !query) die('用法：add <code> <ver> <query> [k=v ...]');

  const lines = readLines();
  if (findRow(lines, code)) die(`codes.txt 已經有 ${code}，要改用 set`);

  const row = { code, ver, query, rarity: '', lang: 'ja', labels: '', status: 'wanted', zh: '', pool: '', ...parseKV(rest) };
  const line = formatRow(row);

  const id = record('add', code, { line });

  /* 去掉尾端空行後 append，再補回單一結尾換行 */
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  lines.push(line, '');
  writeLines(lines);

  console.log(`+ ${line}`);
  console.log(`  op ${id}`);
}

function cmdSet(argv) {
  const [code, ...rest] = argv;
  if (!code || !rest.length) die('用法：set <code> <k=v> [k=v ...]');

  const lines = readLines();
  const hit = findRow(lines, code);
  if (!hit) die(`codes.txt 找不到 ${code}`);

  const before = lines[hit.idx];
  const after = formatRow({ ...hit.row, ...parseKV(rest) });
  if (before === after) { console.log(`= ${before}（沒變動）`); return; }

  const id = record('set', code, { before, after });
  lines[hit.idx] = after;
  writeLines(lines);

  console.log(`- ${before}`);
  console.log(`+ ${after}`);
  console.log(`  op ${id}`);
}

function cmdRm(argv) {
  const [code] = argv;
  if (!code) die('用法：rm <code>');

  const lines = readLines();
  const hit = findRow(lines, code);
  if (!hit) die(`codes.txt 找不到 ${code}`);

  const before = lines[hit.idx];
  const id = record('rm', code, { before, idx: hit.idx });
  lines.splice(hit.idx, 1);
  writeLines(lines);

  console.log(`- ${before}`);
  console.log(`  圖檔 images/${code}.jpg 保留`);
  console.log(`  op ${id}`);
}

function cmdLog(argv) {
  const n = Number(argv[0] || 20);
  const ops = readOps();
  if (!ops.length) { console.log('還沒有任何記錄'); return; }
  const slice = ops.slice(-n);
  slice.forEach((o, i) => {
    const back = ops.length - (ops.length - slice.length + i);   // 1 = 最後一筆
    const d = o.detail || {};
    const what = o.op === 'set' ? `${d.before} → ${d.after}`
      : o.op === 'undo' ? `還原 ${d.target}`
        : (d.line || d.before || '');
    console.log(`[-${back}] ${o.ts}  ${o.op.padEnd(4)} ${o.code}`);
    if (what) console.log(`       ${what}`);
  });
  console.log(`\nundo n 用上面的 [-n]，例：node binder-ops.mjs undo 1`);
}

function cmdUndo(argv) {
  const n = Number(argv[0] || 1);
  const ops = readOps();
  if (!ops.length) die('沒有可還原的記錄');
  if (n < 1 || n > ops.length) die(`n 要在 1..${ops.length} 之間`);

  const target = ops[ops.length - n];
  const dir = path.join(HIST, target.id);
  if (!fs.existsSync(dir)) die(`快照不見了：${dir}`);

  /* undo 自己也先快照，所以 undo 可再 undo */
  const id = record('undo', target.code, { target: target.id, targetOp: target.op });

  for (const rel of target.files) {
    fs.copyFileSync(path.join(dir, rel), path.join(ROOT, rel));
    console.log(`↩ ${rel}`);
  }
  console.log(`已還原到「${target.op} ${target.code}」之前的狀態（${target.ts}）`);
  console.log(`  op ${id}`);
}

function cmdShow(argv) {
  const [code] = argv;
  if (!code) die('用法：show <code>');
  const hit = findRow(readLines(), code);
  console.log(hit ? `codes.txt:${hit.idx + 1}  ${formatRow(hit.row)}` : `codes.txt 沒有 ${code}`);

  const jsonPath = path.join(ROOT, 'cards.json');
  if (!fs.existsSync(jsonPath)) return;
  const card = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))[code];
  console.log(card ? JSON.stringify(card, null, 1) : 'cards.json 沒有這張（還沒跑 fetch-cards.mjs？）');
}

function die(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

const [cmd, ...argv] = process.argv.slice(2);
const TABLE = { add: cmdAdd, set: cmdSet, rm: cmdRm, log: cmdLog, undo: cmdUndo, show: cmdShow };
if (!TABLE[cmd]) die(`用法：binder-ops.mjs <${Object.keys(TABLE).join('|')}> ...`);
TABLE[cmd](argv);
