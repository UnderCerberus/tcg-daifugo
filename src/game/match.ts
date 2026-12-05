import { RANKS, deal, exchange, type Card, type CardExchange, type Rank, type Suit } from './cards'
import { isSpade3Return, resolvePlay, suitLockAfter, type Play } from './rules'

export { chooseCpuMove } from './cpu'

export const PLAYER_NAMES = ['あなた', 'CPU 1', 'CPU 2', 'CPU 3'] as const
export const TITLES = ['大富豪', '富豪', '平民', '貧民', '大貧民'] as const
export const FOUR_PLAYER_TITLES = [TITLES[0], TITLES[1], TITLES[3], TITLES[4]] as const

export type PendingChoice =
  | { kind: 'queenBomber'; player: number; count: number }
  | { kind: 'tenDiscard'; player: number; max: number }
export type ResolvedEffect =
  | { kind: 'queenBomber'; player: number; ranks: readonly Rank[]; discardedCounts: readonly number[] }
  | { kind: 'tenDiscard'; player: number; discardedCounts: readonly number[] }
  | { kind: 'spade3Return'; player: number }

export type Match = {
  round: number
  hands: readonly (readonly Card[])[]
  played: readonly Card[]
  exchanges: readonly (CardExchange | null)[]
  turn: number
  field: { player: number; play: Play } | null
  lockedSuits: readonly Suit[] | null
  passed: readonly number[]
  reversed: boolean
  finish: readonly number[]
  previousFinish: readonly number[]
  pendingChoice: PendingChoice | null
  lastEffect: ResolvedEffect | null
  last: { player: number; kind: 'play' | 'pass'; play?: Play; cleared: boolean } | null
}
export type Move =
  | { kind: 'play'; ids: readonly Card['id'][] }
  | { kind: 'pass' }
  | { kind: 'queenBomber'; ranks: readonly Rank[] }
  | { kind: 'tenDiscard'; ids: readonly Card['id'][] }

function newRound(hands: Card[][], round: number, turn: number, previousFinish: readonly number[],
  exchanges: Match['exchanges'] = []): Match {
  return { hands, played: [], exchanges, round, turn, previousFinish, field: null, lockedSuits: null,
    passed: [], reversed: false, finish: [], pendingChoice: null, lastEffect: null, last: null }
}

export function startMatch(random = Math.random): Match {
  const hands = deal(random)
  return newRound(hands, 1, hands.findIndex(hand => hand.some(card => card.id === 'D-3')), [])
}

export function nextRound(match: Match, random = Math.random): Match {
  if (match.finish.length !== match.hands.length) return match
  const { hands, exchanges } = exchange(deal(random), match.finish)
  return newRound(hands, match.round + 1, match.finish[3], match.finish, exchanges)
}

function nextActive(match: Match, after: number, excluded: readonly number[] = []): number {
  for (let offset = 1; offset <= match.hands.length; offset++) {
    const player = (after + offset) % match.hands.length
    if (match.hands[player].length && !excluded.includes(player)) return player
  }
  return -1
}

function finishSeats(match: Match, hands: Match['hands'], from: number): readonly number[] {
  const finish = [...match.finish]
  for (let offset = 0; offset < hands.length; offset++) {
    const seat = (from + offset) % hands.length
    if (!hands[seat].length && !finish.includes(seat)) finish.push(seat)
  }
  if (finish.length === hands.length - 1) finish.push(hands.findIndex((_, seat) => !finish.includes(seat)))
  return finish
}

function advanceAfterPlay(match: Match, player: number): Match {
  const follower = match.field ? nextActive(match, player, [...match.passed, player]) : -1
  const cleared = follower === -1
  return {
    ...match,
    field: cleared ? null : match.field,
    lockedSuits: cleared ? null : match.lockedSuits,
    passed: cleared ? [] : match.passed,
    turn: match.finish.length === match.hands.length ? -1 :
      cleared ? (match.hands[player].length ? player : nextActive(match, player)) : follower,
    last: { ...match.last!, cleared },
  }
}

