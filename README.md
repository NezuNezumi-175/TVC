# TVC

`Cracker vs Company` は2人対戦のWebゲームです。公開版はReact / TypeScriptのフロントエンドとCloudflare Workersで動きます。WorkerがHTTP APIと静的ファイルを配信し、Durable Objectsがルームごとの更新とWebSocket通知を扱い、D1がルームとゲーム状態を保存します。

## チームメンバー向けローカルテスト

Cloudflareアカウント、Rust、PostgreSQLは不要です。WranglerがローカルのWorker、D1、Durable Objectsを起動します。ローカルD1はSQLiteで動き、データは各自のPCに保存されます。Cloudflareの本番環境には接続しません。[D1のローカル開発](https://developers.cloudflare.com/d1/best-practices/local-development/)と[Wrangler開発サーバー](https://developers.cloudflare.com/workers/wrangler/commands/workers/)を参照してください。

### 必要なもの

- Git
- Node.js 22以上とnpm

### 起動

リポジトリのルートで実行します。

```powershell
npm ci
npm --prefix frontend ci
npm run db:local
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
npm run build
npx wrangler dev
```

別のターミナルでViteを起動します。

```powershell
npm run dev:frontend
```

<http://127.0.0.1:5173> を開きます。Viteは画面をホットリロードし、APIとWebSocketはWorker（ポート8787）へ接続します。Workerやゲーム処理の変更はWranglerが再読み込みします。

ローカルD1とDurable Objectsのデータは `.wrangler/` に保存されます。このフォルダーはGit管理外です。ローカルデータを初期化する場合は、サーバーを停止してから `.wrangler/state/` を削除し、`npm run db:local` を再実行します。

## Cloudflareへデプロイする場合

Cloudflareアカウントが必要なのは、D1の作成、リモートmigration、デプロイを行う担当者だけです。デプロイ済みURLをブラウザーで試すメンバーはCloudflareアカウントを必要としません。

担当者はCloudflareにログインし、D1データベースを作成します。

```powershell
npm ci
npm --prefix frontend ci
npx wrangler login
npx wrangler d1 create cracker-vs-company
```

作成結果の `database_id` を `wrangler.toml` の `d1_databases` に設定し、スキーマを適用してデプロイします。

```powershell
npm run db:remote
npm run deploy
```

`npm run deploy` はフロントエンドをビルドしてからWorkerをデプロイします。公開環境のURLはWranglerの出力で確認できます。

## PostgreSQLから既存ルームを移す場合

新しいローカルテスト環境には不要です。既存データの移行担当者は、PostgreSQLの接続先を `backend/.env` の `DATABASE_URL` に設定し、Cloudflareへログインした状態で、本番D1にスキーマを適用してから取り込みます。

```powershell
npm run db:remote
npm run migrate:postgres
```

取り込み処理は既存のD1ルームIDを上書きせず、重複分をスキップします。移行前にPostgreSQLのバックアップを作成してください。

## 旧Rustサーバーをローカルで使う場合

通常のローカルテストでは上記のWorker構成を使ってください。旧サーバーを確認する場合のみ、Rust toolchainとPostgreSQLを用意し、`backend/.env` に接続先を設定します。PostgreSQLには `database/create_rooms.sql` を適用してください。

まだDBがない場合は、PostgreSQLに接続できるユーザーで作成します。

```powershell
psql -U postgres -c "CREATE DATABASE tvc;"
psql -U postgres -d tvc -f "database/create_rooms.sql"
Copy-Item backend/.example.env backend/.env
```

`backend/.env` の `DATABASE_URL` を使うDBの接続先に変更してください。

バックエンドのターミナル:

```powershell
cd backend
cargo run
```

フロントエンドの別ターミナルでは、API接続先を旧Rustサーバーにして起動します。

```powershell
$env:VITE_API_BASE_URL = "http://127.0.0.1:3000"
cd frontend
npm ci
npm run dev
```

## よく使うコマンド

```powershell
npm run dev:worker       # Workerとビルド済み画面を起動（8787）
npm run dev:frontend     # Vite画面を起動（5173、Worker APIは8787）
npm run db:local         # ローカルD1にmigrationを適用
npm run check            # フロントエンドビルドとWorker型チェック
npm run deploy           # ビルドしてCloudflareへデプロイ
```

## 主なファイル

- `frontend/`: React画面とAPI/WebSocketクライアント
- `worker/src/index.ts`: Worker API、D1アクセス、Durable Object
- `worker/src/game.ts`: ゲーム状態とルール
- `wrangler.toml`: Worker、D1、Durable Object、静的ファイルの設定
- `database/migrations/`: D1スキーマ変更
- `backend/`: 旧RustサーバーとPostgreSQLデータ移行元
