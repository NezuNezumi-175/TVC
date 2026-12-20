export interface GameEvent {
  eventId: string
  roomId: string
  matchId: string
  sequence: number
  type: "MATCH_STARTED" | "TURN_COMPLETED" | "BOARD_STATE_CONFIRMED" | "MATCH_ENDED"
  timestamp: number
  payload: {
    turn?: number
    boardStateHash?: string
    winner?: string
    attackerPieces?: number
    defenderPieces?: number
    coreHits?: number
    backupCount?: number
    pieceCounts?: Partial<Record<CompanyPieceKind, number>>
    boardPieces?: Array<{ kind: CompanyPieceKind; side: "Attacker" | "Defender"; q: number; r: number; placedTurn: number }>
    attackerFlags?: Array<{ q: number; r: number }>
    defenderFlags?: Array<{ q: number; r: number }>
    attackEvents?: Array<{ side: "Attacker" | "Defender"; q: number; r: number; sourcePiece?: CompanyPieceKind; outcome?: string; targetPiece?: CompanyPieceKind; destroyedPiece?: CompanyPieceKind; barrierPiece?: CompanyPieceKind }>
  }
}

export type CompanyPieceKind =
  | "Distributed" | "Anonymous" | "Attack" | "DDoS" | "Trojan"
  | "Vpn" | "FW" | "DDoSScrubbing" | "Secure" | "AntiVirus" | "Backup"
