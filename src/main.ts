import { renderCard } from './cards/renderCard'
import { BOMBER_RANKS, type Card } from './game/cards'
import { chooseCpuMove, FOUR_PLAYER_TITLES, nextRound, PLAYER_NAMES, startMatch, takeTurn, type Match, type Move } from './game/match'
import { DEFAULT_RULES, isRuleKey, readRuleSettings, RULE_KEYS, type RuleKey, type RuleSettings } from './game/ruleSettings'
import { legalPlays, type Play } from './game/rules'
import { handSelection } from './handSelection'
import { battleView, nickname, NICKNAME_LIMIT, ROOM_CODE, type BattleView, type RoomView } from './online/protocol'
import { createRoom, joinRoom, type Room } from './online/room'
import { createBattleMotion } from './battleMotion'
import { bomberRankLabel } from './battleCues'
import { watchForUpdates } from './appUpdate'
import './theme.css'
import './rooms.css'

declare const __APP_VERSION__: string

const ruleLabels: Record<RuleKey, string> = {
  shibari: 'しばり',
  eightCut: '8切り',
  revolution: '革命',
  sequenceRevolution: '階段革命',
  elevenBack: '11バック',
  spade3Return: 'スペ3返し',
  queenBomber: 'クイーンボンバー',
  tenDiscard: '10捨て',
  miyakoOchi: '都落ち',
  foulFinish: '禁止上がり（反則上がり）',
  cardExchange: 'カード交換',
}
const ruleInputs = RULE_KEYS.map(key =>
  `<div><label><input type="checkbox" role="switch" data-rule-key="${key}"><span class="rule-name">${ruleLabels[key]}</span><span class="rule-state" aria-hidden="true"></span></label></div>`).join('')
const cpuRulesStorageKey = 'tcg-daifugo:cpu-rules'

