import { generateAllCoords } from '../../features/hex-board/hexMath'
import type { BoardView, Coord, PieceKind, TileView } from '../../types/hexGame'

export type TutorialPiece = { kind: PieceKind; coord: Coord }

export function makeTutorialBoard(
  pieces: TutorialPiece[] = [],
  immobileCoords: Coord[] = [],
  cancelableCoords: Coord[] = [],
): BoardView {
  const tiles: TileView[] = generateAllCoords().map((coord) => {
    const piece = pieces.find((entry) => entry.coord.q === coord.q && entry.coord.r === coord.r)
    const immobile = immobileCoords.some((entry) => entry.q === coord.q && entry.r === coord.r)
    return {
      coord,
      is_core: coord.q === 0 && coord.r === 0,
      immobile_turns: immobile ? 1 : 0,
      piece: piece?.kind ?? null,
      barrier: 0,
      can_cancel: cancelableCoords.some((entry) => entry.q === coord.q && entry.r === coord.r),
    }
  })
  return { tiles }
}

export function isSameCoord(a: Coord, b: Coord) {
  return a.q === b.q && a.r === b.r
}

export function hexDistance(a: Coord, b: Coord) {
  return (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
}

export function tutorialAttackerAttackCount(pieces: TutorialPiece[]) {
  const at = (coord: Coord) => pieces.find((piece) => isSameCoord(piece.coord, coord))?.kind
  let count = pieces.reduce((sum, piece) => sum + (piece.kind === 'Attack' ? 1 : piece.kind === 'DDoS' ? 2 : 0), 0)
  const directions = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const

  for (const trojan of pieces.filter((piece) => piece.kind === 'Trojan')) {
    const adjacentRansomware = directions.filter(([dq, dr]) => at({ q: trojan.coord.q + dq, r: trojan.coord.r + dr }) === 'Attack').length
    if (adjacentRansomware >= 4) count += 4
  }

  const synergies: { kinds: PieceKind[]; bonus: number }[] = [
    { kinds: ['Anonymous', 'Trojan', 'Attack'], bonus: 2 },
    { kinds: ['Distributed', 'Attack', 'Trojan'], bonus: 2 },
    { kinds: ['Distributed', 'Trojan', 'Attack', 'DDoS'], bonus: 3 },
  ]
  for (const synergy of synergies) {
    const active = pieces.some((start) => start.kind === synergy.kinds[0] && directions.some(([dq, dr]) =>
      synergy.kinds.every((kind, index) => at({ q: start.coord.q + dq * index, r: start.coord.r + dr * index }) === kind),
    ))
    if (active) count += synergy.bonus
  }
  return count
}
