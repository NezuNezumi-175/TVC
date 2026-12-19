# 盤面から企業状態への変換ルール v1

Game Workerは盤面そのものを送らず、確定イベント時点の駒数、ターン数、コア被害数、バックアップ残数を送る。Company Workerはこの集計値だけを使い、ノード負荷を再現可能なシミュレーション値として計算する。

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
