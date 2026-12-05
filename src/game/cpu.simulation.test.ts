import { expect, it } from 'vitest'
import { chooseCpuMove } from './cpu'
import { startMatch, takeTurn, type Match, type Move } from './match'
import { legalPlays, type Play } from './rules'

function legacyMove(match: Match): Move {
  const hand = match.hands[match.turn]
  const options = legalPlays(hand, match.field?.play ?? null, match.reversed, match.lockedSuits)
  function score(play: Play): number {
    if (play.cards.length === hand.length) return 1000
    const jokers = play.cards.filter(card => card.suit === null).length
    const power = match.reversed && !jokers ? 12 - play.value : play.value
    return play.cards.length * 20 - power - jokers * 15 + (play.cuts ? 5 : 0)
  }
  const best = options.sort((a, b) => score(b) - score(a))[0]
  return best ? { kind: 'play', ids: best.cards.map(card => card.id) } : { kind: 'pass' }
}

function seeded(seed: number): () => number {
  return () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0
    return (seed >>> 0) / 2 ** 32
  }
}

function simulate(initial: Match, hero = -1): readonly number[] {
  let match = initial
  for (let turns = 0; match.turn !== -1 && turns < 300; turns++) {
    const move = match.pendingChoice || match.turn === hero ? chooseCpuMove(match) : legacyMove(match)
    const next = takeTurn(match, match.turn, move)
    if (next === match) throw new Error('CPU made an illegal move')
    match = next
  }
  if (match.turn !== -1) throw new Error('CPU match failed to finish')
  return match.finish
}

it('improves average rank and first-place rate against three legacy CPUs on 512 paired deals', () => {
  const legacy = { ranks: 0, wins: 0 }
  const improved = { ranks: 0, wins: 0 }
  let games = 0
  for (let seed = 1; seed <= 128; seed++) {
    const initial = startMatch(seeded(seed))
    const baseline = simulate(initial)
    for (let hero = 0; hero < 4; hero++) {
      const oldRank = baseline.indexOf(hero) + 1
      const newRank = simulate(initial, hero).indexOf(hero) + 1
      legacy.ranks += oldRank
      legacy.wins += Number(oldRank === 1)
      improved.ranks += newRank
      improved.wins += Number(newRank === 1)
      games++
    }
  }
  const summary = ({ ranks, wins }: typeof legacy) =>
    `mean rank ${(ranks / games).toFixed(3)}, 大富豪 ${wins}/${games} (${(wins / games * 100).toFixed(1)}%)`
  console.log(`CPU benchmark — 128 fixed deals × 4 hero seats: legacy ${summary(legacy)}; improved ${summary(improved)}`)
  expect(improved.ranks).toBeLessThan(legacy.ranks)
  expect(improved.wins).toBeGreaterThan(legacy.wins)
}, 45000)
