import { FOUR_PLAYER_TITLES } from './game/match'
import type { BattleView } from './online/protocol'

export type BattleCue = {
  kind: 'cut' | 'revolution' | 'return' | 'lock' | 'clear' | 'finish'
  title: string
  mark: string
  detail?: string
}

/** Presentation events only: never returns a move or changes a match. */
export function battleCues(before: BattleView, view: BattleView): BattleCue[] {
  if (before.round !== view.round) return []
  const cues: BattleCue[] = []
  const changed = JSON.stringify(before.last) !== JSON.stringify(view.last)
  const play = changed && view.last?.kind === 'play' ? view.last.play : undefined
  if (play?.revolution) cues.push(view.revolutionActive
    ? { kind: 'revolution', title: '革命', mark: '↻' }
    : { kind: 'return', title: '革命返し', mark: '↺' })
  if (play?.cuts) cues.push({ kind: 'cut', title: '8切り', mark: '8' })
  else if (changed && view.last?.cleared) cues.push({ kind: 'clear', title: '場流し', mark: '↗' })
  if (!before.lockedSuits && view.lockedSuits?.length) cues.push({ kind: 'lock', title: 'しばり', mark: '鎖' })
  const finished = view.finish.filter(player => !before.finish.includes(player) && view.counts[player] === 0 &&
    !view.penalties.some(penalty => penalty.player === player))
  for (const player of finished) cues.push({ kind: 'finish', title: '上がり', mark: String(view.finish.indexOf(player) + 1),
    detail: `${view.seats[player].name} · ${FOUR_PLAYER_TITLES[view.finish.indexOf(player)]}` })
  return cues
}
