import { describe, expect, it } from 'vitest'
import { DECK, deal, exchange, type Card } from './cards'
import { chooseCpuMove, nextRound, startMatch, takeTurn, type Match } from './match'
import { resolvePlay } from './rules'

function cards(...ids: Card['id'][]): Card[] {
  return ids.map(id => DECK.find(card => card.id === id)!)
}

function table(...hands: Card[][]): Match {
  return { ...startMatch(), hands, turn: 0 }
}

const play = (match: Match, ...ids: Card['id'][]) => takeTurn(match, match.turn, { kind: 'play', ids })
const pass = (match: Match) => takeTurn(match, match.turn, { kind: 'pass' })

describe('Daifugo rules', () => {
  it('locks consecutive matching singles, ignores intervening passes, and clears the lock with the field', () => {
    let match = table(cards('S-3', 'H-10'), cards('S-4', 'H-A'), cards('H-5', 'C-9'), cards('C-6', 'C-10'))
    match = pass(play(match, 'S-3'))
    expect(match.lockedSuits).toBeNull()
    match = play(match, 'C-6')
    expect(match.lockedSuits).toBeNull()
    match = play(match, 'H-10')
    expect(match.lockedSuits).toBeNull()

    match = table(cards('S-3', 'H-10'), cards('C-4', 'C-9'), cards('S-4', 'H-A'), cards('H-5', 'C-10'))
    match = play(pass(play(match, 'S-3')), 'S-4')
    expect(match.lockedSuits).toEqual(['S'])
    expect(play(match, 'H-5')).toBe(match)
    match = pass(match)
    expect(match.lockedSuits).toEqual(['S'])
    match = pass(match)
    expect(match.field).toBeNull()
    expect(match.lockedSuits).toBeNull()
    expect(play(match, 'H-A').last?.kind).toBe('play')
  })

  it('locks matching suit sets, lets jokers fill missing suits, and clears on an eight cut', () => {
    let match = table(cards('S-3', 'H-3', 'D-10'), cards('H-4', 'JOKER-1', 'C-10'),
      cards('S-5', 'D-5', 'S-8', 'H-8', 'H-10'), cards('S-7', 'JOKER-2', 'S-10'))
    match = play(play(match, 'S-3', 'H-3'), 'H-4', 'JOKER-1')
    expect(match.lockedSuits).toEqual(['S', 'H'])
    expect(play(match, 'S-5', 'D-5')).toBe(match)
    match = play(pass(match), 'S-7', 'JOKER-2')
    expect(match.lockedSuits).toEqual(['S', 'H'])
    match = pass(pass(match))
    expect(match.lockedSuits).toBeNull()

    match = table(cards('S-4', 'H-10'), cards('S-5', 'H-A'), cards('S-8', 'C-9'), cards('C-6', 'C-10'))
    match = play(play(play(match, 'S-4'), 'S-5'), 'S-8')
    expect(match.last?.play?.cuts).toBe(true)
    expect(match.field).toBeNull()
    expect(match.lockedSuits).toBeNull()
  })

  it('locks sequences by their common suit and rejects a stronger off-suit sequence', () => {
    let match = table(cards('S-3', 'S-4', 'S-5', 'C-3'), cards('S-6', 'S-7', 'S-8', 'S-9', 'S-10', 'S-J', 'C-4'),
      cards('H-Q', 'H-K', 'H-A', 'S-Q', 'S-K', 'JOKER-1', 'C-5'), cards('C-6'))
    match = play(play(match, 'S-3', 'S-4', 'S-5'), 'S-9', 'S-10', 'S-J')
    expect(match.lockedSuits).toEqual(['S'])
    expect(play(match, 'H-Q', 'H-K', 'H-A')).toBe(match)
    expect(play(match, 'S-Q', 'S-K', 'JOKER-1').last?.kind).toBe('play')
  })

  it('does not lock a pair if its jokers leave the matching suits ambiguous', () => {
    const match = table(cards('S-3', 'JOKER-1', 'H-10'), cards('S-4', 'JOKER-2', 'H-J'), cards('C-5'), cards('C-6'))
    expect(play(play(match, 'S-3', 'JOKER-1'), 'S-4', 'JOKER-2').lockedSuits).toBeNull()
  })

  it('deals every card once to four players', () => {
    const hands = deal(() => 0.5)
    expect(hands.map(hand => hand.length)).toEqual([14, 14, 13, 13])
    expect(new Set(hands.flat().map(card => card.id)).size).toBe(54)
  })

  it('requires matching shape and size and strictly stronger ranks', () => {
    const pair = resolvePlay(cards('S-4', 'H-4'), null, false)
    expect(pair?.kind).toBe('group')
    expect(resolvePlay(cards('S-5'), pair, false)).toBeNull()
    expect(resolvePlay(cards('C-4', 'D-4'), pair, false)).toBeNull()
    expect(resolvePlay(cards('S-5', 'H-3'), pair, false)).toBeNull()
    expect(resolvePlay(cards('S-5', 'H-5'), pair, false)?.kind).toBe('group')
    expect(resolvePlay(cards('S-K', 'H-K', 'D-K'), null, false)?.cards).toHaveLength(3)
    expect(resolvePlay(cards('S-5', 'S-5'), null, false)).toBeNull()
  })

  it('supports same-suit consecutive cards and joker substitutions', () => {
    const sequence = resolvePlay(cards('C-4', 'C-5', 'C-6'), null, false)
    expect(sequence?.kind).toBe('sequence')
    expect(resolvePlay(cards('C-4', 'D-5', 'C-6'), null, false)).toBeNull()
    expect(resolvePlay(cards('C-6', 'C-8', 'JOKER-1'), sequence, false)?.cuts).toBe(true)
    expect(resolvePlay(cards('C-4', 'C-5', 'JOKER-2'), sequence, true)?.value).toBe(0)
    expect(resolvePlay(cards('C-9', 'JOKER-2'), null, false)?.value).toBe(6)
    const two = resolvePlay(cards('S-2'), null, false)
    expect(resolvePlay(cards('JOKER-1'), two, false)?.value).toBe(13)
    expect(resolvePlay(cards('JOKER-1'), two, true)?.value).toBe(13)
  })

  it('reverses rank order on four of a kind and restores it on another', () => {
    const opening = table(
      cards('S-5', 'H-5', 'C-5', 'JOKER-1', 'S-6'),
      cards('S-4', 'H-4', 'C-4', 'D-4', 'S-3'),
      cards('C-3'), cards('D-3'),
    )
    const reversed = play(opening, 'S-5', 'H-5', 'C-5', 'JOKER-1')
    expect(reversed.reversed).toBe(true)
    expect(play(reversed, 'S-4', 'H-4', 'C-4', 'D-4').reversed).toBe(false)
    expect(play(opening, 'D-K')).toBe(opening)
    expect(pass(opening)).toBe(opening)
  })

  it('clears on an eight, leading with the player or the next active seat if they finish', () => {
    const opening = table(cards('S-8', 'H-5'), cards('S-4'), cards('C-3'), cards('D-3'))
    const cut = play(opening, 'S-8')
    expect(cut.field).toBeNull()
    expect(cut.turn).toBe(0)
    expect(cut.last?.play?.cuts).toBe(true)
    const finishCut = play(table(cards('S-8'), cards('S-4'), cards('C-3'), cards('D-3')), 'S-8')
    expect(finishCut.turn).toBe(1)
    expect(finishCut.finish).toEqual([0])
  })

  it('clears after all eligible players pass, including if the last player has gone out', () => {
    const opening = table(cards('S-3', 'S-6'), cards('S-4'), cards('C-3'), cards('D-3'))
    const led = play(opening, 'S-3')
    const cleared = pass(pass(pass(led)))
    expect([cleared.field, cleared.passed, cleared.turn]).toEqual([null, [], 0])
    const finished = play(led, 'S-4')
    const clearedAfterFinish = pass(pass(pass(finished)))
    expect([clearedAfterFinish.field, clearedAfterFinish.turn]).toEqual([null, 2])
  })

  it('exchanges the top two and top one from the lower ranks without changing hand sizes', () => {
    const hands = [
      cards('S-9', 'S-3', 'S-4'), cards('S-K', 'C-5'),
      cards('H-7', 'H-2'), cards('D-6', 'D-A', 'JOKER-2'),
    ]
    expect(exchange(hands, [0, 1, 2, 3]).hands.map(hand => hand.map(card => card.id))).toEqual([
      ['S-9', 'D-A', 'JOKER-2'], ['S-K', 'H-2'], ['C-5', 'H-7'], ['S-3', 'S-4', 'D-6'],
    ])
    expect(hands[0].map(card => card.id)).toEqual(['S-9', 'S-3', 'S-4'])
  })

  it('finishes complete CPU rounds and resets the field, revolution and passes after exchange', () => {
    const random = () => 0.5
    let match = startMatch(random)
    expect(match.hands[match.turn].some(card => card.id === 'D-3')).toBe(true)
    for (let turns = 0; match.turn !== -1 && turns < 300; turns++) {
      const next = takeTurn(match, match.turn, chooseCpuMove(match))
      expect(next).not.toBe(match)
      match = next
    }
    expect([...match.finish].sort()).toEqual([0, 1, 2, 3])
    const renewed = nextRound(match, random)
    expect(renewed).toMatchObject({ round: 2, turn: match.finish[3], previousFinish: match.finish,
      finish: [], passed: [], field: null, reversed: false })
    expect(renewed.lockedSuits).toBeNull()
    expect(renewed.hands).toEqual(exchange(deal(random), match.finish).hands)
  })
})
