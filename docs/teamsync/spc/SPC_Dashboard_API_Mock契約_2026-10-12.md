# AI-SPC Dashboard API Mock 與前端串接契約

**文件日期：2026-10-12｜用途：前端預先 mock 與串接開發**

本文件是本次 Dashboard 前端開發的完整 API mock 規格。工作範圍、資料模型、請求與回應、畫面呈現、刷新流程、錯誤處理、測試資料及驗收條件均在本文定義，閱讀本文件即可開始開發。

前端先依本文建立 mock 與 API service，完成畫面及互動；待提供串接環境後，使用相同契約進行聯調。本文件描述預計提供的介面，不代表環境已可使用。

資料、名稱、ID 皆為虛構範例。第 9 節提供完整、可複製的 fixture，供 MSW 或其他 mock handler 回傳；第 10、11 節提供完整回應型別。正式畫面使用 API 回傳的統計與狀態，fixture 僅供測試。

| 閱讀目的 | 章節 |
|---|---|
| 理解工作範圍、資料模型與串接方式 | 1–2 |
| 實作八支監控 API service 與 query | 3 |
| 正確畫圖、顯示能力與狀態 | 4–5 |
| 自動刷新、錯誤與重試 | 6、8 |
| 實作篩選選項、分析與 Excel v2 | 7、11 |
| 直接複製 fixture 與 TypeScript 型別 | 9–11 |
| 驗收前端串接 | 12 |

## 1. 這次前端要串接的範圍

| 畫面／流程 | 資料來源與做法 |
|---|---|
| 監控圖牆 | summary + cards + cards/count；cards 已含主圖、副圖、histogram 所需資料 |
| 健康矩陣 | 使用同一批 cards 的狀態、能力、資料充分性與 freshness |
| 站別、料號、計畫篩選 | 既有 CCM 列表／count，完整取得可讀選項；監控查詢送對應參數 |
| 狀態篩選 | 傳 `status` 給監控 API，由後端先篩完整集合再分頁 |
| 點卡片看圖表／點位 | 指定三個 ID 呼叫 series；需要時載入更舊點位 |
| 警報列表／側欄／明細 | alerts + alerts/count + alerts/{alert_id}，本期為既有警報的唯讀呈現 |
| 管制圖中心的既有分析 | 沿用 capability、capability/count、recommended-limits；見第 7 節 |
| 既有 Excel 下載 | 只使用兩支 `/export/v2`；見第 7 節 |
| 每 10 秒自動刷新、手動刷新 | HTTP 輪詢 stream，再按需查詢；見第 6 節 |
| TV 模式、卡片排列、選擇顯示哪些圖 | 前端呈現設定，可依卡片 ID 與圖類型選擇；本期沒有儲存 Dashboard 版型的後端 API |

本期提供 Dashboard 監控讀取、警報查閱，以及表中列出的分析與下載介面。案件指派／確認／結案、改善工作流、追溯／批次放行、AI、基準審核、跨 Entity 比較的新 API、報表工作佇列不在本次範圍；本次畫面若出現相應入口，應隱藏或標示尚未提供。平台其他頁面的既有功能仍依其原有流程使用。

### 1.1 資料模型與名詞

| 名詞 | 本次用途 |
|---|---|
| CCM／管制計畫 | `ccm_id` 識別一份計畫；計畫帶有名稱、站別 `station`、料號 `part_number` 等資料 |
| Entity／管制特性 | `entity_id` 識別計畫內的量測項目，例如長度或阻值；一份計畫可有多個特性 |
| ChartSetting／圖設定 | `chart_setting_id` 識別特性的圖型、子組大小與界限設定；一個特性可有多張圖設定 |
| 監控卡片／target | 由 `ccm_id + entity_id + chart_setting_id` 識別；一張卡可呈現主圖、副圖與量測分布，計數仍是一個監控項目 |
| Sample／樣本組 | `sample_id` 識別一組量測資料；一組可包含多個量測值，`idx` 用於點位排序 |
| scope／查詢範圍 | 使用者可讀資料加上本次計畫、特性、圖設定、站別、料號、狀態與日期等篩選條件；各端點接受的條件見第 3.2 節 |
| Alert／警報 | 已保存的 Nelson 或 alarm_limit 警報；本期關聯到 Entity 與 Sample，不提供案件處置流程 |
| fixture／mock 情境資料 | 本文件提供的固定回應資料，用於模擬 API；資料組裝器本身不會攔截 HTTP，需由 mock handler 回傳 |

### 1.2 前端開發流程

1. 建立第 3 節八支監控 GET 的 API service，並接入第 7 節的篩選選項、分析與 Excel v2。認證及 API base URL 使用第 2.1 節的平台設定。
2. 使用第 10、11 節型別整理資料；依第 8、9、11 節建立成功、空資料、不可用及錯誤情境的 mock handler。
3. 完成 summary 指標、監控圖牆、健康矩陣與篩選；卡片圖表直接使用 cards 回應，數值與狀態依第 4 節呈現。
4. 完成卡片點位明細、歷史分頁、警報查閱、能力分析與 Excel 下載。每個互動的請求參數及資料來源均在第 3、7 節列出。
5. 依第 5、6、8 節處理篩選切換、約 10 秒刷新、loading、錯誤、退避與最後成功資料的保留。
6. 逐項完成第 12 節驗收。提供串接環境後，關閉相應 mock 攔截，以同一套 API service 進行聯調。

### 1.3 主要串接規則

| 項目 | 規則 |
|---|---|
| 列表與總數 | cards、alerts 的 body 直接是陣列；總數分別查 `/count` 並讀取 `num` |
| 卡片識別 | key、選取狀態、快取與 series 查詢均包含三個 ID：`ccm_id:entity_id:chart_setting_id` |
| 圖牆與明細 | 圖牆使用 cards 內的 `trend`、`histogram`；開啟明細時才查 series，完整路徑見第 3.1 節 |
| 選樣與分頁 | 監控選樣使用固定的 `from/to`；series 點數由 `offset/limit` 控制；各端點參數見第 3.2 節 |
| 數值可用性 | `null` 或 `available=false` 呈現「—」與原因；合法的 0 或負值依回應顯示 |
| 卡片狀態與 Cpk | 使用 `status`、`reasons`、`statistics.capability_policy`；政策缺少時不自行補門檻 |
| 警報與 KPI | Nelson／alarm 訊號依第 3.3 節的計數呈現；案件相關欄位本期為不可用 |
| 批號 | `batch_number` 為文字資料；本期 `lot_id=null` |
| 刷新 | stream 是普通 GET JSON，回傳是否需要重新查詢；輪詢方式見第 6 節 |

## 2. 共通規則

### 2.1 URL、身份與授權

以下縮寫只是文件記法，不是實際 URL 字串：

```text
Q = /private/ccm/quantitative
M = /private/ccm/quantitative/monitoring
E = /private/ccm/quantitative/{ccm_id}/entities/{entity_id}
```

實際請求使用現有 SPC API base URL，再接上上述路徑。沿用前端既有 `request.createRequestInstance('spc')` 與 SPC／TeamSync 的身份取得流程，帶既有 `Authorization: Bearer <token>`。不新增登入、身份、角色或 token。

使用者的 tenant 與可讀部門由後端依既有權限判斷，不接受前端傳 tenant／department 來擴權。列表只回可讀資料；明確指定的 ID 不存在或不可讀，都回相同 404。前端不得以隱藏按鈕代替授權。

ID 都當作不透明字串，不依格式、名稱、陣列位置推斷關聯。實際 path segment 使用 `encodeURIComponent`。

### 2.2 JSON 與空值

- 成功 JSON 一般為 HTTP 200。沒有統一 `{data: ...}` 包裝；請以各端點定義為準。
- `cards`、`alerts`、既有 CCM 列表皆為陣列。series 的 `points.items` 才是物件內的分頁陣列。
- `0`、負數能力值都是合法數字；`null` 代表沒有可提供的值。不可使用 `value || 0`。
- 能力與界限必須同時檢查 `availability`／`available`。例如零變異時可能保留數值 `0.0`，但 `available=false`，UI 不可呈現成「能力已驗證」。
- API 不輸出 `NaN`／`Infinity` 作為數字；原始資料字串可能保留非法內容，對應 `values` 的非法位置為 `null`。
- JSON 欄位名固定使用 snake_case。本文件型別裡的 `null` 與可空欄位均需要處理。
- 不可用原因主要有 `FEATURE_NOT_ENABLED`（本期功能未提供）與 `SOURCE_NOT_RECORDED`（既有來源未保存）；不要把它們當成「查無資料」。

### 2.3 回應 header 與版本

八支監控 API 的**成功回應**均有：

```http
X-SPC-Source-Version: <opaque-version>
X-SPC-As-Of: 2026-10-08T02:00:00Z
```

CORS 契約開放 `X-SPC-Source-Version`、`X-SPC-As-Of` 與 `Retry-After` 供瀏覽器讀取。`as_of` 是本次資料讀取基準時間，不是最後一筆量測時間。畫面可將 UTC 轉成使用者時區顯示。

| 版本位置 | 意義 |
|---|---|
| summary / stream body 與其 header | 該使用者、該篩選範圍的集合版本 |
| cards / cards/count header | 同範圍的集合版本，不受 cards 分頁影響 |
| 每張 card 的 `source_version` | 該卡片的版本；不等於集合版本 |
| series body 與 header | 該次 series 查詢的版本，包含目的、點位頁面等 |
| alerts / alerts/count / alert detail header | 警報查詢自己的版本；不能拿去當監控集合版本 |

版本只做相等比較，不解析、不排序、不自行計算。`configuration_hash`、`policy_hash`、`method_version` 也由後端提供。卡片的 `data_version` 本期固定 `null`。

既有 request helper 預設只回 body；需要 header 時使用：

```javascript
const api = await request.createRequestInstance('spc', null, true);
const response = await api({ method: 'GET', url: `${M}/cards?offset=0&limit=24` });
// 既有 helper 的 GET 504 可能 resolve 為 silentFail，而非 reject。
if (response?.silentFail || !Array.isArray(response?.data)) {
  throw new Error('監控資料更新失敗');
}
const cards = response.data; // MonitoringCard[]
const sourceVersion = response.headers['x-spc-source-version'];
const asOf = response.headers['x-spc-as-of'];
```

空陣列仍需讀 header。Axios 常將 header 名稱轉為小寫；其他 adapter 可依其 Headers API 讀取。錯誤回應不保證有版本 header。

上述 `request` 是專案既有 helper；`M` 使用第 2.1 節的完整路徑。`returnFullResponse` 應設於建立 instance 的第三個參數。成功回應取 `response.data`；錯誤仍可能被 helper 正規化，不能假定一定有 `error.response.headers`。尤其既有 GET 504 可能回 `{ success: true, silentFail: true, ... }`：**這代表刷新失敗**，不能套用 `data ?? []` 當作成功空集合。分析與 Excel 下載亦須檢查這個分支。

### 2.4 時間語意

監控 `from`／`to` 使用帶時區偏移的 ISO 8601，例如 `2026-10-07T00:00:00+08:00` 或 `2026-10-06T16:00:00Z`。`from` 包含、`to` 不包含；可只送其中一端，兩端都有時必須 `from < to`。未送代表不限制該端。

| 資料 | 日期篩選與時間來源 |
|---|---|
| 能力、histogram、統計計數、trend、series 點位 | 該 Entity 在 `from/to` 內的資料；未送是完整歷史 |
| 最新有效點、最新點 OOS、卡片的最新點警報 | 取完整歷史；不受圖表日期窗、分頁影響 |
| freshness | 取完整歷史最新有效觀測時間；不受圖表日期窗影響 |
| `signals_24h` | 固定 `[as_of - 24h, as_of)`，依有效樣本的寫入時間計數 |
| alerts 的 `from/to` | 篩選警報本身的 `created_at`，不是樣本時間 |

目前 `observed_at` 使用樣本的 `created_at`，且 `time_source="created_at"`。它是資料寫入時間；`measured_at`、`received_at` 為 `null`，不能標示成設備實際量測時間。`latest_point` 依 `idx` 取最新有效點；freshness 依觀測時間找最新，兩者不一定是同一筆。

監控回應時間均為 UTC + `Z`，`time_context.source_timezone="UTC"`。來源未帶 offset 的既有 `created_at` 以 UTC 解讀；前端不要依瀏覽器時區重新解讀一次，也不傳來源時區參數。`time_context` 會同時說明 `created_at` 的時間基準。既有分析 API 的日期語意不同，見第 7 節。

## 3. 八支監控 API

### 3.1 端點總表

以下全部為 GET，沒有 request body。

| 路徑 | 成功 body | 用途 |
|---|---|---|
| `M/summary` | `MonitoringSummary` | 全範圍 KPI、狀態分布 |
| `M/cards` | `MonitoringCard[]` | 圖牆與矩陣分頁 |
| `M/cards/count` | `{ "num": number }` | 相同篩選下的卡片總數 |
| `M/entities/{ccm_id}/{entity_id}/series` | `MonitoringSeries` | 單張卡片明細與點位分頁 |
| `M/stream` | `MonitoringStream` | 是否需要刷新 |
| `M/alerts` | `MonitoringAlert[]` | 警報分頁 |
| `M/alerts/count` | `{ "num": number }` | 相同警報條件的總數 |
| `M/alerts/{alert_id}` | `MonitoringAlertDetail` | 單筆警報明細，不接受 query |

### 3.2 查詢參數白名單

每支端點只接受下表列出的 query。**不支援的參數不會被忽略，會回 422。**

| 參數 | summary / cards / cards/count / stream | series | alerts / alerts/count |
|---|---|---|---|
| `ccm_id` | 多值 string | 使用 path | 多值 string |
| `entity_id` | 多值 string | 使用 path | 多值 string |
| `chart_setting_id` | 多值 string | **必填、單值 string** | 多值 string；本期警報不保存此關聯，詳見第 3.6 節 |
| `station` | 多值 string，精確比對 CCM 文字 | 不接受 | 多值 string |
| `part_number` | 多值 string，精確比對 CCM 文字 | 不接受 | 多值 string |
| `status` | 多值 enum | 不接受 | 不接受 |
| `from`、`to` | 單值 ISO 8601 | 單值 ISO 8601 | 單值 ISO 8601，警報時間 |
| `offset` | 只有 cards；預設 0 | 預設 0 | 只有 alerts；預設 0 |
| `limit` | 只有 cards；預設 10 | 預設 24 | 只有 alerts；預設 10 |
| `purpose` | 不接受 | `official`（預設）或 `explore` | 不接受 |
| `point_validity` | 不接受 | `valid`（預設）或 `all` | 不接受 |
| `since_version` | 只有 stream；單值 string，最長 128 字元，可省略 | 不接受 | 不接受 |
| `sample_id` | 不接受 | 不接受 | 多值 string |
| `alert_type` | 不接受 | 不接受 | 多值 `nelson_rule`／`alarm_limit` |
| `rule_number` | 不接受 | 不接受 | 多值整數 1..8 |

共通限制：

- `offset` 為 0..2147483647；`limit` 為 1..100，都是整數。
- 同欄位多值為 OR，不同欄位之間為 AND；多值欄位各最多 100 個值。
- 多選使用重複 key：`ccm_id=a&ccm_id=b`。`ccm_id[]` 屬未知參數；JSON 陣列與逗號分隔不會展開為多值。例：`station=A,B` 是精確匹配文字 `A,B`，`ccm_id=a,b` 則把 `a,b` 當成一個 ID 查驗。
- 空字串或純空白值不合法；無條件就不要送該參數，也不要送字串 `null`／`undefined`。站別、料號是精確文字，不會模糊匹配，也不自動去掉前後空白。
- 單值參數不能重複出現。series 的三個 ID 構成一張卡片，不能省略 chart_setting_id。
- `status`：`critical`、`warning`、`no_data`、`stale`、`healthy`。
- 指定不存在／不可讀的 ID：404；可讀 ID 的父子關係矛盾：422 `FILTER_SCOPE_CONFLICT`。
- 合法條件交集為空：200 空陣列／count 0。沒有 ChartSetting 的 Entity 不會產生卡片。
- 不接受 `category`、`category_filters`、`window_hours`、`points`、`q`、`order`、`lot_id`、`case_id`、`workflow_state`、`plant_name`、`material` 等未宣告欄位。

建議用 `URLSearchParams`，同時避免 `+08:00` 的 `+` 被誤解為空白：

```javascript
const params = new URLSearchParams();
params.append('ccm_id', 'mock-ccm-001');
params.append('status', 'critical');
params.append('status', 'warning');
params.set('from', '2026-10-07T00:00:00+08:00');
params.set('to', '2026-10-08T00:00:00+08:00');
params.set('offset', '0');
params.set('limit', '24');
const url = `${M}/cards?${params.toString()}`;
```

同一輪的 summary、cards、cards/count 使用相同 scope filters；不要把 cards 的 offset／limit 複製到 summary、count 或 stream。

### 3.3 Summary：KPI 的正確映射

範例請求：

```http
GET /private/ccm/quantitative/monitoring/summary?ccm_id=mock-ccm-001
```

| 欄位 | 畫面意義與計數口徑 |
|---|---|
| `counts.targets` | 監控項目數＝三個 ID 組成的卡片數；一張卡的主圖／副圖／histogram 不算三個項目 |
| `counts.entities` | 有入選卡片的特性數，Entity 去重 |
| `counts.ccms` | 有入選卡片的管制計畫數，CCM 去重 |
| `counts.configuration_incomplete_entities` | 符合 scope 但缺少 ChartSetting 的特性數；不產生 cards。指定 chart_setting_id 或 status 篩選時此數為 0，避免把無法符合卡片條件的 Entity 計入 |
| `status_counts` | 五種狀態各有幾張卡，合計為 targets |
| `sufficiency_counts` | `no_data`、`insufficient`、`preliminary` 的卡片數 |
| `freshness_counts` | `fresh`、`stale`、`no_data`、`not_configured` 的卡片數 |
| `capability_risk.below_target` | Cpk 低於該特性既有設定門檻的卡片數 |
| 其餘 `capability_risk` | `unavailable`、`insufficient`、`policy_missing`、`policy_invalid`、`policy_ambiguous`；各原因可能重疊，不能直接相加成唯一總數 |
| `signals_24h.ooc_samples` | 最近 24 小時有 Nelson 1 警報的 distinct 有效樣本數，可標「管制超限樣本」 |
| `signals_24h.nelson_other_samples` | Nelson 2..8 的 distinct 有效樣本數 |
| `signals_24h.alarm_limit_samples` | alarm_limit 的 distinct 有效樣本數 |
| `signals_24h.alerts` | `nelson_1`／`nelson_other`／`alarm_limit` 的警報筆數；與樣本數不同 |
| `sample_count` | 選樣範圍內的原始 Sample 列數，同一 Entity 多張卡只計一次 |
| `open_case_count` | 本期為 `null`，不可顯示「0 件未結案」 |

三種訊號之間也可能涉及同一 Sample；不可把三個樣本計數直接加成「不重複異常總數」。summary 的訊號按入選卡片對應 Entity 去重，alerts 列表還能包含無 ChartSetting 的 Entity，兩者不必相等。

「製程能力待改善」若顯示單一主數字，使用 `capability_risk.below_target`，其他原因分開標示。圖牆「已載入趨勢 X/Y」是前端載入進度：X 計本次成功載入且 `trend.points` 非空的目標數，Y 為該範圍 `counts.targets`；本期沒有伺服器 trend job 進度。

### 3.4 Cards：圖牆與矩陣共用

```http
GET /private/ccm/quantitative/monitoring/cards?ccm_id=mock-ccm-001&offset=0&limit=24
GET /private/ccm/quantitative/monitoring/cards/count?ccm_id=mock-ccm-001
```

排序固定為 `(ccm_id, entity_id, chart_setting_id)` 升冪，不是嚴重度排序。狀態篩選先對整個集合套用，再分頁。若 UI 要全域嚴重者優先，依 `status=critical`、`warning`、`no_data`、`stale`、`healthy` 分組查詢／分頁；只排序當頁不能宣稱全域已排序。

畫面至少保存三個 ID：

```javascript
const monitoringCardKey = c => `${c.ccm_id}:${c.entity_id}:${c.chart_setting_id}`;
```

同一 Entity 可有多個 ChartSetting；它們可以有不同 n、能力值、界限或狀態。前端選圖、React key、查詢快取與 series map 都要包含 chart_setting_id。

### 3.5 Series：卡片明細與歷史點位

```http
GET /private/ccm/quantitative/monitoring/entities/mock-ccm-001/mock-entity-001/series?chart_setting_id=mock-chart-001&purpose=official&point_validity=valid&offset=0&limit=24
```

body 包含完整 `MonitoringCard`，再加上 `purpose` 與：

```json
{
  "points": {
    "items": [],
    "offset": 100,
    "limit": 24,
    "total": 31,
    "validity": "valid",
    "order": "newest_first_paging_idx_ascending_within_page",
    "has_more": false
  }
}
```

這是只展示 points 的結構片段；完整回應由第 9 節 `seriesFixture(...)` 產生。

- `offset=0` 取得最新一頁；**頁內 idx 升冪**，直接由左至右繪圖。
- 例如 31 筆、limit 24：第一頁 idx 7..30；offset 24 取得 idx 0..6。較舊頁應插在前面，不要接到時間軸尾端。
- `point_validity=valid` 只分頁有效點；`all` 保留非法樣本供明細檢視。`total` 是該模式的點位總數。
- MR 已由後端帶入跨頁前一點計算；前端不從每頁第一點重新計算。
- 分頁不改變能力、histogram 或 full-selection counts。它們不是當頁 24 點的統計。
- `purpose=official` 使用既有保存的管制界限；`explore` 提供選樣的試算界限，應清楚標「試算」。兩者都唯讀，explore 不保存、不建立警報或案件。
- 切換卡片、日期、purpose、point_validity 時重設 offset、更新完整 query key，取消舊請求或忽略舊世代結果。

### 3.6 Alerts：既有警報，不是案件

```http
GET /private/ccm/quantitative/monitoring/alerts?entity_id=mock-entity-001&offset=0&limit=10
GET /private/ccm/quantitative/monitoring/alerts/count?entity_id=mock-entity-001
GET /private/ccm/quantitative/monitoring/alerts/mock-alert-001
```

排序為 `created_at DESC, alert_id ASC`。未指定日期時查全部可讀歷史，**不是自動只查最近 24 小時**。若 UI 選擇期間，使用明確的 from/to；不要把 monitor 的樣本選樣日期誤稱為警報期間。

- `alert_type` 只有 `nelson_rule`、`alarm_limit`；`signal_class` 為 `nelson_1`、`nelson_other`、`alarm_limit`。
- `rule`／`rule_number`：Nelson 為 1..8；alarm 的 rule 為 null。`severity` 是顯示提示：Nelson 1 為 critical，其餘為 warning。
- 既有警報沒有圖設定來源，故 `chart_setting_id=null`、`alert_scope="entity"`。卡片側欄請用 entity_id 查詢，並標示「特性層級警報」。
- 明確用 chart_setting_id 篩警報，不會匹配未保存圖設定關聯的警報，合法結果可能是空陣列；不可自己補上目前卡片的 chart_setting_id。
- `actual_value`、`limit_value`、`direction`、`entity_name` 可能為 null，照實呈現。
- `evidence=null`、`case=null`、`allowed_actions=[]`。本期沒有確認／指派／結案 API。
- 明細的 `current_sample` 是**目前保存的樣本值，不是警報觸發時快照**。若 `sample.updated_after_alert=true`，顯示「樣本於警報後曾修改」；它不證明修改了量測值，也不表示警報已失效。false 也不能保證沒有同秒修改。
- 已保存的警報可能在樣本修正後仍存在；前端不可自動刪除或撤銷它。最新點的 OOS 是獨立、以目前值與目前規格判斷的結果。

## 4. 圖表與統計欄位如何呈現

### 4.1 三種圖設定

| `chart_type` | 主圖 | 副圖 | 對應欄位 |
|---|---|---|---|
| `x_bar_mr` | I 個別值 | MR 移動全距 | `primary_value`／`secondary_value` |
| `x_bar_r` | X̄ 平均值 | R 全距 | 同上 |
| `x_bar_s` | X̄ 平均值 | S 標準差 | 同上 |

畫主、副圖用 `trend.points`，進明細用 `points.items`；X 軸依 idx，tooltip 可帶 observed_at、sample_id。點位的 null 畫斷點／缺值標示，不補 0。valid 模式與圖牆本來只回有效點，不得自行補出缺失的 idx；需要查看非法列時使用 series 的 all 模式。

