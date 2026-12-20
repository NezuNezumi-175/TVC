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
npm --prefix company-frontend ci
npm run db:local
```

```powershell
npm run dev:workers
```

このコマンドはCompany/MonitoringのローカルD1 migrationを適用してから両フロントエンドをビルドし、Game・Company・Monitoring WorkerとGame Frontend・Company FrontendのViteサーバーをまとめて起動します。Game画面は <http://localhost:5173>、Company画面はRoom画面から開くか <http://127.0.0.1:5174/rooms/ROOM_ID/virtual_company/home> を開きます。終了するときはターミナルで `Ctrl+C` を押すと全プロセスを終了します。

### 2人で試す

1台のPCで試す場合は、1つ目のブラウザーで部屋を作り、別のブラウザーまたはプライベートウィンドウで同じURLを開いて参加します。

同じネットワークの別PCから参加する場合は、ホストPCで次を実行します。

```powershell
npm run dev:workers -- --ip 0.0.0.0
```

ホストPCで `ipconfig` を実行してIPv4アドレスを確認し、他のメンバーは `http://<ホストPCのIPv4アドレス>:8787` を開きます。必要に応じてホストPCのファイアウォールでポート8787へのローカルネットワーク接続を許可してください。各メンバーがそれぞれ自分のPCで起動した場合、ローカルDBは別々なので同じ部屋には接続できません。

### フロントエンドを編集しながら試す

画面の変更をすぐ反映したい場合も、Game用D1を一度初期化した後は同じコマンドですべて起動できます。Company/Monitoring用migrationは起動時に適用されます。

```powershell
npm run db:local
npm run dev:workers
```

Game Frontendは<http://localhost:5173>、Company Frontendは<http://127.0.0.1:5174/rooms/ROOM_ID/virtual_company/home>で開きます。Company FrontendのAPIはGame Workerへ接続します。Workerやゲーム処理の変更はWranglerが再読み込みします。

3つのTypeScript Workerは同じ `.wrangler/state/` を使います。ローカルD1とDurable Objectsのデータはこのフォルダーに保存され、Git管理外です。ローカルデータを初期化する場合は、サーバーを停止してから `.wrangler/state/` を削除し、`npm run db:local` と `npm run db:company-local` を再実行します。

## Cloudflareへデプロイする場合

Cloudflareアカウントが必要なのは、D1の作成、リモートmigration、デプロイを行う担当者だけです。デプロイ済みURLをブラウザーで試すメンバーはCloudflareアカウントを必要としません。

担当者はCloudflareにログインし、D1データベースを作成します。

```powershell
npm ci
npm --prefix frontend ci
npm --prefix company-frontend ci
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
npm run dev:workers
npm run dev:workers     # 全Workerと2つのFrontendを起動
npm run dev:worker:group # TypeScript Workerのみを起動（手動構成用）
npm run dev:company      # Game/Company/Monitoring Workerを起動
npm run dev:frontend          # Game Frontend（5173、Worker APIは8787）
npm run dev:company-frontend  # Company Frontend（5174）
npm run db:local         # ローカルD1にmigrationを適用
npm run check            # フロントエンドビルドとWorker型チェック
npm run deploy           # ビルドしてCloudflareへデプロイ
```

## Worker構成

各Workerは独立したディレクトリと設定を持ちます。画面はReact、ゲームとCompany/Monitoringの処理はTypeScript、業務データはD1/SQLで実装します。共通イベント型と企業状態の契約だけを `shared/` に置いています。

- `game-worker/`: 既存ゲームAPI、Room DO、Queue producer
- `company-worker/`: 仮想企業の状態、Company DO、Queue consumer
- `monitoring-worker/`: 監視API、ログ・インシデント保存、Analytics Engine

Worker間の経路は Game → Queue → Company → Monitoring です。ゲーム画面の「企業インフラ」は盤面状態の影響を可視化し続けます。社内管理画面は別アプリとして `/rooms/<ROOM_ID>/virtual_company/home` から開き、Company Workerの静的Assetsで配信します。管理APIはGame Workerで参加トークンを確認してCompany Workerへ渡します。

