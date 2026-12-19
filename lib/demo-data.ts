/** Shared fictional records used by the frontend-only HEILOS IQ demonstration. */
export type Tone = 'sage' | 'brass' | 'copper' | 'neutral'

export type ResolutionProofStatus = 'suggested' | 'attempted' | 'failed' | 'unverified' | 'verified'
export type TroubleshootingAttemptOutcome = 'attempted' | 'failed' | 'unverified'
export type TroubleshootingAttempt = {
  id: string
  at: string
  actor: string
  action: string
  outcome: TroubleshootingAttemptOutcome
  detail: string
  evidenceRefs?: string[]
}

export type ConflictReviewOutcome = 'superseded' | 'not-a-conflict' | 'confirmed-conflict' | 'insufficient-evidence'
export type ConflictReviewDecision = {
  id: string
  outcome: ConflictReviewOutcome
  reviewer: string
  reviewedAt: string
  rationale: string
  selectedSourceRef?: string
}

export type RecordRow = {
  id: string
  title: string
  customer: string
  detail: string
  owner: string
  status: string
  tone: Tone
  date: string
  /** ISO timestamp of the latest saved update; absent on legacy seeded rows. */
  updatedAt?: string
  /** Legacy evidence-strength score retained for compatibility with earlier snapshots. */
  proofLevel?: 0 | 1 | 2 | 3 | 4
  /** Explicit resolution proof state used by the five-step Resolution Proof Ladder. */
  resolutionProofStatus?: ResolutionProofStatus
  /** Human confirmation metadata required before a record may be counted as verified. */
  proofConfirmedBy?: string | null
  proofConfirmedAt?: string | null
  /** Structured troubleshooting history; absent means no attempt history is recorded. */
  attempts?: TroubleshootingAttempt[]
  sources?: string[]
  /** Human review history for conflict handling in the local demonstration. */
  conflictReviews?: ConflictReviewDecision[]
}

export type CustomerRecord = {
  name: string
  initials: string
  tier: string
  cases: string
  health: string
  tone: Tone
  last: string
  owner: string
  email?: string
  phone?: string
}

export type CommitmentRecord = {
  promise: string
  customer: string
  owner: string
  due: string
  /** ISO-8601 instant; optional for compatibility with older browser snapshots. */
  dueAt?: string
  status: string
  tone: Tone
  /** Approval state for candidate promises; omitted on legacy records means approved unless status says awaiting review. */
  approvalStatus?: 'pending' | 'approved' | 'rejected'
  approvalActor?: string
  approvalAt?: string
  approvalNote?: string
}

export const demoSnapshotLabel = '18 Dec 2026'

export const records: RecordRow[] = [
  { id: 'RI-2048', title: 'Replacement shipment confirmation', customer: 'Marlow & Finch', detail: 'Shipment 8831 · customer asked for a delivery window', owner: 'Nina Patel', status: 'Needs review', tone: 'copper', resolutionProofStatus: 'suggested', date: 'Today, 10:42 AM', updatedAt: '2026-12-18T10:42:00+05:30', attempts: [
    { id: 'ATT-RI2048-01', at: '2026-12-17T09:15:00+05:30', actor: 'Nina Patel', action: 'Requested carrier status scan', outcome: 'failed', detail: 'The carrier portal returned no current acceptance scan. Delivery remains unverified.' },
    { id: 'ATT-RI2048-02', at: '2026-12-18T08:40:00+05:30', actor: 'Nina Patel', action: 'Checked replacement dispatch reference', outcome: 'unverified', detail: 'A dispatch reference was located, but no independent carrier event was available.' },
  ] },
  { id: 'RI-2039', title: 'Inspection report shared', customer: 'Northstar Supply', detail: 'Quality report attached · awaiting customer confirmation', owner: 'Alex Rivera', status: 'In progress', tone: 'sage', resolutionProofStatus: 'attempted', date: 'Today, 9:18 AM', updatedAt: '2026-12-18T09:18:00+05:30' },
  { id: 'RI-2033', title: 'Revised delivery date', customer: 'Sable House', detail: 'Carrier exception · revised date promised by support', owner: 'Jamie Kim', status: 'Due today', tone: 'brass', resolutionProofStatus: 'attempted', date: 'Yesterday, 4:06 PM', updatedAt: '2026-12-17T16:06:00+05:30' },
  { id: 'RI-2017', title: 'Account credit adjustment', customer: 'Marlow & Finch', detail: 'Credit memo issued · finance review requested', owner: 'Nina Patel', status: 'Evidence added', tone: 'sage', date: 'Yesterday, 1:31 PM', proofLevel: 2, resolutionProofStatus: 'unverified', sources: ['Credit memo · CM-728', 'Finance review request · FR-2017'], updatedAt: '2026-12-17T13:31:00+05:30' },
  { id: 'RI-1998', title: 'Warranty coverage clarification', customer: 'Alder & Ash', detail: 'Policy terms differ between two case notes', owner: 'Sam Okafor', status: 'Conflict found', tone: 'copper', date: 'Dec 17, 2:14 PM', proofLevel: 0, resolutionProofStatus: 'unverified', sources: ['Case note · Dec 16', 'Policy record · revision 4.2'], updatedAt: '2026-12-17T14:14:00+05:30' },
  { id: 'RI-1987', title: 'Replacement confirmed by customer', customer: 'Alder & Ash', detail: 'Customer email independently confirms the replacement was received', owner: 'Sam Okafor', status: 'Independently confirmed', tone: 'sage', date: 'Dec 17, 11:08 AM', proofLevel: 4, resolutionProofStatus: 'verified', proofConfirmedBy: 'Sam Okafor', proofConfirmedAt: '2026-12-17T11:08:00+05:30', sources: ['Customer confirmation email · Dec 17'], updatedAt: '2026-12-17T11:08:00+05:30' },
  { id: 'RI-1975', title: 'Account credit adjustment completed', customer: 'Marlow & Finch', detail: 'Finance event confirms that the approved credit was applied', owner: 'Nina Patel', status: 'Completed', tone: 'sage', date: 'Dec 16, 3:24 PM', proofLevel: 3, resolutionProofStatus: 'unverified', sources: ['Finance event · CM-728', 'Approval record · AUD-7728'], updatedAt: '2026-12-16T15:24:00+05:30' },
]

