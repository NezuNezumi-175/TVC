import type { CompanyPieceKind, GameEvent } from "../../../../shared/company-events"
import type { CompanySimulationTrace, CompanyState, NodeStatus } from "../../../../shared/company-state"

const PIECE_KINDS: CompanyPieceKind[] = [
  "Distributed", "Anonymous", "Attack", "DDoS", "Trojan",
  "Vpn", "FW", "DDoSScrubbing", "Secure", "AntiVirus", "Backup",
]

type Rule = { pressure: (n: Record<CompanyPieceKind, number>, hits: number, turn: number, backups: number) => number; mitigation: (n: Record<CompanyPieceKind, number>, hits: number, turn: number, backups: number) => number }

// Rule version 2 combines inventory, board geometry, flags, turn age and resolved attacks.
// Values are simulation points, not real request or server measurements.
const RULES: Record<string, Rule> = {
  internet: { pressure: (n) => 8 + n.DDoS * 16 + n.Distributed * 3 + n.Trojan * 2, mitigation: () => 0 },
  dns: { pressure: (n) => 6 + n.DDoS * 8 + n.Distributed * 3, mitigation: (n) => n.FW * 2 + n.Secure * 2 },
  waf: { pressure: (n) => 8 + n.DDoS * 18 + n.Distributed * 4 + n.Anonymous * 3, mitigation: (n) => n.FW * 6 + n.DDoSScrubbing * 20 },
  web: { pressure: (n) => 12 + n.Distributed * 5 + n.Anonymous * 3 + n.Trojan * 6 + n.Attack * 3 + n.DDoS * 2, mitigation: (n) => n.FW * 3 + n.Vpn * 2 + n.DDoSScrubbing * 5 },
  api: { pressure: (n) => 10 + n.Distributed * 4 + n.Trojan * 5 + n.Attack * 6 + n.DDoS * 2, mitigation: (n) => n.FW * 3 + n.Secure * 4 + n.AntiVirus * 3 },
  auth: { pressure: (n) => 8 + n.Anonymous * 12 + n.Trojan * 5 + n.Attack * 2, mitigation: (n) => n.Vpn * 3 + n.Secure * 8 + n.AntiVirus * 8 },
  application: { pressure: (n) => 10 + n.Distributed * 3 + n.Trojan * 6 + n.Attack * 8 + n.Anonymous * 2, mitigation: (n) => n.FW * 2 + n.AntiVirus * 4 },
  erp: { pressure: (n, hits) => 8 + n.Attack * 8 + n.Trojan * 5 + hits * 8, mitigation: (n) => n.Secure * 4 + n.AntiVirus * 4 + n.FW * 2 },
  hrm: { pressure: (n) => 6 + n.Anonymous * 4 + n.Attack * 3 + n.Trojan * 3, mitigation: (n) => n.Secure * 5 + n.AntiVirus * 3 },
  crm: { pressure: (n) => 8 + n.Distributed * 3 + n.Anonymous * 4 + n.Attack * 5, mitigation: (n) => n.FW * 2 + n.Secure * 3 + n.AntiVirus * 2 },
  dev: { pressure: (n) => 8 + n.Attack * 5 + n.Trojan * 7 + n.Distributed * 2, mitigation: (n) => n.Vpn * 3 + n.Secure * 4 + n.AntiVirus * 4 },
  file: { pressure: (n, hits) => 8 + n.Attack * 5 + n.Trojan * 6 + hits * 4, mitigation: (n, _hits, _turn, backups) => n.Vpn * 2 + n.Secure * 3 + n.AntiVirus * 4 + backups * 2 },
  database: { pressure: (n, hits) => 8 + n.Attack * 12 + n.Trojan * 7 + n.DDoS * 3 + hits * 22, mitigation: (n, _hits, _turn, backups) => n.AntiVirus * 4 + backups * 7 + n.Secure * 3 },
  backup: { pressure: (_n, _hits, _turn, backups) => 15 + Math.max(0, 3 - backups) * 16, mitigation: (_n, _hits, _turn, backups) => backups * 12 },
  monitoring: { pressure: (n, _hits, turn) => 10 + n.Secure * 5 + n.AntiVirus * 4 + n.FW * 2 + Math.min(15, turn), mitigation: () => 0 },
  security: { pressure: (n) => 8 + n.Anonymous * 6 + n.Trojan * 5 + n.Attack * 4 + n.DDoS * 2, mitigation: (n) => n.Vpn * 2 + n.FW * 6 + n.DDoSScrubbing * 3 + n.Secure * 5 + n.AntiVirus * 7 },
}

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)))
const severityRank = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 } as const
type Coord = { q: number; r: number }
const hexDistance = (a: Coord, b: Coord) => (Math.abs(a.q - b.q) + Math.abs(a.r - b.r) + Math.abs(a.q + a.r - b.q - b.r)) / 2
const clamp01 = (n: number) => Math.max(0, Math.min(1, n))

