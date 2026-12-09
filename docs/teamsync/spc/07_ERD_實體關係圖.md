# 07 實體關係圖 (ERD)

> 本文件描述 SPC 系統資料庫中，各實體 (Entities) 之間的關聯架構與業務邏輯。

## 1. ERD 實體名稱對照表 (中英對照)

為了方便理解系統架構，下表列出資料庫表名與其對應的中文業務名稱：

| 英文 Table 名稱 | 中文業務名稱 | 說明 |
| :--- | :--- | :--- |
| **TENANTS** | **租戶/公司主檔** | 系統頂層結構，區分不同客戶的獨立資料空間。 |
| **QUANT_CCMS** | **定量管制計畫主表** | 定義一個計畫的基礎資訊（如：料號、批號、工站）。 |
| **QUANT_CCM_ENTITIES** | **管制項目設定表** | 每個計畫下的具體檢測項目（如：鎳厚度、拉力值）。 |
| **QUANT_NELSON_RULES_SETTINGS** | **Nelson Rules 設定表** | 針對特定計畫啟用的異常判定規則 (Rule 1-8)。 |
| **QUANT_CCM_CHART_SETTINGS** | **管制圖配置表** | 定義項目使用的管制圖類型（X-bar R 等）與子組大小。 |
| **QUANT_CCM_CHART_LIMITS** | **管制界限/規格表** | 儲存計算出的 UCL/LCL 管制界限與 USL/LSL 規格界限。 |
| **QUANT_CCM_SAMPLING_SETTINGS** | **抽樣設定表** | 每個項目的抽樣數、精度、頻率與方法。 |
| **QUANT_CCM_ALERT_SETTINGS** | **指標警報閾值表** | 每個項目的 Ca/Cp/Cpk 等指標警報觸發閾值。 |
| **QUANT_CCM_ENTITY_SAMPLES** | **樣本量測數據表** | 實際收集到的數據點，與項目關聯。 |
| **QUANT_CCM_SAMPLE_ALERTS** | **異常警報紀錄表** | 當數據違反規則或超出界限時，產生的警報紀錄。 |
| **QUANT_CCM_IMPORT_PRESETS** | **匯入預設設定表** | 匯入 UI 使用的命名規則、綁定站別/聊天室、預設界限。 |
| **STATIONS** | **工站主檔** | 租戶下的工站清單，供 Import Preset 綁定與匯入比對。 |
| **SPC_USER_PERMISSIONS** | **SPC 使用者權限表** | 使用者於租戶下的 SPC 角色（配合部門級資料隔離）。 |

## 2. ERD 關聯圖 (Mermaid)

```mermaid
erDiagram
    TENANTS ||--o{ QUANT_CCMS : "擁有 (owns)"
    QUANT_CCMS ||--o{ QUANT_CCM_ENTITIES : "包含 (contains)"
    QUANT_CCMS ||--o{ QUANT_NELSON_RULES_SETTINGS : "配置規則 (configures)"
    
    QUANT_CCM_ENTITIES ||--o{ QUANT_CCM_CHART_SETTINGS : "定義圖表 (defines)"
    QUANT_CCM_ENTITIES ||--o{ QUANT_CCM_SAMPLING_SETTINGS : "配置抽樣 (configures)"
    QUANT_CCM_ENTITIES ||--o{ QUANT_CCM_ALERT_SETTINGS : "配置閾值 (configures)"
    QUANT_CCM_ENTITIES ||--o{ QUANT_CCM_ENTITY_SAMPLES : "收集數據 (collects)"
    QUANT_CCM_ENTITIES ||--o{ QUANT_CCM_SAMPLE_ALERTS : "監控異常 (monitors)"
    
    QUANT_CCM_CHART_SETTINGS ||--o{ QUANT_CCM_CHART_LIMITS : "設定界限 (sets)"
    QUANT_CCM_ENTITY_SAMPLES ||--o{ QUANT_CCM_SAMPLE_ALERTS : "觸發警報 (triggers)"

    TENANTS ||--o{ STATIONS : "擁有 (owns)"
    TENANTS ||--o{ QUANT_CCM_IMPORT_PRESETS : "擁有 (owns)"
    TENANTS ||--o{ SPC_USER_PERMISSIONS : "授予角色 (grants)"
    STATIONS ||--o{ QUANT_CCM_IMPORT_PRESETS : "綁定 (binds)"
```

> **備註**：計畫 (CCM)、項目 (Entity) 與匯入預設皆帶有 `department_id`，用於**部門級資料隔離**。該欄位為**應用層邏輯**判斷，並未在資料庫建立 Foreign Key（無 departments 表），故 ERD 不以關聯線表示。

