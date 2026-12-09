# 08 API 規格文件 (API Specification)

本文件定義 SPC 系統中「Quantitative 定量管制」相關接口的通訊協議、調用流程與實作範例，內容與後端現行實作同步。

> - 欄位級 JSON 結構、型別與限制請參閱 **[09 JSON 格式規範](./09_JSON_格式規範.md)**。
> - 取得 Token 與可執行對接範例請參閱 **[11 對接快速指南](./11_對接快速指南.md)**。

---

## 第一部分：API 目錄 (API Index)

### 1.1 資源列表

| # | Resource（資源）| 功能說明 |
| :--- | :--- | :--- |
| 1 | **Control Plans 管制計畫** | 建立、管理 SPC 計畫（名稱、料號、批號、站別、層別資訊） |
| 2 | **Entities 管制項目** | 管制項目（如厚度、長度）及其排序 |
| 3 | **Chart Settings 管制圖設定** | 管制圖類型（X̄-R/X̄-S/X̄-MR）與界限（含能力指標） |
| 4 | **Sampling Settings 抽樣設定** | 樣本數、精度、抽樣頻率、方法 |
| 5 | **Alert Settings 警示設定** | Ca/Cp/Cpk 臨界值與警示界限 |
| 6 | **Samples 抽樣資料** | 樣本 CRUD、批量建立、計數、層別值 |
| 7 | **Capability 能力分析** | 依篩選集計算 Cp/Cpk/Pp/Ppk 與建議界限 |
| 8 | **Sample Alerts 樣本警報紀錄** | 查詢已觸發警報（Nelson Rules、界限超標）與計數 |
| 9 | **Nelson Rules Settings 尼爾森法則** | 8 種法則啟閉與參數 |
| 10 | **All-in-One 批量匯入** | 自動化一鍵匯入與規格比對預覽 |
| 11 | **Export 匯出** | Excel 匯出（v1 / v2） |
| 12 | **Import Presets 匯入預設** | 匯入預設設定（命名鍵、綁定站別、預設界限等） |
| 13 | **Permissions 權限** | SPC 角色權限查詢與管理 |
| 14 | **Dictionary 辭庫** | 站別、單位、產品等辭庫的關鍵字搜尋與批量刪除（Base Path 不同，見 §3.14） |

### 1.2 資源層級

```
Quantitative CCM（管制計畫）
├── QuantitativeCCMEntity（管制項目）
│   ├── QuantitativeCCMChartSetting（管制圖設定）
│   │   └── QuantitativeCCMChartLimit（管制界限 + 能力指標）
│   ├── QuantitativeCCMSamplingSetting（抽樣設定）
│   ├── QuantitativeCCMAlertSetting（警示設定）
│   └── QuantitativeCCMEntitySample（樣本資料）
│       └── QuantitativeCCMSampleAlert（樣本警報）
└── QuantNelsonRulesSetting（尼爾森法則）
```

### 1.3 批量匯入方式

| 方式 | 說明 | 適用場景 |
| :--- | :--- | :--- |
| **Method 1: 逐步建立** | 依序建立 CCM → Entity → Settings → Samples | 需細部控制 |
| **Method 2: All-in-One** | 一鍵匯入，系統自動建立所有資源 | 大量資料一次性匯入 |

> **Base Path**: `/private/ccm/quantitative`（以下各端點 Path 皆為相對此前綴）

---

## 第二部分：存取控制與權限模型

所有 `/private` 端點皆需帶 Bearer Token（取得方式見 [11](./11_對接快速指南.md)）。除認證外，Quantitative CCM 另有 **SPC 角色** 與 **部門級資料隔離**。

### 2.0.1 SPC 角色

| 角色 (`role`) | 說明 | 寫入權限 |
| :--- | :--- | :--- |
| `system_admin` | 系統管理者 | ✓ |
| `quality_staff` | 品保人員 | ✓ |
| `line_operator` | 線上操作員 | ✓ |
| `viewer` | 唯讀檢視者 | ✗（唯讀） |

- 未設定權限者，預設視為 `viewer`（唯讀）。
- **匯入預設 (Import Presets)** 寫入僅限 `system_admin`、`quality_staff`。
- 權限不足時回傳 `403 Forbidden`。

### 2.0.2 部門級資料隔離

- 每筆計畫（CCM）與管制項目（Entity）綁定建立者的 `department_id`；**匯入預設（Import Presets）為租戶層級，不分部門**。
- 一般使用者**只能存取自己部門**的資料；跨部門資料不會出現在清單，存取會被拒。
- **精確比對**：部門比對為精確相等。既有 `department_id` 為 NULL 的歷史資料，對「已設定部門」的使用者**不可見**；無部門的使用者則只看得到 NULL 記錄。遷移上線前若要保留歷史資料可見，需先回填 `department_id`。
- 具跨部門讀取權限者（系統最高層級）方可讀取所有部門資料。
- 能力分析端點（§3.7 的 capability、capability/count、recommended-limits）跟樣本清單一樣套用部門可見範圍，看不到的 `entity_id` 回 `404`。
- 因此「查不到某筆資料」或「回傳清單較少」可能是部門隔離所致，並非資料不存在。

---

## 第三部分：API 詳細規格