function tenChoice(play: Play, player: number): PendingChoice | null {
  const max = play.cards.filter(card => card.rank === '10').length
  return max ? { kind: 'tenDiscard', player, max } : null
}

function resolveChoice(match: Match, choice: PendingChoice, move: Move): Match {
  const { player } = choice
  let hands: Match['hands']
  let nextChoice: PendingChoice | null = null
  let effect: ResolvedEffect
  if (choice.kind === 'queenBomber' && move.kind === 'queenBomber') {
    const ranks = new Set(move.ranks)
    if (move.ranks.length !== choice.count || ranks.size !== choice.count ||
        !move.ranks.every(rank => RANKS.includes(rank))) return match
    hands = match.hands.map(hand => hand.filter(card => card.rank === 'JOKER' || !ranks.has(card.rank)))
    nextChoice = tenChoice(match.last!.play!, player)
    effect = { kind: 'queenBomber', player, ranks: [...move.ranks],
      discardedCounts: hands.map((hand, i) => match.hands[i].length - hand.length) }
  } else if (choice.kind === 'tenDiscard' && move.kind === 'tenDiscard') {
    const ids = new Set(move.ids)
    if (ids.size !== move.ids.length || ids.size > choice.max ||
        !move.ids.every(id => match.hands[player].some(card => card.id === id))) return match
    hands = match.hands.map((hand, i) => i === player ? hand.filter(card => !ids.has(card.id)) : hand)
    effect = { kind: 'tenDiscard', player, discardedCounts: hands.map((_, i) => i === player ? ids.size : 0) }
  } else {
    return match
  }
  const finish = finishSeats(match, hands, player)
  const updated = { ...match, hands, finish, lastEffect: effect,
    pendingChoice: hands[player].length && finish.length < hands.length ? nextChoice : null }
  return updated.pendingChoice ? updated : advanceAfterPlay(updated, player)
}

export function takeTurn(match: Match, player: number, move: Move): Match {
  if (match.turn !== player || match.finish.length === match.hands.length) return match
  if (match.pendingChoice) return resolveChoice(match, match.pendingChoice, move)
  const { field, lockedSuits, passed, reversed, hands } = match
  if (move.kind === 'pass') {
    if (!field) return match
    const nowPassed = [...passed, player]
    const next = nextActive(match, player, [...nowPassed, field.player])
    const cleared = next === -1
    return {
      ...match,
      field: cleared ? null : field,
      lockedSuits: cleared ? null : lockedSuits,
      passed: cleared ? [] : nowPassed,
      turn: cleared ? nextActive(match, field.player - 1 + hands.length) : next,
      lastEffect: null,
      last: { player, kind: 'pass', cleared },
    }
  }
  if (move.kind !== 'play') return match
  const cards = hands[player].filter(card => move.ids.includes(card.id))
  if (cards.length !== move.ids.length) return match
  const play = resolvePlay(cards, field?.play ?? null, reversed, lockedSuits)
  if (!play) return match
  const returned = isSpade3Return(cards, field?.play ?? null)
  const cleared = play.cuts || returned
  const updatedHands = hands.map((hand, i) => i === player ? hand.filter(card => !cards.includes(card)) : hand)
  const count = play.cards.filter(card => card.rank === 'Q').length
  const pendingChoice: PendingChoice | null = updatedHands[player].length ?
    count ? { kind: 'queenBomber', player, count } : tenChoice(play, player) : null
  const updated: Match = {
    ...match, hands: updatedHands, played: [...match.played, ...cards], finish: finishSeats(match, updatedHands, player),
    reversed: reversed !== play.revolution,
    field: cleared ? null : { player, play },
    lockedSuits: cleared ? null : suitLockAfter(field?.play ?? null, play, lockedSuits),
    passed: cleared ? [] : passed,
    last: { player, kind: 'play', play, cleared },
    pendingChoice,
    lastEffect: returned ? { kind: 'spade3Return', player } : null,
  }
  return pendingChoice ? updated : advanceAfterPlay(updated, player)
}
