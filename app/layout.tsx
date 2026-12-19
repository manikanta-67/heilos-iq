import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import Script from 'next/script'
import { headers } from 'next/headers'
import './globals.css'

export const metadata: Metadata = {
  title: 'HEILOS IQ — Evidence-Backed Continuity Intelligence',
  description: 'Remember. Understand. Verify. Improve. HEILOS IQ connects customer history, commitments and evidence.',
  applicationName: 'HEILOS IQ',
  icons: { icon: '/heilos-iq-icon.png', apple: '/heilos-iq-icon.png' },
  generator: 'HEILOS.TECH',
  appleWebApp: { capable: true, title: 'HEILOS IQ', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: '#FFFFFF',
}

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // A request nonce is supplied by proxy.ts and also opts the SaaS shell into
  // dynamic rendering, which is required for per-response CSP nonces.
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased font-sans">
        {/* Apply the saved/system theme before hydration to avoid a flash of the wrong palette. */}
        <Script src="/theme-init.js" strategy="beforeInteractive" nonce={nonce} />
        {children}
      </body>
    </html>
  )
}
