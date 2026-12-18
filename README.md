# TVC

`Cracker vs Company` のWebゲームです。公開構成はReact / TypeScriptのフロントエンド、Cloudflare Worker API、ルーム単位のDurable Objects、D1です。`backend/` には旧Rust/Axumサーバーを残しており、ローカル開発とPostgreSQLからの一回限りの移行に使えます。

## フォルダ構成

```text
TVC/
├── frontend/          # React + TypeScript + Vite
│   └── src/
│       ├── assets/    # 画像などの静的リソース
│       ├── features/  # 機能単位のUI（game-board/）
│       ├── pages/     # 画面ごとのコンポーネントとCSS
│       ├── services/  # API・WebSocket処理
│       └── styles/    # 共通CSS
├── worker/             # Cloudflare Worker API、ゲームエンジン、Durable Object
├── backend/            # 旧Axum + SQLx（ローカル用・データ移行用）
│   └── src/
│       ├── api/       # HTTPハンドラー
│       ├── database/  # PostgreSQL接続
│       └── models/    # ドメインモデル（game/cards/は属性・カタログ・効果・デッキ定義に分割）
└── database/           # PostgreSQL旧スキーマとD1 migrations
```

生成物の `frontend/node_modules/`、`frontend/dist/`、`backend/target/` はGitの管理対象外です。

## 必要環境

- Node.js（npm）: Workersのローカル実行とデプロイに必要
- Cloudflareアカウント（D1データベースとWorkersを使う場合）
- Rust、PostgreSQL、`psql`: 旧バックエンドをローカル起動する場合、または既存DBをD1へ移行する場合のみ

Windowsでは、データ移行を行う場合にPostgreSQLの `psql` を実行できる状態にしてください。

## Cloudflare版の初回セットアップ

Cloudflare D1を作成し、表示されたIDを `wrangler.toml` の `database_id` に設定した後、次を実行します。

```powershell
npm ci
npm run db:remote
npm run dev:worker
```

開発サーバーは `http://127.0.0.1:8787` でフロントエンドとAPIを配信します。Workerの型チェックとフロントエンドビルドは `npm run check` で行えます。

## 旧Rust版をローカル起動する場合

以下はPostgreSQL/Axum構成をローカルで動かすための手順です。公開先の構成ではありません。

リポジトリのルートで作業します。

### 1. PostgreSQLのデータベースを作成

PostgreSQLに接続できるユーザーで実行します。

```powershell
psql -U postgres -c "CREATE DATABASE tvc;"
psql -U postgres -d tvc -f "database/create_rooms.sql"
```

既存DBを更新するときも同じSQLを適用してからバックエンドを再起動してください。旧版で進行中だった対戦はゲーム状態がDBに存在しないため、SQL適用時にロビーへ戻ります。旧版の盤面・手札を復元することはできません。

データベース名を変更する場合は、次の環境変数と合わせて変更してください。

### 2. バックエンドの環境変数を設定

```powershell
Copy-Item "backend/.example.env" "backend/.env"
```

`backend/.env` を編集し、PostgreSQLの接続情報を設定します。

```env
DATABASE_URL=postgres://postgres:YOUR_PASSWORD@localhost:5432/tvc
```

- `YOUR_PASSWORD`: PostgreSQLのパスワード
- `5432`: PostgreSQLのポート番号
- `tvc`: データベース名

`backend/.env` は認証情報を含むためコミットしないでください。

### 3. フロントエンドの依存関係をインストール

```powershell
cd frontend
npm ci
cd ..
```

### 4. バックエンドの依存関係をビルド

```powershell
cd backend
cargo build
cd ..
```

## 旧Rust版の開発サーバーの起動

バックエンドとフロントエンドは別のターミナルで起動します。

### バックエンド

```powershell
cd backend
cargo run
```

- アドレス: `http://127.0.0.1:3000`（`PORT` 未設定時）
- API: `http://127.0.0.1:3000/api/rooms`
- WebSocket: `ws://127.0.0.1:3000/api/rooms/{room_id}/ws`
- ターミナルにはHTTPの更新要求と、部屋作成・参加・ゲーム開始・手番確定・解決などのイベント、DB保存状態が出力されます。トークンや手札の内容は記録しません。

### フロントエンド

```powershell
cd frontend
npm run dev
```

- アドレス: `http://127.0.0.1:5173`
- Viteはポートを固定しているため、`5173`が使用中なら起動エラーになります。

フロントエンドの公開ビルドでは、ビルド時に接続先を設定します。`VITE_API_BASE_URL` はHTTP APIのURL、`VITE_WEBSOCKET_BASE_URL` はWebSocketのURL（公開環境では `wss://`）です。未設定の場合はローカル開発用URLを使います。バックエンドはクラウドの `PORT` 環境変数を読み、`0.0.0.0` で待ち受けます。

## Cloudflare Workers + Durable Objects + D1

公開構成はWorker（HTTP APIと静的フロントエンド）、ルーム単位のDurable Object（操作の直列化とWebSocket通知）、D1（ルームとゲーム状態の永続化）です。Rust版と同じAPIパス、JSONフィールド、ゲーム処理を `worker/src/` に実装しています。

