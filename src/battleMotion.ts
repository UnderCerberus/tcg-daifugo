import { renderCard } from './cards/renderCard'
import type { Card } from './game/cards'
import { battleActionChanged, battleCues, type BattleCue } from './battleCues'
import type { BattleView } from './online/protocol'
import './motion.css'

const snap = 'cubic-bezier(.16,1,.3,1)'
const center = 'translate(-50%, -50%)'

/** Presentation only. No turn timers, moves, network messages or focus changes. */
export function createBattleMotion(root: HTMLElement) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let previous: BattleView | null = null
  let cleanups: (() => void)[] = []

  function clear(): void {
    for (const cleanup of cleanups) cleanup()
    cleanups = []
  }
  reduced.addEventListener('change', clear)

  function animate(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void {
    if (reduced.matches) return
    const animation = element.animate(frames, options)
    cleanups.push(() => animation.cancel())
  }

  function expire(element: HTMLElement, delay: number): void {
    const timer = window.setTimeout(() => element.remove(), delay)
    cleanups.push(() => { clearTimeout(timer); element.remove() })
  }

  function decoration(parent: HTMLElement, className: string): HTMLDivElement {
    const node = document.createElement('div')
    node.className = className
    node.setAttribute('aria-hidden', 'true')
    parent.append(node)
    cleanups.push(() => node.remove())
    return node
  }

  function particles(parent: HTMLElement, count: number, spread = 130, delay = 0): void {
    if (reduced.matches) return
    const layer = decoration(parent, 'battle-particles')
    for (let i = 0; i < count; i++) {
      const shard = document.createElement('i')
      const angle = i / count * Math.PI * 2
      const distance = spread * (.55 + (i % 4) * .15)
      shard.style.setProperty('--shard', String(i % 3))
      layer.append(shard)
      animate(shard, [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0)' },
        { opacity: 1, offset: .12 },
        { opacity: 0, transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px)) rotate(${i * 71}deg) scale(.2)` },
      ], { duration: 620 + i % 3 * 100, delay, easing: 'cubic-bezier(.1,.6,.25,1)', fill: 'both' })
    }
    expire(layer, delay + 850)
  }

  function shake(target: HTMLElement, strength: number, delay = 0): void {
    animate(target, [
      { transform: 'translate(0)' }, { transform: `translate(${-strength}px, 2px)`, offset: .16 },
      { transform: `translate(${strength}px, -2px)`, offset: .32 },
      { transform: `translate(${-strength / 2}px, 1px)`, offset: .55 }, { transform: 'translate(0)' },
    ], { duration: 260, delay, easing: 'ease-out' })
  }

  function impact(field: HTMLElement, strong: boolean, delay = 0): void {
    if (reduced.matches) return
    const ring = decoration(field, `battle-impact${strong ? ' battle-impact-strong' : ''}`)
    animate(ring, [
      { opacity: 0, transform: `${center} scale(.2)` },
      { opacity: .9, offset: .12 },
      { opacity: 0, transform: `${center} scale(1.5)` },
    ], { duration: strong ? 640 : 420, delay, easing: snap, fill: 'both' })
    shake(field, strong ? 5 : 2, delay)
    particles(field, strong ? 22 : 10, strong ? 155 : 100, delay)
    expire(ring, delay + 700)
  }

  function echo(cards: readonly Card[], field: HTMLElement): { cards: HTMLElement[]; scale: number } {
    const slot = field.querySelector<HTMLElement>('.field-cards')!
    const group = decoration(field, 'field-cards battle-play-echo')
    group.style.inlineSize = `${slot.getBoundingClientRect().width}px`
    const elements = cards.map(card => renderCard(card))
    group.append(...elements)
    const scale = Math.min(1, (field.clientHeight - 24) / group.offsetHeight)
    group.style.setProperty('--echo-scale', String(scale))
    return { cards: elements, scale }
  }

  function fly(cards: HTMLElement[], source: DOMRect, parentScale = 1): void {
    cards.forEach((card, index) => {
      const target = card.getBoundingClientRect()
      const x = (source.x + source.width / 2 - target.x - target.width / 2) / parentScale
      const y = (source.y + source.height / 2 - target.y - target.height / 2) / parentScale
      const rest = getComputedStyle(card).transform
      animate(card, [
        { transform: `translate(${x}px, ${y}px) rotate(-24deg) scale(.22)`, opacity: 0 },
        { opacity: 1, offset: .08 },
        { transform: 'translate(0, -12px) rotate(5deg) scale(1.13)', offset: .68 },
        { transform: 'translate(0, 3px) rotate(-2deg) scale(.96)', offset: .82 },
        { transform: rest, opacity: 1 },
      ], { duration: 420, delay: Math.min(index, 3) * 28, easing: 'cubic-bezier(.18,.8,.3,1)', fill: 'both' })
    })
  }

  function effect(field: HTMLElement, cues: BattleCue[]): void {
    if (!cues.length) return
    // Secondary effects stay visible together, never queue across another turn.
    const primary = cues.find(cue => cue.kind === 'foul' || cue.kind === 'fall') ??
      cues.find(cue => cue.kind === 'bomber' || cue.kind === 'counter') ??
      cues.find(cue => cue.kind === 'finish') ?? cues[0]
    const has = (kind: BattleCue['kind']) => cues.some(cue => cue.kind === kind)
    const stage = decoration(field, 'battle-effect')
    stage.dataset.kind = primary.kind
    const backdrop = document.createElement('span')
    backdrop.className = 'battle-effect-rays'
    const mark = document.createElement('span')
    mark.className = 'battle-effect-mark'
    mark.textContent = primary.mark
    const title = document.createElement('strong')
    title.className = 'battle-effect-text'
    title.textContent = primary.title
    const detail = document.createElement('span')
    detail.className = 'battle-effect-detail'
    detail.textContent = [primary.detail, ...cues.filter(cue => cue !== primary)
      .map(cue => `${cue.title}${cue.detail ? ` ${cue.detail}` : ''}`)].filter(Boolean).join(' · ')
    stage.append(backdrop, mark, title, detail)
    if (has('cut') || has('counter')) {
      for (let i = 0; i < 2; i++) {
        const blade = document.createElement('span')
        blade.className = 'battle-slash'
        stage.append(blade)
        const angle = i ? 28 : -28
        animate(blade, [
          { transform: `translateX(${i ? '' : '-'}110%) rotate(${angle}deg) scaleX(.2)`, opacity: 0 },
          { opacity: 1, offset: .1 },
          { transform: `translateX(0) rotate(${angle}deg) scaleX(1)`, opacity: 1, offset: .45 },
          { transform: `translateX(${i ? '-' : ''}25%) rotate(${angle}deg) scaleX(1.2)`, opacity: 0 },
        ], { duration: 440, delay: 60 + i * 80, easing: snap, fill: 'both' })
      }
    }
    if (has('revolution') || has('return') || has('back')) {
      const direction = has('return') || has('back') ? -1 : 1
      animate(backdrop, [{ transform: `rotate(${-100 * direction}deg) scale(.7)` },
        { transform: `rotate(${35 * direction}deg) scale(1.1)` }], { duration: 950, easing: snap, fill: 'both' })
      animate(title, [{ transform: `perspective(550px) rotateX(${85 * direction}deg) scale(.65)`, opacity: 0 },
        { transform: `perspective(550px) rotateX(${-8 * direction}deg) scale(1.08)`, opacity: 1, offset: .65 },
        { transform: 'perspective(550px) rotateX(0) scale(1)', opacity: 1 }],
      { duration: 480, easing: snap, fill: 'both' })
    }
    if (primary.kind === 'clear') animate(backdrop, [
      { transform: 'rotate(-80deg) scale(1.4)', opacity: .45 },
      { transform: 'rotate(60deg) scale(.2)', opacity: 0 },
    ], { duration: 700, easing: 'ease-in', fill: 'both' })
    if (has('lock')) {
      for (let i = 0; i < 2; i++) {
        const chain = document.createElement('span')
        chain.className = 'battle-chain'
        stage.prepend(chain)
        animate(chain, [
          { transform: `translateX(${i ? '' : '-'}110%) rotate(${i ? -14 : 14}deg)` },
          { transform: `translateX(0) rotate(${i ? -14 : 14}deg)` },
        ], { duration: 240, easing: snap, fill: 'both' })
      }
    }
    if (has('bomber')) {
      const blast = document.createElement('span')
      blast.className = 'battle-bomb-wave'
      stage.prepend(blast)
      animate(blast, [{ transform: 'scale(.15) rotate(0)', opacity: .9 },
        { transform: 'scale(1.6) rotate(55deg)', opacity: 0 }], { duration: 700, delay: 100, easing: snap, fill: 'both' })
    }
    if (has('discard')) animate(backdrop, [
      { transform: 'translateY(-20%) rotate(0)', opacity: .5 },
      { transform: 'translateY(40%) rotate(35deg)', opacity: 0 },
    ], { duration: 700, easing: 'ease-in', fill: 'both' })
    if (has('fall') || has('foul')) animate(title, [
      { transform: 'translateY(-50px) scale(1.4) rotate(-12deg)', opacity: 0 },
      { transform: 'translateY(4px) scale(.95) rotate(-4deg)', opacity: 1, offset: .55 },
      { transform: 'translateY(0) scale(1) rotate(-4deg)', opacity: 1 },
    ], { duration: 380, easing: snap, fill: 'both' })
    animate(stage, [
      { opacity: 0, transform: 'scale(1.5) rotate(-8deg)' },
      { opacity: 1, transform: 'scale(.96) rotate(1deg)', offset: .16 },
      { transform: 'scale(1) rotate(0)', opacity: 1, offset: .28 },
      { opacity: 1, offset: .74 },
      { opacity: 0, transform: 'scale(1.06) translateY(-8px)' },
    ], { duration: 1000, easing: snap, fill: 'both' })
    animate(mark, [
      { transform: 'rotate(-25deg) scale(.6)', opacity: 0 },
      { opacity: .2, offset: .25 },
      { transform: 'rotate(12deg) scale(1.12)', opacity: .08 },
    ], { duration: 1000, easing: snap, fill: 'both' })
    impact(field, true, 120)
    expire(stage, reduced.matches ? 650 : 1050)
  }

  function scatter(cards: readonly Card[], field: HTMLElement): void {
    const outgoing = echo(cards, field)
    outgoing.cards.forEach((card, i) => animate(card, [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: `translate(${(i % 2 ? 1 : -1) * 80}px, -80px) rotate(${(i % 2 ? 1 : -1) * 35}deg) scale(.25)` },
    ], { duration: 420, easing: snap, fill: 'forwards' }))
    expire(outgoing.cards[0].parentElement!, 460)
  }

  function discarded(before: BattleView, view: BattleView): void {
    const result = view.lastEffect
    if (!result || result.kind === 'spade3Return' || JSON.stringify(before.lastEffect) === JSON.stringify(result)) return
    result.discardedCounts.forEach((count, player) => {
      if (!count) return
      const seat = root.querySelector<HTMLElement>(player === view.you ? '.hand' : `.opponent[data-player="${player}"]`)
      if (!seat) return
      const badge = decoration(seat, 'battle-discard-count')
      badge.textContent = `−${count}`
      animate(badge, [{ opacity: 0, transform: 'translateY(12px) scale(1.6)' },
        { opacity: 1, transform: 'translateY(0) scale(1)', offset: .25 },
        { opacity: 0, transform: 'translateY(-30px) scale(.9)' }], { duration: 780, easing: snap, fill: 'both' })
      expire(badge, reduced.matches ? 650 : 820)
    })
  }

  function present(view: BattleView): void {
    const before = previous
    previous = view
    if (!before || before.round !== view.round) { clear(); return }
    const cues = battleCues(before, view)
    const actionChanged = battleActionChanged(before, view)
    if (!actionChanged && !cues.length) return
    clear()
    if (root.dataset.screen !== 'battle') return
    const field = root.querySelector<HTMLElement>('.field')!
    if (actionChanged && view.last) {
      const { player, kind, play, cleared } = view.last
      const source = root.querySelector<HTMLElement>(player === view.you ? '.hand' : `.opponent[data-player="${player}"]`)
      if (kind === 'play' && play) {
        const temporary = !view.field ? echo(play.cards, field) : null
        const cards = temporary?.cards ?? Array.from(field.querySelectorAll<HTMLElement>('.field-cards > .card'))
        if (source) fly(cards, source.getBoundingClientRect(), temporary?.scale)
        if (!cues.length) impact(field, false, 250)
        if (temporary) {
          const group = temporary.cards[0].parentElement!
          animate(group, [{ opacity: 1 }, { opacity: 0 }], { delay: 430, duration: 180, fill: 'forwards' })
          expire(group, 640)
        }
        if (source && player !== view.you) {
          animate(source, [{ filter: 'brightness(1)', transform: 'scale(1)' },
            { filter: 'brightness(1.7)', transform: 'scale(1.08)', offset: .3 },
            { filter: 'brightness(1)', transform: 'scale(1)' }], { duration: 360, easing: snap })
        }
      } else if (cleared && before.field) {
        scatter(before.field.play.cards, field)
      } else if (source) {
        const stamp = decoration(source, 'battle-pass')
        stamp.textContent = 'パス'
        animate(stamp, [{ opacity: 0, transform: 'scale(1.4) rotate(-12deg)' },
          { opacity: 1, transform: 'scale(1) rotate(-8deg)', offset: .2 },
          { opacity: 0, offset: 1 }], { duration: 600, easing: snap, fill: 'both' })
        expire(stamp, 620)
      }
    }
    if (!actionChanged && before.field && !view.field) scatter(before.field.play.cards, field)
    effect(field, cues)
    discarded(before, view)
    if (before.turn !== view.turn && view.turn === view.you) {
      const label = root.querySelector<HTMLElement>('#turn-label')!
      animate(label, [{ opacity: .3, transform: 'translateX(-14px) scale(.94)' },
        { opacity: 1, transform: 'translateX(0) scale(1.06)', offset: .6 },
        { transform: 'scale(1)' }], { duration: 380, easing: snap })
    }
  }

  function results(view: BattleView): void {
    const results = root.querySelector<HTMLElement>('#results')!
    const place = view.finish.indexOf(view.you)
    results.dataset.place = String(place + 1)
    const hero = results.querySelector<HTMLElement>('.result-rank')!
    animate(hero, [
      { opacity: 0, transform: 'translateY(28px) scale(1.5) rotate(-8deg)' },
      { opacity: 1, transform: 'translateY(0) scale(.94) rotate(1deg)', offset: .5 },
      { opacity: 1, transform: 'scale(1) rotate(0)' },
    ], { duration: 700, easing: snap, fill: 'both' })
    results.querySelectorAll<HTMLElement>('.standings li').forEach((row, i) => {
      animate(row, [{ opacity: 0, transform: 'translateX(28px)' }, { opacity: 1, transform: 'translateX(0)' }],
        { duration: 440, delay: 260 + i * 90, easing: snap, fill: 'both' })
    })
    particles(results.querySelector<HTMLElement>('.result-hero')!, place < 2 ? 32 : 16, 190, 200)
    shake(hero, place < 2 ? 3 : 5, 300)
  }

  return { present, results, reset(): void { clear(); previous = null } }
}
