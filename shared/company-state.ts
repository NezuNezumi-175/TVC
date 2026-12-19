export type NodeType = "gateway" | "waf" | "web" | "api" | "auth" | "application" | "database" | "backup" | "monitoring" | "security"
export type NodeStatus = "online" | "degraded" | "offline" | "maintenance" | "compromised"

export interface VirtualNode {
  id: string
  name: string
  type: NodeType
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

const topology: Array<Pick<VirtualNode, "id" | "name" | "type" | "simulatedCapacity"> & { neighbors: string[] }> = [
  { id: "internet", name: "Internet Gateway", type: "gateway", simulatedCapacity: 1000, neighbors: ["waf"] },
  { id: "waf", name: "WAF / Reverse Proxy", type: "waf", simulatedCapacity: 800, neighbors: ["internet", "web", "security"] },
  { id: "web", name: "Web Server", type: "web", simulatedCapacity: 600, neighbors: ["waf", "api"] },
  { id: "api", name: "API Server", type: "api", simulatedCapacity: 500, neighbors: ["web", "auth", "database", "application"] },
  { id: "auth", name: "Authentication Server", type: "auth", simulatedCapacity: 250, neighbors: ["api", "security"] },
  { id: "application", name: "Internal Application", type: "application", simulatedCapacity: 400, neighbors: ["api", "database"] },
  { id: "database", name: "Database Server", type: "database", simulatedCapacity: 350, neighbors: ["api", "application", "backup"] },
  { id: "backup", name: "Backup Server", type: "backup", simulatedCapacity: 200, neighbors: ["database"] },
  { id: "monitoring", name: "Monitoring Server", type: "monitoring", simulatedCapacity: 300, neighbors: ["security", "api"] },
  { id: "security", name: "Security Gateway", type: "security", simulatedCapacity: 300, neighbors: ["waf", "auth", "monitoring"] },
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
  return { schemaVersion: 1, roomId, matchId: null, lastSequence: 0, processedEventIds: [], lastSimulation: null, incidents: [], logs: [], nodes, connections, createdAt: now, updatedAt: now }
}