| 圖上資訊 | 來源 |
|---|---|
| 主圖上下／中心管制線 | `limits.control.primary.lower/center/upper`，先看 available |
| 副圖上下／中心管制線 | `limits.control.secondary.lower/center/upper`，先看 available |
| 規格 LSL／USL／目標值 | `limits.spec.lsl/usl/target` |
| 警戒上下限 | `limits.alarm.primary/secondary.lower/upper`，可選擇顯示且需獨立標籤 |
| 原始量測分布 | `histogram.bins`，X 為 lower..upper，Y 為 count |
| Cp／Cpk／Ppk | `statistics.capability` + `statistics.availability` |
| 組數／量測數 | `statistics.counts.used_count` / `observation_count` |
| 最新值超規位置 | `latest_point.oos.positions`，position 為 1 起算 |

**管制界限、規格界限、警戒界限不可互換。** 監控 API 分別以 `limits.control`、`limits.spec`、`limits.alarm` 提供，前端依上述欄位取值。official 缺少管制線時，只呈現點位與不可用提示；不可拿規格線或前端試算補成正式管制線。R 圖尚未就緒時 `available=false`，原始 R 點與界限狀態分開處理。R 界限若明確為 external、ready，即使三值皆為 0，也不可自行判成未設定。某張卡可以整體 healthy、但有一種圖的界限不可用；各區塊分別判斷 available。

explore 的主、副圖管制線使用同一次選樣及該 ChartSetting 的 within 估計，副圖 `excluded_width_mismatch` 對應去重後的 `within_excluded_count`；不能拿 Entity 層級、混合寬度的 `range_avg`／`std_dev_avg` 自行重建它。**未設定規格不會使有效的管制線試算失效**：例如 capability 因 `SPEC_NOT_CONFIGURED` 不可用，explore 管制線仍可能 available。反之，沒有完整子組／MR 配對時，試算界限也可能無法估計。

圖牆趨勢最多最近 24 組有效點，`trend.total` 為完整選樣內有效組數。能力與 histogram 使用完整選樣及保存的去重設定，**不是只用 24 點、最近 125 點或已載入的分頁**。趨勢本身保留有效原始樣本，不等於去重後能力集合。

Histogram 已由後端分箱，前端不重新分箱。每箱左含右不含，最後一箱含右界；常數資料可能只有一個 `lower===upper` 的箱。`histogram.invalid_count` 是非法樣本組數，不是非法量測位置數。常態曲線如需顯示，只作呈現用，使用回傳 mean／std_dev，且不能宣稱常態性已通過檢定。

### 4.2 統計可用性與資料充分性

| 欄位／狀態 | 前端處理 |
|---|---|
| `raw_count` | 選樣內原始組數 |
| `valid_count` / `invalid_count` | 有限且可解析、非空的組數 / 非法組數 |
| `width_mismatch_count` | 相對此圖 n 的寬度不符組數，去重前；不代表數值非法 |
| `duplicate_count` / `used_count` | 去重排除數 / 實際能力計算組數 |
| `within_used_count` / `within_excluded_count` | 去重後 σ_within 使用／因寬度排除的數量；I-MR 的 used 是 MR 配對數、excluded 是非單值組數；計算集合不可用時兩者為 null |
| `sufficiency=no_data` | 計算使用組數為 0 |
| `sufficiency=insufficient` | 使用組數 1..24；即使有能力值仍標資料不足 |
| `sufficiency=preliminary` | 使用組數至少 25；只能標初步結果，不能標已驗證合格 |
| `qualification=not_validated` | 尚未取得統計驗證資格 |
| `distribution_assumption=normal_unvalidated` | 常態假設尚未驗證 |

一組內有非法量測時，它不算有效樣本；選樣內只要有非法樣本，本期整個選樣的 aggregates／sigma／能力／histogram 都標示不可用，仍可畫其他有效點。此時 raw／valid／invalid 計數保留，但 duplicate_count、used_count、observation_count 回 0，within 計數回 null；這不是表示來源沒有有效樣本，而是沒有完成可用的計算集合。去重失敗也會使計算不可用；若為有限數溢位則可能保留組數、但結果為 null，依 availability／reason 呈現。`invalid_samples` 最多 20 筆，是否截斷看 `invalid_samples_truncated`。

寬度不符但數值合法：主圖、overall、histogram、OOS 仍可有值；R／S 該點副圖值為 null + `WIDTH_MISMATCH`，σ_within 只使用去重後符合該圖 n 的完整子組；I-MR 使用符合單值條件的移動全距配對。沒有可用子組或 MR 配對時 σ_within 為 null + `SIGMA_NOT_ESTIMABLE`，不是零變異。

`availability.cpk` 同時涵蓋 cpu／cpl，`availability.ppk` 同時涵蓋 ppu／ppl。只有單邊規格時，只使用有規格一側對應的能力值；不把另一側相容數字當成有設定規格。Cp／Ca／Pp 需要雙邊規格。

常見可用性原因：

| reason | 顯示含意 |
|---|---|
| `NO_VALID_DATA` | 沒有有效可計算資料 |
| `INVALID_SAMPLE_DATA` | 選樣中有非法量測 |
| `SIGMA_NOT_ESTIMABLE` | 沒有足夠、符合條件的 within／overall 估計資料 |
| `ZERO_VARIATION` | 變異為 0，能力不可據此判讀 |
| `SPEC_NOT_CONFIGURED` | 未設定規格 |
| `SPEC_ONE_SIDED` | 單邊規格；Cp／Pp 等雙邊指標不可用，Cpk／Ppk 仍可能可用 |
| `SPEC_INVALID` | 規格不合法，例如 LSL > USL |
| `SPEC_ZERO_WIDTH` | 上下規格相等 |
| `NON_FINITE_RESULT` | 計算結果超出可表示範圍 |
| `MISSING_DEDUP_KEY_VALUE` 等去重錯誤 | 保存的去重設定／資料不足以完成此計算 |
| `PRIMARY_LIMIT_MISSING` / `MANAGEMENT_LIMITS_INCOMPLETE` | 主圖正式管制線缺少／不完整 |
| `SECONDARY_LIMIT_MISSING` / `SECONDARY_LIMITS_INCOMPLETE` | 副圖正式管制線缺少／不完整 |
| `R_LIMITS_NOT_CONFIGURED` / `R_LIMITS_NOT_READY` | R 圖界限尚未設定／就緒 |
| `WIDTH_MISMATCH` / `CONTEXT_MISSING` | 副圖點位寬度不符／缺 MR 前一點 |

reason 為字串；未列出的原因也必須能保守顯示「目前無法提供」，保留碼供除錯，不讓整張卡 crash。

### 4.3 卡片狀態、OOS 與 freshness

直接使用後端 `status` 和有序 `reasons[]`，不要在前端重新跑 Nelson、門檻或狀態演算法。

| status | 建議標籤 |
|---|---|
| `critical` | 異常 |
| `warning` | 需注意 |
| `no_data` | 無有效資料 |
| `stale` | 資料逾期 |
| `healthy` | 正常監控狀態 |

本期 reasons 可含：`LATEST_OOS`、`LATEST_NELSON_1`、`LATEST_NELSON_OTHER`、`LATEST_ALARM_LIMIT`、`INVALID_SAMPLE_DATA`、`NO_VALID_DATA`、`STALE_MEASUREMENTS`、`INSUFFICIENT_SUBGROUPS`、`CAPABILITY_UNAVAILABLE`、`CPK_BELOW_TARGET`、`CPK_POLICY_INVALID`、`CPK_POLICY_AMBIGUOUS`、`CPK_POLICY_MISSING`、`INTERVAL_NOT_CONFIGURED`。`OPEN_CRITICAL_CASE`、`OPEN_WARNING_CASE`、`REASSESSMENT_PENDING` 本期不產生。

狀態不是所有原因的平面排序：最新 OOS／Nelson 1 優先 critical；其他最新警報／非法資料優先 warning；之後才是 no_data、stale，其他注意事項為 warning。以回傳結果為準；同一張 critical 卡仍可能同時 freshness=stale。

`latest_point.oos` 是最新有效樣本的**個別量測**相對目前規格的結果，嚴格大於 USL 或小於 LSL 才超規；等於不算。單邊規格只判已設定的一邊。OOS 不等於超出管制線、不等於 alarm_limit，也不會在本期自動產生警報或案件。`signals_24h.oos_samples` 因此仍為 null。

`freshness.state` 為 fresh／stale／no_data／not_configured。前端使用其 state、reason、interval_reason、last_observed_at 與 threshold_minutes 顯示，不自行解析 sampling frequency。沒有可判讀間隔時不可猜測是「每天」或替客戶補設定。

Cpk 政策由既有設定提供，`capability_policy.status` 為 ready／missing／ambiguous／invalid。缺少、重複或非法設定時，不自行補 1.33；ready 的 target 即使為 0 或負值也依回應顯示。沒有可解析的抽樣間隔時，freshness 會提供原因；前端不自行修正設定。間隔可判讀時，threshold_minutes 為 max(2 × interval_minutes, interval_minutes + 5)，超過才為 stale；畫面仍直接使用回傳 state。

`healthy` 不是產品放行／製程能力認證；仍須尊重 qualification 與數據充分性標籤。

## 5. 篩選、選圖與畫面資料一致性

1. 從既有 CCM 列表完整分頁取得可讀計畫、station、part_number。站別／料號為 CCM 的文字，沒有 station_id／product_id 可用。
2. 變更 scope filter：重設列表 offset，清除該 scope 的 stream version，更新 query key；舊 scope 回應不得覆蓋新畫面。
3. 同 scope 的 summary、cards/count 不從「目前已載入卡片」自行加總。圖牆與矩陣共用同一份後端卡片資料。
4. 使用者選擇要顯示的目標，可送 chart_setting_id 等 ID 篩選（每欄上限 100），或在已取得集合內做呈現選擇；請明確區分「統計範圍」與「隱藏某種圖表」。只隱藏副圖不應改 KPI。
5. 使用者選擇主圖／副圖／histogram、欄數、TV 模式屬前端呈現狀態。本期不提供跨裝置版型保存 API，不能承諾這種同步能力。
6. 每個 HTTP 請求各自是一致的讀取，不保證數支請求跨請求共享同一 snapshot。summary/cards/count 的集合版本不同時，表示資料或時間衍生狀態在請求間改變；可標示更新中、在下一輪重查，不能無限重試直到版本相同。
7. 卡片某圖不可用與整支 HTTP 失敗分開。單一卡片統計不可用不應令全部卡片變成 error；某支請求失敗也不應偽造其他區塊為空資料。

## 6. 10 秒刷新契約

目標是啟用後約每 10 秒檢查一次更新，必要時重查畫面。10 秒是輪詢間隔；初次讀取、計算、網路或退避可能更久，UI 應有 loading、最後成功時間與更新失敗狀態。

### 6.1 建議流程

1. 初次進頁面／改篩選，讀 summary、當頁 cards、cards/count；警報區需要時再讀 alerts/count。首次請求顯示 loading。
2. 成功後保存目前 scope 的集合版本。啟用自動更新時，每約 10 秒呼叫一次同 scope 的 stream：

   ```http
   GET /private/ccm/quantitative/monitoring/stream?ccm_id=mock-ccm-001&since_version=<last-collection-version>
   ```

3. `requires_refresh=false`：保留資料。stream.as_of 代表這次已檢查，可獨立顯示「最後檢查」；不要改稱圖表已重新讀取。
4. `requires_refresh=true`：刷新需要的 summary、cards、cards/count 及可見警報列表／count。不要只刷新 cards 而留下舊 KPI。
5. 完成必要更新後才推進已呈現版本。某區塊刷新失敗時，保留上次成功資料與版本／過期提示，確保下輪仍會重試失敗區塊；不能因先記住新 stream 版本而永久跳過。
6. series／警報明細有各自版本。集合變動時刷新目前開啟且仍可讀的明細；獨立的警報期間、alert_type 等查詢另外保存其 key。若畫面需要自行刷新某個不同 scope 的明細，採有界輪詢，不讓兩種 timer 重疊。

stream 的 `changed` 與 `requires_refresh` 表示傳入的 since_version 與目前集合版本不同；省略 since_version 時會要求刷新。`as_of`、elapsed_minutes 改變不必然使版本改變；進入 stale 或 24 小時訊號視窗成員改變等語意變化會影響版本。集合版本也可能因相關 Entity 警報、名稱或樣本欄位變動而變化，即使目前這頁卡片看起來沒變；前端不自行縮減判斷條件。

### 6.2 避免重疊與錯誤擴散

- 同一畫面只允許一輪刷新在進行。前一輪未完成就跳過下一次 tick，不疊加 interval 請求。
- 關閉自動刷新、離開頁面、切篩選時取消請求或使其結果失效；不能只停止 timer 卻讓舊回應覆蓋新狀態。
- 內嵌的管制圖中心只刷新可見／啟用的查詢，不要把曾開過的每一頁都每 10 秒重抓。
- `from/to` 必須固定於使用者本次選定的查詢範圍；不要每 tick 重算「現在往前 24 小時」。要更新時間窗，由使用者明確重設或以受控操作整輪換範圍。
- 背景刷新失敗保留最後成功畫面，標明更新失敗和資料時間；初次就失敗才顯示完整載入錯誤。
- 手動刷新可重查目前必要資料，但仍與自動刷新共用互斥控制。
- 503 `MONITOR_BUSY` 可按 Retry-After 等待後重試；不使用 tight loop，不藉由拉長 timeout 掩蓋卡住的請求。
- stream 並非免費心跳，也不回資料差異；它不能取代需要更新時的正式查詢。

## 7. 篩選選項、分析與 Excel v2 API

本次畫面使用平台既有 API 取得篩選選項、執行分析及下載 Excel。本節完整列出這些介面的用途與請求參數，第 11 節提供對應型別和回應範例。它們的 query、日期及 DTO 依本節定義，與第 3 節監控 API 分別處理。

### 7.1 篩選選項與特性／圖設定

| 請求 | query | 回應 |
|---|---|---|
| `GET Q/` | offset=0、limit=10（1..100）、order=`desc`（預設）／`asc` | `QuantitativeCCMBasicInfo[]` |
| `GET Q/count` | 無 | `{num}` |
| `GET Q/{ccm_id}/entities` | 無 | `QuantitativeCCMEntityInfo[]`，含 chart_settings |

CCM 列表依 created_at 指定方向排序、id 作次序鍵。先取得 count，再完整分頁；不能從第一頁／目前卡片頁建全域站別選項。

Entity 回應的 `chart_settings[].id` 對應監控的 chart_setting_id。Entity 設定 DTO 同時包含統計欄位，**本次 Dashboard 數值以 monitoring 回應為準**；管制圖中心的選樣統計以 capability 為準，不以 Entity 設定回應的彙總數值覆蓋它們。

### 7.2 能力分析與樣本分頁

```text
GET E/samples/capability
GET E/samples/capability/count
```

| 參數 | capability | capability/count |
|---|---|---|
| `start_date`、`end_date` | 可省略，YYYY-MM-DD，包含迄日整天 | 相同 |
| `category_filters` | JSON object 字串，例如 `{"line":"A","shift":"morning"}` | 相同 |
| `dedup_keys` | JSON string array；不傳沿用計畫設定，`[]` 關閉去重 | 不接受為本次 count 條件 |
| `offset`、`limit`、`order` | offset 0、limit 10（1..100）、order desc／asc（預設 desc） | 不需要 |
| `merge_duplicates` | 已棄用相容參數，新串接不送 | 不需要 |

日期為既有來源的日曆日期，沒有 offset，且 end_date 包含迄日；監控為有 offset 的 `[from,to)`。兩者填同一個文字日期，不代表樣本集合必然相同。前端需要明確顯示分析期間；不能偷偷轉換然後承諾數值一致。相同實際選樣、去重與 ChartSetting 才可比較。

capability 回應為：

```text
{
  capability: CapabilityIndicesInfo,  // 完整選樣的能力統計
  samples: QuantitativeCCMEntitySampleInfo[]  // 原始樣本的當頁
}
```

count 為篩選後**原始 Sample 列數**，用於 samples 分頁；它不是去重後 total_samples_count。翻頁不應改變 capability。

`capability.chart_limits` 同時包含多個圖設定與主副圖；使用 chart_setting_id + entity_name 定位。`entity_name="x_bar"` 的 ucl/lcl 為規格，其 cp/cpk 等作主能力呈現；不可拿第一列或 R 圖的 ucl 當產品規格。

每列有 `sigma_within`、`within_used_count`、`within_excluded_count`。σ_within 無法估計時可為 null。非法樣本的 `samples` 陣列保留位置並填 null，另提供 raw_samples、invalid_measurement_positions、measurements_valid。

### 7.3 推薦規格試算

```text
GET E/samples/capability/recommended-limits
```

接受上述 start_date/end_date/category_filters/dedup_keys，另有：

| 參數 | 值 |
|---|---|
| `target_index` | cp／cpk／pp／ppk；預設 cpk |
| `target_value` | number，0.5..3.0；預設 1.33 |

回應 `RecommendedLimitsResponse`，對各圖設定提供 `recommendations[]`。這裡的 `recommended_ucl/lcl/cl` 是**推薦規格上下限／中心值**，不是 official 管制線或核准 baseline；此 GET 不保存或套用設定。本期新 Dashboard 不提供「採用即完成核准」流程。

無法估計某張圖的 σ_within 時，Cp/Cpk 目標下，該列 sigma_within 和推薦三值為 null；**其他圖仍可正常回傳，整支可回 200**。前端應逐列判斷，不能因一列 null 全部隱藏。Pp/Ppk 使用 overall，σ_within=null 不必然使其推薦失效。

沒有符合樣本、零變異、去重／查詢條件不成立等可回 400；仍須處理既有分析 API 的其他 4xx／5xx，不假定所有非法量測都會轉成同一 400 錯誤。預設 target_value=1.33 只屬於這個試算表單，不能當成 Dashboard 缺失的 Cpk 政策。

### 7.4 Excel 匯出：只用 v2

```text
GET Q/{ccm_id}/export/v2
GET E/export/v2
```

可選 query：`start_date`、`end_date`、`category_filters`、`dedup_keys`，語意與既有分析一致。沒有 card 三 ID 的 chart_setting_id 選擇參數，也沒有 offset／limit；匯出完整選樣，不是畫面當頁。多 ChartSetting 的 Excel 版面沿既有 v2 選圖規則，不能承諾任意卡片都以指定圖設定單獨匯出。

成功是 XLSX 二進位：

```http
Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
Content-Disposition: attachment; ...
```

前端使用 `responseType: 'blob'`，下載完成後釋放 object URL。只有成功時建立下載；錯誤可能是 Blob 包裝的 JSON，需要解析再顯示訊息。沒有資料、非法樣本或界限未就緒等 400 不能當作 Excel 檔存下來。

CORS 契約開放兩個 X-SPC header 與 Retry-After；**未保證跨來源可讀 Content-Disposition**。檔名 header 讀不到時用安全預設檔名，例如 `spc-dashboard.xlsx`；不要回退舊 `/export`。

Excel mock 需回有效的小型 XLSX Blob 才能測試開檔；JSON 成功回應不等於匯出成功。第 11.6 節附可解碼為有效 XLSX 的小型 fixture。

## 8. 錯誤與 UI 處理

監控業務錯誤的 HTTP body 格式如下：

```json
{
  "detail": "FILTER_NOT_SUPPORTED: 本期不支援此查詢條件",
  "is_user_message": true
}
```

**沒有獨立的頂層 `code` 欄位。** 需要辨識碼時，從 detail 字串冒號前取得；不要依整段中文文案判斷。HTTP／Pydantic 與既有 API 的錯誤格式未必都有 is_user_message。

| HTTP | code／情況 | 前端行為 |
|---|---|---|
| 401／403 | 既有認證／授權拒絕 | 沿用平台處理；不能當成空資料，也不可持續用舊權限資料刷新 |
| 404 | `RESOURCE_NOT_FOUND` | 資源不存在或不可讀；關閉失效明細／提示重新選擇；不猜是何種原因 |
| 422 | `FILTER_NOT_SUPPORTED` | 修正送出的參數，不自動重試 |
| 422 | `FILTER_SCOPE_CONFLICT` | 清除矛盾的父子選擇後重查 |
| 422 | `INVALID_TIME_FILTER` | 修正時區／範圍 |
| 422 | `INVALID_FILTER_VALUE` | 空值、重複單值、超量或其他非法值 |
| 422 | Pydantic validation array | 讀 detail[] 的 loc/msg，或顯示參數驗證失敗 |
| 503 | `MONITOR_BUSY` | 保留資料；依 `Retry-After: 10` 有界退避。此 header 可跨來源讀取，但若 helper 未保留錯誤 header，以 10 秒作 fallback |
| 503 | `QUERY_TIMEOUT` | 顯示查詢逾時／保留舊資料，允許稍後重試 |
| 400 | 既有分析／推薦／v2 匯出資料條件不成立 | 顯示該次操作訊息，不把它當成功／空集合 |
| 網路／5xx／閘道逾時 | 服務或連線錯誤 | 首次顯示錯誤；背景更新保留舊資料並標記失敗 |

Pydantic 422 範例：

```json
{
  "detail": [
    {
      "type": "less_than_equal",
      "loc": ["query", "limit"],
      "msg": "Input should be less than or equal to 100",
      "input": "101",
      "ctx": { "le": 100 }
    }
  ]
}
```

500／502／504 也可能是純文字或 HTML，沒有版本 header、沒有 detail JSON；網路錯誤則可能完全沒有 HTTP response。helper 的 silentFail 是前端包裝行為，不是後端的成功 body。解析錯誤失敗時顯示通用訊息，不把原始 HTML 當安全文案渲染。

以上錯誤都應在 mock 涵蓋；不要讓共用 error handler 假定 detail 永遠是字串。對於 401／403，依平台身份變更流程移除失去權限的查詢快取；「保留舊資料」只適用於暫時性刷新失敗。


### 8.1 可直接交給 mock handler 的 HTTP 錯誤資料

下列 status／headers／body 是 **mock handler 的輸入包裝**，不是 API 額外加的 envelope。對外 response 只回 body、設定對應 status 與 headers。401／403 沿平台既有認證 fixture；網路斷線與純文字閘道錯誤使用 mock 工具的對應能力模擬。

```javascript
const monitoringErrorFixtures = {
  notFound: { status: 404, headers: {}, body: {
    detail: 'RESOURCE_NOT_FOUND: 找不到指定資源，或您沒有讀取權限', is_user_message: true
  }},
  unsupportedFilter: { status: 422, headers: {}, body: {
    detail: 'FILTER_NOT_SUPPORTED: 本期不支援此查詢條件', is_user_message: true
  }},
  conflictingScope: { status: 422, headers: {}, body: {
    detail: 'FILTER_SCOPE_CONFLICT: 指定的計畫、特性或圖設定彼此不屬於同一父鏈', is_user_message: true
  }},
  invalidTime: { status: 422, headers: {}, body: {
    detail: 'INVALID_TIME_FILTER: 時間條件必須是帶時區偏移的 ISO 8601，且 from 早於 to', is_user_message: true
  }},
  invalidFilter: { status: 422, headers: {}, body: {
    detail: 'INVALID_FILTER_VALUE: 查詢條件值不合法', is_user_message: true
  }},
  validation: { status: 422, headers: {}, body: {
    detail: [{type: 'less_than_equal', loc: ['query', 'limit'],
      msg: 'Input should be less than or equal to 100', input: '101', ctx: {le: 100}}]
  }},
  busy: { status: 503, headers: {'Retry-After': '10'}, body: {
    detail: 'MONITOR_BUSY: 監控計算忙碌中，請稍後再試', is_user_message: true
  }},
  queryTimeout: { status: 503, headers: {}, body: {
    detail: 'QUERY_TIMEOUT: 監控查詢逾時，請稍後再試', is_user_message: true
  }}
};
```

## 9. 可直接使用的監控 Mock 資料

### 9.1 使用方式

下方 JavaScript 是**回應 fixture 組裝器**，請整段複製至前端 mock 模組。完整模板 `CARD_TEMPLATE`、`SUMMARY_TEMPLATE`、警報資料、各情境資料及組裝函式均包含在同一段程式碼內，無須載入其他 fixture 檔案。`cardPatch`、`summaryPatch` 是各情境對本段模板的覆寫值，用於組成完整回應。

