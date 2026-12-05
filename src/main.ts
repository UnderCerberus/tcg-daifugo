import { renderCard } from './cards/renderCard'
import type { Card } from './game/cards'
import { chooseCpuMove, FOUR_PLAYER_TITLES, nextRound, PLAYER_NAMES, startMatch, takeTurn, type Move } from './game/match'
import { resolvePlay } from './game/rules'
import './theme.css'

const app = document.querySelector<HTMLElement>('#app')!
app.innerHTML = `
  <header class="game-header">
    <h1>大富豪<span class="brand-mark" aria-hidden="true">♠</span></h1>
    <span id="round-label" class="round-label"></span>
  </header>
  <div id="table" class="table">
    <section class="opponents" aria-label="対戦相手"></section>
    <section class="field" aria-labelledby="field-title">
      <header class="section-header">
        <h2 id="field-title">場</h2>
        <span id="mode" class="mode"></span>
      </header>
      <div class="field-cards"></div>
    </section>
    <div class="status" role="status" aria-live="polite">
      <strong id="turn-label"></strong>
      <span id="event-label"></span>
    </div>
    <section class="player" aria-labelledby="player-title">
      <header class="section-header">
        <h2 id="player-title">手札</h2>
        <span id="hand-count"></span>
      </header>
      <div class="hand" aria-label="手札"></div>
      <p class="action-hint" id="action-hint"></p>
      <div class="actions">
        <button type="button" id="play" aria-describedby="action-hint">出す</button>
        <button type="button" id="pass">パス</button>
      </div>
    </section>
  </div>
  <section id="results" class="results" hidden aria-labelledby="results-title">
    <h2 id="results-title" tabindex="-1">ラウンド結果</h2>
    <ol class="standings"></ol>
    <button type="button" id="next-round">次のラウンドへ</button>
  </section>
  <details class="rules">
    <summary>遊び方</summary>
    <p>同じ数字の組（1〜4枚）か、同じマークで3枚以上続く階段を出せます。場にカードがあるときは、同じ種類・枚数で、より強い組を出します。</p>
    <p>全員がパスすると場が流れます。8を含む組や階段は「8切り」。同じ数字4枚で「革命」が起き、強さが逆転します。ジョーカーは最強のカードで、組や階段の代わりにもなります。</p>
    <p>手札がなくなった順に順位が決まります。次のラウンドでは、前回の上位と下位がカードを交換します。</p>
  </details>
`

const get = <T extends HTMLElement = HTMLElement>(selector: string): T => app.querySelector<T>(selector)!
const hand = get('.hand')
const playButton = get<HTMLButtonElement>('#play')
const passButton = get<HTMLButtonElement>('#pass')
const selected = new Set<Card['id']>()
let match = startMatch()
let cpuTimer: ReturnType<typeof setTimeout> | undefined

function playerTitle(player: number, order: readonly number[]): string {
  return FOUR_PLAYER_TITLES[order.indexOf(player)] ?? ''
}

function turnEvent(): string {
  if (!match.last) return match.round > 1 ? '前回の順位に応じてカードを交換しました。' : 'カードを配りました。'
  const { player, kind, play, cleared } = match.last
  const events = [kind === 'pass' ? 'パス' : `${play!.cards.length}枚出した`]
  if (play?.revolution) events.push(match.reversed ? '革命！' : '革命返し！')
  if (play?.cuts) events.push('8切り！')
  else if (cleared) events.push('場流し')
  return `${PLAYER_NAMES[player]}：${events.join('・')}`
}

function updateActions(): void {
  const canAct = match.turn === 0
  const playable = canAct && selected.size > 0 && resolvePlay(
    match.hands[0].filter(card => selected.has(card.id)), match.field?.play ?? null, match.reversed,
  )
  playButton.disabled = !playable
  passButton.disabled = !canAct || !match.field
  get('#action-hint').textContent = !canAct ? '相手の番です' : !selected.size ? 'カードをタップして選択' :
    playable ? `${selected.size}枚選択中` : 'この組み合わせは出せません'
}

