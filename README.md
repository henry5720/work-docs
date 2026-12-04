# 專案文件導向

## 📚 文件目錄

### 🔌 API 服務文件
- [Skin Analyze API](./docs/api-services/skin-analyze.md) - 皮膚分析 API 完整說明

### 🛠️ Agent Skills
Skill 都收在 `~/code/work-helper/skills/`（`daily-worklog`、`slack-todo`），symlink 進 `~/.claude/skills/` 即可用。
**這個 repo 只放文件，不放 skill。**

### 🤖 AI 系統分析
- [AI數字人系統功能分析報告](./docs/ai-systems/ai-digital-human-analysis.md) - AI數字人系統需求與功能分析

### 💰 報帳系統模組
- [報帳模組 (TS)](./docs/bill-modules/README.md) - 發票上傳、OCR識別、報帳管理與報表匯出系統

### 🧰 TeamSync 開發與專案
- [改後端時怎麼在本機測](./docs/teamsync/local-backend-dev-guide.md) - TS／EC 後端的本機測試流程
- [SPC 文件索引](./docs/teamsync/spc/00_Index.md) - 對接規範、Dashboard mock 契約、禾伸堂會前答覆
- [自訂表命令查詢逾時：需求說明](./docs/teamsync/inventory/自訂表命令查詢逾時_需求說明_2026-11-02.md) - 庫存模組 query timeout 始末
- [VIVISPA 票券進度報告](./docs/teamsync/vivispa/票券進度報告_2026-10-28.md) - 進度、時程與時間分配
- 量華 RPA 導入：[三方整合提案](./docs/teamsync/lianghua-rpa/提案_RPA三方整合.md)、[啟動會議記錄](./docs/teamsync/lianghua-rpa/啟動會議記錄_整合版.md)、[40 家樂福整合流程偽程式碼](./docs/teamsync/lianghua-rpa/40_家樂福整合流程_偽程式碼.md)

### 🤖 Agent 工具研究
- [傳影片給我之前，先壓小](./docs/ai/compress-video.md) - 給要傳大影片的人：裝 ffmpeg、叫 agent 或自己下指令壓
- [agent-runner 是否仍有必要](./docs/ai/agent-runner/analysis.md) - 對照 Claude Code 官方無人值守方案（[研究細節](./docs/ai/agent-runner/claude-code-research.md)）

### 🏭 和椿科技 CRM 系統
- 相關檔案: [docs/teamsync/hechun-crm](./docs/teamsync/hechun-crm/)

| 版本 | 檔案 | 說明 | Live Demo |
|------|------|------|-----------|
| v1 | `v1/和椿科技CRM_0729_UI畫TS版.html` | 0729 UI 畫 TS 版 | [🔗 Demo](https://henry5720.github.io/work-docs/teamsync/hechun-crm/v1/%E5%92%8C%E6%A4%BF%E7%A7%91%E6%8A%80CRM_0729_UI%E7%95%ABTS%E7%89%88.html) |
| v2 | `v2/和椿科技CRM_0804_UI修正版.html` | 0804 UI 修正版 | [🔗 Demo](https://henry5720.github.io/work-docs/teamsync/hechun-crm/v2/%E5%92%8C%E6%A4%BF%E7%A7%91%E6%8A%80CRM_0804_UI%E4%BF%AE%E6%AD%A3%E7%89%88.html) |
| v2 | `v2/delivery/CRM_frontend_handoff.html` | 前端交接文件 | [🔗 Demo](https://henry5720.github.io/work-docs/teamsync/hechun-crm/v2/delivery/CRM_frontend_handoff.html) |
| v2 | `v2/review-v2/review_atlas.html` | Review Atlas 圖表 | [🔗 Demo](https://henry5720.github.io/work-docs/teamsync/hechun-crm/v2/review-v2/review_atlas.html) |

---

> 💡 **提示**: 這個專案採用文件分類管理，各類型文件請參考對應連結。
