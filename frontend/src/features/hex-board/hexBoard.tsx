import type { MouseEvent } from "react";
import {
  coordKey,
  sameCoord,
  type BoardView,
  type AttackEvent,
  type Coord,
  type PieceKind,
  type ScanRecord,
  type TileView,
} from "../../types/hexGame";
import {
  axialToPixel,
  generateAllCoords,
  getBoardViewBox,
  hexPolygonPoints,
} from "./hexMath";

const HEX_RADIUS = 30;

const PIECE_LABEL: Record<PieceKind, { short: string; name: string; fill: string }> = {
  Distributed: { short: "ワ", name: "ワーム", fill: "#f97316" },
  Anonymous: { short: "ス", name: "スパイウェア", fill: "#a855f7" },
  Attack: { short: "ラ", name: "ランサムウェア", fill: "#ef4444" },
  DDoS: { short: "D", name: "DDoS", fill: "#dc2626" },
  Trojan: { short: "ト", name: "トロイの木馬", fill: "#b91c1c" },
  Vpn: { short: "E", name: "EDR", fill: "#0ea5e9" },
  FW: { short: "F", name: "FW", fill: "#64748b" },
  DDoSScrubbing: { short: "除", name: "DDoSスクラビング", fill: "#14b8a6" },
  Secure: { short: "通", name: "通信解析", fill: "#06b6d4" },
  AntiVirus: { short: "逆", name: "逆探知", fill: "#10b981" },
  Backup: { short: "B", name: "バックアップ", fill: "#eab308" },
};

export interface HexBoardProps {
  board?: BoardView | null;
  coreHits?: number;
  currentTurn?: number;
  attackEvents?: AttackEvent[];
  selectedCoord?: Coord | null;
  highlightedCoords?: Coord[];
  tutorialFlagHintCoord?: Coord | null;
  scanAreaCoords?: Coord[];
  synergyCoords?: Coord[];
  myFlags?: Coord[];
  markers?: Coord[];
  scanRecords?: ScanRecord[];
  onTileLeftClick?: (coord: Coord, tile: TileView) => void;
  onTileRightClick?: (coord: Coord, tile: TileView) => void;
}