這段程式碼不攔截請求、不提供認證、不實作任意篩選查詢，也不依賴特定 MSW 版本。前端需建立 handler，依下方對照表回傳指定 body 與 header；不得把整包 fixture 當成 API 的 body。

各 scenario 互斥，每組代表相同 mock CCM 下的一張卡；只有 multiChartFixture 明確組合兩張卡。基本 scope 為 `ccm_id=mock-ccm-001`。所有時間固定，前端顯示以回傳 as_of 為準；執行 fixture 的當下時間不應讓這些情境自行變色。

| scenario | 預期畫面 |
|---|---|
| `critical`（預設） | X̄-R，31 組、155 量測；最新點有 Nelson 1，存在警報與明細，規格內仍可能 critical |
| `healthy` | X̄-R，30 組，能力、freshness、政策可用，無警報 |
| `insufficient` | 8 組，資料不足且未設定 Cpk 政策，warning |
| `no_data` | 卡片存在但沒有樣本；no_data，圖表空、能力 null、無法解析間隔 |
| `stale` | 能力可用但觀測時間逾期；stale |
| `invalid` | 一筆含非法字串，warning；有效趨勢仍可畫，能力／histogram 不可用；all 模式看得到非法點 |
| `latest_oos` | 最新點超目前規格，critical，但 alerts 為空；不可假造一筆 OOS 警報 |
| `imr` | I-MR 圖型；首筆 MR 無前一點，series 跨頁仍保留正確 MR |
| `xbar_s` | X̄-S 圖型；n=12，主圖與 S 副圖 |
| `zero_variation` | 30 組常數；histogram 單箱、能力 ZERO_VARIATION，warning；不能把相容 0 值判成合格 |
| `one_sided` | 只有 USL，Cpk／Ppk 可用而 Cp／Ca／Pp 不可用，healthy |
| `negative_cpk` | Cpk 是負數，仍須顯示；最新點也超規，critical |
| `width_mismatch` | 10 組寬度不符；主圖／histogram 保留，對應副圖值 null，within 只用其餘 20 組 |
| `no_complete` | X̄-S n=12，但全部 30 組寬度 5；within 不可估計，Pp／Ppk 仍可用，warning |
| `policy_missing` | 30 組資料但沒有 Cpk 政策，warning；不補 1.33 |
| `policy_ambiguous` | 多筆 Cpk 政策無法選擇，warning |
| `r_unconfigured` | R 正式界限未就緒，但資料與能力可用；卡片 healthy、R 界限 unavailable |
| `spec_missing` | 沒有規格，能力 unavailable／warning；explore 管制線仍可試算 |
| `spec_invalid` | LSL > USL，OOS 不能判定、能力 unavailable／warning；不把每點判成超規 |
| `deduplicated` | 原始 31 組、去重後 30 組；trend 保留原始有效點，能力／histogram 依 30 組 |
| `date_empty` | 日期窗沒有樣本，卡片 no_data；完整歷史的 latest_point 與 freshness 仍存在 |
| `single_imr` | 一筆 I 值，沒有 MR 配對；within／overall 不可估計，warning |
| `nelson_other` | 最新樣本有 Nelson 3 警報，warning；可查警報列表與明細 |
| `alarm_limit` | 最新樣本有 alarm_limit，warning；rule／rule_number 為 null |
| `multi_r` / `multi_s` | 同一 Entity 的 R／S 卡片，各自有規格與狀態；搭配下方 multiChartFixture 使用 |

`multiChartFixture()` 提供同一 Entity 的兩張卡：mock-chart-001-r 為 healthy、mock-chart-001-s 為 critical，summary targets=2、entities=1、sample_count=31。可用它測試三 ID key、能力／圖表不互相覆蓋，以及同 Entity 不重複加總樣本。

`emptyScopeFixture(...)` 提供合法文字篩選零結果，沒有卡片；`no_data` 則有卡片但沒有樣本。`configurationIncompleteFixture()` 是可讀 Entity 缺少圖設定的另一情境：cards 為空，但 `summary.counts.configuration_incomplete_entities` 為 1。

固定資料時間為 2026-10-08T02:00:00Z。date_empty 的選樣條件已放在 summary.filters，mock handler 應搭配該條件；其他 scenario 預設不限制日期。請勿混搭不同 scenario 的 summary、cards、series 與警報。

| HTTP response | fixture 取法 |
|---|---|
| summary | `fixture.summary` + `fixture.headers` |
| cards 第一頁 | `fixture.cards` + `fixture.headers`；mock 分頁時再依 offset/limit slice |
| cards/count | `fixture.cardsCount` + `fixture.headers`，不可回當頁長度 |
| series | `seriesFixture(fixture, options)`；header 的版本使用回傳 body.source_version，多卡時 options.chartSettingId 指定卡片 |
| stream | `streamFixture(fixture, sinceVersion)`；使用集合 header |
| alerts 第一頁 | `fixture.alerts` + `fixture.alertHeaders`；分頁後列表長度可與 count 不同 |
| alerts/count | `fixture.alertsCount` + `fixture.alertHeaders` |
| alerts/{alert_id} | 有存在的匹配 ID 才回 `fixture.alertDetail` + `fixture.alertDetailHeaders`；否則 404，不能回 200 null |

Mock handler 還需要遵守第 3 節白名單、篩選、日期與分頁規則；這段固定 scenario 不代表其他任意 query 都應返回同一資料。可先用預設 scope 建立畫面，再補第 12 節的篩選／錯誤驗收情境。API 的 request/response 契約已在前文完整列出。fixture 中的 allPoints、exploreControl、byChart 等是 mock 內部資料，不得整包返回。

`seriesFixture` 的 options 是 JavaScript helper 參數：offset、limit、pointValidity、purpose、chartSettingId；HTTP query 名稱仍是 point_validity、chart_setting_id。helper 不計算統計公式，只組合預先給定的樣本與結果。

警報查詢若指定合法 chart_setting_id，應回空列表／count 0，不能把 fixture.alerts 原樣送回；未知或不可讀的 ID 依第 8 節回 404。多卡分頁請 slice 已排序 cards，count 保留完整匹配總數。

fixture 刻意保留三層不同版本：集合、卡片、series。mock token 為可讀示範字串，正式版來源 token 不可自行解析。不同 scenario 切換可用來驗證 stream 從不變到需重查。