const NODE_ATTACKERS: Record<string, CompanyPieceKind[]> = {
  internet: ["DDoS", "Distributed"], dns: ["DDoS", "Distributed"], waf: ["DDoS", "Distributed", "Anonymous"],
  web: ["Distributed", "Anonymous", "Attack", "Trojan"], api: ["Attack", "Trojan", "Distributed"],
  auth: ["Anonymous", "Trojan", "Attack"], application: ["Attack", "Trojan", "Distributed"],
  erp: ["Attack", "Trojan"], hrm: ["Attack", "Trojan", "Anonymous"], crm: ["Attack", "Anonymous", "Distributed"],
  dev: ["Attack", "Trojan"], file: ["Attack", "Trojan"], database: ["Attack", "Trojan"],
  backup: ["Attack", "Trojan"], security: ["Anonymous", "Trojan", "Attack", "DDoS"], monitoring: ["Anonymous", "Trojan"],
}
const NODE_DEFENDERS: Record<string, CompanyPieceKind[]> = {
  internet: ["FW", "DDoSScrubbing"], dns: ["FW", "Secure"], waf: ["FW", "DDoSScrubbing"], web: ["FW", "Vpn"],
  api: ["FW", "Secure", "AntiVirus"], auth: ["Vpn", "Secure", "AntiVirus"], application: ["FW", "AntiVirus"],
  erp: ["Secure", "AntiVirus"], hrm: ["Secure", "AntiVirus"], crm: ["FW", "Secure", "AntiVirus"],
  dev: ["Vpn", "Secure", "AntiVirus"], file: ["Vpn", "Secure", "AntiVirus", "Backup"],
  database: ["Secure", "AntiVirus", "Backup"], backup: ["Backup", "Secure"],
  security: ["Vpn", "FW", "Secure", "AntiVirus"], monitoring: ["Secure", "AntiVirus", "FW"],
}

