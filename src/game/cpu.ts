import { DECK, RANKS, SUITS, strength, type Card } from './cards'
import type { Match, Move } from './match'
import { legalPlays, type Play } from './rules'

const eight = RANKS.indexOf('8')
const top = RANKS.length - 1
const power = (value: number, reversed: boolean): number => reversed && value <= top ? top - value : value

function handPlan(hand: readonly Card[], reversed: boolean) {
  const bits = new Map(hand.map((card, i) => [card.id, 1 << i]))
  const maskOf = (cards: readonly Card[]) => cards.reduce((mask, card) => mask | bits.get(card.id)!, 0)
  const plays = legalPlays(hand, null, reversed).map(play => ({ play, mask: maskOf(play.cards) }))
  const full = (1 << hand.length) - 1
  const startingWith = hand.map((_, i) => plays.filter(({ mask }) => (mask & (1 << i)) !== 0))
  const memo = [new Float32Array(full + 1).fill(-1), new Float32Array(full + 1).fill(-1)]

  function cost(mask: number, reversed: boolean): number {
    if (!mask) return 0
    const cache = memo[Number(reversed)]
    if (cache[mask] >= 0) return cache[mask]
    const first = 31 - Math.clz32(mask & -mask)
    let best = Infinity
    for (const entry of startingWith[first]) {
      if ((entry.mask & mask) !== entry.mask) continue
      const weakSingle = entry.play.cards.length === 1 && power(entry.play.value, reversed) <= 4
      best = Math.min(best, 12 + (weakSingle ? 2 : 0) + cost(mask ^ entry.mask, reversed))
    }
    return cache[mask] = best
  }

  return { cost, full, maskOf, plays }
}

function possibleReplies(hand: readonly Card[], played: readonly Card[]) {
  const known = new Set([...hand, ...played].map(card => card.id))
  const ranks = RANKS.map(() => 0)
  const rows = SUITS.map(() => RANKS.map(() => false))
  let jokers = 0
  for (const card of DECK) {
    if (known.has(card.id)) continue
    if (card.suit === null) jokers++
    else {
      const rank = strength(card)
      ranks[rank]++
      rows[SUITS.indexOf(card.suit)][rank] = true
    }
  }

  // Unseen cards are pooled across opponents, so this can only overestimate their replies.
  return function canBeat(play: Play, reversed: boolean, maxSize: number): boolean {
    const size = play.cards.length
    if (size > maxSize) return false
    const stronger = (rank: number) => power(rank, reversed) > power(play.value, reversed)
    if (play.kind === 'group') {
      return (jokers >= size && stronger(RANKS.length)) ||
        ranks.some((count, rank) => count > 0 && count + jokers >= size && stronger(rank))
    }
    return rows.some(row => row.some((_, rank) => {
      if (rank + size > row.length || !stronger(rank)) return false
      let natural = 0
      for (let i = rank; i < rank + size; i++) natural += Number(row[i])
      return natural > 0 && natural + jokers >= size
    }))
  }
}

export function chooseCpuMove(match: Match): Move {
  const { turn, reversed, field } = match
  const hand = match.hands[turn] ?? []
  const options = legalPlays(hand, field?.play ?? null, reversed)
  const move = (play: Play): Move => ({ kind: 'play', ids: play.cards.map(card => card.id) })
  const finish = options.find(play => play.cards.length === hand.length)
  if (finish) return move(finish)
  if (!options.length) return { kind: 'pass' }

  const plan = handPlan(hand, reversed)
  const canBeat = possibleReplies(hand, match.played)
  const sizes = match.hands.map((cards, seat) => seat === turn ? 0 : cards.length)
  const maxSize = Math.max(...sizes)
  const eligibleSize = Math.max(...sizes.map((size, seat) => match.passed.includes(seat) ? 0 : size))
  const endangered = sizes.some(size => size > 0 && size <= 3)
  const memo = new Map<number, boolean>()

  function canFinishFromLead(mask: number, reversed: boolean): boolean {
    if (!mask) return true
    const key = mask * 2 + Number(reversed)
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    const result = plan.plays.some(({ play, mask: part }) => {
      if ((mask & part) !== part) return false
      if (mask === part) return true
      const nextOrder = reversed !== play.revolution
      return (play.cuts || !canBeat(play, nextOrder, maxSize)) && canFinishFromLead(mask ^ part, nextOrder)
    })
    memo.set(key, result)
    return result
  }

  let best: Play | undefined
  let bestScore = field ? 0 : -Infinity
  const initialCost = plan.cost(plan.full, reversed)
  for (const play of options) {
    const size = play.cards.length
    const rest = plan.full ^ plan.maskOf(play.cards)
    const nextOrder = reversed !== play.revolution
    const control = play.cuts || !canBeat(play, nextOrder, eligibleSize)
    if (control && hand.length - size <= 7 && canFinishFromLead(rest, nextOrder)) return move(play)

    const jokers = play.cards.filter(card => card.suit === null).length
    const rankPower = power(play.value, reversed)
    let score = initialCost - plan.cost(rest, nextOrder) + (size - 1) * 2.4 - rankPower * 0.55
    score -= jokers * (size === 1 ? 9 : 12)
    if (size === 1 && rankPower === top) score -= 6
    if (size === 1 && play.cuts) score -= 6
    if (field && control) score += endangered ? 13 : 5
    if (field && endangered) score += 7 + rankPower * 0.35
    if (play.revolution) {
      const remaining = hand.filter((_, i) => (rest & (1 << i)) !== 0)
      const strong = remaining.filter(card => power(strength(card), reversed) >= top - 1).length
      const swing = remaining.reduce((sum, card) => sum + power(strength(card), nextOrder) - power(strength(card), reversed), 0)
      score += 1.8 * swing / remaining.length + (strong <= 2 ? 2 : -4)
    }
    if (score > bestScore) {
      best = play
      bestScore = score
    }
  }
  return best ? move(best) : { kind: 'pass' }
}

export function chooseExchangeCards(hand: readonly Card[], count: number): readonly Card[] {
  const plan = handPlan(hand, false)
  const priority = (card: Card): number => {
    const rank = strength(card)
    return rank === eight ? 24 : card.suit === null ? 36 : rank === 0 ? 4 : rank - 1
  }
  let best: Card[] = []
  let bestCost = Infinity
  function consider(given: Card[]): void {
    const cost = plan.cost(plan.full ^ plan.maskOf(given), false) * 0.65 + given.reduce((sum, card) => sum + priority(card), 0)
    if (cost < bestCost) {
      bestCost = cost
      best = given
    }
  }
  for (let first = 0; first < hand.length; first++) {
    if (count === 1) consider([hand[first]])
    else for (let second = first + 1; second < hand.length; second++) {
      consider([hand[first], hand[second]])
    }
  }
  return best
}
