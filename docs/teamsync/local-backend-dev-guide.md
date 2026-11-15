# 改後端時怎麼在本機測

> 適用：要改 [`teamsync-backend`](https://github.com/ShuChenAI/teamsync-backend)（TS）、
> [`E-commerce-backend`](https://github.com/ShuChenAI/E-commerce-backend)（EC）或
> [`spc-backend`](https://github.com/ShuChenAI/spc-backend)，想在本機確認效果。

## 全貌

### 先看你要哪一種

```text
我改了後端
   │
   ├─ 想邊改邊看畫面 ───────────▶ A. 直接起後端 + 前端接本機
   │
   └─ 要 merge 前的 E2E 證據 ───▶ B. local-e2e-bootstrap
```

```text
A. 直接起（有前端）                          B. local-e2e-bootstrap（沒有前端）

  瀏覽器                                      run_all.sh
    │                                           │
  pnpm dev（teamsync-frontend）                 ├─ 起一套乾淨的後端
    │  request.js 臨時改成本機                  ├─ 自動 seed 資料
    ├──▶ TS  http://api.local                   ├─ 假 LINE webhook / REST / WS 打 API
    └──▶ EC  http://localhost:7777              ├─ 查 DB 與 log 判 PASS / FAIL
                                                └─ 寫 RESULTS.md + evidence/
  改後端 .py → 自動 reload → 瀏覽器 F5
                                                → 連結貼回後端 PR
```

### 選哪一條

| | A. 直接起 | B. local-e2e-bootstrap |
| --- | --- | --- |
| 用途 | 邊改後端邊看畫面 | merge 前留 E2E 證據 |
| 前端 | 有，`pnpm dev` 接本機 | 沒有，driver 直接打 API |
| 改 code 後 | TS、EC 都自動 reload，F5 就好 | EC 自動 reload；TS 範本 `DEV_MODE=false`，要重跑或 `docker cp` + `restart` |
| 起一次 | 快 | 每次 `--build`；第一次慢，約需 8 GB 空間 |
| 資料 | 自己準備 | 自動 seed |
| 判定 | 人眼看畫面 | 查 DB 與 log，含反向對照 |
| 產出 | 無 | `RESULTS.md` + `evidence/`，貼回 PR |

---

## A. 日常：直接起，改完前端 refresh 就看得到

### 1. 起 TS

```bash
cd teamsync-backend
cp example.env local.env            # 填 JWT_SECRET_KEY；DEV_MODE=true 才會自動 reload
./scripts/dev-model-key.sh
(cd nginx && ./generate-certs.sh)
echo "127.0.0.1 api.local" | sudo tee -a /etc/hosts
docker compose -f docker-compose-local.yaml up -d
curl http://api.local/health        # → {"status":"ok"}
```

第一次要建表；細節與排錯見 TS 的
[README「Getting started (local)」](https://github.com/ShuChenAI/teamsync-backend/blob/master/README.md#getting-started-local)與
[`docs/deployment/local-development.md`](https://github.com/ShuChenAI/teamsync-backend/blob/master/docs/deployment/local-development.md)。

### 2. 起 EC

```bash
cd E-commerce-backend
docker compose up -d local-backend  # :7777
```

設定見 EC 的 [`docker-compose.yaml`](https://github.com/ShuChenAI/E-commerce-backend/blob/main/docker-compose.yaml)。

### 3. 前端接本機（臨時改，測完還原，不 commit）

`localhost` 預設接雲端：[`frontend/public/config.json`](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/public/config.json#L2)
的 `"localhost".server_url = https://api.scfg.io`。
要接本機，改 [`frontend/src/utils/request.js`](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/src/utils/request.js) 的 `baseURL`
（行號以 `dev` 分支為準）：

- TS（default）：[L313](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/src/utils/request.js#L313)
- booking：[L273](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/src/utils/request.js#L273)
- ecommerce：[L311](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/src/utils/request.js#L311)

```diff
 // TS（default）
-      baseURL = await getUrlByType(urlType);
+      baseURL = 'http://api.local';

 // booking
-      baseURL = bookingAuthData.serverUrl;
+      baseURL = 'http://localhost:7777';

 // ecommerce
-      baseURL = ecommerceAuthData.serverUrl;
+      baseURL = 'http://localhost:7777';
```

```bash
cd teamsync-frontend/frontend
pnpm dev
# …測完
git checkout -- src/utils/request.js   # ⚠️ 一定要還原，別 commit 上去
```

> SPC 有現成開關不用改 code：`.env.local` 設 `VITE_SPC_SERVER_URL=http://localhost:7543`，只在 dev 生效
> （[request.js L113–L123](https://github.com/ShuChenAI/teamsync-frontend/blob/dev/frontend/src/utils/request.js#L113-L123)）。

### 改了什麼要做什麼

```text
改 .py              → 自動 reload → 前端 F5 就好
改 requirements.txt → docker compose ... up -d --build
改 DB model         → 跑 migration（TS 見下方連結）
```

TS migration：[README「Database migrations」](https://github.com/ShuChenAI/teamsync-backend/blob/master/README.md#database-migrations)。

---

## B. merge 前：`local-e2e-bootstrap` 跑後端 E2E

### 它是什麼

[一個 repo](https://github.com/ShuChenAI/local-e2e-bootstrap)
（[README](https://github.com/ShuChenAI/local-e2e-bootstrap/blob/main/README.md)），每個
[`modules/<名稱>/`](https://github.com/ShuChenAI/local-e2e-bootstrap/tree/main/modules) 對應一批後端 PR 的 E2E。在本機起真的後端、假扮外部呼叫打進去，
**看 DB 與 log 判定**，不只看回覆文字。不用 staging、不用真的 LINE OA，**也不經過前端**。

### 怎麼跑

```bash
git clone --recurse-submodules git@github.com:ShuChenAI/local-e2e-bootstrap.git
cd local-e2e-bootstrap
cp .env.local.example .env.local         # 填 VERTEX_ADC_JSON、EC_ADMIN_TOKEN
cp config/ts-local.env.example external/teamsync-backend/local.env   # 填所有 CHANGEME

./scripts/99_run_all.sh booking-v2       # 檢查 → 起 stack → 跑 suite
```

```text
99_run_all.sh <module>
  ├─ 90_verify_repro.sh   submodule 版本對、patch 套得上、沒有 secret
  ├─ 00_up.sh             patch EC → compose up --build → 等 health
  └─ modules/<module>/run_all.sh   seed → 情境 → 斷言
```

有些 module 自帶獨立 stack，直接跑它的 `run_all.sh`，用法看該 module 的 README：
[gap-broadcast](https://github.com/ShuChenAI/local-e2e-bootstrap/blob/main/modules/gap-broadcast/README.md)、
[spc-overhaul](https://github.com/ShuChenAI/local-e2e-bootstrap/blob/main/modules/spc-overhaul/README.md)。

### 受測的 code 從哪來

```text
TS / EC 共用 stack（booking-v2…）
  .env.local 沒設 EC_REPO / TS_REPO → 用 submodule（鎖在 bootstrap 記錄的版本）
             設了                    → 直接用你正在改的 repo，不用另外 checkout

獨立 stack 的 merge 前驗證（gap-broadcast、spc-overhaul）
  git worktree add --detach <放受測版本的目錄> <PR head SHA>
  → 指給 run_all.sh，結果記錄的 SHA 才是實際跑的那版
  → 反向對照：自動換成有 bug 的 SHA，bug 必須重現，證明測試抓得到
```

### 注意

- 要改 EC / TS 才跑得起來的地方放 `compose/*.override.yaml` 或 `patches/ec-local-e2e.patch`，**不要改 submodule**。
- `.state/`（token）與 `logs/` 不進 git；客戶資料（例如 SPC 的 Excel）放 repo 外。
- 收掉共用 stack：

```bash
( cd "$EC_REPO" && docker compose down )
( cd "$TS_REPO" && docker compose -f docker-compose-local.yaml down )
```

---

## 實例：做過的 module

每列都是「後端 PR → bootstrap 裡驗它的 E2E PR」。每張 E2E PR 都會附一份 `RESULTS.md`：
那次跑了哪些情境、各自 PASS 或 FAIL、測的是哪個 SHA，原始輸出放在旁邊的 `evidence/`。
reviewer 看這份就好，不用自己重跑。範例：
[gap-broadcast 的 RESULTS.md](https://github.com/ShuChenAI/local-e2e-bootstrap/blob/main/modules/gap-broadcast/RESULTS.md)。

| module | 驗的後端改動 | E2E PR |
| --- | --- | --- |
| `gap-broadcast` | [EC#238](https://github.com/ShuChenAI/E-commerce-backend/pull/238) × [TS#1736](https://github.com/ShuChenAI/teamsync-backend/pull/1736) 空檔群發 | [#10](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/10) |
| `spc-overhaul` | [spc-backend#92](https://github.com/ShuChenAI/spc-backend/pull/92) SPC 既有功能整修 | [#23](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/23)、[#25](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/25) |
| `community-push` | [EC#271](https://github.com/ShuChenAI/E-commerce-backend/pull/271) 社群 FCM 推播；EC issue #274–#276 | [#26](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/26)、[#28](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/28)、[#29](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/29) |
| `smc-broadcast` | [TS#1425](https://github.com/ShuChenAI/teamsync-backend/pull/1425) 群發 tag audience 驗證 | [#4](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/4) |
| `booking-v2` | [TS#1502](https://github.com/ShuChenAI/teamsync-backend/pull/1502) 等 booking 修正 | [#2](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/2)、[#3](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/3)、[#5](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/5)–[#9](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/9) |
| 進行中 | EC #281、#284、#288 重複帳號合併 | [#31](https://github.com/ShuChenAI/local-e2e-bootstrap/pull/31)（open） |

流程都一樣：

```text
後端 PR 的 head SHA
  → 建 detached worktree（或指到自己的 repo）
  → bash modules/<module>/run_all.sh
       乾淨 stack → seed → 情境逐條跑 → 反向對照（有 bug 的 SHA 要重現）
  → RESULTS.md + evidence/ 開 PR 進 local-e2e-bootstrap
  → 連結貼回後端 PR 當 merge 前證據
```
