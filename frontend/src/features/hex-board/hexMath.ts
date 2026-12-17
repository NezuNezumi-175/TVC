import { BOARD_RADIUS, type Coord } from "../../types/hexGame";

export interface Point {
  x: number;
  y: number;
}

/**
 * 軸座標 (q, r) を pointy-top 六角形の中心座標 (x, y) に変換する
 */
export function axialToPixel(coord: Coord, hexRadius: number): Point {
  const x = hexRadius * Math.sqrt(3) * (coord.q + coord.r / 2);
  const y = hexRadius * 1.5 * coord.r;
  return { x, y };
}

/**
 * 六角形の6頂点の SVG polygon 用 points 文字列を生成する
 */
export function hexPolygonPoints(
  center: Point,
  hexRadius: number,
  scale = 0.94,
): string {
  const r = hexRadius * scale;
  const points: string[] = [];
  for (let i = 0; i < 6; i++) {
    // pointy-top: -30度から60度ずつ
    const angleRad = ((60 * i - 30) * Math.PI) / 180;
    const px = center.x + r * Math.cos(angleRad);
    const py = center.y + r * Math.sin(angleRad);
    points.push(`${px.toFixed(2)},${py.toFixed(2)}`);
  }
  return points.join(" ");
}

/**
 * 半径 BOARD_RADIUS (5) の全91タイルの座標を生成する（サーバー未取得時のダミー描画用）
 */
export function generateAllCoords(radius = BOARD_RADIUS): Coord[] {
  const coords: Coord[] = [];
  for (let q = -radius; q <= radius; q++) {
    const rMin = Math.max(-radius, -q - radius);
    const rMax = Math.min(radius, -q + radius);
    for (let r = rMin; r <= rMax; r++) {
      coords.push({ q, r });
    }
  }
  return coords;
}

export function isOuterRing(coord: Coord, radius = BOARD_RADIUS): boolean {
  const dist =
    (Math.abs(coord.q) + Math.abs(coord.r) + Math.abs(coord.q + coord.r)) / 2;
  return dist === radius;
}

/**
 * 盤面全体が収まる SVG viewBox を計算する
 */
export function getBoardViewBox(hexRadius: number, padding = 24): string {
  const maxExtentX = hexRadius * Math.sqrt(3) * (BOARD_RADIUS + 0.6);
  const maxExtentY = hexRadius * (1.5 * BOARD_RADIUS + 1.1);
  const minX = -maxExtentX - padding;
  const minY = -maxExtentY - padding;
  const width = (maxExtentX + padding) * 2;
  const height = (maxExtentY + padding) * 2;
  return `${minX.toFixed(1)} ${minY.toFixed(1)} ${width.toFixed(1)} ${height.toFixed(1)}`;
}
