'use client'

import { useEffect, useMemo, useState } from 'react'
import type { CommitmentRecord } from '@/lib/demo-data'
import { formatCommitmentDue } from '@/lib/commitment-logic'
import { deriveCommitmentDistribution, getCommitmentBandKey, type CommitmentBandKey } from '@/lib/metrics'

const COLOURS: Record<CommitmentBandKey, string> = {
  'awaiting-approval': 'var(--brass)',
  active: 'var(--sage)',
  overdue: 'var(--copper)',
  completed: 'var(--orange)',
  cancelled: 'var(--border-strong)',
  'missing-deadline': 'var(--muted-ink)',
  'invalid-deadline': 'var(--danger, var(--copper))',
}
export function CommitmentDistributionChart({ commitments }: { commitments: CommitmentRecord[] }) {
  const [selectedBand, setSelectedBand] = useState<CommitmentBandKey | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])
  const bands = useMemo(() => deriveCommitmentDistribution(commitments, now), [commitments, now])
  const total = commitments.length
  const openCount = commitments.filter((item) => !['awaiting-approval', 'completed', 'cancelled'].includes(getCommitmentBandKey(item, now))).length
  const circumference = 2 * Math.PI * 48
  const segments = useMemo(() => {
    let offset = 0
    return bands.map((band) => {
      const length = total ? (band.count / total) * circumference : 0
      const item = { ...band, length, offset }
      offset += length
      return item
    })
  }, [bands, total, circumference])
  const selected = bands.find((band) => band.key === selectedBand) ?? null
  const selectedItems = selectedBand ? commitments.filter((item) => getCommitmentBandKey(item, now) === selectedBand) : []

  return <div className="commitment-distribution-chart">
    <div className="commitment-distribution-visual">
      <svg viewBox="0 0 132 132" role="img" aria-label={`Commitment status distribution across ${total} records: ${bands.map((band) => `${band.label} ${band.count}`).join('; ')}`}>
        <circle cx="66" cy="66" r="48" fill="none" stroke="var(--surface-line)" strokeWidth="17" />
        {segments.filter((item) => item.count > 0).map((item) => <circle key={item.key} cx="66" cy="66" r="48" fill="none" stroke={COLOURS[item.key]} strokeWidth={selectedBand === item.key ? 21 : 17} strokeDasharray={`${item.length} ${Math.max(0, circumference - item.length)}`} strokeDashoffset={-item.offset} transform="rotate(-90 66 66)"><title>{`${item.label}: ${item.count} (${item.percentage}%)`}</title></circle>)}
        <text x="66" y="62" textAnchor="middle" className="commitment-chart-total">{openCount}</text>
        <text x="66" y="78" textAnchor="middle" className="commitment-chart-caption">open</text>
      </svg>
      {total === 0 && <span className="commitment-chart-empty">No data</span>}
    </div>
    <div className="commitment-distribution-content">
      <div className="commitment-distribution-legend" aria-label="Commitment status categories">
        {bands.map((band) => <button key={band.key} type="button" aria-pressed={selectedBand === band.key} className={selectedBand === band.key ? 'selected' : ''} onClick={() => setSelectedBand((current) => current === band.key ? null : band.key)}>
          <i style={{ background: COLOURS[band.key] }} />
          <span>{band.label}</span><strong>{band.count}</strong><small>{band.percentage}%</small>
        </button>)}
      </div>
      <div className="commitment-distribution-detail" aria-live="polite">
        {selected ? <><strong>{selected.label}</strong><span>{selected.count} of {total} commitments · {selected.percentage}%</span>{selectedItems.length ? <><ul>{selectedItems.slice(0, 3).map((item, index) => <li key={`${item.customer}-${item.promise}-${item.dueAt ?? item.due}-${index}`}><b>{item.customer}</b> · {item.promise} · {formatCommitmentDue(item)}</li>)}</ul>{selectedItems.length > 3 && <small>Showing 3 of {selectedItems.length} matching commitments.</small>}</> : <p>No commitments in this category.</p>}</> : <p>Select a status to inspect the commitments counted in that segment.</p>}
      </div>
    </div>
  </div>
}