const app = document.querySelector<HTMLElement>('#app')!
app.dataset.version = __APP_VERSION__
app.innerHTML = `
  <header class="game-header">
    <h1>大富豪<span class="brand-mark" aria-hidden="true">♠</span></h1>
    <span id="round-label" class="round-label" hidden></span>
  </header>
  <aside id="app-update" class="app-update" role="status" hidden>
    <span>新しい画面があります</span>
    <a id="reload-app">更新してタイトルへ</a>
  </aside>
  <p id="room-notice" class="room-notice" role="status" hidden></p>
  <section id="title" class="room-panel" aria-label="対戦モード">
    <div class="title-cards" aria-hidden="true"></div>
    <details class="rules rule-settings">
      <summary><span>CPU対戦のルール</span><span class="rule-count"></span></summary>
      <fieldset id="cpu-rules" class="rule-options" aria-label="CPU対戦のルール設定">${ruleInputs}</fieldset>
    </details>
    <button type="button" id="cpu-match">CPU対戦<span aria-hidden="true">→</span></button>
    <form id="room-form">
      <h2>友達と対戦</h2>
      <p id="invited" hidden></p>
      <label for="nickname">ニックネーム</label>
      <input id="nickname" name="nickname" maxlength="${NICKNAME_LIMIT}" required autocomplete="nickname" enterkeyhint="go">
      <div class="room-actions">
        <button type="button" id="create-room">部屋を作る</button>
        <button type="submit" id="join-room" hidden>部屋に参加</button>
      </div>
    </form>
  </section>
  <section id="lobby" class="room-panel" hidden aria-labelledby="lobby-title">
    <h2 id="lobby-title" tabindex="-1">対戦ロビー</h2>
    <ol class="lobby-seats" role="list" aria-label="参加者"></ol>
    <p class="seat-note">空席にはCPUが参加します</p>
    <details class="rules rule-settings">
      <summary><span>部屋のルール<span class="rule-readonly">閲覧のみ</span></span><span class="rule-count"></span></summary>
      <p class="rule-permission"><span class="rule-editable">対戦開始前に変更できます</span><span class="rule-readonly">ホストが設定します</span></p>
      <fieldset id="room-rules" class="rule-options" aria-label="部屋のルール設定" disabled>${ruleInputs}</fieldset>
    </details>
    <div id="invite-controls" hidden>
      <label for="invite-link">招待リンク</label>
      <input id="invite-link" type="url" readonly>
      <div class="room-actions">
        <button type="button" id="share-invite" hidden>リンクを共有</button>
        <button type="button" id="copy-invite">リンクをコピー</button>
      </div>
    </div>
    <button type="button" id="start-room" hidden>対戦開始</button>
    <p id="lobby-wait" hidden>ホストの対戦開始を待っています</p>
  </section>
  <div id="table" class="table" hidden>
    <section class="opponents" aria-label="対戦相手"></section>
    <details id="exchange" class="exchange" hidden>
      <summary id="exchange-summary"></summary>
      <div class="exchange-body" role="status" aria-live="polite" aria-atomic="true">
        <p class="exchange-line"><span>渡した札</span><span id="exchange-given" class="exchanged-cards"></span></p>
        <p class="exchange-line"><span>受け取った札</span><span id="exchange-received" class="exchanged-cards"></span></p>
      </div>
    </details>
    <section class="field" aria-labelledby="field-title">
      <header class="section-header">
        <h2 id="field-title">場</h2>
        <span id="mode" class="mode"></span>
        <span id="suit-lock" class="mode" hidden></span>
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
      <div id="bomber-ranks" hidden>
        ${Array.from({ length: 4 }, (_, i) => `<label hidden>ランク ${i + 1} <select><option value="">選択</option>${BOMBER_RANKS.map(rank => `<option value="${rank}">${bomberRankLabel(rank)}</option>`).join('')}</select></label>`).join('')}
      </div>
      <div class="actions">
        <button type="button" id="play" aria-describedby="action-hint">出す</button>
        <button type="button" id="pass">パス</button>
      </div>
    </section>
  </div>
  <section id="results" class="results" hidden aria-labelledby="results-title">
    <h2 id="results-title" tabindex="-1">ラウンド結果</h2>
    <div class="result-hero"><p class="result-rank"></p></div>
    <ol class="standings"></ol>
    <button type="button" id="next-round">次のラウンドへ</button>
    <p id="round-wait" hidden>ホストが次のラウンドを始めるまでお待ちください。</p>
  </section>
  <button type="button" id="leave-match" hidden>タイトルへ戻る</button>
  <details id="active-rules" class="rules rule-settings" hidden>
    <summary><span>この対戦のルール</span><span class="rule-count"></span></summary>
    <p class="rule-permission">対戦中は変更できません</p>
    <fieldset id="battle-rules" class="rule-options" aria-label="この対戦のルール" disabled>${ruleInputs}</fieldset>
  </details>
  <details class="rules">
    <summary>遊び方</summary>
    <p>ローカルルールは対戦前に設定でき、有効なものだけが適用されます。禁止上がりは初期設定ではオフです。</p>
    <p>同じ数字の組（1〜4枚）か、同じマークで3枚以上続く階段を出せます。場にカードがあるときは、同じ種類・枚数で、より強い組を出します。</p>
    <p>全員がパスすると場が流れます。8を含む組や階段は「8切り」。同じ数字4枚または4枚以上の階段で「革命」が起き、強さが逆転します。Jを出すと、場が流れるまで「11バック」で強さが反転します。ジョーカーは組や階段の代わりにもなります。</p>
    <p>「クイーンボンバー」：出したQの枚数だけ異なるランクを指定し、全員が該当する手札を捨てます。ジョーカーも指定できます。「10捨て」：出した10の枚数まで、自分の手札を捨てられます。Qや10の代わりに出したジョーカーも枚数に含みます。</p>
    <p>「スペ3返し」：単体のジョーカーには♠3を出せます。場が流れて、♠3を出した人が次の先手になります。</p>
    <p>手札がなくなった順に、大富豪・富豪・貧民・大貧民が決まります。</p>
    <p>前回の大富豪が先に上がれなければ「都落ち」。2（強さが逆転中は3）やジョーカーを含む手、8切り、♠3の1枚出しで上がると「反則上がり」です。反則上がりは都落ちより下の順位になります。</p>
    <p>次のラウンドの交換は自動です。大富豪と大貧民は2枚、富豪と貧民は1枚ずつ。下位が強い順、上位が弱い順に札を渡します。先手は前回の大貧民です。</p>
  </details>
`

