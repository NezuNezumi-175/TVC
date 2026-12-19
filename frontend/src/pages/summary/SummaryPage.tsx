import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import footmanImage from '../../assets/footman.webp'
import businessmanImage from '../../assets/businessman.webp'
import { useStoryMusic } from '../../features/story/useStoryMusic'
import './SummaryPage.css'

type StoryEntry = {
  type: 'narration' | 'dialogue' | 'alert' | 'system'
  text: string
  speaker?: string
  character?: 'player' | 'boss'
}

const story: StoryEntry[] = [
  { type: 'narration', text: 'あなたは大企業「NTC西日本」に新卒入社した新人セキュリティエンジニアだ。' },
  { type: 'narration', text: '大企業への就職を果たし、期待に胸を膨らませるあなた。これから最先端のIT技術に触れ、企業の情報資産を守る仕事が始まるのだ。' },
  { type: 'narration', text: 'どうやら、早速上司がやってきたようだ……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'いやぁ、こんにちは。君が新入社員の斜畜三啓（しゃちくさんてつ）君だね？ 私は君の直属の上司、賀馬守（がばまもる）だ。よろしく頼むよ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '守さん、本日はよろしくお願いいたします！！' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'おお、元気がいいねぇ！ 最近はIT人材の確保も難しくてね。君のような若い人材が入ってくれるのは実にありがたいことだよ。早速だが、我が社の業務内容とセキュリティ基盤について説明しよう。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'は、はい！ よろしくお願いします！' },
  { type: 'narration', text: 'あなたは社内を見渡す。最新のサーバーラック、複数のモニター、ネットワーク監視用の大型ディスプレイ……。' },
  { type: 'narration', text: 'しかし、その奥に奇妙な光景が目に入った。数人の社員が、何やらボードゲームに興じているのだ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'あの……守さん。少し気になることがあるのですが。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'ん？ どうしたんだい？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'あちらで社員の方々が遊んでいるボードゲームは、一体何なのでしょうか？ 業務時間中の娯楽というわけではありませんよね……？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'おお！ そこに気づくとは、なかなか鋭いねぇ。あれこそ我が社の誇る統合型セキュリティプラットフォーム、「テクノロジーバーチャルカバー」！ 略して「TVC」だ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……はい？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'TVCは、AIによる脅威分析とボードゲーム形式のインターフェースを融合させた、革新的なサイバーセキュリティシステムなのさ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'いや、どう見ても普通のボードゲームにしか見えないのですが……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'ははは！ 君、この県に来るのは初めてかい？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'そ、そうですけど……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '実はこの地域では、過去に深刻な情報漏洩インシデントが相次いでね。そこで県内の企業が共同で開発・導入したのが、このTVCなのさ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '企業間で共同開発……ですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そう！ AIによる自動脆弱性診断、リアルタイムの脅威インテリジェンス、そしてゲーム形式による直感的なセキュリティ運用！ これらを統合することで、専門的なプログラミング知識がない社員でも、高度なセキュリティ対策を実行できるようになったんだ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'なるほど……。つまり、社員の方々が操作しているあの駒が、実際のネットワーク環境に対する防御設定を反映しているということですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'その通り！ ボード上で駒を動かすだけで、AIが最適な防御戦略を算出し、ファイアウォールのルール設定からアクセス制御、ネットワークセグメンテーションまで自動で構築してくれる！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'それって、実際の本番環境に直接変更を適用しているんですか……？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'もちろん！ なんと、あの有名なリーサン？ リーマン？ 予想を解いたAIのアルゴリズムを応用しているんだ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……リーマン予想ですか？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そうそう！ 数学的にも非常に高度な理論を採用しているらしい！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'いや、あれはまだ証明されていないはずですが……。そもそも、数学的な予想を解くことと、ネットワークセキュリティの構築は別問題では……？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'おや？ 君は我が社のセキュリティ基盤に何か問題があるとでも？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'い、いえ！ まだ導入実績も仕様書も確認していませんので……。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'そういうことだ！ さて、説明はこのくらいにして、実際の運用を見てもらおうか。' },
  { type: 'narration', text: 'その瞬間だった。社内にけたたましい警告音が鳴り響く。' },
  { type: 'alert', text: '[CRITICAL SECURITY ALERT]\n\n不審な外部通信を検知しました。\n検知対象：NTC西日本 社内ネットワーク\n脅威レベル：CRITICAL\n\n複数のホストにおいて異常な通信パターンを確認。\n内部ネットワークへの不正アクセスの可能性があります。\n\nTVC防衛プロトコルを起動しますか？' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'なっ……！ これはサイバー攻撃ですか！？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'どうやらそのようだねぇ。外部からの不正アクセスに加えて、内部ネットワークにも異常が発生している。どうやら単純なポートスキャンでは済まなさそうだ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'すぐにネットワークを分離して、影響範囲を特定する必要があります！ SOCへのエスカレーションは！？ インシデントレスポンスチームは動いているんですか！？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'おお、さすが新人とはいえセキュリティエンジニアだねぇ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '感心している場合じゃないですよ！！' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'まあまあ、落ち着きたまえ。こういうときこそTVCの出番だ！' },
  { type: 'narration', text: '賀馬守はあなたの前に、一つのボードと分厚いマニュアルを置いた。' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '折角だから、今回のインシデント対応は君に任せようじゃないか！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: '……え？' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '君には期待しているよ。マニュアルに従って適切に駒を配置し、我が社のネットワークを防衛してくれたまえ！' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'いやいやいや！ 私はまだ入社初日ですよ！？ そもそも、このシステムの仕様も理解していません！' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: '大丈夫、大丈夫。AIが最適な防御戦略を計算してくれるからねぇ。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'だったらAIに任せればいいじゃないですか！！' },
  { type: 'dialogue', speaker: '賀馬守', character: 'boss', text: 'ちなみに、今回の防衛作戦に失敗した場合、インシデント対応責任者は君ということになるからね。' },
  { type: 'dialogue', speaker: '斜畜三啓', character: 'player', text: 'はぁ！？！？！？！？！？' },
  { type: 'system', text: 'TVC SYSTEM : INITIALIZING...\n\nSECURITY INCIDENT : DETECTED\nDEFENSE OPERATOR : SHACHIKU SANTETSU\nMISSION : PROTECT NTC WEST JAPAN\n\nGAME START.' },
  { type: 'narration', text: 'こうして、斜畜三啓の奇妙なセキュリティ業務が始まった……。' },
]

export default function SummaryPage() {
  const navigate = useNavigate()
  const [index, setIndex] = useState(0)
  const { musicEnabled, toggleMusic } = useStoryMusic()
  const isLast = index === story.length - 1
  const entry = story[index]

  const advance = useCallback(() => {
    if (index >= story.length - 1) {
      navigate('/lobby')
      return
    }
    setIndex((current) => Math.min(current + 1, story.length - 1))
  }, [index, navigate])
  const goBack = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1))
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return
      if (event.code === 'ArrowLeft') {
        event.preventDefault()
        goBack()
      } else if (event.code === 'ArrowRight' || event.code === 'Space') {
        event.preventDefault()
        advance()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [advance, goBack])

  return (
    <main className={`story-page story-page-${entry.type}`}>
      <div className="story-background" />
      <div className="story-shade" />

      <header className="story-header">
        <span className="story-brand"><b>T</b><b>V</b><b>C</b></span>
        <span className="story-chapter">PROLOGUE</span>
        <div className="story-header-actions">
          <button className="story-music-toggle" type="button" aria-pressed={musicEnabled} onClick={toggleMusic}>
            BGM {musicEnabled ? 'ON' : 'OFF'}
          </button>
          <button className="story-skip" onClick={() => navigate('/lobby')}>スキップ <span aria-hidden="true">››</span></button>
        </div>
      </header>

      {entry.character && (
        <img
          className={`story-character story-character-${entry.character}`}
          src={entry.character === 'boss' ? businessmanImage : footmanImage}
          alt=""
          aria-hidden="true"
        />
      )}

      <section className={`story-dialogue story-dialogue-${entry.type}`} aria-live="polite" onClick={advance}>
        {entry.speaker && <div className="story-speaker">{entry.speaker}</div>}
        {entry.type === 'alert' && <div className="story-system-label">SYSTEM ALERT</div>}
        {entry.type === 'system' && <div className="story-system-label">SYSTEM MESSAGE</div>}
        <p className="story-text">{entry.text}</p>
        <div className="story-dialogue-footer">
          <span>{String(index + 1).padStart(2, '0')} <i>/</i> {String(story.length).padStart(2, '0')}</span>
          <div className="story-controls">
            <button className="story-arrow" type="button" disabled={index === 0} onClick={(event) => { event.stopPropagation(); goBack() }}>← 前へ</button>
            <span className="story-next">← / → キーで移動・SPACEで次へ</span>
            <button className="story-arrow" type="button" onClick={(event) => { event.stopPropagation(); advance() }}>{isLast ? 'ロビーへ →' : '次へ →'}</button>
          </div>
        </div>
      </section>
    </main>
  )
}
