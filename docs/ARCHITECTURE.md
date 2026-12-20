# TVC 技術スタックとアーキテクチャ

## プロダクト概要

TVC（Cracker vs Company）は、2人対戦のサイバー攻防ゲームと、対戦盤面の変化で状態が変わる仮想企業シミュレーションを組み合わせたWebアプリです。ゲームの確定盤面をイベントとして企業システムへ伝え、ネットワーク状態・業務システム・監視ログやインシデントに反映します。

## 技術スタック

| 領域 | 採用技術 | 用途 |
| --- | --- | --- |
| 言語 | TypeScript | フロントエンド、Worker、共有契約 |
| ゲームUI | React 19、React Router 7、Vite 8 | 対戦画面とルーティング |
| 会社ポータルUI | React 19、React Router 7、Vite 8 | 社内業務・管理画面 |
| API | Cloudflare Workers、Hono 4 | HTTP API、Company Workerのルーティング/middleware |
| ルームの即時処理 | Cloudflare Durable Objects、WebSocket | ルーム単位の直列更新、対戦状態の配信 |
| イベント連携 | Cloudflare Queues | ゲームイベントを企業シミュレーションへ非同期配送、再試行/DLQ |
| 永続化 | Cloudflare D1（SQLite） | ゲームルーム、企業・業務・監視データ |
| メトリクス | Cloudflare Analytics Engine | シミュレーション値とWorker処理時間の記録 |
| 開発・デプロイ | npm、Wrangler | ビルド、ローカルCloudflare環境、migration、deploy |
| テスト/静的検査 | Vitest、TypeScript compiler、oxlint | ゲームロジックのテスト、型検査、lint |

## システム構成

```mermaid
flowchart LR
  Player[プレイヤーのブラウザー]
  GameUI[Game Frontend<br/>React / Vite]
  CompanyUI[Company Frontend<br/>React / Vite]
  GW[Game Worker<br/>API・配信・中継]
  RoomDO[Room Durable Object<br/>ルーム状態・WebSocket]
  GameDB[(Game D1<br/>ルーム・ゲーム状態)]
  Queue[[Cloudflare Queue<br/>cvc-company-events]]
  CW[Company Worker<br/>Hono API・Queue consumer]
  CompanyDO[Company Durable Object<br/>企業状態・盤面シミュレーション]
  BizDB[(Company / Monitoring D1<br/>業務・履歴・snapshot)]
  MW[Monitoring Worker<br/>監視API・永続化]
  AE[(Analytics Engine<br/>時系列メトリクス)]

  Player --> GameUI
  Player --> CompanyUI
  GameUI -->|HTTP API / WebSocket| GW
  GW --> RoomDO
  RoomDO --> GameDB
  RoomDO -->|永続アウトボックスから送信| Queue
  Queue -->|再試行・DLQ| CW
  CW --> CompanyDO
  CW -->|イベント + 状態| MW
  MW --> BizDB
  CW --> BizDB
  MW --> AE
  CompanyUI -->|/company-api・ポータルURL| GW
  GW -->|Service binding / 認証済み中継| CW
  CW -->|Company API・静的Assets| CompanyUI
  GameUI -->|企業状態の参照| GW
  GW --> CW
```

### Workerとデータの責務

- **Game Worker** はゲームAPIとGame FrontendのAssetsを提供します。Room IDごとにRoom DOへ振り分け、Company API/ポータルへの中継も行います。
- **Room DO** はルームの対戦状態を直列に更新し、参加トークンを確認したWebSocketへ状態を通知します。ゲームデータはGame D1にも保存されます。企業イベントの送信失敗でゲーム更新を巻き戻さないよう、永続アウトボックスからQueueへ再送します。
- **Company Worker** はHonoベースの社内API、Company FrontendのAssets、Queue consumerを持ちます。Room単位のCompany DOがシミュレーション状態を管理します。
- **Monitoring Worker** は内部認証付き監視APIを提供し、イベント履歴・業務データ・最新snapshotをD1へ保存し、メトリクスをAnalytics Engineへ記録します。
- Company/Monitoring用の業務データとGame D1は分離されています。Room IDを業務データのスコープに含めます。
- `shared/company-events.ts` と `shared/company-state.ts` がWorker間のイベント・状態契約です。

## 目玉フロー：対戦盤面から仮想企業へ