### 3.1 Control Plans 管制計畫

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/` | 取得 CCM 清單（`offset`/`limit`≤100/`order`=asc\|desc） |
| 2 | GET | `/count` | 取得 CCM 總數 |
| 3 | GET | `/{ccm_id}` | 取得單一 CCM（含 entities） |
| 4 | POST | `/` | 建立 CCM |
| 5 | PUT | `/{ccm_id}` | 更新 CCM（部分更新） |
| 6 | DELETE | `/{ccm_id}` | 刪除 CCM（硬刪除，連帶移除設定與樣本） |

**建立 CCM — Request**（`CreateQuantitativeCCMPayload`）：
```json
{
  "source": "manual",
  "name": "A線_厚度",
  "part_number": "PN-001",
  "batch_number": "BN-2026",
  "spec": "10.0±0.5",
  "station": "Station-A",
  "category_information": { "線別": "A線", "班別": "早班" },
  "chatroom_ids": ["chatroom-uuid"],
  "timestamp_key": "檢驗時間"
}
```
> `source` 為列舉：`api` / `mqtt` / `manual`。`category_information` 此處為**物件**（鍵值對）。
>
> **時間層別 `timestamp_key`**（選填）：指定哪一個層別是檢驗時間。省略、`null` 或空白＝這個計畫沒有時間層別。有時間層別時，每一筆樣本都要帶得出合法的檢驗時間（格式見 [§3.10 時間格式](#import-time-format)）。計畫**有樣本後就不能改** `timestamp_key`，改了回 `422 TIMESTAMP_KEY_LOCKED`；回傳的 `timestamp_key_editable` 表示目前能不能改。
>
> **計畫的識別**：資料庫對計畫名稱**沒有唯一限制**，`POST /` 可以建出同名計畫。All-in-One 匯入找既有計畫時，比對的是「同租戶 + 計畫名稱 + 站別 + 匯入者的部門」，四者都相同才寫進同一個計畫。
>
> **計畫清單 `GET /`、`GET /count`**：可帶 `keyword`（也會比對樣本的料號、批號）、`station`、`control_item`、`chart_type` 篩選；`GET /` 另可帶 `sort_by`（`created_at` 預設、`updated_at`、`samples_updated_at`、`sample_group_count`、`name`、`station`）。清單的 `updated_at` 是設定最後變動時間，`samples_updated_at` 是樣本最後變動時間。

**Response**（`QuantitativeCCMInfo`，節錄）：
```json
{
  "id": "ccm-uuid", "source": "manual", "name": "A線_厚度",
  "part_number": "PN-001", "batch_number": "BN-2026",
  "spec": "10.0±0.5", "station": "Station-A",
  "category_information": { "線別": "A線" },
  "chatroom_ids": ["chatroom-uuid"],
  "created_at": "2026-04-14T10:00:00", "updated_at": "2026-04-14T10:00:00",
  "entities": []
}
```

---

### 3.2 Entities 管制項目

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/entities` | 取得 Entity 清單 |
| 2 | POST | `/{ccm_id}/entities` | 建立 Entity（基本，不含設定） |
| 3 | POST | `/{ccm_id}/entities/with-settings` | 一次建立 Entity + 所有設定 |
| 4 | PUT | `/{ccm_id}/entities/{entity_id}` | 更新 Entity（部分更新） |
| 5 | DELETE | `/{ccm_id}/entities/{entity_id}` | 刪除 Entity |
| 6 | PUT | `/{ccm_id}/entities/reorder` | 全量重新排序（傳入完整 `entity_ids` 順序） |
| 7 | PUT | `/{ccm_id}/entities/swap-order` | 交換兩個 Entity 的順序 |

**建立 Entity（基本）— Request**（`CreateQuantitativeCCMEntityPayload`）：
```json
{
  "characteristic_name": "鎳層厚度",
  "measurement_unit": "μm",
  "manufacturing_information": {}
}
```

> **量測單位 `measurement_unit` 選填**：
>
> | 寫法 | 建立 | 更新（PUT） |
> | :--- | :--- | :--- |
> | 省略 | 存 `null` | 不改 |
> | `null` | 存 `null` | 清空（存 `null`） |
> | 空白字串 | 存 `null` | 清空（存 `null`） |
> | 有值 | 存該值 | 改成該值 |
>
> All-in-One 匯入新建的管制項目，單位一律是 `null`，之後再到設定頁從單位辭庫挑。

**建立 Entity（含所有設定）— Request**（`CreateQuantitativeCCMEntityWithSettingsPayload`）：
```json
{
  "characteristic_name": "鎳層厚度",
  "measurement_unit": "μm",
  "manufacturing_information": {},
  "chart_settings": [
    {
      "chart_type": "x_bar_r",
      "subgroup_size": 5,
      "limits": [
        { "entity_name": "x_bar", "ucl": 10.5, "lcl": 9.5, "cl": 10.0 },
        { "entity_name": "range", "ucl": 1.5, "lcl": 0, "cl": 0.5 }
      ]
    }
  ],
  "sampling_settings": [
    { "num_of_samples": 5, "num_of_digits": 2, "frequency": "每2小時", "sampling_method": "隨機抽樣" }
  ],
  "alert_settings": [
    { "ca_upper_limit": 10.0, "cp_upper_limit": 2.0, "cpk_lower_limit": 1.33, "alert_upper_limit": 10.8, "alert_lower_limit": 9.2 }
  ]
}
```

**交換順序 — Request**（`SwapEntityOrderPayload`）：
```json
{ "entity_id_1": "entity-a", "entity_id_2": "entity-b" }
```

**重新排序 — Request**（`ReorderEntitiesPayload`）：
```json
{ "entity_ids": ["entity-id-1", "entity-id-2", "entity-id-3"] }
```

> Entity 回傳另含 `chart_setting_editable`（沒有樣本時才是 `true`）、`inferred_chart_type`／`inferred_subgroup_size`（依現有樣本推出的圖型與 n；沒有樣本或樣本的 n 不一致時是 `null`）。
>
> Entity 回傳（`QuantitativeCCMEntityInfo`）含彙總統計：`total_samples_count`、`samples_mean_avg`（X̄̄）、`samples_overall_mean`、`samples_overall_std_dev`、`samples_range_avg`（R̄）、`samples_std_dev_avg`（S̄）、`samples_mr_avg`（MR̄），及巢狀 `chart_settings`/`sampling_settings`/`alert_settings`。

---

