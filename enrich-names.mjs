#!/usr/bin/env node
/**
 * 幫 cards.json 補上「英／日／繁中」三語寶可夢名稱。
 *
 *   node enrich-names.mjs            # 只補沒有的
 *   node enrich-names.mjs --force    # 全部重算
 *
 * 來源：PokeAPI 官方資料集 CSV（整包只抓 1 個檔，存進 .cache/）
 *   https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv
 * language_id：9 = en、11 = ja、4 = zh-Hant
 *
 * 卡名會先去掉卡片後綴（ex / V / VSTAR / VMAX / GX / V-UNION(左上) …）與
 * 前綴（メガ / ロケット団の …）才拿去比對物種名。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(ROOT, '.cache');
const CSV_URL = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv';
const OUT_JSON = path.join(ROOT, 'cards.json');
const OUT_JS = path.join(ROOT, 'cards.js');
const FORCE = process.argv.includes('--force');

const LANG = { en: 9, ja: 11, zh: 4 };

const BASE = 'https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/';

/* 寶可夢屬性 → 寶可夢卡牌屬性（SV 世代規則） */
const TCG_TYPE = {
  normal: 'colorless', flying: 'colorless',
  grass: 'grass', bug: 'grass',
  fire: 'fire',
  water: 'water', ice: 'water',
  electric: 'lightning',
  psychic: 'psychic', ghost: 'psychic', poison: 'psychic', fairy: 'psychic',
  fighting: 'fighting', ground: 'fighting', rock: 'fighting',
  dark: 'darkness',
  steel: 'metal',
  dragon: 'dragon',
};
/* 妖精屬性只存在於 XY～SM 世代的卡；那之後併入超能 */
const FAIRY_ERA = /^(xy|sm)/i;

async function csv(name = 'pokemon_species_names.csv') {
  await fs.mkdir(CACHE, { recursive: true });
  const file = path.join(CACHE, name);
  const st = await fs.stat(file).catch(() => null);
  if (st && !FORCE) return fs.readFile(file, 'utf8');
  console.log('↓ 下載 ' + name);
  const res = await fetch(name === 'pokemon_species_names.csv' ? CSV_URL : BASE + name);
  if (!res.ok) throw new Error(`HTTP ${res.status} (${name})`);
  const text = await res.text();
  await fs.writeFile(file, text);
  return text;
}

/* species_id → 主屬性 identifier（只取預設型態的 slot 1） */
async function buildTypeIndex() {
  const [pokeCsv, ptCsv, tCsv] = await Promise.all([
    csv('pokemon.csv'), csv('pokemon_types.csv'), csv('types.csv'),
  ]);
  const typeName = new Map();                    // type_id → identifier
  tCsv.split(/\r?\n/).slice(1).forEach(l => {
    const [id, ident] = l.split(',');
    if (id) typeName.set(+id, ident);
  });
  const speciesOf = new Map();                   // pokemon_id → species_id（只收 is_default）
  pokeCsv.split(/\r?\n/).slice(1).forEach(l => {
    const f = l.split(',');
    if (f.length < 8) return;
    if (f[7] !== '1') return;                    // is_default
    speciesOf.set(+f[0], +f[2]);
  });
  const bySpecies = new Map();                   // species_id → type identifier
  ptCsv.split(/\r?\n/).slice(1).forEach(l => {
    const [pid, tid, slot] = l.split(',');
    if (slot !== '1') return;
    const sid = speciesOf.get(+pid);
    if (sid && !bySpecies.has(sid)) bySpecies.set(sid, typeName.get(+tid));
  });
  return bySpecies;
}

/* 以日文名為 key，查出 {en, zh} */
function buildIndex(text) {
  const rows = text.split(/\r?\n/).slice(1).filter(Boolean);
  const byId = new Map();
  for (const line of rows) {
    const [sid, lid, name] = line.split(',');
    const id = +sid, lang = +lid;
    if (!byId.has(id)) byId.set(id, {});
    const e = byId.get(id);
    if (lang === LANG.en) e.en = name;
    else if (lang === LANG.ja) e.ja = name;
    else if (lang === LANG.zh) e.zh = name;
  }
  const byJa = new Map();
  for (const [id, e] of byId) if (e.ja) byJa.set(e.ja, { ...e, id });
  return byJa;
}

/* 卡名 → 可能的物種名候選（由精確到寬鬆） */
function candidates(cardName) {
  let s = (cardName || '').trim();
  if (!s) return [];
  const out = [s];

  s = s.replace(/\s*\((左上|右上|左下|右下)\)\s*$/, '');          // V-UNION 的四片
  s = s.replace(/\s*\(.*?\)\s*$/, '');                            // (R仕様) 之類
  out.push(s);

  const noSuffix = s.replace(/(ex|EX|V-UNION|VSTAR|VMAX|V|GX|BREAK|LEGEND|δ)+$/u, '').trim();
  out.push(noSuffix);

  const noMega = noSuffix.replace(/^(メガ|M)/u, '').trim();        // メガリザードンXex
  out.push(noMega, noMega.replace(/[XY]$/u, '').trim());

  const noOwner = noMega.replace(/^.+?の/u, '').trim();            // ロケット団のニャース
  out.push(noOwner, noOwner.replace(/[XY]$/u, '').trim());

  // 地區型態：ガラルニャース → ニャース
  const noRegion = noOwner.replace(/^(ガラル|アローラ|ヒスイ|パルデア)/u, '').trim();
  out.push(noRegion);

  // 「ヤドン＆コダックGX」這種雙主角，取前後兩個
  s.split(/[＆&]/).forEach(p => out.push(p.replace(/(ex|GX|V|VMAX|VSTAR)$/u, '').trim()));

  return [...new Set(out.filter(Boolean))];
}

async function main() {
  const db = JSON.parse(await fs.readFile(OUT_JSON, 'utf8').catch(() => '{}'));
  const index = buildIndex(await csv());
  const typeIndex = await buildTypeIndex();
  console.log(`物種對照表 ${index.size} 筆 | 屬性表 ${typeIndex.size} 筆 | 卡片 ${Object.keys(db).length} 張`);

  let hit = 0, miss = 0, skip = 0, typed = 0;
  const unresolved = [];

  for (const [code, c] of Object.entries(db)) {
    if (!FORCE && c.nameEn && c.nameZhAuto && c.typeAuto) { skip++; continue; }
    const found = candidates(c.name).map(n => index.get(n)).find(Boolean);
    if (!found) {
      if (c.name) { miss++; unresolved.push(`${code} — ${c.name}`); }
      continue;
    }
    c.nameEn = found.en;
    c.nameJa = found.ja;
    c.nameZhAuto = found.zh;
    hit++;

    const pt = typeIndex.get(found.id);
    if (pt) {
      let t = TCG_TYPE[pt] || '';
      if (pt === 'fairy' && FAIRY_ERA.test(c.set || '')) t = 'fairy';
      if (t) { c.typeAuto = t; typed++; }
    }
  }

  await fs.writeFile(OUT_JSON, JSON.stringify(db, null, 2));
  await fs.writeFile(OUT_JS, `// 由 fetch-cards.mjs / enrich-names.mjs 產生\nwindow.CARD_DB = ${JSON.stringify(db, null, 2)};\n`);
  console.log(`補上三語名 ${hit} 張（含屬性 ${typed} 張）／已有 ${skip}／對不到 ${miss}`);
  if (unresolved.length) {
    console.log('對不到的（可在卡冊裡手動填）：');
    unresolved.slice(0, 30).forEach(x => console.log('  ' + x));
  }
}

main().catch(e => { console.error(e); process.exit(1); });
