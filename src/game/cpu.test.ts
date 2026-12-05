import { describe, expect, it } from 'vitest'
import { DECK, type Card } from './cards'
import { chooseCpuMove, chooseExchangeCards } from './cpu'
import { startMatch, takeTurn, type Match } from './match'
import { legalPlays, resolvePlay } from './rules'

function cards(...ids: Card['id'][]): Card[] {
  return ids.map(id => DECK.find(card => card.id === id)!)
}

function position(hand: Card[], board: Card[] = [], sizes = [7, 7, 7], played: Card[] = []): Match {
  const seen = new Set([...hand, ...board, ...played])
  const unknown = DECK.filter(card => !seen.has(card))
  return {
    ...startMatch(() => 0.5),
    hands: [hand, ...sizes.map(size => unknown.splice(0, size))],
    played: [...board, ...played],
    field: board.length ? { player: 1, play: resolvePlay(board, null, false)! } : null,
    turn: 0,
  }
}

describe('CPU strategy', () => {
  it('passes on a non-urgent reply that would break a pair or waste a joker', () => {
    const match = position(cards('S-4', 'H-4', 'D-K', 'C-K', 'JOKER-1'), cards('C-9'))
    expect(legalPlays(match.hands[0], match.field!.play, false)).not.toHaveLength(0)
    expect(chooseCpuMove(match)).toEqual({ kind: 'pass' })
  })

  it('does not hold back when the player controlling the field is nearly out', () => {
    const match = position(cards('S-4', 'H-4', 'D-K', 'C-K', 'JOKER-1'), cards('C-9'), [1, 7, 7])
    expect(chooseCpuMove(match)).toMatchObject({ kind: 'play' })
  })

  it('leads with a weak sequence rather than spending a strong single', () => {
    const match = position(cards('D-4', 'D-5', 'D-6', 'H-Q', 'C-J', 'S-2', 'JOKER-1', 'H-2', 'C-3'))
    expect(chooseCpuMove(match)).toEqual({ kind: 'play', ids: ['D-4', 'D-5', 'D-6'] })
  })

  it('uses an eight cut to regain the lead and then finishes', () => {
    const match = position(cards('S-7', 'H-7', 'S-8'), cards('C-5'))
    const cut = chooseCpuMove(match)
    expect(cut).toEqual({ kind: 'play', ids: ['S-8'] })
    const after = takeTurn(match, 0, cut)
    expect(after.turn).toBe(0)
    expect(after.field).toBeNull()
    const won = takeTurn(after, 0, chooseCpuMove(after))
    expect(won.finish[0]).toBe(0)
    expect(won.played).toEqual(cards('C-5', 'S-8', 'S-7', 'H-7'))
  })

  it('counts the previously played top cards to recognize a guaranteed lead', () => {
    const hand = cards('S-A', 'S-3', 'H-3', 'JOKER-1')
    const field = cards('C-K')
    const counted = cards('S-2', 'H-2', 'D-2', 'C-2', 'JOKER-2')
    expect(chooseCpuMove(position(hand, field, [7, 7, 7], counted))).toEqual({ kind: 'play', ids: ['S-A'] })
  })

  it('uses revolution to make a remaining weak hand stronger', () => {
    const match = position(cards('S-5', 'H-5', 'D-5', 'C-5', 'S-3', 'H-4', 'D-6', 'C-7'))
    const after = takeTurn(match, 0, chooseCpuMove(match))
    expect(after.reversed).toBe(true)
  })

  it('returns weak isolated cards in exchanges without sacrificing pairs, eights or jokers', () => {
    const hand = cards('S-3', 'H-3', 'D-6', 'C-7', 'S-8', 'C-A', 'JOKER-1')
    expect(chooseExchangeCards(hand, 1)).toEqual(cards('D-6'))
    expect(chooseExchangeCards(hand, 2)).toEqual(cards('D-6', 'C-7'))
    expect(chooseExchangeCards(cards('S-3', 'D-4', 'C-9'), 2)).toEqual(cards('S-3', 'D-4'))
  })

  it('generates the same legal choices as exhaustive subsets in both rank orders', () => {
    const hand = cards('S-3', 'S-4', 'S-5', 'S-6', 'H-3', 'D-3', 'C-3', 'H-5', 'D-5',
      'JOKER-1', 'JOKER-2', 'S-7', 'S-8', 'S-Q')
    const fields = [null, resolvePlay(cards('C-4', 'H-4'), null, false), resolvePlay(cards('D-3', 'D-4', 'D-5'), null, false)]
    for (const reversed of [false, true]) {
      for (const field of fields) {
        const expected = []
        for (let mask = 1; mask < (1 << hand.length); mask++) {
          const play = resolvePlay(hand.filter((_, i) => (mask & (1 << i)) !== 0), field, reversed)
          if (play) expected.push(play)
        }
        expect(legalPlays(hand, field, reversed)).toEqual(expected)
      }
    }
  })
})