### 3.3 Chart Settings 管制圖設定

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/entities/{entity_id}/chart-settings` | 取得清單 |
| 2 | POST | `/{ccm_id}/entities/{entity_id}/chart-settings` | 建立 |
| 3 | PUT | `.../chart-settings/{setting_id}` | 更新 |
| 4 | DELETE | `.../chart-settings/{setting_id}` | 刪除 |
| 5 | POST | `.../chart-settings/{setting_id}/limits` | 建立管制界限 |
| 6 | PUT | `.../chart-settings/{setting_id}/limits/{limit_id}` | 更新管制界限 |
| 7 | DELETE | `.../chart-settings/{setting_id}/limits/{limit_id}` | 刪除管制界限 |

**建立 Chart Setting — Request**：
```json
{ "chart_type": "x_bar_r", "subgroup_size": 5 }
```

> **chart_type 與 subgroup_size (n)**：
> - `x_bar_mr`：X̄-MR 圖（n=1）
> - `x_bar_r`：X̄-R 圖（2≤n≤10）
> - `x_bar_s`：X̄-S 圖（n>10）
>
> **有樣本後鎖住圖型與 n**：管制項目一旦有樣本，`PUT` 改 `chart_type` 或 `subgroup_size` 會回 `422 CHART_SETTING_LOCKED`（界限仍可改）。要換 n，請建新的管制項目。對已有樣本的管制項目**新建**管制圖設定時，圖型和 n 必須跟樣本推出來的一樣，否則回 `CHART_SETTING_MISMATCH`。

**建立 Chart Limit — Request**（`CreateQuantitativeCCMChartLimitPayload`）：
```json
{
  "entity_name": "x_bar",
  "ucl": 10.5, "lcl": 9.5, "cl": 10.0,
  "ucl_management": 10.3, "lcl_management": 9.7, "cl_management": 10.0,
  "ucl_alarm": 10.8, "lcl_alarm": 9.2, "cl_alarm": 10.0
}
```

> **entity_name（`ChartLimitType`）**：`x_bar`（平均值/個別值圖）、`range`（全距圖，x_bar_r 用）、`std_dev`（標準差圖，x_bar_s 用）、`moving_range`（移動全距圖，x_bar_mr 用）。
>
> **公差類型**：雙邊（同時給 `ucl`+`lcl`）、上單邊（只給 `ucl`）、下單邊（只給 `lcl`）。
>
> **更新界限的三種寫法**（`x_bar`、`moving_range`、`std_dev`）：省略＝保留原值，`null`＝清空，數值＝更新。`range` 照它的 `source_mode`（`auto` 系統依樣本自動算／`external` 用外部給的值）規則，`null` 視同省略。建立時沒帶的值存 `null`，不補 0。
>
> **能力指標**：Chart Limit 回傳（`QuantitativeCCMChartLimitInfo`）會依樣本自動計算 `sigma_within` 與 `cp/ca/cpu/cpl/cpk/pp/ppu/ppl/ppk`。只有 `x_bar` 那筆的 `ucl`/`cl`/`lcl` 是規格界限，所以只有 `x_bar` 有能力指標；`range`／`std_dev`／`moving_range` 存的是該圖的管制界限，能力指標一律是 `null`。詳見 §3.7 能力分析。

---

### 3.4 Sampling Settings 抽樣設定

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/entities/{entity_id}/sampling-settings` | 取得清單 |
| 2 | POST | `.../sampling-settings` | 建立 |
| 3 | PUT | `.../sampling-settings/{setting_id}` | 更新 |
| 4 | DELETE | `.../sampling-settings/{setting_id}` | 刪除 |

**Request**：
```json
{ "num_of_samples": 5, "num_of_digits": 2, "frequency": "每2小時", "sampling_method": "隨機抽樣" }
```
> `num_of_samples`=子組大小 n；`num_of_digits`=小數位精度。

---

### 3.5 Alert Settings 警示設定

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/entities/{entity_id}/alert-settings` | 取得清單 |
| 2 | POST | `.../alert-settings` | 建立 |
| 3 | PUT | `.../alert-settings/{setting_id}` | 更新 |
| 4 | DELETE | `.../alert-settings/{setting_id}` | 刪除 |

**Request**（5 欄皆選填，省略或 `null` 存成 `null`，不補 0）：
```json
{
  "ca_upper_limit": 10.0, "cp_upper_limit": 2.0, "cpk_lower_limit": 1.33,
  "alert_upper_limit": 10.8, "alert_lower_limit": 9.2
}
```
> 更新（PUT）同樣三種寫法：省略＝不改，`null`＝清空，數值＝更新。
> `cpk_lower_limit` 是 **Cpk 目標**，監控看板拿它判斷 Cpk 是否達標；值是 `null` 時當成「沒設 Cpk 目標」，不會當成 0，也不會報設定錯誤。其餘 4 欄目前只儲存與回傳，沒有計算、匯出或監控會讀。

---

### 3.6 Samples 抽樣資料

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/entities/{entity_id}/samples` | 取得樣本（分頁+日期篩選） |
| 2 | GET | `.../samples/count` | 取得樣本總數（`start_date`/`end_date`） |
| 3 | GET | `.../samples/category-values` | 取得各層別鍵的唯一值集合 |
| 4 | POST | `.../samples` | 建立單一樣本 |
| 5 | POST | `.../samples/bulk` | 批量建立樣本 |
| 6 | PUT | `.../samples/{sample_id}` | 更新樣本 |
| 7 | DELETE | `.../samples/{sample_id}` | 刪除樣本 |

**GET 查詢參數**：`offset`、`limit`（≤100）、`order`（asc\|desc）、`start_date`、`end_date`（YYYY-MM-DD）。

> **樣本順序**：同一管制項目的樣本依 `(inspected_at, idx)` 排序，也就是先比檢驗時間，同一時間再比寫入順序 `idx`。計畫沒有時間層別時，`inspected_at` 都是 `null`，順序就是 `idx`。`idx` 寫入後不會重新編號。樣本清單、計數、能力分析、建議界限、匯出、Nelson 判定、MR 計算都用這個順序。
>
> **日期篩選**：`start_date`／`end_date`（含當日）在計畫有時間層別時比對 `inspected_at`（檢驗時間），沒有時比對 `created_at`（寫入時間）。
>
> **沒有時間層別的計畫以 UTC 計**：`created_at` 是資料寫入資料庫的時間，以 UTC 計，比台灣時間慢 8 小時。這類計畫用 `start_date`／`end_date` 篩選、或看匯出的日期列時，台灣時間 00:00–08:00 寫入的資料會算在前一天。要以台灣時間（或工廠當地時間）為準，請設定時間層別（例如 `檢驗時間`），日期篩選和匯出就改用檢驗時間。
>
> **補進舊時間的樣本**：新寫入的樣本檢驗時間比既有樣本早，或 `PUT` 改了某筆的檢驗時間，系統會重算它後面受影響樣本的警報（Nelson 與警戒界限）。這次重算不發聊天室通知。

**建立單一樣本 — Request**（`CreateQuantitativeCCMEntitySamplePayload`）：
```json
{
  "samples": [9.85, 9.84, 9.86, 9.83, 9.85],
  "operator_name": "張小明",
  "category_information": { "線別": "A線" }
}
```
> **注意**：此端點 `samples` 為**數值陣列**（與 all-in-one 的字串陣列不同）。`category_information` 可選，提供時覆寫父 CCM 的層別。建立前須先設定 Sampling Setting。
>
> **`inspected_at`**（建立、批量建立、更新皆可帶）：直接給檢驗時間，系統會把它寫進時間層別的字串（`YYYY-MM-DD HH:MM:SS`），帶的時區 offset 直接丟掉、不換算。省略時從 `category_information` 的時間層別解析。計畫有時間層別但兩邊都沒有時間回 `422 INSPECTED_AT_REQUIRED`，解析不了回 `422 INSPECTED_AT_INVALID`；計畫沒有時間層別卻帶了回 `422 INSPECTED_AT_NOT_ALLOWED`。

