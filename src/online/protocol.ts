import { BOMBER_RANKS, DECK, type BomberRank, type Card, type CardExchange } from '../game/cards'
import { takeTurn, type Match, type Move } from '../game/match'
import type { RuleSettings } from '../game/ruleSettings'

export const ROOM_CODE = /^[0-9a-f]{12}$/
export const ROOM_SIZE = 4
export const NICKNAME_LIMIT = 20
export const peerId = (code: string): string => `tcg-daifugo-v4-${code}`

export type Seat = { name: string; cpu: boolean }

export type BattleView = Pick<Match, 'rules' | 'round' | 'turn' | 'field' | 'lockedSuits' | 'passed' | 'reversed' |
  'finish' | 'penalties' | 'previousFinish' | 'last' | 'pendingChoice' | 'lastEffect' | 'revolutionActive' | 'elevenBack'> & {
  you: number
  hand: readonly Card[]
  exchange: CardExchange | null
  counts: readonly number[]
  seats: readonly Seat[]
}

export type RoomView =
  | { kind: 'lobby'; you: number; seats: readonly Seat[]; rules: RuleSettings }
  | { kind: 'battle'; battle: BattleView }

export type GuestMessage = { type: 'join'; name: string } | { type: 'move'; revision: number; move: Move }
export type HostMessage =
  | { type: 'state'; revision: number; view: RoomView; notice: string }
  | { type: 'closed'; reason: string; retryable?: boolean }

const ids = new Set<string>(DECK.map(card => card.id))
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const validId = (value: unknown): value is Card['id'] => typeof value === 'string' && ids.has(value)
const validRank = (value: unknown): value is BomberRank => BOMBER_RANKS.some(rank => rank === value)

export const nickname = (value: string): string => value.trim().slice(0, NICKNAME_LIMIT)

export function parseGuestMessage(value: unknown): GuestMessage | null {
  if (!record(value)) return null
  if (value.type === 'join' && typeof value.name === 'string') {
    const name = nickname(value.name)
    return name ? { type: 'join', name } : null
  }
  const { revision, move } = value
  if (value.type !== 'move' || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || !record(move)) return null
  if (move.kind === 'pass') return { type: 'move', revision, move: { kind: 'pass' } }
  if (move.kind === 'queenBomber' && Array.isArray(move.ranks) && move.ranks.length >= 1 && move.ranks.length <= 4 &&
      move.ranks.every(validRank) && new Set(move.ranks).size === move.ranks.length) {
    return { type: 'move', revision, move: { kind: 'queenBomber', ranks: move.ranks } }
  }
  if (move.kind === 'tenDiscard' && Array.isArray(move.ids) && move.ids.length <= 4 &&
      move.ids.every(validId) && new Set(move.ids).size === move.ids.length) {
    return { type: 'move', revision, move: { kind: 'tenDiscard', ids: move.ids } }
  }
  if (move.kind !== 'play' || !Array.isArray(move.ids) || !move.ids.length || move.ids.length > 14 ||
      !move.ids.every(validId) || new Set(move.ids).size !== move.ids.length) return null
  return { type: 'move', revision, move: { kind: 'play', ids: move.ids } }
}

export function battleView(match: Match, you: number, seats: readonly Seat[]): BattleView {
  return {
    you, seats, rules: match.rules, hand: match.hands[you], counts: match.hands.map(hand => hand.length),
    round: match.round, turn: match.turn, field: match.field, passed: match.passed, reversed: match.reversed,
    lockedSuits: match.lockedSuits, pendingChoice: match.pendingChoice, lastEffect: match.lastEffect,
    revolutionActive: match.revolutionActive, elevenBack: match.elevenBack, penalties: match.penalties,
    finish: match.finish, previousFinish: match.previousFinish, last: match.last, exchange: match.exchanges[you] ?? null,
  }
}

export function applyGuestMove(match: Match, seat: number, revision: number, message: GuestMessage): Match {
  return message.type === 'move' && message.revision === revision ? takeTurn(match, seat, message.move) : match
}