const get = <T extends HTMLElement = HTMLElement>(selector: string): T => app.querySelector<T>(selector)!
const suitSymbols = { S: '♠', H: '♥', D: '♦', C: '♣' }
get('.title-cards').append(...([
  { id: 'S-J', suit: 'S', rank: 'J' },
  { id: 'H-A', suit: 'H', rank: 'A' },
  { id: 'C-Q', suit: 'C', rank: 'Q' },
] satisfies Card[]).map(card => renderCard(card)))
const hand = get('.hand')
const battleMotion = createBattleMotion(app)
const playButton = get<HTMLButtonElement>('#play')
const passButton = get<HTMLButtonElement>('#pass')
const bomberRanks = get('#bomber-ranks')
const rankInputs = Array.from(bomberRanks.querySelectorAll('select'))
const chosenRanks = () => rankInputs.flatMap(input => BOMBER_RANKS.filter(rank => rank === input.value && !input.disabled))
const selected = new Set<Card['id']>()
let choices: readonly Play[] = []
const localSeats = PLAYER_NAMES.map((name, i) => ({ name, cpu: i !== 0 }))
const incoming = new URLSearchParams(location.search).get('room')
let inviteCode = incoming && ROOM_CODE.test(incoming) ? incoming : null
let match: BattleView
let localMatch: Match | null = null
let cpuTimer: ReturnType<typeof setTimeout> | undefined
let resultsTimer: ReturnType<typeof setTimeout> | undefined
let room: Room | null = null
let pending = false
let updateVersion: string | null = null
let cpuRules: RuleSettings = DEFAULT_RULES
try {
  cpuRules = readRuleSettings(JSON.parse(localStorage.getItem(cpuRulesStorageKey) ?? 'null'))
} catch {
  // Play remains available when saved settings cannot be read.
}

function renderRuleInputs(selector: string, rules: RuleSettings, editable: boolean): void {
  const fieldset = get<HTMLFieldSetElement>(selector)
  fieldset.disabled = !editable
  fieldset.querySelectorAll<HTMLInputElement>('input[data-rule-key]').forEach(input => {
    const key = input.dataset.ruleKey
    if (isRuleKey(key)) input.checked = rules[key]
  })
  renderRuleCount(fieldset)
}

function renderRuleCount(fieldset: HTMLElement): void {
  const count = fieldset.closest('details')?.querySelector('.rule-count')
  if (count) count.textContent = `${fieldset.querySelectorAll('input:checked').length}項目オン`
}

function onRuleChange(selector: string, update: (key: RuleKey, enabled: boolean) => void): void {
  get(selector).addEventListener('change', event => {
    const input = event.target
    if (input instanceof HTMLInputElement && isRuleKey(input.dataset.ruleKey)) {
      update(input.dataset.ruleKey, input.checked)
      renderRuleCount(get(selector))
    }
  })
}

function refreshUpdateLink(): string | null {
  if (!updateVersion) return null
  const url = new URL(location.href)
  url.searchParams.set('v', updateVersion)
  get<HTMLAnchorElement>('#reload-app').href = url.href
  return url.href
}

function applyUpdateIfIdle(): void {
  const url = refreshUpdateLink()
  // If an edge still served the old HTML, never loop on the same version URL.
  if (url && app.dataset.screen === 'title' && !room
    && new URL(location.href).searchParams.get('v') !== updateVersion) location.replace(url)
}

function show(screen: 'title' | 'lobby' | 'battle' | 'results'): boolean {
  const changed = app.dataset.screen !== screen
  app.dataset.screen = screen
  get('#title').hidden = screen !== 'title'
  get('#lobby').hidden = screen !== 'lobby'
  get('#table').hidden = screen !== 'battle'
  get('#results').hidden = screen !== 'results'
  get('#active-rules').hidden = screen !== 'battle' && screen !== 'results'
  get('#round-label').hidden = screen === 'title' || screen === 'lobby'
  get('#leave-match').hidden = screen === 'title' && !room
  get('#leave-match').textContent = screen === 'title' ? 'キャンセル' : 'タイトルへ戻る'
  refreshUpdateLink()
  return changed
}

function showNotice(message: string): void {
  const notice = get('#room-notice')
  if (notice.textContent !== message) notice.textContent = message
  notice.hidden = !message
}

function playerName(player: number): string {
  return player === match.you ? 'あなた' : match.seats[player].name
}

function playerTitle(player: number, order: readonly number[]): string {
  return FOUR_PLAYER_TITLES[order.indexOf(player)] ?? ''
}

