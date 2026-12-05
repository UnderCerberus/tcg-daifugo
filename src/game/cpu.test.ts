import { describe, expect, it } from 'vitest'
import { DECK, exchange, type Card } from './cards'
import { chooseCpuMove } from './cpu'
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

const withFouls = (match: Match): Match => ({ ...match, rules: { ...match.rules, foulFinish: true } })

describe('CPU strategy', () => {
  it('does not foul to finish a reply, but still plays a mandatory lead', () => {
    expect(chooseCpuMove(withFouls(position(cards('S-2'), cards('S-K'))))).toEqual({ kind: 'pass' })
    expect(chooseCpuMove(withFouls(position(cards('S-2'))))).toEqual({ kind: 'play', ids: ['S-2'] })
  })

  it('uses reversed strength during 11 back without fouling on its strongest rank', () => {
    const match = position(cards('H-3', 'C-4', 'S-K'), cards('D-J'))
    expect(chooseCpuMove({ ...withFouls(match), reversed: true, elevenBack: true })).toEqual({ kind: 'play', ids: ['C-4'] })
  })

  it('keeps spade three against unseen jokers and uses it to beat a locked joker', () => {
    const hand = cards('S-3', 'C-4', 'H-A')
    expect(chooseCpuMove(position(hand))).toEqual({ kind: 'play', ids: ['C-4'] })
    const joker = position(hand, cards('JOKER-1'))
    expect(chooseCpuMove({ ...joker, lockedSuits: ['H'] })).toEqual({ kind: 'play', ids: ['S-3'] })
  })

  it('uses a bomber rank to go out before considering unseen opposing ranks', () => {
    const match = position(cards('D-5', 'H-5'))
    expect(chooseCpuMove({ ...match, pendingChoice: { kind: 'queenBomber', player: 0, count: 1 } }))
      .toEqual({ kind: 'queenBomber', ranks: ['5'] })
  })

  it('prioritizes the CPU going out even when an opponent cannot hold any of its required ranks', () => {
    let match = position(cards('S-Q', 'H-Q', 'D-5', 'H-5', 'S-7'), [], [7, 7, 7],
      cards('S-5', 'C-5', 'H-7', 'D-7', 'C-7'))
    match = takeTurn(match, 0, { kind: 'play', ids: ['S-Q', 'H-Q'] })
    const choice = chooseCpuMove(match)
    expect(choice).toEqual({ kind: 'queenBomber', ranks: expect.arrayContaining(['5', '7']) })
    expect(takeTurn(match, 0, choice).finish).toEqual([0])
  })

  it('prefers a live bomber target that cannot empty a short opposing hand by itself', () => {
    const match = position(cards('S-Q', 'JOKER-1', 'S-4'), [], [2, 7, 7], cards('S-A', 'H-A', 'D-A', 'JOKER-2'))
    const pending = takeTurn(match, 0, { kind: 'play', ids: ['S-Q'] })
    expect(chooseCpuMove(pending)).toEqual({ kind: 'queenBomber', ranks: ['A'] })
  })

  it('avoids a combination of bomber ranks that together could empty an opposing hand', () => {
    const match = position(cards('S-Q', 'H-Q', 'JOKER-1', 'S-4', 'H-5'), [], [6, 7, 7],
      cards('S-K', 'H-K', 'D-K', 'JOKER-2'))
    const pending = takeTurn(match, 0, { kind: 'play', ids: ['S-Q', 'H-Q'] })
    expect(chooseCpuMove(pending)).toEqual({ kind: 'queenBomber', ranks: ['K', '2'] })
  })

  it('skips ranks already bombed or fully played when resolving another bomber', () => {
    const hand = cards('S-Q', 'H-Q', 'C-6', 'JOKER-2')
    let match = position(hand, [], [7, 7, 7], cards('S-A', 'H-A', 'D-A', 'C-A', 'JOKER-1'))
    match = takeTurn(match, 0, { kind: 'play', ids: ['S-Q'] })
    match = takeTurn(match, 0, { kind: 'queenBomber', ranks: ['2'] })
    expect(match.bombedRanks).toEqual(['2'])
    for (let i = 0; i < 3; i++) match = takeTurn(match, match.turn, { kind: 'pass' })
    match = takeTurn(match, 0, { kind: 'play', ids: ['H-Q'] })
    expect(chooseCpuMove(match)).toEqual({ kind: 'queenBomber', ranks: ['K'] })
  })

  it('targets unseen jokers but prefers other live targets when it holds a joker', () => {
    const hand = cards('C-Q', 'C-6', 'C-7')
    const played = DECK.filter(card => card.suit !== null && card.suit !== 'C')
    const lead = (held: Card[]) => takeTurn(position(held, [], [4, 4, 4], played), 0,
      { kind: 'play', ids: ['C-Q'] })
    const pending = lead(hand)
    expect(chooseCpuMove(pending)).toEqual({ kind: 'queenBomber', ranks: ['JOKER'] })
    expect(chooseCpuMove(lead([...hand, ...cards('JOKER-1')]))).toEqual({ kind: 'queenBomber', ranks: ['2'] })
    expect(chooseCpuMove({ ...pending, bombedRanks: ['JOKER'] })).toEqual({ kind: 'queenBomber', ranks: ['2'] })
  })

  it('names its own jokers when it can finish immediately', () => {
    const pending = takeTurn(position(cards('S-Q', 'JOKER-1', 'JOKER-2')), 0, { kind: 'play', ids: ['S-Q'] })
    const choice = chooseCpuMove(pending)
    expect(choice).toEqual({ kind: 'queenBomber', ranks: ['JOKER'] })
    expect(takeTurn(pending, 0, choice).finish).toEqual([0])
  })

  it('uses 10 discard to remove a weak isolated card instead of a combo or control card', () => {
    const match = position(cards('D-4', 'D-5', 'D-6', 'C-5', 'H-2', 'S-3'))
    expect(chooseCpuMove({ ...match, pendingChoice: { kind: 'tenDiscard', player: 0, max: 1 } }))
      .toEqual({ kind: 'tenDiscard', ids: ['C-5'] })
  })

  it('uses only as many 10 discards as improve the remaining hand, unless it can go out', () => {
    const straight = cards('D-4', 'D-5', 'D-6')
    const discard = (hand: Card[], max: number) =>
      chooseCpuMove({ ...position(hand), pendingChoice: { kind: 'tenDiscard', player: 0, max } })
    expect(discard(straight, 1)).toEqual({ kind: 'tenDiscard', ids: [] })
    expect(discard([...straight, ...cards('C-7')], 2)).toEqual({ kind: 'tenDiscard', ids: ['C-7'] })
    expect(discard(straight, 3)).toEqual({ kind: 'tenDiscard', ids: ['D-4', 'D-5', 'D-6'] })
  })

  it.each(['H-2', 'JOKER-1', 'S-8'] as const)(
    'discards %s rather than keeping an illegal final play',
    id => {
      const match = position(cards('S-10', 'D-4', id))
      const pending = takeTurn(withFouls(match), 0, { kind: 'play', ids: ['S-10'] })
      expect(chooseCpuMove(pending)).toEqual({ kind: 'tenDiscard', ids: [id] })
    },
  )

  it('uses the persistent revolution order to plan a legal finish after 11 back clears', () => {
    const match = position(cards('S-10', 'D-3', 'H-2'), cards('C-9'), [7, 7, 7], cards('C-J'))
    const pending = takeTurn({ ...withFouls(match), revolutionActive: true, elevenBack: true }, 0,
      { kind: 'play', ids: ['S-10'] })
    expect(chooseCpuMove(pending)).toEqual({ kind: 'tenDiscard', ids: ['D-3'] })
  })

  it('passes when a suit lock forbids all replies', () => {
    const match = position(cards('H-5', 'C-A'), cards('S-4'))
    expect(chooseCpuMove({ ...match, lockedSuits: ['S'] })).toEqual({ kind: 'pass' })
  })

  it('uses a matching suit to prevent replies when all stronger cards of that suit have been played', () => {
    const match = position(cards('H-5', 'S-6', 'C-A'), cards('S-4'), [5, 5, 5],
      cards('S-7', 'S-8', 'S-9', 'S-10', 'S-J', 'S-Q', 'S-K', 'S-A', 'S-2', 'JOKER-1', 'JOKER-2'))
    expect(chooseCpuMove(match)).toEqual({ kind: 'play', ids: ['S-6'] })
  })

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

  it('requires the upper ranks to give their weakest cards even if it breaks a set', () => {
    const hands = [
      cards('S-3', 'H-3', 'D-3', 'C-7'), cards('S-4', 'H-4', 'D-6'),
      cards('C-2', 'H-7'), cards('JOKER-1', 'S-A', 'C-9'),
    ]
    const { exchanges } = exchange(hands, [0, 1, 2, 3])
    expect(exchanges[0]?.given).toEqual(cards('D-3', 'H-3'))
    expect(exchanges[1]?.given).toEqual(cards('H-4'))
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
