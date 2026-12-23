#!/usr/bin/env node
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const basePath = '/heilos-iq'
const stagingRoot = await mkdtemp(join(tmpdir(), 'heilos-iq-pages-'))
const outputRoot = join(repositoryRoot, 'out')

const excluded = new Set([
  '.git', '.github', '.next', 'node_modules', 'out', 'dist', 'coverage',
  'test-results', 'playwright-report', '.turbo', '.vercel',
])

function shouldCopy(source) {
  const relativePath = relative(repositoryRoot, source).split(sep).join('/')
  if (!relativePath) return true
  if (excluded.has(relativePath) || [...excluded].some((name) => relativePath.startsWith(name + '/'))) return false
  if (relativePath === 'app/api' || relativePath.startsWith('app/api/')) return false
  if (relativePath === 'proxy.ts') return false
  const name = basename(relativePath)
  if (name.startsWith('.env') && name !== '.env.example') return false
  return true
}

async function replaceExactlyOnce(path, before, after) {
  const source = await readFile(path, 'utf8')
  if (!source.includes(before)) throw new Error(`Expected static-preview rewrite was not found in ${relative(repositoryRoot, path)}`)
  await writeFile(path, source.replace(before, after), 'utf8')
}

try {
  console.log('Preparing an isolated frontend-only build copy. Repository API/backend files are not modified.')
  await cp(repositoryRoot, stagingRoot, { recursive: true, filter: shouldCopy })
  // Install inside the isolated workspace so every pnpm package link stays inside
  // Turbopack's project root. The frozen lockfile prevents dependency drift.
  const command = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  const install = spawnSync(command, ['install', '--frozen-lockfile'], {
    cwd: stagingRoot,
    stdio: 'inherit',
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    shell: process.platform === 'win32',
  })
  if (install.error) throw install.error
  if (install.status !== 0) throw new Error(`Isolated Pages dependency installation failed with exit code ${install.status ?? 'unknown'}.`)

  // GitHub Pages serves files, not a Next.js server. Remove API routes and the
  // request proxy only from this temporary preview copy; the source repo keeps them.
  await rm(join(stagingRoot, 'app', 'api'), { recursive: true, force: true })
  await rm(join(stagingRoot, 'proxy.ts'), { force: true })
  // The root loading.tsx wraps the entire static homepage in Suspense. That makes
  // GitHub Pages show a full-screen fallback before revealing already-built HTML.
  // Keep this loading UI on the Render app, but omit it from the static export copy.
  await rm(join(stagingRoot, 'app', 'loading.tsx'), { force: true })

  const staticLayout = `import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import Script from 'next/script'
import './globals.css'

export const metadata: Metadata = {
  title: 'HEILOS IQ — Evidence-Backed Continuity Intelligence',
  description: 'Remember. Understand. Verify. Improve. HEILOS IQ connects customer history, commitments and evidence.',
  applicationName: 'HEILOS IQ',
  icons: { icon: '/heilos-iq/heilos-iq-icon.png', apple: '/heilos-iq/heilos-iq-icon.png' },
  generator: 'HEILOS.TECH',
  appleWebApp: { capable: true, title: 'HEILOS IQ', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#FFFFFF',
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased font-sans">
        <Script src="/heilos-iq/theme-init.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  )
}
`
  await writeFile(join(stagingRoot, 'app', 'layout.tsx'), staticLayout, 'utf8')

  // next/image does not add basePath to literal public-file paths.
  await replaceExactlyOnce(
    join(stagingRoot, 'components', 'recall-dashboard.tsx'),
    'src="/heilos-iq-logo.webp"',
    'src="/heilos-iq/heilos-iq-logo.webp"',
  )
  await replaceExactlyOnce(
    join(stagingRoot, 'components', 'recall-dashboard.tsx'),
    'src="/heilos-iq-icon.png"',
    'src="/heilos-iq/heilos-iq-icon.png"',
  )

  const staticConfig = `/** GitHub Pages frontend preview build; the full app config remains in the repository. */
const nextConfig = {
  output: 'export',
  basePath: '/heilos-iq',
  trailingSlash: true,
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  // Main-branch type issues remain covered by the separate repository quality workflow.
  // This isolated UI-only preview does not alter or weaken the production app configuration.
  typescript: { ignoreBuildErrors: true },
}
export default nextConfig
`
  await writeFile(join(stagingRoot, 'next.config.mjs'), staticConfig, 'utf8')

  console.log('Building the existing HEILOS IQ homepage as a static preview.')
  const build = spawnSync(command, ['exec', 'next', 'build'], {
    cwd: stagingRoot,
    stdio: 'inherit',
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    shell: process.platform === 'win32',
  })
  if (build.error) throw build.error
  if (build.status !== 0) throw new Error(`Next.js static export failed with exit code ${build.status ?? 'unknown'}.`)

  const generated = join(stagingRoot, 'out')
  const htmlPath = join(generated, 'index.html')
  const html = await readFile(htmlPath, 'utf8')
  if (!html.includes('HEILOS IQ') || !html.includes('/heilos-iq/_next/')) {
    throw new Error('Static export verification failed: expected HEILOS IQ title and base-path assets in index.html.')
  }
  await readdir(join(generated, '_next', 'static'))
  await writeFile(join(generated, '.nojekyll'), '', 'utf8')

  await rm(outputRoot, { recursive: true, force: true })
  await cp(generated, outputRoot, { recursive: true })
  console.log('GitHub Pages frontend artifact created at ./out')
  console.log('Preview URL: https://manikanta-67.github.io/heilos-iq/')
  console.log('Note: this static frontend calls the Render server for the Gemini + Hindsight synthetic demo; tenant sign-in and production customer records remain disabled until the Neon application cutover is complete.')
} finally {
  await rm(stagingRoot, { recursive: true, force: true })
}
