import type { CompanyBoardMap, CompanyConnection, CompanyNode, CompanySimulation } from "../../services/hexGameApi";
import "./CompanyNetworkMap.css";

type Point = { x: number; y: number };
type ZoneId = "edge" | "dmz" | "identity" | "apps" | "data";
const NODE_POINTS: Record<string, Point> = {
  internet: { x: 88, y: 222 }, dns: { x: 88, y: 382 }, waf: { x: 270, y: 222 }, web: { x: 270, y: 382 },
  api: { x: 462, y: 162 }, auth: { x: 462, y: 292 }, security: { x: 462, y: 422 }, monitoring: { x: 462, y: 552 },
  erp: { x: 655, y: 162 }, hrm: { x: 655, y: 262 }, crm: { x: 655, y: 362 }, dev: { x: 655, y: 462 },
  database: { x: 858, y: 222 }, file: { x: 858, y: 362 }, backup: { x: 858, y: 502 },
};
const ZONES: Array<{ id: ZoneId; title: string; subtitle: string; x: number; y: number; w: number; h: number }> = [
  { id: "edge", title: "外部接続", subtitle: "Internet / DNS", x: 8, y: 132, w: 160, h: 352 },
  { id: "dmz", title: "DMZ", subtitle: "公開サービス", x: 190, y: 132, w: 160, h: 352 },
  { id: "identity", title: "アクセス制御", subtitle: "API / Identity / SOC", x: 382, y: 92, w: 160, h: 528 },
  { id: "apps", title: "業務ネットワーク", subtitle: "社内アプリ", x: 575, y: 92, w: 160, h: 448 },
  { id: "data", title: "データ・復旧", subtitle: "Data zone", x: 778, y: 132, w: 160, h: 432 },
];
const zoneFromRadius = (q: number, r: number): ZoneId => {
  const radius = (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
  if (radius >= 5) return "edge";
  if (radius === 4) return "dmz";
  if (radius === 3) return "identity";
  if (radius === 2) return "apps";
  return "data";
};
const statusLabels: Record<string, string> = { online: "正常", degraded: "劣化", offline: "停止", maintenance: "保守", compromised: "侵害" };
const pieceIsAttacker = (piece: CompanyBoardMap["pieces"][number]) => piece.side === "Attacker";

function zoneCounts(board: CompanyBoardMap | undefined, zone: ZoneId) {
  const pieces = board?.pieces ?? [];
  return {
    attack: pieces.filter((piece) => pieceIsAttacker(piece) && zoneFromRadius(piece.q, piece.r) === zone).length,
    defense: pieces.filter((piece) => !pieceIsAttacker(piece) && zoneFromRadius(piece.q, piece.r) === zone).length,
    targetFlags: (board?.attackerFlags ?? []).filter((flag) => zoneFromRadius(flag.q, flag.r) === zone).length,
    counterFlags: (board?.defenderFlags ?? []).filter((flag) => zoneFromRadius(flag.q, flag.r) === zone).length,
  };
}

export default function CompanyNetworkMap({ nodes, connections, simulation }: { nodes: CompanyNode[]; connections: CompanyConnection[]; simulation: CompanySimulation | null }) {
  const board = simulation?.boardMap;
  const mapConnections = connections.filter((connection) => NODE_POINTS[connection.sourceNodeId] && NODE_POINTS[connection.targetNodeId]);
  const latestAttack = board?.attackEvents[board.attackEvents.length - 1];
  const latestAttackLabel = latestAttack
    ? `${latestAttack.side === "Attacker" ? "攻撃側" : "防御側"} ${latestAttack.sourcePiece ?? "攻撃"} / ${latestAttack.outcome ?? "結果未記録"} (${latestAttack.q}, ${latestAttack.r})`
    : "確定した攻撃結果はまだありません";

  return <div className="company-map-shell">
    <div className="company-map-key" aria-label="マップの凡例"><span><i className="map-key-attacker"/>攻撃側の駒・狙いフラッグ</span><span><i className="map-key-defender"/>防御側の駒・反撃フラッグ</span><span><i className="map-key-link"/>企業ネットワーク接続</span></div>
    <div className="company-map-scroll"><div className="company-map-canvas" role="img" aria-label="企業ネットワークの層構造。盤面駒とフラッグを距離帯に沿って各ネットワーク領域へ重ねて表示">
      <svg className="company-map-svg" viewBox="0 0 946 650" aria-hidden="true">
        {ZONES.map((zone) => <g key={zone.id} className={`map-zone map-zone-${zone.id}`}><rect x={zone.x} y={zone.y} width={zone.w} height={zone.h} rx="16"/><text x={zone.x + 12} y={zone.y + 22}>{zone.title}</text><text x={zone.x + 12} y={zone.y + 39} className="map-zone-subtitle">{zone.subtitle}</text></g>)}
        {mapConnections.map((connection) => { const a = NODE_POINTS[connection.sourceNodeId]; const b = NODE_POINTS[connection.targetNodeId]; return <line key={connection.id} className={`map-connection is-${connection.status}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/> })}
      </svg>
      {nodes.filter((node) => NODE_POINTS[node.id]).map((node) => {
        const point = NODE_POINTS[node.id];
        return <article className={`map-node is-${node.status}`} key={node.id} style={{ left: `${point.x / 946 * 100}%`, top: `${point.y / 650 * 100}%` }} title={`${node.name}: ${statusLabels[node.status] ?? node.status}、負荷${node.simulatedLoad}%`}>
          <div className="map-node-name"><b>{node.name}</b><span>{statusLabels[node.status] ?? node.status}</span></div>
          <div className="map-node-meter"><i style={{ width: `${Math.max(0, Math.min(100, node.simulatedLoad))}%` }}/></div>
          <small>負荷 {node.simulatedLoad}% · 正常性 {node.healthScore}%</small>
        </article>;
      })}
    </div></div>
    {board && <div className="company-map-zone-summary" aria-label="盤面から各ネットワーク層へ投影した駒とフラッグの数">{ZONES.map((zone) => { const counts = zoneCounts(board, zone.id); return <article key={zone.id} className={`zone-summary-${zone.id}`}><b>{zone.title}</b><span><em>攻撃駒 {counts.attack}</em><em>防御駒 {counts.defense}</em></span><span><em>攻撃側旗 {counts.targetFlags}</em><em>防御側旗 {counts.counterFlags}</em></span></article>; })}</div>}
    <div className="company-map-foot"><p><b>盤面の距離帯を企業ネットワークの層へ投影</b>：外周（半径5）→外部接続、4→DMZ、3→アクセス制御、2→業務ネットワーク、中心側（0〜1）→データ・復旧。駒・フラッグの各層の数をマップ下に表示しています。</p><p><b>直近の攻撃結果：</b>{latestAttackLabel}</p><small>これはゲーム盤面を企業の代表的なセキュリティ層に対応させた説明用マップです。現実の企業ネットワーク構成や実測トラフィックではありません。</small></div>
  </div>;
}
