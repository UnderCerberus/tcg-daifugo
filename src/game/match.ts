import { BOMBER_RANKS, deal, exchange, type BomberRank, type Card, type CardExchange, type Suit } from './cards'
import { DEFAULT_RULES, readRuleSettings, type RuleSettings } from './ruleSettings'
import { isFoulFinish, isSpade3Return, resolvePlay, suitLockAfter, type Play } from './rules'

export { chooseCpuMove } from './cpu'

export const PLAYER_NAMES = ['あなた', 'CPU 1', 'CPU 2', 'CPU 3'] as const
export const TITLES = ['大富豪', '富豪', '平民', '貧民', '大貧民'] as const
export const FOUR_PLAYER_TITLES = [TITLES[0], TITLES[1], TITLES[3], TITLES[4]] as const

export type PendingChoice =
  | { kind: 'queenBomber'; player: number; count: number }
  | { kind: 'tenDiscard'; player: number; max: number }
export type ResolvedEffect =
  | { kind: 'queenBomber'; player: number; ranks: readonly BomberRank[]; discardedCounts: readonly number[] }
  | { kind: 'tenDiscard'; player: number; discardedCounts: readonly number[] }
  | { kind: 'spade3Return'; player: number }
export type RankPenalty = { kind: 'foulFinish' | 'miyakoOchi'; player: number }

export type Match = {
  rules: RuleSettings
  round: number
  hands: readonly (readonly Card[])[]
  played: readonly Card[]
  bombedRanks: readonly BomberRank[]
  exchanges: readonly (CardExchange | null)[]
  turn: number
  field: { player: number; play: Play } | null
  lockedSuits: readonly Suit[] | null
  passed: readonly number[]
  reversed: boolean
  revolutionActive: boolean
  elevenBack: boolean
  finish: readonly number[]
  penalties: readonly RankPenalty[]
  previousFinish: readonly number[]
  pendingChoice: PendingChoice | null
  lastEffect: ResolvedEffect | null
  last: { player: number; kind: 'play' | 'pass'; play?: Play; cleared: boolean } | null
}
export type Move =
  | { kind: 'play'; ids: readonly Card['id'][] }
  | { kind: 'pass' }
  | { kind: 'queenBomber'; ranks: readonly BomberRank[] }
  | { kind: 'tenDiscard'; ids: readonly Card['id'][] }

function newRound(rules: RuleSettings, hands: Card[][], round: number, turn: number, previousFinish: readonly number[],
  exchanges: Match['exchanges'] = []): Match {
  return { rules, hands, played: [], bombedRanks: [], exchanges, round, turn, previousFinish, field: null, lockedSuits: null,
    passed: [], reversed: false, revolutionActive: false, elevenBack: false, finish: [], penalties: [],
    pendingChoice: null, lastEffect: null, last: null }
}

export function startMatch(random = Math.random, rules: RuleSettings = DEFAULT_RULES): Match {
  const hands = deal(random)
  return newRound(readRuleSettings(rules), hands, 1, hands.findIndex(hand => hand.some(card => card.id === 'D-3')), [])
}

export function nextRound(match: Match, random = Math.random): Match {
  if (match.finish.length !== match.hands.length) return match
  const dealt = deal(random)
  const { hands, exchanges } = match.rules.cardExchange ? exchange(dealt, match.finish) : { hands: dealt, exchanges: [] }
  return newRound(match.rules, hands, match.round + 1, match.finish[3], match.finish, exchanges)
}

function nextActive(match: Match, after: number, excluded: readonly number[] = []): number {
  for (let offset = 1; offset <= match.hands.length; offset++) {
    const player = (after + offset) % match.hands.length
    if (match.hands[player].length && !excluded.includes(player) &&
        !match.penalties.some(penalty => penalty.player === player)) return player
  }
  return -1
}

function finishSeats(match: Match, hands: Match['hands'], from: number, foul = false): Pick<Match, 'finish' | 'penalties'> {
  const finish = [...match.finish]
  const penalties = [...match.penalties]
  const formerWinner = match.previousFinish[0]
  const placed = (seat: number) => finish.includes(seat) || penalties.some(penalty => penalty.player === seat)
  if (foul) penalties.push({ kind: 'foulFinish', player: from })
  for (let offset = 0; offset < hands.length; offset++) {
    const seat = (from + offset) % hands.length
    if (hands[seat].length || placed(seat)) continue
    finish.push(seat)
    if (match.rules.miyakoOchi && finish.length === 1 && formerWinner !== undefined && !placed(formerWinner)) {
      penalties.push({ kind: 'miyakoOchi', player: formerWinner })
    }
  }
  if (finish.length + penalties.length >= hands.length - 1) {
    const lastActive = hands.findIndex((_, seat) => !placed(seat))
    if (lastActive !== -1) finish.push(lastActive)
    finish.push(...penalties.filter(({ kind }) => kind === 'miyakoOchi').map(({ player }) => player),
      ...penalties.filter(({ kind }) => kind === 'foulFinish').reverse().map(({ player }) => player))
  }
  return { finish, penalties }
}

