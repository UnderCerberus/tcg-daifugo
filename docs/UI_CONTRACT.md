# 大富豪カードバトル — UI契約

Vite + TypeScript + DOM API。React等のUIフレームワーク・専用バックエンドはありません。友達対戦は PeerJS / WebRTC で接続します。公開パスは `/tcg-daifugo/`。ローカルは `npm ci && npm run dev` → <http://localhost:5173/tcg-daifugo/>。本番確認は `npm run build && npm run preview` → <http://localhost:4173/tcg-daifugo/>。

## 画面の差し込み先

- `index.html`: メタデータ、ホーム画面用マニフェスト・アイコン、`main#app`。
- `src/main.ts`: 画面の静的DOMと対戦状態の描画。見た目の変更時には下記のIDと、コードが参照するクラスを維持してください。
- `src/theme.css`: レイアウト・表示・カード枠。ゲーム処理を変更せずに置き換え可能です。
- `src/cards/renderCard.ts`: 手札・場の共通カードDOM。ルールとCPUは `src/game/` に分離しています。

| 画面 | 親要素 | 安定したフック |
| --- | --- | --- |
| 共通 | `main#app[data-screen]` | `.game-header > h1 + #round-label`、`#room-notice[role="status"]`（接続、退出、エラー）、`#leave-match`、開閉できる `details.rules` |
| タイトル | `#app[data-screen="title"] #title.room-panel` | `#cpu-match`、`#room-form` 内の `#nickname`、`#create-room`、招待リンクが有効な場合の `#invited` と `#join-room` |
| ロビー | `#app[data-screen="lobby"] #lobby.room-panel` | `#lobby-title`、`ol.lobby-seats > li[data-player][data-cpu]`。ホストのみ `#invite-controls`（`#invite-link`、`#share-invite`、`#copy-invite`）と `#start-room`、ゲストのみ `#lobby-wait` |
| 対戦 | `#app[data-screen="battle"] #table.table` | `.opponents > .opponent[data-player][data-active="true"|"false"]`（自分以外の席 0〜3）。各子は `.opponent-name`、`.opponent-status`、`.opponent-count` |
| 場 | `#table .field` | `.section-header > #field-title + #mode[data-reversed]`、`#suit-lock`（成立中のマーク）、`.field-cards > .card` または `.field-empty` |
| 交換履歴 | `#table details#exchange` | `#exchange-summary`、`#exchange-given`、`#exchange-received`。本人の交換相手と渡した札・受け取った札を表示し、CPUが動いてもラウンド中は保持。新しい交換時は開き、手動で畳んだ状態はターン更新で変えません。 |
| ターン | `#table .status[role="status"]` | `#turn-label`、`#event-label` |
| 手札 | `#table .player` | `#player-title`、`#hand-count`、`.hand > button.card[aria-pressed]`、`#action-hint`、`.actions > #play + #pass` |
| 結果 | `#app[data-screen="results"] #results.results` | `#results-title`、`ol.standings > li[data-player][data-self]`（`data-self="true"` が自分）、`#next-round`（ホスト・CPU対戦のみ）、`#round-wait`（ゲストのみ） |

`#title`、`#lobby`、`#table`、`#results` は `hidden` で切り替えます。オンラインの席番号 0 はホストです。招待リンクのクエリは `?room=<code>`。共有ボタンは端末が Web Share API に対応するときだけ表示します。空席・退出したゲストの席はCPUが担当します。

カードは押して選択と解除。選択状態は `aria-pressed`。自分の番以外やオンラインでの送信待ちには手札とアクションを `disabled` にします。選択した組が合法な場合に「出す」、自分の番で場にカードがある場合に「パス」が有効です。4人戦の順位は「大富豪／富豪／貧民／大貧民」で、5人戦用の中位「平民」は使いません。

自分の番は `.hand[data-actionable="true"]`。既存の `legalPlays` が返す合法な組を使い、選択済みの札をすべて含む組に進める札だけ有効・強調表示にします。選択済みの札は解除のため常に有効です。組・階段の途中では残り枚数を表示し、完成すると「出す」を有効・強調表示にしてフォーカスします。手番開始は最初の有効な札、出せる組がない場合は「パス」へフォーカスします（遊び方など対戦領域外の操作中は奪いません）。フォーカス移動ではスクロールしません。ルール・CPU・通信の処理は変更しません。

押せない手札は手番に関係なく `.hand .card:disabled` で暗転します。有効な札の絵の明るさは変えません。

### 公開後の画面更新

