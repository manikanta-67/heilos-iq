import Image from 'next/image'

export default function Loading() {
  return (
    <main className="route-loading" aria-live="polite" aria-busy="true">
      <Image src="/heilos-iq-logo.webp" alt="HEILOS IQ" width={201} height={86} priority />
      <span className="route-loading-bar" />
      <p>Preparing your continuity workspace…</p>
    </main>
  )
}
