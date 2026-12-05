import { BOMBER_RANKS, DECK, RANKS, SUITS, strength, type BomberRank, type Card, type Suit } from './cards'
import type { Match, Move } from './match'
import type { RuleSettings } from './ruleSettings'
import { isFoulFinish, isSingleJoker, isSpade3Return, legalPlays, suitLockAfter, type Play } from './rules'

const eight = RANKS.indexOf('8')
const top = RANKS.length - 1
const power = (value: number, reversed: boolean): number => reversed && value <= top ? top - value : value

function hasUnseenJoker(hand: readonly Card[], match: Match): boolean {
  if (match.bombedRanks.includes('JOKER')) return false
  const known = new Set([...hand, ...match.played].filter(card => card.suit === null).map(card => card.id))
  return known.size < 2
}

function chooseEffect(match: Match, choice: NonNullable<Match['pendingChoice']>): Move {
  const hand = match.hands[choice.player]
  const keepSpade3 = match.rules.spade3Return && hasUnseenJoker(hand, match)
  if (choice.kind === 'queenBomber') {
    const { count } = choice
    const known = new Set([...hand, ...match.played].map(card => card.id))
    const own = new Set(hand.map(card => card.rank))
    const goesOut = own.size <= count
    const smallestOpponent = Math.min(...match.hands.flatMap((cards, seat) =>
      seat !== choice.player && cards.length && !match.penalties.some(penalty => penalty.player === seat) ?
        [cards.length] : []))
    const targets = BOMBER_RANKS.map((rank, i) => {
      const held = hand.filter(card => card.rank === rank).length
      const unseen = match.bombedRanks.includes(rank) ? 0 :
        DECK.filter(card => card.rank === rank && !known.has(card.id)).length
      const weight = 1 + power(i, match.reversed) / 12
      const counter = keepSpade3 && rank === '3' && hand.some(card => card.id === 'S-3')
      return { rank, held, unseen,
        score: (unseen - held * 1.5) * weight - (counter ? 5 : 0) }
    })
    let bestRanks: BomberRank[] = []
    let bestLive = -1
    let bestRisk = Infinity
    let bestScore = -Infinity
    const ranks: typeof bestRanks = []
    function select(start: number, live: number, unseen: number, score: number): void {
      if (ranks.length === count) {
        const risk = !goesOut && unseen >= smallestOpponent ? unseen : 0
        if (live > bestLive || (live === bestLive && (risk < bestRisk ||
            (risk === bestRisk && score > bestScore)))) {
          bestRanks = [...ranks]
          bestLive = live
          bestRisk = risk
          bestScore = score
        }
        return
      }
      for (let i = start; i < targets.length; i++) {
        const target = targets[i]
        if (goesOut && target.held) continue
        ranks.push(target.rank)
        select(i + 1, live + Number(target.unseen > 0), unseen + target.unseen, score + target.score)
        ranks.pop()
      }
    }
    if (goesOut) ranks.push(...own)
    select(0, 0, 0, 0)
    return { kind: 'queenBomber', ranks: bestRanks }
  }

  const count = Math.min(hand.length, choice.max)
  if (count === hand.length) return { kind: 'tenDiscard', ids: hand.map(card => card.id) }
  const plan = handPlan(hand, match.reversed, match.rules)
  const legalFinishes = new Set(plan.plays.flatMap(({ play, mask }) =>
    isFoulFinish(play, match.revolutionActive, match.rules) ? [] : [mask]))
  let bestMask = 0
  let bestCost = Infinity
  let bestFinishes = false
  function choose(start: number, remaining: number, mask: number, lostPower: number): void {
    if (!remaining) {
      const rest = plan.full ^ mask
      const finishes = legalFinishes.has(rest)
      const cost = plan.cost(rest, match.reversed) + lostPower
      if ((finishes && !bestFinishes) || (finishes === bestFinishes && cost < bestCost)) {
        bestCost = cost
        bestMask = mask
        bestFinishes = finishes
      }
      return
    }
    for (let i = start; i <= hand.length - remaining; i++) {
      const rank = strength(hand[i])
      const control = hand[i].rank === 'JOKER' ? 16 :
        match.rules.eightCut && rank === eight ? 10 : keepSpade3 && hand[i].id === 'S-3' ? 8 : 0
      choose(i + 1, remaining - 1, mask | (1 << i), lostPower + power(rank, match.reversed) + control)
    }
  }
  for (let discarded = 0; discarded <= count; discarded++) choose(0, discarded, 0, 0)
  return { kind: 'tenDiscard', ids: hand.filter((_, i) => (bestMask & (1 << i)) !== 0).map(card => card.id) }
}

