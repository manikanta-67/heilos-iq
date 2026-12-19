import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { formatCommitmentDue, getCommitmentTiming } from '@/lib/commitment-logic'
import { isActiveConflictRecord, isNeedsReviewRecord, isOpenCommitmentStatus, isResolvedStatus } from '@/lib/metrics'

/** Local-only assistant responses for the HEILOS IQ frontend preview. */
export type DemoChatTurn = { role: 'user' | 'assistant'; content: string }
export type DemoAssistantContext = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
}

function summarizeWorkspace(context?: DemoAssistantContext) {
  if (!context) {
    return 'This is a fictional sample workspace snapshot dated 18 December 2026. It contains example customer, case and commitment records for demonstration.'
  }
  const openCases = context.records.filter((record) => !isResolvedStatus(record.status)).length
  const openCommitments = context.commitments.filter((item) => isOpenCommitmentStatus(item.status)).length
  const overdue = context.commitments.filter((item) => getCommitmentTiming(item) === 'overdue')
  const review = context.records.filter(isNeedsReviewRecord)
  return `The current fictional browser workspace contains ${context.customers.length} customer profiles, ${openCases} open case records, ${openCommitments} active commitments, ${overdue.length} overdue promises and ${review.length} records marked for evidence or conflict review. Sample snapshot: 18 December 2026.`
}

export async function getDemoAssistantReply(
  question: string,
  _history: DemoChatTurn[] = [],
  context?: DemoAssistantContext,
): Promise<string> {
  // Small delay to make the local demonstration feel like a real request lifecycle.
  await new Promise((resolve) => window.setTimeout(resolve, 450))
  const normalized = question.toLowerCase()
  const summary = summarizeWorkspace(context)

  if (normalized.includes('overdue') || normalized.includes('promise') || normalized.includes('commitment')) {
    const overdue = context?.commitments.filter((item) => getCommitmentTiming(item) === 'overdue') ?? []
    const list = overdue.length
      ? overdue.map((item) => `${item.promise} for ${item.customer} (${item.owner}, due ${formatCommitmentDue(item)})`).join('; ')
      : 'No commitments are currently marked overdue in the local workspace.'
    return `Demo response — ${summary} ${list} These are local demonstration records, not live customer data.`
  }
  if (normalized.includes('evidence') || normalized.includes('resolution') || normalized.includes('verify')) {
    const reviewItems = context?.records.filter(isNeedsReviewRecord) ?? []
    const records = reviewItems.length
      ? reviewItems.slice(0, 4).map((item) => `${item.id}: ${item.title} (${item.status}) · sources: ${item.sources?.join(', ') ?? 'none attached'}`).join('; ')
      : 'No case records are currently flagged for evidence review.'
    return `Demo response — ${records}. A supplied document is not proof of an outcome by itself; a human reviewer must validate the source. ${summary}`
  }
  if (normalized.includes('contradiction') || normalized.includes('conflict') || normalized.includes('warranty')) {
    const conflicts = context?.records.filter(isActiveConflictRecord) ?? []
    const conflictSummary = conflicts.length
      ? conflicts.map((item) => `${item.customer} · ${item.id} · ${item.title}`).join('; ')
      : 'There are no active conflict-marked case records in the local workspace.'
    return `Demo response — ${conflictSummary}. Preserve both original statements and have an owner or policy reviewer confirm which source is effective.`
  }
  if (normalized.includes('customer') || normalized.includes('history')) {
    const customerSummary = context?.customers.map((item) => `${item.name} (${item.health}, owner ${item.owner})`).join('; ')
      ?? 'Marlow & Finch, Northstar Supply, Sable House and Alder & Ash'
    return `Demo response — customer portfolio: ${customerSummary}. Open a customer record to inspect its linked cases and commitments. ${summary}`
  }
  if (normalized.includes('case') || normalized.includes('attention') || normalized.includes('today')) {
    const cases = context?.records.slice(0, 4).map((item) => `${item.id} · ${item.customer} · ${item.status}`).join('; ')
      ?? 'RI-2048 · Marlow & Finch · Needs review'
    return `Demo response — current case records: ${cases}. Review the linked evidence and commitment before making a customer-facing assurance. ${summary}`
  }
  return `I can help interpret the fictional records shown in this frontend preview, but I do not have access to a live model or customer system. Try asking about overdue commitments, resolution evidence, customer history or contradictions. ${summary}`
}
