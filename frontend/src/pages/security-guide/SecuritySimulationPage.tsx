import { useNavigate } from 'react-router-dom'
import './SecurityGuidePage.css'
import './SecuritySimulationPage.css'

const valueGroups = [
  { title: '駒の種類と数', tag: '基本圧力・防御', color: 'mint', real: '攻撃の種類によって、通信妨害・侵入・業務データへの攻撃など、影響を受ける場所が違います。', model: 'DDoSはGatewayやWAF、AttackはAPIや業務アプリ・DBなど、担当ノードの基本圧力を上げます。FW、VPN、Secure、AntiVirus、Backupはそれぞれの担当範囲で防御効果を持ちます。' },
  { title: '駒の位置と距離', tag: '接近・防御連携', color: 'amber', real: '攻撃者が標的へ近づき、防御の監視範囲や境界に入るほど、侵入や被害の可能性が高まります。', model: '六角マスの距離を計算します。攻撃フラッグへの接近と、関連する攻撃駒・防御駒が2マス以内にいるかをノードごとの圧力・防御効果に反映します。' },
  { title: 'フラッグの数と分散', tag: '標的・対応範囲', color: 'rose', real: '狙われる地点が増え、互いに離れていると、監視や対応を複数の場所へ振り分ける必要があります。', model: '攻撃側・防御側のフラッグ数と平均距離を記録します。攻撃側フラッグのうち近くに守備駒がない数を「露出」として、フラッグ圧力と盤面リスクに反映します。' },
  { title: 'ターンと設置からの時間', tag: '準備・足場', color: 'blue', real: '防御体制が整う前は対応が遅れやすく、侵入後の足場を長く放置すると、後続被害の機会が増えます。', model: '序盤（5ターン未満）は防御駒が少ないGateway・WAF・認証に限定した加点があります。2ターン以上残った攻撃駒は「成熟した足場」として攻撃準備度・担当ノードの圧力を上げます。' },
  { title: '確定した攻撃結果', tag: '脅威と被害を区別', color: 'violet', real: '標的に近いことと、実際に侵入・破壊されたことは別です。被害が起きた後には封じ込めと復旧が必要です。', model: '接近は脅威として扱い、攻撃側の駒破壊は直近の攻撃成功、コア命中は累積コア被害として反映します。Backupは復旧力の近似、SecureやAntiVirusは検知・抑止の近似です。' },
]

