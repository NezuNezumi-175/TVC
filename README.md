# TVC

`Cracker vs Company` のWebゲームです。React / TypeScript製のフロントエンド、Rust（Axum）製のバックエンド、PostgreSQLで構成されています。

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
├── backend/           # Axum + SQLx
│   └── src/
│       ├── api/       # HTTPハンドラー
│       ├── database/  # PostgreSQL接続
│       └── models/    # ドメインモデル（game/は盤面・カード・ルールに分割）
└── database/          # SQLスキーマ
```

生成物の `frontend/node_modules/`、`frontend/dist/`、`backend/target/` はGitの管理対象外です。

## ゲームMVPの暫定ルール

部屋のホストが攻撃側、参加者が防御側です。ゲーム開始後、攻撃側は第三リング外周の6つの中点から開始位置を選びます。盤面は中央の核拠点、各リングの6頂点、第三リングの6中点で構成し、隣り合う頂点と各リングの対応する頂点を道で結びます。

未指定だったカード値・構成には、MVP用の暫定値を設定しています。各デッキは50枚で、攻撃側は占領25枚・攻撃25枚、企業側は拠点25枚・攻撃25枚です。攻撃カードのダメージは1、拠点の耐久値は3、核拠点は5、攻撃側の共有耐久値は20です。攻撃側は開始地点から隣接する空きマスを占領し、占領地を残したまま領地を広げます。占領地に隣接する拠点または核拠点へ攻撃できます。企業側の攻撃は占領済みマスを指定して攻撃側の共有耐久値にダメージを与え、核拠点は攻撃対象にできません。手番中に選んだカードに応じて、占領・攻撃・拠点設置が可能なマスを盤面上に強調表示します。

各陣営は自分のターンに手札から最大3枚を順番に解決し、ターン開始時に手札が6枚になるまで補充します。山札が空になると捨て札を戻してシャッフルします。ゲーム状態とカード情報はバックエンドのメモリ上で管理します。

## 必要環境

- Node.js（npm）
- Rust（`rustc`、`cargo`）
- PostgreSQL(ver19)

Windowsでは、Rustは `rustup`、PostgreSQLは `psql` を実行できる状態にしてください。

## 初回セットアップ

リポジトリのルートで作業します。

### 1. PostgreSQLのデータベースを作成

PostgreSQLに接続できるユーザーで実行します。

```powershell
psql -U postgres -c "CREATE DATABASE tvc;"
psql -U postgres -d tvc -f "database/create_rooms.sql"
```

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

## 開発サーバーの起動

バックエンドとフロントエンドは別のターミナルで起動します。

### バックエンド

```powershell
cd backend
cargo run
```

- アドレス: `http://127.0.0.1:3000`
- API: `http://127.0.0.1:3000/api/rooms`
- WebSocket: `ws://127.0.0.1:3000/api/rooms/{room_id}/ws`

### フロントエンド

```powershell
cd frontend
npm run dev
```

- アドレス: `http://127.0.0.1:5173`
- Viteはポートを固定しているため、`5173`が使用中なら起動エラーになります。

フロントエンドとバックエンドの接続先は、`frontend/src/services/api.ts` の `API_BASE_URL` とバックエンドの起動アドレスに揃えてください。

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