function render(): void {
  const finished = match.turn === -1
  app.dataset.screen = finished ? 'results' : 'battle'
  get('#round-label').textContent = `第 ${match.round} ラウンド`
  get('#results').hidden = !finished
  get('#table').hidden = finished
  if (finished) {
    get('.standings').replaceChildren(...match.finish.map(player => {
      const item = document.createElement('li')
      item.dataset.player = String(player)
      item.textContent = `${playerTitle(player, match.finish)} — ${PLAYER_NAMES[player]}`
      return item
    }))
    get('#results-title').focus()
    return
  }

  get('.opponents').replaceChildren(...[1, 2, 3].map(player => {
    const tile = document.createElement('div')
    tile.className = 'opponent'
    tile.dataset.player = String(player)
    tile.dataset.active = String(match.turn === player)
    const label = document.createElement('strong')
    label.className = 'opponent-name'
    label.textContent = PLAYER_NAMES[player]
    const status = document.createElement('span')
    status.className = 'opponent-status'
    status.textContent = playerTitle(player, match.finish) ||
      (match.passed.includes(player) ? 'パス' : playerTitle(player, match.previousFinish)) || ''
    const count = document.createElement('span')
    count.className = 'opponent-count'
    count.textContent = `残り ${match.hands[player].length} 枚`
    tile.append(label, status, count)
    return tile
  }))

  const field = get('.field-cards')
  get('#mode').textContent = match.reversed ? '革命中' : '通常'
  get('#mode').dataset.reversed = String(match.reversed)
  field.replaceChildren()
  field.scrollLeft = 0
  if (match.field) {
    field.append(...match.field.play.cards.map(card => renderCard(card)))
  } else {
    const empty = document.createElement('p')
    empty.className = 'field-empty'
    empty.textContent = '場にカードはありません'
    field.append(empty)
  }

  get('#turn-label').textContent = `${PLAYER_NAMES[match.turn]}の番`
  get('#event-label').textContent = turnEvent()
  get('#hand-count').textContent = `残り ${match.hands[0].length} 枚`
  const scroll = hand.scrollLeft
  if (hand.dataset.cards !== match.hands[0].map(card => card.id).join(' ')) {
    hand.replaceChildren(...match.hands[0].map(card => {
      const button = renderCard(card, {
        selected: selected.has(card.id),
        onSelect: () => {
          if (match.turn !== 0) return
          if (!selected.delete(card.id)) selected.add(card.id)
          button.setAttribute('aria-pressed', String(selected.has(card.id)))
          updateActions()
        },
      })
      return button
    }))
    hand.dataset.cards = match.hands[0].map(card => card.id).join(' ')
    hand.scrollLeft = scroll
  } else {
    hand.querySelectorAll<HTMLElement>('.card').forEach(card => {
      card.setAttribute('aria-pressed', String(selected.has(card.dataset.cardId as Card['id'])))
    })
  }
  hand.querySelectorAll<HTMLButtonElement>('.card').forEach(button => { button.disabled = match.turn !== 0 })
  updateActions()
}

function advance(): void {
  clearTimeout(cpuTimer)
  render()
  if (match.turn > 0) {
    cpuTimer = setTimeout(() => {
      match = takeTurn(match, match.turn, chooseCpuMove(match))
      advance()
    }, 650)
  }
}

function submit(move: Move): void {
  const next = takeTurn(match, 0, move)
  if (next === match) return
  match = next
  selected.clear()
  advance()
}

playButton.addEventListener('click', () => submit({ kind: 'play', ids: [...selected] }))
passButton.addEventListener('click', () => submit({ kind: 'pass' }))
get('#next-round').addEventListener('click', () => {
  match = nextRound(match)
  hand.scrollLeft = 0
  advance()
})
advance()