export default function SecuritySimulationPage() {
  const navigate = useNavigate()
  return <main className="security-guide simulation-guide">
    <header className="sg-header"><button onClick={() => navigate('/security-guide')}>← セキュリティ解説</button><span>TVC / SIMULATION GUIDE</span><button onClick={() => navigate('/')}>タイトルへ</button></header>
    <section className="sg-hero"><p className="sg-kicker">FROM REALITY TO SIMULATION</p><h1>現実の出来事を、盤面の値に置き換える</h1><p>盤面から企業インフラの負荷をどう計算するのかを、駒・距離・時間・攻撃結果に分けて説明します。</p><div className="sg-caveat">ここで表示する負荷・リスク・準備度はゲーム用の相対値です。Cloudflareや企業サーバーの実測値ではありません。</div></section>
    <nav className="sg-toc"><a href="#pipeline">計算の流れ</a><a href="#board">位置と距離</a><a href="#values">値の決まり方</a><a href="#mapping">現実との対応</a><a href="#limits">読み方と限界</a></nav>

    <section id="pipeline" className="sg-section"><p className="sg-kicker">01 / THE PIPELINE</p><h2>盤面から企業ノードまで</h2><p className="sg-intro">ゲームで確定した情報をCompany Workerが受け取り、ノードごとに攻撃圧力と防御効果を計算します。</p>
      <div className="sim-pipeline" aria-label="シミュレーション計算の流れ">
        <article><span className="sim-step">01 · GAME</span><b className="sim-icon">盤</b><h3>確定した盤面</h3><p>駒の種類・座標・設置ターン、フラッグ、攻撃結果、ターン数</p></article><i aria-hidden="true">→</i>
        <article><span className="sim-step">02 · MODEL</span><b className="sim-icon">計</b><h3>影響を集計</h3><p>駒の基本係数に、距離・露出・序盤・攻撃成功を加味</p></article><i aria-hidden="true">→</i>
        <article><span className="sim-step">03 · COMPANY</span><b className="sim-icon">網</b><h3>企業状態を更新</h3><p>Gateway、WAF、認証、業務アプリ、DBなどの負荷・稼働状態</p></article>
      </div>
      <div className="sim-equation"><span>ノード負荷</span><b>=</b><span>基本圧力</span><b>+</b><span>位置・時間・攻撃結果の補正</span><b>−</b><span>基本防御＋近接防御</span><small>計算後、0〜100のシミュレーション点に収めます。</small></div>
    </section>

    <section id="board" className="sg-section"><p className="sg-kicker">02 / POSITION MATTERS</p><h2>近づく脅威と、守る駒</h2><p className="sg-intro">下図は距離の読み方を示す模式図です。企業ノードの配置図ではありません。</p>
      <div className="sim-board-layout">
        <div className="sim-board" role="img" aria-label="六角盤面で攻撃駒がフラッグに接近し、防御駒が近くで守っている例">
          <svg viewBox="0 0 520 300" aria-hidden="true">
            <defs><pattern id="hexes" width="52" height="60" patternUnits="userSpaceOnUse"><path d="M13 1H39L51 30 39 59H13L1 30Z" fill="none" stroke="#34445a" strokeWidth="1.5"/></pattern></defs>
            <rect x="0" y="0" width="520" height="300" fill="url(#hexes)"/>
            <path d="M112 150 C178 150 212 150 268 150" className="sim-threat-path"/>
            <circle cx="268" cy="150" r="52" className="sim-defense-range"/>
            <polygon points="112,124 135,137 135,163 112,176 89,163 89,137" className="sim-attacker"/><text x="112" y="155" className="sim-svg-label">Attack</text>
            <polygon points="216,124 239,137 239,163 216,176 193,163 193,137" className="sim-attacker sim-attacker-near"/><text x="216" y="155" className="sim-svg-label">Trojan</text>
            <path d="M269 121 L295 150 L269 179 L243 150 Z" className="sim-flag"/><text x="269" y="155" className="sim-svg-dark">旗</text>
            <circle cx="320" cy="150" r="22" className="sim-defender"/><text x="320" y="155" className="sim-svg-label">VPN</text>
            <circle cx="372" cy="150" r="22" className="sim-defender sim-secure"/><text x="372" y="155" className="sim-svg-label">監視</text>
            <text x="112" y="220" className="sim-svg-caption">攻撃側</text><text x="269" y="220" className="sim-svg-caption">狙う地点</text><text x="358" y="220" className="sim-svg-caption">防御側</text>
            <text x="255" y="58" className="sim-svg-caption">防御駒の近接範囲</text>
          </svg>
        </div>
        <div className="sim-board-notes"><article><b className="sim-dot rose"/>攻撃駒がフラッグへ接近<span>近いほど担当ノードの脅威が上がります。</span></article><article><b className="sim-dot mint"/>対応する防御駒が2マス以内<span>その攻撃種別に合う防御なら、圧力を軽減します。</span></article><article><b className="sim-dot amber"/>フラッグが守備駒から孤立<span>露出フラッグとして数え、対応負荷を上げます。</span></article><p>距離が近いだけでは侵入・暗号化は確定しません。攻撃成功のイベントが発生した場合に、確定被害として別に扱います。</p></div>
      </div>
    </section>

    <section id="values" className="sg-section"><p className="sg-kicker">03 / INPUTS TO VALUES</p><h2>何を見て、どの値が動くか</h2><div className="sim-value-grid">{valueGroups.map((group, index) => <article className={`sim-value-card ${group.color}`} key={group.title}><div className="sim-value-heading"><b>{String(index + 1).padStart(2, '0')}</b><span>{group.tag}</span></div><h3>{group.title}</h3><div><small>現実では</small><p>{group.real}</p></div><div><small>ゲームでは</small><p>{group.model}</p></div></article>)}</div></section>

    <section id="mapping" className="sg-section"><p className="sg-kicker">04 / REALITY × MODEL</p><h2>現実の現象と、ゲーム内の反映</h2>
      <div className="sim-mapping">
        <article><div className="sim-map-icon ddos">波</div><div><h3>DDoS → Gateway・WAFの通信圧力</h3><p><b>現実：</b>大量通信で回線や入口の処理を圧迫し、応答遅延・サービス停止を起こす。</p><p><b>モデル：</b>DDoS駒数をGateway、DNS、WAFなどの基本圧力へ加算。DDoSScrubbingはこの種類の圧力を強く軽減。</p></div><span className="sim-map-value">可用性・負荷</span></article>
        <article><div className="sim-map-icon malware">侵</div><div><h3>Trojan → Attack → 内部システムの脅威</h3><p><b>現実：</b>偽装侵入で足場を作り、その後の攻撃で端末や業務データへ被害が及ぶ場合がある。</p><p><b>モデル：</b>Trojanは侵入後の足場、Attackは攻撃・被害段階の圧力。配置から2ターン以上経った足場や確定した攻撃成功を追加反映。</p></div><span className="sim-map-value">侵入・被害</span></article>
        <article><div className="sim-map-icon shield">守</div><div><h3>FW・VPN・Secure・AntiVirus → 得意分野だけを軽減</h3><p><b>現実：</b>通信制御、接続保護、異常検知、端末上のマルウェア検出はそれぞれ役割が違う。</p><p><b>モデル：</b>ノードと攻撃種別に対応づけ、近くに配置された防御駒には連携分の軽減を加算。万能な防御としては扱わない。</p></div><span className="sim-map-value">防御・検知</span></article>
        <article><div className="sim-map-icon restore">復</div><div><h3>Backup → 被害後の復元力</h3><p><b>現実：</b>バックアップは侵入や暗号化を止めず、復旧時にデータを戻すための複製。</p><p><b>モデル：</b>残数に応じてDatabaseの負荷を軽減し、0個ならBackup Server停止、1個なら性能低下として復旧力を表す。</p></div><span className="sim-map-value">復旧</span></article>
      </div>
    </section>

    <section id="limits" className="sg-section"><p className="sg-kicker">05 / HOW TO READ IT</p><h2>シミュレーション値の読み方</h2><div className="sim-limits"><article><b>負荷・正常性</b><p>ゲーム内の係数で計算した相対値です。実際のCPU、通信量、稼働率を測定していません。</p></article><article><b>脅威と確定被害</b><p>駒の接近や露出はリスクの上昇です。攻撃成功やコア命中とは分けて表示・計算します。</p></article><article><b>復旧の表現</b><p>バックアップ残数は復旧力の簡略化です。バックアップの隔離・世代・復元テストまでは再現していません。</p></article><article><b>現実との違い</b><p>現実の攻撃順序や防御効果は、設定・脆弱性・運用に左右されます。盤面ルールは学習用に単純化したモデルです。</p></article></div><div className="sg-callout"><h3>計算の根拠を見る</h3><p>対戦中の「企業インフラ」画面では、ルールv2、フラッグ数・分散、露出数、攻撃準備度、成功数と、各ノードの圧力・防御効果・負荷を確認できます。係数の詳細はSIMULATION_RULES.mdに記載しています。</p></div></section>
    <footer className="sg-sources"><h2>ページ間の移動</h2><button onClick={() => navigate('/security-guide')}>駒と現実の技術の解説へ戻る</button><button onClick={() => navigate('/')}>タイトルへ戻る</button></footer>
  </main>
}
