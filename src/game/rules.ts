import { RANKS, SUITS, strength, type Card, type Suit } from './cards'

export type Play = {
  kind: 'group' | 'sequence'
  cards: readonly Card[]
  value: number
  cuts: boolean
  revolution: boolean
  elevenBack: boolean
}

const eight = RANKS.indexOf('8')

export function classify(cards: readonly Card[]): Play[] {
  if (!cards.length || new Set(cards.map(card => card.id)).size !== cards.length) return []
  const natural = cards.filter(card => card.suit !== null)
  const ranks = natural.map(strength)
  const elevenBack = natural.some(card => card.rank === 'J')
  const plays: Play[] = []
  if (cards.length <= 4 && ranks.every(rank => rank === ranks[0])) {
    const value = ranks[0] ?? RANKS.length
    plays.push({ kind: 'group', cards, value, cuts: value === eight, revolution: cards.length === 4, elevenBack })
  }
  if (cards.length >= 3 && natural.length > 0 &&
      natural.every(card => card.suit === natural[0].suit) && new Set(ranks).size === ranks.length) {
    for (let start = 0; start + cards.length <= RANKS.length; start++) {
      const end = start + cards.length - 1
      if (ranks.every(rank => rank >= start && rank <= end)) {
        plays.push({ kind: 'sequence', cards, value: start, cuts: start <= eight && eight <= end,
          revolution: cards.length >= 4, elevenBack })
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

export function suitLockAfter(field: Play | null, play: Play, lockedSuits: readonly Suit[] | null): readonly Suit[] | null {
  if (lockedSuits || !field) return lockedSuits
  const suits = new Set([...field.cards, ...play.cards].flatMap(card => card.suit === null ? [] : [card.suit]))
  const suitCount = play.kind === 'sequence' ? 1 : play.cards.length
  return suits.size === suitCount ? SUITS.filter(suit => suits.has(suit)) : null
}

export function isSingleJoker(play: Play | null): boolean {
  return play?.cards.length === 1 && play.cards[0].suit === null
}

export function isSpade3Return(cards: readonly Card[], field: Play | null): boolean {
  return cards.length === 1 && cards[0].id === 'S-3' && isSingleJoker(field)
}

export function isFoulFinish(play: Play, reversed: boolean): boolean {
  return play.cuts || (play.cards.length === 1 && play.cards[0].id === 'S-3') ||
    play.cards.some(card => card.rank === 'JOKER' || card.rank === (reversed ? '3' : '2'))
}

export function resolvePlay(cards: readonly Card[], field: Play | null, reversed: boolean,
  lockedSuits: readonly Suit[] | null = null): Play | null {
  if (isSpade3Return(cards, field)) return classify(cards)[0]
  if (lockedSuits && cards.some(card => card.suit !== null && !lockedSuits.includes(card.suit))) return null
  const options = classify(cards)
  if (!field) return options[0] ?? null
  return options
    .filter(play => beats(play, field, reversed))
    .sort((a, b) => reversed ? b.value - a.value : a.value - b.value)[0] ?? null
}

export function legalPlays(hand: readonly Card[], field: Play | null, reversed: boolean,
  lockedSuits: readonly Suit[] | null = null): Play[] {
  const groups = RANKS.map(() => [] as number[])
  const rows = SUITS.map(() => RANKS.map(() => 0))
  const jokers: number[] = []
  const masks = new Set<number>()
  const size = field?.cards.length
  hand.forEach((card, i) => {
    const bit = 1 << i
    if (card.suit === null) jokers.push(bit)
    else if (!lockedSuits || lockedSuits.includes(card.suit) || (card.id === 'S-3' && isSingleJoker(field))) {
      const rank = strength(card)
      groups[rank].push(bit)
      rows[SUITS.indexOf(card.suit)][rank] = bit
    }
  })

  if (field?.kind !== 'sequence') {
    function group(pool: readonly number[], start: number, mask: number, count: number): void {
      if (count > 0 && (size === undefined || count === size)) masks.add(mask)
      if (count === (size ?? 4)) return
      for (let i = start; i < pool.length; i++) group(pool, i + 1, mask | pool[i], count + 1)
    }
    for (const bits of groups) if (bits.length) group([...bits, ...jokers], 0, 0, 0)
    if (jokers.length) group(jokers, 0, 0, 0)
  }

  if (field?.kind !== 'group') {
    for (const row of rows) {
      function sequence(rank: number, mask: number, count: number, natural: boolean): void {
        if (natural && count >= 3 && (size === undefined || size === count)) masks.add(mask)
        if (rank === row.length || size === count) return
        if (row[rank]) sequence(rank + 1, mask | row[rank], count + 1, true)
        for (const joker of jokers) {
          if (!(mask & joker)) sequence(rank + 1, mask | joker, count + 1, natural)
        }
      }
      for (let start = 0; start + (size ?? 3) <= RANKS.length; start++) sequence(start, 0, 0, false)
    }
  }

  const result: Play[] = []
  for (const mask of [...masks].sort((a, b) => a - b)) {
    const cards = hand.filter((_, i) => (mask & (1 << i)) !== 0)
    const play = resolvePlay(cards, field, reversed, lockedSuits)
    if (play) result.push(play)
  }
  return result
}
