# 盤面から企業状態への変換ルール v1

Game Workerは確定イベント時点の駒数、駒の座標・陣営・設置ターン、双方のフラッグ位置、ターン数、攻撃結果、コア被害数、バックアップ残数を送る。Company Workerは駒数を使ってノード負荷を再現可能なシミュレーション値として計算し、位置・フラッグ・攻撃結果は`lastSimulation.boardMap`に保存してネットワークマップへ投影する。

各駒の係数はゲームバランス用の「シミュレーション点」であり、実通信量・実サーバー資源の計測値ではない。`simulation.ts` の係数を変更するときは `rulesVersion` も更新する。

## 駒の意味づけ

| 駒 | 企業インフラへの影響 |
|---|---|
| Distributed | Web/API/業務アプリへの要求圧力を増やす |
| Anonymous | WAF・認証・業務アプリで検知しにくい要求を増やす |
| Attack | API・業務アプリ・データベースの負荷を増やす |
| DDoS | Internet GatewayとWAFのネットワーク圧力を大きく増やす |
| Trojan | Web/API/認証/業務アプリ/DBに侵入後の負荷を加える |
| FW | WAF/Web/API/業務アプリの圧力を抑える |
| DDoSScrubbing | Gateway/WAFのDDoS圧力を強く抑える |
| Vpn | Webと認証経路を保護する |
| Secure | API/認証/DBの異常検知・保護を強める。監視側の処理負荷も増やす |
| AntiVirus | 認証/API/業務アプリ/DBを保護し、監視側の処理負荷も増やす |
| Backup | 残数に応じてDBの圧力を軽減する。0個ならBackup Serverを停止、1個なら性能低下とする |

## ノードごとの式

負荷は `clamp(round(pressure - mitigation), 0, 100)`。圧力と防御効果は次の式で計算する。

| ノード | 圧力 | 防御効果 |
|---|---|---|
| Internet Gateway | 8 + DDoS×16 + Distributed×3 + Trojan×2 | 0 |
| WAF | 8 + DDoS×18 + Distributed×4 + Anonymous×3 | FW×6 + DDoSScrubbing×20 |
| Web | 12 + Distributed×5 + Anonymous×3 + Trojan×6 + Attack×3 + DDoS×2 | FW×3 + Vpn×2 + DDoSScrubbing×5 |
| API | 10 + Distributed×4 + Trojan×5 + Attack×6 + DDoS×2 | FW×3 + Secure×4 + AntiVirus×3 |
| Authentication | 8 + Anonymous×12 + Trojan×5 + Attack×2 | Vpn×3 + Secure×8 + AntiVirus×8 |
| Internal Application | 10 + Distributed×3 + Trojan×6 + Attack×8 + Anonymous×2 | FW×2 + AntiVirus×4 |
| Database | 8 + Attack×12 + Trojan×7 + DDoS×3 + coreHits×22 | AntiVirus×4 + backupCount×7 + Secure×3 |
| Backup | 15 + max(0, 3−backupCount)×16 | backupCount×12 |
| Monitoring | 10 + Secure×5 + AntiVirus×4 + FW×2 + min(turn, 15) | 0 |
| Security Gateway | 8 + Anonymous×6 + Trojan×5 + Attack×4 + DDoS×2 | Vpn×2 + FW×6 + DDoSScrubbing×3 + Secure×5 + AntiVirus×7 |

## 状態遷移

- Backup Serverはバックアップ0個で`offline`、1個で`degraded`、2個以上で`online`。
- その他のノードは負荷75以上で`degraded`になる。すでに`degraded`なら負荷が55未満になるまで状態を維持し、境界付近のちらつきを防ぐ。
- `online`の正常性は`100 − 負荷×0.7`。Backup Serverの正常性は残数÷3で計算する。
- オンライン回復時に該当する未解決インシデントを解決する。停止はCritical、DBへのコア被害2回以上はCritical、負荷90以上はHigh、それ以外の性能低下はMedium。
- 接続は端点停止時に`blocked`、性能低下時に`degraded`。接続負荷は両端の高い方の負荷×10、遅延は8 + ceil(接続負荷÷25) ms。

シミュレーションは`BOARD_STATE_CONFIRMED`、`TURN_COMPLETED`、`MATCH_ENDED`で更新する。各更新で入力の駒数とノードごとの圧力・防御効果・負荷・状態を`lastSimulation`に保存し、ダッシュボードで計算根拠を確認できる。

## 企業ネットワークマップへの盤面投影

ネットワークマップは公開サービスから社内・データ領域へ進む代表的な企業構成を示す。盤面の六角距離を次のセキュリティ層へ対応づけ、各層の攻撃駒・防御駒・攻撃フラッグ・防御フラッグ数をノード群の下に表示する。

| 盤面の中心からの距離 | マップ上の領域 | 主なシステム |
|---|---|---|
| 5 | 外部接続 | Internet Gateway、DNS |
| 4 | DMZ | WAF、Web Server |
| 3 | アクセス制御 | API、Identity Provider、Security Gateway、Monitoring |
| 2 | 業務ネットワーク | ERP、HRM、CRM、Development Portal |
| 0〜1 | データ・復旧 | Database、File Server、Backup Server |

ゲームの各陣営のフラッグは、その陣営が攻撃先として選んだ地点を指す。防御側フラッグも「守る場所」ではなく、防御側の反撃先として表示する。

ノードの負荷バー、状態、接続線はCompany stateの最新値を表示する。盤面の駒・フラッグ集計は対応層への投影であり、個別ノードを実際に攻撃・防御したという意味ではない。仮想企業の典型的なセキュリティ層を学ぶための説明用マップで、実在企業の構成図や実測通信を示さない。

## 社内管理画面への影響表示

ネットワークの状態は図の表示にとどめず、社内管理画面にも利用者向けの影響として反映する。

- Internet Gateway、DNS、WAF、Webの最大負荷を外部接続負荷として使う。45〜59で約250ms、60〜74で約650ms、75〜89で約1.1秒、90以上で約1.6秒の追加データ取得待ちを社内管理画面に適用する。いずれかの公開系ノードがofflineなら最大約1.8秒の待ちと接続障害の警告を表示する。
- Database・File Server・Backup Serverの未解決インシデント、またはそれらの停止を赤いデータ領域アラートとして表示する。コア被害がありAttack駒が盤上にある場合は「ランサムウェア相当の攻撃リスク」と説明し、実際に暗号化を計測・確定したとは扱わない。
- 企業インフラ監視にも公開系負荷とデータ領域インシデントを警告表示し、性能低下・停止ノード数を示す。
- Trojan駒が確認されると社内ポータルに架空の配送通知メールを表示する。リンクを押すと、FW・Secure・AntiVirusがある場合は遮断を表示し、ない場合は`.example`ドメインの偽サイト画面をアプリ内だけで表示する。
- Attack駒がある状態で攻撃側のコア命中が確定すると、社内ポータルを数秒の模擬ロック画面で覆う。AntiVirusやSecureが盤面にあればロック演出を短くし、検知・隔離の表示を出す。
- 攻撃側がコアを3回破壊して勝利した場合、攻撃側の対戦結果に架空のブラウザー閲覧履歴が流れる端末パネルを表示する。会社の実データやブラウザー履歴は使わない。
- Backupによる遮断や防御側の攻撃駒破壊は、社内ポータルに防御成功の通知として表示する。

待ち時間や警告は体験用のシミュレーション効果であり、WorkerやD1への実際の攻撃・帯域制限・データ暗号化・外部サイトへの遷移を行わない。
