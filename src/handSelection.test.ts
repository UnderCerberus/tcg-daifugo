import { describe, expect, it } from 'vitest'
import { DECK, type Card } from './game/cards'
import { legalPlays as handChoices, resolvePlay } from './game/rules'
import { handSelection } from './handSelection'

const cards = (...ids: Card['id'][]) => ids.map(id => DECK.find(card => card.id === id)!)
const picked = (...ids: Card['id'][]) => new Set(ids)
const key = (hand: readonly Card[]) => hand.map(card => card.id).sort().join(' ')

describe('hand selection guidance', () => {
  it('only enables singles that beat the field, including a Joker', () => {
    const choices = handChoices(cards('S-3', 'H-6', 'C-K', 'JOKER-1'), resolvePlay(cards('D-9'), null, false), false, null)
    const initial = handSelection(choices, picked())
    expect(initial.enabled).toEqual(picked('C-K', 'JOKER-1'))
    expect(initial.playable).toBe(false)
    expect(handSelection(choices, picked('C-K')).playable).toBe(true)
    expect(handSelection(choices, picked('C-K')).enabled).toEqual(picked('C-K'))
  })

  it('keeps pair selection completable and leaves selected cards enabled for undo', () => {
    const choices = handChoices(cards('S-7', 'H-7', 'D-7', 'S-8', 'C-8', 'H-9'), resolvePlay(cards('S-6', 'H-6'), null, false), false, null)
    expect(handSelection(choices, picked()).enabled.has('H-9')).toBe(false)
    const partial = handSelection(choices, picked('S-7'))
    expect(partial.enabled).toEqual(picked('S-7', 'H-7', 'D-7'))
    expect(partial.playable).toBe(false)
    expect(partial.remaining).toBe(1)
    const complete = handSelection(choices, picked('S-7', 'H-7'))
    expect(complete.playable).toBe(true)
    expect(complete.enabled).toEqual(picked('S-7', 'H-7'))
    expect(handSelection(choices, picked()).enabled.has('S-8')).toBe(true)
  })

  it('allows partial sequences with Joker completion without enabling dead ends', () => {
    const choices = handChoices(cards('S-4', 'S-5', 'S-6', 'S-7', 'H-5', 'D-Q', 'JOKER-1'), resolvePlay(cards('C-3', 'C-4', 'C-5'), null, false), false, null)
    const partial = handSelection(choices, picked('S-4', 'S-6'))
    expect(partial.enabled).toEqual(picked('S-4', 'S-5', 'S-6', 'JOKER-1'))
    expect(partial.playable).toBe(false)
    expect(partial.remaining).toBe(1)
    expect(handSelection(choices, picked('S-4', 'S-6', 'JOKER-1')).playable).toBe(true)
  })

  it('uses suit lock and revolution from the game state', () => {
    const hand = cards('S-K', 'H-J', 'H-6', 'D-Q', 'JOKER-1')
    const field = resolvePlay(cards('H-9'), null, false)
    expect(handSelection(handChoices(hand, field, false, ['H']), picked()).enabled).toEqual(picked('H-J', 'JOKER-1'))
    expect(handSelection(handChoices(hand, field, true, ['H']), picked()).enabled).toEqual(picked('H-6', 'JOKER-1'))
  })

  it('disables every card and submission when no legal play exists', () => {
    const state = handSelection(handChoices(cards('S-3', 'H-6'), resolvePlay(cards('D-9'), null, false), false, null), picked())
    expect(state.enabled.size).toBe(0)
    expect(state.playable).toBe(false)
    expect(state.remaining).toBeNull()
  })

  it('keeps all resolver-legal opening choices and lets a revolution be completed', () => {
    const hand = cards('S-5', 'H-5', 'D-5', 'C-5', 'JOKER-1', 'JOKER-2', 'S-7', 'S-8', 'S-9')
    const choices = handChoices(hand, null, false, null)
    const actual = new Set(choices.map(choice => key(choice.cards)))
    const expected = new Set<string>()
    for (let mask = 1; mask < (1 << hand.length); mask++) {
      const subset = hand.filter((_, i) => mask & (1 << i))
      if (resolvePlay(subset, null, false)) expected.add(key(subset))
    }
    expect(actual).toEqual(expected)
    const selected = picked()
    for (const card of hand.slice(0, 4)) {
      expect(handSelection(choices, selected).enabled.has(card.id)).toBe(true)
      selected.add(card.id)
    }
    expect(handSelection(choices, selected).playable).toBe(true)
    expect(handSelection(choices, selected).enabled.has('JOKER-1')).toBe(false)
  })
})
