'use client'

import { useEffect } from 'react'
import { AlertTriangle, RotateCcw } from 'lucide-react'

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Keep the diagnostic detail in the browser console; do not expose stack traces in the UI.
    console.error('HEILOS IQ workspace error:', error)
  }, [error])

  return (
    <main className="route-error">
      <div className="route-error-mark"><AlertTriangle size={22} /></div>
      <p className="eyebrow-small">WORKSPACE ERROR</p>
      <h1>This view could not be loaded.</h1>
      <p>Your saved local demonstration records have not been intentionally changed. Try loading the view again.</p>
      {error.digest && <small>Reference: {error.digest}</small>}
      <button type="button" onClick={() => reset()}><RotateCcw size={15} /> Try again</button>
    </main>
  )
}
