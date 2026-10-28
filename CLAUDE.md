# 円スケジュール（開発メモ）

- 画面の言葉は日本語。二重円は外側＝「予定」、内側＝「実際」（「実績」は使わない）。
- 利用者に見える変更を公開するたびに `npm version <新しい番号> --no-git-tag-version` でバージョンを上げ、
  README の「バージョン」の表に1行足す。決まり：大きな作り直し＝大、機能の追加・変更＝中（小は0に）、修正・小さな調整＝小。
- `src/firebaseConfig.ts` には本番の Firebase 設定が入っている。ブラウザでのテストは本番につながない形で行う
  （`vite build --mode offline`＝同期なし、`--mode emulator`＝Firebase エミュレーター。設定ファイルは書き換えない）。
  本番のアナリティクスやデータにテストの記録を送らない。
- 確認：`npm test`（計算ロジック・設定のずれ）、`npm run build`（型チェック＋ビルド）、`npm run test:e2e`（画面）、
  `npm run test:emulator`（ルール・同期・管理者・アカウント削除）。テストは `tests/` に置く。
- `firestore.rules` を変えたら、Firebase のコンソールで貼り付けて公開してもらう必要がある（利用者に伝える）。
