export const SUITS = ['S', 'H', 'D', 'C'] as const
export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const

export type Suit = typeof SUITS[number]
export type Rank = typeof RANKS[number]
export type StandardCard = {
  id: `${Suit}-${Rank}`
  suit: Suit
  rank: Rank
}
export type Joker = { id: 'JOKER-1' | 'JOKER-2'; suit: null; rank: 'JOKER' }
export type Card = StandardCard | Joker

export const DECK: readonly Card[] = [
  ...SUITS.flatMap(suit => RANKS.map((rank): StandardCard => ({ id: `${suit}-${rank}`, suit, rank }))),
  { id: 'JOKER-1', suit: null, rank: 'JOKER' },
  { id: 'JOKER-2', suit: null, rank: 'JOKER' },
]

export const strength = (card: Card): number => card.rank === 'JOKER' ? RANKS.length : RANKS.indexOf(card.rank)

export function sortHand(cards: readonly Card[]): Card[] {
  return [...cards].sort((a, b) => strength(a) - strength(b) || a.id.localeCompare(b.id))
}

export function deal(random = Math.random): Card[][] {
  const deck = [...DECK]
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i], deck[j]] = [deck[j], deck[i]]
  }
  const hands: Card[][] = [[], [], [], []]
  deck.forEach((card, i) => hands[i % hands.length].push(card))
  return hands.map(sortHand)
}

export type CardExchange = { partner: number; given: readonly Card[]; received: readonly Card[] }

export function exchange(hands: readonly (readonly Card[])[], finishOrder: readonly number[],
  chooseReturn: (hand: readonly Card[], count: number, seat: number) => readonly Card[] = (hand, count) => hand.slice(0, count)): {
  hands: Card[][]
  exchanges: readonly (CardExchange | null)[]
} {
  const result = hands.map(sortHand)
  const exchanges = hands.map<CardExchange | null>(() => null)
  for (const [highPlace, lowPlace, count] of [[0, 3, 2], [1, 2, 1]]) {
    const high = finishOrder[highPlace]
    const low = finishOrder[lowPlace]
    const fromHigh = chooseReturn(result[high], count, high)
    const fromLow = result[low].splice(-count)
    result[high] = sortHand([...result[high].filter(card => !fromHigh.includes(card)), ...fromLow])
    result[low] = sortHand([...result[low], ...fromHigh])
    exchanges[high] = { partner: low, given: fromHigh, received: fromLow }
    exchanges[low] = { partner: high, given: fromLow, received: fromHigh }
  }
  return { hands: result, exchanges }
}