```javascript
// 虛構資料。只供 mock：正式畫面不得用這段推導統計或狀態。
// 每個 scenario 是互斥的完整資料集；請勿把各 scenario 的 summary 相加。
const clone = value => JSON.parse(JSON.stringify(value));
function mergeFixture(base, patch) {
  if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return clone(patch);
  const out = clone(base ?? {});
  for (const [key, value] of Object.entries(patch)) out[key] = mergeFixture(out[key], value);
  return out;
}
const CARD_TEMPLATE = {
  "ccm_id": "mock-ccm-001",
  "entity_id": "mock-entity-001",
  "chart_setting_id": "mock-chart-001",
  "chart_type": "x_bar_r",
  "subgroup_size": 5,
  "ccm_name": "尺寸管制計畫",
  "characteristic_name": "長度",
  "measurement_unit": "mm",
  "station": "加工站 A",
  "part_number": "PART-DEMO-01",
  "plan_fields_source": "ccm",
  "refs": {
    "product_id": null,
    "station_id": null,
    "unit_id": null
  },
  "workflow_state": null,
  "status": "critical",
  "reasons": [
    {
      "code": "LATEST_NELSON_1",
      "message": "最新有效樣本有 Nelson 規則 1 警報",
      "scope": "entity",
      "sample_id": "mock-sample-001-030",
      "alert_ids": [
        "mock-alert-001"
      ]
    }
  ],
  "as_of": "2026-10-08T02:00:00Z",
  "source_version": "b1071c559cfd91421c5fa0e3cebef94169f203329786c4e6ee066aa934300284",
  "data_version": null,
  "configuration_hash": "eb6b9fbe88524eaa3b065ab1c994b63bfdeb24cc4a6aed242a9f8a43f681471f",
  "statistics": {
    "purpose": "official",
    "selection": {
      "from": null,
      "to": null,
      "time_basis": "created_at",
      "scope": "full_history",
      "dedup_keys": null,
      "dedup_source": "ccm.dedup_keys"
    },
    "counts": {
      "raw_count": 31,
      "valid_count": 31,
      "invalid_count": 0,
      "width_mismatch_count": 0,
      "duplicate_count": 0,
      "used_count": 31,
      "observation_count": 155,
      "within_used_count": 31,
      "within_excluded_count": 0,
      "void_count": null
    },
    "aggregates": {
      "mean": 5.1480174193548365,
      "subgroup_mean_avg": 5.148017419354838,
      "std_dev_overall": 0.9508320954067729,
      "range_avg": 1.085874193548387,
      "std_dev_avg": 0.4441411799719896,
      "mr_avg": 0.0,
      "min": 3.5821,
      "max": 9.9
    },
    "sigma_within": 0.46684187168890245,
    "sigma_overall": 0.9508320954067729,
    "capability": {
      "cp": 3.570088219887252,
      "ca": 0.029603483870967295,
      "cpu": 3.4644011708518896,
      "cpl": 3.6757752689226146,
      "cpk": 3.4644011708518896,
      "pp": 1.7528506607190772,
      "ppu": 1.7009601744562657,
      "ppl": 1.8047411469818888,
      "ppk": 1.7009601744562657
    },
    "availability": {
      "cp": {
        "available": true,
        "reason": null
      },
      "ca": {
        "available": true,
        "reason": null
      },
      "cpk": {
        "available": true,
        "reason": null
      },
      "pp": {
        "available": true,
        "reason": null
      },
      "ppk": {
        "available": true,
        "reason": null
      }
    },
    "capability_policy": {
      "target": 1.33,
      "source": "alert_setting",
      "alert_setting_id": "mock-policy-001",
      "status": "ready",
      "policy_hash": "f2e63dd8519de4507498defef65b2d1cd64f7808ec15b12690cc848befcb08c8"
    },
    "sufficiency": "preliminary",
    "qualification": "not_validated",
    "distribution_assumption": "normal_unvalidated",
    "invalid_samples": [],
    "invalid_samples_truncated": false,
    "method_version": "spc-monitor-v2"
  },
  "limits": {
    "spec": {
      "lsl": 0,
      "usl": 10,
      "target": 5,
      "status": "two_sided",
      "source": "stored_spec",
      "reason": null,
      "limit_id": "mock-limit-001-primary"
    },
    "control": {
      "primary": {
        "chart": "xbar",
        "lower": 1.0,
        "center": 5.0,
        "upper": 9.0,
        "available": true,
        "source": "stored_management",
        "reason": null,
        "method_version": null,
        "range": null,
        "excluded_width_mismatch": null
      },
      "secondary": {
        "chart": "r",
        "lower": 0.0,
        "center": 1.0,
        "upper": 2.5,
        "available": true,
        "source": "stored_secondary",
        "reason": null,
        "method_version": null,
        "range": {
          "source_mode": "external",
          "status": "ready",
          "calculated_at": null,
          "used_sample_count": null,
          "invalid_sample_count": null,
          "duplicate_sample_count": null
        },
        "excluded_width_mismatch": null
      }
    },
    "alarm": {
      "primary": {
        "lower": null,
        "upper": null
      },
      "secondary": {
        "lower": null,
        "upper": null
      },
      "source": "stored_alarm"
    },
    "baseline": null,
    "baseline_segments": []
  },
  "freshness": {
    "state": "fresh",
    "scope": "full_history",
    "reason": null,
    "interval_reason": null,
    "last_observed_at": "2026-10-08T01:59:00Z",
    "last_sample_id": "mock-sample-001-030",
    "last_sample_idx": 30,
    "time_source": "created_at",
    "created_at": "2026-10-08T01:59:00Z",
    "measured_at": null,
    "received_at": null,
    "interval_minutes": 5,
    "threshold_minutes": 10,
    "elapsed_minutes": 1.0,
    "interval_source": "sampling_setting.frequency"
  },
  "latest_point": {
    "scope": "full_history",
    "sample_id": "mock-sample-001-030",
    "idx": 30,
    "created_at": "2026-10-08T01:59:00Z",
    "updated_at": "2026-10-08T01:59:00Z",
    "observed_at": "2026-10-08T01:59:00Z",
    "time_source": "created_at",
    "raw_samples": "9.6000,9.8000,9.7000,9.9000,9.5000",
    "values": [
      9.6,
      9.8,
      9.7,
      9.9,
      9.5
    ],
    "primary_value": 9.7,
    "oos": {
      "state": "within_spec",
      "reason": null,
      "positions": [],
      "spec": {
        "lsl": 0,
        "usl": 10,
        "status": "two_sided"
      },
      "spec_source": "current_spec",
      "configuration_hash": "eb6b9fbe88524eaa3b065ab1c994b63bfdeb24cc4a6aed242a9f8a43f681471f",
      "evaluated_at": "2026-10-08T02:00:00Z"
    },
    "alerts": [
      {
        "alert_id": "mock-alert-001",
        "alert_type": "nelson_rule",
        "rule": 1,
        "rule_number": 1,
        "signal_class": "nelson_1",
        "entity_name": null,
        "direction": null,
        "actual_value": null,
        "limit_value": null,
        "created_at": "2026-10-08T01:59:00Z",
        "sample_updated_after_alert": false
      }
    ],
    "alert_scope": "entity"
  },
  "trend": {
    "window": "latest_valid_subgroups",
    "size": 24,
    "total": 31,
    "points": []
  },
  "histogram": {
    "available": true,
    "reason": null,
    "method_version": "hist-equal-width-v1",
    "bin_rule": "min(12,max(3,ceil(log2(N)+1)))",
    "total_values": 155,
    "invalid_count": 0,
    "bins": [
      {
        "lower": 3.5821,
        "upper": 4.284088888888889,
        "count": 10
      },
      {
        "lower": 4.284088888888889,
        "upper": 4.986077777777778,
        "count": 63
      },
      {
        "lower": 4.986077777777778,
        "upper": 5.688066666666667,
        "count": 69
      },
      {
        "lower": 5.688066666666667,
        "upper": 6.390055555555556,
        "count": 8
      },
      {
        "lower": 6.390055555555556,
        "upper": 7.092044444444444,
        "count": 0
      },
      {
        "lower": 7.092044444444444,
        "upper": 7.794033333333333,
        "count": 0
      },
      {
        "lower": 7.794033333333333,
        "upper": 8.496022222222223,
        "count": 0
      },
      {
        "lower": 8.496022222222223,
        "upper": 9.19801111111111,
        "count": 0
      },
      {
        "lower": 9.19801111111111,
        "upper": 9.9,
        "count": 5
      }
    ],
    "min": 3.5821,
    "max": 9.9,
    "mean": 5.1480174193548365,
    "std_dev": 0.9508320954067729,
    "zero_variation": false,
    "spec": {
      "lsl": 0,
      "usl": 10
    },
    "sigma_within": 0.46684187168890245,
    "sigma_overall": 0.9508320954067729
  },
  "signals_24h": {
    "window": {
      "from": "2026-10-07T02:00:00Z",
      "to": "2026-10-08T02:00:00Z"
    },
    "time_basis": "created_at",
    "alert_scope": "entity",
    "ooc_samples": 1,
    "nelson_other_samples": 0,
    "alarm_limit_samples": 0,
    "oos_samples": null,
    "lot_count": null,
    "unmapped_samples": null,
    "unavailable": {
      "oos_samples": "FEATURE_NOT_ENABLED",
      "lot_count": "FEATURE_NOT_ENABLED",
      "unmapped_samples": "FEATURE_NOT_ENABLED"
    },
    "alerts": null
  },
  "open_case_count": null,
  "baseline": null,
  "allowed_actions": [],
  "unavailable": {
    "workflow_state": "FEATURE_NOT_ENABLED",
    "open_case_count": "FEATURE_NOT_ENABLED",
    "baseline": "FEATURE_NOT_ENABLED",
    "data_version": "FEATURE_NOT_ENABLED",
    "refs": "SOURCE_NOT_RECORDED"
  }
};
const SUMMARY_TEMPLATE = {
  "as_of": "2026-10-08T02:00:00Z",
  "source_version": "5546969b1404a616defbc6adf778449d192d110e6ad56cbf0f227552e3d574ee",
  "scope": {
    "tenant_id": "mock-tenant-001",
    "read_all_departments": true,
    "department_id": null
  },
  "filters": {
    "ccm_id": [
      "mock-ccm-001"
    ],
    "entity_id": [],
    "chart_setting_id": [],
    "station": [],
    "part_number": [],
    "status": [],
    "from": null,
    "to": null
  },
  "time_context": {
    "source_timezone": "UTC",
    "observed_at_source": "created_at",
    "measured_at": "SOURCE_NOT_RECORDED",
    "received_at": "SOURCE_NOT_RECORDED",
    "response_timezone": "UTC"
  },
  "counts": {
    "targets": 1,
    "entities": 1,
    "ccms": 1,
    "configuration_incomplete_entities": 0
  },
  "status_counts": {
    "critical": 1,
    "warning": 0,
    "no_data": 0,
    "stale": 0,
    "healthy": 0
  },
  "sufficiency_counts": {
    "no_data": 0,
    "insufficient": 0,
    "preliminary": 1
  },
  "freshness_counts": {
    "fresh": 1,
    "stale": 0,
    "no_data": 0,
    "not_configured": 0
  },
  "capability_risk": {
    "below_target": 0,
    "unavailable": 0,
    "insufficient": 0,
    "policy_missing": 0,
    "policy_invalid": 0,
    "policy_ambiguous": 0
  },
  "signals_24h": {
    "window": {
      "from": "2026-10-07T02:00:00Z",
      "to": "2026-10-08T02:00:00Z"
    },
    "time_basis": "created_at",
    "alert_scope": "entity",
    "ooc_samples": 1,
    "nelson_other_samples": 0,
    "alarm_limit_samples": 0,
    "oos_samples": null,
    "lot_count": null,
    "unmapped_samples": null,
    "unavailable": {
      "oos_samples": "FEATURE_NOT_ENABLED",
      "lot_count": "FEATURE_NOT_ENABLED",
      "unmapped_samples": "FEATURE_NOT_ENABLED"
    },
    "alerts": {
      "nelson_1": 1,
      "nelson_other": 0,
      "alarm_limit": 0
    }
  },
  "sample_count": 31,
  "open_case_count": null,
  "unavailable": {
    "open_case_count": "FEATURE_NOT_ENABLED",
    "oos_samples_24h": "FEATURE_NOT_ENABLED",
    "lot_count_24h": "FEATURE_NOT_ENABLED",
    "unmapped_samples_24h": "FEATURE_NOT_ENABLED",
    "active_workflows": "FEATURE_NOT_ENABLED",
    "quality_event_count": "FEATURE_NOT_ENABLED",
    "report_count": "FEATURE_NOT_ENABLED",
    "void_sample_count": "FEATURE_NOT_ENABLED"
  }
};
const ALERT = {
  "alert_id": "mock-alert-001",
  "alert_type": "nelson_rule",
  "rule": 1,
  "rule_number": 1,
  "entity_name": null,
  "direction": null,
  "actual_value": null,
  "limit_value": null,
  "description": "示範既有警報紀錄",
  "created_at": "2026-10-08T01:59:00Z",
  "signal_class": "nelson_1",
  "severity": "critical",
  "ccm_id": "mock-ccm-001",
  "entity_id": "mock-entity-001",
  "chart_setting_id": null,
  "alert_scope": "entity",
  "sample_id": "mock-sample-001-030",
  "sample": {
    "idx": 30,
    "created_at": "2026-10-08T01:59:00Z",
    "updated_at": "2026-10-08T01:59:00Z",
    "updated_after_alert": false
  },
  "ccm_name": "尺寸管制計畫",
  "characteristic_name": "長度",
  "station": "加工站 A",
  "part_number": "PART-DEMO-01",
  "evidence": null,
  "case": null,
  "allowed_actions": [],
  "unavailable": {
    "chart_setting_id": "SOURCE_NOT_RECORDED",
    "evidence": "SOURCE_NOT_RECORDED",
    "case": "FEATURE_NOT_ENABLED"
  }
};
const ALERT_DETAIL = {
  "alert_id": "mock-alert-001",
  "alert_type": "nelson_rule",
  "rule": 1,
  "rule_number": 1,
  "entity_name": null,
  "direction": null,
  "actual_value": null,
  "limit_value": null,
  "description": "示範既有警報紀錄",
  "created_at": "2026-10-08T01:59:00Z",
  "signal_class": "nelson_1",
  "severity": "critical",
  "ccm_id": "mock-ccm-001",
  "entity_id": "mock-entity-001",
  "chart_setting_id": null,
  "alert_scope": "entity",
  "sample_id": "mock-sample-001-030",
  "sample": {
    "idx": 30,
    "created_at": "2026-10-08T01:59:00Z",
    "updated_at": "2026-10-08T01:59:00Z",
    "updated_after_alert": false
  },
  "ccm_name": "尺寸管制計畫",
  "characteristic_name": "長度",
  "station": "加工站 A",
  "part_number": "PART-DEMO-01",
  "evidence": null,
  "case": null,
  "allowed_actions": [],
  "unavailable": {
    "chart_setting_id": "SOURCE_NOT_RECORDED",
    "evidence": "SOURCE_NOT_RECORDED",
    "case": "FEATURE_NOT_ENABLED"
  },
  "current_sample": {
    "relation": "current_value_not_alert_time_snapshot",
    "sample_id": "mock-sample-001-030",
    "idx": 30,
    "raw_samples": "9.6000,9.8000,9.7000,9.9000,9.5000",
    "values": [
      9.6,
      9.8,
      9.7,
      9.9,
      9.5
    ],
    "invalid_measurement_positions": [],
    "measurements_valid": true,
    "operator_name": "示範操作員",
    "part_number": "PART-DEMO-01",
    "batch_number": "BATCH-DEMO-01",
    "category_information": {},
    "created_at": "2026-10-08T01:59:00Z",
    "updated_at": "2026-10-08T01:59:00Z"
  },
  "parents": {
    "ccm": {
      "id": "mock-ccm-001",
      "name": "尺寸管制計畫",
      "station": "加工站 A",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01"
    },
    "entity": {
      "id": "mock-entity-001",
      "characteristic_name": "長度",
      "measurement_unit": "mm"
    }
  }
};

// pointRows 每列依序為：
// [sample_id, idx, created_at, raw_samples, values, primary_value, secondary_value,
//  validity_reason, primary_reason, secondary_reason, alert_ids]
const SCENARIOS = {
  "critical": {
    cardPatch: {},
    summaryPatch: {},
    exploreControl: {"primary":{"chart":"xbar","lower":4.521683323451066,"center":5.148017419354838,"upper":5.77435151525861,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.085874193548387,"upper":2.296623919354839,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: {},
    alertDetailPatch: {},
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","9.6000,9.8000,9.7000,9.9000,9.5000",[9.6,9.8,9.7,9.9,9.5],9.7,0.40000000000000036,null,null,null,["mock-alert-001"]]
    ]
  },
  "healthy": {
    cardPatch: {"status":"healthy","reasons":[],"source_version":"e8226d1ed8f9cc20a8d2ccb4988f52c8efeacd578675c146eaa4ff7dbf3e2cf8","configuration_hash":"7f48b6374e482bff88e0a16b4d9bc2c86a7f156e40140968e851439c94bbf180","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"7f48b6374e482bff88e0a16b4d9bc2c86a7f156e40140968e851439c94bbf180"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"6b205f0c747194ae9eb561f154117a928b91bf145e8c6f30191c3ab6e9e4cd86","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "insufficient": {
    cardPatch: {"status":"warning","reasons":[{"code":"INSUFFICIENT_SUBGROUPS","message":"有效子組少於 25 組","scope":"target","sample_id":null,"alert_ids":[]},{"code":"CPK_POLICY_MISSING","message":"未設定 Cpk 門檻","scope":"entity","sample_id":null,"alert_ids":[]}],"source_version":"cd7cca8280bf9d376140b2fd4909bbce7ce3748c8fc25e15740c85a3e6a12744","configuration_hash":"a078838e92ff2459b24f52232f9b08cc4a07d48877a8ddc2bb70552f4a5b556b","statistics":{"counts":{"raw_count":8,"valid_count":8,"used_count":8,"observation_count":40,"within_used_count":8},"aggregates":{"mean":5.057007499999999,"subgroup_mean_avg":5.057007499999999,"std_dev_overall":0.41665290749846345,"range_avg":0.9601500000000003,"std_dev_avg":0.39533974227632834,"min":4.2471,"max":6.1946},"sigma_within":0.4127901977644025,"sigma_overall":0.41665290749846345,"capability":{"cp":4.037563575135828,"ca":0.011401499999999842,"cpu":3.9915292940339175,"cpl":4.083597856237739,"cpk":3.9915292940339175,"pp":4.000132092376706,"ppu":3.9545245863254737,"ppl":4.0457395984279385,"ppk":3.9545245863254737},"capability_policy":{"target":null,"source":null,"alert_setting_id":null,"status":"missing","policy_hash":"aca60715a7452cce4e6516615f1634ad4e9ca7076bff062ed01dd70f130a07e1"},"sufficiency":"insufficient"},"freshness":{"last_sample_id":"mock-sample-001-007","last_sample_idx":7},"latest_point":{"sample_id":"mock-sample-001-007","idx":7,"raw_samples":"5.1010,5.3334,4.4566,4.7992,4.7500","values":[5.101,5.3334,4.4566,4.7992,4.75],"primary_value":4.88804,"oos":{"configuration_hash":"a078838e92ff2459b24f52232f9b08cc4a07d48877a8ddc2bb70552f4a5b556b"},"alerts":[]},"trend":{"total":8},"histogram":{"total_values":40,"bins":[{"lower":4.2471,"upper":4.525314285714286,"count":6},{"lower":4.525314285714286,"upper":4.803528571428571,"count":4},{"lower":4.803528571428571,"upper":5.081742857142857,"count":10},{"lower":5.081742857142857,"upper":5.359957142857143,"count":12},{"lower":5.359957142857143,"upper":5.638171428571429,"count":5},{"lower":5.638171428571429,"upper":5.916385714285715,"count":2},{"lower":5.916385714285715,"upper":6.1946,"count":1}],"min":4.2471,"max":6.1946,"mean":5.057007499999999,"std_dev":0.41665290749846345,"sigma_within":0.4127901977644025,"sigma_overall":0.41665290749846345},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"c04e7184908bf44d2d76cfceeb43c184850ab599d6bad1b6158b9b111b4deca4","status_counts":{"critical":0,"warning":1},"sufficiency_counts":{"insufficient":1,"preliminary":0},"capability_risk":{"insufficient":1,"policy_missing":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":8},
    exploreControl: {"primary":{"chart":"xbar","lower":4.503191334411928,"center":5.057007499999999,"upper":5.610823665588071,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":0.9601500000000003,"upper":2.030717250000001,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-08T01:24:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-08T01:29:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-08T01:34:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-08T01:39:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-08T01:44:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-08T01:49:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T01:54:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T01:59:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]]
    ]
  },
  "no_data": {
    cardPatch: {"status":"no_data","reasons":[{"code":"NO_VALID_DATA","message":"統計範圍內沒有有效資料","scope":"target","sample_id":null,"alert_ids":[]},{"code":"INTERVAL_NOT_CONFIGURED","message":"無法從抽樣頻率判定量測間隔","scope":"entity","sample_id":null,"alert_ids":[]}],"source_version":"2f56d143c045524414080de37452f82b0c870390d1c4c05af189b778200f8ebb","configuration_hash":"3c6e7e3121e26f94a2383cbcdec6aaa5bb5a68eac802e0d90a0561d2444f2cf8","statistics":{"counts":{"raw_count":0,"valid_count":0,"used_count":0,"observation_count":0,"within_used_count":null,"within_excluded_count":null},"aggregates":null,"sigma_within":null,"sigma_overall":null,"capability":{"cp":null,"ca":null,"cpu":null,"cpl":null,"cpk":null,"pp":null,"ppu":null,"ppl":null,"ppk":null},"availability":{"cp":{"available":false,"reason":"NO_VALID_DATA"},"ca":{"available":false,"reason":"NO_VALID_DATA"},"cpk":{"available":false,"reason":"NO_VALID_DATA"},"pp":{"available":false,"reason":"NO_VALID_DATA"},"ppk":{"available":false,"reason":"NO_VALID_DATA"}},"sufficiency":"no_data"},"freshness":{"state":"no_data","reason":"NO_VALID_DATA","interval_reason":"FREQUENCY_UNPARSEABLE","last_observed_at":null,"last_sample_id":null,"last_sample_idx":null,"created_at":null,"interval_minutes":null,"threshold_minutes":null,"elapsed_minutes":null,"interval_source":null},"latest_point":null,"trend":{"total":0},"histogram":{"available":false,"reason":"NO_VALID_DATA","total_values":0,"bins":[],"min":null,"max":null,"mean":null,"std_dev":null,"sigma_within":null,"sigma_overall":null},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"fcb57fbb2949dafd91ef5ef6c03de8e92199f18665262a9abc3bcec804d9e012","status_counts":{"critical":0,"no_data":1},"sufficiency_counts":{"no_data":1,"preliminary":0},"freshness_counts":{"fresh":0,"no_data":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":0},
    exploreControl: {"primary":{"chart":"xbar","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"NO_VALID_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"NO_VALID_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [

    ]
  },
  "stale": {
    cardPatch: {"status":"stale","reasons":[{"code":"STALE_MEASUREMENTS","message":"最新量測已超過新鮮度門檻","scope":"full_history","sample_id":"mock-sample-001-029","alert_ids":[]}],"source_version":"773c1f78996c2ad56562ce60a25c7c144746152e95ff15ca21cae1299e9ee24e","configuration_hash":"829245b038ca39e5c40679022d476953efbfb26f6a51c4b40a63de632e6cf13c","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"freshness":{"state":"stale","reason":"STALE_MEASUREMENTS","last_observed_at":"2026-10-08T00:30:00Z","last_sample_id":"mock-sample-001-029","last_sample_idx":29,"created_at":"2026-10-08T00:30:00Z","elapsed_minutes":90.0},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"created_at":"2026-10-08T00:30:00Z","updated_at":"2026-10-08T00:30:00Z","observed_at":"2026-10-08T00:30:00Z","raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"829245b038ca39e5c40679022d476953efbfb26f6a51c4b40a63de632e6cf13c"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"9050191e5383a7896cd106984a87ab0c647ff7c4d0fdb850802199c7b89da2e8","status_counts":{"critical":0,"stale":1},"freshness_counts":{"fresh":0,"stale":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T22:05:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T22:10:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T22:15:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T22:20:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T22:25:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T22:30:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T22:35:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-07T22:40:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-07T22:45:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-07T22:50:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-07T22:55:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-07T23:00:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-07T23:05:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-07T23:10:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-07T23:15:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-07T23:20:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-07T23:25:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-07T23:30:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-07T23:35:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-07T23:40:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-07T23:45:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-07T23:50:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-07T23:55:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T00:00:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T00:05:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T00:10:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T00:15:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T00:20:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T00:25:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T00:30:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "invalid": {
    cardPatch: {"status":"warning","reasons":[{"code":"INVALID_SAMPLE_DATA","message":"統計範圍內有不合法的量測資料","scope":"target","sample_id":null,"alert_ids":[]},{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"03ee1cf63587fb16d043c77aec2a988bd27cadc80950eec9bffb557f5a930124","configuration_hash":"5fbbd28d88c81861e64ef4707e972318c7d621e874015aa4c477f5346f81f154","statistics":{"counts":{"valid_count":30,"invalid_count":1,"used_count":0,"observation_count":0,"within_used_count":null,"within_excluded_count":null},"aggregates":null,"sigma_within":null,"sigma_overall":null,"capability":{"cp":null,"ca":null,"cpu":null,"cpl":null,"cpk":null,"pp":null,"ppu":null,"ppl":null,"ppk":null},"availability":{"cp":{"available":false,"reason":"INVALID_SAMPLE_DATA"},"ca":{"available":false,"reason":"INVALID_SAMPLE_DATA"},"cpk":{"available":false,"reason":"INVALID_SAMPLE_DATA"},"pp":{"available":false,"reason":"INVALID_SAMPLE_DATA"},"ppk":{"available":false,"reason":"INVALID_SAMPLE_DATA"}},"sufficiency":"no_data","invalid_samples":[{"sample_id":"mock-sample-001-030","idx":30,"reason":"INVALID_NUMERIC_VALUE"}]},"freshness":{"last_observed_at":"2026-10-08T01:54:00Z","last_sample_id":"mock-sample-001-029","last_sample_idx":29,"created_at":"2026-10-08T01:54:00Z","elapsed_minutes":6.0},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"created_at":"2026-10-08T01:54:00Z","updated_at":"2026-10-08T01:54:00Z","observed_at":"2026-10-08T01:54:00Z","raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"5fbbd28d88c81861e64ef4707e972318c7d621e874015aa4c477f5346f81f154"},"alerts":[]},"trend":{"total":30},"histogram":{"available":false,"reason":"INVALID_SAMPLE_DATA","total_values":0,"invalid_count":1,"bins":[],"min":null,"max":null,"mean":null,"std_dev":null,"sigma_within":null,"sigma_overall":null},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"51fb7db6d1070c96f4e1387c5965d1186dc20061f0f84152786c41daf73c2d6c","status_counts":{"critical":0,"warning":1},"sufficiency_counts":{"no_data":1,"preliminary":0},"capability_risk":{"unavailable":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}}},
    exploreControl: {"primary":{"chart":"xbar","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"INVALID_SAMPLE_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"INVALID_SAMPLE_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","5.1,bad,5.2,5.0,4.9",[5.1,null,5.2,5.0,4.9],null,null,"INVALID_NUMERIC_VALUE","INVALID_SAMPLE_DATA","INVALID_SAMPLE_DATA",[]]
    ]
  },
  "latest_oos": {
    cardPatch: {"reasons":[{"code":"LATEST_OOS","message":"最新有效樣本超出目前規格","scope":"target","sample_id":"mock-sample-001-030","alert_ids":[]}],"source_version":"e4af93d0e6c67f642fd4086659fc1d93c58fcf88c420aa09a85abc0aafd20729","configuration_hash":"a64190b83b835ce216fc31870f3cf6e7bca6aad2282666ef46771ebb48311072","statistics":{"aggregates":{"mean":5.1802754838709655,"subgroup_mean_avg":5.180275483870967,"std_dev_overall":1.1095427665591029,"max":10.9},"sigma_overall":1.1095427665591029,"capability":{"ca":0.03605509677419309,"cpu":3.4413683436268103,"cpl":3.6988080961476935,"cpk":3.4413683436268103,"pp":1.5021202579106598,"ppu":1.447961166645215,"ppl":1.5562793491761044,"ppk":1.447961166645215}},"latest_point":{"raw_samples":"10.6000,10.8000,10.7000,10.9000,10.5000","values":[10.6,10.8,10.7,10.9,10.5],"primary_value":10.7,"oos":{"state":"out_of_spec","positions":[{"position":1,"value":10.6,"side":"above_usl","limit":10},{"position":2,"value":10.8,"side":"above_usl","limit":10},{"position":3,"value":10.7,"side":"above_usl","limit":10},{"position":4,"value":10.9,"side":"above_usl","limit":10},{"position":5,"value":10.5,"side":"above_usl","limit":10}],"configuration_hash":"a64190b83b835ce216fc31870f3cf6e7bca6aad2282666ef46771ebb48311072"},"alerts":[]},"histogram":{"bins":[{"lower":3.5821,"upper":4.3952,"count":16},{"lower":4.3952,"upper":5.2082999999999995,"count":85},{"lower":5.2082999999999995,"upper":6.0214,"count":48},{"lower":6.0214,"upper":6.8345,"count":1},{"lower":6.8345,"upper":7.647600000000001,"count":0},{"lower":7.647600000000001,"upper":8.4607,"count":0},{"lower":8.4607,"upper":9.2738,"count":0},{"lower":9.2738,"upper":10.0869,"count":0},{"lower":10.0869,"upper":10.9,"count":5}],"max":10.9,"mean":5.1802754838709655,"std_dev":1.1095427665591029,"sigma_overall":1.1095427665591029},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"aca8a9fa867c58b0a8069199bba455c58c766a8b747a578d09d28689065a4f7e","signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}}},
    exploreControl: {"primary":{"chart":"xbar","lower":4.553941387967195,"center":5.180275483870967,"upper":5.806609579774739,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.085874193548387,"upper":2.296623919354839,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","10.6000,10.8000,10.7000,10.9000,10.5000",[10.6,10.8,10.7,10.9,10.5],10.7,0.40000000000000036,null,null,null,[]]
    ]
  },
  "imr": {
    cardPatch: {"entity_id":"mock-entity-002","chart_setting_id":"mock-chart-002","chart_type":"x_bar_mr","subgroup_size":1,"status":"healthy","reasons":[],"source_version":"264b8b0e507d82f701241155f752da49d91bb1d4bbd50f3d9d3757902e25c3df","configuration_hash":"1c2907c01232f8d936a6a9d2d27a1a9ffb4d9cf2a39a189cd6ec70adf439696b","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":30,"within_used_count":29},"aggregates":{"mean":5.021133333333334,"subgroup_mean_avg":5.021133333333334,"std_dev_overall":0.3536433273631863,"range_avg":0.0,"std_dev_avg":0.0,"mr_avg":0.3074620689655172,"min":4.5,"max":5.4953},"sigma_within":0.2725727561751039,"sigma_overall":0.3536433273631863,"capability":{"cp":6.114575389170518,"ca":0.004226666666666823,"cpu":6.08873111719229,"cpl":6.140419661148746,"cpk":6.08873111719229,"pp":4.7128463559416325,"ppu":4.6929267253438525,"ppl":4.732765986539413,"ppk":4.6929267253438525},"capability_policy":{"alert_setting_id":"mock-policy-002","policy_hash":"5b88b51607ec0c1ad9fe8e68e2b5720eccbcafd9e525a7ba90324027fcd996d3"}},"limits":{"spec":{"limit_id":"mock-limit-002-primary"},"control":{"primary":{"chart":"i"},"secondary":{"chart":"mr","range":null}}},"freshness":{"last_sample_id":"mock-sample-002-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-002-029","idx":29,"raw_samples":"4.6682","values":[4.6682],"primary_value":4.6682,"oos":{"configuration_hash":"1c2907c01232f8d936a6a9d2d27a1a9ffb4d9cf2a39a189cd6ec70adf439696b"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":30,"bins":[{"lower":4.5,"upper":4.665883333333333,"count":7},{"lower":4.665883333333333,"upper":4.831766666666667,"count":3},{"lower":4.831766666666667,"upper":4.99765,"count":4},{"lower":4.99765,"upper":5.1635333333333335,"count":4},{"lower":5.1635333333333335,"upper":5.329416666666667,"count":4},{"lower":5.329416666666667,"upper":5.4953,"count":8}],"min":4.5,"max":5.4953,"mean":5.021133333333334,"std_dev":0.3536433273631863,"sigma_within":0.2725727561751039,"sigma_overall":0.3536433273631863},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"fdd9658231229ed95dc5048c6e124e849d1239e842b10f473cf5ce5c3b18116c","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"i","lower":4.203415064808023,"center":5.021133333333334,"upper":5.838851601858646,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"mr","lower":0.0,"center":0.3074620689655172,"upper":1.0044785793103446,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-002-000",0,"2026-10-07T23:34:00Z","5.0000",[5.0],5.0,null,null,null,"CONTEXT_MISSING",[]],
      ["mock-sample-002-001",1,"2026-10-07T23:39:00Z","5.4207",[5.4207],5.4207,0.4207000000000001,null,null,null,[]],
      ["mock-sample-002-002",2,"2026-10-07T23:44:00Z","5.4546",[5.4546],5.4546,0.03390000000000004,null,null,null,[]],
      ["mock-sample-002-003",3,"2026-10-07T23:49:00Z","5.0706",[5.0706],5.0706,0.38400000000000034,null,null,null,[]],
      ["mock-sample-002-004",4,"2026-10-07T23:54:00Z","4.6216",[4.6216],4.6216,0.44899999999999984,null,null,null,[]],
      ["mock-sample-002-005",5,"2026-10-07T23:59:00Z","4.5205",[4.5205],4.5205,0.10109999999999975,null,null,null,[]],
      ["mock-sample-002-006",6,"2026-10-08T00:04:00Z","4.8603",[4.8603],4.8603,0.33979999999999944,null,null,null,[]],
      ["mock-sample-002-007",7,"2026-10-08T00:09:00Z","5.3285",[5.3285],5.3285,0.4682000000000004,null,null,null,[]],
      ["mock-sample-002-008",8,"2026-10-08T00:14:00Z","5.4947",[5.4947],5.4947,0.1661999999999999,null,null,null,[]],
      ["mock-sample-002-009",9,"2026-10-08T00:19:00Z","5.2061",[5.2061],5.2061,0.28859999999999975,null,null,null,[]],
      ["mock-sample-002-010",10,"2026-10-08T00:24:00Z","4.7280",[4.728],4.728,0.4781000000000004,null,null,null,[]],
      ["mock-sample-002-011",11,"2026-10-08T00:29:00Z","4.5000",[4.5],4.5,0.22799999999999976,null,null,null,[]],
      ["mock-sample-002-012",12,"2026-10-08T00:34:00Z","4.7317",[4.7317],4.7317,0.23170000000000002,null,null,null,[]],
      ["mock-sample-002-013",13,"2026-10-08T00:39:00Z","5.2101",[5.2101],5.2101,0.4783999999999997,null,null,null,[]],
      ["mock-sample-002-014",14,"2026-10-08T00:44:00Z","5.4953",[5.4953],5.4953,0.28520000000000056,null,null,null,[]],
      ["mock-sample-002-015",15,"2026-10-08T00:49:00Z","5.3251",[5.3251],5.3251,0.17020000000000035,null,null,null,[]],
      ["mock-sample-002-016",16,"2026-10-08T00:54:00Z","4.8560",[4.856],4.856,0.4691000000000001,null,null,null,[]],
      ["mock-sample-002-017",17,"2026-10-08T00:59:00Z","4.5193",[4.5193],4.5193,0.33669999999999956,null,null,null,[]],
      ["mock-sample-002-018",18,"2026-10-08T01:04:00Z","4.6245",[4.6245],4.6245,0.10519999999999996,null,null,null,[]],
      ["mock-sample-002-019",19,"2026-10-08T01:09:00Z","5.0749",[5.0749],5.0749,0.45040000000000013,null,null,null,[]],
      ["mock-sample-002-020",20,"2026-10-08T01:14:00Z","5.4565",[5.4565],5.4565,0.3815999999999997,null,null,null,[]],
      ["mock-sample-002-021",21,"2026-10-08T01:19:00Z","5.4183",[5.4183],5.4183,0.03819999999999979,null,null,null,[]],
      ["mock-sample-002-022",22,"2026-10-08T01:24:00Z","4.9956",[4.9956],4.9956,0.42270000000000074,null,null,null,[]],
      ["mock-sample-002-023",23,"2026-10-08T01:29:00Z","4.5769",[4.5769],4.5769,0.4186999999999994,null,null,null,[]],
      ["mock-sample-002-024",24,"2026-10-08T01:34:00Z","4.5472",[4.5472],4.5472,0.02970000000000006,null,null,null,[]],
      ["mock-sample-002-025",25,"2026-10-08T01:39:00Z","4.9338",[4.9338],4.9338,0.3865999999999996,null,null,null,[]],
      ["mock-sample-002-026",26,"2026-10-08T01:44:00Z","5.3813",[5.3813],5.3813,0.4475000000000007,null,null,null,[]],
      ["mock-sample-002-027",27,"2026-10-08T01:49:00Z","5.4782",[5.4782],5.4782,0.09689999999999976,null,null,null,[]],
      ["mock-sample-002-028",28,"2026-10-08T01:54:00Z","5.1355",[5.1355],5.1355,0.3426999999999998,null,null,null,[]],
      ["mock-sample-002-029",29,"2026-10-08T01:59:00Z","4.6682",[4.6682],4.6682,0.4673000000000007,null,null,null,[]]
    ]
  },
  "xbar_s": {
    cardPatch: {"entity_id":"mock-entity-003","chart_setting_id":"mock-chart-003","chart_type":"x_bar_s","subgroup_size":12,"status":"healthy","reasons":[],"source_version":"43d89163b92492b3bd0d188d0440016c38e00dbc6e76ee21db553db629f031ee","configuration_hash":"11a4c62a9452b27956505303d768ad21227cb8583f7a417d0e4b61b0a294ce54","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":360,"within_used_count":30},"aggregates":{"mean":4.998998055555569,"subgroup_mean_avg":4.998998055555555,"std_dev_overall":0.35429293542338114,"range_avg":0.9844633333333334,"std_dev_avg":0.3690388572240849,"min":4.5,"max":5.5},"sigma_within":0.3774947393863389,"sigma_overall":0.35429293542338114,"capability":{"cp":4.415072563331677,"ca":-0.00020038888888613827,"cpu":4.4159572948169945,"cpl":4.414187831846359,"cpk":4.414187831846359,"pp":4.704205193013501,"ppu":4.705147863465221,"ppl":4.70326252256178,"ppk":4.70326252256178},"capability_policy":{"alert_setting_id":"mock-policy-003","policy_hash":"1a9363c2512eaf1f746e4bf3852073455226b76cbdaff6fe5c0cb82b50b774a3"}},"limits":{"spec":{"limit_id":"mock-limit-003-primary"},"control":{"secondary":{"chart":"s","range":null}}},"freshness":{"last_sample_id":"mock-sample-003-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-003-029","idx":29,"raw_samples":"4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819,5.3726","values":[4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819,5.3726],"primary_value":4.998608333333333,"oos":{"configuration_hash":"11a4c62a9452b27956505303d768ad21227cb8583f7a417d0e4b61b0a294ce54"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":360,"bins":[{"lower":4.5,"upper":4.6,"count":70},{"lower":4.6,"upper":4.7,"count":33},{"lower":4.7,"upper":4.8,"count":39},{"lower":4.8,"upper":4.9,"count":19},{"lower":4.9,"upper":5.0,"count":24},{"lower":5.0,"upper":5.1,"count":17},{"lower":5.1,"upper":5.2,"count":15},{"lower":5.2,"upper":5.3,"count":38},{"lower":5.3,"upper":5.4,"count":33},{"lower":5.4,"upper":5.5,"count":72}],"min":4.5,"max":5.5,"mean":4.998998055555569,"std_dev":0.35429293542338114,"sigma_within":0.3774947393863389,"sigma_overall":0.35429293542338114},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"e68ad8d371daa8ea175f38e13cedc5ef3e71384e22f8cb2a01314161271ceace","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.672078021451999,"center":4.998998055555555,"upper":5.325918089659111,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"s","lower":0.1306832382261001,"center":0.3690388572240849,"upper":0.6073944762220697,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-003-000",0,"2026-10-07T23:34:00Z","5.0000,5.4207,5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000",[5.0,5.4207,5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5],5.017133333333334,0.36888478697366484,null,null,null,[]],
      ["mock-sample-003-001",1,"2026-10-07T23:39:00Z","5.4207,5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317",[5.4207,5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317],4.994775000000001,0.37803508044287976,null,null,null,[]],
      ["mock-sample-003-002",2,"2026-10-07T23:44:00Z","5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101",[5.4546,5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101],4.977225,0.3609674453339374,null,null,null,[]],
      ["mock-sample-003-003",3,"2026-10-07T23:49:00Z","5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953",[5.0706,4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953],4.980616666666666,0.36601654665362116,null,null,null,[]],
      ["mock-sample-003-004",4,"2026-10-07T23:54:00Z","4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251",[4.6216,4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251],5.001824999999999,0.37885275173871974,null,null,null,[]],
      ["mock-sample-003-005",5,"2026-10-07T23:59:00Z","4.5205,4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560",[4.5205,4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856],5.021358333333333,0.36318524564127763,null,null,null,[]],
      ["mock-sample-003-006",6,"2026-10-08T00:04:00Z","4.8603,5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193",[4.8603,5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193],5.021258333333333,0.3633358237682232,null,null,null,[]],
      ["mock-sample-003-007",7,"2026-10-08T00:09:00Z","5.3285,5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245",[5.3285,5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245],5.001608333333333,0.3788761190159734,null,null,null,[]],
      ["mock-sample-003-008",8,"2026-10-08T00:14:00Z","5.4947,5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749",[5.4947,5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749],4.980475,0.36583308942492043,null,null,null,[]],
      ["mock-sample-003-009",9,"2026-10-08T00:19:00Z","5.2061,4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565",[5.2061,4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565],4.977291666666667,0.36108714500502337,null,null,null,[]],
      ["mock-sample-003-010",10,"2026-10-08T00:24:00Z","4.7280,4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183",[4.728,4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183],4.994974999999999,0.3781060316053734,null,null,null,[]],
      ["mock-sample-003-011",11,"2026-10-08T00:29:00Z","4.5000,4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956",[4.5,4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956],5.017275000000001,0.36870327346476917,null,null,null,[]],
      ["mock-sample-003-012",12,"2026-10-08T00:34:00Z","4.7317,5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769",[4.7317,5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769],5.0236833333333335,0.35944743662595463,null,null,null,[]],
      ["mock-sample-003-013",13,"2026-10-08T00:39:00Z","5.2101,5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472",[5.2101,5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472],5.008308333333333,0.37660836532574965,null,null,null,[]],
      ["mock-sample-003-014",14,"2026-10-08T00:44:00Z","5.4953,5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338",[5.4953,5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338],4.985283333333333,0.3715620927757281,null,null,null,[]],
      ["mock-sample-003-015",15,"2026-10-08T00:49:00Z","5.3251,4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813",[5.3251,4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813],4.975783333333333,0.3585667779402105,null,null,null,[]],
      ["mock-sample-003-016",16,"2026-10-08T00:54:00Z","4.8560,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782",[4.856,4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782],4.988541666666666,0.374495848886651,null,null,null,[]],
      ["mock-sample-003-017",17,"2026-10-08T00:59:00Z","4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355",[4.5193,4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355],5.011833333333334,0.3741946487478344,null,null,null,[]],
      ["mock-sample-003-018",18,"2026-10-08T01:04:00Z","4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682",[4.6245,5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682],5.024241666666667,0.35851780343350864,null,null,null,[]],
      ["mock-sample-003-019",19,"2026-10-08T01:09:00Z","5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060",[5.0749,5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506],5.0143666666666675,0.3719110361200362,null,null,null,[]],
      ["mock-sample-003-020",20,"2026-10-08T01:14:00Z","5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980",[5.4565,5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798],4.991291666666667,0.3763770823337424,null,null,null,[]],
      ["mock-sample-003-021",21,"2026-10-08T01:19:00Z","5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757",[5.4183,4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757],4.976225,0.359292491951512,null,null,null,[]],
      ["mock-sample-003-022",22,"2026-10-08T01:24:00Z","4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000",[4.9956,4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5],4.983033333333334,0.3690720238488401,null,null,null,[]],
      ["mock-sample-003-023",23,"2026-10-08T01:29:00Z","4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645",[4.5769,4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645],5.005441666666667,0.3779605209261781,null,null,null,[]],
      ["mock-sample-003-024",24,"2026-10-08T01:34:00Z","4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859",[4.5472,4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859],5.022858333333333,0.360845750118784,null,null,null,[]],
      ["mock-sample-003-025",25,"2026-10-08T01:39:00Z","4.9338,5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041",[4.9338,5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041],5.019266666666667,0.36618559212343116,null,null,null,[]],
      ["mock-sample-003-026",26,"2026-10-08T01:44:00Z","5.3813,5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041,4.6782",[5.3813,5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041,4.6782],4.997966666666667,0.37882454641917934,null,null,null,[]],
      ["mock-sample-003-027",27,"2026-10-08T01:49:00Z","5.4782,5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041,4.6782,5.1482",[5.4782,5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041,4.6782,5.1482],4.9785416666666675,0.3630284297866123,null,null,null,[]],
      ["mock-sample-003-028",28,"2026-10-08T01:54:00Z","5.1355,4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819",[5.1355,4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819],4.97885,0.3634926621742803,null,null,null,[]],
      ["mock-sample-003-029",29,"2026-10-08T01:59:00Z","4.6682,4.5060,4.7980,5.2757,5.5000,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819,5.3726",[4.6682,4.506,4.798,5.2757,5.5,5.2645,4.7859,4.5041,4.6782,5.1482,5.4819,5.3726],4.998608333333333,0.3788992681159306,null,null,null,[]]
    ]
  },
  "zero_variation": {
    cardPatch: {"status":"warning","reasons":[{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"c9f09a9a2bfc9ca0e6bba4be4f7948d96acf933afc89d894246573b65ac180db","configuration_hash":"bba744084dc6de846c50936a6f64f04dabf237686ced934ccb8b45b18c383080","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":5.0,"subgroup_mean_avg":5.0,"std_dev_overall":0.0,"range_avg":0.0,"std_dev_avg":0.0,"min":5.0,"max":5.0},"sigma_within":0.0,"sigma_overall":0.0,"capability":{"cp":0.0,"ca":0.0,"cpu":0.0,"cpl":0.0,"cpk":0.0,"pp":0.0,"ppu":0.0,"ppl":0.0,"ppk":0.0},"availability":{"cp":{"available":false,"reason":"ZERO_VARIATION"},"cpk":{"available":false,"reason":"ZERO_VARIATION"},"pp":{"available":false,"reason":"ZERO_VARIATION"},"ppk":{"available":false,"reason":"ZERO_VARIATION"}}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.0000,5.0000,5.0000,5.0000,5.0000","values":[5.0,5.0,5.0,5.0,5.0],"primary_value":5.0,"oos":{"configuration_hash":"bba744084dc6de846c50936a6f64f04dabf237686ced934ccb8b45b18c383080"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":5.0,"upper":5.0,"count":150}],"min":5.0,"max":5.0,"mean":5.0,"std_dev":0.0,"zero_variation":true,"sigma_within":0.0,"sigma_overall":0.0},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"61d9e3a2943d8e7a846726575082e4a9b92879da52346f666e77b2f9029baa9e","status_counts":{"critical":0,"warning":1},"capability_risk":{"unavailable":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":5.0,"center":5.0,"upper":5.0,"available":false,"source":"estimated_from_selection","reason":"ZERO_VARIATION","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":0.0,"upper":0.0,"available":false,"source":"estimated_from_selection","reason":"ZERO_VARIATION","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.0000,5.0000,5.0000,5.0000,5.0000",[5.0,5.0,5.0,5.0,5.0],5.0,0.0,null,null,null,[]]
    ]
  },
  "one_sided": {
    cardPatch: {"status":"healthy","reasons":[],"source_version":"b93b7fb940f3154b4857c4a91f7b9faf6dc1228d4ac6c2e2cf0c4d17b4ff8ea4","configuration_hash":"e3c15e7c2e88bacdd3bb25ba1950ba6ae397624d6746b7548f93d77ec3fb76f8","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":null,"ca":null,"cpu":3.4990700723446015,"cpl":null,"cpk":3.4990700723446015,"pp":null,"ppu":3.594997269902681,"ppl":null,"ppk":3.594997269902681},"availability":{"cp":{"available":false,"reason":"SPEC_ONE_SIDED"},"ca":{"available":false,"reason":"SPEC_ONE_SIDED"},"pp":{"available":false,"reason":"SPEC_ONE_SIDED"}}},"limits":{"spec":{"lsl":null,"status":"upper_only"}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"spec":{"lsl":null,"status":"upper_only"},"configuration_hash":"e3c15e7c2e88bacdd3bb25ba1950ba6ae397624d6746b7548f93d77ec3fb76f8"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"spec":{"lsl":null},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"a776721e9fdd92546ea35dc789357b796d1874044dc5e4540b4c2e6e770b0669","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "negative_cpk": {
    cardPatch: {"reasons":[{"code":"LATEST_OOS","message":"最新有效樣本超出目前規格","scope":"target","sample_id":"mock-sample-001-029","alert_ids":[]},{"code":"CPK_BELOW_TARGET","message":"Cpk 低於門檻","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"b8770a69f29513ebfb5465e2349d4da487cf84444285e2fb14ab4143d30f3795","configuration_hash":"e2590790633738af29050d0c7698e00337bc2009072f3489c1dfe7d674a14f3e","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":0.6992943921159518,"ca":3.996284666666665,"cpu":-2.095285064583013,"cpl":3.4938738488149164,"cpk":-2.095285064583013,"pp":0.718465586152319,"ppu":-2.1527274193158714,"ppl":3.5896585916205095,"ppk":-2.1527274193158714}},"limits":{"spec":{"usl":2,"target":1}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"state":"out_of_spec","positions":[{"position":1,"value":5.6772,"side":"above_usl","limit":2},{"position":2,"value":4.6582,"side":"above_usl","limit":2},{"position":3,"value":4.9782,"side":"above_usl","limit":2},{"position":4,"value":4.2741,"side":"above_usl","limit":2},{"position":5,"value":4.4322,"side":"above_usl","limit":2}],"spec":{"usl":2},"configuration_hash":"e2590790633738af29050d0c7698e00337bc2009072f3489c1dfe7d674a14f3e"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"spec":{"usl":2},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"b841481500f98a306d9004ecf796a940ad1d37afbd4ac8ee15a59244940b0eb5","capability_risk":{"below_target":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "width_mismatch": {
    cardPatch: {"status":"healthy","reasons":[],"source_version":"4cca55137302b1ab5015a78bd32363c90430a3ecdc519d694f6604390134d8dc","configuration_hash":"9ef25f5ad3a292291827b4ffa55150c18537000afb6ad51a389e643c5b9b0319","statistics":{"counts":{"raw_count":30,"valid_count":30,"width_mismatch_count":10,"used_count":30,"observation_count":130,"within_used_count":20,"within_excluded_count":10},"aggregates":{"mean":5.02784923076923,"subgroup_mean_avg":5.043471111111111,"std_dev_overall":0.44840575517991904,"range_avg":0.9521900000000002,"std_dev_avg":0.41859526731921426,"min":3.7704,"max":6.1946},"sigma_within":0.45701203783318994,"sigma_overall":0.44840575517991904,"capability":{"cp":3.6468769500443714,"ca":0.005569846153846036,"cpu":3.626564406490617,"cpl":3.667189493598126,"cpk":3.626564406490617,"pp":3.7168717114211227,"ppu":3.6961693078149245,"ppl":3.7375741150273205,"ppk":3.6961693078149245}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"9ef25f5ad3a292291827b4ffa55150c18537000afb6ad51a389e643c5b9b0319"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":130,"bins":[{"lower":3.7704,"upper":4.039755555555556,"count":1},{"lower":4.039755555555556,"upper":4.309111111111111,"count":6},{"lower":4.309111111111111,"upper":4.5784666666666665,"count":17},{"lower":4.5784666666666665,"upper":4.847822222222222,"count":17},{"lower":4.847822222222222,"upper":5.117177777777778,"count":37},{"lower":5.117177777777778,"upper":5.386533333333333,"count":28},{"lower":5.386533333333333,"upper":5.655888888888889,"count":14},{"lower":5.655888888888889,"upper":5.925244444444445,"count":6},{"lower":5.925244444444445,"upper":6.1946,"count":4}],"min":3.7704,"max":6.1946,"mean":5.02784923076923,"std_dev":0.44840575517991904,"sigma_within":0.45701203783318994,"sigma_overall":0.44840575517991904},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"3c70e93b1b1f9e115aee29d0cf0bcbd228bd38b2d6d7adb385034a46564d7375","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.43032512123268,"center":5.043471111111111,"upper":5.656617100989542,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.0630099999999998,"upper":2.2482661499999996,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":10}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332",[5.6441,5.7247,5.0332],5.467333333333333,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946",[5.269,5.1604,6.1946],5.541333333333334,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081",[5.0384,5.3602,5.1081],5.1689,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964",[4.2246,5.4824,4.7964],4.834466666666667,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822",[5.2934,5.5584,4.7822],5.211333333333333,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894",[4.9293,4.7602,5.1894],4.959633333333333,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945",[5.0516,4.9858,5.1945],5.0773,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609",[4.9829,4.7135,5.3609],5.019100000000001,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032",[4.9681,5.9596,4.9032],5.276966666666667,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653",[5.3476,4.8684,4.4653],4.893766666666667,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "no_complete": {
    cardPatch: {"chart_type":"x_bar_s","subgroup_size":12,"status":"warning","reasons":[{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"7e7852d81a8740e777cdd3701166b2bacf2ac153eb66dab52ec2dcebe6bb5037","configuration_hash":"523c6b2a884d9d64e020e1c9f4e62d90bc4d74f4bf1d099750c36bee94548971","statistics":{"counts":{"raw_count":30,"valid_count":30,"width_mismatch_count":30,"used_count":30,"observation_count":150,"within_used_count":0,"within_excluded_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":null,"sigma_overall":0.4639517045186138,"capability":{"cp":null,"ca":-0.0007430666666669694,"cpu":null,"cpl":null,"cpk":null,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095},"availability":{"cp":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"},"cpk":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"}}},"limits":{"control":{"secondary":{"chart":"s","range":null}}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"523c6b2a884d9d64e020e1c9f4e62d90bc4d74f4bf1d099750c36bee94548971"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":null,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"ab632fb305d2e784c5eec097b3961d061518c4f56e5be1ee62bf2420730a767c","status_counts":{"critical":0,"warning":1},"capability_risk":{"unavailable":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"SIGMA_NOT_ESTIMABLE","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"s","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"SIGMA_NOT_ESTIMABLE","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":30}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,null,null,null,"WIDTH_MISMATCH",[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,null,null,null,"WIDTH_MISMATCH",[]]
    ]
  },
  "policy_missing": {
    cardPatch: {"status":"warning","reasons":[{"code":"CPK_POLICY_MISSING","message":"未設定 Cpk 門檻","scope":"entity","sample_id":null,"alert_ids":[]}],"source_version":"99ac2ad6bea4c36d878ce34d8d6e71d5b85ddab59c27ceb4a26c225498c713af","configuration_hash":"7964b206c155cfbd40f39a43148f825a375b8f8a15cf7063f8d13598d729c6c0","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095},"capability_policy":{"target":null,"source":null,"alert_setting_id":null,"status":"missing","policy_hash":"aca60715a7452cce4e6516615f1634ad4e9ca7076bff062ed01dd70f130a07e1"}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"7964b206c155cfbd40f39a43148f825a375b8f8a15cf7063f8d13598d729c6c0"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"68d5a85bf119a6e9e0a60454dc4c1edc0f668aaa2a4b42314c3b689bf38c37e8","status_counts":{"critical":0,"warning":1},"capability_risk":{"policy_missing":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "policy_ambiguous": {
    cardPatch: {"status":"warning","reasons":[{"code":"CPK_POLICY_AMBIGUOUS","message":"Cpk 門檻有多筆設定，無法判定","scope":"entity","sample_id":null,"alert_ids":[]}],"source_version":"5de93ae0dbeb0650db1e5b38d1d9d7d090584176f3edda7273c58f4d499bec1f","configuration_hash":"1bf87376653b40c2a7d663c67eddcbeeee30885c3f3413273871231ed2950547","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095},"capability_policy":{"target":null,"source":null,"alert_setting_id":null,"status":"ambiguous","policy_hash":"16190fb599da3919c7831a569a8d68c39edec0142d9734d7546550a10a374f55"}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"1bf87376653b40c2a7d663c67eddcbeeee30885c3f3413273871231ed2950547"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"a994c0139228a022392f6cef3a59b6f752293e6142fea8c3141a76257a02ebeb","status_counts":{"critical":0,"warning":1},"capability_risk":{"policy_ambiguous":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "r_unconfigured": {
    cardPatch: {"status":"healthy","reasons":[],"source_version":"f0a53925a29ea016c309e169f111c9366a8f38a124a5aa503e40d9e40974c497","configuration_hash":"ff95ec67e562a3c3862a730c33e26d797d452fc3a173a61a1a433e280215d625","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"limits":{"control":{"secondary":{"lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"R_LIMITS_NOT_CONFIGURED","range":{"source_mode":null,"status":"unconfigured"}}}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"ff95ec67e562a3c3862a730c33e26d797d452fc3a173a61a1a433e280215d625"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"56ccb95f34985acb87e473377187cfdf229d303bc935bd5670842ba84db62457","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "spec_missing": {
    cardPatch: {"status":"warning","reasons":[{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"e9890ef20b871ff2f4a19da4081e9da49dabe69aa6c972c76e8b69487f76b8b9","configuration_hash":"007d36d7d136d5d7eddbb0d2f8fdeb154243d1a44dba6c9b3d8ac7cd778c419d","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":null,"ca":null,"cpu":null,"cpl":null,"cpk":null,"pp":null,"ppu":null,"ppl":null,"ppk":null},"availability":{"cp":{"available":false,"reason":"SPEC_NOT_CONFIGURED"},"ca":{"available":false,"reason":"SPEC_NOT_CONFIGURED"},"cpk":{"available":false,"reason":"SPEC_NOT_CONFIGURED"},"pp":{"available":false,"reason":"SPEC_NOT_CONFIGURED"},"ppk":{"available":false,"reason":"SPEC_NOT_CONFIGURED"}}},"limits":{"spec":{"lsl":null,"usl":null,"target":null,"status":"not_configured","source":"unavailable","reason":"SPEC_NOT_CONFIGURED"}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"state":"undeterminable","reason":"SPEC_NOT_CONFIGURED","spec":{"lsl":null,"usl":null,"status":"not_configured"},"configuration_hash":"007d36d7d136d5d7eddbb0d2f8fdeb154243d1a44dba6c9b3d8ac7cd778c419d"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"spec":{"lsl":null,"usl":null},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"b9137d1bd425ee6d52b0eaacbc036cbcf90fe9516f3d4604fa99304e96728f57","status_counts":{"critical":0,"warning":1},"capability_risk":{"unavailable":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "spec_invalid": {
    cardPatch: {"status":"warning","reasons":[{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"3afe4cfaec6aeebd328482563527bce85aa75344301df15f58fd50ae96c13ef0","configuration_hash":"a41d4b63ce009b4c17cda0cd3ea6cc4cf276646723f0a6791e4a800344f3979b","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":null,"ca":null,"cpu":null,"cpl":null,"cpk":null,"pp":null,"ppu":null,"ppl":null,"ppk":null},"availability":{"cp":{"available":false,"reason":"SPEC_INVALID"},"ca":{"available":false,"reason":"SPEC_INVALID"},"cpk":{"available":false,"reason":"SPEC_INVALID"},"pp":{"available":false,"reason":"SPEC_INVALID"},"ppk":{"available":false,"reason":"SPEC_INVALID"}}},"limits":{"spec":{"lsl":10,"usl":0,"status":"invalid","reason":"SPEC_INVALID"}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"state":"undeterminable","reason":"SPEC_INVALID","spec":{"lsl":10,"usl":0,"status":"invalid"},"configuration_hash":"a41d4b63ce009b4c17cda0cd3ea6cc4cf276646723f0a6791e4a800344f3979b"},"alerts":[]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"spec":{"lsl":10,"usl":0},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"15a3540efd3282b95c54f3c06aadfde3e25214fa858be2fd5458615f8ce50560","status_counts":{"critical":0,"warning":1},"capability_risk":{"unavailable":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]]
    ]
  },
  "deduplicated": {
    cardPatch: {"status":"healthy","reasons":[],"source_version":"8a8c06eb81d423be84ba5bfd81f544d62cd39a6db870f00ba75f4d20e91ca8f0","configuration_hash":"91719eeb48d4b9ea29f8c5455dcd24aafa67343cf7baa31e4236aa36f4e90657","statistics":{"selection":{"dedup_keys":["batch_number"]},"counts":{"duplicate_count":1,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"latest_point":{"raw_samples":"5.6441,5.7247,5.0332,4.6177,4.4539","values":[5.6441,5.7247,5.0332,4.6177,4.4539],"primary_value":5.094720000000001,"oos":{"configuration_hash":"91719eeb48d4b9ea29f8c5455dcd24aafa67343cf7baa31e4236aa36f4e90657"},"alerts":[]},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"f828b335a51af80c3c1297dd2bbbe6681b330f48d96a02c03ad494d6eb13f844","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}}},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]]
    ]
  },
  "date_empty": {
    cardPatch: {"status":"no_data","reasons":[{"code":"NO_VALID_DATA","message":"統計範圍內沒有有效資料","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"efbfe6b3a673d73be203eab385640bfa960bd415bc55b44d0f957c46544ebe09","configuration_hash":"9b37b5d45dfa1c4e9b739675ba3bde12dc8872fa0188673bbe2149885bcccb47","statistics":{"selection":{"from":"2026-10-09T00:00:00Z","to":"2026-10-10T00:00:00Z","scope":"selection"},"counts":{"raw_count":0,"valid_count":0,"used_count":0,"observation_count":0,"within_used_count":null,"within_excluded_count":null},"aggregates":null,"sigma_within":null,"sigma_overall":null,"capability":{"cp":null,"ca":null,"cpu":null,"cpl":null,"cpk":null,"pp":null,"ppu":null,"ppl":null,"ppk":null},"availability":{"cp":{"available":false,"reason":"NO_VALID_DATA"},"ca":{"available":false,"reason":"NO_VALID_DATA"},"cpk":{"available":false,"reason":"NO_VALID_DATA"},"pp":{"available":false,"reason":"NO_VALID_DATA"},"ppk":{"available":false,"reason":"NO_VALID_DATA"}},"sufficiency":"no_data"},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"9b37b5d45dfa1c4e9b739675ba3bde12dc8872fa0188673bbe2149885bcccb47"},"alerts":[]},"trend":{"total":0},"histogram":{"available":false,"reason":"NO_VALID_DATA","total_values":0,"bins":[],"min":null,"max":null,"mean":null,"std_dev":null,"sigma_within":null,"sigma_overall":null},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"89fe38d029c2f9b3dd9a38ba211f72668186216534379e5335c85b50e1ee0e66","filters":{"from":"2026-10-09T00:00:00Z","to":"2026-10-10T00:00:00Z"},"status_counts":{"critical":0,"no_data":1},"sufficiency_counts":{"no_data":1,"preliminary":0},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":0},
    exploreControl: {"primary":{"chart":"xbar","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"NO_VALID_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"NO_VALID_DATA","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [

    ]
  },
  "single_imr": {
    cardPatch: {"chart_type":"x_bar_mr","subgroup_size":1,"status":"warning","reasons":[{"code":"INSUFFICIENT_SUBGROUPS","message":"有效子組少於 25 組","scope":"target","sample_id":null,"alert_ids":[]},{"code":"CAPABILITY_UNAVAILABLE","message":"製程能力無法計算","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"43f2022e80d28f05e564851abbeb8e433cac8ce8d97adceaacbe8dbd004dbe30","configuration_hash":"5c9dc20314890d5fb057f4447aa162766e209ca02439023beb167fbf05749a04","statistics":{"counts":{"raw_count":1,"valid_count":1,"used_count":1,"observation_count":1,"within_used_count":0},"aggregates":{"mean":5.0,"subgroup_mean_avg":5.0,"std_dev_overall":0.0,"range_avg":0.0,"std_dev_avg":0.0,"min":5.0,"max":5.0},"sigma_within":null,"sigma_overall":0.0,"capability":{"cp":null,"ca":0.0,"cpu":null,"cpl":null,"cpk":null,"pp":0.0,"ppu":0.0,"ppl":0.0,"ppk":0.0},"availability":{"cp":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"},"cpk":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"},"pp":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"},"ppk":{"available":false,"reason":"SIGMA_NOT_ESTIMABLE"}},"sufficiency":"insufficient"},"limits":{"control":{"primary":{"chart":"i"},"secondary":{"chart":"mr","range":null}}},"freshness":{"last_sample_id":"mock-sample-001-000","last_sample_idx":0},"latest_point":{"sample_id":"mock-sample-001-000","idx":0,"raw_samples":"5.0000","values":[5.0],"primary_value":5.0,"oos":{"configuration_hash":"5c9dc20314890d5fb057f4447aa162766e209ca02439023beb167fbf05749a04"},"alerts":[]},"trend":{"total":1},"histogram":{"total_values":1,"bins":[{"lower":5.0,"upper":5.0,"count":1}],"min":5.0,"max":5.0,"mean":5.0,"std_dev":0.0,"zero_variation":true,"sigma_within":null,"sigma_overall":0.0},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"ee503199672f8ad778c72ab4b5d6c16eef8361a56c52b43f9c2ff7dd0a2df6d4","status_counts":{"critical":0,"warning":1},"sufficiency_counts":{"insufficient":1,"preliminary":0},"capability_risk":{"unavailable":1,"insufficient":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}},"sample_count":1},
    exploreControl: {"primary":{"chart":"i","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"SIGMA_NOT_ESTIMABLE","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"mr","lower":null,"center":null,"upper":null,"available":false,"source":"unavailable","reason":"SIGMA_NOT_ESTIMABLE","method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-08T01:59:00Z","5.0000",[5.0],5.0,null,null,null,"CONTEXT_MISSING",[]]
    ]
  },
  "nelson_other": {
    cardPatch: {"status":"warning","reasons":[{"code":"LATEST_NELSON_OTHER","message":"最新有效樣本有其他 Nelson 規則警報","scope":"entity","sample_id":"mock-sample-001-029","alert_ids":["mock-alert-001"]}],"source_version":"9b1141cfc5ef6e6dc73acced77bc3074551cb784d410adcfb174b86a227dd1b1","configuration_hash":"c826b9f6d2282539f0fb285e29a296b345127842fb92bf9d8b9116282fd066f1","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"c826b9f6d2282539f0fb285e29a296b345127842fb92bf9d8b9116282fd066f1"},"alerts":[{"alert_id":"mock-alert-001","alert_type":"nelson_rule","rule":3,"rule_number":3,"signal_class":"nelson_other","entity_name":null,"direction":null,"actual_value":null,"limit_value":null,"created_at":"2026-10-08T01:59:00Z","sample_updated_after_alert":false}]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0,"nelson_other_samples":1}},
    summaryPatch: {"source_version":"e7223923b321b88fafc5771a74aebeb8fa5b22149b8574768e433b1018e9ca61","status_counts":{"critical":0,"warning":1},"signals_24h":{"ooc_samples":0,"nelson_other_samples":1,"alerts":{"nelson_1":0,"nelson_other":1}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: {"rule":3,"rule_number":3,"signal_class":"nelson_other","severity":"warning","sample_id":"mock-sample-001-029","sample":{"idx":29}},
    alertDetailPatch: {"rule":3,"rule_number":3,"signal_class":"nelson_other","severity":"warning","sample_id":"mock-sample-001-029","sample":{"idx":29},"current_sample":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322]}},
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,["mock-alert-001"]]
    ]
  },
  "alarm_limit": {
    cardPatch: {"status":"warning","reasons":[{"code":"LATEST_ALARM_LIMIT","message":"最新有效樣本有警戒值警報","scope":"entity","sample_id":"mock-sample-001-029","alert_ids":["mock-alert-001"]}],"source_version":"dcde27d834a805d84677ebc8eaee9662b7a9412294f355afa047671e94fc9693","configuration_hash":"95af8ad37df94ea1c29d87c342697552783831b5c8a39d0c8087f7fbd5d157f1","statistics":{"counts":{"raw_count":30,"valid_count":30,"used_count":30,"observation_count":150,"within_used_count":30},"aggregates":{"mean":4.996284666666665,"subgroup_mean_avg":4.996284666666667,"std_dev_overall":0.4639517045186138,"range_avg":1.1087366666666667,"std_dev_avg":0.45367542320410864,"max":6.1946},"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138,"capability":{"cp":3.496471960579759,"ca":-0.0007430666666669694,"cpu":3.4990700723446015,"cpl":3.4938738488149164,"cpk":3.4938738488149164,"pp":3.592327930761595,"ppu":3.594997269902681,"ppl":3.5896585916205095,"ppk":3.5896585916205095}},"freshness":{"last_sample_id":"mock-sample-001-029","last_sample_idx":29},"latest_point":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322],"primary_value":4.80398,"oos":{"configuration_hash":"95af8ad37df94ea1c29d87c342697552783831b5c8a39d0c8087f7fbd5d157f1"},"alerts":[{"alert_id":"mock-alert-001","alert_type":"alarm_limit","rule":null,"rule_number":null,"signal_class":"alarm_limit","entity_name":null,"direction":null,"actual_value":null,"limit_value":null,"created_at":"2026-10-08T01:59:00Z","sample_updated_after_alert":false}]},"trend":{"total":30},"histogram":{"total_values":150,"bins":[{"lower":3.5821,"upper":3.872377777777778,"count":2},{"lower":3.872377777777778,"upper":4.162655555555555,"count":3},{"lower":4.162655555555555,"upper":4.452933333333333,"count":14},{"lower":4.452933333333333,"upper":4.743211111111111,"count":22},{"lower":4.743211111111111,"upper":5.033488888888889,"count":38},{"lower":5.033488888888889,"upper":5.323766666666667,"count":32},{"lower":5.323766666666667,"upper":5.614044444444445,"count":24},{"lower":5.614044444444445,"upper":5.9043222222222225,"count":11},{"lower":5.9043222222222225,"upper":6.1946,"count":4}],"max":6.1946,"mean":4.996284666666665,"std_dev":0.4639517045186138,"sigma_within":0.47667096589280594,"sigma_overall":0.4639517045186138},"signals_24h":{"ooc_samples":0,"alarm_limit_samples":1}},
    summaryPatch: {"source_version":"804e80a43d52c29d797cc3a13599cf60fcd2a5ec3ac39141777d2eade2985f0a","status_counts":{"critical":0,"warning":1},"signals_24h":{"ooc_samples":0,"alarm_limit_samples":1,"alerts":{"nelson_1":0,"alarm_limit":1}},"sample_count":30},
    exploreControl: {"primary":{"chart":"xbar","lower":4.356763457084588,"center":4.996284666666667,"upper":5.635805876248746,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1087366666666667,"upper":2.3449780500000004,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: {"alert_type":"alarm_limit","rule":null,"rule_number":null,"signal_class":"alarm_limit","severity":"warning","sample_id":"mock-sample-001-029","sample":{"idx":29}},
    alertDetailPatch: {"alert_type":"alarm_limit","rule":null,"rule_number":null,"signal_class":"alarm_limit","severity":"warning","sample_id":"mock-sample-001-029","sample":{"idx":29},"current_sample":{"sample_id":"mock-sample-001-029","idx":29,"raw_samples":"5.6772,4.6582,4.9782,4.2741,4.4322","values":[5.6772,4.6582,4.9782,4.2741,4.4322]}},
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:34:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:39:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:44:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:49:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:54:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:59:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-08T00:04:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:09:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:14:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:19:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:24:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:29:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:34:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:39:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:44:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:49:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:54:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:59:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T01:04:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:09:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:14:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:19:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:24:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:29:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:34:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:39:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:44:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:49:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:54:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:59:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,["mock-alert-001"]]
    ]
  },
  "multi_r": {
    cardPatch: {"chart_setting_id":"mock-chart-001-r","status":"healthy","reasons":[],"source_version":"aab095c74e5678f0a3faa9d9f075d6d4b5e765c890fad109cb80a5c764e1edfd","configuration_hash":"1977d88041b75599ccde86aebf8336489f6e0347b26b1fe7444de2c71b878af5","statistics":{"aggregates":{"mean":5.015759354838708,"subgroup_mean_avg":5.01575935483871,"std_dev_overall":0.5162049427772201,"range_avg":1.1697451612903227,"std_dev_avg":0.48231946718139135,"max":8.0},"sigma_within":0.5028998973733115,"sigma_overall":0.5162049427772201,"capability":{"cp":3.314112163020527,"ca":0.003151870967741566,"cpu":3.303666509110063,"cpl":3.324557816930991,"cpk":3.303666509110063,"pp":3.228691801554396,"ppu":3.2185153816012915,"ppl":3.2388682215075004,"ppk":3.2185153816012915}},"latest_point":{"raw_samples":"5.0000,5.0000,8.0000,5.0000,5.0000","values":[5.0,5.0,8.0,5.0,5.0],"primary_value":5.6,"oos":{"configuration_hash":"1977d88041b75599ccde86aebf8336489f6e0347b26b1fe7444de2c71b878af5"},"alerts":[]},"histogram":{"bins":[{"lower":3.5821,"upper":4.072977777777778,"count":2},{"lower":4.072977777777778,"upper":4.5638555555555556,"count":28},{"lower":4.5638555555555556,"upper":5.054733333333333,"count":55},{"lower":5.054733333333333,"upper":5.545611111111111,"count":51},{"lower":5.545611111111111,"upper":6.036488888888888,"count":17},{"lower":6.036488888888888,"upper":6.5273666666666665,"count":1},{"lower":6.5273666666666665,"upper":7.018244444444445,"count":0},{"lower":7.018244444444445,"upper":7.5091222222222225,"count":0},{"lower":7.5091222222222225,"upper":8.0,"count":1}],"max":8.0,"mean":5.015759354838708,"std_dev":0.5162049427772201,"sigma_within":0.5028998973733115,"sigma_overall":0.5162049427772201},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"0797363441b817f6149f688df53eda20f35b422ea469534220c02e3891392a39","status_counts":{"critical":0,"healthy":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}}},
    exploreControl: {"primary":{"chart":"xbar","lower":4.341048340996074,"center":5.01575935483871,"upper":5.690470368681345,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"r","lower":0.0,"center":1.1697451612903227,"upper":2.4740110161290327,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,1.2708000000000004,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.8181000000000003,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,1.0261000000000005,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,1.2670000000000003,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.7991999999999999,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,1.0533000000000001,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.5699000000000005,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.8768000000000002,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,1.1307,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,1.2578000000000005,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,1.3819,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.8584999999999994,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,1.2751000000000001,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,1.2475999999999994,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.8729000000000005,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,1.6073,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,1.4617999999999998,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,1.1148999999999996,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,1.5260999999999996,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.7828999999999997,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,1.5236,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,1.0393999999999997,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.7766000000000002,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,1.4751000000000003,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,1.1441999999999997,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.9194999999999993,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.6221999999999994,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,1.0442999999999998,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,1.1153999999999993,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,1.4031000000000002,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","5.0000,5.0000,8.0000,5.0000,5.0000",[5.0,5.0,8.0,5.0,5.0],5.6,3.0,null,null,null,[]]
    ]
  },
  "multi_s": {
    cardPatch: {"chart_setting_id":"mock-chart-001-s","chart_type":"x_bar_s","reasons":[{"code":"LATEST_OOS","message":"最新有效樣本超出目前規格","scope":"target","sample_id":"mock-sample-001-030","alert_ids":[]},{"code":"CPK_BELOW_TARGET","message":"Cpk 低於門檻","scope":"target","sample_id":null,"alert_ids":[]}],"source_version":"4c95b24f1ae315a487cd14c0b34a85dbb37f4cd0f00995f915d7f1aa82d89462","configuration_hash":"097addb55bdac7d90b6e156c587659d6fbe5a427e3f31eea4e439020f8d85bb7","statistics":{"aggregates":{"mean":5.015759354838708,"subgroup_mean_avg":5.01575935483871,"std_dev_overall":0.5162049427772201,"range_avg":1.1697451612903227,"std_dev_avg":0.48231946718139135,"max":8.0},"sigma_within":0.5131058161504164,"sigma_overall":0.5162049427772201,"capability":{"cp":1.2992771582055778,"ca":0.007879677419353914,"cpu":1.289039273320583,"cpl":1.3095150430905727,"cpk":1.289039273320583,"pp":1.2914767206217583,"ppu":1.2813003006686539,"ppl":1.3016531405748628,"ppk":1.2813003006686539}},"limits":{"spec":{"lsl":3,"usl":7},"control":{"secondary":{"chart":"s","range":null}}},"latest_point":{"raw_samples":"5.0000,5.0000,8.0000,5.0000,5.0000","values":[5.0,5.0,8.0,5.0,5.0],"primary_value":5.6,"oos":{"state":"out_of_spec","positions":[{"position":3,"value":8.0,"side":"above_usl","limit":7}],"spec":{"lsl":3,"usl":7},"configuration_hash":"097addb55bdac7d90b6e156c587659d6fbe5a427e3f31eea4e439020f8d85bb7"},"alerts":[]},"histogram":{"bins":[{"lower":3.5821,"upper":4.072977777777778,"count":2},{"lower":4.072977777777778,"upper":4.5638555555555556,"count":28},{"lower":4.5638555555555556,"upper":5.054733333333333,"count":55},{"lower":5.054733333333333,"upper":5.545611111111111,"count":51},{"lower":5.545611111111111,"upper":6.036488888888888,"count":17},{"lower":6.036488888888888,"upper":6.5273666666666665,"count":1},{"lower":6.5273666666666665,"upper":7.018244444444445,"count":0},{"lower":7.018244444444445,"upper":7.5091222222222225,"count":0},{"lower":7.5091222222222225,"upper":8.0,"count":1}],"max":8.0,"mean":5.015759354838708,"std_dev":0.5162049427772201,"spec":{"lsl":3,"usl":7},"sigma_within":0.5131058161504164,"sigma_overall":0.5162049427772201},"signals_24h":{"ooc_samples":0}},
    summaryPatch: {"source_version":"81e63d2645f51c0f2ba8c483296550865b74f1e48c287ceb23e305cf0e8c0f72","capability_risk":{"below_target":1},"signals_24h":{"ooc_samples":0,"alerts":{"nelson_1":0}}},
    exploreControl: {"primary":{"chart":"xbar","lower":4.327355664101005,"center":5.01575935483871,"upper":5.704163045576414,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":null},"secondary":{"chart":"s","lower":0.0,"center":0.48231946718139135,"upper":1.0074952390018292,"available":true,"source":"estimated_from_selection","reason":null,"method_version":"spc-monitor-v2","range":null,"excluded_width_mismatch":0}},
    alertPatch: null,
    alertDetailPatch: null,
    pointRows: [
      ["mock-sample-001-000",0,"2026-10-07T23:29:00Z","5.6441,5.7247,5.0332,4.6177,4.4539",[5.6441,5.7247,5.0332,4.6177,4.4539],5.094720000000001,0.5789378740417663,null,null,null,[]],
      ["mock-sample-001-001",1,"2026-10-07T23:34:00Z","5.0157,4.4889,4.2816,5.0997,5.0667",[5.0157,4.4889,4.2816,5.0997,5.0667],4.79052,0.3783344710702423,null,null,null,[]],
      ["mock-sample-001-002",2,"2026-10-07T23:39:00Z","5.2732,4.5430,5.0025,4.9676,4.2471",[5.2732,4.543,5.0025,4.9676,4.2471],4.80668,0.40759616902026957,null,null,null,[]],
      ["mock-sample-001-003",3,"2026-10-07T23:44:00Z","5.2690,5.1604,6.1946,5.1015,4.9276",[5.269,5.1604,6.1946,5.1015,4.9276],5.330620000000001,0.4985364600508173,null,null,null,[]],
      ["mock-sample-001-004",4,"2026-10-07T23:49:00Z","5.6164,5.0994,5.4545,4.8172,5.1091",[5.6164,5.0994,5.4545,4.8172,5.1091],5.219320000000001,0.3167064524129561,null,null,null,[]],
      ["mock-sample-001-005",5,"2026-10-07T23:54:00Z","5.5121,5.3481,5.0642,4.4588,5.2226",[5.5121,5.3481,5.0642,4.4588,5.2226],5.12116,0.4051515555937062,null,null,null,[]],
      ["mock-sample-001-006",6,"2026-10-07T23:59:00Z","5.0384,5.3602,5.1081,5.5441,4.9742",[5.0384,5.3602,5.1081,5.5441,4.9742],5.205,0.23952539531331543,null,null,null,[]],
      ["mock-sample-001-007",7,"2026-10-08T00:04:00Z","5.1010,5.3334,4.4566,4.7992,4.7500",[5.101,5.3334,4.4566,4.7992,4.75],4.88804,0.3379295607075535,null,null,null,[]],
      ["mock-sample-001-008",8,"2026-10-08T00:09:00Z","5.9903,4.9536,5.3261,5.3097,4.8596",[5.9903,4.9536,5.3261,5.3097,4.8596],5.28786,0.44454966314237615,null,null,null,[]],
      ["mock-sample-001-009",9,"2026-10-08T00:14:00Z","4.2246,5.4824,4.7964,5.3590,4.3474",[4.2246,5.4824,4.7964,5.359,4.3474],4.84196,0.5712469763596129,null,null,null,[]],
      ["mock-sample-001-010",10,"2026-10-08T00:19:00Z","4.7810,5.6284,5.7155,4.3488,4.3336",[4.781,5.6284,5.7155,4.3488,4.3336],4.961460000000001,0.6737045999546092,null,null,null,[]],
      ["mock-sample-001-011",11,"2026-10-08T00:24:00Z","4.9779,5.3641,5.0803,5.1518,4.5056",[4.9779,5.3641,5.0803,5.1518,4.5056],5.0159400000000005,0.3184766443555946,null,null,null,[]],
      ["mock-sample-001-012",12,"2026-10-08T00:29:00Z","5.2934,5.5584,4.7822,4.2833,4.6206",[5.2934,5.5584,4.7822,4.2833,4.6206],4.90758,0.5148366070900554,null,null,null,[]],
      ["mock-sample-001-013",13,"2026-10-08T00:34:00Z","5.3808,4.1332,4.9541,4.5045,4.9344",[5.3808,4.1332,4.9541,4.5045,4.9344],4.7814,0.4767996172397791,null,null,null,[]],
      ["mock-sample-001-014",14,"2026-10-08T00:39:00Z","4.8777,5.0079,5.7506,5.2104,5.6669",[4.8777,5.0079,5.7506,5.2104,5.6669],5.3027,0.39029071856758274,null,null,null,[]],
      ["mock-sample-001-015",15,"2026-10-08T00:44:00Z","4.9293,4.7602,5.1894,3.5821,4.9801",[4.9293,4.7602,5.1894,3.5821,4.9801],4.688219999999999,0.6370199109917993,null,null,null,[]],
      ["mock-sample-001-016",16,"2026-10-08T00:49:00Z","5.0801,4.3824,5.2322,4.7204,3.7704",[5.0801,4.3824,5.2322,4.7204,3.7704],4.6370999999999984,0.5859549641397366,null,null,null,[]],
      ["mock-sample-001-017",17,"2026-10-08T00:54:00Z","4.8933,4.5106,4.7397,4.9239,5.6255",[4.8933,4.5106,4.7397,4.9239,5.6255],4.938599999999999,0.4173862120386823,null,null,null,[]],
      ["mock-sample-001-018",18,"2026-10-08T00:59:00Z","5.0516,4.9858,5.1945,4.0940,5.6201",[5.0516,4.9858,5.1945,4.094,5.6201],4.9892,0.55800341844831,null,null,null,[]],
      ["mock-sample-001-019",19,"2026-10-08T01:04:00Z","4.4615,5.2195,4.4366,4.5118,4.8019",[4.4615,5.2195,4.4366,4.5118,4.8019],4.68626,0.3320395202381788,null,null,null,[]],
      ["mock-sample-001-020",20,"2026-10-08T01:09:00Z","5.9479,5.3488,4.6979,4.8578,4.4243",[5.9479,5.3488,4.6979,4.8578,4.4243],5.055339999999999,0.6016184446973015,null,null,null,[]],
      ["mock-sample-001-021",21,"2026-10-08T01:14:00Z","4.9829,4.7135,5.3609,4.3215,4.8327",[4.9829,4.7135,5.3609,4.3215,4.8327],4.8423,0.37968031289494053,null,null,null,[]],
      ["mock-sample-001-022",22,"2026-10-08T01:19:00Z","4.5790,4.6406,5.3556,5.0632,5.2926",[4.579,4.6406,5.3556,5.0632,5.2926],4.986199999999999,0.361080849672203,null,null,null,[]],
      ["mock-sample-001-023",23,"2026-10-08T01:24:00Z","5.5945,5.5748,4.3141,5.2685,4.1194",[5.5945,5.5748,4.3141,5.2685,4.1194],4.974259999999999,0.7068450983065527,null,null,null,[]],
      ["mock-sample-001-024",24,"2026-10-08T01:29:00Z","4.9681,5.9596,4.9032,4.8154,5.0852",[4.9681,5.9596,4.9032,4.8154,5.0852],5.1463,0.46517140926759454,null,null,null,[]],
      ["mock-sample-001-025",25,"2026-10-08T01:34:00Z","5.0090,5.0133,4.6214,5.5409,5.4445",[5.009,5.0133,4.6214,5.5409,5.4445],5.12582,0.37235586070317167,null,null,null,[]],
      ["mock-sample-001-026",26,"2026-10-08T01:39:00Z","4.8939,5.1574,5.3292,5.5161,5.1964",[4.8939,5.1574,5.3292,5.5161,5.1964],5.2186,0.2293507030728267,null,null,null,[]],
      ["mock-sample-001-027",27,"2026-10-08T01:44:00Z","5.3476,4.8684,4.4653,4.7523,5.5096",[5.3476,4.8684,4.4653,4.7523,5.5096],4.988639999999999,0.4314077572320645,null,null,null,[]],
      ["mock-sample-001-028",28,"2026-10-08T01:49:00Z","5.4889,5.0731,4.7163,5.1538,5.8317",[5.4889,5.0731,4.7163,5.1538,5.8317],5.25276,0.42449786571901604,null,null,null,[]],
      ["mock-sample-001-029",29,"2026-10-08T01:54:00Z","5.6772,4.6582,4.9782,4.2741,4.4322",[5.6772,4.6582,4.9782,4.2741,4.4322],4.80398,0.5552276037806478,null,null,null,[]],
      ["mock-sample-001-030",30,"2026-10-08T01:59:00Z","5.0000,5.0000,8.0000,5.0000,5.0000",[5.0,5.0,8.0,5.0,5.0],5.6,1.3416407864998738,null,null,null,[]]
    ]
  },
};

function makeDashboardFixture(scenario = "critical") {
  const selected = SCENARIOS[scenario];
  if (!selected) throw new Error("Unknown mock scenario");
  const card = mergeFixture(CARD_TEMPLATE, selected.cardPatch);
  const summary = mergeFixture(SUMMARY_TEMPLATE, selected.summaryPatch);
  const allPoints = selected.pointRows.map(row => {
    const [sample_id, idx, created_at, raw_samples, values, primary_value,
      secondary_value, validity_reason, primary_reason, secondary_reason, alert_ids] = row;
    return {
      sample_id, idx, created_at, updated_at: created_at, observed_at: created_at,
      time_source: "created_at", measured_at: null, received_at: null,
      raw_samples, values,
      invalid_measurement_positions: values.flatMap((v, i) => v === null ? [i + 1] : []),
      measurements_valid: validity_reason === null, validity_reason,
      width: values.length, n_match: values.length === card.subgroup_size,
      primary_value, primary_reason, secondary_value, secondary_reason,
      alert_ids, case_ids: null, lot_id: null,
      operator_name: "示範操作員", part_number: card.part_number,
      batch_number: "BATCH-DEMO-01", category_information: {}
    };
  });
  card.trend.points = allPoints.filter(p => p.measurements_valid).slice(-24).map(p => ({
    ...p, operator_name: null, part_number: null, batch_number: null, category_information: null
  }));
  const version = summary.source_version;
  const headers = {
    "Content-Type": "application/json",
    "X-SPC-Source-Version": version,
    "X-SPC-As-Of": summary.as_of
  };
  const alerts = selected.alertPatch === null ? [] : [mergeFixture(ALERT, selected.alertPatch)];
  return {
    headers,
    alertHeaders: { ...headers, "X-SPC-Source-Version": `mock-alert-list-${scenario}` },
    alertDetailHeaders: { ...headers, "X-SPC-Source-Version": `mock-alert-detail-${scenario}` },
    summary, cards: [card], cardsCount: { num: 1 },
    alerts, alertsCount: { num: alerts.length },
    alertDetail: selected.alertDetailPatch === null ? null : mergeFixture(ALERT_DETAIL, selected.alertDetailPatch),
    allPoints, exploreControl: clone(selected.exploreControl)
  };
}

function seriesFixture(fixture, {
  offset = 0, limit = 24, pointValidity = "valid", purpose = "official", chartSettingId = null
} = {}) {
  if (!Number.isInteger(offset) || offset < 0 || offset > 2147483647 ||
      !Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !["valid", "all"].includes(pointValidity) || !["official", "explore"].includes(purpose)) {
    throw new Error("Invalid fixture query; HTTP adapter should return the specified 422");
  }
  const sourceCard = chartSettingId === null ? fixture.cards[0] : fixture.cards.find(c => c.chart_setting_id === chartSettingId);
  if (!sourceCard) throw new Error("Unknown card; HTTP adapter should return 404");
  const card = clone(sourceCard);
  const data = fixture.byChart?.[card.chart_setting_id];
  const all = (data?.allPoints ?? fixture.allPoints).filter(p => pointValidity === "all" || p.measurements_valid);
  const end = Math.max(0, all.length - offset);
  const items = all.slice(Math.max(0, end - limit), end);
  const source_version = `mock-series-${card.source_version.slice(0, 16)}-${purpose}-${pointValidity}-${offset}-${limit}`;
  card.statistics.purpose = purpose;
  if (purpose === "explore") card.limits.control = clone(data?.exploreControl ?? fixture.exploreControl);
  return {
    ...card, source_version, purpose,
    points: {
      items: clone(items), offset, limit, total: all.length, validity: pointValidity,
      order: "newest_first_paging_idx_ascending_within_page",
      has_more: offset + items.length < all.length
    }
  };
}

function streamFixture(fixture, sinceVersion = null) {
  const changed = sinceVersion !== fixture.summary.source_version;
  return {
    as_of: fixture.summary.as_of, since_version: sinceVersion,
    source_version: fixture.summary.source_version,
    changed, requires_refresh: changed, filters: clone(fixture.summary.filters)
  };
}

function emptyScopeFixture(fixture) {
  const f = clone(fixture);
  // 此例模擬合法但不匹配的文字篩選；不是拿不存在的 ID 假裝回 200。
  f.summary.filters.station = ["不存在的示範站別"];
  f.summary.source_version = "mock-empty-scope-v1";
  f.headers["X-SPC-Source-Version"] = f.summary.source_version;
  f.summary.counts = { targets: 0, entities: 0, ccms: 0, configuration_incomplete_entities: 0 };
  for (const key of ["status_counts", "sufficiency_counts", "freshness_counts", "capability_risk"]) {
    for (const name of Object.keys(f.summary[key])) f.summary[key][name] = 0;
  }
  f.summary.sample_count = 0;
  for (const name of ["ooc_samples", "nelson_other_samples", "alarm_limit_samples"]) f.summary.signals_24h[name] = 0;
  f.summary.signals_24h.alerts = { nelson_1: 0, nelson_other: 0, alarm_limit: 0 };
  f.cards = []; f.cardsCount = { num: 0 };
  f.alerts = []; f.alertsCount = { num: 0 }; f.alertDetail = null; f.allPoints = [];
  f.alertHeaders = {...f.headers, "X-SPC-Source-Version": "mock-empty-alert-list-v1"};
  f.alertDetailHeaders = {...f.headers, "X-SPC-Source-Version": "mock-empty-alert-detail-v1"};
  return f;
}

function configurationIncompleteFixture() {
  const f = emptyScopeFixture(makeDashboardFixture("healthy"));
  // 合法可讀 Entity 沒有圖設定，因此無卡；此例未使用 chart/status filter。
  f.summary.filters.station = [];
  f.summary.counts.configuration_incomplete_entities = 1;
  f.summary.source_version = "mock-incomplete-scope-v1";
  f.headers["X-SPC-Source-Version"] = f.summary.source_version;
  f.alertHeaders["X-SPC-Source-Version"] = "mock-incomplete-alert-list-v1";
  return f;
}

// 不綁定 MSW 版本。以各 endpoint 所需的 body 回傳，不能回傳整包 fixture。
const fixture = makeDashboardFixture("critical");
const summaryResponseBody = fixture.summary;
const cardsResponseBody = fixture.cards;                 // ARRAY
const cardsCountResponseBody = fixture.cardsCount;       // {num: 1}
const alertsResponseBody = fixture.alerts;               // ARRAY
const alertsCountResponseBody = fixture.alertsCount;     // {num: 1}
const detailResponseBody = fixture.alertDetail;
const seriesResponseBody = seriesFixture(fixture);
const streamUnchangedBody = streamFixture(fixture, fixture.summary.source_version);
const streamChangedBody = streamFixture(fixture, "older-version");

// 每支 response 都需設定自己的版本 header；下列 mock token 只做相等比較。
const seriesHeaders = { ...fixture.headers, "X-SPC-Source-Version": seriesResponseBody.source_version };
const alertHeaders = fixture.alertHeaders;
const alertDetailHeaders = fixture.alertDetailHeaders;


const MULTI_SUMMARY = {
  "as_of": "2026-10-08T02:00:00Z",
  "source_version": "f75b58b60178a493c6152501515ddca5ca4d0f1cd08b045202ec883f7d1b87e2",
  "scope": {
    "tenant_id": "mock-tenant-001",
    "read_all_departments": true,
    "department_id": null
  },
  "filters": {
    "ccm_id": [
      "mock-ccm-001"
    ],
    "entity_id": [],
    "chart_setting_id": [],
    "station": [],
    "part_number": [],
    "status": [],
    "from": null,
    "to": null
  },
  "time_context": {
    "source_timezone": "UTC",
    "observed_at_source": "created_at",
    "measured_at": "SOURCE_NOT_RECORDED",
    "received_at": "SOURCE_NOT_RECORDED",
    "response_timezone": "UTC"
  },
  "counts": {
    "targets": 2,
    "entities": 1,
    "ccms": 1,
    "configuration_incomplete_entities": 0
  },
  "status_counts": {
    "critical": 1,
    "warning": 0,
    "no_data": 0,
    "stale": 0,
    "healthy": 1
  },
  "sufficiency_counts": {
    "no_data": 0,
    "insufficient": 0,
    "preliminary": 2
  },
  "freshness_counts": {
    "fresh": 2,
    "stale": 0,
    "no_data": 0,
    "not_configured": 0
  },
  "capability_risk": {
    "below_target": 1,
    "unavailable": 0,
    "insufficient": 0,
    "policy_missing": 0,
    "policy_invalid": 0,
    "policy_ambiguous": 0
  },
  "signals_24h": {
    "window": {
      "from": "2026-10-07T02:00:00Z",
      "to": "2026-10-08T02:00:00Z"
    },
    "time_basis": "created_at",
    "alert_scope": "entity",
    "ooc_samples": 0,
    "nelson_other_samples": 0,
    "alarm_limit_samples": 0,
    "oos_samples": null,
    "lot_count": null,
    "unmapped_samples": null,
    "unavailable": {
      "oos_samples": "FEATURE_NOT_ENABLED",
      "lot_count": "FEATURE_NOT_ENABLED",
      "unmapped_samples": "FEATURE_NOT_ENABLED"
    },
    "alerts": {
      "nelson_1": 0,
      "nelson_other": 0,
      "alarm_limit": 0
    }
  },
  "sample_count": 31,
  "open_case_count": null,
  "unavailable": {
    "open_case_count": "FEATURE_NOT_ENABLED",
    "oos_samples_24h": "FEATURE_NOT_ENABLED",
    "lot_count_24h": "FEATURE_NOT_ENABLED",
    "unmapped_samples_24h": "FEATURE_NOT_ENABLED",
    "active_workflows": "FEATURE_NOT_ENABLED",
    "quality_event_count": "FEATURE_NOT_ENABLED",
    "report_count": "FEATURE_NOT_ENABLED",
    "void_sample_count": "FEATURE_NOT_ENABLED"
  }
};

function multiChartFixture() {
  const a=makeDashboardFixture("multi_r"), b=makeDashboardFixture("multi_s");
  a.cards.push(b.cards[0]);
  a.cards.sort((x,y)=>[x.ccm_id,x.entity_id,x.chart_setting_id].join(":").localeCompare([y.ccm_id,y.entity_id,y.chart_setting_id].join(":")));
  a.cardsCount={num:2};
  a.summary=clone(MULTI_SUMMARY);
  a.headers["X-SPC-Source-Version"]=a.summary.source_version;
  a.byChart={
    [a.cards[0].chart_setting_id]:{allPoints:a.allPoints,exploreControl:a.exploreControl},
    [b.cards[0].chart_setting_id]:{allPoints:b.allPoints,exploreControl:b.exploreControl}
  };
  return a;
}

function checkDashboardFixtures() {
  const assert=(condition,message)=>{if(!condition) throw new Error(message);};
  for(const name of Object.keys(SCENARIOS)) {
    const f=makeDashboardFixture(name), c=f.cards[0];
    assert(f.summary.counts.targets===f.cardsCount.num,"cards count");
    assert(c.statistics.counts.raw_count===f.allPoints.length,"raw points");
    assert(c.trend.points.length===Math.min(24,c.statistics.counts.valid_count),"trend length");
    assert(c.histogram.bins.reduce((sum,b)=>sum+b.count,0)===c.histogram.total_values,"histogram");
    assert(seriesFixture(f).points.total===c.statistics.counts.valid_count,"series total");
    assert(!streamFixture(f,f.summary.source_version).requires_refresh,"unchanged version");
    assert(streamFixture(f,"older-version").requires_refresh,"changed version");
  }
  const multi=multiChartFixture();
  assert(multi.cardsCount.num===2 && multi.summary.counts.entities===1,"three-ID cards");
  assert(multi.summary.sample_count===31,"shared Entity samples counted once");
  assert(multi.cards.map(c=>c.status).join(",")==="healthy,critical","per-chart status");
  assert(seriesFixture(multi,{chartSettingId:"mock-chart-001-s"}).chart_type==="x_bar_s","correct series");
  assert(emptyScopeFixture(makeDashboardFixture()).cards.length===0,"empty scope");
  return true;
}
checkDashboardFixtures();
```