export default function HexBoard({
  board,
  currentTurn,
  attackEvents = [],
  selectedCoord = null,
  highlightedCoords = [],
  tutorialFlagHintCoord = null,
  scanAreaCoords = [],
  synergyCoords = [],
  myFlags = [],
  markers = [],
  scanRecords = [],
  onTileLeftClick,
  onTileRightClick,
}: HexBoardProps) {
  const tiles: TileView[] =
    board?.tiles && board.tiles.length > 0
      ? board.tiles
      : generateAllCoords().map((coord) => ({
          coord,
          is_core: coord.q === 0 && coord.r === 0,
          immobile_turns: 0,
          piece: null,
          barrier: 0,
          can_cancel: false,
        }));

  const latestScanByCoord = new Map<string, ScanRecord>();
  for (const record of scanRecords) {
    if (currentTurn !== undefined && record.turn !== currentTurn) continue;
    latestScanByCoord.set(coordKey(record.result.center), record);
  }

  const handleContextMenu = (
    e: MouseEvent<SVGGElement>,
    coord: Coord,
    tile: TileView,
  ) => {
    e.preventDefault();
    onTileRightClick?.(coord, tile);
  };

  return (
    <div
      className="hex-board-viewport"
      style={{
        width: "100%",
        maxWidth: "720px",
        margin: "0 auto",
        userSelect: "none",
      }}
    >
      <svg
        viewBox={getBoardViewBox(HEX_RADIUS)}
        style={{ width: "100%", height: "auto", display: "block" }}
        role="img"
        aria-label="六角形ゲームボード（91タイル）"
      >
        {tiles.map((tile) => {
          const center = axialToPixel(tile.coord, HEX_RADIUS);
          const points = hexPolygonPoints(center, HEX_RADIUS);
          const key = coordKey(tile.coord);

          const isSelected = sameCoord(selectedCoord, tile.coord);
          const isHighlighted = highlightedCoords.some((c) =>
            sameCoord(c, tile.coord),
          );
          const isScanArea = scanAreaCoords.some((c) =>
            sameCoord(c, tile.coord),
          );
          const isSynergy = synergyCoords.some((c) => sameCoord(c, tile.coord));
          const hasFlag = myFlags.some((c) => sameCoord(c, tile.coord));
          const hasMarker = markers.some((c) => sameCoord(c, tile.coord));
          const scanRecord = latestScanByCoord.get(key);

          let fillColor = "#1e293b";
          if (tile.immobile_turns > 0) {
            fillColor = "#475569";
          } else if (tile.is_core) {
            fillColor = "#7f1d1d";
          } else if (tile.barrier > 0) {
            fillColor = ["#1e293b", "#164e63", "#0e7490", "#0891b2", "#22d3ee"][
              Math.min(tile.barrier, 4)
            ];
          }

          let strokeColor = "#64748b";
          let strokeWidth = 1.5;
          if (isSelected) {
            strokeColor = "#facc15";
            strokeWidth = 3.2;
          } else if (isSynergy) {
            strokeColor = "#67e8f9";
            strokeWidth = 3;
          } else if (isScanArea) {
            strokeColor = "#67e8f9";
            strokeWidth = 2.5;
          } else if (isHighlighted) {
            strokeColor = "#38bdf8";
            strokeWidth = 2.5;
          } else if (tile.is_core) {
            strokeColor = "#f87171";
            strokeWidth = 2.2;
          }

          const pieceInfo = tile.piece ? PIECE_LABEL[tile.piece] : null;

          return (
            <g
              key={key}
              style={{ cursor: "pointer" }}
              onClick={() => onTileLeftClick?.(tile.coord, tile)}
              onContextMenu={(e) => handleContextMenu(e, tile.coord, tile)}
            >
              <polygon
                points={points}
                fill={fillColor}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                style={
                  isHighlighted
                    ? { filter: "drop-shadow(0 0 5px rgb(56 189 248 / 75%))" }
                    : undefined
                }
              />

              {/* 核サーバー表示 */}
              {tile.is_core && !pieceInfo && (
                <text
                  x={center.x}
                  y={center.y + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fill="#fecaca"
                >
                  CORE
                </text>
              )}

              {/* 不動タイル表示 */}
              {tile.immobile_turns > 0 && (
                <text
                  x={center.x}
                  y={center.y + 4}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="bold"
                  fill="#e2e8f0"
                >
                  不動({tile.immobile_turns})
                </text>
              )}

              {/* 自分の駒表示 */}
              {pieceInfo && (
                <g transform={`translate(${center.x}, ${center.y})`}>
                  <title>{pieceInfo.name}</title>
                  <circle
                    r={13}
                    fill={pieceInfo.fill}
                    stroke="#ffffff"
                    strokeWidth={1.5}
                  />
                  <text
                    y={4}
                    textAnchor="middle"
                    fontSize={pieceInfo.short.length > 1 ? "8.5" : "11"}
                    fontWeight="bold"
                    fill="#ffffff"
                  >
                    {pieceInfo.short}
                  </text>
                </g>
              )}

              {tile.can_cancel && (
                <g transform={`translate(${center.x + 15}, ${center.y + 14})`}>
                  <circle
                    r={7}
                    fill="#7f1d1d"
                    stroke="#fecaca"
                    strokeWidth={1}
                  />
                  <text
                    y={3}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="bold"
                    fill="#fff"
                  >
                    ×
                  </text>
                </g>
              )}

              {tile.barrier > 0 && (
                <g transform={`translate(${center.x + 14}, ${center.y - 13})`}>
                  <circle
                    r={8}
                    fill="#0f172a"
                    stroke="#67e8f9"
                    strokeWidth={1.2}
                  />
                  <text
                    y={3}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="bold"
                    fill="#a5f3fc"
                  >
                    {tile.barrier}
                  </text>
                </g>
              )}

              {/* 探知結果の数字（右上） */}
              {scanRecord && (
                <g transform={`translate(${center.x + 13}, ${center.y - 13})`}>
                  <circle
                    r={8}
                    fill="#0f172a"
                    stroke="#38bdf8"
                    strokeWidth={1.2}
                  />
                  <text
                    y={3}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight="bold"
                    fill="#7dd3fc"
                  >
                    {scanRecord.result.count}
                  </text>
                </g>
              )}

              {/* フラッグ（左上・赤系） */}
              {hasFlag && (
                <text
                  x={center.x - 16}
                  y={center.y - 8}
                  fontSize="11"
                  fontWeight="bold"
                  fill="#fb7185"
                >
                  ⚑
                </text>
              )}

              {/* マーカー（左下・黄緑系） */}
              {hasMarker && (
                <text
                  x={center.x - 16}
                  y={center.y + 13}
                  fontSize="11"
                  fontWeight="bold"
                  fill="#bef264"
                >
                  ●
                </text>
              )}
            </g>
          );
        })}
        {attackEvents.map((event, index) => {
          const center = axialToPixel(event.coord, HEX_RADIUS);
          const color = event.side === "Attacker" ? "#ef4444" : "#3b82f6";
          const startAt = `${index * 90}ms`;
          return (
            <g
              key={`${event.side}-${coordKey(event.coord)}-${index}`}
              pointerEvents="none"
            >
              <circle
                cx={center.x}
                cy={center.y - 170}
                r={7}
                fill={color}
                stroke="#fff"
                strokeWidth={1.5}
              >
                <animate
                  attributeName="cy"
                  from={center.y - 170}
                  to={center.y}
                  begin={startAt}
                  dur="560ms"
                  fill="freeze"
                />
                <animate
                  attributeName="r"
                  from="7"
                  to="2"
                  begin={startAt}
                  dur="560ms"
                  fill="freeze"
                />
              </circle>
              <circle
                cx={center.x}
                cy={center.y}
                r={3}
                fill="none"
                stroke={color}
                strokeWidth={4}
                opacity={0}
              >
                <animate
                  attributeName="r"
                  from="3"
                  to="31"
                  begin={`${index * 90 + 520}ms`}
                  dur="420ms"
                  fill="freeze"
                />
                <animate
                  attributeName="opacity"
                  from="0.95"
                  to="0"
                  begin={`${index * 90 + 520}ms`}
                  dur="420ms"
                  fill="freeze"
                />
              </circle>
              <circle
                cx={center.x}
                cy={center.y}
                r={12}
                fill={color}
                opacity={0}
              >
                <animate
                  attributeName="opacity"
                  values="0;0.55;0"
                  begin={`${index * 90 + 520}ms`}
                  dur="300ms"
                  fill="freeze"
                />
              </circle>
            </g>
          );
        })}
        {tutorialFlagHintCoord && (() => {
          const target = axialToPixel(tutorialFlagHintCoord, HEX_RADIUS);
          return (
            <g className="tutorial-flag-arrow" aria-hidden="true">
              <defs>
                <marker id="tutorial-flag-arrowhead" markerWidth="9" markerHeight="9" refX="9" refY="4.5" orient="auto">
                  <path d="M0,0 L9,4.5 L0,9 Z" fill="#facc15" />
                </marker>
              </defs>
              <rect x={target.x - 73} y={target.y - 102} width="146" height="30" rx="15" className="tutorial-flag-arrow-label" />
              <text x={target.x} y={target.y - 82} textAnchor="middle" className="tutorial-flag-arrow-text">ここに旗を置いてね</text>
              <path d={`M ${target.x} ${target.y - 68} L ${target.x} ${target.y}`} className="tutorial-flag-arrow-line" markerEnd="url(#tutorial-flag-arrowhead)" />
            </g>
          );
        })()}
      </svg>
      <div
        className="hex-board-legend"
        aria-label="盤面の駒の略号一覧"
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "5px 8px",
          marginTop: "8px",
          padding: "8px",
          border: "1px solid #334155",
          borderRadius: "8px",
          background: "#0f172a",
        }}
      >
        {(Object.entries(PIECE_LABEL) as [PieceKind, (typeof PIECE_LABEL)[PieceKind]][]).map(([kind, piece]) => (
          <span key={kind} title={`${piece.short}：${piece.name}`} style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#cbd5e1", fontSize: "10px", whiteSpace: "nowrap" }}>
            <b style={{ display: "inline-grid", placeItems: "center", width: "17px", height: "17px", borderRadius: "50%", background: piece.fill, color: "#fff", fontSize: "10px" }}>{piece.short}</b>
            {piece.name}
          </span>
        ))}
      </div>
    </div>
  );
}