function penaltyLabel(player: number): string {
  const kind = match.penalties.find(penalty => penalty.player === player)?.kind
  return kind === 'miyakoOchi' ? '都落ち' : kind === 'foulFinish' ? '反則上がり' : ''
}

function renderExchange(): void {
  const details = get<HTMLDetailsElement>('#exchange')
  const exchange = match.exchange
  details.hidden = !exchange
  if (!exchange) {
    delete details.dataset.exchange
    return
  }
  const key = JSON.stringify([match.round, match.you, exchange])
  if (details.dataset.exchange === key) return
  details.dataset.exchange = key
  get('#exchange-summary').textContent = `${playerName(exchange.partner)}と${exchange.given.length}枚交換`
  for (const [selector, cards] of [
    ['#exchange-given', exchange.given], ['#exchange-received', exchange.received],
  ] as const) {
    get(selector).replaceChildren(...cards.map(card => {
      const label = document.createElement('span')
      label.className = 'exchange-card'
      label.dataset.suit = card.suit ?? 'joker'
      label.textContent = card.rank === 'JOKER' ? 'ジョーカー' : `${suitSymbols[card.suit]}${card.rank}`
      return label
    }))
  }
  details.open = true
}

function turnEvent(): string {
  const effect = match.lastEffect
  if (effect) {
    if (effect.kind === 'spade3Return') return `${playerName(effect.player)}：スペ3返し！`
    const label = effect.kind === 'queenBomber' ? `クイーンボンバー（${effect.ranks.map(bomberRankLabel).join('・')}）` : '10捨て'
    return `${playerName(effect.player)}：${label}・${effect.discardedCounts.reduce((sum, count) => sum + count, 0)}枚捨てた`
  }
  if (!match.last) return match.round > 1 ? '前回の順位に応じてカードを交換しました。' : 'カードを配りました。'
  const { player, kind, play, cleared } = match.last
  const events = [kind === 'pass' ? 'パス' : `${play!.cards.length}枚出した`]
  if (play?.revolution) events.push(match.revolutionActive ? '革命！' : '革命返し！')
  if (play?.elevenBack && match.elevenBack) events.push('11バック！')
  if (play?.cuts) events.push('8切り！')
  else if (cleared) events.push('場流し')
  if (match.lockedSuits) events.push(`${match.lockedSuits.map(suit => suitSymbols[suit]).join('')}しばり`)
  return `${playerName(player)}：${events.join('・')}`
}

