import { describe, expect, it } from 'vitest'
import { DECK } from './game/cards'
import { startMatch } from './game/match'
import { resolvePlay } from './game/rules'
import { battleView, type BattleView } from './online/protocol'
import { battleCues } from './battleCues'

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
    expect(kinds(view, { ...view, last, revolutionActive: true, elevenBack: true })).toEqual(['revolution', 'cut'])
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
    expect(battleCues(view, after).map(cue => cue.detail)).toEqual(['CPU 1 · 大富豪', 'CPU 2 · 富豪'])
  })
})
