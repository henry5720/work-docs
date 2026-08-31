# IG v1.2.23 更新與資料遷移

## 同一台電腦更新

1. 完全關閉 v1.2.13、v1.2.18，確認沒有殘留程式或 browser 視窗。
2. 按 `Win + R`，輸入 `%APPDATA%`。
3. 備份下列存在的整個資料夾到其他磁碟：

   ```text
   sc-ai-browser-vite
   shuchen-ai-browser-vite
   ```

4. 安裝 v1.2.23。
5. 第一次開啟後確認 App 資料庫、帳號、任務仍在。正常更新不需要覆蓋備份。
6. 若資料遺失，關閉 v1.2.23，再把備份資料夾覆蓋回 `%APPDATA%`。

## 沿用舊 IG 登入：外部 Chrome 模式

v1.2.23 預設使用 Electron WebContentsView，不能直接使用舊外部 Chrome 的登入 session。要沿用舊 session，從桌面捷徑的「內容 → 目標」取得新版 `.exe` 路徑，再以 PowerShell 啟動：

```powershell
$env:VTEK_USE_WCV = '0'
Start-Process '新版程式.exe的完整路徑'
```

此模式讀取：

```text
%APPDATA%\sc-ai-browser-vite\Profile\instagram-<ID>\
```

不要同時開啟舊版與新版，否則同一份 profile 可能被鎖定。

## 換電腦

可用備份覆蓋帶走資料庫、設定與 RPA 資料；但 IG Cookie 受 Windows DPAPI 保護，複製到另一台電腦後預期仍需重新登入 IG。

## 確認各 IG browser 是否已登入

檔案只能顯示可能有 session，不能保證有效。請用上方 `VTEK_USE_WCV=0` 方式啟動 v1.2.23，再：

1. 左側點 **Instagram**。
2. 逐一開啟既有 browser profile。
3. 判斷結果：
   - 直接進 IG 首頁、帳號頁，看到頭像或內容：已登入。
   - 出現帳號密碼登入頁，或網址是 `/accounts/login/`：未登入。
   - 出現 challenge、驗證碼、可疑登入確認：session 已失效，需完成驗證或重新登入。

直接正常開 v1.2.23 看到未登入是預期行為，因為預設 WebContentsView 使用新 session，不代表舊外部 Chrome profile 已遺失。