```mermaid
flowchart TD
  A[プレイヤーが配置・攻撃などを操作] --> B[Game WorkerがRoom DOへ要求]
  B --> C{参加トークンとゲームフェーズを検証}
  C -->|不正| X[エラー応答]
  C -->|有効| D[ゲームルールを適用しRoom状態を更新]
  D --> E[ゲーム状態を永続化]
  E --> F[WebSocketで同室プレイヤーへ通知]
  E --> G{企業へ通知する確定イベントか}
  G -->|いいえ| H[ゲーム処理完了]
  G -->|はい| I[盤面を集計<br/>駒数・ターン・コア被害など]
  I --> J[イベントをアウトボックスへ記録]
  J --> K[Queueへ送信・失敗時は再試行]
  K --> L[Company consumerがイベントを検証]
  L --> M{ID・match・sequenceを確認}
  M -->|重複| N[重複として安全に処理]
  M -->|順序不整合| O[Queue再試行]
  M -->|新規・順序正常| P[Room Company DOがシミュレーション]
  P --> Q[ノード負荷・状態・ログ・インシデント更新]
  Q --> R[Monitoring Workerへイベントとsnapshot]
  R --> S[D1履歴・snapshot・業務状態を保存]
  R --> T[Analytics Engineへメトリクス記録]
  S --> U[企業インフラ画面・監視画面に反映]
```

Queueイベントは `MATCH_STARTED`、`BOARD_STATE_CONFIRMED`、`TURN_COMPLETED`、`MATCH_ENDED` です。Company DOはイベントIDを記録して重複を抑止し、match IDと連番で順序を確認します。盤面から負荷への変換規則は [`company-worker/SIMULATION_RULES.md`](../company-worker/SIMULATION_RULES.md) にあります。画面に表示する負荷・稼働率はゲーム内の**シミュレーション値**です。

## 目玉シーケンス：イベント確定から監視反映まで

```mermaid
sequenceDiagram
  autonumber
  actor P as プレイヤー
  participant UI as Game Frontend
  participant G as Game Worker
  participant R as Room DO
  participant D as Game D1
  participant Q as Cloudflare Queue
  participant C as Company Worker / Consumer
  participant CD as Company DO
  participant M as Monitoring Worker
  participant MD as Company / Monitoring D1
  participant A as Analytics Engine

  P->>UI: 手番を確定
  UI->>G: API要求（参加トークン）
  G->>R: ルーム操作を転送
  R->>R: トークン・フェーズ検証、ゲームルール適用
  R->>D: ゲーム状態と送信待ちイベントを保存
  R-->>UI: 最新ルーム状態をWebSocket配信
  R->>Q: 盤面集計イベントを送信
  Q-->>C: イベントbatch
  C->>CD: roomIdごとのイベントを適用
  CD->>CD: eventId / matchId / sequence検証
  CD->>CD: ノード状態・ログ・インシデントを更新
  CD-->>C: 新しいCompany snapshot
  C->>M: 内部トークン付きイベント + snapshot
  M->>MD: イベント履歴・業務状態・snapshotを保存
  M->>A: 負荷・状態・処理時間を書き込み
  M-->>C: 成功
  C-->>Q: ack
```

## 目玉シーケンス：会社ポータル認証とAPI

```mermaid
sequenceDiagram
  autonumber
  actor U as 社内ユーザー
  participant UI as Company Frontend
  participant G as Game Worker
  participant C as Company Worker / Hono
  participant D as Company D1

  U->>UI: /rooms/{roomId}/virtual_company を開く
  UI->>G: ポータルHTML要求
  G->>C: Service bindingでRoom URLを中継
  C-->>UI: Company Assets（SPA）
  U->>UI: ログイン情報を送信
  UI->>G: /company-api/... ログイン要求
  G->>G: Originを確認し内部トークン付与
  G->>C: 認証済みAPI中継
  C->>D: Room内アカウント確認
  D-->>C: アカウント・権限情報
  C-->>UI: HttpOnlyセッションCookie
  U->>UI: 業務画面を操作
  UI->>G: Cookie付きCompany API要求
  G->>C: 内部トークン付き中継
  C->>C: セッション・Room・役割権限を検証
  C->>D: Room IDで絞った業務データ処理
  D-->>C: 結果
  C-->>UI: API応答
```

## デプロイ境界とローカル開発

本番構成は3つの独立Worker（Game、Company、Monitoring）とCloudflare Queue、Durable Objects、D1、Analytics Engineで構成されます。Game Workerはゲーム画面、Company Workerは社内ポータルをAssetsとして配信します。Company Frontend APIとポータルのRoom URLはGame Worker経由でCompany Workerへ到達します。

ローカルではWranglerがWorker、D1、Durable Objectsを実行します。`npm run dev:workers` は両Frontendをビルドし、Worker群とVite開発サーバーをまとめて起動します。`npm run check` はFrontend buildとWorker型チェックを行います。
