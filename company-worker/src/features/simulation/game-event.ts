import type { GameEvent } from "../../../../shared/company-events";

export function isGameEvent(value: unknown): value is GameEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Partial<GameEvent>;
  const knownPieces = ["Distributed", "Anonymous", "Attack", "DDoS", "Trojan", "Vpn", "FW", "DDoSScrubbing", "Secure", "AntiVirus", "Backup"];
  const counts: unknown = event.payload?.pieceCounts;
  const validCounts = counts === undefined || (
    !!counts && typeof counts === "object" && !Array.isArray(counts) &&
    Object.entries(counts).every(([piece, count]) => knownPieces.includes(piece) && Number.isSafeInteger(count) && (count as number) >= 0)
  );
  return validCounts && typeof event.eventId === "string" && typeof event.roomId === "string" &&
    /^[A-Z0-9]{6}$/i.test(event.roomId) && typeof event.matchId === "string" &&
    Number.isSafeInteger(event.sequence) && event.sequence! > 0 &&
    typeof event.timestamp === "number" && !!event.payload && typeof event.payload === "object" &&
    ["MATCH_STARTED", "TURN_COMPLETED", "BOARD_STATE_CONFIRMED", "MATCH_ENDED"].includes(String(event.type));
}
