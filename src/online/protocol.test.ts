import { describe, expect, it } from 'vitest'
import { startMatch, takeTurn } from '../game/match'
import { applyGuestMove, battleView, parseGuestMessage } from './protocol'

describe('online battle protocol', () => {
  it('serializes only the recipient\'s hand and public information', () => {
    const fresh = startMatch(() => 0.5)
    const match = takeTurn(fresh, fresh.turn, { kind: 'play', ids: ['D-3'] })
    const seats = ['Host', 'Guest', 'CPU 2', 'CPU 3'].map((name, i) => ({ name, cpu: i > 1 }))
    expect(match).not.toBe(fresh)
    for (const [you, ownHand] of match.hands.entries()) {
      const view = battleView(match, you, seats)
      const wire = JSON.stringify(view)
      expect(view).not.toHaveProperty('hands')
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
