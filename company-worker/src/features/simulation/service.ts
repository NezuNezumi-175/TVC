import type { CompanyPieceKind, GameEvent } from "../../../../shared/company-events"
import type { CompanySimulationTrace, CompanyState, NodeStatus } from "../../../../shared/company-state"

const PIECE_KINDS: CompanyPieceKind[] = [
  "Distributed", "Anonymous", "Attack", "DDoS", "Trojan",
  "Vpn", "FW", "DDoSScrubbing", "Secure", "AntiVirus", "Backup",
]

type Rule = { pressure: (n: Record<CompanyPieceKind, number>, hits: number, turn: number, backups: number) => number; mitigation: (n: Record<CompanyPieceKind, number>, hits: number, turn: number, backups: number) => number }

// Rule version 1 maps board inventory and completed core hits to virtual demand.
// Each coefficient is a simulation point, not a real request or server measurement.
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

export function applyBoardSimulation(state: CompanyState, event: GameEvent): CompanySimulationTrace {
  const counts = Object.fromEntries(PIECE_KINDS.map((kind) => [kind, Math.max(0, Math.floor(event.payload.pieceCounts?.[kind] ?? 0))])) as Record<CompanyPieceKind, number>
  const backupCount = Math.max(0, Math.min(3, event.payload.backupCount ?? counts.Backup))
  const coreHits = Math.max(0, event.payload.coreHits ?? 0)
  const turn = Math.max(0, event.payload.turn ?? 0)
  const traceNodes: CompanySimulationTrace["nodes"] = []

  for (const node of state.nodes) {
    const rule = RULES[node.id]
    if (!rule) continue
    const pressure = Math.max(0, rule.pressure(counts, coreHits, turn, backupCount))
    const mitigation = Math.max(0, rule.mitigation(counts, coreHits, turn, backupCount))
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
    rulesVersion: 1, eventId: event.eventId, turn, pieceCounts: counts, coreHits, backupCount, nodes: traceNodes,
    boardMap: {
      pieces: event.payload.boardPieces ?? [],
      attackerFlags: event.payload.attackerFlags ?? [],
      defenderFlags: event.payload.defenderFlags ?? [],
      attackEvents: event.payload.attackEvents ?? [],
    },
  }
  state.lastSimulation = trace
  return trace
}
