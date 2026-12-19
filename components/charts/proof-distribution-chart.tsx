'use client'

import { useMemo, useState } from 'react'
import type { RecordRow } from '@/lib/demo-data'
import { deriveResolutionProofDistribution, getResolutionProofStatus, type ResolutionProofStatus } from '@/lib/metrics'

const BAND_COLOURS: Record<ResolutionProofStatus, string> = {
  suggested: 'var(--muted-ink)',
  attempted: 'var(--brass)',
  failed: 'var(--copper)',
  unverified: 'var(--orange)',
  verified: 'var(--sage)',
}

export function ProofDistributionChart({ records, compact = false }: { records: RecordRow[]; compact?: boolean }) {
  const distribution = useMemo(() => deriveResolutionProofDistribution(records), [records])
  const [selectedBand, setSelectedBand] = useState<ResolutionProofStatus | null>(null)
  const total = records.length
  const circumference = 2 * Math.PI * 49
  const segments = useMemo(() => {
    let offset = 0
    return distribution.map((band) => {
      const length = total ? (band.count / total) * circumference : 0
      const segment = { ...band, length, offset }
      offset += length
      return segment
    })
  }, [distribution, circumference, total])
  const selected = distribution.find((band) => band.key === selectedBand) ?? null
  const selectedRecords = useMemo(() => selectedBand
    ? records.filter((record) => getResolutionProofStatus(record) === selectedBand)
    : [], [records, selectedBand])

  return <div className={`proof-distribution-chart${compact ? ' compact' : ''}`}>
    <div className="proof-chart-visual">
      <svg viewBox="0 0 136 136" role="img" aria-label={total
        ? `Resolution proof ladder across ${total} case records: ${distribution.map((band) => `${band.label} ${band.count}, ${band.percentage} percent`).join('; ')}`
        : 'No case records are available for the resolution proof chart'}>
        <circle cx="68" cy="68" r="49" fill="none" stroke="var(--surface-line)" strokeWidth="18" />
        {segments.filter((segment) => segment.count > 0).map((segment) => <circle
          key={segment.key}
          cx="68" cy="68" r="49"
          fill="none"
          stroke={BAND_COLOURS[segment.key]}
          strokeWidth={selectedBand === segment.key ? 22 : 18}
          strokeDasharray={`${segment.length} ${Math.max(0, circumference - segment.length)}`}
          strokeDashoffset={-segment.offset}
          transform="rotate(-90 68 68)"
        ><title>{`${segment.label}: ${segment.count} records (${segment.percentage}%)`}</title></circle>)}
        <text x="68" y="64" textAnchor="middle" className="proof-chart-total">{records.length}</text>
        <text x="68" y="81" textAnchor="middle" className="proof-chart-caption">case records</text>
      </svg>
      {records.length === 0 && <span className="proof-chart-empty">No data</span>}
    </div>
    <div className="proof-chart-content">
      <div className="proof-chart-legend" aria-label="Resolution proof categories">
        {distribution.map((band) => <button
          key={band.key}
          type="button"
          className={`proof-chart-legend-item${selectedBand === band.key ? ' selected' : ''}`}
          aria-pressed={selectedBand === band.key}
          onClick={() => setSelectedBand((current) => current === band.key ? null : band.key)}
        >
          <span className="proof-chart-swatch" style={{ background: BAND_COLOURS[band.key] }} />
          <span className="proof-chart-label">{band.label}</span>
          <strong>{band.count}</strong>
          <small>{band.percentage}%</small>
        </button>)}
      </div>
      <div className="proof-chart-inspector" aria-live="polite">
        {selected ? <>
          <strong>{selected.label}</strong>
          <span>{selected.count} of {records.length} records · {selected.percentage}%</span>
          {selectedRecords.length > 0 ? <ul>{selectedRecords.slice(0, compact ? 2 : 4).map((record) => <li key={record.id}><b>{record.id}</b> · {record.title}</li>)}</ul> : <p>No records in this category.</p>}
          {selectedRecords.length > (compact ? 2 : 4) && <small>Showing {compact ? 2 : 4} of {selectedRecords.length} matching records.</small>}
        </> : <p>Select a category to inspect the records counted in that segment.</p>}
      </div>
    </div>
  </div>
}
