# tcg-daifugo

TCG風のカードで遊ぶ、iPhone向けの大富豪Webアプリです。あなたとCPU 3人で対戦します。

- 公開先: [大富豪カードバトル](https://undercerberus.github.io/tcg-daifugo/)（GitHub Pages有効化・デプロイ後）
- 遊び方: 一覧の手札をタップで選択し「出す」か「パス」。選択したカードは金色の枠とチェックで表示されます。対戦後は「次のラウンドへ」で、前回の順位に応じてカードを交換して続けられます。
- ホーム画面から遊ぶ: iPhoneのSafariで開き、共有メニューから「ホーム画面に追加」を選びます。

## 開発

Node.js 24を使います。`npm ci` で依存を入れ、`npm run dev` で起動したら <http://localhost:5173/tcg-daifugo/> を開きます。`npm test` はルールのテスト、`npm run build` は型チェックと公開用ビルドです。公開先はリポジトリの Settings → Pages → Source で **GitHub Actions** を選ぶと、`main` への更新時にデプロイします。

画面・カード絵の差し込み先は [UI契約](docs/UI_CONTRACT.md) を参照してください。