## 3. 核心關聯邏輯說明

### 3.1 階層式架構 (Hierarchy)
- **公司 > 計畫 > 項目**：
    - 一個**租戶 (Tenant)** 可以擁有多個**計畫 (CCM)**。
    - 一個**計畫 (CCM)** 可以包含多個**項目 (Entity)**。
    - *業務範例：某客戶的一個「PCB 生產計畫」下，同時檢測「鍍銅厚度」與「蝕刻線寬」兩個項目。*

### 3.2 配置與規則 (Configuration)
- **Nelson Rules**: 規則是綁定在**計畫**層級的。一旦設定，該計畫下的所有項目都會套用同一套判定邏輯。
- **管制圖設定**: 則是綁定在**項目**層級。鍍銅厚度可能用 X-bar R 圖，而蝕刻線寬可能用 X-bar S 圖。

### 3.3 數據流轉與警報 (Data Flow)
- 當一筆**樣本數據 (Sample)** 被存入時，系統會去比對**管制圖設定**與 **Nelson Rules**。
- 若判定異常，會同時在**異常警報表 (Alerts)** 產生紀錄，該紀錄會同時標註是哪個「樣本」在「哪個項目」中發生了什麼樣的「規則違反」。

### 3.4 時間層別與樣本順序 (Time Layer)
- **計畫 → 樣本**：計畫的 `timestamp_key` 指定哪一個層別是檢驗時間。樣本寫入時，系統從該層別的字串解析出 `inspected_at` 存在樣本上（不換算時區，截到秒）。這是欄位值的對應，不是外鍵。
- **樣本順序**：同一項目的樣本依 (`inspected_at`, `idx`) 排列；計畫沒有時間層別時就是 `idx` 的順序。
- **鎖定**：計畫有樣本後不能改 `timestamp_key`；項目有樣本後不能改管制圖的 `chart_type` 與 `subgroup_size`。

### 3.5 計畫的識別 (Plan Identity)
- `quant_ccms` 沒有名稱唯一鍵。All-in-One 匯入以 `tenant_id` + `name` + `station` + `department_id` 判斷是寫進既有計畫還是新建；項目再以 `characteristic_name` 在計畫內比對。
- `stations` 以 (`tenant_id`, `name`) 唯一。計畫的 `station` 存的是站別**名稱**快照，不是外鍵，所以站別辭庫刪掉後計畫仍保留名稱。

## 4. 外鍵關聯索引 (Foreign Keys)

| 從資料表 (From) | 欄位 (FK) | 至資料表 (To) | 關聯意義 |
| :--- | :--- | :--- | :--- |
| `quant_ccms` | `tenant_id` | `tenants.id` | 識別此計畫屬於哪家公司。 |
| `quant_ccm_entities` | `quant_ccm_id` | `quant_ccms.id` | 識別此檢測項目屬於哪個計畫。 |
| `quant_nelson_rules_settings` | `quant_ccm_id` | `quant_ccms.id` | 讀取該計畫啟用的 Nelson Rules。 |
| `quant_ccm_chart_settings` | `quant_ccm_entity_id` | `quant_ccm_entities.id` | 讀取該項目的管制圖配置（如 n=5）。 |
| `quant_ccm_chart_limits` | `quant_ccm_chart_setting_id` | `quant_ccm_chart_settings.id` | 界限歸屬於哪個管制圖設定。 |
| `quant_ccm_sampling_settings` | `quant_ccm_entity_id` | `quant_ccm_entities.id` | 抽樣設定歸屬於哪個項目。 |
| `quant_ccm_alert_settings` | `quant_ccm_entity_id` | `quant_ccm_entities.id` | 指標警報閾值歸屬於哪個項目。 |
| `quant_ccm_entity_samples` | `quant_ccm_entity_id` | `quant_ccm_entities.id` | 樣本數據歸屬於哪個項目。 |
| `quant_ccm_sample_alerts` | `quant_ccm_entity_id` | `quant_ccm_entities.id` | 警報歸屬於哪個項目。 |
| `quant_ccm_sample_alerts` | `quant_ccm_entity_sample_id` | `quant_ccm_entity_samples.id` | 標示警報是由哪一筆數據觸發的。 |
| `stations` | `tenant_id` | `tenants.id` | 工站屬於哪家公司。 |
| `quant_ccm_import_presets` | `tenant_id` | `tenants.id` | 匯入預設屬於哪家公司。 |
| `quant_ccm_import_presets` | `station_id` | `stations.id` | 匯入預設綁定的工站（ON DELETE SET NULL）。 |
| `spc_user_permissions` | `tenant_id` | `tenants.id` | 權限紀錄屬於哪家公司。 |
