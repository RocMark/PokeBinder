# 寶可夢卡冊 Binder（本機版）

純靜態網頁 + 一支 Node 抓圖腳本。資料存瀏覽器 localStorage，圖片存本機 `images/`。

## 開啟

直接按兩下 `index.html`（file:// 就能跑，不用起 server）。

## 功能

| 區塊 | 能做什麼 |
|---|---|
| 卡冊 | 多本切換、改名、刪除；左右跨頁 spread；**一本一種尺寸**（2×2 或 3×3），新卡冊預設 20 頁 |
| 頁面 | 每頁可命名、顯示已放張數、新增／刪除 |
| 翻頁 | 上下頁鈕、**點兩側空白**、觸控板左右滑／Shift+滾輪、←→ 方向鍵；附翻頁動畫 |
| 縮放 | 滑桿、＋／−、Ctrl+滾輪、Ctrl+`+`／`-`／`0`、「符合視窗」；比例會存檔 |
| 拖放 | 卡池↔格子、格子↔格子（自動交換）、拖回卡池＝移除 |
| 卡池 | 三個分頁：全部 / 已有 / 想要；搜尋；三組篩選；分組 |
| 篩選 | 標籤／屬性／稀有度三組。點一下＝只看、再點＝隱藏、第三下＝取消，可跨組疊加 |
| 分組 | 不分組 / 依 set / 依標籤 / 依屬性 / 依狀態 / 依語言 / 依稀有度；群組標題可收合 |
| 填入本冊 | 選一個標籤，一鍵把該標籤的卡依 set＋卡號順序排滿整本 |
| 屬性 | 草火水雷超鬥惡鋼龍妖無＋訓練家／能量。遊遊亭沒有這欄，點卡片在右下面板選 |
| 稀有度 | 直接用抓回來的資料自動產生標籤與篩選，不用手設 |
| 想要清單 | 卡片標 `想要` 後灰階＋斜紋顯示，一樣能拖進卡冊占位 |
| 標籤 | 預設 `球閃` `寶可夢GO` `異圖` `30th皮卡丘`，可自訂名稱與顏色 |
| 語言 | 卡名顯示「繁中優先 / 日文優先」，卡片右上角標 `繁中` / `日版` |
| 匯出入 | 整份 JSON 備份；`匯出待抓清單` 產生 `codes.txt` |

## 繁中版（F）怎麼處理

set 代碼結尾 `F` = 繁中版（例：`sv11W F 014`、`m2aF020`）。遊遊亭只賣日版，
所以繁中卡**用同號日版圖代用**，卡片仍標記為 `繁中`，detail 面板會列出實際圖源。

## 加卡 → 抓圖 流程

1. 在卡冊左側「新增卡片代碼」把卡加進卡池（先是 placeholder）。
2. 編輯 `codes.txt`，一行一張：

   ```
   code,ver,query,rarity,lang,labels,status
   m2a-ar-psyduck,m2a,コダック,AR,ja,ar,owned
   sv11w-f-014,sv11w,014,,zh-TW,ball,owned
   m6a-017,m6a,017,,ja,p30,wanted
   ```

   | 欄位 | 意思 |
   |---|---|
   | `code` | 卡冊內部識別名，同時是圖檔名（`images/<code>.jpg`） |
   | `ver` | 遊遊亭日版 set slug，數字自動補零（`m2a`→`m02a`、`sm9a`→`sm09a`、`sv4k`→`sv04k`） |
   | `query` | 卡號（`089`）或日文卡名（`コダック`） |
   | `rarity` | `AR` / `SAR` / `SR` / `MUR` / `RR`…（可留空；填了會先在該稀有度內比對） |
   | `lang` | `ja` 日版 / `zh-TW` 繁中版（只影響標記，不影響圖源） |
   | `labels` | 標籤 id，多個用 `+` 串（見下表） |
   | `status` | `owned` 已有 / `wanted` 想要 |
   | `zh` | 繁中卡名（可空；抓圖用不到，只用於顯示） |

   內建標籤 id：

   | id | 顯示名 |
   |---|---|
   | `ball` | 球閃 |
   | `pokemonGo` | 寶可夢GO |
   | `ar` | 異圖 |
   | `p30` | 30th皮卡丘 |
   | `g2hyogonosuke` | 第2組 HYOGONOSUKE |
   | `g3teeziro` | 第3組 Teeziro |
   | `secretStairway` | Secret Stairway |

   `cards.js` 是卡池的來源——抓到的卡會自動出現在卡池，不必手動在 UI 再加一次。