function updateActions(selectionChanged = false): void {
  const previouslyActionable = hand.dataset.actionable === 'true'
  const previouslyPlayable = !playButton.disabled
  const focused = document.activeElement
  const canAct = match.turn === match.you && !pending
  const effect = match.pendingChoice
  const bomber = effect?.kind === 'queenBomber' && effect.player === match.you ? effect : null
  const openingBomber = !!bomber && bomberRanks.hidden
  const bomberKey = bomber ? `${match.round}:${match.last?.play?.cards.map(card => card.id).join(',')}` : ''
  if (bomberRanks.dataset.play !== bomberKey) {
    for (const input of rankInputs) input.value = ''
    bomberRanks.dataset.play = bomberKey
  }
  bomberRanks.hidden = !bomber
  rankInputs.forEach((input, i) => {
    const visible = !!bomber && i < bomber.count
    input.parentElement!.hidden = !visible
    input.disabled = !visible || !canAct
  })
  playButton.textContent = effect?.kind === 'queenBomber' ? '決定' : effect?.kind === 'tenDiscard' ? '捨てる' : '出す'
  passButton.textContent = effect?.kind === 'tenDiscard' ? '捨てない' : 'パス'

  if (effect) {
    const ranks = chosenRanks()
    hand.dataset.actionable = String(canAct && effect.kind === 'tenDiscard')
    hand.querySelectorAll<HTMLButtonElement>('.card').forEach(button => {
      button.disabled = !canAct || effect.kind !== 'tenDiscard' ||
        (selected.size >= effect.max && !selected.has(button.dataset.cardId as Card['id']))
    })
    playButton.disabled = !canAct || (effect.kind === 'queenBomber' ?
      new Set(ranks).size !== effect.count : !selected.size || selected.size > effect.max)
    passButton.disabled = !canAct || effect.kind !== 'tenDiscard'
    const name = effect.kind === 'queenBomber' ? 'クイーンボンバー' : '10捨て'
    get('#action-hint').textContent = pending ? '送信中…' : !canAct ? `${playerName(effect.player)}が${name}を選択中` :
      effect.kind === 'queenBomber' ? `クイーンボンバー：異なるランクを${effect.count}つ選択` :
        `10捨て：手札から${effect.max}枚まで選択（${selected.size}枚選択中）`
    if (canAct && !playButton.disabled && (selectionChanged || !previouslyPlayable)) playButton.focus({ preventScroll: true })
    else if (canAct && openingBomber) rankInputs.find(input => !input.disabled)?.focus({ preventScroll: true })
    else if (canAct && effect.kind === 'tenDiscard' && (!previouslyActionable || focused === playButton && playButton.disabled)) {
      hand.querySelector<HTMLButtonElement>('.card:not(:disabled)')?.focus({ preventScroll: true })
    }
    return
  }
  const selection = handSelection(choices, selected)
  const playable = canAct && selection.playable
  hand.dataset.actionable = String(canAct)
  hand.querySelectorAll<HTMLButtonElement>('.card').forEach(button => {
    button.disabled = !canAct || !selection.enabled.has(button.dataset.cardId as Card['id'])
  })
  playButton.disabled = !playable
  passButton.disabled = !canAct || !match.field
  get('#action-hint').textContent = match.turn === -1 ? 'ラウンド終了' : pending ? '送信中…' : !canAct ? '相手の番です' :
    !choices.length ? '出せる札がありません' : !selected.size ? '出せる札を選択' : playable ? `${selected.size}枚選択中` :
      selection.remaining !== null ? `あと${selection.remaining}枚選択` : '選択した札を戻してください'

  const focusChoice = () => (hand.querySelector<HTMLButtonElement>('.card:not(:disabled)') ?? passButton).focus({ preventScroll: true })
  if (playable && (selectionChanged || !previouslyPlayable)) playButton.focus({ preventScroll: true })
  else if (canAct && ((!previouslyActionable && (focused === document.body || get('#table').contains(focused) ||
      (focused instanceof HTMLElement && focused.closest('[hidden]')))) ||
      (focused === playButton && !playable))) focusChoice()
}

function render(revealResults = false): void {
  const finished = match.turn === -1
  // Keep the final action visible before revealing the standings. The round
  // has already ended; no game or CPU timing is changed by this UI timer.
  const results = finished && (revealResults || app.dataset.screen !== 'battle')
  const changed = show(results ? 'results' : 'battle')
  renderRuleInputs('#battle-rules', match.rules, false)
  if (!finished) {
    clearTimeout(resultsTimer)
    resultsTimer = undefined
  }
  get('#round-label').textContent = `第 ${match.round} ラウンド`
  renderExchange()
  if (results) {
    battleMotion.reset()
    get('.result-rank').textContent = playerTitle(match.you, match.finish)
    get('.standings').replaceChildren(...match.finish.map(player => {
      const item = document.createElement('li')
      item.dataset.player = String(player)
      item.dataset.self = String(player === match.you)
      const penalty = penaltyLabel(player)
      item.textContent = `${playerTitle(player, match.finish)} — ${playerName(player)}${penalty ? `（${penalty}）` : ''}`
      return item
    }))
    get('#next-round').hidden = room !== null && !room.next
    get('#round-wait').hidden = !get('#next-round').hidden
    if (changed) {
      battleMotion.results(match)
      get('#results-title').focus()
    }
    return
  }

  get('.opponents').replaceChildren(...match.seats.map((_, i) => i).filter(i => i !== match.you).map(player => {
    const tile = document.createElement('div')
    tile.className = 'opponent'
    tile.dataset.player = String(player)
    tile.dataset.active = String(match.turn === player)
    const label = document.createElement('strong')
    label.className = 'opponent-name'
    label.textContent = playerName(player)
    const status = document.createElement('span')
    status.className = 'opponent-status'
    status.textContent = penaltyLabel(player) || playerTitle(player, match.finish) ||
      (match.passed.includes(player) ? 'パス' : playerTitle(player, match.previousFinish)) || ''
    const count = document.createElement('span')
    count.className = 'opponent-count'
    count.textContent = `残り ${match.counts[player]} 枚`
    tile.append(label, status, count)
    return tile
  }))

  const field = get('.field-cards')
  get('#mode').textContent = match.elevenBack ? (match.revolutionActive ? '革命中・11バック' : '11バック') :
    match.revolutionActive ? '革命中' : '通常'
  get('#mode').dataset.reversed = String(match.reversed)
  get('#mode').dataset.special = String(match.revolutionActive || match.elevenBack)
  get('#suit-lock').hidden = !match.lockedSuits
  get('#suit-lock').textContent = match.lockedSuits ? `${match.lockedSuits.map(suit => suitSymbols[suit]).join('')}しばり` : ''
  const fieldIds = match.field?.play.cards.map(card => card.id).join(' ') ?? ''
  if (field.dataset.cards !== fieldIds) {
    field.dataset.cards = fieldIds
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
  }

  const ownPenalty = penaltyLabel(match.you)
  get('#turn-label').textContent = finished ? 'ラウンド終了' : `${playerName(match.turn)}の番${ownPenalty ? `（あなた：${ownPenalty}）` : ''}`
  get('#event-label').textContent = turnEvent()
  get('#hand-count').textContent = `残り ${match.hand.length} 枚`
  const scroll = hand.scrollLeft
  const handIds = match.hand.map(card => card.id).join(' ')
  if (hand.dataset.cards !== handIds) {
    hand.replaceChildren(...match.hand.map(card => {
      const button = renderCard(card, {
        selected: selected.has(card.id),
        onSelect: () => {
          if (match.turn !== match.you || pending) return
          if (!selected.delete(card.id)) selected.add(card.id)
          button.setAttribute('aria-pressed', String(selected.has(card.id)))
          updateActions(true)
        },
      })
      return button
    }))
    hand.dataset.cards = handIds
    hand.scrollLeft = scroll
  } else {
    hand.querySelectorAll<HTMLElement>('.card').forEach(card => {
      card.setAttribute('aria-pressed', String(selected.has(card.dataset.cardId as Card['id'])))
    })
  }
  choices = match.turn === match.you && !pending && !match.pendingChoice ?
    legalPlays(match.hand, match.field?.play ?? null, match.reversed, match.lockedSuits, match.rules) : []
  updateActions()
  battleMotion.present(match)
  if (finished && !resultsTimer) {
    resultsTimer = setTimeout(() => {
      resultsTimer = undefined
      render(true)
    }, 1000)
  }
}