本番ビルドは識別用の `version.json` を出力し、`#app[data-version]` に同じ値を記録します。起動時、`pageshow`（Safariのページ復元を含む）、画面復帰時、表示中の1分ごとにキャッシュを使わず確認します。新しいビルドがあれば、未接続のタイトル画面では `?v=<version>` 付きURLを開き直します。対戦・接続中・ロビー・結果画面は勝手にリロードせず、`#app-update` に「更新してタイトルへ」のリンクを表示します。招待クエリとハッシュは維持します。通信失敗や古いメタデータでは現在の画面を変えません。

この更新確認を持たない旧版を既に開いている端末には、初回だけ新しいURLからの読み込みが必要です。Service Workerは使用していません。

### 交換札データ

CPU対戦とオンライン対戦の両方で、`BattleView.exchange` は `{ partner: number; given: readonly Card[]; received: readonly Card[] } | null` です。`partner` は交換相手の席番号（`seats[partner]`）、`given` は自分が渡した札、`received` は自分が受け取った札です。初回ラウンドや交換なしの場合は `null` です。他の席の交換内容は含みません。CPUが先手で動いた後も、現在のラウンド中は同じ内容を参照できます。

## 対戦モーション

`src/battleMotion.ts` / `src/motion.css` が `BattleView.last` の新しいアクションだけを演出します。相手の出札はその席から場へ移動。8切りでは即座に場が空になるため、出した札を短時間だけ視覚用の `.battle-play-echo[aria-hidden]` に表示します。革命・革命返し・8切り・場流しは `.battle-effect[aria-hidden]` で表示し、読み上げは既存のターン通知を使います。初期スナップショットや同じ状態の再描画では再生せず、次のアクション・ラウンド・タイトル遷移で古い演出を片付けます。操作やCPUのタイミングは変えません。ラウンドを終えた出札は1秒間見せてから結果へ切り替えます。`prefers-reduced-motion` では移動・拡大をせず、効果名を短く静止表示します。

### しばり

CPU対戦・オンライン対戦ともに、`BattleView.lockedSuits` は `readonly Suit[] | null` です。スートは `S`・`H`・`D`・`C`、しばりなしは `null` です。続く出し札のスートの組が一致すると成立します（階段は同一スート、ジョーカーは不足するスートを補い、組が一意に決まる場合のみ成立）。場流し・8切り・次の配札で解除します。

モーションは前後の `BattleView` を比較し、`lockedSuits` が `null` から配列になったときに再生できます。出した席と札は `last.player` と `last.play.cards` で確認できます。場が同時に流れた場合はしばり状態は残りません。

成立時は左右の鎖が閉じる「しばり」のカットインを表示します。成立中は `#suit-lock` とターン通知に対象のマークを残し、解除時に消します。すでに成立している状態の初回受信や継続ターンでは再生しません。

### インパクト演出

`src/battleCues.ts` は前後の状態から演出だけを抽出します。出札は自分・相手とも加速と跳ね返りを付け、着地に衝撃波・破片・短い卓の揺れを重ねます。8切りは交差する斬撃、革命は紫、革命返しは青緑、しばりは鎖、場流しは札の飛散を使います。複数効果は同じカットインに併記し、次の手番へ演出キューを持ち越しません。パスは席上のスタンプ、自分の番は通知、選択札と有効になった「出す」は短い押し返しで応答します。

手札が0枚になった席だけに「上がり」と確定した称号を表示し、自動的な最下位確定を上がりと誤表示しません。結果は自分の称号を大きく表示し、順位表を順に出します。全装飾は `aria-hidden` / `pointer-events: none` で、既存の読み上げ・選択・フォーカスを変更しません。通常時の動きは transform / opacity 中心で破片は最大32個。動きを減らす設定では破片・揺れ・拡大・カード移動・選択アニメーションを止め、効果名を650ms静止表示します。

### クイーンボンバー・10捨て・スペ3返し

演出はQの爆発波、10の下向き吸い込み、スペ3の反撃斬撃を使います。`lastEffect` の新しい解決結果にだけ反応し、破棄枚数は各席に表示します。他の人が捨てた札の絵やIDは推測しません。Q/10の選択解決で `last.cleared` だけが変化しても、同じ札の飛来・革命・8切りを再生し直しません。

CPU対戦・オンライン対戦ともに、`BattleView.pendingChoice` は `null`、`{ kind: 'queenBomber', player, count }` または `{ kind: 'tenDiscard', player, max }` です。全員が同じ選択待ち情報を受け取り、`turn === player` の間、本人だけが選択できます。クイーンボンバーは `{ kind: 'queenBomber', ranks }`（`count` 個の異なる `BomberRank`、3〜2または `'JOKER'`）、10捨ては `{ kind: 'tenDiscard', ids }`（自分の札IDを0〜`max` 個）を送信します。オンラインではホストが手番・内容・リビジョンを検証します。本人が退出したらCPUが選びます。