## 10. 完整監控回應型別

以下是監控 API 的完整回應型別。第 10 節與第 11.1 節的 TypeScript 區塊共同組成完整型別定義，可放在同一個型別模組；若拆成不同檔案，須匯入相互使用的型別，例如 `ISODateTime` 與 `RangeLimitMetadata`。

正常成功回應包含所有列出的欄位；`| null` 表示必須處理 null，不等於欄位可略去。Record／string 型別的原因碼與來源值需容許未識別值並採保守呈現。

`MonitoringError` 另有例外：is_user_message 可省略，detail 可為字串或驗證錯誤陣列；HTTP 非 JSON／網路錯誤不適用這個型別。

本期固定值補充：`refs` 的三個 ID、measured_at、received_at、case_ids、lot_id、void_count 均為 null；allowed_actions 為空陣列、baseline_segments 為空陣列。這些保留欄位不代表相應功能本期會提供。

`NormalizedFilters` 為 summary／stream 回傳的正規化條件，未選多值是空陣列，未選日期是 null。請求不應直接把這個物件 JSON.stringify 放進 query。

```typescript
export type ISODateTime = string; // monitoring: ISO 8601 UTC + Z
export type Status = "critical" | "warning" | "no_data" | "stale" | "healthy";
export interface NumOfData { num: number; }
export interface NormalizedFilters {
  ccm_id: string[]; entity_id: string[]; chart_setting_id: string[];
  station: string[]; part_number: string[]; status: Status[];
  from: ISODateTime | null; to: ISODateTime | null;
}

export interface Availability {
  available: boolean;
  reason: string | null;
}

export interface StatusReason {
  code: string;
  message: string;
  scope: "target" | "entity" | "full_history";
  sample_id: string | null;
  alert_ids: Array<string>;
}

export interface Refs {
  product_id: string | null;
  station_id: string | null;
  unit_id: string | null;
}

export interface Selection {
  from: ISODateTime | null;
  to: ISODateTime | null;
  time_basis: "created_at";
  scope: "selection" | "full_history";
  dedup_keys: Array<string> | null;
  dedup_source: string;
}

export interface Counts {
  raw_count: number;
  valid_count: number;
  invalid_count: number;
  width_mismatch_count: number;
  duplicate_count: number;
  used_count: number;
  observation_count: number;
  within_used_count: number | null;
  within_excluded_count: number | null;
  void_count: number | null;
}

export interface Aggregates {
  mean: number;
  subgroup_mean_avg: number;
  std_dev_overall: number;
  range_avg: number;
  std_dev_avg: number;
  mr_avg: number;
  min: number | null;
  max: number | null;
}

export interface CapabilityValues {
  cp: number | null;
  ca: number | null;
  cpu: number | null;
  cpl: number | null;
  cpk: number | null;
  pp: number | null;
  ppu: number | null;
  ppl: number | null;
  ppk: number | null;
}

export interface CapabilityAvailability {
  cp: Availability;
  ca: Availability;
  cpk: Availability;
  pp: Availability;
  ppk: Availability;
}

export interface CapabilityPolicy {
  target: number | null;
  source: "alert_setting" | null;
  alert_setting_id: string | null;
  status: "ready" | "missing" | "ambiguous" | "invalid";
  policy_hash: string;
}

export interface InvalidSample {
  sample_id: string;
  idx: number;
  reason: string;
}

export interface Statistics {
  purpose: "official" | "explore";
  selection: Selection;
  counts: Counts;
  aggregates: Aggregates | null;
  sigma_within: number | null;
  sigma_overall: number | null;
  capability: CapabilityValues;
  availability: CapabilityAvailability;
  capability_policy: CapabilityPolicy;
  sufficiency: "no_data" | "insufficient" | "preliminary";
  qualification: "not_validated";
  distribution_assumption: "normal_unvalidated";
  invalid_samples: Array<InvalidSample>;
  invalid_samples_truncated: boolean;
  method_version: string;
}

export interface Spec {
  lsl: number | null;
  usl: number | null;
  target: number | null;
  status: "two_sided" | "upper_only" | "lower_only" | "not_configured" | "invalid" | "zero_width";
  source: "stored_spec" | "unavailable";
  reason: string | null;
  limit_id: string | null;
}

export interface ControlLimit {
  chart: "xbar" | "i" | "r" | "s" | "mr";
  lower: number | null;
  center: number | null;
  upper: number | null;
  available: boolean;
  source: "stored_management" | "stored_secondary" | "estimated_from_selection" | "unavailable";
  reason: string | null;
  method_version: string | null;
  range: RangeLimitMetadata | null;
  excluded_width_mismatch: number | null;
}

export interface Control {
  primary: ControlLimit;
  secondary: ControlLimit;
}

export interface AlarmPair {
  lower: number | null;
  upper: number | null;
}

export interface Alarm {
  primary: AlarmPair;
  secondary: AlarmPair;
  source: "stored_alarm";
}

export interface Limits {
  spec: Spec;
  control: Control;
  alarm: Alarm;
  baseline: null;
  baseline_segments: Array<Record<string, unknown>>;
}

export interface Freshness {
  state: "fresh" | "stale" | "no_data" | "not_configured";
  scope: "full_history";
  reason: string | null;
  interval_reason: string | null;
  last_observed_at: ISODateTime | null;
  last_sample_id: string | null;
  last_sample_idx: number | null;
  time_source: "created_at";
  created_at: ISODateTime | null;
  measured_at: ISODateTime | null;
  received_at: ISODateTime | null;
  interval_minutes: number | null;
  threshold_minutes: number | null;
  elapsed_minutes: number | null;
  interval_source: string | null;
}

export interface OosPosition {
  position: number;
  value: number;
  side: "above_usl" | "below_lsl";
  limit: number;
}

export interface OosSpec {
  lsl: number | null;
  usl: number | null;
  status: string;
}

export interface Oos {
  state: "out_of_spec" | "within_spec" | "undeterminable" | "no_data";
  reason: string | null;
  positions: Array<OosPosition>;
  spec: OosSpec;
  spec_source: "current_spec";
  configuration_hash: string;
  evaluated_at: ISODateTime;
}

export interface LatestAlert {
  alert_id: string;
  alert_type: string;
  rule: number | null;
  rule_number: number | null;
  signal_class: string;
  entity_name: string | null;
  direction: string | null;
  actual_value: number | null;
  limit_value: number | null;
  created_at: ISODateTime | null;
  sample_updated_after_alert: boolean;
}

export interface LatestPoint {
  scope: "full_history";
  sample_id: string;
  idx: number;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
  observed_at: ISODateTime | null;
  time_source: "created_at";
  raw_samples: string;
  values: Array<number>;
  primary_value: number | null;
  oos: Oos;
  alerts: Array<LatestAlert>;
  alert_scope: "entity";
}

export interface SeriesPoint {
  sample_id: string;
  idx: number;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
  observed_at: ISODateTime | null;
  time_source: "created_at";
  measured_at: ISODateTime | null;
  received_at: ISODateTime | null;
  raw_samples: string;
  values: Array<number | null>;
  invalid_measurement_positions: Array<number>;
  measurements_valid: boolean;
  validity_reason: string | null;
  width: number;
  n_match: boolean;
  primary_value: number | null;
  primary_reason: string | null;
  secondary_value: number | null;
  secondary_reason: string | null;
  alert_ids: Array<string>;
  case_ids: Array<string> | null;
  lot_id: string | null;
  operator_name: string | null;
  part_number: string | null;
  batch_number: string | null;
  category_information: Record<string, unknown> | null;
}

export interface Trend {
  window: "latest_valid_subgroups";
  size: number;
  total: number;
  points: Array<SeriesPoint>;
}

export interface HistogramBin {
  lower: number;
  upper: number;
  count: number;
}

export interface HistogramSpec {
  lsl: number | null;
  usl: number | null;
}

export interface Histogram {
  available: boolean;
  reason: string | null;
  method_version: string;
  bin_rule: string;
  total_values: number;
  invalid_count: number;
  bins: Array<HistogramBin>;
  min: number | null;
  max: number | null;
  mean: number | null;
  std_dev: number | null;
  zero_variation: boolean;
  spec: HistogramSpec;
  sigma_within: number | null;
  sigma_overall: number | null;
}

export interface TimeWindow {
  from: ISODateTime;
  to: ISODateTime;
}

export interface Signals24h {
  window: TimeWindow;
  time_basis: "created_at";
  alert_scope: "entity";
  ooc_samples: number;
  nelson_other_samples: number;
  alarm_limit_samples: number;
  oos_samples: number | null;
  lot_count: number | null;
  unmapped_samples: number | null;
  unavailable: Record<string, string>;
  alerts: Record<string, number> | null;
}

export interface MonitoringCard {
  ccm_id: string;
  entity_id: string;
  chart_setting_id: string;
  chart_type: string;
  subgroup_size: number;
  ccm_name: string;
  characteristic_name: string;
  measurement_unit: string;
  station: string | null;
  part_number: string;
  plan_fields_source: "ccm";
  refs: Refs;
  workflow_state: null;
  status: Status;
  reasons: Array<StatusReason>;
  as_of: ISODateTime;
  source_version: string;
  data_version: null;
  configuration_hash: string;
  statistics: Statistics;
  limits: Limits;
  freshness: Freshness;
  latest_point: LatestPoint | null;
  trend: Trend;
  histogram: Histogram;
  signals_24h: Signals24h;
  open_case_count: null;
  baseline: null;
  allowed_actions: Array<string>;
  unavailable: Record<string, string>;
}

export interface PointsPage {
  items: Array<SeriesPoint>;
  offset: number;
  limit: number;
  total: number;
  validity: "valid" | "all";
  order: string;
  has_more: boolean;
}

export interface MonitoringSeries extends MonitoringCard {
  purpose: "official" | "explore";
  points: PointsPage;
}

export interface Scope {
  tenant_id: string;
  read_all_departments: boolean;
  department_id: string | null;
}

export interface TimeContext {
  source_timezone: "UTC";
  observed_at_source: "created_at";
  measured_at: string;
  received_at: string;
  response_timezone: "UTC";
}

export interface SummaryCounts {
  targets: number;
  entities: number;
  ccms: number;
  configuration_incomplete_entities: number;
}

export interface MonitoringSummary {
  as_of: ISODateTime;
  source_version: string;
  scope: Scope;
  filters: NormalizedFilters;
  time_context: TimeContext;
  counts: SummaryCounts;
  status_counts: Record<Status, number>;
  sufficiency_counts: Record<"no_data" | "insufficient" | "preliminary", number>;
  freshness_counts: Record<"fresh" | "stale" | "no_data" | "not_configured", number>;
  capability_risk: Record<"below_target" | "unavailable" | "insufficient" | "policy_missing" | "policy_invalid" | "policy_ambiguous", number>;
  signals_24h: Signals24h;
  sample_count: number;
  open_case_count: null;
  unavailable: Record<string, string>;
}

export interface MonitoringStream {
  as_of: ISODateTime;
  since_version: string | null;
  source_version: string;
  changed: boolean;
  requires_refresh: boolean;
  filters: NormalizedFilters;
}

export interface AlertSample {
  idx: number;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
  updated_after_alert: boolean;
}

export interface MonitoringAlert {
  alert_id: string;
  alert_type: string;
  rule: number | null;
  rule_number: number | null;
  entity_name: string | null;
  direction: string | null;
  actual_value: number | null;
  limit_value: number | null;
  description: string;
  created_at: ISODateTime | null;
  signal_class: string;
  severity: "critical" | "warning";
  ccm_id: string;
  entity_id: string;
  chart_setting_id: null;
  alert_scope: "entity";
  sample_id: string;
  sample: AlertSample;
  ccm_name: string;
  characteristic_name: string;
  station: string | null;
  part_number: string;
  evidence: null;
  case: null;
  allowed_actions: Array<string>;
  unavailable: Record<string, string>;
}

export interface CurrentSample {
  relation: "current_value_not_alert_time_snapshot";
  sample_id: string;
  idx: number;
  raw_samples: string;
  values: Array<number | null>;
  invalid_measurement_positions: Array<number>;
  measurements_valid: boolean;
  operator_name: string;
  part_number: string;
  batch_number: string;
  category_information: Record<string, unknown>;
  created_at: ISODateTime | null;
  updated_at: ISODateTime | null;
}

export interface ParentCcm {
  id: string;
  name: string;
  station: string | null;
  part_number: string;
  batch_number: string;
}

export interface ParentEntity {
  id: string;
  characteristic_name: string;
  measurement_unit: string;
}

export interface AlertParents {
  ccm: ParentCcm;
  entity: ParentEntity;
}

export interface MonitoringAlertDetail extends MonitoringAlert {
  current_sample: CurrentSample;
  parents: AlertParents;
}

export interface MonitoringError {
  detail: string | Array<Record<string, unknown>>;
  is_user_message?: boolean | null;
}
```