export function applyBoardSimulation(state: CompanyState, event: GameEvent): CompanySimulationTrace {
  const counts = Object.fromEntries(PIECE_KINDS.map((kind) => [kind, Math.max(0, Math.floor(event.payload.pieceCounts?.[kind] ?? 0))])) as Record<CompanyPieceKind, number>
  const backupCount = Math.max(0, Math.min(3, event.payload.backupCount ?? counts.Backup))
  const coreHits = Math.max(0, event.payload.coreHits ?? 0)
  const turn = Math.max(0, event.payload.turn ?? 0)
  const pieces = (event.payload.boardPieces ?? []).filter((piece) => Number.isFinite(piece.q) && Number.isFinite(piece.r))
  const attackers = pieces.filter((piece) => ["Distributed", "Anonymous", "Attack", "DDoS", "Trojan"].includes(piece.kind))
  const defenders = pieces.filter((piece) => !["Distributed", "Anonymous", "Attack", "DDoS", "Trojan"].includes(piece.kind))
  const maturedAttackers = attackers.filter((piece) => turn - piece.placedTurn >= 2).length
  const attackerFlags = event.payload.attackerFlags ?? []
  const defenderFlags = event.payload.defenderFlags ?? []
  const flagDistances = attackerFlags.flatMap((a, i) => attackerFlags.slice(i + 1).map((b) => hexDistance(a, b)))
  const attackerFlagSpread = flagDistances.length ? Math.round(flagDistances.reduce((sum, d) => sum + d, 0) / flagDistances.length * 10) / 10 : 0
  const defenseFlagDistances = defenderFlags.flatMap((a, i) => defenderFlags.slice(i + 1).map((b) => hexDistance(a, b)))
  const defenderFlagSpread = defenseFlagDistances.length ? Math.round(defenseFlagDistances.reduce((sum, d) => sum + d, 0) / defenseFlagDistances.length * 10) / 10 : 0
  const exposedFlags = attackerFlags.filter((flag) => !defenders.some((piece) => { const distance = hexDistance(flag, piece); return distance > 0 && distance <= 1 })).length
  const successfulAttacks = (event.payload.attackEvents ?? []).filter((attack) => attack.side === "Attacker" && ["destroyed", "core-hit"].includes(attack.outcome ?? "")).length
  const nearestAttackToFlag = attackerFlags.length && attackers.length
    ? Math.min(...attackers.flatMap((piece) => attackerFlags.map((flag) => hexDistance(piece, flag)))) : 6
  const turnOpening = clamp01((5 - turn) / 4)
  const attackReadiness = Math.round(clamp(attackers.length * 5 + maturedAttackers * 3 + Math.max(0, attackerFlags.length - 1) * 4 + Math.max(0, 3 - nearestAttackToFlag) * 6 + turnOpening * Math.max(0, 8 - defenders.length) * 2 + successfulAttacks * 8))
  const boardRisk = Math.round(clamp(exposedFlags * 8 + attackerFlagSpread * Math.max(0, attackerFlags.length - 1) * 2 + attackReadiness * 0.35))
  const traceNodes: CompanySimulationTrace["nodes"] = []

  for (const node of state.nodes) {
    const rule = RULES[node.id]
    if (!rule) continue
    const matchingAttackers = attackers.filter((piece) => (NODE_ATTACKERS[node.id] ?? []).includes(piece.kind))
    const maturedRelated = matchingAttackers.filter((piece) => turn - piece.placedTurn >= 2).length
    const matchingDefenders = defenders.filter((piece) => (NODE_DEFENDERS[node.id] ?? []).includes(piece.kind))
    const nearbyAttackers = matchingAttackers.filter((attacker) => matchingDefenders.some((defender) => hexDistance(attacker, defender) <= 2)).length
    const exposedAttackers = matchingAttackers.filter((attacker) => !matchingDefenders.some((defender) => hexDistance(attacker, defender) <= 2)).length
    const proximityPressure = Math.min(20, exposedAttackers * Math.max(0, 3 - nearestAttackToFlag) * 2 + maturedRelated * 2)
    const nearbyDefenseBonus = Math.min(12, nearbyAttackers * 3)
    const openingPressure = turn < 5 && (node.id === "internet" || node.id === "waf" || node.id === "auth") ? Math.round(turnOpening * Math.max(0, 6 - matchingDefenders.length) * 2) : 0
    const flagPressure = attackerFlags.length ? Math.min(12, exposedFlags * 2 + Math.max(0, attackerFlagSpread - 2) * 2) : 0
    const relevantHits = (event.payload.attackEvents ?? []).filter((attack) => attack.side === "Attacker" && attack.outcome === "destroyed" && (NODE_ATTACKERS[node.id] ?? []).includes(attack.sourcePiece as CompanyPieceKind)).length
    const successfulHitPressure = Math.min(24, relevantHits * 8)
    const pressure = Math.max(0, rule.pressure(counts, coreHits, turn, backupCount) + proximityPressure + openingPressure + flagPressure + successfulHitPressure)
    const mitigation = Math.max(0, rule.mitigation(counts, coreHits, turn, backupCount) + nearbyDefenseBonus)
    const load = clamp(pressure - mitigation)
    let status: NodeStatus
    if (node.id === "backup") status = backupCount === 0 ? "offline" : backupCount === 1 ? "degraded" : "online"
    else status = load >= 75 || (node.status === "degraded" && load >= 55) ? "degraded" : "online"

    node.simulatedLoad = load
    node.healthScore = node.id === "backup" ? Math.round((backupCount / 3) * 100) : clamp(100 - load * 0.7)
    node.status = status
    node.availability = status === "offline" ? 0 : status === "degraded" ? (node.id === "backup" ? 66.7 : 97.5) : 99.99
    node.lastUpdated = event.timestamp
    traceNodes.push({ nodeId: node.id, pressure, mitigation, load, status })

    const openIncident = state.incidents.find((incident) => incident.nodeId === node.id && incident.status === "OPEN")
    if (status === "online") {
      if (openIncident) { openIncident.status = "RESOLVED"; openIncident.resolvedAt = event.timestamp }
      continue
    }
    const severity = status === "offline" || (node.id === "database" && coreHits >= 2) ? "CRITICAL" : load >= 90 ? "HIGH" : "MEDIUM"
    const title = node.id === "backup" && backupCount === 0
      ? "バックアップが残っていません"
      : node.id === "database" && coreHits > 0
        ? `コア被害 ${coreHits} 回によりデータベース負荷が上昇`
        : `${node.name} のシミュレーション負荷が高くなっています`
    if (!openIncident) {
      state.incidents.push({ id: `${event.eventId}:${node.id}`, title, severity, status: "OPEN", nodeId: node.id, createdAt: event.timestamp })
    } else if (severityRank[severity] > severityRank[openIncident.severity]) {
      openIncident.severity = severity
      openIncident.title = title
    }
  }

  for (const connection of state.connections) {
    const source = state.nodes.find((node) => node.id === connection.sourceNodeId)!
    const target = state.nodes.find((node) => node.id === connection.targetNodeId)!
    connection.status = source.status === "offline" || target.status === "offline"
      ? "blocked"
      : source.status === "degraded" || target.status === "degraded" ? "degraded" : "active"
    connection.simulatedTraffic = Math.round(Math.max(source.simulatedLoad, target.simulatedLoad) * 10)
    connection.simulatedLatency = 8 + Math.ceil(connection.simulatedTraffic / 25)
  }

  for (const service of state.services ?? []) {
    const node = state.nodes.find((item) => item.id === service.nodeId)
    if (node) service.status = node.status === "offline" ? "OFFLINE" : node.status === "degraded" ? "DEGRADED" : "ONLINE"
  }

  const trace: CompanySimulationTrace = {
    rulesVersion: 2, eventId: event.eventId, turn, pieceCounts: counts, coreHits, backupCount,
    attackerFlagCount: attackerFlags.length, defenderFlagCount: defenderFlags.length, attackerFlagSpread, defenderFlagSpread,
    exposedFlags, attackReadiness, successfulAttacks, boardRisk, nodes: traceNodes,
  }
  state.lastSimulation = trace
  return trace
}
