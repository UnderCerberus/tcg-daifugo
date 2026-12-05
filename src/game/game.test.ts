import { describe, expect, it } from 'vitest'
import { DECK, deal, exchange, type Card } from './cards'
import { chooseCpuMove, nextRound, startMatch, takeTurn, type Match } from './match'
import { DEFAULT_RULES, RULE_KEYS, readRuleSettings } from './ruleSettings'
import { resolvePlay } from './rules'

function cards(...ids: Card['id'][]): Card[] {
  return ids.map(id => DECK.find(card => card.id === id)!)
}

function table(...hands: Card[][]): Match {
  return { ...startMatch(), hands, turn: 0 }
}

const play = (match: Match, ...ids: Card['id'][]) => takeTurn(match, match.turn, { kind: 'play', ids })
const pass = (match: Match) => takeTurn(match, match.turn, { kind: 'pass' })
const withFouls = (match: Match): Match => ({ ...match, rules: { ...match.rules, foulFinish: true } })

describe('Rule settings', () => {
  it('defaults only forbidden finishes to off and accepts only boolean preferences for known rules', () => {
    expect(RULE_KEYS.filter(key => !DEFAULT_RULES[key])).toEqual(['foulFinish'])
    expect(readRuleSettings({ eightCut: false, queenBomber: 0, foulFinish: true, unknown: true }))
      .toEqual({ ...DEFAULT_RULES, eightCut: false, foulFinish: true })
    expect(readRuleSettings(null)).toEqual(DEFAULT_RULES)
  })

  it('does not lock suits when shibari is off', () => {
    const initial = table(cards('H-5', 'D-A'), cards('H-6', 'D-K'), cards('C-7'), cards('C-4'))
    const after = play(play({ ...initial, rules: { ...initial.rules, shibari: false } }, 'H-5'), 'H-6')
    expect(after.lockedSuits).toBeNull()
    expect(play(after, 'C-7').finish).toEqual([2])
  })

  it('does not cut the field when 8-cut is off', () => {
    const initial = table(cards('S-8', 'D-A'), cards('H-6'), cards('C-7'), cards('C-4'))
    expect(play({ ...initial, rules: { ...initial.rules, eightCut: false } }, 'S-8'))
      .toMatchObject({ turn: 1, field: { play: { cuts: false } } })
  })

  it('switches group and sequence revolutions independently without banning either play', () => {
    const groups = table(cards('S-5', 'H-5', 'D-5', 'C-5', 'D-A'), cards('H-6'), cards('C-7'), cards('C-4'))
    const stairs = table(cards('S-3', 'S-4', 'S-5', 'S-6', 'D-A'), cards('H-6'), cards('C-7'), cards('C-4'))
    const noGroups = { ...DEFAULT_RULES, revolution: false }
    const noStairs = { ...DEFAULT_RULES, sequenceRevolution: false }
    for (const [match, ids, off, on] of [
      [groups, ['S-5', 'H-5', 'D-5', 'C-5'], noGroups, noStairs],
      [stairs, ['S-3', 'S-4', 'S-5', 'S-6'], noStairs, noGroups],
    ] as const) {
      expect(play({ ...match, rules: off }, ...ids)).toMatchObject({ revolutionActive: false, field: { play: { revolution: false } } })
      expect(play({ ...match, rules: on }, ...ids)).toMatchObject({ revolutionActive: true, field: { play: { revolution: true } } })
    }
  })

  it('does not reverse the field when 11-back is off', () => {
    const initial = table(cards('S-J', 'D-A'), cards('H-K'), cards('C-7'), cards('C-4'))
    const jack = play({ ...initial, rules: { ...initial.rules, elevenBack: false } }, 'S-J')
    expect(jack).toMatchObject({ reversed: false, elevenBack: false, field: { play: { elevenBack: false } } })
    expect(play(jack, 'H-K').finish).toEqual([1])
  })

  it('rejects the spade-three counter for both the engine and CPU when off', () => {
    const initial = table(cards('JOKER-1', 'D-A'), cards('S-3'), cards('C-7'), cards('C-4'))
    const joker = play({ ...initial, rules: { ...initial.rules, spade3Return: false } }, 'JOKER-1')
    expect(play(joker, 'S-3')).toBe(joker)
    expect(chooseCpuMove(joker)).toEqual({ kind: 'pass' })
  })

  it('skips disabled special choices without blocking the other effect on the same play', () => {
    const initial = table(cards('S-10', 'S-J', 'S-Q', 'D-A'), cards('H-6'), cards('C-7'), cards('C-4'))
    const straight = (rules: Match['rules']) => play({ ...initial, rules }, 'S-10', 'S-J', 'S-Q')
    const noBomber = straight({ ...DEFAULT_RULES, queenBomber: false })
    expect(noBomber.pendingChoice).toEqual({ kind: 'tenDiscard', player: 0, max: 1 })
    expect(takeTurn(noBomber, 0, { kind: 'queenBomber', ranks: ['K'] })).toBe(noBomber)
    const noDiscard = straight({ ...DEFAULT_RULES, tenDiscard: false })
    expect(noDiscard.pendingChoice).toEqual({ kind: 'queenBomber', player: 0, count: 1 })
    const bombed = takeTurn(noDiscard, 0, { kind: 'queenBomber', ranks: ['K'] })
    expect(bombed).toMatchObject({ pendingChoice: null, turn: 1 })
    expect(straight({ ...DEFAULT_RULES, queenBomber: false, tenDiscard: false })).toMatchObject({ pendingChoice: null, turn: 1 })
  })

  it('does not penalize the former winner when miyako ochi is off', () => {
    const initial = table(cards('S-5'), cards('H-6'), cards('C-7'), cards('C-4'))
    const finish = play({ ...initial, previousFinish: [1, 0, 2, 3], rules: { ...DEFAULT_RULES, miyakoOchi: false } }, 'S-5')
    expect(finish).toMatchObject({ penalties: [], finish: [0], turn: 1 })
  })

  it('allows a normal finish with a 2 by default in both the engine and CPU', () => {
    const initial = table(cards('S-K', 'D-A'), cards('H-2'), cards('C-7'), cards('C-4'))
    const king = play(initial, 'S-K')
    const out = { kind: 'play', ids: ['H-2'] } as const
    expect(chooseCpuMove(king)).toEqual(out)
    expect(takeTurn(king, 1, out)).toMatchObject({ finish: [1], penalties: [] })
  })

  it('skips exchange but retains settings, prior standings, and the next starting seat', () => {
    const rules = { ...DEFAULT_RULES, cardExchange: false }
    const match = startMatch(() => 0.5, rules)
    const finish = [2, 0, 3, 1]
    const dealt = nextRound({ ...match, finish }, () => 0.5)
    expect(dealt).toMatchObject({ exchanges: [], previousFinish: finish, turn: 1, rules })
    expect(dealt.hands).toEqual(deal(() => 0.5))
  })
})

