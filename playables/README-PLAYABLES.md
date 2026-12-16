# 箭頭解密 Arrow Escape — YouTube Playables 版

這是從原遊戲 `public/` 額外整理出的獨立 Playables 版；原網站版與 GitHub repo 未被修改。保留闖關模式（五種難度各 300 關、共 1,500 關）、單機隨機模式與對電腦對戰（1～3 位電腦、1～5 盤）。

## 主要修改

- `index.html` 位於 ZIP 根目錄，YouTube Playables SDK script（`https://www.youtube.com/game_api/v1`）放在 `<head>` 最前面、任何遊戲程式之前。
- 新增 `js/playables.js` bridge，集中處理：
  - `firstFrameReady()`：主畫面 HTML 可見後呼叫（script 置於 body 結尾、其他遊戲 script 之前）。
  - `loadData()`：啟動時先 await 載入存檔並套用設定／星數／最佳時間，之後才解除 boot 鎖定。
  - `gameReady()`：主畫面 render 完成且可互動後呼叫。
  - `saveData()`：連續儲存節流合併（250ms、只保留最新一份），SDK `onPause` 時立即 flush。
  - `onPause` / `onResume`：暫停時 flush 存檔、停音樂與音效、凍結單機計時、對電腦倒數／計時與電腦（AI）計時、停用棋盤輸入並以 CSS 凍結動畫；恢復後計時整段平移續跑。不使用 Page Visibility API。
  - `isAudioEnabled()` / `onAudioEnabledChange`：YouTube 靜音或 SDK 暫停時，音樂與音效都不輸出（AudioContext suspend）。
  - `getLanguage()`：Playables 語言映射到繁體中文、简体中文或 English；手動切換語言不寫入雲端存檔。
- 存檔改為版本化 JSON：`{ "version": 1, "data": { settings, stars, times, diff, randomDiff, nick, boardRot, rotTip } }`。解析失敗或格式異常時回到預設值，也相容舊版未包裝物件與舊 `progress` 格式。語言鍵（`lang`/`language`）在讀寫兩端都被剔除。
- 移除線上多人：線上房間列表、快速加入、建立房間、邀請連結、觀戰、房間聊天與大廳聊天入口全數移除；對電腦改由精簡版 `js/vs-ai.js` 在本機跑同一個 Hub 規則（`js/hub.js` 已移除聊天／邀請／觀戰／連線相關方法，訊息分派只接受 hello/create/config/start/tap/leave）。
- 移除 Google Analytics、回遊戲大廳、Portaly 贊助、結果分享（html2canvas 與 `navigator.share`）、SEO/canonical/OG/JSON-LD、robots/sitemap、server outage／latency 元件與未引用素材（cover/seo/og 大圖、icons、apple-touch-icon、favicon.svg）。
- 不使用 `localStorage`、`sessionStorage` 或 IndexedDB。本機直接開啟且不在 Playables 環境時，存檔只保留在記憶體，重新整理後不會保留。
- 所有遊戲資源皆為相對路徑；唯一外部 script 是官方 Playables SDK。無 fetch、無 WebSocket。
- 瘦身：原 `public/` 約 12.4 MB（39 檔）→ 本包約 5.5 MB（18 檔，含本 README）；1,500 關關卡資料完整保留（約 5.27 MB，ZIP 壓縮後明顯更小），未刪除任何關卡。

## 本機測試

在這個目錄啟動任一靜態伺服器，例如：

```sh
python3 -m http.server 8000
```

再開啟 `http://127.0.0.1:8000/`。本機模式可遊玩，但進度只存在記憶體。

注意：正式 ZIP 會載入官方 SDK script；若本機沒有網路，SDK 載入失敗時遊戲仍會以 fallback 啟動。

## ZIP 內容

ZIP 根目錄直接包含 `index.html`，以及 `css/`、`js/` 與 `favicon-96.png`；不包含原 repo 的 server、scripts、tests 或 SEO 檔案。

## 已做驗證

- 靜態掃描外部 URL、fetch、WebSocket、瀏覽器持久化儲存、Page Visibility、分享 API、GA、贊助／大廳連結、html2canvas：只剩官方 SDK URL 與 SVG namespace。
- 全部 JavaScript 通過 `node --check`；JS 引用的 DOM id 與 HTML 對照無缺漏、無重複 id，index 引用的相對路徑檔案皆存在。
- 以自寫 ytgame stub 驗證：`firstFrameReady` → `loadData` → `gameReady` 順序與只呼叫一次、節流合併 `saveData`、`onPause` flush、`onResume`、音訊開關、語言讀取與語言不入存檔、存檔解析失敗回預設值。
- 以核心模組驗證：五種難度各抽測第 1/150/300 關可建立且可點飛箭頭、幼幼班第 1 關可解、隨機盤面可產生；Hub 對電腦可開局、電腦會移動、聊天／觀戰訊息被忽略、pause 凍結且 resume 平移 `startAt` 後電腦續跑至結算。
- 以本機靜態伺服器確認入口、CSS、主要 JS、關卡檔與 favicon 均回 200。

## 尚未驗證／後續事項

- 尚未在 YouTube Playables Developer Portal 或官方 Test Suite 驗證，也未提交 interest form、上傳或發布。
- 尚未在 YouTube Android、iOS、行動版網站與電腦版網站實機測試；本環境無 headless 瀏覽器，未做瀏覽器視覺截圖驗證，送審前需在官方 Test Suite 與實機確認畫面、效能與音訊。
- 關卡資料檔未壓縮格式（約 5.27 MB）；若 Portal 對包體或載入時間有更嚴格要求，再評估壓縮關卡格式或分段載入（不刪關卡）。
- IARC 年齡分級、Portal metadata 與縮圖規格以 Developer Portal 內為準，待確認。
- 本包不代表已通過 YouTube 審查。
