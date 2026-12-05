import type { BomberRank } from './game/cards'
import { FOUR_PLAYER_TITLES } from './game/match'
import type { BattleView } from './online/protocol'

export type BattleCue = {
  kind: 'cut' | 'revolution' | 'return' | 'lock' | 'clear' | 'finish' |
    'bomber' | 'discard' | 'counter' | 'fall' | 'foul' | 'back'
  title: string
  mark: string
  detail?: string
}

export const bomberRankLabel = (rank: BomberRank): string => rank === 'JOKER' ? 'ジョーカー' : rank

/** Resolving Q/10 may update `cleared` without playing the same cards again. */
export function battleActionChanged(before: BattleView, view: BattleView): boolean {
  return before.last?.player !== view.last?.player || before.last?.kind !== view.last?.kind ||
    JSON.stringify(before.last?.play) !== JSON.stringify(view.last?.play)
}

/** Presentation events only: never returns a move or changes a match. */
export function battleCues(before: BattleView, view: BattleView): BattleCue[] {
  if (before.round !== view.round) return []
  const cues: BattleCue[] = []
  const changed = battleActionChanged(before, view)
  const name = (player: number) => player === view.you ? 'あなた' : view.seats[player].name
  const resolved = JSON.stringify(before.lastEffect) !== JSON.stringify(view.lastEffect) ? view.lastEffect : null
  if (resolved?.kind === 'queenBomber') cues.push({ kind: 'bomber', title: 'クイーンボンバー', mark: 'Q',
    detail: `${resolved.ranks.map(bomberRankLabel).join('・')}指定 · 合計${resolved.discardedCounts.reduce((sum, count) => sum + count, 0)}枚` })
  if (resolved?.kind === 'tenDiscard') cues.push({ kind: 'discard', title: '10捨て', mark: '10',
    detail: `${name(resolved.player)} · ${resolved.discardedCounts[resolved.player]}枚` })
  if (resolved?.kind === 'spade3Return') cues.push({ kind: 'counter', title: 'スペ3返し', mark: '♠3' })
  const play = changed && view.last?.kind === 'play' ? view.last.play : undefined
  const sequence = play?.kind === 'sequence' ? '階段' : ''
  if (play?.revolution) cues.push(view.revolutionActive
    ? { kind: 'revolution', title: `${sequence}革命`, mark: '↻' }
    : { kind: 'return', title: `${sequence}革命返し`, mark: '↺' })
  if (!before.elevenBack && view.elevenBack) cues.push({ kind: 'back', title: '11バック', mark: 'J' })
  if (play?.cuts) cues.push({ kind: 'cut', title: '8切り', mark: '8' })
  else if (resolved?.kind !== 'spade3Return' && view.last?.cleared && (changed || !before.last?.cleared)) {
    cues.push({ kind: 'clear', title: '場流し', mark: '↗' })
  }
  if (!before.lockedSuits && view.lockedSuits?.length) cues.push({ kind: 'lock', title: 'しばり', mark: '鎖' })
  const finished = view.finish.filter(player => !before.finish.includes(player) && view.counts[player] === 0 &&
    !view.penalties.some(penalty => penalty.player === player))
  for (const player of finished) cues.push({ kind: 'finish', title: '上がり', mark: String(view.finish.indexOf(player) + 1),
    detail: `${name(player)} · ${FOUR_PLAYER_TITLES[view.finish.indexOf(player)]}` })
  for (const penalty of view.penalties) {
    if (before.penalties.some(old => old.player === penalty.player && old.kind === penalty.kind)) continue
    cues.push({ kind: penalty.kind === 'miyakoOchi' ? 'fall' : 'foul',
      title: penalty.kind === 'miyakoOchi' ? '都落ち' : '禁止上がり', mark: penalty.kind === 'miyakoOchi' ? '落' : '×',
      detail: name(penalty.player) })
  }
  return cues
}
