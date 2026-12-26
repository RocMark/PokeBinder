# PokeBinder — 寶可夢卡冊

本機／GitHub Pages 都能跑的寶可夢卡牌收藏卡冊。純靜態網頁，資料存瀏覽器 localStorage，
卡圖由一支 Node 腳本從[遊遊亭](https://yuyu-tei.jp/)低速抓取後存在 `images/`。

| 頁面 | 用途 |
|---|---|
| `index.html` | 編輯頁。整理卡冊、拖放、標籤、篩選。資料存在**你自己的瀏覽器**裡 |
| `view.html` | 唯讀瀏覽頁。讀 `data/binder.json` 快照，給別人看，不能改 |

## 功能

| 區塊 | 能做什麼 |
|---|---|
| 卡冊 | 多本切換、改名、刪除、**▲▼ 調整排序**；一本一種尺寸（2×2／3×3），新卡冊預設 20 頁 |
| 頁面 | 每頁可命名、顯示已放張數、`‹ ›` 搬動整頁、新增／刪除 |
| 翻頁 | 上下頁鈕、**點兩側空白**、觸控板左右滑／Shift+滾輪、←→ 方向鍵；附 3D 翻頁動畫 |
| 縮放 | 滑桿、＋／−、Ctrl+滾輪、Ctrl+`+`／`-`／`0`、「符合視窗」；比例會存檔 |
| 拖放 | 卡池↔格子、格子↔格子（自動交換）、拖回卡池＝移除；觸控長按可拖 |
| 卡池 | 全域共用目錄，每本卡冊看到的都一樣；已放進本冊的預設隱藏，可一鍵顯示 |
| 篩選 | 標籤（三態：只看／隱藏／取消）＋ 所在卡冊 ＋ 屬性 ＋ 稀有度，可疊加 |
| 搜尋＝新增 | 搜尋框查不到時按 Enter 直接建卡，進「待抓圖」清單 |
| 長按預覽 | 大圖滾輪縮放、拖曳移動；英／日／繁中名與代碼、繪師點一下即複製 |
| 複製分身 | 同一張卡的不同版本（C、C-球閃…）共用同一張圖 |
| 想要清單 | 卡片標「想要」後灰階＋斜紋顯示，一樣能拖進卡冊占位 |
| 側邊欄 | 中間那條可拖曳調整寬度（雙擊還原） |

## 卡圖抓取

### 加卡 → 抓圖

1. 在卡冊搜尋框輸入代碼（例：`sv11W F 014 ball`），查不到時按 Enter 建卡。
2. 側邊欄「待抓圖」按「複製 codes.txt 行」，貼進 `codes.txt`。
3. 跑抓圖：

   ```bash
   node fetch-cards.mjs
   ```

4. 補三語名與屬性：

   ```bash
   node enrich-names.mjs
   ```

5. 重整 `index.html`，placeholder 自動換成實圖。

### codes.txt 欄位

```
code,ver,query,rarity,lang,labels,status,zh
m2a-ar-psyduck,m2a,コダック,AR,ja,ar,owned,
sv11w-f-014,sv11w,014,,zh-TW,ball,owned,
sm10a-10040,sm10a,cid:10040,,ja,,owned,
```

| 欄位 | 意思 |
|---|---|
| `code` | 卡冊內部識別名，同時是圖檔名（`images/<code>.jpg`） |
| `ver` | 遊遊亭日版 set slug，數字自動補零（`m2a`→`m02a`、`sm9a`→`sm09a`、`sv4k`→`sv04k`） |
| `query` | 卡號（`089`）、日文卡名（`コダック`）或 `cid:10040`（直接用卡片頁網址的 id） |
| `rarity` | `AR` / `SAR` / `SR` / `RR`…（可留空） |
| `lang` | `ja` 日版 / `zh-TW` 繁中版（只影響標記，不影響圖源） |
| `labels` | 標籤 id，多個用 `+` 串 |
| `status` | `owned` 已有 / `wanted` 想要 |
| `zh` | 繁中卡名（可空） |

### 腳本指令

| 指令 | 用途 |
|---|---|
| `node fetch-cards.mjs` | 依 `codes.txt` 抓圖（已有圖自動跳過） |
| `node fetch-cards.mjs --inspect` | 只比對、印命中結果，不下載 |
| `node fetch-cards.mjs --list m2a` | 印出整個 set 的卡號／稀有度／卡名 |
| `node fetch-cards.mjs --force` | 已有圖也重抓 |
| `node enrich-names.mjs` | 用 PokeAPI 補英／日／繁中名與屬性 |

## 繪師卡表抓取（artofpkm.com）

抓某個繪師畫過的全部卡，輸出 JSON。資料源是 [The Art of Pokémon](https://www.artofpkm.com/)。

```bash
npm i playwright-core                      # 只裝 driver，不下載 chromium
node fetch-illustrator.mjs ooyama          # → data/illustrator-ooyama.json
```

| 指令 | 用途 |
|---|---|
| `node fetch-illustrator.mjs <slug>` | 抓該繪師全部卡 → `data/illustrator-<slug>.json` |
| `… --inspect` | 只印頁面結構＋存整頁 HTML 到 `.cache/`，不寫結果（版面改了用這個調） |
| `… --headless` | 無頭跑（profile 已有 Cloudflare clearance 才會過） |
| `… --lang en` | 切語言（預設 `ja`，影響 `nativeName`） |
| `… --out foo.json` | 自訂輸出檔 |

slug 就是網址最後一段：`https://www.artofpkm.com/illustrators/ooyama` → `ooyama`。

### 為什麼要開瀏覽器

artofpkm 掛 Cloudflare challenge，`fetch()`／`curl` 一律 403（回的是挑戰頁）。
腳本用 `playwright-core` 開**本機已安裝的 Chrome**（`channel: 'chrome'`），
profile 存在 `.cache/pw-artofpkm/`，clearance cookie 會留著。
第一次用 headed 跑（必要時手動點一下挑戰框），之後才有機會 `--headless`。

### 輸出格式

```jsonc
{
  "source": "https://www.artofpkm.com/illustrators/ooyama?lang=ja",
  "illustrator": "ooyama",
  "profile": {
    "name": "OOYAMA", "nativeName": "大山功一",
    "counts": { "cards": 76, "artwork": 16, "products": 1 },
    "sections": [{ "name": "TCG", "count": 65 }, { "name": "Pocket", "count": 11 }]
  },
  "cardCount": 76,
  "cards": [{
    "url": "https://www.artofpkm.com/sets/626/card/27",
    "setId": 626, "cardId": 27,
    "name": "Cubchoo", "nativeName": "クマシュン", "nativeLang": "ja",
    "number": "028/086",
    "set": "Black Bolt",
    "variant": "Poké Ball Mirror",      // 無變體時為 null
    "section": "TCG",                   // TCG / Pocket
    "img": "https://cdn.artofpkm.com/…",   // 全尺寸
    "thumb": "https://cdn.artofpkm.com/…",
    "width": 868, "height": 1212, "orientation": "portrait"
  }]
}
```

- `set` 取自 `data-lightbox-title`，不是取自卡片下方文字——**變體卡的下方文字只印變體名、不印 set**。
- 少數推廣卡（trophy、Lucky Stadium 之類）沒有卡號，`number` 為 `null`。
- 整頁是 server-render 全量輸出，沒有分頁或「載入更多」；抓到的張數會跟 `profile.counts.cards` 對帳，不符會警告。

### 防封設計

| 機制 | 值 |
|---|---|
| 併發 | 1（全程單執行緒） |
| request 間隔 | 2.5–4.0s 隨機抖動 |
| 429 / 5xx | 指數退避 10s → 20s → 40s → 80s，最多 4 次 |
| 續跑 | 已下載的圖跳過，不重打 |
| set 清單快取 | `.cache/<ver>.html`，7 天內不重抓 |

### set slug

- 數字補成 2 位：`m2a`→`m02a`、`sm9a`→`sm09a`、`sv4k`→`sv04k`；已 2 位的不動。
- 已驗證：`m01l m01s m02 m02a m03 m04 m05 m06 m06a m07 s04a s08 s09a s10b s11a s12a
  sm09a sm10a sv01s sv01v sv02d sv04k sv05m sv07 sv08a sv10 sv11b sv11w`
- PROMO 另立 slug：`svpromo-200`（SV-P）、`mpromo-200`（M-P），沒有清單頁，腳本會自動改用搜尋頁。
- slug 打錯時遊遊亭會 fallback 成別的 set 頁，腳本偵測得到，會把卡標成「找不到」而不是抓錯圖。
- 日版沒有單獨 `SV1`，分成 `sv01s`（朱ex）與 `sv01v`（紫ex）。繁中 Asia set（`AS5a`）無日版對應。

## 本機跑（建議：改動會自動存檔）

```bash
cd pokemon-binder
node server.cjs          # http://localhost:4173
```

| 網址 | 說明 |
|---|---|
| `http://localhost:4173/index.html` | 編輯頁，改動 0.8 秒後自動寫回 `data/binder.json` |
| `http://localhost:4173/view.html` | 唯讀頁，讀的就是那份 `data/binder.json` |

- 編輯頁左上角有同步徽章：`✓ 已存檔` 代表寫檔成功，`⚠ 未存檔` 代表 server 沒跑
- 寫檔前會先備份成 `data/binder.prev.json`
- server 只聽 `127.0.0.1`，不對外
- 直接用 `file://` 開 `index.html` 仍可編輯（資料只存瀏覽器 localStorage），但不會寫檔，也開不了 `view.html`
- 兩頁之間可直接切換：編輯頁「🔗 唯讀頁」／唯讀頁「✎ 編輯頁」

## 本機當 SSOT：兩邊怎麼對齊

本機（你的瀏覽器）是唯一真相源，`data/binder.json` 是推出去的快照。

| 方向 | 怎麼做 |
|---|---|
| 本機 → repo | 用 `node server.cjs` 編輯會自動寫回 `data/binder.json`；或漢堡選單「匯出 JSON」→ 改名成 `binder.json` 蓋掉。接著 `git add -A && git commit -m "chore: 更新快照" && git push` |
| repo → 任何瀏覽器 | 第一次開啟就自動載入 `data/binder.json`；已經有資料的瀏覽器按漢堡選單「⟳ 從快照重載」強制覆蓋 |
| 另一台電腦 | 漢堡選單「匯入 JSON」選 `data/binder.json` 也可以 |

- 線上編輯頁的改動只存在訪客自己的瀏覽器，**不會**回寫 repo
- `file://` 與 `http://localhost:4173` 是兩份獨立 localStorage，固定用一邊
- 「⟳ 從快照重載」會蓋掉未推上去的本機改動，按之前先確認已 push

## 發佈到 GitHub Pages

### 前置條件

- repo 已推上 GitHub（`https://github.com/RocMark/PokeBinder`）
- repo 必須是 **Public**（Private 要 GitHub Pro 才能開 Pages）

### 步驟

1. 開啟 `https://github.com/RocMark/PokeBinder/settings/pages`
2. **Source** 選 `Deploy from a branch`
3. **Branch** 選 `main`、資料夾選 `/ (root)`，按 **Save**
4. 等 1–2 分鐘，頁面上方會出現綠色框：
   `Your site is live at https://rocmark.github.io/PokeBinder/`
5. 驗證兩個網址：

   | 網址 | 預期 |
   |---|---|
   | `https://rocmark.github.io/PokeBinder/` | 編輯頁，卡池 110+ 張，可拖放（改動只存在訪客自己的瀏覽器） |
   | `https://rocmark.github.io/PokeBinder/view.html` | 唯讀頁，右上有「唯讀瀏覽」徽章，不能編輯 |

> 部署狀態可在 repo 的 **Actions** 分頁看（`pages build and deployment`）。綠勾＝完成。

### 更新唯讀頁的內容

用 `node server.cjs` 開的話，編輯時就會自動寫回 `data/binder.json`，推上去即可：

```bash
git add data/binder.json
git commit -m "chore: 更新卡冊快照"
git push
```

沒跑 server（用 `file://` 開）時要手動：

1. 編輯頁漢堡選單 → **匯出 JSON** → 下載 `binder-export.json`
2. 改名成 `binder.json`，蓋掉 `data/binder.json`
3. 推上去：

   ```bash
   git add data/binder.json
   git commit -m "chore: 更新卡冊快照"
   git push
   ```

### 本機預覽唯讀頁

`view.html` 用 `fetch()` 讀 JSON，`file://` 會被瀏覽器擋。本機看要起一個 server：

```bash
npx serve .
# 然後開 http://localhost:3000/view.html
```

## 檔案

| 檔案 | 作用 |
|---|---|
| `index.html` / `style.css` / `app.js` | 編輯頁 |
| `view.html` / `view.js` | 唯讀瀏覽頁 |
| `data/binder.json` | 唯讀頁讀的卡冊快照 |
| `fetch-cards.mjs` | 遊遊亭抓圖 |
| `fetch-illustrator.mjs` | artofpkm 繪師卡表 → JSON |
| `enrich-names.mjs` | PokeAPI 補三語名與屬性 |
| `codes.txt` | 待抓清單 |
| `cards.js` / `cards.json` | 腳本產出的卡片資料（UI 自動吃 `window.CARD_DB`） |
| `images/` | 卡圖 |
| `.cache/` | set 頁與 PokeAPI CSV 快取（不進 git） |

## 授權與資料來源

卡圖版權屬 ©Pokémon / Nintendo / Creatures / GAME FREAK，圖片抓自遊遊亭商品頁，僅供個人收藏管理使用。
多語名稱與屬性資料來自 [PokeAPI](https://pokeapi.co/)。
