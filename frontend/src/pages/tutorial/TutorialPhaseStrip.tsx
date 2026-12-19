type GamePhase = 'Scan' | 'Placement' | 'Flagging' | 'Attack'

const phases: { id: GamePhase; label: string }[] = [
  { id: 'Scan', label: '探知フェーズ' },
  { id: 'Placement', label: '駒フェーズ' },
  { id: 'Flagging', label: 'フラッグフェーズ' },
  { id: 'Attack', label: '攻撃フェーズ' },
]

export default function TutorialPhaseStrip({ current }: { current: GamePhase }) {
  return (
    <div className="tutorial-turn-phases" aria-label="ターン進行">
      {phases.map((phase, index) => (
        <span className={phase.id === current ? 'is-current' : ''} key={phase.id}>
          {index + 1}. {phase.label}
        </span>
      ))}
    </div>
  )
}
