import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

const offlineAssetManifest = () => ({
  name: 'farmabis-offline-assets',
  generateBundle(this: { emitFile: (asset: { type: 'asset'; fileName: string; source: string }) => void }, _options: unknown, bundle: Record<string, unknown>) {
    const assets = Object.keys(bundle).filter((fileName) => fileName.startsWith('assets/') && /\.(?:js|css|svg|png|webp|woff2)$/.test(fileName)).map((fileName) => `/${fileName}`)
    this.emitFile({ type: 'asset', fileName: 'precache-manifest.json', source: JSON.stringify(assets) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), offlineAssetManifest()],
})
