import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'node:path'

// 英文版（VITE_EDITION=en）构建时从 dist/ 与 Workbox precache 中剔除的 8 首非自然曲目
// 仅保留 7 首真实自然白噪音 MP3（rain/rain2/ocean + weapp-music/bird|fire|ocean|rain）
const EN_EXCLUDED_AUDIO_FILES = [
  'canon.mp3',
  'fate.mp3',
  'fivehundred.mp3',
  'hometown.mp3',
  'mariage.mp3',
  'pipa.mp3',
  'weapp-music/peaceful.mp3',
  'weapp-music/symphony.mp3',
] as const

function createEditionPlugin(isEn: boolean, appName: string): Plugin {
  let outDir = 'dist'

  const pruneExcludedAudio = () => {
    if (!isEn) return
    const resolvedOut = path.resolve(process.cwd(), outDir)
    for (const rel of EN_EXCLUDED_AUDIO_FILES) {
      const target = path.join(resolvedOut, rel)
      if (fs.existsSync(target)) {
        fs.rmSync(target, { force: true })
      }
    }
  }

  return {
    name: 'habit-edition-plugin',
    configResolved(config) {
      outDir = config.build.outDir || 'dist'
    },
    transformIndexHtml(html) {
      let next = html.replace(/<title>[^<]*<\/title>/i, `<title>${appName}</title>`)
      if (isEn) {
        next = next.replace(/<html\s+lang="[^"]*"/i, '<html lang="en"')
      }
      return next
    },
    writeBundle() {
      pruneExcludedAudio()
    },
    closeBundle() {
      pruneExcludedAudio()
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const rawEdition = (process.env.VITE_EDITION || env.VITE_EDITION || 'cn').trim().toLowerCase()
  const isEn = rawEdition === 'en'
  const customAppName = (process.env.VITE_APP_NAME || env.VITE_APP_NAME || '').trim()
  const appName = customAppName || (isEn ? 'PaperHabit' : '打卡番茄钟')
  const shortName = customAppName || (isEn ? 'PaperHabit' : '打卡')
  const description = isEn
    ? 'Paper-style habit tracker, Pomodoro focus timer, goals, and countdowns.'
    : '打卡番茄钟应用'

  return {
    plugins: [
      react(),
      tailwindcss(),
      createEditionPlugin(isEn, appName),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
        workbox: {
          globIgnores: [
            '**/mediapipe/**',
            ...(isEn ? EN_EXCLUDED_AUDIO_FILES.map((file) => `**/${file}`) : []),
          ],
        },
        manifest: {
          name: appName,
          short_name: shortName,
          description,
          lang: isEn ? 'en' : 'zh-CN',
          theme_color: '#6366f1',
          background_color: '#fff9e8',
          display: 'standalone',
          icons: [
            {
              src: 'icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
          ],
        },
      }),
    ],
  }
})
