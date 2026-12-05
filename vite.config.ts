import { defineConfig } from 'vite'

const version = Date.now().toString()

export default defineConfig({
  base: '/tcg-daifugo/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [{
    name: 'app-version',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) })
    },
  }],
})
