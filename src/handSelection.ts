import type { Card } from './game/cards'
import type { Play } from './game/rules'

/** Keep selected cards enabled for undo; only offer extensions that can finish. */
export function handSelection(choices: readonly Play[], selected: ReadonlySet<Card['id']>) {
  const ids = Array.from(selected)
  const compatible = choices.filter(play => ids.every(id => play.cards.some(card => card.id === id)))
  const enabled = new Set(selected)
  for (const play of compatible) for (const card of play.cards) enabled.add(card.id)
  return {
    enabled,
    playable: compatible.some(play => play.cards.length === selected.size),
    remaining: compatible.length ? Math.min(...compatible.map(play => play.cards.length - selected.size)) : null,
  }
}
