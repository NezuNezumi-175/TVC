import { useNavigate } from 'react-router-dom'
import './SecurityGuidePage.css'

type GuideCard = { name: string; role: string; real: string; note?: string }

const attacker: GuideCard[] = [
  { name: '分散配置（Distributed）', role: '攻撃側の配置範囲を広げる起点。単体では攻撃回数を増やさない。', real: 'ワームは宿主ファイルなしでネットワーク上の機器へ広がる。拡散の仕組みを表す駒として扱う。', note: 'ワームはマルウェアの分類であり、配置の起点そのものではありません。' },
  { name: '匿名化（Anonymous）', role: '攻撃側の配置範囲を広げる起点。', real: 'スパイウェアなどの偵察・情報窃取をイメージした駒。匿名性そのものと情報窃取は別の概念。' },
  { name: '攻撃（Attack）', role: '基本の攻撃駒。攻撃回数を1加算し、命中時に相手の駒を破壊する。', real: 'ランサムウェアによる暗号化など、侵入後に被害を発生させる段階を表す。実際のランサムウェアは恐喝や情報窃取を伴う場合がある。' },
  { name: 'DDoS', role: '1駒で攻撃回数を2加算。1試合3個まで。', real: '多数の端末から通信を集中させ、サービスを遅延・停止させる攻撃。' },
  { name: 'トロイの木馬（Trojan）', role: '2マス先まで配置でき、隣接する攻撃駒が4個以上なら追加攻撃回数を得る。', real: '正規ソフトなどを装って侵入する手口。侵入後の足場や他のマルウェアの導入に使われることがある。' },
]

const company: GuideCard[] = [
  { name: 'VPN', role: '防御側の配置範囲を広げる起点。', real: '暗号化されたトンネルで拠点・利用者間を接続する技術。安全な接続を助けるが、侵入検知や端末防御そのものではない。' },
  { name: 'ファイアウォール（FW）', role: '配置範囲を広げる起点。ゲームではDDoSスクラビングとの連携条件にもなる。', real: '通信ルールに基づいてネットワーク通信を許可・遮断する。Web入力の検査を専門とするWAFとは役割が異なる。' },
  { name: 'DDoSスクラビング', role: 'DDoS攻撃を取り除く防御駒。隣接するFWと連携する。', real: '大量通信から悪性トラフィックを選別して除去し、正常な通信を通す対策。ロードバランサーや上流サービスと組み合わせることがある。' },
  { name: '通信解析（Secure）', role: '一定間隔で周囲を探知。シナジーの中心となり、バリアを作る。', real: 'NDRはネットワーク通信の振る舞いを分析し、SIEMは複数システムのログを横断して兆候を関連づける。ゲームの駒は両者を簡略化して表す。' },
  { name: 'アンチウイルス（AntiVirus）', role: '防御側の攻撃回数を1加算する駒。', real: '既知のマルウェア検出などを担う。EDRは端末の挙動監視・調査・隔離まで扱うため、同じ製品カテゴリではない。' },
  { name: 'バックアップ', role: '初期配置専用。防御側シナジーを強化し、盤面にある間はコアへの攻撃を防ぐ。', real: '障害・暗号化後にデータを戻すための複製。オフライン保管や変更不能な保存を組み合わせ、復元可能性を確かめる。' },
]

const synergies = [
  ['匿名化 → トロイの木馬 → 攻撃', '攻撃回数 +2', '偵察や侵入準備で得た情報を、足場づくりや後続の攻撃に生かす流れの抽象化。'],
  ['分散配置 → 攻撃 → トロイの木馬', '攻撃回数 +2', '広がりやすい侵入と、侵入後の足場・攻撃をつなぐ構成。'],
  ['分散配置 → トロイの木馬 → 攻撃 → DDoS', '攻撃回数 +3', '拡散、侵入、被害発生、サービス妨害を重ねる複合攻撃のイメージ。'],
  ['VPN → 通信解析 → アンチウイルス', 'バリア +1', '接続、ネットワーク観測、端末上の検知を重ねて防御する多層防御。'],
  ['FW → 通信解析 → FW', 'バリア +1', '境界の通信制御と監視を組み合わせ、守る区画を固めるイメージ。'],
  ['バックアップ → VPN → 通信解析 → アンチウイルス', 'バリア +2', '復元手段を確保しつつ、接続・観測・端末防御をそろえる構成。復旧前に侵入原因を除く考え方も含む。'],
]