**更新樣本 — Request**（`UpdateQuantitativeCCMEntitySamplePayload`，全部選填，省略＝不改）：
```json
{
  "samples": [9.85, 9.84, 9.86, 9.83, 9.85],
  "part_number": "PN-001",
  "batch_number": "BN-2026",
  "operator_name": "張小明",
  "category_information": { "線別": "B線" },
  "inspected_at": "2026-10-20 08:30:00"
}
```
> `category_information` 是合併：帶的 key 覆蓋，沒帶的 key 保留。

**批量建立 — Request**（`BulkCreateQuantitativeCCMEntitySamplePayload`）：
```json
{
  "samples": [
    { "samples": [9.85, 9.84, 9.86, 9.83, 9.85], "operator_name": "張小明" },
    { "samples": [9.87, 9.85, 9.88, 9.84, 9.86], "operator_name": "李小華" }
  ]
}
```

**樣本回傳**（`QuantitativeCCMEntitySampleInfo`）含 `mean_value`、`range_value`、`std_dev`、`mr_value`、`total_value`、`idx`、`inspected_at`（不帶時區的牆上時間；沒有時間層別時是 `null`）及 `part_number`/`batch_number`/`category_information`。

**Category Values 回傳**（`CategoryUniqueValuesResponse`）：
```json
{ "values": { "線別": ["A線", "B線"], "班別": ["早班", "晚班"] } }
```

---

### 3.7 Capability 能力分析

依「篩選後的樣本集」計算製程能力指標。

> **隔離**：能力分析端點跟樣本清單一樣套用部門可見範圍（見 §2.0.2），看不到的 `entity_id` 回 `404`。

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `.../samples/capability` | 篩選樣本 + 能力指標 |
| 2 | GET | `.../samples/capability/count` | 篩選後樣本數 |
| 3 | GET | `.../samples/capability/recommended-limits` | 依目標指標推算建議界限 |

**能力分析查詢參數**：`category_filters`（JSON 層別篩選）、`start_date`、`end_date`、`merge_duplicates`（是否合併重複）、`offset`/`limit`/`order`。

**能力分析回傳**（`CapabilityAnalysisResponse`）：
```json
{
  "capability": {
    "total_samples_count": 120,
    "samples_mean_avg": 9.85, "samples_overall_mean": 9.85,
    "samples_overall_std_dev": 0.12, "samples_range_avg": 0.30,
    "samples_std_dev_avg": 0.11, "samples_mr_avg": 0.10,
    "chart_limits": [
      {
        "chart_setting_id": "cs-uuid", "chart_type": "x_bar_r", "subgroup_size": 5,
        "limit_id": "lim-uuid", "entity_name": "x_bar",
        "ucl": 10.5, "lcl": 9.5, "cl": 10.0, "sigma_within": 0.13,
        "cp": 1.28, "ca": 0.10, "cpu": 1.66, "cpl": 0.89, "cpk": 0.89,
        "pp": 1.20, "ppu": 1.55, "ppl": 0.83, "ppk": 0.83
      }
    ]
  },
  "samples": []
}
```

**建議界限查詢參數**：`target_index`（`cp`/`cpk`/`pp`/`ppk`）、`target_value`（number）、`category_filters`、`start_date`、`end_date`、`merge_duplicates`。
**回傳**（`RecommendedLimitsResponse`）：含 `target_index`、`target_value`、製程 `samples_overall_mean`/`samples_overall_std_dev`，以及每個 chart setting 的 `recommended_ucl`/`recommended_lcl`/`recommended_cl`。

> 能力指標定義：`Cp=(USL-LSL)/(6σ_within)`、`Cpk=min(CPU,CPL)`、`Ca=|μ-CL|/((USL-LSL)/2)`；Pp/Ppk 以 σ_overall 計算。單邊公差時對應指標為 `null`。

---

### 3.8 Sample Alerts 樣本警報紀錄

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `.../sample-alerts` | 查詢警報（`alert_type`=nelson_rule\|alarm_limit，分頁） |
| 2 | GET | `.../sample-alerts/count` | 警報數量（可帶 `alert_type`） |

**回傳**（`QuantitativeCCMSampleAlertInfo`）含 `alert_type`、`rule_number`（Nelson 1-8）、`entity_name`/`direction`/`actual_value`/`limit_value`（alarm_limit 用）、`description` 與觸發的 `sample`。

---

