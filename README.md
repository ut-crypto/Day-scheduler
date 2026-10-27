# 円スケジュール

24時間の円で、毎日の **予定（外側の円）** と **実際（内側の円）** を記録するWebアプリです。
iPhone のホーム画面に追加するとアプリのように使えて、電波がなくても開けます。
Firebase を設定すると、iPhone と PC で同じデータを同期できます。

## できること

| タブ | 内容 |
|---|---|
| 予定 | 24時間の二重円。円をなぞって追加、空き部分をタップするとその隙間（前後の予定、なければ0:00/24:00まで）の時間で入力、タップで選択して端をドラッグで時間調整。履歴チップからワンタップ追加。日付をまたぐ予定は翌日分に分けて登録。重なった時は確認してから上書き |
| 合計 | 日曜〜土曜の1週間（または1日）の合計。カテゴリ別の合計と、その中の予定名ごとの内訳。予定・実際・1日平均・前週比 |
| 推移 | カテゴリまたは予定名ごとの、直近8週の週合計（予定と実際）。目標があれば目標線も表示 |
| 目標 | 「勉強を週20時間以上」「ゲームを週5時間以下」などの週の目標と達成状況（実際の時間で判定） |
| 日記 | 1日1件のメモ |
| ToDo | やることリスト（期限は任意） |

そのほか、曜日別テンプレート（平日・休日のルーティンを1日または1週間にまとめて適用）、
「予定どおりだった」日の予定を実際（内側）にまとめてコピー、別の日へのコピー、ダークモードがあります。

色とカテゴリは **予定名ごと** に保存されます（例：「数学」「英語」をカテゴリ「勉強」に入れる）。
設定画面でカテゴリ・予定名の名前、色、並び順を変えられます。

---

## 1. Render で公開する（無料）

1. <https://render.com> に GitHub アカウントでサインアップします。
2. ダッシュボードで **New → Blueprint** を選び、`ut-crypto/Day-scheduler` を選びます
   （非公開リポジトリの場合は、Render の GitHub アプリにこのリポジトリへのアクセスを許可します）。
3. `render.yaml` の内容（静的サイト `day-scheduler`）が表示されるので、そのまま **Apply** します。
4. ビルドが終わると `https://day-scheduler-xxxx.onrender.com` のようなURLが発行されます。

以後は `main` ブランチに変更を push するたびに自動で更新されます。

> Blueprint を使わない場合は **New → Static Site** で、Build Command に `npm ci && npm run build`、
> Publish Directory に `dist` を指定しても同じです。

## 2. iPhone のホーム画面に追加する

1. iPhone の **Safari** で発行されたURLを開きます。
2. 共有ボタン → **ホーム画面に追加** を押します。
3. 以後はホーム画面のアイコンから開きます（全画面表示・オフラインでも起動）。

**アプリの更新**：新しい版を公開すると、次にアプリを開いた時に自動で新しい版になります。
開いている間に新しい版が出た時は「新しいバージョンがあります」と表示されるので「更新」を押してください。
設定画面の「アプリの更新」からも、いつでも手動で最新版にできます（データは消えません）。

> ホーム画面から開いたアプリと Safari のタブでは、ログイン前のデータの保存場所が別になります。
> どちらか一方（おすすめはホーム画面のアイコン）に決めて使ってください。ログインして同期すれば、どこから開いても同じデータです。

## 3. iPhone と PC で同期する（Firebase・無料枠）

Firebase の設定をしないと、データはその端末のブラウザ内にだけ保存されます。
次の手順で Firebase のプロジェクトを作ると、ログインして同期できるようになります。

1. <https://console.firebase.google.com> で **プロジェクトを作成** します（Google アナリティクスはオフで構いません）。
2. **Authentication** → 始める → **ログイン方法** で次の2つを有効にします。
   - **Google**
   - **メール / パスワード**（iPhone のホーム画面アプリで Google ログインがうまくいかない時の予備）
3. **Authentication → 設定 → 承認済みドメイン** に、Render のドメイン（例：`day-scheduler-xxxx.onrender.com`）を追加します。
4. **Firestore Database** → データベースを作成 → ロケーションは `asia-northeast1（東京）` → **本番環境モード** で作成します。
5. Firestore の **ルール** タブに、このリポジトリの [`firestore.rules`](firestore.rules) の内容を貼り付けて **公開** します
   （自分のデータだけを読み書きできるルールです）。
6. **プロジェクトの設定**（歯車）→ マイアプリ → **ウェブアプリを追加（`</>`）** → 表示される `firebaseConfig` を
   [`src/firebaseConfig.ts`](src/firebaseConfig.ts) の `null` の部分に貼り付けて push します。

```ts
export const firebaseConfig: FirebaseOptions | null = {
  apiKey: '...',
  authDomain: '...firebaseapp.com',
  projectId: '...',
  storageBucket: '...',
  messagingSenderId: '...',
  appId: '...',
};
```

この値は公開されても問題ない種類のものです（データは手順5のルールで守られます）。

ログインすると、それまでその端末に入れていたデータをアカウントへ移すか聞かれます。
同期は自動で、オフラインの間に入れた分も、つながった時に送られます。

無料枠（Spark プラン）は Firestore の読み込みが1日5万回・書き込みが2万回までです。
このアプリは表示中の前後数か月分だけを読み込むので、個人で使う分には上限に届きません。

## 4. Google アナリティクス

Firebase の設定に `measurementId` が入っていると、使われ方を Google アナリティクスに記録します。

- **送るもの**：アプリを開いた回数、タブの切り替え（ページとして記録）、操作の回数、端末の種類
  - 操作の名前：`add_plan`（予定を追加）、`add_actual`（実際を追加）、`edit_entry`、`delete_entry`、`resize_entry`（端をドラッグ）、
    `copy_to_actual`、`copy_day`、`save_template`、`apply_template`、`save_goal`、`write_diary`、`add_todo`、`complete_todo`、`login`、`sign_up`
  - ログイン中は **Firebase のユーザー ID** をユーザー ID として送ります。メールアドレスはアナリティクスの規約で送れないため、
    誰のアカウントかは Firebase の **Authentication → ユーザー** の一覧（「ユーザー UID」の列）で照らし合わせます。
  - ユーザープロパティ：`login_method`（google / email）、`signed_in`、`app_mode`（home_screen / browser）
- **送らないもの**：予定名・メモ・日記・ToDo の中身、メールアドレス

見方：アナリティクスの **レポート → リアルタイム** ならすぐ反映されます。ほかのレポートは反映まで最大1〜2日ほどかかることがあります。
操作に付けている詳しい値（`method`：drag / chip / button、`minutes`：長さ など）をレポートで分けて見るには、
アナリティクスの **管理 → カスタム定義** でその名前を登録してください。

---

## 開発

```sh
npm install
npm run dev        # 開発サーバー
npm test           # 予定の計算（重なり・日付またぎ・集計）のテスト
npm run build      # 型チェック + 本番ビルド（dist/）
```

Firebase エミュレーターで同期を試す場合は `firebase emulators:start --only auth,firestore --project demo-day-scheduler`
を起動し、`VITE_FIREBASE_EMULATOR=1` を付けてビルドします（`src/firebaseConfig.ts` にはダミーの設定を入れます）。

構成：Vite + React + TypeScript。データは「日ごとの文書」（`users/{uid}/days/{日付}`）と
「設定の文書」（`users/{uid}/meta/main`）に分けて保存し、変わった項目だけを送るので、
2台で同時に別の項目を編集しても上書きし合いません。