export default function SecurityGuidePage() {
  const navigate = useNavigate()
  return <main className="security-guide">
    <header className="sg-header"><button onClick={() => navigate('/')}>← タイトルへ</button><span>TVC / FIELD GUIDE</span><button onClick={() => navigate('/security-guide/simulation')}>シミュレーションの値を見る →</button></header>
    <section className="sg-hero"><p className="sg-kicker">REAL WORLD SECURITY × TVC</p><h1>ゲームの駒を、現実の技術から読み解く</h1><p>カンパニーとクラッカー、それぞれの駒の役割、組み合わせの考え方、対戦の進み方を解説します。</p><div className="sg-caveat">このページは学習用の対応づけです。ゲームの駒・効果・勝利条件は現実の製品や攻撃をそのまま再現するものではありません。</div></section>
    <nav className="sg-toc"><a href="#how">対戦の流れ</a><a href="#cracker">クラッカー側</a><a href="#company">カンパニー側</a><a href="#synergy">シナジー</a><a href="#glossary">関連技術</a></nav>
    <section id="how" className="sg-section"><p className="sg-kicker">01 / GAME FLOW</p><h2>配置から攻撃まで</h2><div className="sg-flow">{[['1', '駒を配置', '自分の駒に隣接する場所など、駒ごとの配置条件に沿って置く。トロイの木馬は2マス先まで配置できる。'], ['2', 'フラッグを指定', '攻撃側は狙う場所、防御側は守る場所を盤面上で選ぶ。フラッグは攻撃先の指示を表すゲーム上の仕組み。'], ['3', '同時に解決', '双方の選択後、攻撃回数に応じてフラッグの位置が抽選される。命中した駒は破壊され、バリアは攻撃を1回受け止める。']] .map(([n, title, body]) => <article key={n}><b>{n}</b><h3>{title}</h3><p>{body}</p></article>)}</div><p className="sg-note">ゲームではクラッカー側がコアに3回命中すると勝利し、カンパニー側は15ターンまで守り切ることを目指します。バックアップが盤上にある間はコアへの攻撃が防がれます。現実の侵入対応はこのような交互ターンや場所指定で進むわけではありません。</p></section>
    <section id="cracker" className="sg-section"><p className="sg-kicker">02 / CRACKER</p><h2>クラッカー側の駒</h2><p className="sg-intro">侵入の足掛かり、拡散、偵察、被害発生といった攻撃の段階を駒に置き換えています。</p><div className="sg-cards">{attacker.map((piece) => <article key={piece.name}><h3>{piece.name}</h3><p><b>ゲーム内：</b>{piece.role}</p><p><b>現実との対応：</b>{piece.real}</p>{piece.note && <p className="sg-note">{piece.note}</p>}</article>)}</div></section>
    <section id="company" className="sg-section"><p className="sg-kicker">03 / COMPANY</p><h2>カンパニー側の駒</h2><p className="sg-intro">侵入を防ぐ境界対策、異常を見つける監視、被害を抑える隔離・復旧を簡略化して表しています。</p><div className="sg-cards">{company.map((piece) => <article key={piece.name}><h3>{piece.name}</h3><p><b>ゲーム内：</b>{piece.role}</p><p><b>現実との対応：</b>{piece.real}</p></article>)}</div></section>
    <section id="synergy" className="sg-section"><p className="sg-kicker">04 / SYNERGY</p><h2>なぜこの組み合わせなのか</h2><p className="sg-intro">盤面上で指定の駒を直線に並べると、ゲーム内ボーナスが発生します。現実では状況・設定・運用に左右され、固定の加算効果があるわけではありません。</p><div className="sg-synergies">{synergies.map(([line, bonus, reason]) => <article key={line}><div><span>駒の並び</span><h3>{line}</h3></div><b className="sg-bonus">{bonus}</b><p>{reason}</p></article>)}</div><div className="sg-callout"><h3>現実の作戦は「必ずこの順で起きる」わけではない</h3><p>DDoSを陽動に使いながら別の攻撃を進める事例はありますが、すべてのDDoSが陽動とは限りません。ワームとランサムウェア、偵察とゼロデイ攻撃の組み合わせも、常に一体の手法として使われるわけではありません。ここでは現実にあり得る関係をゲーム向けに単純化しています。</p></div></section>
    <section id="glossary" className="sg-section"><p className="sg-kicker">05 / MORE CONCEPTS</p><h2>ゲームに出てくる関連用語</h2><div className="sg-glossary"><article><h3>ウイルスとワーム</h3><p>ウイルスは他のプログラムなどに寄生して実行時に広がるもの。ワームは宿主ファイルなしでネットワークなどを通じて広がるものです。</p></article><article><h3>トロイの木馬とゼロデイ</h3><p>トロイの木馬は無害なものを装うマルウェア。ゼロデイ攻撃は修正や対策が一般に利用できる前の脆弱性を悪用する攻撃です。</p></article><article><h3>FW、WAF、IPS</h3><p>FWはネットワーク通信をルールで制御し、WAFはWebアプリへのHTTP通信を検査、IPSは不審な通信を検知して遮断します。</p></article><article><h3>デコイ、EDR、SIEM、DLP</h3><p>デコイ（ハニーポット）は攻撃観測用のおとり。EDRは端末の挙動監視と対応、SIEMは複数ログの横断分析、DLPは機密情報の持ち出し制御を担います。</p></article><article><h3>セグメンテーションと復旧</h3><p>ネットワークを分割すると侵害の波及を抑えやすくなります。バックアップから戻す際は、侵入経路や潜伏を調べて取り除くことが大切です。</p></article><article><h3>スパイウェアとDDoS</h3><p>スパイウェアは情報をひそかに集めて外部送信するマルウェア。DDoSは多数の端末から通信を集中させ、サービスを利用しにくくする攻撃です。</p></article></div></section>
    <footer className="sg-sources"><h2>参考資料</h2><a href="https://csrc.nist.gov/glossary/term/virus" target="_blank" rel="noreferrer">NIST Computer Security Resource Center: Virus</a><a href="https://csrc.nist.gov/glossary/term/worm" target="_blank" rel="noreferrer">NIST: Worm</a><a href="https://csrc.nist.gov/glossary/term/firewall" target="_blank" rel="noreferrer">NIST: Firewall</a><a href="https://csrc.nist.gov/glossary/term/honeypot" target="_blank" rel="noreferrer">NIST: Honeypot</a><a href="https://www.cisa.gov/sites/default/files/publications/understanding-and-responding-to-ddos-attacks_508c.pdf" target="_blank" rel="noreferrer">CISA: Understanding and Responding to DDoS Attacks</a></footer>
  </main>
}