`'JOKER'` は選択枠1つを使い、ペナルティで対戦から外れた席を除く全員の手札からジョーカーをすべて捨てます。画面表示は「ジョーカー」、選択値と `BattleView.lastEffect.ranks` は `'JOKER'` です。札ID（`JOKER-1`、`JOKER-2`）は指定値ではありません。

- クイーンボンバーは全員の手札から指定ランクをすべて捨て、同時に手札がなくなった場合は発動者から席順で上がります。10捨ての対象は自分の手札のみです。Q・10の代用になったジョーカーも数えます（例：10、10、ジョーカーで `max: 3`）。ジョーカーだけの組では発動しません。階段では確定した `last.play.value`（開始ランクのインデックス）と枚数が示す範囲にQ・10が含まれると、その位置をジョーカーが埋めていても1枚として数えます。両方を含む階段はQから解決し、発動者が上がった時点で残りの選択を省略します。革命・しばり・8切りは出した札に従って適用し、次の手番は選択解決後に決めます。
- スペ3返しは単体ジョーカーに対する単体の♠3で、自動で場を流します。革命やしばりに関係なく有効です。♠3を出した席（上がった場合は次の席）が先手になります。
- `BattleView.lastEffect` は `null`、`{ kind: 'queenBomber', player, ranks, discardedCounts }`、`{ kind: 'tenDiscard', player, discardedCounts }` または `{ kind: 'spade3Return', player }`。捨てた札のIDは配信せず、`discardedCounts` は席番号順の枚数のみです。解決時に更新され、次の通常の出札・パスまたは配札で `null` に戻ります（もう一つ効果があればその解決結果で上書き）。演出は前後の `lastEffect` の変化を使い、スペ3返しで出た札は既存の `last.play.cards` から取得できます。
- `#bomber-ranks` は選択者にだけ表示されるランク選択欄です。10捨ては既存の手札と `#play`・`#pass` を使います。

### 都落ち・反則上がり・11バック・階段革命

都落ち・禁止上がりは新しい `penalties` への赤い落印、11バックは青緑の逆回転、階段革命・階段革命返しは専用の効果名を使います。革命と11バックが相殺して通常の強さになる場合も、成立中の状態表示を消しません。同時に起きた上がりや特殊効果は、対象者名を含め同じカットインに残します。

- `BattleView.penalties` は `readonly { player: number; kind: 'miyakoOchi' | 'foulFinish' }[]`。追加された項目を検知すると演出できます。対象者は手番から外れ、都落ちで残った手札は他の席に公開しません。次の配札で空になります。`finish` は対戦中は正規の上がり順、終了時はペナルティ込みの確定順位です。
- 前回の大富豪は他の席が先に正規に上がると都落ちします。最後の出札に2（その手を出す直前に強さが逆転していた場合は3）、ジョーカー、8切り（このアプリでは階段でも発動）、または単体の♠3がある場合は反則上がりです。反則は発生順に下位から埋め、都落ちはその上に置きます。10捨て・クイーンボンバーで捨てた札は出札ではないため反則の対象外です。
- `BattleView.revolutionActive` はラウンド中持続する革命、`elevenBack` は場が流れるまで続く11バックです。`reversed` は両者を合成した実際の強さの向きです。実際のJを含む手で11バックを有効にし、同じ場でJが再度出てもそのままです。`last.play.elevenBack` でJを出した手を識別できます。
- 4枚以上の階段でも革命を起こし、既存の `last.play.revolution` が `true` になります。`last.play.kind === 'sequence'` で階段革命を区別できます。

