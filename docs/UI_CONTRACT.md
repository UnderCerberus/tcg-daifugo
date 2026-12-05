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