function handPlan(hand: readonly Card[], reversed: boolean, rules: RuleSettings) {
  const bits = new Map(hand.map((card, i) => [card.id, 1 << i]))
  const maskOf = (cards: readonly Card[]) => cards.reduce((mask, card) => mask | bits.get(card.id)!, 0)
  const plays = legalPlays(hand, null, reversed, null, rules).map(play => ({ play, mask: maskOf(play.cards) }))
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

function possibleReplies(hand: readonly Card[], match: Match) {
  const { played, bombedRanks, rules } = match
  const known = new Set([...hand, ...played].map(card => card.id))
  const ranks = RANKS.map(() => 0)
  const rows = SUITS.map(() => RANKS.map(() => false))
  let jokers = 0
  for (const card of DECK) {
    if (known.has(card.id) || bombedRanks.includes(card.rank)) continue
    if (card.suit === null) jokers++
    else {
      const rank = strength(card)
      ranks[rank]++
      rows[SUITS.indexOf(card.suit)][rank] = true
    }
  }

  // Unseen cards are pooled across opponents, so this can only overestimate their replies.
  return function canBeat(play: Play, reversed: boolean, maxSize: number, lockedSuits: readonly Suit[] | null = null): boolean {
    const size = play.cards.length
    if (size > maxSize) return false
    if (isSingleJoker(play)) return rules.spade3Return && !bombedRanks.includes('3') && !known.has('S-3')
    const stronger = (rank: number) => power(rank, reversed) > power(play.value, reversed)
    if (play.kind === 'group') {
      return (jokers >= size && stronger(RANKS.length)) ||
        ranks.some((total, rank) => {
          if (!stronger(rank) || total + jokers < size) return false
          const count = lockedSuits ? lockedSuits.filter(suit => rows[SUITS.indexOf(suit)][rank]).length : total
          return count > 0 && count + jokers >= size
        })
    }
    return rows.some((row, i) => (!lockedSuits || lockedSuits.includes(SUITS[i])) && row.some((_, rank) => {
      if (rank + size > row.length || !stronger(rank)) return false
      let natural = 0
      for (let i = rank; i < rank + size; i++) natural += Number(row[i])
      return natural > 0 && natural + jokers >= size
    }))
  }
}

export function chooseCpuMove(match: Match): Move {
  if (match.pendingChoice) return chooseEffect(match, match.pendingChoice)
  const { turn, reversed, revolutionActive, elevenBack, field, lockedSuits, rules } = match
  const hand = match.hands[turn] ?? []
  const options = legalPlays(hand, field?.play ?? null, reversed, lockedSuits, rules)
  const move = (play: Play): Move => ({ kind: 'play', ids: play.cards.map(card => card.id) })
  const finish = options.find(play => play.cards.length === hand.length && !isFoulFinish(play, reversed, rules))
  if (finish) return move(finish)
  if (!options.length) return { kind: 'pass' }

  const plan = handPlan(hand, reversed, rules)
  const canBeat = possibleReplies(hand, match)
  const sizes = match.hands.map((cards, seat) =>
    seat === turn || match.penalties.some(penalty => penalty.player === seat) ? 0 : cards.length)
  const maxSize = Math.max(...sizes)
  const eligibleSize = Math.max(...sizes.map((size, seat) => match.passed.includes(seat) ? 0 : size))
  const endangered = sizes.some(size => size > 0 && size <= 3)
  const keepSpade3 = rules.spade3Return && hasUnseenJoker(hand, match)
  const memo = new Map<number, boolean>()

  function canFinishFromLead(mask: number, reversed: boolean): boolean {
    if (!mask) return true
    const key = mask * 2 + Number(reversed)
    const cached = memo.get(key)
    if (cached !== undefined) return cached
    const result = plan.plays.some(({ play, mask: part }) => {
      if ((mask & part) !== part) return false
      if (mask === part) return !isFoulFinish(play, reversed, rules)
      const nextOrder = reversed !== play.revolution
      return (play.cuts || !canBeat(play, nextOrder !== play.elevenBack, maxSize)) && canFinishFromLead(mask ^ part, nextOrder)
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
    const nextLeadOrder = revolutionActive !== play.revolution
    const nextOrder = nextLeadOrder !== (elevenBack || play.elevenBack)
    const nextLock = suitLockAfter(field?.play ?? null, play, lockedSuits, rules)
    const returned = isSpade3Return(play.cards, field?.play ?? null, rules)
    const control = play.cuts || returned || !canBeat(play, nextOrder, eligibleSize, nextLock)
    if (!rest) {
      if (!field && !best) best = play
      continue
    }
    if (control && hand.length - size <= 7 && canFinishFromLead(rest, nextLeadOrder)) return move(play)

    const jokers = play.cards.filter(card => card.suit === null).length
    const rankPower = power(play.value, reversed)
    let score = initialCost - plan.cost(rest, nextOrder) + (size - 1) * 2.4 - rankPower * 0.55
    score -= jokers * (size === 1 ? 9 : 12)
    if (size === 1 && rankPower === top) score -= 6
    if (size === 1 && play.cuts) score -= 6
    if (hand.length - size === 1 &&
        plan.plays.some(({ play: remaining, mask }) => mask === rest && isFoulFinish(remaining, nextLeadOrder, rules))) score -= 18
    if (returned) score += 10
    else if (keepSpade3 && play.cards.some(card => card.id === 'S-3')) score -= 5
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
