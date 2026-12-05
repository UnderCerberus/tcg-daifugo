import { renderCard } from './cards/renderCard'
import type { Card } from './game/cards'
import type { BattleView } from './online/protocol'
import './motion.css'

/** Presentation only: never delays a turn or changes the battle state. */
export function createBattleMotion(root: HTMLElement) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let previous: BattleView | null = null
  let cleanups: (() => void)[] = []

  function clear(): void {
    for (const cleanup of cleanups) cleanup()
    cleanups = []
  }

  reducedMotion.addEventListener('change', clear)

  function animate(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions): void {
    if (reducedMotion.matches) return
    const animation = element.animate(frames, options)
    cleanups.push(() => animation.cancel())
  }

  function removeLater(element: HTMLElement, delay: number): void {
    const timer = window.setTimeout(() => element.remove(), delay)
    cleanups.push(() => { clearTimeout(timer); element.remove() })
  }

  function echo(cards: readonly Card[], field: HTMLElement): { cards: HTMLElement[]; scale: number } {
    const slot = field.querySelector<HTMLElement>('.field-cards')!
    const group = document.createElement('div')
    group.className = 'field-cards battle-play-echo'
    group.setAttribute('aria-hidden', 'true')
    group.style.inlineSize = `${slot.getBoundingClientRect().width}px`
    const elements = cards.map(card => renderCard(card))
    group.append(...elements)
    field.append(group)
    const scale = Math.min(1, (field.clientHeight - 24) / group.offsetHeight)
    group.style.setProperty('--echo-scale', String(scale))
    cleanups.push(() => group.remove())
    return { cards: elements, scale }
  }

  function fly(cards: HTMLElement[], source: DOMRect, parentScale = 1): void {
    cards.forEach((card, index) => {
      const target = card.getBoundingClientRect()
      const x = (source.x + source.width / 2 - target.x - target.width / 2) / parentScale
      const y = (source.y + source.height / 2 - target.y - target.height / 2) / parentScale
      const resting = getComputedStyle(card).transform
      animate(card, [
        { transform: `translate(${x}px, ${y}px) rotate(-12deg) scale(.18)`, opacity: 0 },
        { opacity: 1, offset: .2 },
        { transform: resting, opacity: 1 },
      ], { duration: 360, delay: Math.min(index, 3) * 35, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'both' })
    })
  }

  function effect(field: HTMLElement, labels: string[], kind: string): void {
    const badge = document.createElement('div')
    badge.className = 'battle-effect'
    badge.dataset.kind = kind
    // The existing turn status announces the same event; this is visual only.
    badge.setAttribute('aria-hidden', 'true')
    const mark = document.createElement('span')
    mark.className = 'battle-effect-mark'
    const text = document.createElement('span')
    text.className = 'battle-effect-text'
    text.textContent = labels.join(' · ')
    badge.append(mark, text)
    field.append(badge)
    animate(badge, [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(.8)' },
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: .18 },
      { opacity: 1, offset: .72 },
      { opacity: 0, transform: 'translate(-50%, -60%) scale(1.05)' },
    ], { duration: 950, easing: 'ease-out', fill: 'both' })
    animate(mark, kind === 'lock' ? [
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.5)' },
      { opacity: .8, transform: 'translate(-50%, -50%) scale(1)', offset: .45 },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
    ] : [
      { opacity: .8, transform: 'translate(-50%, -50%) scale(.5)' },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1.65)' },
    ], { duration: 780, easing: 'ease-out', fill: 'both' })
    removeLater(badge, 1000)
  }

  function present(view: BattleView): void {
    const before = previous
    previous = view
    if (!before || before.round !== view.round) { clear(); return }
    const locked = !before.lockedSuits && !!view.lockedSuits?.length
    if (JSON.stringify(before.last) === JSON.stringify(view.last) && !locked) return
    clear()
    if (!view.last || root.dataset.screen !== 'battle') return

    const field = root.querySelector<HTMLElement>('.field')!
    const { player, kind, play, cleared } = view.last
    const source = root.querySelector<HTMLElement>(player === view.you ? '.hand' : `.opponent[data-player="${player}"]`)
    if (kind === 'play' && play) {
      const temporary = !view.field ? echo(play.cards, field) : null
      const cards = temporary?.cards ?? Array.from(field.querySelectorAll<HTMLElement>('.field-cards > .card'))
      if (source && (player !== view.you || temporary)) fly(cards, source.getBoundingClientRect(), temporary?.scale)
      if (temporary) {
        const group = temporary.cards[0].parentElement!
        animate(group, [{ opacity: 1 }, { opacity: 0 }], { delay: 490, duration: 220, fill: 'forwards' })
        removeLater(group, 740)
      }
      if (source && player !== view.you) {
        animate(source, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.65)', offset: .3 }, { filter: 'brightness(1)' }], { duration: 420 })
      }
    } else if (cleared && before.field) {
      const outgoing = echo(before.field.play.cards, field)
      const group = outgoing.cards[0].parentElement!
      animate(group, [{ opacity: .7 }, { opacity: 0 }], { duration: 360, fill: 'forwards' })
      removeLater(group, 400)
    }

    const labels: string[] = []
    if (play?.revolution) labels.push(view.revolutionActive ? '革命' : '革命返し')
    if (play?.cuts) labels.push('8切り')
    else if (cleared) labels.push('場流し')
    if (locked) labels.push('しばり')
    if (labels.length) effect(field, labels, play?.revolution ? 'revolution' : play?.cuts ? 'cut' : locked ? 'lock' : 'clear')
  }

  return {
    present,
    reset(): void { clear(); previous = null },
  }
}
