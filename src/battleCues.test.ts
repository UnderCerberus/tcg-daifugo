import { describe, expect, it } from 'vitest'
import { DECK } from './game/cards'
import { startMatch } from './game/match'
import { resolvePlay } from './game/rules'
import { battleView, type BattleView } from './online/protocol'
import { battleActionChanged, battleCues } from './battleCues'

const initial = () => battleView(startMatch(() => .5), 0,
  ['あなた', 'CPU 1', 'CPU 2', 'CPU 3'].map(name => ({ name, cpu: name !== 'あなた' })))
const play = (...ids: string[]) => resolvePlay(ids.map(id => DECK.find(card => card.id === id)!), null, false)!
const kinds = (before: BattleView, after: BattleView) => battleCues(before, after).map(cue => cue.kind)

describe('battle presentation cues', () => {
  it('does not replay effects on duplicate snapshots or a new round', () => {
    const view = initial()
    const after = { ...view, last: { player: 1, kind: 'play' as const, play: play('S-8'), cleared: true } }
    expect(kinds(view, after)).toEqual(['cut'])
    expect(kinds(after, structuredClone(after))).toEqual([])
    expect(kinds(view, { ...after, round: view.round + 1 })).toEqual([])
  })

  it('distinguishes revolution from revolution return and retains a simultaneous cut', () => {
    const view = initial()
    const last = { player: 1, kind: 'play' as const, play: play('S-8', 'H-8', 'D-8', 'C-8'), cleared: true }
    expect(kinds(view, { ...view, last, revolutionActive: true, reversed: true })).toEqual(['revolution', 'cut'])
    expect(kinds({ ...view, revolutionActive: true, elevenBack: true },
      { ...view, last, elevenBack: true, reversed: true })).toEqual(['return', 'cut'])
  })

  it('announces the establishment of a lock once, even if last is unchanged', () => {
    const view = initial()
    const locked: BattleView = { ...view, lockedSuits: ['S'] }
    expect(kinds(view, locked)).toEqual(['lock'])
    expect(kinds(locked, { ...locked })).toEqual([])
    expect(kinds(locked, view)).toEqual([])
  })

  it('shows a pass-cleared field, without attributing stale play effects', () => {
    const view = initial()
    const before: BattleView = { ...view, last: { player: 1, kind: 'play', play: play('S-8'), cleared: true } }
    expect(kinds(before, { ...view, last: { player: 2, kind: 'pass', cleared: true } })).toEqual(['clear'])
    expect(kinds(view, { ...view, last: { player: 1, kind: 'pass', cleared: false } })).toEqual([])
  })

  it('preserves both an 8-cut and the finishing player, not an automatic last place', () => {
    const view = initial()
    const after: BattleView = { ...view, counts: [3, 0, 2, 1], finish: [1],
      last: { player: 1, kind: 'play', play: play('S-8'), cleared: true } }
    expect(kinds(view, after)).toEqual(['cut', 'finish'])
    expect(battleCues(view, after)[1].detail).toBe('CPU 1 · 大富豪')
    const ended = { ...after, counts: [3, 0, 0, 0], finish: [1, 2, 3, 0] }
    expect(battleCues(after, ended).map(cue => cue.detail)).toEqual(['CPU 2 · 富豪', 'CPU 3 · 貧民'])
  })

  it('does not announce a foul finish as a regular finish on the final standings snapshot', () => {
    const view = initial()
    const after: BattleView = { ...view, counts: [3, 0, 0, 0], finish: [1, 2, 0, 3],
      penalties: [{ player: 3, kind: 'foulFinish' }] }
    expect(battleCues(view, after).filter(cue => cue.kind === 'finish').map(cue => cue.detail))
      .toEqual(['CPU 1 · 大富豪', 'CPU 2 · 富豪'])
    expect(kinds(view, after)).toEqual(['finish', 'finish', 'foul'])
  })

  it('does not replay Q sequence revolution or card flight when a choice clears its existing play', () => {
    const view = initial()
    const last = { player: 1, kind: 'play' as const, play: play('S-10', 'S-J', 'S-Q', 'S-K'), cleared: false }
    const before: BattleView = { ...view, last, revolutionActive: true, elevenBack: true,
      field: { player: 1, play: last.play }, pendingChoice: { kind: 'queenBomber', player: 1, count: 1 } }
    const after: BattleView = { ...before, last: { ...last, cleared: true }, field: null, elevenBack: false,
      pendingChoice: null, lastEffect: { kind: 'queenBomber', player: 1, ranks: ['3'], discardedCounts: [1, 0, 2, 1] } }
    expect(battleActionChanged(before, after)).toBe(false)
    expect(kinds(before, after)).toEqual(['bomber', 'clear'])
    expect(battleCues(before, after)[0].detail).toBe('3指定 · 合計4枚')
    expect(kinds(after, structuredClone(after))).toEqual([])
  })

  it('gives a spade 3 counter its own cue rather than a generic field clear', () => {
    const view = initial()
    const after: BattleView = { ...view, last: { player: 2, kind: 'play', play: play('S-3'), cleared: true },
      lastEffect: { kind: 'spade3Return', player: 2 } }
    expect(kinds(view, after)).toEqual(['counter'])
    expect(kinds(after, structuredClone(after))).toEqual([])
  })

  it('reports the actual 10-discard count, including choosing to discard nothing', () => {
    const view = initial()
    for (const count of [0, 2]) {
      const after: BattleView = { ...view, lastEffect: { kind: 'tenDiscard', player: 0, discardedCounts: [count, 0, 0, 0] } }
      expect(battleCues(view, after)).toEqual([{ kind: 'discard', title: '10捨て', mark: '10', detail: `あなた · ${count}枚` }])
      expect(kinds(after, { ...view, lastEffect: null })).toEqual([])
    }
  })

  it('announces 11-back only on activation, not another J or its reset on clearing', () => {
    const view = initial()
    const after: BattleView = { ...view, elevenBack: true, reversed: true,
      last: { player: 1, kind: 'play', play: play('S-J'), cleared: false } }
    expect(kinds(view, after)).toEqual(['back'])
    expect(kinds(after, { ...after, last: { player: 2, kind: 'play', play: play('H-J'), cleared: false } })).toEqual([])
    expect(kinds(after, { ...view, last: { player: 2, kind: 'pass', cleared: true } })).toEqual(['clear'])
  })

  it('labels sequence revolution independently from the strength direction during 11-back', () => {
    const view: BattleView = { ...initial(), elevenBack: true, reversed: true }
    const last = { player: 1, kind: 'play' as const, play: play('S-3', 'S-4', 'S-5', 'S-6'), cleared: false }
    expect(battleCues(view, { ...view, last, revolutionActive: true, reversed: false })[0].title).toBe('階段革命')
    expect(battleCues({ ...view, revolutionActive: true, reversed: false }, { ...view, last })[0].title).toBe('階段革命返し')
  })

  it('keeps a new finish and rank drop together, without replaying accumulated penalties', () => {
    const view = initial()
    const after: BattleView = { ...view, counts: [14, 0, 13, 13], finish: [1], penalties: [{ player: 0, kind: 'miyakoOchi' }] }
    expect(kinds(view, after)).toEqual(['finish', 'fall'])
    expect(battleCues(view, after)[1].detail).toBe('あなた')
    expect(kinds(after, { ...after, penalties: [...after.penalties, { player: 3, kind: 'foulFinish' }] })).toEqual(['foul'])
    expect(kinds(after, { ...after, round: 2, penalties: [] })).toEqual([])
  })
})