3. 抓圖：

   ```bash
   node fetch-cards.mjs
   ```

4. 重整 `index.html`，placeholder 自動換成實圖。

## 腳本指令

| 指令 | 用途 |
|---|---|
| `node fetch-cards.mjs` | 依 `codes.txt` 抓圖（已有圖自動跳過） |
| `node fetch-cards.mjs --inspect` | 只比對、印命中結果，不下載 |
| `node fetch-cards.mjs --list m2a` | 印出整個 set 的卡號／稀有度／卡名（查卡號用） |
| `node fetch-cards.mjs --force` | 已有圖也重抓 |
| `node fetch-cards.mjs --refresh` | 忽略 set 頁快取重抓清單 |

## 防封設計

| 機制 | 值 |
|---|---|
| 併發 | 1（全程單執行緒） |
| request 間隔 | 2.5–4.0s 隨機抖動 |
| 429 / 5xx | 指數退避 10s → 20s → 40s → 80s，最多 4 次 |
| 續跑 | 已下載的圖跳過，不重打 |
| set 清單快取 | `.cache/<ver>.html`，7 天內不重抓 |
| Header | 正常瀏覽器 UA + Referer + `Accept-Language: ja` |

實測一張卡只花 2 個 request（set 頁已快取時只花 1 個圖片 request）。

## set slug 規則

- 數字補成 2 位：`m2a`→`m02a`、`sm9a`→`sm09a`、`sv4k`→`sv04k`；已 2 位的不動（`sv11w`、`s10b`）。
- 已驗證可用：`m01l` `m01s` `m02` `m02a` `m03` `m04` `m05` `m06` `m06a` `m07`
  `s04a` `s08` `s09a` `s10b` `s11a` `s12a` `sm09a` `sv01s` `sv02d` `sv04k` `sv05m`
  `sv07` `sv08a` `sv10` `sv11b` `sv11w`
- PROMO 另立一套 slug：`svpromo-200`（SV-P）、`mpromo-200`（M-P），直接寫完整 slug。
  PROMO 沒有 set 清單頁，腳本會自動退回搜尋頁比對。
- slug 打錯時遊遊亭不會回 404，而是 fallback 成別的 set 頁 —— 腳本會偵測到並報
  「set 在遊遊亭不存在」，不會抓到錯卡。
- 繁中 Asia set（如 `AS5a`）日版無對應 slug，抓不到。
- 日版沒有單獨的 `SV1`，分成 `sv01s`（朱ex）與 `sv01v`（紫ex）。

## 抓不到的卡

抓不到時不會從卡池消失 —— 會寫成一張**沒有圖的空卡**，紅色虛線框＋`找不到`徽章，
並自動掛上 `notFound` 標籤。detail 面板會寫出原因（set 查無／卡號比對不到／HTTP 錯誤）。
用卡池「依標籤」分組就能把它們一次撈出來處理。修好 `codes.txt` 的 `ver` 或 `query`
後重跑 `node fetch-cards.mjs`，抓到圖就會自動轉成正常卡。

## 檔案

| 檔案 | 作用 |
|---|---|
| `index.html` / `style.css` / `app.js` | 卡冊 UI |
| `fetch-cards.mjs` | 遊遊亭抓圖 |
| `codes.txt` | 待抓清單（卡冊可按「匯出待抓清單」產生） |
| `cards.js` | 腳本產出，UI 自動吃（`window.CARD_DB`） |
| `cards.json` | 同上，給其他工具用 |
| `images/` | 卡圖 |
| `.cache/` | set 頁快取 |
