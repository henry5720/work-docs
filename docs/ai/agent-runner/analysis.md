# agent-runner 是否仍有必要

查閱日期：2026-10-09。這是程式碼與官方文件分析，沒有建立排程、觸發 agent、操作 GitHub／Slack，沒有實測官方替代方案。agent-runner repo 保持不變。

## 結論

若需求只有「人不在時做一張 coding task，留下可 review 的 PR」，自建 runner 已非必要，推薦先用 Claude Code Routines 驗證這種單張任務。它支援雲端排程，電腦關閉仍執行。

若要保留目前的 GitHub 挑單、依賴檢查、sub-issue 整合分支、獨立 reviewer、錯誤收尾及 agent 無 GitHub 操作權限，agent-runner 仍有價值。建議把它定位成自訂 GitHub 工作流程控制器；官方執行工具與自訂工作流程可以共存。尚未驗證等價前，不建議直接刪除。

## Repo 實際行為與證據

- README.md:3–6 明確寫出下班開啟、Docker sandbox 執行 Claude Code、開 draft PR、Slack 通知。
- src/config.ts:60–85 目前固定一個目標 repo、base dev、每輪最多兩張、每小時一輪、每張一小時、台北週一至週五 08:00 自動關。
- src/decide.ts:21–62 用程式判斷作者、label、assignee、blocker、父子單、外來 commits，且同 spec 每輪只取一張。這些是明確規則，不能只靠一句 prompt 就宣稱等價。
- src/sandbox.ts:57–71 使用 sandcastle 的 claudeCode provider；runner 已經建在 Claude Code 之上，沒有自建模型推理或 tool loop。
- src/sandbox.ts:59–60 只傳 Claude OAuth token；GitHub 操作留在 host。雲端 proxy 不暴露 token 是另一種隔離，但若 agent 可以透過 proxy 寫 GitHub，仍不等於本 repo 的 agent 無 GitHub 操作權限。
- src/runRound.ts:139–171 實作後另跑 reviewer；全過的 spec sub-issue 合進整合分支。
- README.md:115 失敗後由人重新貼 label；這不是無限重試或永遠自主工作的 agent。

## 官方替代能力

| 能力 | 已有官方工具 | 與本 repo 的差異 |
| --- | --- | --- |
| Claude 無互動執行 | `claude -p`、Agent SDK | 執行單次任務；外部排程與 GitHub 狀態仍要組裝 |
| Claude 雲端排程 | Routines | 排程／API／GitHub events、獨立雲端 session、connector；research preview，未提供本 repo 自訂父子單流程的等價保證 |
| Codex 無互動執行 | `codex exec` | JSONL、JSON Schema、resume、sandbox；仍需外部觸發與工作流程 |
| Codex 持續長任務 | `/goal` | 用完成條件持續工作；保留 sandbox／approval，遇到需要決策可能暫停，不是 GitHub queue scheduler |
| Codex 排程 | ChatGPT desktop 的 Scheduled tasks | 可在專案或獨立 worktree 工作；本機檔案任務要求電腦與 app 持續運作 |
| Codex 遠端任務 | Codex Cloud | 獨立遠端 workspace，電腦休眠仍工作；不等於自動處理此 repo 的全部 issue queue 規則 |
| GitHub workflow 執行 | Claude Code GitHub Actions、Codex GitHub Action | 可由 Actions 事件觸發；特定接單、整合與通知規則仍需 workflow 或程式 |

### 搬到 Claude Routines 的已知差異

1. Routines 支援 Pro、Max、Team、Enterprise，消耗訂閱 usage；組織可停用。排程最短一小時。
2. 原生 GitHub triggers 列 PR 與 Release，沒有 issue labeled。issue label queue 可排程用 REST 輪詢，或由外部事件呼叫 routine API，但這是要另外做的流程。
3. 可讀 repo 中的 skills、配置 setup script 與 connectors；本機 global CLAUDE.md／skills allowlist 不會僅因本機存在就自動變成雲端設定。
4. Claude 雲端 GitHub proxy 支援 attached repositories 的 REST API；GraphQL 被拒，`gh issue`／`gh pr` 會得到 403。現有 runner 不能原樣搬到其 cloud session。
5. Routines 的綠色狀態只代表沒有 infrastructure error，不能當 coding task 完成與檢查通過的證據。

## 現有 runner 的品質限制

docs/verification.md:104–108 記錄：Haiku 在 merge conflict 中選了一邊，丟掉前一張 sub-issue 的改動，仍回報 pass。這不證明目前設定的 Opus 會重現，但證明現有 guard 不能保證合併保留需求；src/git.ts:59–72 檢查的是 commit ancestry 與 push 是否被拒。

docs/verification.md:112–116 列出該份紀錄未涵蓋真實 issue → draft PR 的全流程，也未跑目標 repo 的真實安裝。這是紀錄的範圍，不能據此推論其他地方從未驗收。

## 建議

保留自訂挑單／整合部分，暫停擴充通用 scheduler。先用一張沒有父子依賴、需求明確的 issue 驗證 Routines 的 draft PR、必要檢查、repo 規則與通知；只有實際證據顯示這部分可取代，才縮減 runner。不要把嚴格挑單、互斥、合併與 GitHub 權限控制全部改成 prompt，因為它們目前由 host 程式明確判斷。

## 官方來源

- Claude Routines：https://code.claude.com/docs/en/routines
- Claude cloud environments／GitHub proxy：https://code.claude.com/docs/en/cloud-environments
- Claude headless：https://code.claude.com/docs/en/headless
- Claude GitHub Actions：https://code.claude.com/docs/en/github-actions
- Claude Agent SDK：https://code.claude.com/docs/en/agent-sdk/overview
- Codex non-interactive：https://learn.chatgpt.com/docs/non-interactive-mode
- Codex scheduled tasks：https://learn.chatgpt.com/docs/automations （原 Codex automations URL 重新導向至此）。
- Codex Goal mode：https://learn.chatgpt.com/docs/long-running-work
- Codex Cloud：https://learn.chatgpt.com/docs/cloud
- Codex GitHub Action：https://learn.chatgpt.com/docs/github-action

Claude 細節研究見同目錄的 [claude-code-research.md](./claude-code-research.md)。
