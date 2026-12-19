# TVC

`Cracker vs Company` は2人対戦のWebゲームです。公開版はReact / TypeScriptのフロントエンドとCloudflare Workersで動きます。WorkerがHTTP APIと静的ファイルを配信し、Durable Objectsがルームごとの更新とWebSocket通知を扱い、D1がルームとゲーム状態を保存します。

## チームメンバー向けローカルテスト

CloudflareアカウントやPostgreSQL接続は不要です。WranglerがローカルのWorker、D1、Durable Objectsを起動します。ローカルD1はSQLiteで動き、データは各自のPCに保存されます。Cloudflareの本番環境には接続しません。[D1のローカル開発](https://developers.cloudflare.com/d1/best-practices/local-development/)と[Wrangler開発サーバー](https://developers.cloudflare.com/workers/wrangler/commands/workers/)を参照してください。

### 必要なもの

- Git
- Node.js 22以上とnpm

### 起動

リポジトリのルートで実行します。

仮想企業をローカルで使うには、起動前に後述の各Worker用 `.dev.vars` を作成してください。

```powershell
npm ci
npm --prefix frontend ci
npm run db:local
npm run db:company-local
npm run dev:worker
```

ブラウザーで <http://127.0.0.1:8787> を開きます。`dev:worker` はフロントエンドをビルドしてからWorkerを起動します。終了するときはターミナルで `Ctrl+C` を押します。

### 2人で試す

1台のPCで試す場合は、1つ目のブラウザーで部屋を作り、別のブラウザーまたはプライベートウィンドウで同じURLを開いて参加します。

同じネットワークの別PCから参加する場合は、ホストPCで次を実行します。

```powershell
npm run dev:worker -- --ip 0.0.0.0
```

ホストPCで `ipconfig` を実行してIPv4アドレスを確認し、他のメンバーは `http://<ホストPCのIPv4アドレス>:8787` を開きます。必要に応じてホストPCのファイアウォールでポート8787へのローカルネットワーク接続を許可してください。各メンバーがそれぞれ自分のPCで起動した場合、ローカルDBは別々なので同じ部屋には接続できません。

### フロントエンドを編集しながら試す

画面の変更をすぐ反映したい場合は、2つのターミナルを使います。最初にWorker用の静的ファイルを作り、Workerを起動します。

```powershell
npm run db:local
npm run db:company-local
npm run dev:worker
```

別のターミナルでViteを起動します。

```powershell
npm run dev:frontend
```

<http://127.0.0.1:5173> を開きます。Viteは画面をホットリロードし、APIとWebSocketはWorker（ポート8787）へ接続します。Workerやゲーム処理の変更はWranglerが再読み込みします。

3 Workerで同じ `.wrangler/state/` を使うように設定しています。ローカルD1とDurable Objectsのデータはこのフォルダーに保存され、Git管理外です。ローカルデータを初期化する場合は、サーバーを停止してから `.wrangler/state/` を削除し、`npm run db:local` と `npm run db:company-local` を再実行します。

## Cloudflareへデプロイする場合

Cloudflareアカウントが必要なのは、D1の作成、リモートmigration、デプロイを行う担当者だけです。デプロイ済みURLをブラウザーで試すメンバーはCloudflareアカウントを必要としません。

担当者はCloudflareにログインし、D1データベースを作成します。

```powershell
npm ci
npm --prefix frontend ci
npx wrangler login
npx wrangler d1 create cracker-vs-company --config game-worker/wrangler.toml
```

作成結果の `database_id` を `game-worker/wrangler.toml` の `d1_databases` に設定し、スキーマを適用してデプロイします。

```powershell
npm run db:remote
npm run deploy
```

`npm run deploy` はフロントエンドをビルドしてGame Workerをデプロイします。仮想企業を含む全体をデプロイする場合は、後述の3 Worker構成の手順を使ってください。

## PostgreSQLから既存ルームを移す場合

新しいローカルテスト環境には不要です。既存データの移行担当者は、`.env.example` を `.env` にコピーしてPostgreSQL接続先 `DATABASE_URL` を設定し、Cloudflareへログインした状態で、本番D1にスキーマを適用してから取り込みます。

```powershell
npm run db:remote
npm run migrate:postgres
```

取り込み処理は既存のD1ルームIDを上書きせず、重複分をスキップします。移行前にPostgreSQLのバックアップを作成してください。

## よく使うコマンド

```powershell
npm run dev:worker       # Workerとビルド済み画面を起動（8787）
npm run dev:frontend     # Vite画面を起動（5173、Worker APIは8787）
npm run db:local         # ローカルD1にmigrationを適用
npm run check            # フロントエンドビルドとWorker型チェック
npm run deploy           # ビルドしてCloudflareへデプロイ
```

## Worker構成

各Workerは独立したディレクトリとWrangler設定を持ちます。共通イベント型と企業状態の契約だけを `shared/` に置いています。

- `game-worker/`: 既存ゲームAPI、Room DO、Queue producer
- `company-worker/`: 仮想企業の状態、Company DO、Queue consumer
- `monitoring-worker/`: 監視API、ログ・インシデント保存、Analytics Engine、R2アーカイブ

Worker間の経路は Game → Queue → Company → Service Binding → Monitoring です。ブラウザーからはGame Workerだけを呼び、Room参加トークンとWorker間の秘密値を順に確認します。

## 仮想企業シミュレーション（段階実装）

### 第1段階：企業状態の分離

`company-worker/wrangler.toml` は独立したCompany WorkerとRoom単位のCompany DOを定義します。初期ネットワーク構成とシミュレーション状態はCompany DOに保存され、ゲーム側のRoom DOとは分かれています。

### 第2段階：ゲームイベント連携

ゲーム開始、確定済み盤面の変化、ターン終了、試合終了を `cvc-company-events` Queueへ送ります。Room DOの永続アウトボックスはQueueの送信失敗を再試行し、ゲーム処理は企業側の障害で巻き戻しません。Company WorkerはイベントIDと連番を確認して重複や順序ずれを処理します。

### 第3段階：企業状態ダッシュボード

対戦画面の「企業インフラ」からRoomごとのネットワーク状態を確認できます。表示する負荷と稼働率はゲーム内シミュレーション値です。Cloudflareの実測メトリクスではありません。

### 第4段階：監視履歴とメトリクス

Monitoring Worker専用D1にイベント履歴と最新スナップショットを保存し、Analytics Engineにシミュレーション値と実測したWorker処理時間を書き込みます。イベントと対応する状態はRoom別のR2オブジェクトにもアーカイブします。負荷が高い仮想ノードにはインシデントを作成し、回復時に解決状態へ移します。ダッシュボードはノード、インシデント、直近ログを5秒ごとに再取得します。

### 第5段階：仮想企業データ

Monitoring Worker専用D1にRoom別の架空社員、アカウント、顧客、注文、文書、サービス、ノード、接続、インシデントを保存します。ゲームD1とは別のデータベースを使い、すべての業務テーブルは `room_id` をキーに含めます。

盤面集計からノードへの係数と状態遷移は [`company-worker/SIMULATION_RULES.md`](company-worker/SIMULATION_RULES.md) に記載しています。対戦中の「盤面から企業状態への変換」欄で、最新イベントの駒数、各ノードの圧力、防御効果、計算後の負荷を確認できます。

### ローカル起動

各Workerのフォルダーに `.dev.vars` を作り、隣接Worker同士で一致するローカル用値を設定してから起動します。

`game-worker/.dev.vars`:

```text
COMPANY_INTERNAL_TOKEN=local-company-token
```

`company-worker/.dev.vars`:

```text
INTERNAL_TOKEN=local-company-token
MONITORING_INTERNAL_TOKEN=local-monitoring-token
```

`monitoring-worker/.dev.vars`:

```text
INTERNAL_TOKEN=local-monitoring-token
```

```powershell
npm run db:local
npm run db:company-local
npm run dev:worker
```

Wranglerは3つのWorkerをローカルで起動し、Service BindingとQueueを接続します。Company WorkerとMonitoring Workerの内部APIは、それぞれ隣のWorkerだけが知るトークンを確認します。

### Cloudflareへデプロイ

Queue、DLQ、R2 bucket、専用D1を一度作成し、`monitoring-worker/wrangler.toml` の `database_id` をD1作成結果に置き換えてからmigrationを適用します。監視、企業、ゲームの順にデプロイします。各隣接Workerに同じ長いランダム値を秘密情報として登録します。

```powershell
npm run queue:create
npm run queue:create:dlq
npm run bucket:create
npx wrangler d1 create cracker-vs-company-monitoring --config monitoring-worker/wrangler.toml
npm run db:company-remote
npx wrangler secret put INTERNAL_TOKEN --config monitoring-worker/wrangler.toml
npm run deploy:monitoring
npx wrangler secret put MONITORING_INTERNAL_TOKEN --config company-worker/wrangler.toml
npx wrangler secret put INTERNAL_TOKEN --config company-worker/wrangler.toml
npm run deploy:company
npx wrangler secret put COMPANY_INTERNAL_TOKEN --config game-worker/wrangler.toml
npm run deploy
```

本番用トークンにはローカル開発用の値を使わないでください。Queue等を作成済みの場合は作成コマンドを繰り返さず、Monitoring、Company、Game Workerの順にデプロイします。

## 主なファイル

- `frontend/`: React画面とAPI/WebSocketクライアント
- `game-worker/src/index.ts`: Game Worker API、Game Room DO
- `game-worker/src/game.ts`: ゲーム状態とルール
- `company-worker/src/index.ts`: Company Worker、Company DO、Queue consumer
- `monitoring-worker/src/index.ts`: Monitoring API、D1/Analytics Engine/R2処理
- `shared/`: Worker間イベントと企業状態の契約
- `game-worker/wrangler.toml`, `company-worker/wrangler.toml`, `monitoring-worker/wrangler.toml`: Worker別設定
- `database/migrations/`: D1スキーマ変更
- `.env.example`: PostgreSQLからD1へ移行するときの接続設定例
