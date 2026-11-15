# 量華 RPA 導入：三方整合提案

> 2026-10-30 會議用。細節與進度追蹤在 map：[量華 RPA 導入：RPA-Block、rpa-workflow、新模組三方整合](https://github.com/ShuChenAI/teamsync-frontend/issues/4487)

## 一句話

量華 7 份人工作業，由 **RPA-Block 操作客戶電腦**、**rpa-workflow 串流程**、**新模組給人審核**，三方接起來；這份提案先對齊三方各管什麼，以及哪些事要今天拍板。

## 三方定位（提案，待會議確認）

```text
              新模組（主管 prototype：訂單覆核／執行明細／設定）
                 ▲ 待審資料          │ 核准
                 │                  ▼
              rpa-workflow（串流程：什麼時候跑、交給誰審、核准後觸發）
                 ▲ 產出檔／資料       │ 觸發寫 ERP
                 │  （API＋DCC）     ▼
              RPA-Block（客戶 Windows 電腦：下載、整理 Excel、操作鼎新 ERP）
```

| | 管什麼 | 為什麼放這裡 |
|---|---|---|
| **RPA-Block** | 客戶電腦上的一切：從平台／信箱下載、讀改 Excel、放中繼站、操作 ERP | ERP 和檔案都在客戶電腦上；從瀏覽器隔一層 sandbox 去操作，難寫也難除錯 |
| **rpa-workflow** | 流程編排：觸發 RPA、收產出、送審、核准後觸發寫 ERP | 現成的節點（API 呼叫、條件、迴圈、送審）已涵蓋大部分 |
| **新模組** | 給人用的入口：逐欄比對來源值與 ERP 寫入值、核准、看執行結果 | 主管 prototype 的主體；工作流本身不是給業管日常操作的介面 |

> **一句話**：RPA-Block 住在客戶電腦、操作電腦；rpa-workflow 住在 TeamSync、操作 TeamSync（送審、確認、AI）；新模組是業管的櫃台。三個產品各是什麼、誰負責、怎麼互補，以及主管 prototype 的畫面各由誰提供，見[參考資料](#參考資料)。

### 前例：已上線的「ERP RPA」工作流（另一位客戶）

工作流用現成節點直接呼叫客戶電腦上 RPA 的 REST API（經 ngrok 對外）：

1. **AI Structure data**（API 呼叫）：POST 到 RPA 的 API，取回結構化資料。
2. **ERP RPA check**（使用者確認）：人看過才往下；不通過就結束。
3. **ERP parser**（格式化資料）：轉成 ERP 要的格式。
4. **ERP RPA API**（API 呼叫）：叫 RPA 寫進 ERP。

量華沿用這個骨架，多的是：審核要看原始檔（PDF、Excel）、7 份業務流程、以及主管要的新模組畫面。

## User story：業管-家樂福（第一條要打通的）

**現在（人工）**：業管到康達盛通平台下載文字檔＋PDF → 放進中繼站 → 鼎新 ERP 批次轉入 → 產生銷貨單。

**導入後**：

1. 業管在 TeamSync 按「執行」，工作流呼叫 RPA-Block：登入平台，下載文字檔＋PDF。（工作流目前沒有內建排程；要自動定時另外處理，見拍板第 4 題）
2. RPA-Block 回傳整理後的資料，原始檔上傳到 DCC；工作流把兩者送到新模組待審。
3. 業管在新模組左右比對「原始檔」與「要寫進 ERP 的值」，有差異就修正。
4. 按「核准」→ 資料鎖版 → 工作流觸發 RPA-Block 寫進 ERP。
5. 業管在執行明細看到 ERP 回傳的單號；失敗會看到卡在哪一步。

> 選家樂福是因為 7 份裡它最單純（2 頁、沒有驗證碼、沒有彈出視窗），適合先證明整條路走得通。

## 新模組怎麼做：待研究＋決策（今天不決定）

三個問題都還要研究，今天只對齊方向；細節在 map 上各自的票。

| 待研究 | 要研究什麼 | 目前想到的方向 | 已知限制 |
|---|---|---|---|
| **審核入口在哪**<br/>（併在[三方分工](https://github.com/ShuChenAI/teamsync-frontend/issues/4488)） | 業管在哪個畫面比對、核准；審核發生在工作流裡還是新模組裡 | 新模組自己的頁面（主管 prototype）／`使用者確認` node 加可選 view（預設表格或自訂 view）／資料審核 node／專門的前端 node | 要被執行的新 node 需小馬先做後端；只改畫面、不被執行的部分前端可獨立做 |
| **資料放哪、畫面怎麼定義**<br/>（[票](https://github.com/ShuChenAI/teamsync-frontend/issues/4492)） | 新模組的資料存哪、畫面用什麼方式產生，彈性與維護成本怎麼取捨 | output 直接 render 成表格／custom-tables／AI 產 HTML template 用 `{{data}}` 綁資料 | custom-tables 已查證撐得住鎖版、版本、欄位對照；AI template 彈性最高，但會往低代碼平台走，範圍要另外劃 |
| **原始檔與 ERP 寫入值怎麼比對（diff）**<br/>（[票](https://github.com/ShuChenAI/teamsync-frontend/issues/4496)） | 原始檔（PDF、Excel、文字檔）怎麼轉成欄位；差異怎麼標出來；能不能點欄位定位回原檔 | 轉換交給 RPA-Block／工作流的 AI Agent 節點／新模組自己解析 | 現有 Excel、PDF 套件只解決「顯示」，比對與定位要另外做 |

### 已查清（讀 teamsync-backend 原始碼，未在環境實測）

| 問題 | 結論 |
|---|---|
| [custom-tables 能不能存新模組的資料](https://github.com/ShuChenAI/teamsync-frontend/issues/4490) | **可以，不用改 backend。** 核准後鎖欄位（`immutable_when`）、來源單號＋版本防重複（`unique_tuple`）、表與表之間 link、核准後用 trigger 通知；「改了要建新版本」要另建一張版本表 |
| [工作流能不能讀寫 DCC](https://github.com/ShuChenAI/teamsync-frontend/issues/4489) | **工作流只能讀。** RPA-Block 自己把檔案上傳到 DCC，送審節點用 DCC 回的公開網址當附件；單檔上限 20 MiB |

還剩一件事：**RPA-Block 要用什麼身分呼叫 teamsync**。若照前例由工作流發起，RPA-Block 只有「上傳原始檔到 DCC」這一步要呼叫 teamsync。一般 API key 打不到 DCC；可行的只有 SuperRoot 發的 Full key，或服務帳號登入換 JWT。

## 需要今天拍板

1. **控制與資料怎麼走？** 建議：**控制沿用前例**，工作流用 API 呼叫節點打 RPA-Block（經 tunnel，已在線上跑過）；**原始檔另外上傳到 DCC**，給新模組預覽。
2. **RPA-Block 上傳 DCC 用什麼身分？** SuperRoot 發 Full key 給一個專用帳號，或建服務帳號換 JWT。兩者都要有人負責發放與輪替。
3. **量華部署在雲端還是地端？** 地端時工作流打回本站的請求會被安全檢查擋下，要另外開設定。
4. **第一階段的範圍**：只做「審核＋核准＋執行明細」，還是連「規則中心、欄位對照、數字異常提醒、AI 雙驗證、自動定時執行」一起？custom-tables 撐得住前者；「近 90 天統計」要在哪算還沒查；工作流沒有內建排程，自動定時要另外做。
5. **第一條打通家樂福**，同意嗎？

## 不在這次範圍

量華以外的客戶；本質要人做的步驟（手寫紙本、看庫存選倉、無規則的批號檢查）；RPA-Block 的安裝、授權、打包。

## 附錄：7 份業務流程與卡點

共同骨架：資料來源（信箱／平台／客戶 Excel）→ 整理成 Excel 或文字檔 → 中繼站 → 鼎新 ERP 批次轉入 → 銷貨單。**ERP 後段 RPA-Block 現有積木都做得到；卡的是前段的資料處理。**

| 業務流程 | 特別之處 |
|---|---|
| 業管-家樂福 | 最單純，建議先打通 |
| 業管-家樂福寄賣 | Excel 格式轉換＋貨號查條碼；客戶希望 AI 自動轉 |
| 業管-全聯 | 信裡的通知單 → 整理成 Excel |
| 業管-愛買 | 平台有驗證碼；報表要非同步產生再下載 |
| 711 | 驗證碼、彈出視窗、JS 確認框；數量×箱入數換算；最後寄信給倉儲 |
| 會計-家樂福銷售結清單 | 逐店逐列寫進本機大 Excel；品名兩邊不一致，要 AI 判斷 |
| 會計-蝦皮銷貨單回填 | ERP 查單號回填 Excel；OCR 英數混淆風險 |

RPA-Block 目前缺的能力：讀寫 Excel（7 份都卡）、從文字切出單號、下載落點／搬檔、讀信、驗證碼、網頁彈出視窗。

## 參考資料

| 資料 | 連結 |
|---|---|
| 主管 prototype（理想中的結果） | https://lianghua-erp-control-center.jasoncchan1228.chatgpt.site |
| UI/UX 依主管版改成 TeamSync 風格 | https://teamsync-lianghua-orders.bonnypig19.chatgpt.site |
| 客戶提供的業務流程 PDF（7 份） | [Google Drive 資料夾](https://drive.google.com/drive/folders/1hjpJQs3lg3OdYxh-lZJgTPv0y5zlhvnw) |
| RPA-Block 原始碼 | [ShuChenAI/RPA-Block](https://github.com/ShuChenAI/RPA-Block) |

**PDF 檔名**：`業管-家樂福`、`業管-家樂福寄賣`、`業管-全聯流程`、`業管-愛買`、`711流程`、`會計-家樂福銷售結清單輸入`、`會計-蝦皮銷貨單查詢+回填資料`。

### 三個產品是什麼、誰負責

| | 是什麼 | 誰負責 | 要加功能時 |
|---|---|---|---|
| **RPA-Block** | C++ Windows 桌面 RPA。Scratch 式積木編輯；用 OCR 文字或圖片定位畫面元素；可用 AI 對話或錄製操作產生腳本；內建 REST API 讓外部觸發；打包成單一 exe | 小馬開發；小馬休假期間交接給 henry | 交接期間由 henry 接手評估、實作；大方向（架構、授權、打包）等小馬回來確認 |
| **rpa-workflow** | TeamSync 的「RPA 工作流」模組，n8n／Dify 式的流程編輯器。**前端是建在 teamsync-backend workflow API 上的編輯器與執行紀錄畫面**；節點有哪些種類、怎麼執行、審核與權限，都由後端定義 | 前端：henry<br/>後端（節點、執行引擎、審核、權限）：小馬 | **後端先行**：新節點或新的執行行為要小馬先在後端支援，henry 再接上畫面。前端能獨立做的只有畫面與不會被執行的輔助功能（例如畫布上的便利貼） |
| **新模組** | 量華的訂單覆核畫面（主管 prototype） | henry（前端） | 資料預計放 custom-tables，已查證不需改後端；若第一階段範圍超出 custom-tables 能做的，要排後端 |

> 前端的節點型別是從後端 API 規格自動產生的（`RpaNodeType`，codegen 產物，不手改），所以「工作流能做什麼」由後端決定，前端負責讓它好用。
>
> **小馬休假期間**：RPA-Block 由 henry 接手；rpa-workflow 後端不在交接範圍，henry 不改後端。這段期間只能用工作流現有的節點，需要新節點或改執行行為的項目要等小馬回來。

### RPA-Block 與 rpa-workflow 怎麼互補

兩個都能編排流程（條件、迴圈、呼叫 API 都有），也能透過 API 互相呼叫。差別在**住在哪裡**：程式實際在哪台機器上執行，這決定了各自擅長什麼。量華的分工就照這個切：**電腦上的事交給 RPA-Block，人和 TeamSync 的事交給 rpa-workflow。**

| | RPA-Block | rpa-workflow |
|---|---|---|
| 執行的機器 | 客戶那台 Windows 電腦 | TeamSync 伺服器 |
| 運作條件 | 電腦要開機、登入，畫面不能鎖（它真的在移動滑鼠、打字） | 一直在線 |
| 擅長操作 | 這台電腦：滑鼠鍵盤、畫面、檔案、瀏覽器、桌面程式（ERP） | TeamSync 裡的東西：審核、帳號權限、聊天室、AI 模型 |
| 人工審核、核准 | 透過 API 交給 TeamSync | 送審／人工確認節點，接 TeamSync 審核與帳號權限 |
| 執行紀錄 | 存在那台電腦，可透過它的 API 查 | 存在 TeamSync，有權限的人從瀏覽器看 |
| AI | 用 AI 對話產生腳本 | AI Agent 節點在流程中處理資料，用公司已設定的模型 |
| 通知 | 寄信 | 送訊息到聊天室 |
| 同時間 | 一台電腦一次跑一件事 | 多個流程、多人同時用 |
| 改流程 | 在那台電腦上改腳本 | 在瀏覽器改 |
| 編輯方式 | Scratch 式積木 | n8n／Dify 式節點 |
| 流程控制 | 如果、重複、群組、計算、變數、呼叫 API、寄信 | 條件判斷、多路分支、迴圈、呼叫 API、資料解析 |

> 「畫面不能鎖」「一次跑一件事」是推論：RPA-Block 用 Windows 的 `SendInput` 模擬輸入，同一時間只有一組滑鼠鍵盤，鎖定畫面時這類輸入一般無效；未在量華環境實測。

**rpa-workflow 現有節點**：開始、結束、人工確認、API 呼叫、資料解析、條件判斷、多路分支、迴圈、送訊息到聊天室、AI Agent、素材生成、送審、取消審核。另有執行紀錄頁。目前沒有內建排程，由人按「執行」或外部呼叫觸發。

**對照前例**：「ERP RPA」工作流裡，要碰客戶電腦的兩步（取資料、寫 ERP）用 API 呼叫節點交給 RPA；要人看過的那步用 TeamSync 的使用者確認節點。兩邊各做自己擅長的事。

### 主管 prototype 的畫面由誰提供

| prototype 的畫面 | 由誰提供 |
|---|---|
| 待覆核、核准 | 新模組（畫面）＋ rpa-workflow 送審節點（流程） |
| RPA 佇列、執行紀錄 | rpa-workflow 已有執行紀錄；要不要在新模組另做一份待定 |
| AI 擷取、雙驗證 | rpa-workflow 有 AI Agent 節點；能否做到「獨立覆核、不一致就擋」待確認 |
| 規則中心、欄位對照、數字異常提醒 | 新模組（資料存在 custom-tables） |
| RPA 專用電腦（RPA-01） | RPA-Block |