設定はリポジトリルートの `wrangler.toml`、D1 schemaは `database/migrations/0001_rooms.sql` にあります。CloudflareアカウントでD1を作り、作成時に表示されたIDを設定します:

```powershell
npm ci
npx wrangler d1 create cracker-vs-company
```

作成結果の `database_id` を `wrangler.toml` に反映し、本番スキーマを作成します。

```powershell
npm run db:remote
```

既存のPostgreSQL部屋を引き継ぐ場合は、`backend/.env` の `DATABASE_URL` が有効で、`psql` とCloudflareのWrangler認証が利用できる状態で次を実行します。既存のD1 room IDは上書きせず、重複をスキップします。

```powershell
npm run migrate:postgres
```

ローカル開発とデプロイ:

```powershell
npm run db:local
npm run dev:worker
npm run check
npm run deploy
```

`npm run deploy` はフロントエンドをビルドしてからWorkerをデプロイします。PostgreSQLはローカル旧版と一回限りのデータ移行でのみ使用します。

## コマンド一覧

フロントエンド:

```powershell
cd frontend
npm run dev       # 開発サーバー
npm run lint      # Oxlint
npm run build     # 型チェックと本番ビルド
npm run preview   # ビルド結果の確認
```

バックエンド:

```powershell
cd backend
cargo run         # 開発サーバー
cargo fmt         # Rustコードの整形
cargo check       # コンパイル確認
cargo test        # テスト
```

変更後は、少なくともフロントエンドで `npm run lint` と `npm run build`、バックエンドで `cargo fmt --check` と `cargo check` を確認してください。

## 命名規則

基本的に識別子名は英語で記述します。

### 共通

- 名前は用途が分かる具体的な英語にする。
- 略語は既存APIの略語（例: `roomId`、`room_id`）以外では、原則として使わない。
- 同じ値をフロントエンドとバックエンドで共有する場合、既存のJSON形式に合わせる。
- 部屋IDなどの外部データは、勝手に変換せず、境界で型を定義して扱う。

### フロントエンド

| 対象 | 命名規則 | 例 |
| --- | --- | --- |
| ページフォルダ | 小文字のフォルダ名 | `pages/title/`、`pages/lobby/`、`pages/room/` |
| ページコンポーネント | `PascalCase` + `Page` | `TitlePage`、`LobbyPage`、`RoomPage` |
| コンポーネント・型・インターフェース | `PascalCase` | `TitlePage`、`RoomView` |
| 関数・変数・フック | `camelCase` | `createRoom`、`roomId`、`useNavigate` |
| モジュール定数 | `UPPER_SNAKE_CASE` | `API_BASE_URL` |
| ページのTSX/CSS | コンポーネント名と対応させる | `RoomPage.tsx`、`RoomPage.css` |
| 共通CSS・ユーティリティ | 小文字、必要な範囲でケバブケース | `global.css`、`header.css` |
| URLパス | 小文字、複数語は必要に応じてケバブケース | `/lobby`、`/room/:roomId` |

新しいページは `frontend/src/pages/<page-name>/` 配下にTSXとCSSを置き、ルーティングは `frontend/src/App.tsx` の `Routes` に追加します。

```text
frontend/src/pages/settings/
├── SettingsPage.tsx
└── SettingsPage.css
```

### バックエンド

| 対象 | 命名規則 | 例 |
| --- | --- | --- |
| ファイル・モジュール | `snake_case` | `websocket.rs`、`room.rs` |
| 構造体・列挙型・型エイリアス | `PascalCase` | `Room`、`RoomView`、`ApiError` |
| 関数・変数・引数 | `snake_case` | `create_room`、`room_id`、`player_token` |
| 定数・環境変数 | `UPPER_SNAKE_CASE` | `DATABASE_URL` |
| HTTPハンドラー | リソース名と動作を表すsnake_case | `create_room`、`join_room`、`set_ready` |

APIのJSONフィールドは既存実装に合わせて `snake_case` を使用します。例: `room_id`、`host_ready`、`player_token`。

### PostgreSQL

- テーブル名・カラム名は `snake_case` にする。
- テーブル名は複数形ではなく、既存のように用途を表す単数形も可だが、新規追加時は既存形式に合わせる。
- 主キーは原則 `<エンティティ名>_id` にする。例: `room_id`
- `BOOLEAN` の状態は `started`、`host_ready` のように、意味が明確な形容詞または過去分詞で表す。
- 新しいSQLは `database/` に配置する。

### Git運用

ブランチ名とコミットメッセージはチーム全員が追跡しやすいよう、次の形式を推奨します。

```text
feature/<機能名>
fix/<修正内容>
docs/<文書内容>
refactor/<対象>

feat: 部屋一覧を追加
fix: 部屋参加時のトークン更新を修正
docs: 環境構築手順を追加
```

ブランチ名とコミット本文は英語でも日本語でも構いませんが、1リポジトリ内では形式を統一してください。