function advanceLocal(): void {
  clearTimeout(cpuTimer)
  if (!localMatch) return
  match = battleView(localMatch, 0, localSeats)
  render()
  if (match.turn > 0) {
    cpuTimer = setTimeout(() => {
      if (!localMatch) return
      localMatch = takeTurn(localMatch, localMatch.turn, chooseCpuMove(localMatch))
      advanceLocal()
    }, 650)
  }
}

function submit(move: Move): void {
  if (pending || match.turn !== match.you) return
  if (room) {
    if (!room.start) {
      pending = true
      render()
    }
    room.move(move)
  } else if (localMatch) {
    const next = takeTurn(localMatch, 0, move)
    if (next === localMatch) return
    localMatch = next
    selected.clear()
    advanceLocal()
  }
}

function updateRoom(view: RoomView, notice: string): void {
  showNotice(notice)
  if (view.kind === 'lobby') {
    const changed = show('lobby')
    get('.lobby-seats').replaceChildren(...view.seats.map((seat, i) => {
      const item = document.createElement('li')
      item.dataset.player = String(i)
      item.dataset.cpu = String(seat.cpu)
      const name = document.createElement('span')
      name.className = 'seat-name'
      name.textContent = seat.name
      const detail = document.createElement('span')
      detail.className = 'seat-detail'
      detail.textContent = seat.cpu ? '空席' : [i === 0 ? 'ホスト' : '', i === view.you ? 'あなた' : ''].filter(Boolean).join(' · ')
      item.append(name, detail)
      return item
    }))
    const host = view.you === 0
    renderRuleInputs('#room-rules', view.rules, host)
    get('#invite-controls').hidden = !host
    get('#start-room').hidden = !host
    get('#lobby-wait').hidden = host
    if (changed) get('#lobby-title').focus()
    return
  }
  if (match?.round !== view.battle.round || app.dataset.screen === 'lobby') hand.scrollLeft = 0
  match = view.battle
  pending = false
  selected.clear()
  render()
}

