# Cracker vs Company プロジェクト概要

## プロダクト

**Cracker vs Company** は、攻撃側（Cracker）と防衛側（Company）が六角形の盤面で戦う、2人対戦のブラウザーゲームです。部屋を作って共有し、相手が参加したら準備完了をそろえて対戦を開始します。

攻撃側はマルウェア駒を広げて攻撃先を指定し、防衛側はセキュリティ駒やバックアップで攻撃をしのぎます。駒の情報を隠したまま同時に行動を決め、両者が確定した時点で盤面を解決するため、配置の読み合いが中心になります。勝敗は、攻撃側が核サーバーに3回到達するか、防衛側が15ターンを耐えることで決まります。

## アーキテクチャ

```mermaid
flowchart LR
    Browser[ブラウザー<br/>React / TypeScript]
    Worker[Cloudflare Worker<br/>HTTP API・静的ファイル]
    DO[Durable Object<br/>ルームごとの処理・WebSocket]
    D1[(Cloudflare D1<br/>ルーム・ゲーム状態)]
    Browser -->|画面配信| Worker
    Browser -->|REST: 部屋操作・ゲーム操作| Worker
    Browser <-->|WebSocket: 部屋更新通知| Worker
    Worker --> DO
    DO -->|状態の読込・保存| D1
    DO -->|検証・状態遷移| Rules[ゲームルール<br/>worker/src/game.ts]
```

Worker がフロントエンドのビルド成果物と API の入口を提供します。部屋 ID から Durable Object を選び、部屋単位で操作を処理します。Durable Object はゲーム状態を D1 に保存し、部屋に接続中の WebSocket へロビー状態の更新を通知します。ゲーム盤面そのものは WebSocket で全員に配信せず、各プレイヤーが認証付き GET で自分向けのビューを取得します。

### 現行構成と旧構成

リポジトリの README とデプロイ設定が示す現行の標準構成は **React + Cloudflare Workers + Durable Objects + D1** です。`backend/` には Axum/Tokio と PostgreSQL を使う旧 Rust サーバーが残っており、既存 PostgreSQL データを D1 へ移すスクリプトもあります。Rust サーバーを使う手順は README で旧サーバーのローカル確認として案内されています。両バックエンドにはゲームルールの実装があるため、変更時は現行 Worker と旧 Rust 実装の差分に注意が必要です。

## ルーム作成から対戦まで

```mermaid
sequenceDiagram
    actor Host as ホスト
    actor Guest as ゲスト
    participant UI as React UI
    participant W as Worker
    participant DO as Durable Object
    participant DB as D1

    Host->>UI: 部屋を作成
    UI->>W: POST /api/rooms
    W->>DB: room_id と host_token を登録
    W->>DO: 部屋を初期化
    W-->>UI: room_id・player_token・role
    UI-->>Host: 部屋 URL を表示
    Guest->>UI: 部屋 ID で参加
    UI->>W: POST /api/rooms/{id}/join
    W->>DO: join 操作
    DO->>DB: guest_token を保存
    DO-->>UI: guest の player_token と部屋概要
    UI->>W: WebSocket 接続（room_id・token）
    W->>DO: 接続をルームへ振り分け
    DO-->>UI: 現在の部屋概要
    Host->>UI: 準備完了
    UI->>W: POST /ready
    W->>DO: トークン検証・準備状態更新
    DO->>DB: 部屋状態を保存
    DO-->>UI: WebSocket 通知
    Guest->>UI: 準備完了
    UI->>W: POST /ready
    W->>DO: トークン検証・準備状態更新
    DO->>DB: 部屋状態を保存
    DO-->>UI: WebSocket 通知
    Host->>UI: 対戦開始
    UI->>W: POST /start
    W->>DO: 両者準備済みか検証し newGame()
    DO->>DB: 初期ゲーム状態を保存
    DO-->>UI: WebSocket で開始状態を通知
    UI->>W: GET /game?token=...
    W->>DO: プレイヤー別 GameView を要求
    DO-->>UI: 自分向けの盤面ビュー
```

## ゲーム操作のフロー

```mermaid
flowchart TD
    A[対戦開始] --> B[攻撃側が外周に最初の駒を置く]
    B --> C[防衛側がバックアップを3個配置]
    C --> D[初期探知: 各自最大3回]
    D --> E[両者が初期探知を確定]
    E --> F[Planning: 各自が自分の仮盤面で行動]
    F --> G{行動の種類}
    G -->|配置・変換| H[配置条件と上限を検証]
    G -->|フラッグ指定| I[攻撃対象候補を更新]
    G -->|配置取消| J[未確定の仮配置を戻す]
    H --> K[プレイヤー別 GameView を返す]
    I --> K
    J --> K
    K --> L{両者が確定したか}
    L -->|いいえ| F
    L -->|はい| M[仮盤面を共有盤面へ統合]
    M --> N[防衛効果・攻撃・破壊を解決]
    N --> O{勝利条件を満たしたか}
    O -->|攻撃側: 核に3回到達| P[攻撃側勝利]
    O -->|15ターン経過| Q[防衛側勝利]
    O -->|まだ| R[ターンを進める]
    R --> F
```

## ドメイン設計

### 境界づけ