Game WorkerとCompany WorkerはSPA fallbackより先に `/rooms/*` をWorkerへ渡します。CompanyポータルURLをGame WorkerからCompany Workerへ中継し、Company Worker側でRoomパスを静的Assetsのパスへ変換するためです。APIパスもWorker先行にし、SPAの `index.html` がAPI応答やポータルHTMLを横取りしないようにします。

## 仮想企業シミュレーション（段階実装）

### 第1段階：企業状態の分離

`company-worker/wrangler.toml` は独立したCompany WorkerとRoom単位のCompany DOを定義します。初期ネットワーク構成とシミュレーション状態はCompany DOに保存され、ゲーム側のRoom DOとは分かれています。

### 第2段階：ゲームイベント連携

ゲーム開始、確定済み盤面の変化、ターン終了、試合終了を `cvc-company-events` Queueへ送ります。Room DOの永続アウトボックスはQueueの送信失敗を再試行し、ゲーム処理は企業側の障害で巻き戻しません。Company WorkerはイベントIDと連番を確認して重複や順序ずれを処理します。

### 第3段階：企業状態ダッシュボード

対戦画面の「企業インフラ」からRoomごとのネットワーク状態を確認できます。表示する負荷と稼働率はゲーム内シミュレーション値です。Cloudflareの実測メトリクスではありません。

### 第4段階：監視履歴とメトリクス

Monitoring Worker専用D1にイベント履歴（イベントpayloadを含む）と最新スナップショットを保存し、Analytics Engineにシミュレーション値と実測したWorker処理時間を書き込みます。負荷が高い仮想ノードにはインシデントを作成し、回復時に解決状態へ移します。ダッシュボードはノード、インシデント、直近ログを5秒ごとに再取得します。

### 第5段階：仮想企業データ

Monitoring Worker専用D1にRoom別の架空社員、アカウント、顧客、注文、文書、サービス、ノード、接続、インシデントを保存します。ゲームD1とは別のデータベースを使い、すべての業務テーブルは `room_id` をキーに含めます。

盤面集計からノードへの係数と状態遷移は [`company-worker/SIMULATION_RULES.md`](company-worker/SIMULATION_RULES.md) に記載しています。対戦中の「盤面から企業状態への変換」欄で、最新イベントの駒数、各ノードの圧力、防御効果、計算後の負荷を確認できます。

### 第6段階：社内マスターとシステム台帳

Northstar Solutionsの7部署・架空社員24名・社内システム12件をRoom別Monitoring D1へ登録します。ネットワークはゾーンと重要度を持つ15ノードで構成し、各システムの状態は盤面シミュレーションの担当ノードに連動します。企業インフラ画面のネットワークマップでは、外部接続・DMZ・アクセス制御・業務・データの実務的な層構造と接続を表示し、確定盤面の駒・両陣営の攻撃フラッグを距離帯ごとに集計して重ねます。システムの定義コードは `company-worker/src/systems/` 内で業務領域ごとに分けています。部署別の利用権限、サンプル契約・案件、アクセス方針、監視ルールも初期データとして登録します。

Company/Monitoring用の新しいmigrationは `npm run dev:workers` 起動時に適用されます。既存のローカルデータは削除しません。

### 第7段階：Room別の社内管理UI

Company WorkerにはRoom別の会社マスター、部署、社員、顧客、契約、請求、IT資産、サービス、インシデント、監査ログを管理するAPIと画面があります。社内アカウントのHttpOnlyセッションCookieで認証し、すべての業務レコードをRoom IDで分離します。初回は初期設定キーで管理者を作り、管理者が社員アカウントと役割（人事・経理・営業・運用・監査）を登録します。権限は画面とAPIの両方で検証します。

Company WorkerのHTTPルーティングはHonoを使います。ルートと認証middlewareを `company-worker/src/app.ts`、`features/*/routes.ts`、`middleware/` に分け、業務処理は各featureの `service.ts` に置きます。Queue、Durable Object、シミュレーション、システム定義はHTTPルートから分離しています。

