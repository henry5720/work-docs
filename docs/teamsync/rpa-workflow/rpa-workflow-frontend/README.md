# RPA Workflow Demo Frontend

一個極簡的純前端 demo,用來操作 `rpa-workflow-backend` 的 API、把 workflow 畫成圖、並觀察執行過程。

沒有 build step、沒有 npm。打開瀏覽器就能跑。

## 技術

- 純 HTML + 原生 JavaScript
- Tailwind CSS 走 CDN
- 圖形使用 SVG (邊) + 絕對定位的 div (節點),BFS 分層佈局
- 用 `fetch` 直接打後端 REST API

## 啟動

### 1. 先把後端跑起來

在 `rpa-workflow-backend/` 目錄:

```bash
docker-compose -f docker-compose-local.yaml up -d
```

確認 `http://localhost:8000/public/webhook/ping` 回 200。

### 2. 開前端

兩種方式選一個。

**方式 A — 用 Python 起 static server (推薦,避免 file:// 的 CORS 問題):**

在 `rpa-workflow-frontend/` 目錄:

```bash
python -m http.server 8080
```

打開 <http://localhost:8080>。

**方式 B — 直接點開 `index.html`**

也能用,後端有 `allow_origins=["*"]`。

### 3. 改後端位置 (如果不是 localhost:8000)

頁面右上 Backend 欄位可以改,按 Ping 確認可達。

## 操作流程

### 觀察既有 workflow

1. **登入** — 輸入 username / password,token 存 localStorage。如果只想用 API Key 跑 public 路徑可跳過。
2. **選 Workflow** — 登入後 dropdown 會列出 projects → workflows。或直接貼 workflow_id。
3. **載入圖** — 按「載入圖」會抓 nodes、edges、node_contents,並用 BFS 排版。
4. **執行** — 兩種方式:
   - **Run (public/API Key)** — 用 workflow 自己的 X-API-Key,模擬外部觸發。按「自動取得」可帶出 key。
   - **Run (private/JWT)** — 需要先登入,用使用者身份觸發。
5. **觀察日誌** — 自動 polling (1.5s),節點會根據狀態變色:
   - 藍 = running
   - 綠 = success
   - 紅 = failed
6. **人工審核** — 遇到 manual 節點會跳出審核區塊。如果該節點有多分支 (`approved` / `rejected`),要選 label。`output_data` 可編輯,送出後會傳給下個節點。

### 從零建一條 workflow (Builder 區塊)

點開頁面上方的 **⚙ Builder** 區塊 → 按右上「展開 / 收起」展開,有三個小區塊:

#### A. 建 NodeContent 模板

每個節點型別都有對應的 args 結構。選 type 後按「套用範例 args」會帶入示範:

| type | 範例 args |
|---|---|
| `start` / `end` | `{}` |
| `api_call` | `{ url, method, query, body, body_schema, headers }` |
| `parser` | `{ rules: {...} }` 支援巢狀 + `${input.xxx}` |
| `if_else` | `{ condition: "input.amount > 1000" }` |
| `loop` | `{ mode: "for_each"\|"count"\|"while", ... }` — 見下方三模式對照 |
| `manual` | `{ instruction, timeout_seconds }` |

##### `loop` 節點三模式對照

`loop` 一個節點搞定三種迴圈語意,由 `args.mode` 決定。出邊一定要兩條:label = `iter`(再跑一輪)/ `done`(跑完)。body 最後一個節點必須**回連到 loop 節點**才會形成迴圈。

| mode | 必填 args | 終止條件 | body 拿得到的 input |
|---|---|---|---|
| `for_each` | `items_path`(例 `"input.items"`) | 跑完所有 items | `item`(當輪的 item)、`index`、`total` + 外層 input |
| `count` | `count`(寫死)或 `count_path`(從 input 取) | 跑完 N 次 | `index`、`total` + 外層 input |
| `while` | `stop_condition`(simpleeval 表達式,true 就停) | 表達式為 true | `index` + 外層 input(body 自己決定要不要動態加 flag) |

共用:`max_iter`(預設 1000,所有 mode 的硬上限,防失控)。

`done` 分支拿到的 input 會額外含 `results`:body 最後一個節點每一輪的 output 組成的陣列。

範例 args:
```json
// for_each:對 input.items 每個 item 跑一輪
{ "mode": "for_each", "items_path": "input.items", "max_iter": 100 }

// count:固定跑 5 次(或從 input.retry_n 取)
{ "mode": "count", "count": 5 }
{ "mode": "count", "count_path": "input.retry_n" }

// while:body 回來時 input.done == True 就停
{ "mode": "while", "stop_condition": "input.done == True", "max_iter": 50 }
```

可以改完直接按「建立模板」。建好之後 C 區塊的 dropdown 會自動更新。

#### B. 建 Workflow + 加節點

1. 選專案 → 輸入名稱 → 按「建 Workflow」,新 workflow 會自動被選中並載入到圖。
2. 在「選 NodeContent 模板」dropdown 選一個,按「加進 workflow」,節點會立刻出現在圖上。
3. 重複步驟 2 把整條流程的節點都加進來。

#### C. 連邊

兩個 dropdown 列出目前 workflow 的所有節點。

- 一般直連:`edge_type = default`,label 留空
- if_else 出邊:**必須**設 label = `true` / `false`
- manual 多分支:label = `approved` / `rejected` 等

按「連」之後圖會立刻重畫。

#### Demo 完整範例(驗證新功能)

跑一條「金額判斷 + 巢狀 parser」的流程:

1. 建 5 個模板:
   - `start_demo` — type=start,args={}
   - `parser_norm` — type=parser,args = `{ "rules": { "user": { "name": "${input.name}", "is_vip": true }, "amount": "${input.amount}" } }`
   - `check_amount` — type=if_else,args = `{ "condition": "input.amount > 1000" }`
   - `api_high` — type=api_call,args = `{ "url": "https://httpbin.org/anything", "method": "POST", "query": {"tier": "vip"}, "body": {"amount": "${input.amount}"}, "body_schema": {"amount": {"type": "number", "required": true}} }`
   - `end_demo` — type=end
2. 建一個 workflow,把這 5 個模板依序加進去
3. 連邊:
   - `start_demo → parser_norm` (default)
   - `parser_norm → check_amount` (default)
   - `check_amount → api_high` (label=`true`)
   - `check_amount → end_demo` (label=`false`)
   - `api_high → end_demo` (default)
4. 在「執行」區塊 initial input 填 `{"name":"Alice","amount":2000}` → 走 true 分支 + 打 API
5. 換成 `{"name":"Bob","amount":50}` → 走 false 分支直接結束

這條 demo 同時驗證了 `if_else`、API node `query` / `body_schema`、Parser 巢狀輸出。

#### 迴圈 Demo(一鍵 seed)

B 區塊有顆 **🔁 建「for_each loop + API per item」demo workflow** 按鈕,會幫你建好:

- 4 個節點:`start → loop(for_each) → api_call → end`
- 4 條邊(關鍵是 `api_call → loop` 那條**回連**邊讓迴圈成環):
  - `start → loop` default
  - `loop → api_call` label=`iter`
  - `api_call → loop` default(body 回連)
  - `loop → end` label=`done`
- 預填 initial input `{"items":[{"name":"A","amount":10},{"name":"B","amount":20},{"name":"C","amount":30}],"region":"TW"}`

按 Run 後預期 loop 節點出現 **4 筆 log**(3 次 iter + 1 次 done),api_call 出現 **3 筆 log**(每個 item 一次),end 拿到的 input 含 `results=[3 個 httpbin 回應]`。

要試 `count` / `while` 模式:複製這個 demo workflow,進 loop 節點 args 改成上面三模式對照表的範例即可,結構不用動。

## Demo 用的後端新功能

這個 demo 可以順便驗證最近補上的四個東西:

| 功能 | 怎麼看 |
|---|---|
| **API node `query` 欄位** | 在後端建一個 API node 設 `query: {"q": "${input.keyword}"}`,觸發後在後端 log 看實際 URL 帶了 query string |
| **API node `body_schema` 必填驗證** | 在 `body_schema` 設 `{"amount": {"type": "number", "required": true}}`,initial input 不給 amount → 節點變紅 (failed) |
| **`if_else` 節點** | 在 condition 寫 `input.amount > 1000`,出邊 label 設 `true` / `false`。送 `{"amount": 2000}` 走 true,`{"amount": 100}` 走 false |
| **`loop` 節點 (for_each / count / while)** | 按 B 區塊「🔁 建迴圈 demo」,initial input 帶 3 個 items 跑完應看到 loop 4 筆 log、api 3 筆 log、end 拿到 `results` 陣列 |
| **Parser 巢狀 + 寫死值** | rules 寫 `{"user": {"name": "${input.name}", "is_vip": true}}`,output 會有巢狀結構 |

## 已知限制

- 沒有 workflow 建立 / 編輯 UI,只能看與執行
- 圖形佈局是簡單 BFS 分層,有環的圖會擠在一起
- Polling 而不是 WebSocket,有 1-2 秒延遲
- 沒有錯誤重試,後端掛掉會在 console 看到 fetch error
