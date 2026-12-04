# 傳影片給我之前，先壓小

影片太大會下載不了。請先壓成 h264 mp4 再傳：畫質差一點沒關係，點開播得出來、看得出發生什麼事就好。

你只需要裝 **ffmpeg**，其他都不用裝。

## 1. 裝 ffmpeg

| 系統 | 指令 |
|---|---|
| Windows | `winget install Gyan.FFmpeg`（裝完重開終端機） |
| macOS | `brew install ffmpeg` |
| Ubuntu / Debian | `sudo apt install ffmpeg` |

確認裝好了：`ffmpeg -version` 有印出版本。

## 2. 壓

挑一種做法就好。

### 有 AI agent（Claude Code、Codex、Cursor…）

不用裝 skill。把下面這段貼給 agent，換掉檔名：

```text
讀 https://raw.githubusercontent.com/henry5720/agent-config/main/skills/compress-video/SKILL.md
照它把 <影片路徑> 壓小。整支都要，不用問我要留哪段。
```

agent 會自己量原檔、壓完抽一張圖確認看得清楚，最後回報壓完多大。

常常要壓的話，再把這份 skill 裝起來：把 `SKILL.md` 存到 `~/.claude/skills/compress-video/SKILL.md`（Claude Code），之後說「這支影片太大，幫我壓」就會用到。

### 沒有 agent，自己下指令

在影片所在的資料夾跑，把 `IN.mov` 換成你的檔名：

```bash
ffmpeg -i IN.mov -vf "scale=-2:720" -c:v libx264 -crf 28 -preset slow -pix_fmt yuv420p -an -movflags +faststart out.mp4
```

| 想改什麼 | 怎麼改 |
|---|---|
| 只要其中一段 | 在 `-i` **前面**加 `-ss 00:00:38 -to 00:00:52` |
| 要留聲音 | 刪掉 `-an` |
| 還是太大 | 先剪短，再加 `-r 15`，最後才把 `-crf 28` 改成 `32` |

## 3. 確認

- 點開 `out.mp4` 播得出來，畫面上的字還看得懂。
- 檔案比原本小很多（通常剩幾 MB）。

都對就把 `out.mp4` 傳給我。

## 相關工具

| 工具 | 是什麼 | 什麼時候用 |
|---|---|---|
| [ffmpeg](https://ffmpeg.org/) | 處理影片的指令列工具，兩個 skill 都靠它 | 一定要裝 |
| [compress-video](https://github.com/henry5720/agent-config/blob/main/skills/compress-video/SKILL.md) | 我的 skill，只做一件事：壓成別人點開就能播的小檔 | 影片太大、要傳給別人 |
| [ffmpeg-skill](https://github.com/kajisho5/ffmpeg-skill) | 別人寫的剪片工具箱：剪接、字幕、直式 9:16、音量、匯出成各平台格式。要 Python 3.10+、FFmpeg 6.1+ | 要剪片、做短影音。它沒有專門的「壓小」流程，壓檔用上面那個 |
| [FFmpeg H.264 指南](https://trac.ffmpeg.org/wiki/Encode/H.264) | 官方的 `-crf`、`-preset` 說明 | 要自己細調畫質和大小 |
