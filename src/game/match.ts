import { deal, exchange, type Card, type CardExchange } from './cards'
import { legalPlays, resolvePlay, type Play } from './rules'

export const PLAYER_NAMES = ['あなた', 'CPU 1', 'CPU 2', 'CPU 3'] as const
export const TITLES = ['大富豪', '富豪', '平民', '貧民', '大貧民'] as const
export const FOUR_PLAYER_TITLES = [TITLES[0], TITLES[1], TITLES[3], TITLES[4]] as const

export type Match = {
  round: number
  hands: readonly (readonly Card[])[]
  exchanges: readonly (CardExchange | null)[]
  turn: number
  field: { player: number; play: Play } | null
  passed: readonly number[]
  reversed: boolean
  finish: readonly number[]
  previousFinish: readonly number[]
  last: { player: number; kind: 'play' | 'pass'; play?: Play; cleared: boolean } | null
}
export type Move = { kind: 'play'; ids: readonly Card['id'][] } | { kind: 'pass' }

function newRound(hands: Card[][], round: number, turn: number, previousFinish: readonly number[],
  exchanges: Match['exchanges'] = []): Match {
  return { hands, exchanges, round, turn, previousFinish, field: null, passed: [], reversed: false, finish: [], last: null }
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

export function takeTurn(match: Match, player: number, move: Move): Match {
  if (match.turn !== player || match.finish.length === match.hands.length) return match
  const { field, passed, reversed, hands, finish } = match
  if (move.kind === 'pass') {
    if (!field) return match
    const nowPassed = [...passed, player]
    const next = nextActive(match, player, [...nowPassed, field.player])
    const cleared = next === -1
    return {
      ...match,
      field: cleared ? null : field,
      passed: cleared ? [] : nowPassed,
      turn: cleared ? nextActive(match, field.player - 1 + hands.length) : next,
      last: { player, kind: 'pass', cleared },
    }
  }
  const cards = hands[player].filter(card => move.ids.includes(card.id))
  if (cards.length !== move.ids.length) return match
  const play = resolvePlay(cards, field?.play ?? null, reversed)
  if (!play) return match
  const updatedHands = hands.map((hand, i) => i === player ? hand.filter(card => !cards.includes(card)) : hand)
  const updatedFinish = updatedHands[player].length ? [...finish] : [...finish, player]
  if (updatedFinish.length === hands.length - 1) {
    updatedFinish.push(updatedHands.findIndex((hand, i) => hand.length > 0 && !updatedFinish.includes(i)))
  }
  const updated = {
    ...match, hands: updatedHands, finish: updatedFinish, reversed: reversed !== play.revolution,
  }
  const follower = nextActive(updated, player, [...passed, player])
  const cleared = play.cuts || follower === -1
  return {
    ...updated,
    field: cleared ? null : { player, play },
    passed: cleared ? [] : passed,
    turn: updatedFinish.length === hands.length ? -1 :
      cleared ? (updatedHands[player].length ? player : nextActive(updated, player)) : follower,
    last: { player, kind: 'play', play, cleared },
  }
}

export function chooseCpuMove(match: Match): Move {
  const hand = match.hands[match.turn]
  const options = legalPlays(hand, match.field?.play ?? null, match.reversed)
  function score(play: Play): number {
    if (play.cards.length === hand.length) return 1000
    const jokers = play.cards.filter(card => card.suit === null).length
    const power = match.reversed && !jokers ? 12 - play.value : play.value
    return play.cards.length * 20 - power - jokers * 15 + (play.cuts ? 5 : 0)
  }
  const best = options.sort((a, b) => score(b) - score(a))[0]
  return best ? { kind: 'play', ids: best.cards.map(card => card.id) } : { kind: 'pass' }
}
