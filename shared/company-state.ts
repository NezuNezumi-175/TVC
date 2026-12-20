import type { CompanyPieceKind } from "./company-events"

export type NodeType = "gateway" | "waf" | "web" | "api" | "auth" | "application" | "database" | "backup" | "monitoring" | "security"
export type NodeStatus = "online" | "degraded" | "offline" | "maintenance" | "compromised"
export type CompanyImportance = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"

export interface CompanyService {
  id: string
  code: string
  name: string
  purpose: string
  nodeId: string
  ownerDepartmentId: string
  importance: CompanyImportance
  status: "ONLINE" | "DEGRADED" | "OFFLINE"
}

export interface VirtualNode {
  id: string
  name: string
  type: NodeType
  zone: string
  importance: CompanyImportance
  status: NodeStatus
  healthScore: number
  availability: number
  simulatedLoad: number
  simulatedCapacity: number
  lastUpdated: number
}

export interface VirtualConnection {
  id: string
  sourceNodeId: string
  targetNodeId: string
  status: "active" | "degraded" | "blocked"
  simulatedLatency: number
  simulatedTraffic: number
}

export interface CompanyState {
  schemaVersion: 1
  roomId: string
  matchId: string | null
  lastSequence: number
  processedEventIds: string[]
  lastSimulation: CompanySimulationTrace | null
  incidents: CompanyIncident[]
  logs: CorporateLog[]
  nodes: VirtualNode[]
  services: CompanyService[]
  connections: VirtualConnection[]
  createdAt: number
  updatedAt: number
}

export interface CompanySimulationTrace {
  rulesVersion: 1
  eventId: string
  turn: number
  pieceCounts: Record<string, number>
  coreHits: number
  backupCount: number
  boardMap?: {
    pieces: Array<{ kind: CompanyPieceKind; side: "Attacker" | "Defender"; q: number; r: number; placedTurn: number }>
    attackerFlags: Array<{ q: number; r: number }>
    defenderFlags: Array<{ q: number; r: number }>
    attackEvents: Array<{ side: "Attacker" | "Defender"; q: number; r: number; sourcePiece?: CompanyPieceKind; outcome?: string; targetPiece?: CompanyPieceKind; destroyedPiece?: CompanyPieceKind; barrierPiece?: CompanyPieceKind }>
  }
  nodes: Array<{ nodeId: string; pressure: number; mitigation: number; load: number; status: NodeStatus }>
}

export interface CompanyIncident {
  id: string
  title: string
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
  status: "OPEN" | "RESOLVED"
  nodeId: string
  createdAt: number
  resolvedAt?: number
}

export interface CorporateLog {
  id: string
  timestamp: number
  level: "INFO" | "WARN" | "ERROR"
  source: string
  category: string
  message: string
  eventId: string
  dataOrigin: "simulation"
}

const topology: Array<Pick<VirtualNode, "id" | "name" | "type" | "zone" | "importance" | "simulatedCapacity"> & { neighbors: string[] }> = [
  { id: "internet", name: "Internet Gateway", type: "gateway", zone: "external", importance: "HIGH", simulatedCapacity: 1000, neighbors: ["dns", "waf"] },
  { id: "dns", name: "DNS Server", type: "gateway", zone: "dmz", importance: "MEDIUM", simulatedCapacity: 700, neighbors: ["internet", "waf"] },
  { id: "waf", name: "WAF / Reverse Proxy", type: "waf", zone: "dmz", importance: "HIGH", simulatedCapacity: 800, neighbors: ["internet", "dns", "web", "security"] },
  { id: "web", name: "Web Server", type: "web", zone: "dmz", importance: "HIGH", simulatedCapacity: 600, neighbors: ["waf", "api"] },
  { id: "api", name: "API Server", type: "api", zone: "internal", importance: "HIGH", simulatedCapacity: 500, neighbors: ["web", "auth", "database", "erp", "hrm", "crm", "dev"] },
  { id: "erp", name: "ERP Server", type: "application", zone: "internal", importance: "HIGH", simulatedCapacity: 380, neighbors: ["api", "database"] },
  { id: "hrm", name: "HRM Server", type: "application", zone: "internal", importance: "MEDIUM", simulatedCapacity: 300, neighbors: ["api", "database"] },
  { id: "crm", name: "CRM Server", type: "application", zone: "internal", importance: "HIGH", simulatedCapacity: 350, neighbors: ["api", "database"] },
  { id: "dev", name: "Development Portal", type: "application", zone: "internal", importance: "MEDIUM", simulatedCapacity: 320, neighbors: ["api", "database", "file"] },
  { id: "database", name: "Database Server", type: "database", zone: "data", importance: "CRITICAL", simulatedCapacity: 350, neighbors: ["api", "erp", "hrm", "crm", "dev", "file", "backup"] },
  { id: "file", name: "File Server", type: "application", zone: "internal", importance: "HIGH", simulatedCapacity: 300, neighbors: ["dev", "database", "backup"] },
  { id: "backup", name: "Backup Server", type: "backup", zone: "data", importance: "CRITICAL", simulatedCapacity: 200, neighbors: ["database", "file"] },
  { id: "auth", name: "Identity Provider", type: "auth", zone: "internal", importance: "CRITICAL", simulatedCapacity: 250, neighbors: ["api", "security", "monitoring"] },
  { id: "security", name: "Security Gateway", type: "security", zone: "internal", importance: "CRITICAL", simulatedCapacity: 300, neighbors: ["waf", "auth", "monitoring"] },
  { id: "monitoring", name: "Monitoring Server", type: "monitoring", zone: "operations", importance: "HIGH", simulatedCapacity: 300, neighbors: ["security", "api", "auth"] },
]

export function createCompanyState(roomId: string, now = Date.now()): CompanyState {
  const nodes = topology.map(({ neighbors: _neighbors, ...node }) => ({
    ...node, status: "online" as const, healthScore: 100, availability: 100,
    simulatedLoad: 0, lastUpdated: now,
  }))
  const connections = topology.flatMap((node) => node.neighbors
    .filter((target) => node.id < target)
    .map((target): VirtualConnection => ({
      id: `${node.id}:${target}`, sourceNodeId: node.id, targetNodeId: target,
      status: "active", simulatedLatency: 10, simulatedTraffic: 0,
    })))
  return { schemaVersion: 1, roomId, matchId: null, lastSequence: 0, processedEventIds: [], lastSimulation: null, incidents: [], logs: [], nodes, services: [], connections, createdAt: now, updatedAt: now }
}