- **Room**: 6文字の部屋 ID、ホスト/ゲストのプレイヤートークン、準備状態、開始状態、再戦準備状態を持ちます。トークンから陣営を決め、部屋単位で認証します。
- **Game**: フェーズ、ターン、盤面、攻撃フラッグ、探知回数、確認状態、勝者を持つ対戦状態です。Worker では `worker/src/game.ts` が状態とルールをまとめ、`worker/src/pieces.ts` が駒の陣営・配置範囲・攻撃力・配置上限などを定義します。
- **Board / Tile / Coord**: 半径5の六角形盤面は軸座標 `(q, r)` で表され、91タイルを持ちます。中央タイルは核サーバーです。各タイルは駒、配置不能ターン、探知耐性、バリア、配置ターンなどを保持します。
- **GameView**: 内部の Game 全体を返さず、プレイヤーの陣営に応じて駒や統計を隠した表示用データです。Planning 中は自分の仮盤面を基に表示し、相手の仮配置を隠します。
- **ClientMessage**: `place`、`scan`、`toggle_flag`、`confirm` などの操作コマンドです。クライアントは意図を送り、サーバー側がフェーズ・陣営・配置条件・回数上限を検証して状態遷移させます。

### 状態と秘匿

Planning では共有盤面 `board` に加え、攻撃側と防衛側それぞれの仮盤面 `player_boards` を持ちます。プレイヤーは自分の配置を確認・取消でき、相手の配置や駒種は確認前に知ることができません。両者が確定すると、仮盤面の変更を共有盤面へ統合します。同じ空きタイルに双方が配置した場合は両方の配置を採用せず、そのタイルを1ターン配置不能にします。

探知記録、残り探知回数、攻撃回数、配置上限情報もプレイヤー単位のビューに整形します。攻撃時のフラッグは対象候補で、攻撃回数ごとに候補からランダムに選ばれます。バックアップ駒が盤面に残っている間は核への攻撃を無効化し、核に3回攻撃が通ると攻撃側の勝利です。

## 実装上の難所・アピールポイント

1. **同時行動と情報秘匿**: 1つの共有盤面だけでは相手の未確定配置が漏れるため、両陣営の仮盤面と公開用ビューを分けています。確定後に差分を統合し、衝突ルールも適用します。
2. **部屋単位の競合制御**: Durable Object を部屋 ID から決定し、同じ部屋への要求を1か所で順番に処理することで、同時操作による状態の上書きを避けます。Worker 実装では request queue を持っています。
3. **複合的なルール解決**: 六角座標の距離・隣接、駒ごとの配置距離や上限、クールダウン、探知、バリア、駒の相互作用、複数の攻撃の解決をターン確定時に順序立てて処理します。
4. **ビューと認証の分離**: プレイヤートークンを各 API で検証し、サーバー側で陣営を決定します。ゲーム操作の応答とゲーム取得 API は、要求者の陣営用 GameView を返します。
5. **永続化状態の互換性確認**: D1 の `game_state` は JSON として保存され、`version` と盤面構造を検証して読み込みます。未対応状態を検出した場合は不正なゲーム状態を使い続けず、必要に応じてロビーへ戻します。
6. **再接続可能なクライアント**: ロビー更新を WebSocket で受けつつ、盤面取得やゲーム操作は HTTP API で行うため、通知経路と状態変更の経路を分離しています。セッションのプレイヤートークンはブラウザーの `sessionStorage` に保持します。

## 技術構成と選択理由

| 技術 | 役割 | このプロダクトでの理由 |
| --- | --- | --- |
| React 19 / TypeScript / Vite | SPA、画面遷移、盤面 UI、型付き API クライアント | 部屋・ロビー・盤面を画面単位で分けやすく、盤面操作の状態と表示を型で扱えます。Vite は開発時の高速な再読み込みと静的ビルドを担います。 |
| Cloudflare Workers | HTTP API と静的ファイル配信 | 小規模な対戦サービスをサーバー管理なしで公開でき、フロントエンドと API を同じ配布単位にできます。 |
| Durable Objects | 部屋ごとの状態処理、WebSocket 接続管理 | 対戦の整合性境界が「部屋」であるため、部屋 ID に紐づく単一の処理主体が状態更新を直列化する構造と合います。 |
| Cloudflare D1 | ルームとゲーム状態の永続化 | Worker から直接利用できる SQLite 互換の DB で、ローカル Wrangler 環境でも本番に近い構成を再現できます。 |
| WebSocket | ロビー・部屋状態の更新通知 | 準備状態や対戦開始などの変化を相手へ即時に知らせます。権威状態の更新は HTTP 操作を通じてサーバー側で行います。 |
| Rust / Axum / Tokio / PostgreSQL（旧系） | 旧 API サーバー・既存データ移行元 | 既存サーバーと PostgreSQL データの保守、移行経路として保持されています。新規の標準起動・デプロイ経路とは区別されています。 |

## 主なコード位置

- `frontend/src/`: React アプリ、画面、六角盤面 UI、API/WebSocket クライアント
- `worker/src/index.ts`: Worker ルーティング、Durable Object、部屋操作、永続化、通知
- `worker/src/game.ts`: ゲーム状態、操作検証、ターン解決、プレイヤー別ビュー
- `worker/src/pieces.ts`: 駒の種類とルール定数
- `database/migrations/`: D1 スキーマ
- `scripts/migrate-postgres-to-d1.mjs`: PostgreSQL から D1 への移行
- `backend/`: 旧 Rust/Axum サーバーと旧ゲームモデル
- `wrangler.toml`: Worker、Durable Object、D1、静的ファイルの結線

## ローカル開発

README に記載の標準起動は Node.js 22 以上と npm を使い、Wrangler のローカル Worker・D1・Durable Objects で動かします。フロントエンドと Worker をまとめて起動する場合は次の手順です。

```powershell
npm ci
npm --prefix frontend ci
npm run db:local
npm run dev:worker
```

フロントエンドを Vite で個別にホットリロードする構成や、Cloudflare へのデプロイ、旧 PostgreSQL サーバーの起動手順は `README.md` を参照してください。
