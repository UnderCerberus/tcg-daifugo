import type { Card } from '../game/cards'
import { cardArt } from './cardArt'

const symbols = { S: '♠', H: '♥', D: '♦', C: '♣', joker: '✦' } as const

function part(className: string, label?: string): HTMLSpanElement {
  const element = document.createElement('span')
  element.className = className
  if (label) element.textContent = label
  return element
}

export function renderCard(card: Card, options?: { selected: boolean; onSelect: () => void }): HTMLElement {
  const character = cardArt[card.id]
  const suit = card.suit ?? 'joker'
  const symbol = symbols[suit]
  const rank = card.rank === 'JOKER' ? 'JK' : card.rank
  const element = options ? document.createElement('button') : document.createElement('div')
  element.className = 'card'
  element.dataset.cardId = card.id
  element.dataset.suit = suit
  element.dataset.rank = card.rank
  element.dataset.rarity = character.rarity
  if (options && element instanceof HTMLButtonElement) {
    element.type = 'button'
    element.setAttribute('aria-label', `${card.rank === 'JOKER' ? 'ジョーカー' : symbol + rank} ${character.name}`)
    element.setAttribute('aria-pressed', String(options.selected))
    element.addEventListener('click', options.onSelect)
  }

  const art = part('card-art')
  art.setAttribute('aria-hidden', 'true')
  art.append(part('card-emblem', symbol))
  if (character.artUrl) {
    const img = document.createElement('img')
    img.alt = ''
    img.decoding = 'async'
    img.src = new URL(character.artUrl, new URL(import.meta.env.BASE_URL, location.origin)).href
    img.addEventListener('error', () => img.remove(), { once: true })
    art.append(img)
  }
  const corner = part('card-corner')
  corner.append(part('card-rank', rank), part('card-suit', symbol))
  element.append(corner, part('card-rarity', character.rarity), art,
    part('card-name', character.name), part('card-title', character.title))
  return element
}