describe('Daifugo rules', () => {
  it('discards jokers from active seats but leaves penalized hands untouched', () => {
    const initial = table(cards('S-Q', 'JOKER-1', 'S-5'), cards('JOKER-2'), cards('S-6', 'C-7'), cards('D-8'))
    const pending = play({ ...initial, penalties: [{ kind: 'miyakoOchi', player: 1 }] }, 'S-Q')
    const after = takeTurn(pending, 0, { kind: 'queenBomber', ranks: ['JOKER'] })
    expect(after.bombedRanks).toEqual(['JOKER'])
    expect(after.hands).toEqual([cards('S-5'), cards('JOKER-2'), cards('S-6', 'C-7'), cards('D-8')])
    expect(after.lastEffect).toEqual({ kind: 'queenBomber', player: 0, ranks: ['JOKER'], discardedCounts: [1, 0, 0, 0] })
  })

  it('eliminates the former winner after the first legal finish and ranks fouls below miyako ochi', () => {
    const initial = table(cards('H-6', 'H-7'), cards('H-8'), cards('C-4'), cards('C-K', 'S-A'))
    const nextRound = { ...withFouls(initial), previousFinish: [0, 2, 1, 3] }
    const foul = play(play(nextRound, 'H-6'), 'H-8')
    expect(foul.penalties).toEqual([{ kind: 'foulFinish', player: 1 }])
    expect(foul.turn).toBe(2)
    const placed = play(foul, 'C-4')
    expect(placed.penalties).toEqual([{ kind: 'foulFinish', player: 1 }, { kind: 'miyakoOchi', player: 0 }])
    expect(placed.finish).toEqual([2, 3, 0, 1])
    expect(placed.turn).toBe(-1)
    expect(takeTurn(placed, 0, { kind: 'play', ids: ['H-7'] })).toBe(placed)
  })

  it('lets the former winner defend first and assigns successive fouls from the bottom up', () => {
    const initial = table(cards('S-6'), cards('S-2'), cards('JOKER-1'), cards('H-8'))
    const won = play({ ...withFouls(initial), previousFinish: [0, 1, 2, 3] }, 'S-6')
    expect(won.finish).toEqual([0])
    expect(won.penalties).toEqual([])
    const finished = play(play(won, 'S-2'), 'JOKER-1')
    expect(finished.finish).toEqual([0, 3, 2, 1])
  })

  it('uses effective rank order for foul finishes and clears 11 back after passes', () => {
    const initial = table(cards('S-J', 'C-6'), cards('H-3'), cards('D-9', 'D-Q'), cards('C-K'))
    const backed = play(withFouls(initial), 'S-J')
    expect(backed).toMatchObject({ elevenBack: true, revolutionActive: false, reversed: true })
    const foul = play(backed, 'H-3')
    expect(foul.penalties).toEqual([{ kind: 'foulFinish', player: 1 }])
    expect(play(foul, 'D-Q')).toBe(foul)
    const cleared = pass(pass(pass(foul)))
    expect(cleared).toMatchObject({ field: null, elevenBack: false, reversed: false, turn: 2 })
  })

  it('applies staircase revolution at four cards, reverses it with another staircase, and resets both at the deal', () => {
    const opening = table(cards('S-9', 'S-10', 'S-J', 'S-Q', 'H-4'), cards('H-5'), cards('C-A'), cards('C-K'))
    const both = play(opening, 'S-9', 'S-10', 'S-J', 'S-Q')
    expect(both).toMatchObject({ revolutionActive: true, elevenBack: true, reversed: false })
    const bombed = takeTurn(both, 0, { kind: 'queenBomber', ranks: ['2'] })
    const resolved = takeTurn(bombed, 0, { kind: 'tenDiscard', ids: [] })
    const cleared = pass(pass(pass(resolved)))
    expect(cleared).toMatchObject({ revolutionActive: true, elevenBack: false, reversed: true })
    const stairs = table(cards('S-4', 'S-5', 'S-6', 'S-7', 'H-A'), cards('D-3', 'D-4', 'D-5', 'D-6', 'H-5'), cards('C-A'), cards('C-K'))
    const revolution = play(stairs, 'S-4', 'S-5', 'S-6', 'S-7')
    expect(revolution).toMatchObject({ revolutionActive: true, elevenBack: false, reversed: true })
    const reversedStairs = play(revolution, 'D-3', 'D-4', 'D-5', 'D-6')
    expect(reversedStairs).toMatchObject({ revolutionActive: false, elevenBack: false, reversed: false })
    expect(nextRound({ ...reversedStairs, finish: [0, 1, 2, 3] }, () => 0.5))
      .toMatchObject({ revolutionActive: false, elevenBack: false, reversed: false, penalties: [] })
  })

  it.each([false, true])('clears a locked single joker with only spade three (revolution: %s)', reversed => {
    const initial = table(cards('H-6', 'D-K'), cards('JOKER-1', 'D-8'), cards('S-3', 'D-3', 'S-4'), cards('C-4'))
    const pending = play(play({ ...initial, reversed, revolutionActive: reversed }, 'H-6'), 'JOKER-1')
    expect(pending.lockedSuits).toEqual(['H'])
    expect(play(pending, 'D-3')).toBe(pending)
    expect(play(pending, 'S-3', 'D-3')).toBe(pending)
    const returned = play(pending, 'S-3')
    expect(returned).toMatchObject({ field: null, lockedSuits: null, turn: 2, reversed, passed: [],
      lastEffect: { kind: 'spade3Return', player: 2 } })
    expect(returned.last?.play?.cards).toEqual(cards('S-3'))
    const pair = resolvePlay(cards('JOKER-1', 'JOKER-2'), null, reversed)
    expect(resolvePlay(cards('S-3'), pair, reversed)).toBeNull()
  })

  it('counts a substituted queen in the required distinct ranks and finishes simultaneous outs in seat order', () => {
    const initial = table(cards('S-9', 'C-9'), cards('H-Q', 'S-Q', 'JOKER-1', 'D-9', 'H-9'),
      cards('H-5', 'S-5'), cards('C-J'))
    const led = play({ ...initial, turn: 1 }, 'H-Q', 'S-Q', 'JOKER-1')
    expect(led.pendingChoice).toEqual({ kind: 'queenBomber', player: 1, count: 3 })
    expect(pass(led)).toBe(led)
    expect(takeTurn(led, 2, { kind: 'queenBomber', ranks: ['9', '5', '2'] })).toBe(led)
    expect(takeTurn(led, 1, { kind: 'queenBomber', ranks: ['9', '5'] })).toBe(led)
    expect(takeTurn(led, 1, { kind: 'queenBomber', ranks: ['9', '9', '2'] })).toBe(led)
    const bombed = takeTurn(led, 1, { kind: 'queenBomber', ranks: ['9', '5', '2'] })
    expect(bombed.finish).toEqual([1, 2, 0, 3])
    expect(bombed.turn).toBe(-1)
    expect(bombed.pendingChoice).toBeNull()
    expect(bombed.lastEffect).toEqual({ kind: 'queenBomber', player: 1, ranks: ['9', '5', '2'], discardedCounts: [2, 2, 2, 0] })
  })

  it('preserves the field and suit lock through an optional 10 discard', () => {
    const initial = table(cards('S-9', 'C-7'), cards('S-10', 'H-7', 'D-7'), cards('H-2'), cards('D-Q'))
    const pending = play(play(initial, 'S-9'), 'S-10')
    expect(pending.pendingChoice).toEqual({ kind: 'tenDiscard', player: 1, max: 1 })
    expect(pending.lockedSuits).toEqual(['S'])
    expect(takeTurn(pending, 1, { kind: 'tenDiscard', ids: ['H-7', 'D-7'] })).toBe(pending)
    expect(takeTurn(pending, 1, { kind: 'tenDiscard', ids: ['H-2'] })).toBe(pending)
    const skipped = takeTurn(pending, 1, { kind: 'tenDiscard', ids: [] })
    expect(skipped.hands).toEqual(pending.hands)
    expect(skipped.field).toEqual(pending.field)
    expect(skipped.lockedSuits).toEqual(['S'])
    expect(skipped.turn).toBe(2)
    expect(skipped.lastEffect).toEqual({ kind: 'tenDiscard', player: 1, discardedCounts: [0, 0, 0, 0] })
  })

  it('resolves both effects in order after an eight cut and passes the lead if 10 discard goes out', () => {
    const lead = play(table(cards('S-8', 'S-9', 'S-10', 'S-J', 'S-Q', 'C-7'),
      cards('H-3', 'H-5'), cards('S-3', 'D-5'), cards('D-3', 'C-5')), 'S-8', 'S-9', 'S-10', 'S-J', 'S-Q')
    expect(lead.field).toBeNull()
    expect(lead.last?.cleared).toBe(true)
    const bombed = takeTurn(lead, 0, { kind: 'queenBomber', ranks: ['3'] })
    expect(bombed.lastEffect?.kind).toBe('queenBomber')
    expect(bombed.pendingChoice).toEqual({ kind: 'tenDiscard', player: 0, max: 1 })
    const discarded = takeTurn(bombed, 0, { kind: 'tenDiscard', ids: ['C-7'] })
    expect(discarded.finish).toEqual([0])
    expect(discarded.turn).toBe(1)
    expect(discarded.field).toBeNull()
    expect(discarded.lastEffect).toEqual({ kind: 'tenDiscard', player: 0, discardedCounts: [1, 0, 0, 0] })
  })

  it('counts a substituted ten and lets a CPU discard three cards immediately', () => {
    const pending = play(table(cards('D-10', 'H-10', 'JOKER-1', 'C-3', 'C-5', 'C-6'),
      cards('H-3'), cards('D-3'), cards('S-3')), 'D-10', 'H-10', 'JOKER-1')
    expect(pending.pendingChoice).toEqual({ kind: 'tenDiscard', player: 0, max: 3 })
    const move = chooseCpuMove(pending)
    expect(move).toEqual({ kind: 'tenDiscard', ids: ['C-3', 'C-5', 'C-6'] })
    expect(takeTurn(pending, 0, move).finish).toEqual([0])
  })

  it('counts joker substitutions at the resolved ten and queen positions of a sequence', () => {
    const others = [cards('H-3'), cards('D-3'), cards('C-3')]
    const initial = table(cards('S-9', 'S-J', 'S-K', 'JOKER-1', 'JOKER-2', 'C-7'), ...others)
    const pending = play(initial, 'S-9', 'S-J', 'S-K', 'JOKER-1', 'JOKER-2')
    expect(pending.pendingChoice).toEqual({ kind: 'queenBomber', player: 0, count: 1 })
    const bombed = takeTurn(pending, 0, { kind: 'queenBomber', ranks: ['2'] })
    expect(bombed.pendingChoice).toEqual({ kind: 'tenDiscard', player: 0, max: 1 })
  })

  it('skips choice prompts after going out or when jokers do not fill a ten or queen', () => {
    const others = [cards('H-3'), cards('D-3'), cards('C-3')]
    expect(play(table(cards('S-Q'), ...others), 'S-Q').pendingChoice).toBeNull()
    expect(play(table(cards('S-10'), ...others), 'S-10').pendingChoice).toBeNull()
    const withJokers = table(cards('S-4', 'S-5', 'JOKER-1', 'JOKER-2', 'C-7'), ...others)
    expect(play(withJokers, 'JOKER-1').pendingChoice).toBeNull()
    expect(play(withJokers, 'JOKER-1', 'JOKER-2').pendingChoice).toBeNull()
    expect(play(withJokers, 'S-4', 'S-5', 'JOKER-1').pendingChoice).toBeNull()
  })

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
    const finishCut = play(withFouls(table(cards('S-8'), cards('S-4'), cards('C-3'), cards('D-3'))), 'S-8')
    expect(finishCut.turn).toBe(1)
    expect(finishCut.penalties).toEqual([{ kind: 'foulFinish', player: 0 }])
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