Company Frontendは `src/app/` にアプリ構成、`src/features/` に画面機能、`src/shared/` に共通APIクライアントを置きます。アプリ名と重なる `src/company/` フォルダーは設けません。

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
COMPANY_BOOTSTRAP_KEY=local-only-change-this-key
COMPANY_DEMO_ACCOUNTS=true
```

`monitoring-worker/.dev.vars`:

```text
INTERNAL_TOKEN=local-monitoring-token
```

```powershell
npm run db:local
npm run dev:worker
```

`npm run dev:worker` はCompany/Monitoring用migrationを適用してから3つのTypeScript Workerを起動します。`Ctrl+C` でWorker群をまとめて終了できます。

### Cloudflareへデプロイ

Queue、DLQ、専用D1を一度作成し、`monitoring-worker/wrangler.toml` と `company-worker/wrangler.toml` の `database_id` を同じD1作成結果に置き換えてからmigrationを適用します。監視、Company、Gameの順にデプロイします。各隣接Workerに同じ長いランダム値を秘密情報として登録します。

```powershell
npm run queue:create
npm run queue:create:dlq
npx wrangler d1 create cracker-vs-company-monitoring --config monitoring-worker/wrangler.toml
npm run db:remote
npm run db:company-remote
npm run deploy:monitoring
npx wrangler secret put INTERNAL_TOKEN --config monitoring-worker/wrangler.toml
npm run deploy:company
npx wrangler secret put MONITORING_INTERNAL_TOKEN --config company-worker/wrangler.toml
npx wrangler secret put INTERNAL_TOKEN --config company-worker/wrangler.toml
npx wrangler secret put COMPANY_BOOTSTRAP_KEY --config company-worker/wrangler.toml
npm run deploy
npx wrangler secret put COMPANY_INTERNAL_TOKEN --config game-worker/wrangler.toml
```

先に各Workerを一度デプロイしてからSecretを登録します。`wrangler secret put` はSecretを含む新しいWorkerバージョンを作成して即時デプロイするためです。`MONITORING_INTERNAL_TOKEN` はMonitoring側の `INTERNAL_TOKEN` と同じ値、Game側の `COMPANY_INTERNAL_TOKEN` はCompany側の `INTERNAL_TOKEN` と同じ値にします。本番用トークンにはローカル開発用の値を使わないでください。Queue等を作成済みの場合は作成コマンドを繰り返さず、Monitoring、Company、Game Workerの順にデプロイします。

初期設定キーは本番環境用に生成した長いランダム値を設定し、社内の初期管理者だけに安全な方法で共有してください。Roomごとの初回登録後、そのRoomの初期設定画面は閉じます。管理者は社内ポータルの「アカウント管理」からアカウントを追加・停止できます。

ハッカソンのデモを試しやすくするため、Company Workerではデモアカウントを有効にしています。ログイン画面にアカウント、パスワード、ロールが表示され、選ぶと入力欄へ反映されます。デモアカウントはRoomごとに作成されます。公開デモ用の共通アカウントなので、実在する個人情報や業務データは登録しないでください。無効にする場合は `company-worker/wrangler.toml` の `COMPANY_DEMO_ACCOUNTS` を `false` に変更して再デプロイします。

## 主なファイル

- `frontend/` (`game_frontend`): 対戦画面と盤面から企業状態への影響の可視化
- `company-frontend/` (`company_frontend`): Room別の会社業務を管理するReactアプリ
- `game-worker/src/index.ts`: Game Worker API、Game Room DO
- `game-worker/src/game.ts`: ゲーム状態とルール
- `company-worker/src/index.ts`: Workerイベントの入口
- `company-worker/src/app.ts`: HonoによるCompany HTTPルーティング
- `company-worker/src/features/`: 社内認証、業務API、監視、シミュレーション
- `company-worker/src/durable-objects/`, `src/queues/`, `src/systems/`: 永続状態、Queue処理、企業システム定義
- `company-frontend/src/app/`, `src/features/`, `src/shared/`: 画面構成、機能別UI、共通API
- `monitoring-worker/src/index.ts`: Monitoring API、D1/Analytics Engine処理
- `shared/`: Worker間イベントと企業状態の契約
- `game-worker/wrangler.toml`, `company-worker/wrangler.toml`, `monitoring-worker/wrangler.toml`: Worker別設定
- `database/migrations/`: D1スキーマ変更
- `.env.example`: PostgreSQLからD1へ移行するときの接続設定例