export const customers: CustomerRecord[] = [
  { name: 'Marlow & Finch', initials: 'MF', tier: 'Strategic', cases: '2 open · 1 resolved', health: 'Attention', tone: 'copper', last: '18 min ago', owner: 'Nina Patel', email: 'support@marlowfinch.example', phone: '+1 (202) 555-0112' },
  { name: 'Northstar Supply', initials: 'NS', tier: 'Enterprise', cases: '1 open · 0 resolved', health: 'Stable', tone: 'sage', last: '42 min ago', owner: 'Alex Rivera', email: 'operations@northstarsupply.example', phone: '+1 (202) 555-0134' },
  { name: 'Sable House', initials: 'SH', tier: 'Growth', cases: '1 open · 0 resolved', health: 'At risk', tone: 'brass', last: '1 hr ago', owner: 'Jamie Kim', email: 'service@sablehouse.example', phone: '+1 (202) 555-0172' },
  { name: 'Alder & Ash', initials: 'AA', tier: 'Strategic', cases: '1 open · 1 resolved', health: 'Review', tone: 'copper', last: 'Yesterday', owner: 'Sam Okafor', email: 'care@alderandash.example', phone: '+1 (202) 555-0190' },
]

export const commitments: CommitmentRecord[] = [
  { promise: 'Confirm replacement shipment', customer: 'Marlow & Finch', owner: 'N. Patel', due: 'Dec 18, 10:00 AM', dueAt: '2026-12-18T10:00:00+05:30', status: 'Open', tone: 'copper' },
  { promise: 'Send revised delivery window', customer: 'Sable House', owner: 'J. Kim', due: 'Dec 18, 4:00 PM', dueAt: '2026-12-18T16:00:00+05:30', status: 'In Progress', tone: 'brass' },
  { promise: 'Share inspection report', customer: 'Northstar Supply', owner: 'A. Rivera', due: 'Dec 19, 12:00 PM', dueAt: '2026-12-19T12:00:00+05:30', status: 'In Progress', tone: 'sage' },
  { promise: 'Apply service credit', customer: 'Marlow & Finch', owner: 'N. Patel', due: 'Dec 20, 5:00 PM', dueAt: '2026-12-20T17:00:00+05:30', status: 'Open', tone: 'neutral' },
  { promise: 'Confirm warranty terms', approvalStatus: 'pending', customer: 'Alder & Ash', owner: 'S. Okafor', due: 'Dec 21, 11:00 AM', dueAt: '2026-12-21T11:00:00+05:30', status: 'Awaiting review', tone: 'brass' },
  { promise: 'Warranty replacement confirmed', customer: 'Alder & Ash', owner: 'S. Okafor', due: 'Dec 17, 3:02 PM', dueAt: '2026-12-17T15:02:00+05:30', status: 'Completed', tone: 'sage' },
]