function returnToTitle(notice = ''): void {
  hand.dataset.actionable = 'false'
  choices = []
  clearTimeout(resultsTimer)
  resultsTimer = undefined
  battleMotion.reset()
  clearTimeout(cpuTimer)
  localMatch = null
  room?.close()
  room = null
  pending = false
  selected.clear()
  hand.replaceChildren()
  delete hand.dataset.cards
  get('.field-cards').replaceChildren()
  delete get('.field-cards').dataset.cards
  get('#room-form').querySelectorAll('button').forEach(button => { button.disabled = false })
  get('#join-room').hidden = !inviteCode
  get('#invited').hidden = !inviteCode
  show('title')
  showNotice(notice)
}

function connect(host: boolean): void {
  if (room) return
  const input = get<HTMLInputElement>('#nickname')
  const name = nickname(input.value)
  input.value = name
  if (!input.reportValidity()) return
  const code = host ? Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, '0')).join('') : inviteCode
  if (!code) return
  if (host) {
    const url = new URL(import.meta.env.BASE_URL, location.origin)
    url.searchParams.set('room', code)
    get<HTMLInputElement>('#invite-link').value = url.href
  }
  const events = {
    update: updateRoom,
    closed: (notice: string, retryable = false) => {
      if (!host && !retryable) {
        inviteCode = null
        const url = new URL(location.href)
        url.searchParams.delete('room')
        history.replaceState(history.state, '', url)
      }
      returnToTitle(notice)
    },
  }
  room = host ? createRoom(code, name, events) : joinRoom(code, name, events)
  get('#room-form').querySelectorAll('button').forEach(button => { button.disabled = true })
  show('title')
  showNotice(host ? '部屋を作成しています…' : '部屋に接続しています…')
}

async function copyInvite(): Promise<void> {
  const input = get<HTMLInputElement>('#invite-link')
  try {
    await navigator.clipboard.writeText(input.value)
    showNotice('招待リンクをコピーしました。')
  } catch {
    input.focus()
    input.select()
    showNotice('選択した招待リンクをコピーしてください。')
  }
}

renderRuleInputs('#cpu-rules', cpuRules, true)
onRuleChange('#cpu-rules', (key, enabled) => {
  cpuRules = readRuleSettings({ ...cpuRules, [key]: enabled })
  try {
    localStorage.setItem(cpuRulesStorageKey, JSON.stringify(cpuRules))
  } catch {
    // Keep the preference for this page even if storage is unavailable.
  }
})
onRuleChange('#room-rules', (key, enabled) => room?.setRule?.(key, enabled))
get('#cpu-match').addEventListener('click', () => {
  returnToTitle()
  localMatch = startMatch(Math.random, cpuRules)
  advanceLocal()
})
get('#create-room').addEventListener('click', () => connect(true))
get('#room-form').addEventListener('submit', event => {
  event.preventDefault()
  connect(!inviteCode)
})
get('#invited').textContent = '招待が届いています'
get('#start-room').addEventListener('click', () => room?.start?.())
get('#leave-match').addEventListener('click', () => returnToTitle())
get('#share-invite').hidden = typeof navigator.share !== 'function'
get('#share-invite').addEventListener('click', async () => {
  try {
    await navigator.share({ title: '大富豪カードバトルに招待', url: get<HTMLInputElement>('#invite-link').value })
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) await copyInvite()
  }
})
get('#copy-invite').addEventListener('click', copyInvite)
window.addEventListener('pagehide', () => { if (room) returnToTitle() })

rankInputs.forEach(input => input.addEventListener('change', () => updateActions()))
playButton.addEventListener('click', () => {
  const kind = match.pendingChoice?.kind
  submit(kind === 'queenBomber' ? { kind, ranks: chosenRanks() } :
    { kind: kind === 'tenDiscard' ? kind : 'play', ids: [...selected] })
})
passButton.addEventListener('click', () => submit(match.pendingChoice?.kind === 'tenDiscard' ?
  { kind: 'tenDiscard', ids: [] } : { kind: 'pass' }))
get('#next-round').addEventListener('click', () => {
  if (room) {
    room.next?.()
    return
  }
  if (!localMatch) return
  localMatch = nextRound(localMatch)
  hand.scrollLeft = 0
  advanceLocal()
})
returnToTitle(incoming !== null && !inviteCode ? '招待リンクを確認してください。' : '')

if (import.meta.env.PROD) watchForUpdates(__APP_VERSION__, version => {
  updateVersion = version
  get('#app-update').hidden = false
  applyUpdateIfIdle()
})
