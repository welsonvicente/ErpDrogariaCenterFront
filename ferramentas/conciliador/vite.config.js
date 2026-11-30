import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { copyFileSync, cpSync, existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * Dois jeitos de gerar este app:
 *
 *  - padrão (`npm run build`): o app independente, com PWA/offline, na raiz do site (VITE_BASE_PATH muda a base).
 *  - `--mode embutido` (`npm run build:embutido`): a versão que roda DENTRO do PharmaMind, num iframe da tela
 *    Gestão → Conciliador. Sai direto em `frontend/public/gestao/conciliador/`, sem service worker nem manifesto
 *    (o PharmaMind já é o app; um service worker aqui guardaria versões antigas em cache) e sem os ícones do PWA.
 */
const PASTA_DO_EMBUTIDO = '../../public/gestao/conciliador'
const BASE_DO_EMBUTIDO = '/gestao/conciliador/'

function baseDe(modo) {
  if (modo === 'embutido') return BASE_DO_EMBUTIDO
  const configurada = process.env.VITE_BASE_PATH || '/'
  return `/${configurada.replace(/^\/+|\/+$/g, '')}${configurada === '/' ? '' : '/'}`
}

/** Versão embutida: tira do HTML o que só faz sentido no app instalável (manifesto e ícones do PWA). */
function semPwaNoHtml() {
  return {
    name: 'sem-pwa-no-html',
    transformIndexHtml(html) {
      return html.replace(/\s*<link rel="(manifest|icon|apple-touch-icon)"[^>]*>/g, '').replace(/\s*<meta name="apple-mobile-web-app-[^>]*>/g, '')
    },
  }
}

function spaFallback(modo) {
  return {
    name: 'spa-fallback',
    closeBundle() {
      // O projeto fica em uma pasta sincronizada pelo OneDrive. Nessa situacao
      // o Vite pode ignorar arquivos publicos marcados como reparse point.
      // Copie-os explicitamente para garantir logo, fundo e (no app independente) PWA e redirects.
      const publicDir = resolve('public')
      const distDir = resolve(modo === 'embutido' ? PASTA_DO_EMBUTIDO : 'dist')
      if (existsSync(publicDir)) cpSync(publicDir, distDir, { recursive: true, force: true })
      if (modo === 'embutido') {
        // Nada de PWA, de service worker ou de regra de redirecionamento dentro do PharmaMind.
        for (const sobra of ['sw.js', 'manifest.webmanifest', '_redirects', 'pwa']) rmSync(resolve(distDir, sobra), { recursive: true, force: true })
        return
      }
      const indexFile = resolve('dist/index.html')
      if (existsSync(indexFile)) copyFileSync(indexFile, resolve('dist/404.html'))
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: baseDe(mode),
  plugins: [react(), tailwindcss(), ...(mode === 'embutido' ? [semPwaNoHtml()] : []), spaFallback(mode)],
  build: mode === 'embutido' ? { outDir: PASTA_DO_EMBUTIDO, emptyOutDir: true } : {},
}))
