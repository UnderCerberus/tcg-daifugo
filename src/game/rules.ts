import { RANKS, strength, type Card } from './cards'

export type Play = {
  kind: 'group' | 'sequence'
  cards: readonly Card[]
  value: number
  cuts: boolean
  revolution: boolean
}

const eight = RANKS.indexOf('8')

export function classify(cards: readonly Card[]): Play[] {
  if (!cards.length || new Set(cards.map(card => card.id)).size !== cards.length) return []
  const natural = cards.filter(card => card.suit !== null)
  const ranks = natural.map(strength)
  const plays: Play[] = []
  if (cards.length <= 4 && ranks.every(rank => rank === ranks[0])) {
    const value = ranks[0] ?? RANKS.length
    plays.push({ kind: 'group', cards, value, cuts: value === eight, revolution: cards.length === 4 })
  }
  if (cards.length >= 3 && natural.length > 0 &&
      natural.every(card => card.suit === natural[0].suit) && new Set(ranks).size === ranks.length) {
    for (let start = 0; start + cards.length <= RANKS.length; start++) {
      const end = start + cards.length - 1
      if (ranks.every(rank => rank >= start && rank <= end)) {
        plays.push({ kind: 'sequence', cards, value: start, cuts: start <= eight && eight <= end, revolution: false })
      }
    }
  }
  return plays
}

function beats(play: Play, field: Play, reversed: boolean): boolean {
  if (play.kind !== field.kind || play.cards.length !== field.cards.length || play.value === field.value) return false
  if (play.value === RANKS.length) return true
  if (field.value === RANKS.length) return false
  return reversed ? play.value < field.value : play.value > field.value
}

export function resolvePlay(cards: readonly Card[], field: Play | null, reversed: boolean): Play | null {
  const options = classify(cards)
  if (!field) return options[0] ?? null
  return options
    .filter(play => beats(play, field, reversed))
    .sort((a, b) => reversed ? b.value - a.value : a.value - b.value)[0] ?? null
}

export function legalPlays(hand: readonly Card[], field: Play | null, reversed: boolean): Play[] {
  const result: Play[] = []
  // The largest dealt hand has 14 cards. Enumerating subsets also covers every joker assignment.
  for (let mask = 1; mask < 2 ** hand.length; mask++) {
    const cards = hand.filter((_, i) => (mask & (1 << i)) !== 0)
    if (field && cards.length !== field.cards.length) continue
    const play = resolvePlay(cards, field, reversed)
    if (play) result.push(play)
  }
  return result
}