### 3.9 Nelson Rules Settings 尼爾森法則

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/nelson-rules` | 取得清單 |
| 2 | POST | `/{ccm_id}/nelson-rules` | 建立（回 201） |
| 3 | GET | `/{ccm_id}/nelson-rules/{setting_id}` | 取得單一 |
| 4 | PUT | `/{ccm_id}/nelson-rules/{setting_id}` | 更新（部分更新；設為 `null` 停用該法則） |
| 5 | DELETE | `/{ccm_id}/nelson-rules/{setting_id}` | 刪除 |

> **格式（重要）**：每條法則為**結構化物件**（非字串），**不支援舊版 `N(x):S(y)` 字串格式**。未提供或設為 `null` 表示停用該法則。

**Request**（`CreateQuantNelsonRulesSettingPayload`，各法則皆選填）：
```json
{
  "nelson_rules_1": { "n": 1 },
  "nelson_rules_2": { "n": 9, "side": "both" },
  "nelson_rules_3": { "n": 6, "side": "both" },
  "nelson_rules_4": { "n": 14 },
  "nelson_rules_5": { "m": 2, "n": 3 },
  "nelson_rules_6": { "m": 4, "n": 5 },
  "nelson_rules_7": { "n": 15 },
  "nelson_rules_8": { "n": 8 }
}
```

| 法則 | 參數 | 預設 | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | `n` | 1 | 超出 A 區（>3σ）的點數 |
| 2 | `n`,`side` | 9, both | 連續同側於中心線的點數 |
| 3 | `n`,`side` | 6, both | 連續遞增/遞減的點數 |
| 4 | `n` | 14 | 連續交替方向的點數 |
| 5 | `m`,`n` | 2, 3 | N 點中 M 點 >2σ 同側 |
| 6 | `m`,`n` | 4, 5 | N 點中 M 點 >1σ 同側 |
| 7 | `n` | 15 | 連續在 1σ 內的點數 |
| 8 | `n` | 8 | 連續皆不在 1σ 內（雙向） |

> `side`（`NelsonRuleSide`）：`both` / `upper` / `lower`。

---

### 3.10 All-in-One 批量匯入

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | POST | `/all-in-one` | 提交匯入任務（`202 Accepted`，回 `task_id`；逐列檢查有錯回 `400`） |
| 2 | GET | `/all-in-one/{task_id}` | 查詢任務狀態 |
| 3 | POST | `/all-in-one/compare` | 匯入預覽（不寫入）：計畫名、去向、界限、逐列錯誤、會新增的辭庫名稱 |

**全有或全無**：一次請求最多 **100,000 列**，整個請求是一個 transaction。任何一列或任何一個計畫出錯，**整批都不寫入**，包括已經處理完的其他計畫。資料要分批送時，每批各自全有或全無。

**提交匯入 — Request**（`BulkAllInOnePayload`）：
```json
{
  "preset_id": null,
  "timestamp_key": "檢驗時間",
  "items": [
    {
      "row_number": 2,
      "characteristic_name": "鎳層厚度",
      "station": "電鍍",
      "part_number": "PN-001",
      "batch_number": "BN-2026",
      "category_information": [
        { "key": "線別", "value": "A線", "naming": true, "order": 1 },
        { "key": "檢驗時間", "value": "2026-10-20 08:30:00", "naming": false, "order": 2 }
      ],
      "samples": ["9.85", "9.84", "9.86", "9.83", "9.85"]
    }
  ],
  "settings": [
    {
      "plan_name": "A線",
      "station": "電鍍",
      "characteristic_name": "鎳層厚度",
      "limits": [
        { "entity_name": "x_bar", "ucl": 10.5, "cl": 10.0, "lcl": 9.5 },
        { "entity_name": "range", "source_mode": "auto" }
      ]
    }
  ],
  "nelson_rules": { "nelson_rules_1": { "n": 1 }, "nelson_rules_2": { "n": 9, "side": "both" } }
}
```

> **欄位重點**（`AllInOnePayload`）：
> - **必填**：`characteristic_name`、`part_number`、`batch_number`、`category_information`、`samples`。其中 `part_number`、`batch_number` 可以直接帶欄位，也可以放在層別裡讓系統抽出（下一點）；兩種都沒有或是空白，該列回 `required_blank`。
> - **自動抽出料號/批號**：`category_information` 裡 key 是 `料號`／`part_number` 的層別，值會填進 `part_number`；key 是 `批號`／`batch_number` 的，填進 `batch_number`。請求本身有帶 `part_number`／`batch_number` 時以請求為準。這兩個層別抽出後**從層別清單移除**，不再當一般層別存。
> - **站別 `station`**：最長 128 字元，前後空白會去掉。空白或沒帶時用匯入設定（`preset_id`）綁的站別；沒有匯入設定時必填。有值但跟匯入設定的站別不同，該列回 `station` 錯誤，整批不寫入。
> - **計畫命名**：沒有用匯入設定時，每列至少要有一個 `naming=true` 的層別，否則回 `naming_missing`。計畫名稱是各命名層別的值（只去頭尾空白）用 `_` 連接，空白的段寫成「（空白）」，超過 128 字元截斷。
> - `samples` 為**字串陣列**（以字串傳遞以避免浮點誤差、保留數值原樣）。空白、不是數字、同計畫同管制項目內樣本數跟多數不同，都會列在 `row_errors`。詳見下方「精度自動推斷」。
> - `row_number`（選填）：使用者在 Excel 看到的列號，後端不解讀，回錯誤時原樣帶回。
> - 扁平界限欄位 `ucl`/`cl`/`lcl`/`ucl_management`/`cl_management`/`lcl_management`/`range_*` 仍接受，但已 deprecated，請改用 `settings[]`；兩者不能同時用。
>
> **根物件**（`BulkAllInOnePayload`）其他欄位：
> - `preset_id`（選填）：套用匯入設定的命名鍵、綁定站別、R 圖模式、預設界限、時間層別。
> - `timestamp_key`（選填）：哪一個層別是檢驗時間。每個計畫依序取：既有計畫自己存的值（含 `null`）→ 匯入設定的值 → 這個欄位。新建的計畫把取到的值存起來。計畫有時間層別時，每列這個層別都必填且要能解析，否則回 `time_blank`／`time_invalid`。
> - `date_filter_key`（選填）：前端設了「匯入時間區間」時，用來篩選的層別。有送時每列這欄都必填且要能解析，否則回 `date_filter_blank`／`date_filter_invalid`。只檢查，不改計畫的時間層別。
> - `settings[]`（選填）：每個管制項目一筆界限，以 `plan_name` + `station` + `characteristic_name` 對應（值可直接用 compare 回傳的）。`limits[]` 的寫法同管制圖設定的更新：省略＝保留，`null`＝清空，數值＝更新。圖型仍由 n 推出，`entity_name` 只能是 `x_bar` 和該圖型的副圖。每筆都要對得到 `items` 裡的管制項目，對不到回 `400`。
> - `nelson_rules`（選填）：**這次新建**的計畫要用的 Nelson 規則，格式同 §3.9。沒送或 `null` 時新計畫只開規則 1（n=1）；送 `{}` 建一份全關的設定。規則在樣本寫完後才建立，所以第一次匯入的歷史資料不會產生 Nelson 警報。既有計畫的設定不動。
>
> **匯入時會自動做的事**：
> - **建立缺少的辭庫名稱**：站別、層別名稱（`category_information` 的 key，不含料號、批號）、管制項目名稱在辭庫裡找不到時，會在同一個 transaction 裡新建。新站別的 `external_id` 先填名稱；新層別不放進任何群組。層別的值、料號、批號不建。
> - 新管制項目的單位是 `null`；沒給樣本頻率、抽樣方法時存空字串。
> - 每筆樣本的 `operator_name` 是匯入者的 TeamSync 暱稱。
> - 有樣本的管制項目一定會有管制圖設定（依 n 建立），沒給的界限是 `null`，不補 0。
> - 匯入到既有的管制項目時，樣本的 n 必須跟已存的一樣，否則失敗，需建新的管制項目。

**自動圖型判定**：不需指定 chart_type，系統依每筆 `samples` 長度 `n` 自動決定，並自動推斷小數位數。

| 樣本數 `n` | 主圖 | 副圖 |
| :--- | :--- | :--- |
| `n = 1` | X̄-MR | `moving_range` |
| `2 ≤ n ≤ 10` | X̄-R | `range` |
| `n > 10` | X̄-S | `std_dev` |

> 同一計畫同一 `characteristic_name` 在單次呼叫內的 `samples` 長度須一致，不一致的列會以 `sample_count` 列在 `row_errors`。

#### 時間格式 (Import Time Format) {#import-time-format}

時間層別（`timestamp_key`）和 `date_filter_key` 的值都用同一套規則解析，網頁前端也是同一套：

| 項目 | 規則 |
| :--- | :--- |
| 日期 | **年在前**：`YYYY-MM-DD`、`YYYY/MM/DD`、`YYYY-M-D`、`YYYY/M/D`。月日要一起補零或一起不補零（`2026-6-7` 可，`2026-6-07` 不可）。年份 0100–9999。 |
| 時間 | 可省略（只有日期）。有時間時用空格或 `T` 接，24 小時制，小時可不補零，**分、秒都要兩位，秒必填**；可帶 3 位毫秒。 |
| 不接受 | 日／月在前、2 位數年、12 小時制、缺秒、時區 offset（如 `+08:00`）。只有 `T` 寫法可以在結尾帶字面的 `Z`。 |
| 時區 | **不做任何時區換算**。字串寫幾點就存幾點（等於當成工廠當地時間），不會當成 UTC，也不會轉成台灣時間。結尾的 `Z` 只是被接受，不代表 UTC。 |
| 精度 | 存進 `inspected_at` 時**截到秒**（毫秒直接捨去，不進位）。層別字串本身照原樣保存。 |

例：`2026-10-20 08:30:00`、`2026/10/20 8:30:00`、`2026-10-20T08:30:00.123`、`2026-10-20` 都可以；`10/20/2026 08:30:00`、`2026-10-20 08:30`、`2026-10-20 08:30:00+08:00` 不行。

> **跟監控 API 的區別**：上面是「匯入時間」的規則。監控（monitoring）API 回傳的時間欄位（例如 `created_at`、`as_of`）是系統時間，**以 UTC 輸出**（ISO 8601，結尾 `Z`），而且監控用的是樣本的寫入時間 `created_at`，不是檢驗時間。兩者不要混用：匯入的檢驗時間不要先轉成 UTC。

#### 精度自動推斷 (Precision Inference) {#precision-inference}

匯入時系統會掃描該次同一計畫、同一管制項目的全部 `samples` 字串，取小數點後**有效位數（去除尾端 0）的最大值**作為該管制項目的小數位數（`num_of_digits`），後續統計計算與顯示皆以此精度為準。只有新建管制項目（或該項目還沒有抽樣設定）時才設定；匯入到已有抽樣設定的管制項目，不會改它的小數位數。

- 例：整批最精細為 `"1.251"` → 3 位；`"1.250"` 會被視為 **2 位**（尾端 0 不計入）。若需固定位數，請確保資料中確有該精度的值。
- 以字串（而非數值）傳遞，可避免浮點解析誤差（如 `1.24999999`）影響 Cp/Cpk 統計。

**逐列錯誤 — `POST /all-in-one` 的 `400`**：提交時先跑跟 compare 同一套逐列檢查，有任何錯誤就不建立任務、直接回：
```json
{
  "detail": {
    "code": "IMPORT_ROW_ERRORS",
    "message": "有問題的列 2 筆，整批沒有匯入",
    "row_errors": [
      { "row_number": 5, "spc_row_index": 3, "column": "產品料號", "value": null, "code": "required_blank", "reason": "必填欄空白" },
      { "row_number": 7, "spc_row_index": 5, "column": "檢驗時間", "value": "10/20/2026", "code": "time_invalid", "reason": "時間格式認不得，請用年在前的日期；有時間時秒必填" }
    ]
  }
}
```

| `code` | 意思 |
| :--- | :--- |
| `required_blank` | 必填欄空白（產品料號、產品批號、管制項目、樣本值） |
| `station` | 站別空白且匯入設定沒綁站別，或跟匯入設定的站別不同 |
| `naming_missing` | 沒有匯入設定，且該列沒有任何 `naming=true` 的層別 |
| `sample_not_number` | 樣本不是數字 |
| `sample_count` | 樣本數跟同計畫同管制項目的多數不同 |
| `time_blank` / `time_invalid` | 計畫有時間層別，但這列的時間空白／格式不對 |
| `date_filter_blank` / `date_filter_invalid` | 有送 `date_filter_key`，但這列那欄空白／格式不對 |

> 其他 `400`（例如 `settings[]` 對不到 `items`）的 `detail` 仍是字串。逐列檢查通過、背景處理時才發現的錯誤（例如樣本的 n 跟既有管制項目不同），任務狀態會是 `failed`，`errors[]` 結尾是 `nothing was imported`。

**查詢任務狀態 — Response**：
```json
{
  "task_id": "uuid", "status": "completed",
  "total": 1, "processed": 1, "errors": [],
  "created_ccm_ids": ["ccm-uuid"], "created_entity_ids": ["entity-uuid"]
}
```
| 狀態 | 說明 |
| :--- | :--- |
| `pending` | 等待處理 |
| `processing` | 處理中 |
| `completed` | 成功 |
| `failed` | 失敗（詳見 `errors`） |

**比對預覽 — Request**（`CompareAllInOnePayload`）：預覽匯入結果，**不寫入**。命名、站別、時間層別規則跟正式匯入相同，`preset_id`、`timestamp_key`、`date_filter_key` 請跟正式匯入送一樣的值。主要欄位：`import_items`（必填，同 all-in-one items）；沒有界限來源時，`teamsync_table_rows`、`composite_keys`、`limit_mappings` 都可省略；`naming_keys` 只用來檢查，跟每列 `naming=true` 的鍵或順序不一致時回 `422`。
**Response**（`CompareResponse`）：
- `comparisons[]`（`PlanCompareResult`）：每個「計畫 + 站別 + 管制項目」一筆，含 `plan_name`、`station`、`characteristic_name`、`destination`（`new` 新建／`existing` 寫進既有計畫，含 `plan_id` 與既有樣本數）、`timestamp_key`、`limits[]`（可原樣當 `settings[].limits[]` 送回）、`samples_count`、`source_rows`。
- `rows[]`：每一列輸入一筆，標出它會進哪個計畫（`comparison_index`）。站別有錯或管制項目空白的列歸不到計畫，不在這裡。
- `row_errors[]`：**列出每一列的每個錯誤**（一列可以有多筆），依 `row_number` 排序，格式同上方 `IMPORT_ROW_ERRORS`。有任何一筆，正式匯入就會回 `400`。
- `new_dictionary_items`：這次匯入會新增到辭庫的 `stations`、`categories`、`control_characteristics`，用來在送出前抓打錯的名字。

---

### 3.11 Export 匯出

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/{ccm_id}/export` | 匯出 CCM（含所有 Entity）為 Excel |
| 2 | GET | `/{ccm_id}/export/v2` | 匯出 CCM（v2，含資料去重） |
| 3 | GET | `/{ccm_id}/entities/{entity_id}/export` | 匯出單一 Entity |
| 4 | GET | `/{ccm_id}/entities/{entity_id}/export/v2` | 匯出單一 Entity（v2） |