function advanceAfterPlay(match: Match, player: number): Match {
  const follower = match.field ? nextActive(match, player, [...match.passed, player]) : -1
  const cleared = follower === -1
  return {
    ...match,
    field: cleared ? null : match.field,
    lockedSuits: cleared ? null : match.lockedSuits,
    elevenBack: !cleared && match.elevenBack,
    reversed: cleared ? match.revolutionActive : match.reversed,
    passed: cleared ? [] : match.passed,
    turn: match.finish.length === match.hands.length ? -1 :
      cleared ? nextActive(match, player - 1 + match.hands.length) : follower,
    last: { ...match.last!, cleared },
  }
}

function tenChoice(play: Play, player: number, rules: RuleSettings): PendingChoice | null {
  if (!rules.tenDiscard) return null
  const max = play.cards.filter(card => card.rank === '10').length
  return max ? { kind: 'tenDiscard', player, max } : null
}

function resolveChoice(match: Match, choice: PendingChoice, move: Move): Match {
  const { player } = choice
  let hands: Match['hands']
  let bombedRanks = match.bombedRanks
  let nextChoice: PendingChoice | null = null
  let effect: ResolvedEffect
  if (choice.kind === 'queenBomber' && move.kind === 'queenBomber') {
    const ranks = new Set(move.ranks)
    if (move.ranks.length !== choice.count || ranks.size !== choice.count ||
        !move.ranks.every(rank => BOMBER_RANKS.includes(rank))) return match
    hands = match.hands.map((hand, seat) => match.penalties.some(penalty => penalty.player === seat) ? hand :
      hand.filter(card => !ranks.has(card.rank)))
    bombedRanks = [...new Set([...bombedRanks, ...ranks])]
    nextChoice = tenChoice(match.last!.play!, player, match.rules)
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
  const standings = finishSeats(match, hands, player)
  const updated = { ...match, hands, bombedRanks, ...standings, lastEffect: effect,
    pendingChoice: hands[player].length && standings.finish.length < hands.length &&
      !standings.penalties.some(penalty => penalty.player === player) ? nextChoice : null }
  return updated.pendingChoice ? updated : advanceAfterPlay(updated, player)
}

export function takeTurn(match: Match, player: number, move: Move): Match {
  if (match.turn !== player || match.finish.length === match.hands.length) return match
  if (match.pendingChoice) return resolveChoice(match, match.pendingChoice, move)
  const { field, lockedSuits, passed, reversed, hands, rules } = match
  if (move.kind === 'pass') {
    if (!field) return match
    const nowPassed = [...passed, player]
    const next = nextActive(match, player, [...nowPassed, field.player])
    const cleared = next === -1
    return {
      ...match,
      field: cleared ? null : field,
      lockedSuits: cleared ? null : lockedSuits,
      elevenBack: !cleared && match.elevenBack,
      reversed: cleared ? match.revolutionActive : reversed,
      passed: cleared ? [] : nowPassed,
      turn: cleared ? nextActive(match, field.player - 1 + hands.length) : next,
      lastEffect: null,
      last: { player, kind: 'pass', cleared },
    }
  }
  if (move.kind !== 'play') return match
  const cards = hands[player].filter(card => move.ids.includes(card.id))
  if (cards.length !== move.ids.length) return match
  const play = resolvePlay(cards, field?.play ?? null, reversed, lockedSuits, rules)
  if (!play) return match
  const returned = isSpade3Return(cards, field?.play ?? null, rules)
  const cleared = play.cuts || returned
  const updatedHands = hands.map((hand, i) => i === player ? hand.filter(card => !cards.includes(card)) : hand)
  const count = rules.queenBomber ? play.cards.filter(card => card.rank === 'Q').length : 0
  const revolutionActive = match.revolutionActive !== play.revolution
  const elevenBack = !cleared && (match.elevenBack || play.elevenBack)
  const pendingChoice: PendingChoice | null = updatedHands[player].length ?
    count ? { kind: 'queenBomber', player, count } : tenChoice(play, player, rules) : null
  const updated: Match = {
    ...match, hands: updatedHands, played: [...match.played, ...cards],
    ...finishSeats(match, updatedHands, player, !updatedHands[player].length && isFoulFinish(play, reversed, rules)),
    revolutionActive, elevenBack, reversed: revolutionActive !== elevenBack,
    field: cleared ? null : { player, play },
    lockedSuits: cleared ? null : suitLockAfter(field?.play ?? null, play, lockedSuits, rules),
    passed: cleared ? [] : passed,
    last: { player, kind: 'play', play, cleared },
    pendingChoice,
    lastEffect: returned ? { kind: 'spade3Return', player } : null,
  }
  return pendingChoice ? updated : advanceAfterPlay(updated, player)
}