## 11. 篩選選項、分析與 Excel v2 的型別及 Mock 回應

這一節與監控使用相同 mock ID／資料。既有 API 的時間欄位可能沒有 offset；以下是來源時區 UTC 的示範，不能將所有既有時間字串直接當成瀏覽器本地時間。監控 API 則已回 UTC + Z。

### 11.1 型別

這些是既有 API 的回應型別，不是新增 CRUD 的 request payload。

```typescript
export type ControlChartSource = "api" | "mqtt" | "manual";
export type ControlChartType = "x_bar_mr" | "x_bar_r" | "x_bar_s";
export type ChartLimitType = "x_bar" | "range" | "moving_range" | "std_dev";
export type RangeSourceMode = "auto" | "external";
export type RangeLimitStatus = "unconfigured" | "no_data" | "ready";

export interface RangeLimitMetadata {
  source_mode: RangeSourceMode | null;
  status: RangeLimitStatus | null;
  calculated_at: ISODateTime | null;
  used_sample_count: number | null;
  invalid_sample_count: number | null;
  duplicate_sample_count: number | null;
}

export interface QuantitativeCCMChartLimitInfo extends RangeLimitMetadata {
  id: string;
  entity_name: ChartLimitType;
  ucl: number | null;
  lcl: number | null;
  cl: number | null;
  ucl_management: number | null;
  lcl_management: number | null;
  cl_management: number | null;
  ucl_alarm: number | null;
  lcl_alarm: number | null;
  cl_alarm: number | null;
  sigma_within: number | null;
  cp: number | null;
  ca: number | null;
  cpu: number | null;
  cpl: number | null;
  cpk: number | null;
  pp: number | null;
  ppu: number | null;
  ppl: number | null;
  ppk: number | null;
}

export interface QuantitativeCCMChartSettingInfo {
  id: string;
  chart_type: ControlChartType;
  subgroup_size: number;
  chart_limits: Array<QuantitativeCCMChartLimitInfo>;
}

export interface QuantitativeCCMSamplingSettingInfo {
  id: string;
  num_of_samples: number;
  num_of_digits: number;
  frequency: string;
  sampling_method: string;
}

export interface QuantitativeCCMAlertSettingInfo {
  id: string;
  ca_upper_limit: number;
  cp_upper_limit: number;
  cpk_lower_limit: number;
  alert_upper_limit: number;
  alert_lower_limit: number;
}

export interface QuantitativeCCMEntitySampleInfo {
  id: string;
  idx: number;
  samples: Array<number | null>;
  raw_samples: string;
  invalid_measurement_positions: Array<number>;
  measurements_valid: boolean;
  total_value: number | null;
  mean_value: number | null;
  range_value: number | null;
  std_dev: number | null;
  mr_value: number | null;
  operator_name: string;
  part_number: string;
  batch_number: string;
  category_information: Record<string, unknown>;
  created_at: ISODateTime;
}

export interface QuantitativeCCMEntityInfo {
  id: string;
  order: number | null;
  characteristic_name: string;
  measurement_unit: string;
  manufacturing_information: Record<string, unknown>;
  total_samples_count: number;
  samples_mean_avg: number | null;
  samples_overall_mean: number | null;
  samples_overall_std_dev: number | null;
  samples_range_avg: number | null;
  samples_std_dev_avg: number | null;
  samples_mr_avg: number | null;
  chart_settings: Array<QuantitativeCCMChartSettingInfo>;
  sampling_settings: Array<QuantitativeCCMSamplingSettingInfo>;
  alert_settings: Array<QuantitativeCCMAlertSettingInfo>;
}

export interface QuantitativeCCMBasicInfo {
  id: string;
  source: ControlChartSource;
  name: string;
  part_number: string;
  batch_number: string;
  spec: string | null;
  station: string | null;
  category_information: Record<string, unknown>;
  chatroom_ids: Array<string> | null;
  dedup_keys: Array<string> | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface FilteredChartLimitCapabilityInfo extends RangeLimitMetadata {
  chart_setting_id: string;
  chart_type: ControlChartType;
  subgroup_size: number;
  limit_id: string;
  entity_name: ChartLimitType;
  ucl: number | null;
  lcl: number | null;
  cl: number | null;
  sigma_within: number | null;
  within_used_count: number | null;
  within_excluded_count: number | null;
  cp: number | null;
  ca: number | null;
  cpu: number | null;
  cpl: number | null;
  cpk: number | null;
  pp: number | null;
  ppu: number | null;
  ppl: number | null;
  ppk: number | null;
}

export interface CapabilityIndicesInfo {
  total_samples_count: number;
  samples_mean_avg: number | null;
  samples_overall_mean: number | null;
  samples_overall_std_dev: number | null;
  samples_range_avg: number | null;
  samples_std_dev_avg: number | null;
  samples_mr_avg: number | null;
  chart_limits: Array<FilteredChartLimitCapabilityInfo>;
}

export interface CapabilityAnalysisResponse {
  capability: CapabilityIndicesInfo;
  samples: Array<QuantitativeCCMEntitySampleInfo>;
}

export interface RecommendedLimitsPerChart {
  chart_setting_id: string;
  chart_type: ControlChartType;
  subgroup_size: number;
  sigma_within: number | null;
  within_used_count: number;
  within_excluded_count: number;
  recommended_ucl: number | null;
  recommended_lcl: number | null;
  recommended_cl: number | null;
}

export interface RecommendedLimitsResponse {
  target_index: string;
  target_value: number;
  total_samples_count: number;
  samples_overall_mean: number;
  samples_overall_std_dev: number;
  recommendations: Array<RecommendedLimitsPerChart>;
}
```