**查詢參數**：`start_date`、`end_date`、`category_filters`（JSON 層別篩選）。
**回應**：`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`。
> v2 相對 v1 加入資料去重（重複量測列合併），適合避免重複資料造成的統計失真。
>
> **v2 匯出內容**：
> - 樣本依 `(inspected_at, idx)` 排序。日期列印的是檢驗時間（計畫有時間層別時），沒有時間層別時印寫入時間 `created_at`（UTC，見 §3.6 日期篩選）。
> - X̄-R、X̄-S 圖有「審核者」列，內容取每筆樣本層別裡 key 為 `審核者` 的值（跟 X̄-MR 的「機台」列同樣做法）；X̄-MR 沒有審核者列。
> - X̄-S 圖印 X̄-S 的常數表 `n`／`c4`／`B3`／`B4`／`A3`（列出到該計畫 n 為止的 9 個子組大小，例如 n=20 印 12–20）；X̄-R、X̄-MR 維持原本的常數。
> - 「總組數」印該頁實際的組數，不再固定 25。

---

### 3.12 Import Presets 匯入預設

匯入 UI 使用的預設設定（命名鍵、綁定站別/聊天室/表格、預設界限）。**為租戶層級（不分部門）**。**讀取**需 `system_admin` / `quality_staff` / `line_operator`（viewer 讀取會回 `403`）；**寫入**僅限 `system_admin`、`quality_staff`。

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/import-presets` | 清單 |
| 2 | POST | `/import-presets` | 建立 |
| 3 | GET | `/import-presets/{preset_id}` | 取得單一 |
| 4 | PUT | `/import-presets/{preset_id}` | 更新 |
| 5 | DELETE | `/import-presets/{preset_id}` | 刪除 |

**Request**（`ImportPresetCreate`）：
```json
{
  "name": "電鍍線預設",
  "station_id": "station-uuid",
  "chatroom_id": null,
  "table_id": null,
  "naming_keys": ["線別", "班別"],
  "timestamp_key": "檢驗時間",
  "default_ucl": 10.5, "default_cl": 10.0, "default_lcl": 9.5
}
```
> `naming_keys` **必填且至少 1 個鍵**（空陣列回 `422`）；支援特殊符 `_part_number_`、`_batch_number_`。
> `timestamp_key`：匯入時新建的計畫用它當時間層別（既有計畫保留自己的）。時間格式與「不做時區換算」的規則見 [§3.10 時間格式](#import-time-format)；空白或解析不了的時間會列在 `row_errors`，整批不寫入。
> `composite_keys`/`limit_mappings` 目前為保留欄位（僅儲存與回傳）。

---

### 3.13 Permissions 權限

管理 SPC 角色（見第二部分權限模型）。管理端點需具權限管理資格。

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | GET | `/permissions/me` | 取得自己的權限 |
| 2 | GET | `/permissions` | 列出所有權限 |
| 3 | PUT | `/permissions/{user_id}` | 設定/更新某使用者角色 |
| 4 | DELETE | `/permissions/{user_id}` | 移除某使用者權限 |

**自己的權限 — Response**（`SPCMyPermissionResponse`）：
```json
{
  "user_id": "ts-user-id", "tenant_id": "tenant-id",
  "role": "quality_staff", "is_default": false,
  "can_manage_permissions": true, "can_read_all_departments": false
}
```

**設定角色 — Request**（`SPCPermissionUpsert`）：
```json
{ "role": "line_operator" }
```
> `role`（`SPCPermissionRole`）：`system_admin` / `quality_staff` / `line_operator` / `viewer`。

---

### 3.14 Dictionary 辭庫：搜尋與批量刪除

> **Base Path**：`/private`（不在 `/private/ccm/quantitative` 底下）。

| # | Method | Path | 說明 |
| :--- | :--- | :--- | :--- |
| 1 | POST | `/station/bulk-delete` | 批量刪除站別 |
| 2 | POST | `/unit/bulk-delete` | 批量刪除量測單位 |
| 3 | POST | `/standard/bulk-delete` | 批量刪除檢測標準 |
| 4 | POST | `/product/bulk-delete` | 批量刪除產品 |
| 5 | POST | `/qc_plan/group/bulk-delete` | 批量刪除檔案群組 |
| 6 | POST | `/spc_entity/entity/bulk-delete` | 批量刪除 SPC 實體（層別、管制項目等） |
| 7 | POST | `/spc_entity/group/bulk-delete` | 批量刪除 SPC 實體群組 |
| 8 | POST | `/spc_entity/group/{group_id}/entities/bulk-remove` | 把實體移出某個群組（實體本身和它的其他群組不動） |

**Request**，兩種模式擇一：
```json
{ "ids": ["id-1", "id-2"] }
```
```json
{ "all": true, "filter": { "keyword": "電鍍" }, "expected_count": 12 }
```
- `ids`：逐筆。任何一筆找不到就整批不做，回 `404`，`detail.missing_ids` 列出找不到的。
- `all`：刪除 `filter` 篩出的全部。`filter` 跟列表的查詢參數同義（實體與實體群組另需 `group_type`，實體可帶 `group_id`）。`expected_count` 是畫面上看到的筆數，後端算出的不同就回 `409 count_mismatch`，什麼都不做。
- 一律全有或全無：有任何一筆被擋（例如站別被匯入設定綁定、群組裡還有實體、單位被檢測標準使用），回 `409 bulk_blocked` 並逐筆列出，整批不刪。
- **Response**：`{ "deleted": 12 }`。

**關鍵字搜尋**：站別、單位、檢測標準、產品、檔案群組的列表與 `/count` 可帶 `keyword`，不分大小寫部分比對（產品與檔案群組比對任一欄位值）；`%`、`_` 照字面比對。

> **單筆刪除的限制**（批量同樣適用）：站別被匯入設定綁定時不能刪也不能改名（`409`，列出綁定的匯入設定）；只被計畫用到的站別可以刪，計畫保留站別名稱。群組裡還有實體時不能刪。單位被檢測標準使用時不能刪。

---

## 第四部分：調用情境指南

### 4.1 情境 A：逐步建立並匯入（Method 1）

| 順序 | API | 說明 |
| :--- | :--- | :--- |
| 1 | `POST /` | 建立 CCM |
| 2 | `POST /{ccm_id}/entities/with-settings` | 一次建立 Entity + 所有設定 |
| 3 | `POST /{ccm_id}/entities/{entity_id}/samples/bulk` | 批量建立樣本 |

### 4.2 情境 B：一鍵匯入（Method 2）

| 順序 | API | 說明 |
| :--- | :--- | :--- |
| 1 | `POST /all-in-one` | 提交匯入任務（可先用 `POST /all-in-one/compare` 預覽） |
| 2 | `GET /all-in-one/{task_id}` | 輪詢任務狀態 |

> 可執行程式碼範例見 [11 對接快速指南](./11_對接快速指南.md)。

### 4.3 情境 C：修正已匯入的資料

**重新匯入不會覆蓋舊資料**：All-in-One 對既有計畫只會追加樣本，不會依料號、批號或時間取代舊的樣本。修正前先挑對方法：

| 情況 | API | 說明 |
| :--- | :--- | :--- |
| 少數幾筆內容錯了 | `GET .../samples` 找到 `sample_id` → `PUT .../samples/{sample_id}` | 可改 `samples`、`part_number`、`batch_number`、`operator_name`、`category_information`（合併）、`inspected_at`；系統重算統計，改了值或檢驗時間會重判後面樣本的警報 |
| 少數幾筆不該存在 | `DELETE .../samples/{sample_id}` | 逐筆硬刪除，沒有批量刪樣本的 API |
| 整個計畫都匯錯 | `DELETE /{ccm_id}` → 修正後 `POST /all-in-one` | 刪計畫會連帶刪掉設定與樣本；重新匯入前可先用 compare 確認去向是 `new` |

> 沒先刪就重新匯入整份檔案，整份樣本會多一份（含錯的舊值）。計畫有設去重維度（`dedup_keys`）時，值與去重維度完全相同的樣本在統計時只算一次，但資料庫裡仍是兩筆。

### 4.4 情境 D：能力分析與建議界限

| 順序 | API | 說明 |
| :--- | :--- | :--- |
| 1 | `GET .../samples/capability?category_filters=...` | 取得指定層別的 Cp/Cpk 等 |
| 2 | `GET .../samples/capability/recommended-limits?target_index=cpk&target_value=1.33` | 依目標 Cpk 推算建議界限 |

---

## 附錄：認證與錯誤處理

### HTTP 狀態碼

| 狀態碼 | 說明 | 建議操作 |
| :--- | :--- | :--- |
| `200` | 成功 | 正常處理 |
| `201` | 建立成功 | 正常處理 |
| `202` | 已受理（異步） | 以 `task_id` 輪詢 |
| `204` | 刪除成功 | 無回傳內容 |
| `400` | 業務校驗失敗 | 修正 Payload 後重試 |
| `401` | 認證失效 | 重新取得 Bearer Token |
| `403` | 權限不足 | 確認 SPC 角色與部門權限（見第二部分） |
| `404` | 資源不存在 | 確認 ID、TTL 與部門可見性 |
| `409` | 衝突：資料被引用不能刪（例如站別被匯入設定綁定、群組裡還有實體、單位被檢測標準使用）、名稱或圖型重複等唯一鍵衝突、批量刪除時 `expected_count` 和後端算出的筆數不同（`count_mismatch`） | 看 `detail` 說明，解除引用或改用其他名稱後重試。匯入樣本不會因為重複而回 `409`，重送會產生重複樣本（見 [10 Q2](./10_FAQ_技術提問回覆.md)） |
| `422` | 參數格式錯誤 | 檢查必填欄位與型別 |
| `500` | 系統內部異常 | 記錄錯誤並回報 |

### 常見錯誤訊息

| 錯誤訊息 | 說明 |
| :--- | :--- |
| `IMPORT_ROW_ERRORS`（`400`） | All-in-One 逐列檢查有錯，整批不寫入；看 `detail.row_errors[]`（§3.10） |
| `nothing was imported`（任務 `errors`） | 背景處理時出錯，整批已回滾 |
| `INVALID_SUBGROUP` | 匯入的 n 跟既有管制項目不同，需建新的管制項目 |
| `CHART_SETTING_LOCKED`（`422`） | 管制項目已有樣本，不能改圖型或 n |
| `CHART_SETTING_MISMATCH`（`422`） | 新建的管制圖設定跟既有樣本推出的圖型或 n 不同 |
| `TIMESTAMP_KEY_LOCKED`（`422`） | 計畫已有樣本，不能改時間層別 |
| `INSPECTED_AT_REQUIRED` / `INSPECTED_AT_INVALID` / `INSPECTED_AT_NOT_ALLOWED`（`422`） | 樣本 API 的檢驗時間缺少／格式錯／計畫沒有時間層別卻帶了 |
| `CCM not found` / `Entity not found` / `Sample not found` | ID 不存在、無權限或非本部門 |
| `Sample size mismatch` | 樣本數與設定不符（需先建立 Sampling Setting） |
| `Duplicate chart type` | 同一 entity 已有相同 chart type 的設定 |
| `Cannot delete: referenced by other records` | 有其他資料關聯，無法刪除 |

> **修訂歷史**已統一彙整至 [12 文件版次異動 (Changelog)](./12_版次異動差異化說明.md)。
