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
  }
}