### 11.2 CCM 列表與 count

`GET Q/?offset=0&limit=100&order=desc`：

```json
[
  {
    "id": "mock-ccm-001",
    "source": "manual",
    "name": "尺寸管制計畫",
    "part_number": "PART-DEMO-01",
    "batch_number": "BATCH-DEMO-01",
    "spec": "示範雙邊規格",
    "station": "加工站 A",
    "category_information": {},
    "chatroom_ids": [],
    "dedup_keys": null,
    "created_at": "2026-10-06T00:00:00",
    "updated_at": "2026-10-08T01:59:00"
  }
]
```

`GET Q/count`：

```json
{"num": 1}
```

### 11.3 Entity／ChartSetting 選項

`GET Q/mock-ccm-001/entities`：

```json
[
  {
    "total_samples_count": 31,
    "samples_mean_avg": 5.148017419354838,
    "samples_overall_mean": 5.1480174193548365,
    "samples_overall_std_dev": 0.9508320954067729,
    "samples_range_avg": 1.085874193548387,
    "samples_std_dev_avg": 0.4441411799719896,
    "samples_mr_avg": 0.0,
    "id": "mock-entity-001",
    "order": 1,
    "characteristic_name": "長度",
    "measurement_unit": "mm",
    "manufacturing_information": {},
    "chart_settings": [
      {
        "id": "mock-chart-001",
        "chart_type": "x_bar_r",
        "subgroup_size": 5,
        "chart_limits": [
          {
            "entity_name": "x_bar",
            "ucl": 10,
            "lcl": 0,
            "cl": 5,
            "sigma_within": 0.46684187168890245,
            "cp": 3.570088219887252,
            "ca": 0.029603483870967295,
            "cpu": 3.4644011708518896,
            "cpl": 3.6757752689226146,
            "cpk": 3.4644011708518896,
            "pp": 1.7528506607190772,
            "ppu": 1.7009601744562657,
            "ppl": 1.8047411469818888,
            "ppk": 1.7009601744562657,
            "source_mode": null,
            "status": null,
            "calculated_at": null,
            "used_sample_count": null,
            "invalid_sample_count": null,
            "duplicate_sample_count": null,
            "id": "mock-limit-001-primary",
            "ucl_management": 9.0,
            "lcl_management": 1.0,
            "cl_management": 5.0,
            "ucl_alarm": null,
            "lcl_alarm": null,
            "cl_alarm": null
          },
          {
            "entity_name": "range",
            "ucl": 2.5,
            "lcl": 0.0,
            "cl": 1.0,
            "sigma_within": 0.46684187168890245,
            "cp": null,
            "ca": null,
            "cpu": null,
            "cpl": null,
            "cpk": null,
            "pp": null,
            "ppu": null,
            "ppl": null,
            "ppk": null,
            "source_mode": "external",
            "status": "ready",
            "calculated_at": null,
            "used_sample_count": null,
            "invalid_sample_count": null,
            "duplicate_sample_count": null,
            "id": "mock-limit-001-secondary",
            "ucl_management": null,
            "lcl_management": null,
            "cl_management": null,
            "ucl_alarm": null,
            "lcl_alarm": null,
            "cl_alarm": null
          }
        ]
      }
    ],
    "sampling_settings": [
      {
        "id": "mock-sampling-001",
        "num_of_samples": 5,
        "num_of_digits": 4,
        "frequency": "5 min",
        "sampling_method": "manual"
      }
    ],
    "alert_settings": [
      {
        "id": "mock-policy-001",
        "ca_upper_limit": 1.0,
        "cp_upper_limit": 10.0,
        "cpk_lower_limit": 1.33,
        "alert_upper_limit": 9.0,
        "alert_lower_limit": 1.0
      }
    ]
  }
]
```

