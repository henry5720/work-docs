# Claude Code 無人值守替代研究

查證日期：2026-10-09。來源為 Anthropic 官方文件；先用 Context7 `/websites/code_claude` 查詢，再以 `curl -L -sS` 下載官方 `.md` 頁面核對。本次未執行真實 routine、未開 PR，也未修改 agent-runner。

## 結論

若需求只是「每天晚上讀一張符合 label 的 GitHub issue，改碼、測試並開 PR」，現在可先試 Claude Code **Routines**，不必為此自行維護 scheduler。它是真正的雲端排程，不需要電腦開著。Routines 仍為 research preview；它提供執行平台，沒有文件承諾提供耐久 issue queue、原子 claim、subissue 依賴排序與整合分支等控制機制。[Routines](https://code.claude.com/docs/en/routines)

agent-runner 是否值得保留，取決於是否還需要那些明確的 GitHub 工作流程規則。基本無人值守執行與 token 不進 sandbox，已經不是只有自建 runner 才能做到的事。[Cloud environments](https://code.claude.com/docs/en/cloud-environments#github-proxy)

## 官方能力與限制

| 方法 | 官方能做什麼 | 還要自己做什麼／限制 |
| --- | --- | --- |
| `claude -p` | 非互動執行；read/edit/bash；allow rules、JSON/stream JSON、resume；成功與失敗 exit code | 自己安排 cron/systemd、準備環境、重試、選單、queue。`--bare` 建議用於 scripts，但跳過 repo/global hooks、skills、CLAUDE.md 等 discovery，且需 API/provider credential，不能直接用 subscription OAuth |
| Claude Code GitHub Actions | issue／PR `@claude`、任意 GitHub event 配 `prompt`、cron；將 issue 變成 PR | 自己維護 workflow。可用 GitHub 的 timeout、concurrency、Secrets；custom subissue/integration 行為要自己寫。API key 或 `claude setup-token` 產生的 subscription OAuth token 均可 |
| Cloud Routines | 每夜、每週、單次時間、API fire、GitHub PR／release event；完整 Claude Code session、shell、repo skills、connectors、branch／PR | Preview；最短 recurring interval 一小時；每次 run 新 session；沒有 documented native issue-label webhook trigger。queue claim、去重、依賴與整合完成條件不能當成平台保證 |
| Desktop scheduled tasks | 每次新 local session、可選 isolated worktree、持久排程、local tools | App 必須開著、電腦醒著；Manual mode 可能卡 approval。醒來會補最近七天內最後一次 missed run，並非逐次补跑 |
| CLI `/loop`／CronCreate | 在 session 中 polling、監看、提醒 | 要 process 活著且 idle；recurring tasks 七天過期；resume 有 restoration 例外；不是服務級 scheduler |
| Agent SDK | Python／TypeScript 程式內使用 Claude Code 的 tools、agent loop、sessions、permissions、hooks、subagents | SDK 本身不代管 scheduler／GitHub queue／containers。需要自建 hosting 與工作流程；可取代 fragile shell/PTY parsing，但不能讓 controller 自動消失 |

逐列來源：[headless](https://code.claude.com/docs/en/headless)、[GitHub Actions](https://code.claude.com/docs/en/github-actions)、[Routines](https://code.claude.com/docs/en/routines)、[Desktop scheduled tasks](https://code.claude.com/docs/en/desktop-scheduled-tasks)、[CLI scheduling](https://code.claude.com/docs/en/scheduled-tasks)、[Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview)。

## Routines 的 issue → PR 路徑

可以排程每夜 polling label：cloud session 預裝 `gh`，官方確認 attached repository 的 `gh api` 可用，不需自己提供 token。使用 REST `gh api --method GET repos/OWNER/REPO/issues -f state=open -f labels=agent-ready`，再明確排除 pull requests（GitHub issues API 包含 PR）、選一張、讀 body、改碼測試、push branch、用 REST 建 draft PR。這是依官方能力推導的可實作流程，**未實測**，不是已開箱即用的 FIFO queue。[GitHub tools/auth](https://code.claude.com/docs/en/cloud-environments#work-with-github-issues-and-pull-requests)

不要照搬 `gh issue list`／`gh pr create`：官方 cloud GitHub proxy **拒絕 GraphQL**，文件明列 `gh issue`／`gh pr` 類命令會遇到 403。REST `gh api` 是官方建議替代。Projects v2 等僅有 GraphQL 的 API 也不能走這個 proxy。[GitHub proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)

PR 能由自主 routine 建立：Routines 文件的 alert triage 與 library port 範例都明寫自動開 draft／matching PR；每次 run 亦可人工 review changes 後開 PR。不能將 UI 的綠色 run status 當作成功驗收，官方說它只代表沒有 infrastructure error。[Routines use cases/status](https://code.claude.com/docs/en/routines)

native GitHub triggers 目前文件只列 Pull request、Release；label filter 是 **PR label**，不是 issue label。要 issue labeled 立即觸發，推薦 GitHub Actions 的 issue event，或自己用 webhook 呼叫 Routine `/fire`；夜間 polling 則不需要 webhook。[Supported events](https://code.claude.com/docs/en/routines#supported-events)、[Action automation](https://code.claude.com/docs/en/github-actions#run-on-a-schedule)

## 憑證、環境與個人設定

- 每次 routine clone 指定 repo，預設 default branch，可由 prompt 指定別的 branch；預設 push `claude/` branch，但 prompt 可以要求其他 branch。GitHub proxy 本身不限制更新哪個 branch，限制須放 GitHub branch protection/rulesets；它拒絕刪 branch 與非 branch push。[Routines repositories](https://code.claude.com/docs/en/routines#repositories-and-branch-permissions)、[proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)
- Anthropic-hosted session 是 isolated VM。真正 GitHub credential 留在 VM 外，built-in tools 與 `gh api` 的 outbound request 由 proxy 代入；process 看到的是 `proxy-injected` placeholder。proxy 只服務該 session attached repositories。`/web-setup` 可將既有 local `gh` token 存到 Claude 帳戶；GitHub App 是另一種授權路徑，PR/release webhook 必須安裝 App。[Cloud auth](https://code.claude.com/docs/en/claude-code-on-the-web#github-authentication-options)、[proxy](https://code.claude.com/docs/en/cloud-environments#github-proxy)
- Claude GitHub App 使用所有 Claude integrations 共用的一組 permissions，不是 issue-only token：Contents、Issues、Pull requests、Actions、Checks、Discussions、Repository hooks、Workflows 都是 read/write；Administration、Members、Merge queues、Metadata、Statuses 是 read。若需求是 agent 只能讀 issue、不能寫 workflow 的更窄權限，仍要檢查自訂 credential/controller 的價值。[GitHub App permissions](https://code.claude.com/docs/en/github-actions#github-app-permissions)
- repo `CLAUDE.md`、`.claude/rules/`、skills/agents/commands 會隨 clone 讀入；local `~/.claude/CLAUDE.md`／skills 不會。repo 宣告的 enabledPlugins 也不會自動安裝。可用 cloud setup script 寫 user `~/.claude/CLAUDE.md` 放繁中／個人偏好，不一定要 commit。多 repo session 的 settings/MCP 有額外規則。[What carries over](https://code.claude.com/docs/en/cloud-environments#what-carries-over-from-your-setup)
- setup script 安裝工具/dependencies，結果 cache；預設 Trusted network allowlist。environment variables 讓使用環境的人與 agent 讀得到；Pro/Max 的 network secrets 由 VM 外 proxy 注入，Team/Enterprise 尚無此功能。自填 `GH_TOKEN` 是明文環境變數，會失去上述 credential 不進 VM 的好處。[Cloud environments](https://code.claude.com/docs/en/cloud-environments)
- connector 使用 linked identity，routine run 以你的帳號寫 GitHub／Slack 等服務；routine 預設納入所有已連 connector，要自行移除不需要者。local `claude mcp add` 不會自動搬上雲端。[Routines connectors](https://code.claude.com/docs/en/routines#connectors)

## 並行、額度與可靠性

Routines 每個 trigger event 都新建 independent session，文件沒有宣稱同一 routine 會 serialize、claim 同一張 issue 或防止重複開 PR。Cloud 支援 parallel sessions，但共用帳號 rate limits，官方頁未提供 Anthropic-hosted routine 同時執行的固定數字。因此「挑單＋claim＋重試」仍要自己定義，尤其不能把加 label 當成 atomic lock。[Routines GitHub trigger](https://code.claude.com/docs/en/routines#add-a-github-trigger)、[Cloud limitations](https://code.claude.com/docs/en/claude-code-on-the-web#limitations)

可用 Pro、Max、Team、Enterprise 的 subscription；API-key login 不能在 CLI 用 `/schedule`。routine 消耗同一 subscription 額度：未開 usage credits 的帳戶超額會拒絕新 run；開啟後可付費 overage。另有操作次數限制：scheduled runs（含單次）每帳號每小時 100；Run now/API fire/重新排單次每 routine 共享每小時 30；Run now 類每帳號 100；API fires 每帳號另計 100。GitHub event 有 routine/account hourly cap、超額事件直接 dropped，文件沒有寫其數值。[Usage and limits](https://code.claude.com/docs/en/routines#usage-and-limits)

GitHub credentials missing/expired 會跳過 runs，72 小時內 reconnect 可恢復，超過後 routine 關閉。故有原生排程不等於無人值守工作必然成功；仍要透過 transcript／PR／tests 驗收。[Repository authentication](https://code.claude.com/docs/en/routines#repositories-and-branch-permissions)

## 對 agent-runner 的判斷方式

只為夜間喚醒 agent：優先試 Routines，免管 systemd/cron、machine uptime 與基本 credential proxy。

若產品契約要求「只選白名單 label、固定 concurrency、可恢復 queue、subissue 排序、固定 parent integration branch、特定 GitHub App 權限、自訂 token broker」：仍保留小型 deterministic controller；Claude/Codex 只當 worker。官方原生能力能減少 scheduler／sandbox 的維護，不能證明這些 workflow 契約已內建。

本檔未檢查 agent-runner 現有程式是否已具備上述能力；該部分需搭配 repo 分析。
