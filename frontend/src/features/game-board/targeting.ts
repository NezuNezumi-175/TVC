import type {
  CardKind,
  GameCell,
  GamePublicView,
  PlayerRole,
  QueuedGameAction,
} from '../../services/api'

export type TargetKind = Exclude<CardKind, 'placement'> | 'base'

export type TargetOptions = Record<TargetKind, string[]>

export function getTargetOptions(
  board: GamePublicView,
  role: PlayerRole,
  queued: QueuedGameAction[]
): TargetOptions {
  if (board.phase !== 'planning' || board.winner) {
    return { occupy: [], attack: [], base: [], firewall: [], reclaim: [] }
  }

  if (queued.length === 0) {
    return role === 'attacker'
      ? {
          occupy: board.legal_targets.occupy,
          attack: board.legal_targets.attacker_attack,
          base: [],
          firewall: [],
          reclaim: [],
        }
      : {
          occupy: [],
          attack: board.legal_targets.defender_attack,
          base: board.legal_targets.base,
          firewall: board.legal_targets.firewall,
          reclaim: board.legal_targets.reclaim,
        }
  }

  const occupied = new Set(
    board.cells.filter((cell) => cell.occupied_by_attacker).map((cell) => cell.id)
  )
  const bases = new Map(
    board.cells
      .filter((cell): cell is GameCell & { base_health: number } => cell.base_health !== null)
      .map((cell) => [cell.id, cell.base_health])
  )
  let coreHealth = board.core_health
  const blockedEdges = new Set(board.firewalls.map((edge) => [edge.from, edge.to].sort().join('>')))

  for (const { action, card } of queued) {
    if (action.kind === 'occupy') {
      occupied.add(action.target_id)
    } else if (action.kind === 'base') {
      bases.set(action.target_id, 3)
    } else if (action.kind === 'firewall') {
      // Firewall edges are excluded from the selection list below.
    } else if (role === 'attacker') {
      if (action.target_id === 'core') {
        coreHealth = Math.max(0, coreHealth - (card.damage ?? 1))
      } else {
        const remainingHealth = (bases.get(action.target_id) ?? 0) - (card.damage ?? 1)
        if (remainingHealth <= 0) bases.delete(action.target_id)
        else bases.set(action.target_id, remainingHealth)
      }
    }
  }

  const isAdjacentToTerritory = (cell: GameCell) =>
    cell.neighbors.some((neighborId) =>
      occupied.has(neighborId)
      && !blockedEdges.has([cell.id, neighborId].sort().join('>'))
    )
  const isNextToBase = (cell: GameCell) =>
    cell.neighbors.some((neighborId) => neighborId === 'core' || bases.has(neighborId))
  const emptyCell = (cell: GameCell) =>
    cell.id !== 'core' && !occupied.has(cell.id) && !bases.has(cell.id)

  if (role === 'attacker') {
    return {
      occupy: board.cells
        .filter((cell) => emptyCell(cell) && isAdjacentToTerritory(cell))
        .map((cell) => cell.id),
      attack: board.cells
        .filter((cell) => {
          if (!isAdjacentToTerritory(cell)) return false
          return cell.id === 'core' ? coreHealth > 0 : bases.has(cell.id)
        })
        .map((cell) => cell.id),
      base: [],
      firewall: [],
      reclaim: [],
    }
  }

  return {
    occupy: [],
    attack: [...occupied],
    base: board.cells
      .filter((cell) => emptyCell(cell)
        && (cell.ring === 1 && !cell.midpoint || isNextToBase(cell)))
      .map((cell) => cell.id),
    firewall: board.legal_targets.firewall.filter((edge) =>
      !queued.some(({ action }) => action.kind === 'firewall'
        && (`${action.edge_from}>${action.edge_to}` === edge || `${action.edge_to}>${action.edge_from}` === edge))
    ),
    reclaim: board.legal_targets.reclaim,
  }
}