### 11.4 Capability 與樣本分頁

`GET E/samples/capability?offset=0&limit=10&order=desc`：以下 E 指向 mock-ccm-001 / mock-entity-001。統計使用 31 組，回傳 samples 只是最新 10 組。

```json
{
  "capability": {
    "total_samples_count": 31,
    "samples_mean_avg": 5.148017419354838,
    "samples_overall_mean": 5.1480174193548365,
    "samples_overall_std_dev": 0.9508320954067729,
    "samples_range_avg": 1.085874193548387,
    "samples_std_dev_avg": 0.4441411799719896,
    "samples_mr_avg": 0.0,
    "chart_limits": [
      {
        "source_mode": null,
        "status": null,
        "calculated_at": null,
        "used_sample_count": null,
        "invalid_sample_count": null,
        "duplicate_sample_count": null,
        "chart_setting_id": "mock-chart-001",
        "chart_type": "x_bar_r",
        "subgroup_size": 5,
        "limit_id": "mock-limit-001-primary",
        "entity_name": "x_bar",
        "ucl": 10,
        "lcl": 0,
        "cl": 5,
        "sigma_within": 0.46684187168890245,
        "within_used_count": 31,
        "within_excluded_count": 0,
        "cp": 3.570088219887252,
        "ca": 0.029603483870967295,
        "cpu": 3.4644011708518896,
        "cpl": 3.6757752689226146,
        "cpk": 3.4644011708518896,
        "pp": 1.7528506607190772,
        "ppu": 1.7009601744562657,
        "ppl": 1.8047411469818888,
        "ppk": 1.7009601744562657
      },
      {
        "source_mode": "external",
        "status": "ready",
        "calculated_at": null,
        "used_sample_count": null,
        "invalid_sample_count": null,
        "duplicate_sample_count": null,
        "chart_setting_id": "mock-chart-001",
        "chart_type": "x_bar_r",
        "subgroup_size": 5,
        "limit_id": "mock-limit-001-secondary",
        "entity_name": "range",
        "ucl": 2.5,
        "lcl": 0.0,
        "cl": 1.0,
        "sigma_within": 0.46684187168890245,
        "within_used_count": 31,
        "within_excluded_count": 0,
        "cp": null,
        "ca": null,
        "cpu": null,
        "cpl": null,
        "cpk": null,
        "pp": null,
        "ppu": null,
        "ppl": null,
        "ppk": null
      }
    ]
  },
  "samples": [
    {
      "id": "mock-sample-001-030",
      "idx": 30,
      "samples": [
        9.6,
        9.8,
        9.7,
        9.9,
        9.5
      ],
      "raw_samples": "9.6000,9.8000,9.7000,9.9000,9.5000",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 48.5,
      "mean_value": 9.7,
      "range_value": 0.40000000000000036,
      "std_dev": 0.15811388300841925,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:59:00"
    },
    {
      "id": "mock-sample-001-029",
      "idx": 29,
      "samples": [
        5.6772,
        4.6582,
        4.9782,
        4.2741,
        4.4322
      ],
      "raw_samples": "5.6772,4.6582,4.9782,4.2741,4.4322",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 24.0199,
      "mean_value": 4.80398,
      "range_value": 1.4031000000000002,
      "std_dev": 0.5552276037806478,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:54:00"
    },
    {
      "id": "mock-sample-001-028",
      "idx": 28,
      "samples": [
        5.4889,
        5.0731,
        4.7163,
        5.1538,
        5.8317
      ],
      "raw_samples": "5.4889,5.0731,4.7163,5.1538,5.8317",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 26.263800000000003,
      "mean_value": 5.25276,
      "range_value": 1.1153999999999993,
      "std_dev": 0.42449786571901604,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:49:00"
    },
    {
      "id": "mock-sample-001-027",
      "idx": 27,
      "samples": [
        5.3476,
        4.8684,
        4.4653,
        4.7523,
        5.5096
      ],
      "raw_samples": "5.3476,4.8684,4.4653,4.7523,5.5096",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 24.943199999999997,
      "mean_value": 4.988639999999999,
      "range_value": 1.0442999999999998,
      "std_dev": 0.4314077572320645,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:44:00"
    },
    {
      "id": "mock-sample-001-026",
      "idx": 26,
      "samples": [
        4.8939,
        5.1574,
        5.3292,
        5.5161,
        5.1964
      ],
      "raw_samples": "4.8939,5.1574,5.3292,5.5161,5.1964",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 26.093,
      "mean_value": 5.2186,
      "range_value": 0.6221999999999994,
      "std_dev": 0.2293507030728267,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:39:00"
    },
    {
      "id": "mock-sample-001-025",
      "idx": 25,
      "samples": [
        5.009,
        5.0133,
        4.6214,
        5.5409,
        5.4445
      ],
      "raw_samples": "5.0090,5.0133,4.6214,5.5409,5.4445",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 25.6291,
      "mean_value": 5.12582,
      "range_value": 0.9194999999999993,
      "std_dev": 0.37235586070317167,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:34:00"
    },
    {
      "id": "mock-sample-001-024",
      "idx": 24,
      "samples": [
        4.9681,
        5.9596,
        4.9032,
        4.8154,
        5.0852
      ],
      "raw_samples": "4.9681,5.9596,4.9032,4.8154,5.0852",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 25.7315,
      "mean_value": 5.1463,
      "range_value": 1.1441999999999997,
      "std_dev": 0.46517140926759454,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:29:00"
    },
    {
      "id": "mock-sample-001-023",
      "idx": 23,
      "samples": [
        5.5945,
        5.5748,
        4.3141,
        5.2685,
        4.1194
      ],
      "raw_samples": "5.5945,5.5748,4.3141,5.2685,4.1194",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 24.871299999999998,
      "mean_value": 4.974259999999999,
      "range_value": 1.4751000000000003,
      "std_dev": 0.7068450983065527,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:24:00"
    },
    {
      "id": "mock-sample-001-022",
      "idx": 22,
      "samples": [
        4.579,
        4.6406,
        5.3556,
        5.0632,
        5.2926
      ],
      "raw_samples": "4.5790,4.6406,5.3556,5.0632,5.2926",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 24.930999999999997,
      "mean_value": 4.986199999999999,
      "range_value": 0.7766000000000002,
      "std_dev": 0.361080849672203,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:19:00"
    },
    {
      "id": "mock-sample-001-021",
      "idx": 21,
      "samples": [
        4.9829,
        4.7135,
        5.3609,
        4.3215,
        4.8327
      ],
      "raw_samples": "4.9829,4.7135,5.3609,4.3215,4.8327",
      "invalid_measurement_positions": [],
      "measurements_valid": true,
      "total_value": 24.2115,
      "mean_value": 4.8423,
      "range_value": 1.0393999999999997,
      "std_dev": 0.37968031289494053,
      "mr_value": 0.0,
      "operator_name": "示範操作員",
      "part_number": "PART-DEMO-01",
      "batch_number": "BATCH-DEMO-01",
      "category_information": {},
      "created_at": "2026-10-08T01:14:00"
    }
  ]
}
```

`GET E/samples/capability/count`：

```json
{"num": 31}
```

### 11.5 推薦規格

`GET E/samples/capability/recommended-limits?target_index=cpk&target_value=1.33`：

```json
{
  "target_index": "cpk",
  "target_value": 1.33,
  "total_samples_count": 31,
  "samples_overall_mean": 5.1480174193548365,
  "samples_overall_std_dev": 0.9508320954067729,
  "recommendations": [
    {
      "chart_setting_id": "mock-chart-001",
      "chart_type": "x_bar_r",
      "subgroup_size": 5,
      "sigma_within": 0.46684187168890245,
      "within_used_count": 31,
      "within_excluded_count": 0,
      "recommended_ucl": 7.010716487393557,
      "recommended_lcl": 3.2853183513161155,
      "recommended_cl": 5.1480174193548365
    }
  ]
}
```

另一個獨立 mock 情境：同一 Entity 額外有 n=6 的圖設定，但樣本均為寬度 5。HTTP 200 中只有該圖無法估計；前端仍顯示其他圖的推薦結果。此情境使用下列完整 body，不應直接當作基本一張卡 fixture 的追加資料：

```json
{
  "target_index": "cpk",
  "target_value": 1.33,
  "total_samples_count": 31,
  "samples_overall_mean": 5.1480174193548365,
  "samples_overall_std_dev": 0.9508320954067729,
  "recommendations": [
    {
      "chart_setting_id": "mock-chart-001",
      "chart_type": "x_bar_r",
      "subgroup_size": 5,
      "sigma_within": 0.46684187168890245,
      "within_used_count": 31,
      "within_excluded_count": 0,
      "recommended_ucl": 7.010716487393557,
      "recommended_lcl": 3.2853183513161155,
      "recommended_cl": 5.1480174193548365
    },
    {
      "chart_setting_id": "mock-chart-width6",
      "chart_type": "x_bar_r",
      "subgroup_size": 6,
      "sigma_within": null,
      "within_used_count": 0,
      "within_excluded_count": 31,
      "recommended_ucl": null,
      "recommended_lcl": null,
      "recommended_cl": null
    }
  ]
}
```

### 11.6 可用於下載測試的 XLSX Blob

以下是一個有效、僅一格「Mock download」的 XLSX；只驗證 binary 下載流程，不代表正式 Excel 版型、圖表或報表內容。MSW handler 回 HTTP 200 並使用 v2 的 Content-Type；正式接線後移除本 fixture。

```javascript
const xlsxBase64 = "UEsDBBQAAAAIAAAAR129XP2Q8gAAABwCAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbK2RvU7DMBDHX8XyWsVOOyCEknQodASG8gCHc0ms+Es+t4S3x0kLAyqwMJ3s/8fvZFfbyRp2wkjau5qvRckZOuVb7fqavxz2xS3fNtXhPSCxbHVU8yGlcCclqQEtkPABXVY6Hy2kfIy9DKBG6FFuyvJGKu8SulSkuYM31T12cDSJPUz5+oyNaIiz3dk4s2oOIRitIGVdnlz7jVJcCCInFw8NOtAqG7i8SpiVnwGX3FN+h6hbZM8Q0yPY7JKTkW8+jq/ej+L3kitb+q7TCluvjjZHBIWI0NKAmKwRyxQWtFv9zV/MJJex/udFvvo/95DLdzcfUEsDBBQAAAAIAAAAR10cSfe+pAAAABYBAAALAAAAX3JlbHMvLnJlbHONz8EOwiAMBuBXIb07pgdjzNguxmRXMx8AWcfIBiWAOt9ejs548Nj0/7+mVbPYmT0wRENOwLYogaFT1BunBVy78+YATV1dcJYpJ+JofGS54qKAMSV/5DyqEa2MBXl0eTNQsDLlMWjupZqkRr4ryz0PnwasTdb2AkLbb4F1L4//2DQMRuGJ1N2iSz9OfCWyLIPGJGCZ+ZPCdCOaiowCryu+erB+A1BLAwQUAAAACAAAAEddjEPl8a4AAAAIAQAADwAAAHhsL3dvcmtib29rLnhtbI2Puw7CMAxFfyXyDikMCFV9LAipAxt8QEjdNmoTR3Z4fD4Rj53J9rV97Fu1T7+oO7I4CjVs1gUoDJZ6F8YaLufjag9tUz2I5yvRrPJ0kBqmlGKptdgJvZE1RQy5MxB7k3LJo5bIaHqZEJNf9LYodtobF+BDKPkfBg2Ds3gge/MY0gfCuJiUf5XJRYGmel+Qb1TBeKzhRHYG9Va6PpsCxaXLCXf9BnRT6d+S/vlqXlBLAwQUAAAACAAAAEdd8KZigaYAAAAXAQAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxzjc9LCsIwEADQq4TZ22ldiEjTbkToVuoBQjpNSpsPSfzd3uBCLLhwNczvDVO3D7OwG4U4OcuhKkpgZKUbJqs4XPrTZg9tU59pESlPRD35yPKKjRx0Sv6AGKUmI2LhPNncGV0wIuU0KPRCzkIRbstyh+HbgLXJuoFD6IYKWP/09I/txnGSdHTyasimHyfw7sIcNVHKqAiKEodPKeI7VEVWAZsaVx82L1BLAwQUAAAACAAAAEddsyeEsKkAAADgAAAAGAAAAHhsL3dvcmtzaGVldHMvc2hlZXQxLnhtbE2OwQrCMAyGX6X07jI9iEhXEcSbJ/UBSle3sjUZbXA+vtkO4iEh+f7kT8zpk0b1DrlEwkZvq1qrgJ7aiF2jn4/r5qBP1syUh9KHwErGsTS6Z56OAMX3IblS0RRQlBfl5Fja3EGZcnDtupRG2NX1HpKLqK1Z2cWxsybTrLKcFeqX4rzVihsdcYwY7pyFx2IN2xv5QbU040iuNcDWwCKAlxATyX+u8HvXfgFQSwECFAMUAAAACAAAAEddvVz9kPIAAAAcAgAAEwAAAAAAAAAAAAAAgAEAAAAAW0NvbnRlbnRfVHlwZXNdLnhtbFBLAQIUAxQAAAAIAAAAR10cSfe+pAAAABYBAAALAAAAAAAAAAAAAACAASMBAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAAAAR12MQ+XxrgAAAAgBAAAPAAAAAAAAAAAAAACAAfABAAB4bC93b3JrYm9vay54bWxQSwECFAMUAAAACAAAAEdd8KZigaYAAAAXAQAAGgAAAAAAAAAAAAAAgAHLAgAAeGwvX3JlbHMvd29ya2Jvb2sueG1sLnJlbHNQSwECFAMUAAAACAAAAEddsyeEsKkAAADgAAAAGAAAAAAAAAAAAAAAgAGpAwAAeGwvd29ya3NoZWV0cy9zaGVldDEueG1sUEsFBgAAAAAFAAUARQEAAIgEAAAAAA==";
const xlsxBytes = Uint8Array.from(atob(xlsxBase64), c => c.charCodeAt(0));
const xlsxBlob = new Blob([xlsxBytes], {
  type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
});
```

## 12. 前端 Mock／聯調驗收清單

這份文件的資料型別與固定 fixture 可支援先行開發；真正的 mock handler 還應覆蓋下列互動，避免只驗證 happy path。

| 項目 | 需要確認 |
|---|---|
| 基本畫面 | summary、圖牆、矩陣、主副圖、histogram、能力、資料充分性、時間都能呈現 |
| 三圖型 | I-MR／X̄-R／X̄-S 均使用同一 DTO，圖名／副圖值正確 |
| 三 ID | 同一 Entity 兩個 ChartSetting 同時存在時，key、選擇、快取、明細不覆蓋；使用 multiChartFixture 確認；不可沿用同一 chart_setting_id |
| 分頁 | cards/alerts 是 array；count 取 num；超過末頁是 []；series 最新頁與較舊頁順序正確 |
| 篩選 | 多值 OR、跨欄 AND、站別料號精確文字、空交集、錯誤父子 ID、無權限 ID；取消篩選後可還原 |
| 樣本期間 | 固定 from/to、時區 offset、含起不含迄；日期限制不截斷完整歷史 latest/freshness |
| 狀態 | 五種 status，含多原因與 freshness=stale 同時存在的卡；前端不自行覆寫 status |
| OOS | 規格內 Nelson critical、讀取時 OOS critical 但 alerts 空、單邊規格、等於規格不算 OOS |
| 數值 | null 不變 0；0 與負 Cpk 不消失；available=false 的相容數字不當合格能力顯示 |
| 非法資料／寬度 | 非法值位置保留，trend 可部分呈現；寬度不符只讓相應副圖值缺失；within 無法估計與零變異分開；within 計數為去重後數量，I-MR used 為配對數 |
| 未設定資料 | 沒有圖設定的 Entity 只反映設定不完整；R 尚未就緒、規格未設定、Cpk 政策缺失／歧義、間隔無法判讀都可顯示 |
| 點位明細 | valid/all 切換重設頁碼；MR 跨頁不重算；idx 不假定從 1 開始或完全連續 |
| 警報 | Entity 層級關聯、警報時間期間、沒有 evidence／case、樣本曾修改提示、未知圖 ID 不補值 |
| 刷新 | stream 變／不變、同時僅一輪、手動與自動不疊加、切 scope 舊回應不覆蓋、明細依其 scope 刷新 |
| 刷新失敗 | 保留舊圖與時間；MONITOR_BUSY 退避；失敗區塊後續仍可重試；silentFail 不當成功空資料；401/403 沿平台身份處理 |
| Header | request helper 使用第 2.3 節的完整回應讀法；空列表也讀得到版本；Retry-After 可跨來源讀取；helper 丟失錯誤 header 時以 10 秒退避 |
| 既有分析 | capability 與 samples 分頁口徑分開；單圖推薦 null 不蓋掉其他圖；不把試算當已套用；規格缺失時 explore 管制線仍可能可用 |
| Excel v2 | 兩個 v2 URL、Blob 下載、錯誤 Blob JSON、檔名 fallback；不呼叫舊 export |
| Mock 切正式 | 關閉對應 MSW 攔截後沿相同 API service／DTO 取得真實後端；不可在 API 失敗時偷偷回退假資料 |
| 權限與上線 | 沿既有 SPC 認證與角色；用不同既有使用者實際確認列表／明細範圍；mock 的可見資料不代表已驗證權限 |

提供串接環境後，依同一份驗收清單核對真實回應、身份權限與畫面流程。若聯調期間契約有調整，會直接更新本文件中的對應規格與範例，維持單一完整文件。

## 13. 版本紀錄

| 版本 | 內容 |
|---|---|
| 0.1 / 2026-10-07 | 初版前端交接：八支監控 GET、完整 DTO、查詢白名單、三 ID、10 秒輪詢、九種完整 mock 情境、空集合、既有分析與推薦、Excel v2、錯誤與聯調檢核。已包含 within 計數與 nullable 推薦、MONITOR_BUSY 等目前修正 |

正式串接時會核對實際部署版本及其 OpenAPI，若路徑、欄位、null 語意或錯誤行為有變動，再更新本文件並列出前端需要調整的差異。