参照：[日本大富豪連盟](https://daifugojapan.com/rules)・[Trumpedia](https://trumpedia.net/articles/daifugo-local-rules/)。

## ルール設定

`RuleSettings`（`src/game/ruleSettings.ts`）は次のキーを持つ読み取り専用の真偽値オブジェクトです。`true` が有効、`false` が無効です。

| キー | ルール | 初期値 |
| --- | --- | --- |
| `shibari` | しばり | `true` |
| `eightCut` | 8切り | `true` |
| `revolution` | 同じランク4枚の革命 | `true` |
| `sequenceRevolution` | 階段革命（通常の革命とは独立） | `true` |
| `elevenBack` | 11バック | `true` |
| `spade3Return` | スペ3返し | `true` |
| `queenBomber` | クイーンボンバー | `true` |
| `tenDiscard` | 10捨て | `true` |
| `miyakoOchi` | 都落ち | `true` |
| `foulFinish` | 禁止上がり（反則上がり） | `false` |
| `cardExchange` | カード交換 | `true` |

- タイトル画面の `#cpu-rules` でCPU対戦の設定を編集します。端末の `localStorage`（`tcg-daifugo:cpu-rules`）に保存され、対戦開始時に適用されます。
- オンラインでは新規の部屋ごとに初期値から開始します。`RoomView` のロビー（`kind: 'lobby'`）は全員に `rules` を配信します。`#room-rules` はホスト（`you === 0`）のみ編集でき、ゲストには同じ内容を読み取り専用で表示します。ホストの `Room.setRule(key, enabled)` が変更を検証して配信します。ゲストの通信プロトコルには設定変更操作がありません。
- 両モードとも対戦開始後は `BattleView.rules` で確認できます。対戦中・次ラウンドへの移行時は変更できません。無効なルールによる効果・ペナルティは発生せず、基本の出札・パス・順位決定はそのままです。カード交換を無効にしても、次のラウンドの先手は前回の大貧民です。
- 両欄の各チェックボックスは `input[data-rule-key="<キー>"]` です。オンラインのホストとゲストは同じ版を使用してください。
- 設定欄は `.rule-settings` の折りたたみ一覧で、行全体からネイティブのチェックボックス（`role="switch"`）を切り替えます。オン／オフの文字とスイッチ位置を併記し、開閉見出しには有効項目数を表示します。CPU対戦ボタンは一覧の下にあり、設定後にそのまま開始できます。
- ゲストの部屋設定は `fieldset:disabled` に合わせて「閲覧のみ」を表示します。対戦・結果画面の `#active-rules` / `#battle-rules` は `BattleView.rules` の閲覧専用欄です。表示用の件数・開閉・スタイル以外は既存の設定保存・権限・ゲーム処理に委ねます。

## カード絵

カードIDは `S-3`〜`C-2` と `JOKER-1` / `JOKER-2`。スートは `S`（♠）・`H`（♥）・`D`（♦）・`C`（♣）、ジョーカーのデータ上のスートは `null`、DOMの `data-suit` は `joker` です。ランクは `3`–`10`、`J`、`Q`、`K`、`A`、`2`、`JOKER`。

1. 絵を `public/cards/<id>.webp` に置きます（例: `public/cards/S-3.webp`）。
2. `src/cards/cardArt.ts` の `cardArt` に、ID別の `{ name, title, rarity, artUrl? }` を設定します。名前・肩書きは日本語の表示文字列、レア度は `N | R | SR | SSR | UR`。標準カードではランクごとの初期キャラクターを共有し、各IDに個別の絵や名前を割り当てられます。たとえば `cardArt['S-3'].artUrl = 'cards/S-3.webp'` をマップの定義後に追加します。
3. `artUrl` は先頭にスラッシュを付けず、公開ベースからの相対パスにします。`public/` は含みません。未設定または読み込み失敗の場合は、スートの紋章とグラデーションを表示します。

現在は `public/cards/rank-<ランク>.webp` の13種を同ランクの4スートで共有し、`JOKER-1.webp` / `JOKER-2.webp` は個別の絵を使います（計15種）。同じ絵の再ダウンロードを避けるため、IDごとの画像複製はしません。

カードは `.card[data-card-id][data-suit][data-rank][data-rarity]`。直下に `.card-corner`（`.card-rank` と `.card-suit`）、`.card-rarity`、`.card-art`（`.card-emblem` と任意の `img`）、`.card-name`、`.card-title` があります。手札は `button`、場は `div`。絵は `object-fit: cover` なので端が切れる場合があります。

## テーマ変数

`src/theme.css` の `:root` で定義します。

- 台とパネル: `--page`、`--panel`、`--table`、`--line`、`--radius`。
- 文字と操作: `--text`、`--muted`、`--accent`、`--accent-ink`。
- カード: `--card-surface`、`--card-border`、`--card-width`、`--card-height`。
- スート別: `--suit-spades`、`--suit-hearts`、`--suit-diamonds`、`--suit-clubs`、`--suit-joker`。カード内では `--suit-color` に割り当てます。

手札は7列（幅360px以下は6列）の折り返しグリッドで、重ねずに全体を表示します。場は4枚以上なら1段に最大4枚が収まる幅へ縮め、5枚目以降は折り返します。横スワイプは不要です。変更時は選択状態、操作不可状態、画面端のセーフエリアが見えることをiPhone向けの幅で確認してください。
