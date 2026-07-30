# 霓虹貪食蛇 Neon Snake

一款可直接在瀏覽器遊玩的霓虹街機風貪食蛇。支援鍵盤、觸控、三種難度、限時特殊物品、無敵穿牆、裝置內最高分與響應式版面。

## 本機預覽

使用任一靜態網站伺服器開啟專案根目錄，例如：

```powershell
python -m http.server 4173
```

接著開啟 `http://localhost:4173`。

## 驗證與建置

```powershell
node --test tests/game-engine.test.mjs
node scripts/build.mjs
```

建置結果會放在 `dist/`，可直接部署至 GitHub Pages。
