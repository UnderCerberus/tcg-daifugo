import { describe, expect, it } from 'vitest'
import { DECK, deal } from '../game/cards'
import { chooseCpuMove, nextRound, startMatch, takeTurn } from '../game/match'
import { applyGuestMove, battleView, parseGuestMessage } from './protocol'

describe('online battle protocol', () => {
  it('shares back state and rank penalties without revealing a demoted player’s retained hand', () => {
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    const initial = {
      ...startMatch(() => 0.5), previousFinish: [0, 1, 2, 3], turn: 1,
      hands: [['S-5', 'H-Q'], ['D-J'], ['D-9'], ['S-6']].map(ids => DECK.filter(card => ids.includes(card.id))),
    }
    const played = applyGuestMove(initial, 1, 1, { type: 'move', revision: 1, move: { kind: 'play', ids: ['D-J'] } })
    const view = battleView(played, 2, seats)
    expect(view).toMatchObject({ revolutionActive: false, elevenBack: true, reversed: true,
      penalties: [{ kind: 'miyakoOchi', player: 0 }] })
    expect(JSON.stringify(view)).not.toMatch(/S-5|H-Q/)
  })

  it('accepts only legal, current-revision special choices and publishes counts without discarded IDs', () => {
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    const initial = {
      ...startMatch(() => 0.5),
      turn: 1,
      hands: [['S-3'], ['S-10', 'H-A', 'JOKER-2'], ['H-5'], ['S-6']].map(ids => DECK.filter(card => ids.includes(card.id))),
    }
    const pending = takeTurn(initial, 1, { kind: 'play', ids: ['S-10'] })
    const discard = parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'tenDiscard', ids: ['H-A'] } })!
    expect(battleView(pending, 0, seats).pendingChoice).toEqual({ kind: 'tenDiscard', player: 1, max: 1 })
    expect(applyGuestMove(pending, 1, 3, discard)).toBe(pending)
    const after = applyGuestMove(pending, 1, 2, discard)
    expect(battleView(after, 0, seats).lastEffect).toEqual({ kind: 'tenDiscard', player: 1, discardedCounts: [0, 1, 0, 0] })
    expect(JSON.stringify(battleView(after, 0, seats))).not.toMatch(/H-A|JOKER-2/)
    expect(parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'tenDiscard', ids: [] } }))
      .toEqual({ type: 'move', revision: 2, move: { kind: 'tenDiscard', ids: [] } })
    expect(parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'queenBomber', ranks: ['A', 'A'] } })).toBeNull()
    expect(parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'queenBomber', ranks: ['JOKER-1'] } })).toBeNull()
    expect(parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'queenBomber', ranks: ['A', '2'] } }))
      .toEqual({ type: 'move', revision: 2, move: { kind: 'queenBomber', ranks: ['A', '2'] } })
  })

  it('accepts a guest naming Joker once, discards both jokers, and does not publish their IDs', () => {
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    const initial = {
      ...startMatch(() => 0.5), turn: 1,
      hands: [['JOKER-1', 'S-3'], ['S-Q', 'H-Q', 'D-6'], ['JOKER-2', 'D-A'], ['S-6', 'C-4']]
        .map(ids => DECK.filter(card => ids.includes(card.id))),
    }
    const pending = takeTurn(initial, 1, { kind: 'play', ids: ['S-Q', 'H-Q'] })
    const choice = (ranks: string[]) => parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'queenBomber', ranks } })
    expect(choice(['JOKER', 'JOKER'])).toBeNull()
    expect(applyGuestMove(pending, 1, 2, choice(['JOKER'])!)).toBe(pending)
    const after = applyGuestMove(pending, 1, 2, choice(['JOKER', '6'])!)
    const view = battleView(after, 3, seats)
    expect(view.lastEffect).toEqual({ kind: 'queenBomber', player: 1, ranks: ['JOKER', '6'], discardedCounts: [1, 1, 1, 1] })
    expect(after.bombedRanks).toEqual(['JOKER', '6'])
    expect(after.finish).toEqual([1])
    expect(JSON.stringify(view)).not.toMatch(/JOKER-[12]/)
  })

  it('publishes and enforces a three-card 10 discard after a guest plays two tens and a joker', () => {
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    const initial = {
      ...startMatch(() => 0.5), turn: 1,
      hands: [['S-3'], ['D-10', 'H-10', 'JOKER-1', 'C-3', 'C-5', 'C-6', 'C-7'], ['D-A'], ['S-6']]
        .map(ids => DECK.filter(card => ids.includes(card.id))),
    }
    const pending = applyGuestMove(initial, 1, 1,
      { type: 'move', revision: 1, move: { kind: 'play', ids: ['D-10', 'H-10', 'JOKER-1'] } })
    expect(battleView(pending, 1, seats).pendingChoice).toEqual({ kind: 'tenDiscard', player: 1, max: 3 })
    const discard = (ids: string[]) => parseGuestMessage({ type: 'move', revision: 2, move: { kind: 'tenDiscard', ids } })!
    expect(applyGuestMove(pending, 1, 2, discard(['C-3', 'C-5', 'C-6', 'C-7']))).toBe(pending)
    const after = applyGuestMove(pending, 1, 2, discard(['C-3', 'C-5', 'C-6']))
    expect(battleView(after, 0, seats).lastEffect)
      .toEqual({ kind: 'tenDiscard', player: 1, discardedCounts: [0, 3, 0, 0] })
  })

  it('publishes the same suit lock to every viewer and rejects off-suit guest plays', () => {
    const seats = ['Host', 'Guest 1', 'Guest 2', 'CPU'].map((name, i) => ({ name, cpu: i === 3 }))
    const initial = {
      ...startMatch(() => 0.5),
      turn: 0,
      hands: [['S-3', 'H-10'], ['S-4', 'H-J'], ['H-5'], ['S-6']].map(ids => DECK.filter(card => ids.includes(card.id))),
    }
    const lead = takeTurn(initial, 0, { kind: 'play', ids: ['S-3'] })
    const locked = applyGuestMove(lead, 1, 1, { type: 'move', revision: 1, move: { kind: 'play', ids: ['S-4'] } })
    expect(battleView(lead, 2, seats).lockedSuits).toBeNull()
    for (const you of [0, 1, 2, 3]) expect(battleView(locked, you, seats).lockedSuits).toEqual(['S'])
    expect(JSON.stringify(battleView(locked, 2, seats))).not.toContain('S-6')
    expect(applyGuestMove(locked, 2, 2, { type: 'move', revision: 2, move: { kind: 'play', ids: ['H-5'] } })).toBe(locked)
  })

  it('serializes only the recipient\'s hand and public information', () => {
    const fresh = startMatch(() => 0.5)
    const match = takeTurn(fresh, fresh.turn, { kind: 'play', ids: ['D-3'] })
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    expect(match).not.toBe(fresh)
    for (const [you, ownHand] of match.hands.entries()) {
      const view = battleView(match, you, seats)
      const wire = JSON.stringify(view)
      expect(view).not.toHaveProperty('hands')
      expect(view.exchange).toBeNull()
      expect(view.hand).toEqual(ownHand)
      expect(view.counts).toEqual(match.hands.map(hand => hand.length))
      expect(view.field?.play.cards.map(card => card.id)).toEqual(['D-3'])
      for (const [seat, hand] of match.hands.entries()) {
        if (seat !== you) {
          for (const card of hand) expect(wire).not.toContain(`"id":"${card.id}"`)
        }
      }
    }
  })

  it('serializes only the receiving seat’s exchange', () => {
    const random = () => 0.5
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    const before = deal(random)
    const match = nextRound({ ...startMatch(random), finish: [2, 0, 3, 1], turn: -1 }, random)
    const expected = [
      { partner: 3, given: before[0].slice(0, 1), received: before[3].slice(-1) },
      { partner: 2, given: before[1].slice(-2), received: before[2].slice(0, 2) },
      { partner: 1, given: before[2].slice(0, 2), received: before[1].slice(-2) },
      { partner: 0, given: before[3].slice(-1), received: before[0].slice(0, 1) },
    ]
    for (const [you, ownExchange] of expected.entries()) {
      const view = battleView(match, you, seats)
      const wire = JSON.stringify(view)
      expect(view.exchange).toEqual(ownExchange)
      expect(view).not.toHaveProperty('exchanges')
      for (const [seat, other] of expected.entries()) {
        if (seat === you || seat === ownExchange.partner) continue
        for (const card of [...other.given, ...other.received]) expect(wire).not.toContain(`"id":"${card.id}"`)
      }
    }
  })

  it('keeps the exchange after the CPU opens the round and replaces it at the next deal', () => {
    const random = () => 0.5
    const seats = ['You', 'CPU 1', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 0 }))
    const match = nextRound({ ...startMatch(random), finish: [0, 1, 2, 3], turn: -1 }, random)
    const before = battleView(match, 0, seats)
    expect(before.exchange?.partner).toBe(3)
    expect(match.turn).toBe(3)
    const moved = takeTurn(match, match.turn, chooseCpuMove(match))
    expect(moved.last?.player).toBe(3)
    expect(battleView(moved, 0, seats).exchange).toEqual(before.exchange)

    const next = nextRound({ ...moved, finish: [3, 1, 0, 2], turn: -1 }, random)
    const after = battleView(next, 0, seats)
    expect(after.round).toBe(3)
    expect(after.exchange?.partner).toBe(1)
    expect(after.exchange?.given).toHaveLength(1)
    expect(after.exchange?.received).toHaveLength(1)
  })

  it('rejects malformed, duplicated, or unknown cards and normalizes join names', () => {
    expect(parseGuestMessage({ type: 'join', name: '  ゲスト  ', seat: 0 })).toEqual({ type: 'join', name: 'ゲスト' })
    expect(parseGuestMessage({ type: 'join', name: ' ' })).toBeNull()
    for (const ids of [null, [], ['S-3', 'S-3'], ['S-99']]) {
      expect(parseGuestMessage({ type: 'move', revision: 1, move: { kind: 'play', ids } })).toBeNull()
    }
    expect(parseGuestMessage({ type: 'move', revision: -1, move: { kind: 'pass' } })).toBeNull()
  })

  it('authenticates the mover by seat and rejects stale requests and other players\' cards', () => {
    const match = startMatch(() => 0.5)
    const afterMover = (match.turn + 1) % 4
    const message = parseGuestMessage({
      type: 'move', revision: 8, seat: match.turn, move: { kind: 'play', ids: ['D-3'] },
    })!
    expect(applyGuestMove(match, afterMover, 8, message)).toBe(match)
    expect(applyGuestMove(match, match.turn, 9, message)).toBe(match)
    const other = match.hands[afterMover][0]
    expect(applyGuestMove(match, match.turn, 8, { type: 'move', revision: 8, move: { kind: 'play', ids: [other.id] } })).toBe(match)
    const accepted = applyGuestMove(match, match.turn, 8, message)
    expect(accepted.field?.play.cards.map(card => card.id)).toEqual(['D-3'])
    expect(accepted.hands[match.turn]).toHaveLength(match.hands[match.turn].length - 1)
  })
})
