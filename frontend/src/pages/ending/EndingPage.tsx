import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import footmanImage from '../../assets/footman.webp'
import businessmanImage from '../../assets/businessman.webp'
import './EndingPage.css'

type StoryEntry = {
  type: 'narration' | 'dialogue' | 'system'
  text: string
  speaker?: string
  character?: 'player' | 'boss'
}

const defenseStory: StoryEntry[] = [
  { type: 'system', text: 'DEFENSE SUCCESS\nSECURITY STATUS : SAFE\nTHREAT LEVEL : NORMAL' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'か、勝った……。' },
  { type: 'narration', text: '三哲は大きく息を吐き、椅子の背もたれに体を預けた。' },
  { type: 'narration', text: '（何とか守り切れた……。入社初日から企業の命運を握らされるとは思わなかったぞ……。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、お見事！！' },
  { type: 'narration', text: '守は満足げに拍手をしながら近づいてきた。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '素晴らしいじゃないか、三哲君！ さすがは我が社の新入社員だ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'あ、ありがとうございます……！' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'まぁ、これも私が作成したマニュアルのおかげなんだけどね！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……そうですね。' },
  { type: 'narration', text: '（自分で言うのかよ。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、それにしても驚いたよ。あの短時間でTVCの操作方法を習得し、脅威レベルに応じた防御リソースの最適化までこなすとはね！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'いえいえ、マニュアルが分かりやすかったので……。' },
  { type: 'narration', text: '（とりあえず、上司の機嫌は取っておこう。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '君は実に素晴らしい人材だよ！ 最近はマニュアルを読むことすらできない若者が増えているからねぇ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'は、はぁ……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、これなら我が社のセキュリティレベルもさらに向上しそうだ！' },
  { type: 'narration', text: '（さっきまで責任を全部押し付けてた人が何か言ってる……。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そういえば、三哲君。TVCが導入される以前の我が社のセキュリティ事情については聞いているかい？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'いえ、まだ何も……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そうかそうか。いやぁ、あの頃は大変だったよ。' },
  { type: 'narration', text: '守は懐かしむような表情を浮かべた。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '当時はゼロトラストなんて概念も浸透していなくてね。社内の人間なら基本的に信用するという、性善説に基づいたセキュリティポリシーを採用していたんだ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……性善説？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そう！ 誰も悪いことをしなければ、セキュリティインシデントなんて起こらないからね！' },
  { type: 'narration', text: '（セキュリティの根本を否定するな。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '例えば、当時のパスワードなんかも、社員の負担を考慮して非常にシンプルな構成にしていたんだ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'シンプル……ですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'あぁ。複雑なパスワードは生産性の低下につながるからねぇ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'ちなみに、どの程度の複雑さだったんですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '社員全員が覚えやすいように、ほとんど同じパスワードを使っていたよ！' },
  { type: 'narration', text: '（認証基盤が崩壊してるじゃねぇか。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'おかげで、パスワードの管理コストを大幅に削減できたんだ！' },
  { type: 'narration', text: '（情報資産まで削減されてそうだな……。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'それから、外出先でのリモートワークも積極的に推進していてね。社員たちはよくカフェで業務を行っていたよ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'なるほど。会社指定の安全な通信環境を利用していたんですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いや？ 普通にカフェの無料Wi-Fiだけど？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……はい？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、最近のカフェは通信環境が充実していて助かるよねぇ。通信費の削減にもなるし！' },
  { type: 'narration', text: '（会社支給のPCを公衆無線LANに接続してたのかよ……。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'しかも、カフェでノートPCを開いて仕事をする姿って、何だか先進的だろう？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'そ、そうですね……。' },
  { type: 'narration', text: '（先進的なのは働き方じゃなくて危機感のなさだよ。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '他にも、社内の業務効率化のために、アクセス権限の管理も簡略化していたんだ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'まさかとは思いますが……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '全社員に管理者権限を付与していたのさ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……は？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いちいち権限申請なんてしていたら、意思決定のスピードが落ちるからねぇ！' },
  { type: 'narration', text: '（最小権限の原則に真っ向から喧嘩売ってる……。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、当時は本当に風通しのいい会社だったよ！' },
  { type: 'narration', text: '（風通しどころか情報の通りが良すぎるだろ。）' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'まぁ、その結果として、何度か大規模な情報漏洩インシデントが発生してしまってねぇ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……何度か？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'うむ！ その反省を生かして導入されたのが、このTVCというわけだ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'な、なるほど……。' },
  { type: 'narration', text: '（反省を生かした結果がボードゲームなのか……。）' },
  { type: 'narration', text: '守は誇らしげに胸を張った。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '今や我が社のセキュリティは、県内でもトップクラス！ AIによる自動化と人間の判断力を融合させた、次世代型セキュリティアーキテクチャなのさ！' },
  { type: 'narration', text: '（もう何を信じればいいんだ……。）' },
  { type: 'narration', text: '「さて！」\n守は三哲の肩に手を置いた。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'これから君には、我が社の情報資産を守る重要な役割を担ってもらうことになる！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'は、はい……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '期待しているよ、三哲君！ 改めて、これからよろしくね！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……よろしくお願いいたします！' },
  { type: 'narration', text: '守は上機嫌でその場を立ち去った。' },
  { type: 'narration', text: '三哲は静かに天井を見上げた。' },
  { type: 'narration', text: '（……大企業に就職できたと思ったんだけどな。）' },
  { type: 'narration', text: '（セキュリティエンジニアとしてのキャリアを築くつもりが、まさかボードゲームの腕前を磨くことになるとは……。）' },
  { type: 'narration', text: '（しかも、負けたら俺の責任……。）' },
  { type: 'narration', text: '（……よし。）\n（転職しよう。）' },
  { type: 'narration', text: '――こうして、斜畜三哲の社会人人生は幕を開けた。' },
  { type: 'system', text: '[END]\n\n【NORMAL END】\n～守られた情報資産、失われた労働意欲～' },
]

type EndingState = {
  winner?: 'Attacker' | 'Defender'
  roomId?: string
  playerToken?: string
  turn?: number
  coreHits?: number
  mySide?: 'Attacker' | 'Defender'
}

export default function EndingPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state ?? {}) as EndingState
  const [index, setIndex] = useState(0)
  const [leaving, setLeaving] = useState(false)
  const [finished, setFinished] = useState(false)
  const defenseWon = state.winner === 'Defender'
  const story = defenseWon ? defenseStory : []
  const isLast = story.length > 0 && index === story.length - 1

  const returnToLobby = useCallback(async () => {
    if (leaving) return
    setLeaving(true)
    navigate('/result', { replace: true, state })
  }, [leaving, navigate, state])

  const advance = useCallback(() => {
    if (index >= story.length - 1) {
      setFinished(true)
      return
    }
    setIndex((current) => Math.min(current + 1, story.length - 1))
  }, [index, story.length])

  useEffect(() => {
    if (finished) void returnToLobby()
  }, [finished, returnToLobby])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat) return
      event.preventDefault()
      if (story.length === 0) void returnToLobby()
      else advance()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [advance, returnToLobby, story.length])

  const entry = story[index]
  return (
    <main className={`story-page ${entry ? `story-page-${entry.type}` : ''}`}>
      <div className="story-background" />
      <div className="story-shade" />
      <header className="story-header">
        <span className="story-brand"><b>T</b><b>V</b><b>C</b></span>
        <span className="story-chapter">{defenseWon ? 'DEFENSE SUCCESS' : 'GAME OVER'}</span>
        <button className="story-skip" disabled={leaving} onClick={() => void returnToLobby()}>
          {leaving ? '移動中…' : 'スキップ'} <span aria-hidden="true">››</span>
        </button>
      </header>
      {entry?.character && (
        <img className={`story-character story-character-${entry.character}`} src={entry.character === 'boss' ? businessmanImage : footmanImage} alt="" aria-hidden="true" />
      )}
      <section className={`story-dialogue ${entry ? `story-dialogue-${entry.type}` : ''}`} aria-live="polite" onClick={entry ? advance : undefined}>
        {entry?.speaker && <div className="story-speaker">{entry.speaker}</div>}
        {entry?.type === 'system' && <div className="story-system-label">SYSTEM MESSAGE</div>}
        <p className="story-text">{entry?.text ?? (state.winner === 'Attacker' ? '攻撃側のエンディングストーリーは準備中です。' : '対戦結果を表示できません。ロビーへ戻ってください。')}</p>
        <div className="story-dialogue-footer">
          <span>{entry ? `${String(index + 1).padStart(2, '0')} / ${String(story.length).padStart(2, '0')}` : ''}</span>
          <span className="story-next">{entry ? (isLast ? 'SPACE / ロビーへ' : 'SPACE / つづきを読む') : 'SPACE / ロビーへ'} <b aria-hidden="true">▼</b></span>
        </div>
      </section>
    </main>
  )
}
