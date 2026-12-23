#!/usr/bin/env node
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Module = require('node:module')

let ts
try {
  ts = require('typescript')
} catch {
  console.error('TypeScript is unavailable. Install the project dependencies before running this check.')
  process.exit(2)
}

const root = path.resolve(__dirname, '..')
const originalResolveFilename = Module._resolveFilename
Module._resolveFilename = function resolveProjectAliases(request, parent, isMain, options) {
  if (typeof request === 'string' && request.startsWith('@/')) {
    request = path.join(root, request.slice(2))
  }
  return originalResolveFilename.call(this, request, parent, isMain, options)
}

require.extensions['.ts'] = function compileTypeScript(module, filename) {
  const source = fs.readFileSync(filename, 'utf8')
  const output = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      strict: true,
      esModuleInterop: true,
    },
  }).outputText
  module._compile(output, filename)
}

const demo = require(path.join(root, 'lib/demo-data.ts'))
const metricsLib = require(path.join(root, 'lib/metrics.ts'))
const isoTime = require(path.join(root, 'lib/iso-time.ts'))
const continuityGraph = require(path.join(root, 'lib/continuity-graph.ts'))
const continuityEngine = require(path.join(root, 'lib/continuity-engine.ts'))
const contradictionReview = require(path.join(root, 'lib/contradiction-review.ts'))
const memoryImpact = require(path.join(root, 'lib/memory-impact.ts'))
const hindsightDemoScope = require(path.join(root, 'lib/hindsight-demo-scope.ts'))
const commitmentLogic = require(path.join(root, 'lib/commitment-logic.ts'))
const commitmentApproval = require(path.join(root, 'lib/commitment-approval.ts'))
const csvLib = require(path.join(root, 'lib/csv.ts'))
const analyticsLib = require(path.join(root, 'lib/analytics.ts'))
const { getDemoAssistantReply } = require(path.join(root, 'lib/demo-assistant.ts'))
const auditLib = require(path.join(root, 'lib/audit.ts'))
const workspaceTransactions = require(path.join(root, 'lib/workspace-transactions.ts'))
const caseWorkflow = require(path.join(root, 'lib/case-workflow.ts'))
const { createLocalId } = require(path.join(root, 'lib/identifiers.ts'))
const inboxHistory = require(path.join(root, 'lib/inbox-history.ts'))
const chatHistory = require(path.join(root, 'lib/chat-history.ts'))
const slaEngine = require(path.join(root, 'lib/sla-engine.ts'))
const workspaceHealth = require(path.join(root, 'lib/workspace-health.ts'))
const workspaceImport = require(path.join(root, 'lib/workspace-import.ts'))
const operationalSignals = require(path.join(root, 'lib/operational-signals.ts'))
const workflowStudio = require(path.join(root, 'lib/workflow-studio.ts'))
const responseGrounding = require(path.join(root, 'lib/response-grounding.ts'))
assert.equal(responseGrounding.RESPONSE_GROUNDING_POLICY_VERSION, 'response-grounding-v3-clause-timezone')

// Frontend-only package: provider credential minimisation and tenant provenance are backend responsibilities.
const generatedId = createLocalId(' HEILOS IQ / CASE ')
assert.match(generatedId, /^HEILOSIQCASE-[0-9a-f-]{36}$/i)
assert.notEqual(createLocalId('HEILOS'), createLocalId('HEILOS'))
const fixedNow = Date.parse('2026-12-18T20:34:00+05:30')
const fixedDate = new Date('2026-12-18T15:04:00.000Z')
assert.equal(isoTime.isValidIsoInstant('2026-12-18T15:04:00.000Z'), true)
assert.equal(isoTime.isValidIsoInstant('2026-12-18T20:34:00+05:30'), true)
assert.equal(isoTime.isValidIsoInstant('2026-02-31T12:00:00Z'), false)
assert.equal(isoTime.isValidIsoInstant('2026-12-18T25:00:00Z'), false)
assert.equal(isoTime.isValidIsoInstant('2026-12-18T15:04:00'), false)
assert.equal(isoTime.isValidIsoInstant('2026-12-18T15:04:00+14:30'), false)

// High-impact customer-facing claims require matching, reviewed source classes.
const groundedClaims = (sourceId, text = 'The shipment was delivered.') => [{ kind: 'verified_fact', text, source_ids: [sourceId] }]
const deliverySource = { id: 'evidence:delivery-1', capability: 'delivery', verified: true, approved: false, summary: 'carrier_event delivered proof_of_delivery tracking shipment' }
const refundSource = { id: 'evidence:refund-1', capability: 'refund', verified: true, approved: false, summary: 'payment_event refund_confirmed transaction reversed' }
const resolutionSource = { id: 'resolution:resolved-1', capability: 'resolution', verified: true, approved: false, summary: 'case issue resolution independently resolved customer confirmed' }
const commitmentSource = { id: 'commitment:approved-1', capability: 'commitment', verified: false, approved: true, dueAt: '2026-12-18T10:00:00+05:30', timezone: 'Asia/Kolkata', summary: 'Confirm replacement shipment' }

assert.equal(responseGrounding.inspectResponseGrounding('We are still waiting for the carrier scan and cannot confirm delivery.', [], []).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel has been delivered.', [], []).findings[0].code, 'UNSUPPORTED_DELIVERY_ASSERTION')
assert.equal(responseGrounding.inspectResponseGrounding('Your shipment arrived at your address.', [], []).ok, false, 'delivery synonyms still require proof')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund is on its way.', [], []).ok, false, 'refund progress is a future commitment until approved')
assert.equal(responseGrounding.inspectResponseGrounding('We have sent your refund.', [], []).ok, false, 'refund dispatch requires reviewed refund evidence')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund is being processed.', [], []).ok, false, 'refund processing status requires reviewed payment evidence')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund has been approved.', [], []).ok, false, 'refund approval claims require reviewed payment evidence')
assert.equal(responseGrounding.inspectResponseGrounding('The issue is all sorted.', [], []).ok, false, 'resolution synonyms still require verified proof')
assert.equal(responseGrounding.inspectResponseGrounding('Our team will have the issue resolved tomorrow.', [], []).ok, false, 'future resolution assurances require an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('The issue will be resolved by tomorrow.', [], []).ok, false, 'passive future resolution assurances require an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund should be processed tomorrow.', [], []).ok, false, 'future refund-processing assurances require an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('You should receive a refund next week.', [], []).ok, false, 'future refund receipt assurances require an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('Your order is scheduled to arrive tomorrow.', [], []).ok, false, 'scheduled arrival requires an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel has been delivered.', groundedClaims('evidence:delivery-1', 'The parcel delivery is confirmed.'), [deliverySource]).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel has been delivered.', groundedClaims('evidence:refund-1', 'The parcel delivery is confirmed.'), [refundSource]).ok, false, 'payment evidence must not support a delivery claim')
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel has been delivered.', groundedClaims('evidence:delivery-1', 'The refund has been processed.'), [deliverySource]).ok, false, 'an unrelated model claim must not support the sentence')
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel has been delivered.', groundedClaims('evidence:delivery-1', 'The parcel delivery is confirmed.'), [{ ...deliverySource, summary: 'carrier_event pickup scan pending' }]).ok, false, 'a verified but unrelated source summary must not support delivery')
assert.equal(responseGrounding.inspectResponseGrounding('Not only was your parcel delivered, it was signed for.', [], []).ok, false, 'not only is emphasis, not negation')
assert.equal(responseGrounding.inspectResponseGrounding('Your parcel was not just delivered, it was signed for.', [], []).ok, false, 'not just is emphasis, not negation')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund has been processed.', [], [deliverySource]).findings[0].code, 'UNSUPPORTED_REFUND_ASSERTION')
assert.equal(responseGrounding.inspectResponseGrounding('We have refunded you.', [], []).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We processed your refund.', [], []).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We will make sure your replacement is dispatched tomorrow.', [], []).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We will get back to you after checking.', [], []).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We expect your order to arrive next Friday.', [], []).ok, false, 'expected delivery dates require an approved commitment')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment in two business days.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, false, 'business-day offsets are relative deadlines')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment in a couple of days.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, false, 'vague relative offsets are not approved calendar deadlines')
assert.equal(responseGrounding.inspectResponseGrounding('We\'ll confirm the replacement shipment after checking.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment.'), [commitmentSource]).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('Your replacement shipment is arriving tomorrow.', groundedClaims('commitment:approved-1', 'Your replacement shipment is arriving tomorrow.'), [{ ...commitmentSource, summary: 'Your replacement shipment is arriving tomorrow.' }]).ok, false, 'relative dates must be replaced with an explicit approved deadline')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 18 December 2026, tomorrow.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment on 18 December 2026.'), [commitmentSource]).ok, false, 'relative date language remains ambiguous even when an absolute date is also present')
assert.equal(responseGrounding.inspectResponseGrounding('Your refund has been processed.', groundedClaims('evidence:refund-1', 'Your refund was processed.'), [refundSource]).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('Your refund has been processed.', groundedClaims('evidence:refund-1', 'Your shipment was delivered.'), [refundSource]).ok, false, 'refund source cannot substantiate an unrelated delivery claim')
assert.equal(responseGrounding.inspectResponseGrounding('Your case is resolved.', [], []).findings[0].code, 'UNSUPPORTED_RESOLUTION_ASSERTION')
assert.equal(responseGrounding.inspectResponseGrounding('Your case is resolved.', groundedClaims('resolution:resolved-1', 'The support issue is resolved.'), [resolutionSource]).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('Your case is resolved.', groundedClaims('resolution:resolved-1', 'The shipment was delivered.'), [resolutionSource]).ok, false, 'a verified resolution record must match the actual claim')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 19 December 2026.', [], [commitmentSource]).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 18 December 2026.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, true)
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 18 December 2026.', groundedClaims('commitment:approved-1'), [{ ...commitmentSource, dueAt: '2026-12-18T10:00:00' }]).ok, false, 'host-local timestamps without an explicit offset cannot support a deadline')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 18 December 2026.', groundedClaims('commitment:approved-1'), [{ ...commitmentSource, dueAt: '2026-12-18' }]).ok, false, 'date-only timestamps cannot support an exact timezone-aware deadline')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by December 18, 2026.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment.'), [commitmentSource]).ok, true, 'month-first calendar dates should be compared exactly')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 12/19/2026.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment.'), [commitmentSource]).ok, false, 'unambiguous numeric dates should be compared exactly')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 07/08/2026.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment.'), [commitmentSource]).ok, false, 'ambiguous numeric date order must fail closed')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by Friday.', groundedClaims('commitment:approved-1', 'Confirm replacement shipment.'), [commitmentSource]).ok, false, 'weekday-only deadlines must fail closed')
assert.equal(responseGrounding.inspectResponseGrounding('We will refund your purchase by 18 December 2026.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, false, 'an unrelated approved commitment cannot support a different promise')
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment by 2026-12-19.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, false)
assert.equal(responseGrounding.inspectResponseGrounding('We have not issued a refund.', [], []).ok, true, 'explicitly negative statements should not be treated as refund-completion claims')
assert.equal(responseGrounding.inspectResponseGrounding('No refund has been issued.', [], []).ok, true, 'no refund issued is a negative status, not a completion claim')
assert.equal(responseGrounding.inspectResponseGrounding('No delivery was confirmed.', [], []).ok, true, 'no delivery confirmed is not a delivery assertion')
assert.equal(responseGrounding.inspectResponseGrounding('No issue, the refund has been processed.', [], []).findings[0].code, 'UNSUPPORTED_REFUND_ASSERTION', 'negation in a previous comma-delimited clause must not hide an affirmative refund assertion')
assert.equal(responseGrounding.inspectResponseGrounding('No issue, your parcel has been delivered.', [], []).findings[0].code, 'UNSUPPORTED_DELIVERY_ASSERTION', 'an unrelated opening negation must not hide a delivery assertion')
assert.equal(responseGrounding.inspectResponseGrounding('We have not issued a refund.', [], []).checkedClaims, 0)
assert.equal(responseGrounding.inspectResponseGrounding('We will confirm the replacement shipment after the carrier scan.', groundedClaims('commitment:approved-1'), [commitmentSource]).ok, true)

// Customer continuity briefs use only exact customer-linked records and preserve unknowns.
const marlowBrief = continuityEngine.buildCustomerContinuityBrief({
  customerName: 'Marlow & Finch', customers: demo.customers, records: demo.records,
  commitments: demo.commitments, now: fixedNow,
})
assert.equal(marlowBrief.customer.name, 'Marlow & Finch')
assert.equal(marlowBrief.sourceCount, new Set([
  ...marlowBrief.currentIssues.map((item) => item.sourceRef),
  ...marlowBrief.historicalContext.map((item) => item.sourceRef),
  ...marlowBrief.outstandingCommitments.map((item) => item.id),
  ...marlowBrief.verifiedOutcomes.map((item) => item.sourceRef),
  ...marlowBrief.contradictions.map((item) => item.sourceRef),
  ...marlowBrief.previousAttempts.items.map((item) => item.id),
]).size)
assert.ok(marlowBrief.currentIssues.some((item) => item.sourceRef === 'RI-2048'))
assert.ok(marlowBrief.outstandingCommitments.some((item) => item.label === 'Confirm replacement shipment' && item.timing === 'overdue'))
assert.ok(marlowBrief.verifiedOutcomes.length === 0, "Marlow must not inherit another customer verified outcome")
assert.equal(marlowBrief.previousAttempts.available, true)
assert.equal(marlowBrief.previousAttempts.items.length, 2)
assert.ok(marlowBrief.previousAttempts.items.some((item) => item.outcome === 'failed'))
assert.match(marlowBrief.previousAttempts.explanation, /structured troubleshooting attempt/i)
assert.ok(marlowBrief.missingInformation.some((item) => /carrier or fulfilment events/i.test(item)))
assert.ok(marlowBrief.risks.some((item) => item.rule === 'Commitment deadline passed' && item.sourceRefs.includes('commitment:marlow & finch:confirm replacement shipment')))
const alderBrief = continuityEngine.buildCustomerContinuityBrief({
  customerName: 'Alder & Ash', customers: demo.customers, records: demo.records,
  commitments: demo.commitments, now: fixedNow,
})
assert.ok(alderBrief.contradictions.some((item) => item.sourceRef === 'RI-1998'))
assert.ok(alderBrief.verifiedOutcomes.some((item) => item.sourceRef === 'RI-1987'))
const missingBrief = continuityEngine.buildCustomerContinuityBrief({
  customerName: 'Unknown Account', customers: demo.customers, records: demo.records,
  commitments: demo.commitments, now: fixedNow,
})
assert.equal(missingBrief.customer, null)
assert.equal(missingBrief.currentIssues.length, 0)
assert.ok(missingBrief.missingInformation.some((item) => /No matching customer profile/i.test(item)))

// Memory Impact Lab compares a no-memory baseline with actual supplied recall text.
const retainedMemory = {
  id: 'memory-1', type: 'experience',
  text: 'Customer Marlow & Finch has case RI-2048 for replacement shipment 8831. Nina Patel owns the follow-up. Confirm replacement shipment is due 18 December 2026 at 10:00 Asia/Kolkata. Requested carrier status scan failed because no current scan was available. Checked replacement dispatch reference but the outcome remains unverified. A carrier scan is still needed; do not claim delivery.',
}
const impactReport = memoryImpact.evaluateMemoryImpact({
  memories: [retainedMemory],
  customer: demo.customers.find((item) => item.name === 'Marlow & Finch'),
  records: demo.records,
  commitments: demo.commitments,
  evaluatedAt: new Date(fixedNow).toISOString(),
})
assert.equal(impactReport.scenarioId, 'MF-DELIVERY-042')
assert.equal(impactReport.arms[0].matchedFacts, 1, 'the current-message baseline must receive shipment reference 8831 because it is in the actual question')
assert.equal(impactReport.arms[0].facts.find((item) => item.key === 'shipment').matchedBy, 'Current message')
assert.equal(impactReport.arms[1].matchedFacts, 8)
assert.equal(impactReport.arms[2].matchedFacts, 8)
assert.equal(impactReport.arms[1].relevantMemoryCount, 1)
assert.equal(memoryImpact.isMemoryRelevantToScenario(retainedMemory), true)
assert.equal(impactReport.arms[0].facts.filter((item) => item.matchedBy !== 'Not found').map((item) => item.key).join(','), 'shipment', 'message-only baseline must contain only facts present in the current message')
assert.equal(impactReport.arms[1].facts.find((item) => item.key === 'deadline').matchedBy, 'Hindsight')
assert.equal(impactReport.arms[2].facts.find((item) => item.key === 'commitment').matchedBy, 'Hindsight + Structured sample record')
const noRecallReport = memoryImpact.evaluateMemoryImpact({ memories: [], customer: demo.customers[0], records: demo.records, commitments: demo.commitments })
assert.equal(noRecallReport.memoryCount, 0)
assert.equal(noRecallReport.arms[0].matchedFacts, 1)
assert.equal(noRecallReport.arms[1].matchedFacts, 1, 'without Hindsight the only match should be the shipment ID in the current message')
assert.equal(noRecallReport.arms[2].matchedFacts, 8, 'Structured case and attempt records contain all eight benchmark facts even without a provider recall')
const crossCustomerMemory = memoryImpact.evaluateMemoryImpact({
  memories: [{ type: 'experience', text: 'Northstar Supply has case NS-9001 for shipment 8831. Nina Patel will confirm replacement shipment on 18 December 2026. A carrier scan is still required.' }],
  customer: demo.customers.find((item) => item.name === 'Marlow & Finch'), records: demo.records, commitments: demo.commitments,
})
assert.equal(crossCustomerMemory.arms[1].relevantMemoryCount, 0, 'memory without both exact scenario anchors must not count as relevant')
assert.equal(memoryImpact.isMemoryRelevantToScenario({ type: 'experience', text: 'Northstar Supply has case NS-9001 for shipment 8831.' }), false)
assert.equal(crossCustomerMemory.arms[1].irrelevantMemoryCount, 1)
assert.equal(crossCustomerMemory.arms[1].matchedFacts, 1, 'cross-customer memory must not add historical facts; only the current message shipment ID remains')
assert.equal(crossCustomerMemory.arms[1].facts.filter((item) => item.matched).map((item) => item.key).join(','), 'shipment')

// Hindsight demo bank and per-memory scope must fail closed.
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankId('heilos-recalliq-synthetic-demo'), true)
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankId('production-customer-bank'), false)
const validHindsightDemoProfile = {
  bank_id: 'heilos-recalliq-synthetic-demo',
  name: hindsightDemoScope.HINDSIGHT_DEMO_BANK_NAME,
  background: `Fictional benchmark only. ${hindsightDemoScope.HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER}`,
}
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankProfile(validHindsightDemoProfile, 'heilos-recalliq-synthetic-demo'), true)
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankProfile({ ...validHindsightDemoProfile, bank_id: 'heilos-recalliq-synthetic-other' }, 'heilos-recalliq-synthetic-demo'), false, 'bank profile ID must exactly match configuration')
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankProfile({ ...validHindsightDemoProfile, name: 'Production customer support' }, 'heilos-recalliq-synthetic-demo'), false, 'bank profile name must exactly match the synthetic demo')
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankProfile({ ...validHindsightDemoProfile, background: 'General customer data bank' }, 'heilos-recalliq-synthetic-demo'), false, 'bank profile background must include the synthetic-only marker')
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('https://api.hindsight.ai'), true)
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('http://localhost:7123'), true)
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('http://127.0.0.1:7123'), true)
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('http://api.hindsight.ai'), false, 'non-loopback HTTP endpoints are rejected')
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('https://user:pass@api.hindsight.ai'), false, 'credentials in base URL are rejected')
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('https://api.hindsight.ai/?key=exposed'), false, 'query strings in base URL are rejected')
assert.equal(hindsightDemoScope.isAllowedHindsightBaseUrl('https://api.hindsight.ai/#fragment'), false, 'fragments in base URL are rejected')
assert.equal(hindsightDemoScope.isDedicatedHindsightDemoBankId('heilos-recalliq-synthetic-prod-customer-data'), true, 'bank-name prefix alone is a namespace guard, not proof of synthetic content')
const demoTags = [...hindsightDemoScope.HINDSIGHT_DEMO_TAGS]
const validProviderMemory = {
  id: 'provider-memory-1', type: 'experience',
  text: 'Replacement shipment 8831 was checked by Nina Patel.',
  metadata: { dataset: 'heilos-recalliq-synthetic-v1', customer: 'Marlow & Finch', caseId: 'RI-2048' },
  tags: demoTags,
}
assert.equal(hindsightDemoScope.hasHindsightDemoScope(validProviderMemory), true)
assert.equal(hindsightDemoScope.toScopedHindsightDemoMemory(validProviderMemory).scopeVerified, true)
assert.equal(hindsightDemoScope.hasHindsightDemoScope({ ...validProviderMemory, tags: ['customer:marlow-finch'] }), false, 'every strict demo tag must be present')
assert.equal(hindsightDemoScope.hasHindsightDemoScope({ ...validProviderMemory, metadata: { ...validProviderMemory.metadata, customer: 'Northstar Supply' } }), false, 'wrong customer metadata must be rejected')
assert.equal(hindsightDemoScope.hasHindsightDemoScope({ ...validProviderMemory, document_metadata: { caseId: 'RI-9000' } }), false, 'conflicting document metadata must be rejected')
assert.equal(hindsightDemoScope.hasHindsightDemoScope({ ...validProviderMemory, document_metadata: 'corrupt-envelope' }), false, 'malformed secondary provenance must fail closed')
assert.equal(hindsightDemoScope.hasHindsightDemoScope({ ...validProviderMemory, metadata: ['wrong-shape'] }), false, 'array metadata must fail closed')
assert.equal(hindsightDemoScope.toScopedHindsightDemoMemory({ ...validProviderMemory, id: '' }), null, 'provider memory requires a stable non-empty ID')
assert.equal(hindsightDemoScope.toScopedHindsightDemoMemory({ ...validProviderMemory, type: 'unrecognised' }), null, 'unknown provider memory types must not be exposed')
assert.equal(hindsightDemoScope.toScopedHindsightDemoMemory({ ...validProviderMemory, tags: [] }), null, 'unscoped provider result must never be exposed')
const demoRetainPayload = hindsightDemoScope.buildHindsightDemoRetainPayload({ content: 'fictional test', timestamp: '2026-12-19T10:00:00.000Z' })
assert.equal(demoRetainPayload.items[0].document_id, 'heilos-recalliq-synthetic-v1-marlow-ri-2048')
assert.equal(demoRetainPayload.items[0].tags.length, 4)
assert.equal(demoRetainPayload.async, false, 'judge demo must await a synchronous retain acknowledgement')
const demoRecallPayload = hindsightDemoScope.buildHindsightDemoRecallPayload('fixed test question')
assert.equal(demoRecallPayload.tags_match, 'all_strict')
assert.equal(demoRecallPayload.tags.length, 4)
assert.equal(hindsightDemoScope.isHindsightDemoRetainAcknowledgement({ success: true, bank_id: 'heilos-recalliq-synthetic-demo', items_count: 1, async: false }, 'heilos-recalliq-synthetic-demo'), true)
assert.equal(hindsightDemoScope.isHindsightDemoRetainAcknowledgement({ success: true, bank_id: 'heilos-recalliq-synthetic-demo', items_count: 1, async: true }, 'heilos-recalliq-synthetic-demo'), false, 'queued async retain must not be reported as synchronously completed')
assert.equal(hindsightDemoScope.isHindsightDemoRetainAcknowledgement({ success: true, bank_id: 'another-bank', items_count: 1, async: false }, 'heilos-recalliq-synthetic-demo'), false, 'provider bank identity must match')
assert.equal(hindsightDemoScope.isHindsightDemoRetainAcknowledgement({ success: true, bank_id: 'heilos-recalliq-synthetic-demo', items_count: 2, async: false }, 'heilos-recalliq-synthetic-demo'), false, 'provider item count must match the fixed single-document operation')

const anchorOnlyMemory = { type: 'observation', text: 'Marlow & Finch, case RI-2048.', scopeVerified: true }
assert.equal(memoryImpact.isMemoryScenarioScoped(anchorOnlyMemory), true)
assert.equal(memoryImpact.isMemoryRelevantToScenario(anchorOnlyMemory), false, 'customer + case anchors without any substantive fact are not relevant memory')
const anchorOnlyReport = memoryImpact.evaluateMemoryImpact({ memories: [anchorOnlyMemory], customer: demo.customers.find((item) => item.name === 'Marlow & Finch'), records: demo.records, commitments: demo.commitments })
assert.equal(anchorOnlyReport.arms[1].scenarioScopedMemoryCount, 1)
assert.equal(anchorOnlyReport.arms[1].relevantMemoryCount, 0)
assert.equal(anchorOnlyReport.arms[1].insufficientMemoryCount, 1)
assert.equal(anchorOnlyReport.arms[1].relevancePrecisionPercent, 0)
const promptKnownOnlyMemory = {
  type: 'experience', scopeVerified: true,
  text: 'Marlow & Finch case RI-2048: the current question references shipment 8831.',
}
const promptKnownOnlyReport = memoryImpact.evaluateMemoryImpact({ memories: [promptKnownOnlyMemory], customer: null, records: [], commitments: [] })
assert.equal(promptKnownOnlyReport.arms[1].relevantMemoryCount, 0, 'memory containing only facts already in the prompt adds no historical value')
assert.equal(promptKnownOnlyReport.arms[1].insufficientMemoryCount, 1)
assert.equal(promptKnownOnlyReport.arms[1].facts.find((fact) => fact.key === 'shipment').matchedBy, 'Current message', 'prompt-known shipment is attributed to the prompt rather than Hindsight')
const explicitOutOfScopeMemory = { type: 'experience', text: 'Customer Marlow & Finch case RI-2048 shipment 8831 Nina Patel.', scopeVerified: false }
assert.equal(memoryImpact.isMemoryScenarioScoped(explicitOutOfScopeMemory), false, 'explicit server scope failure must override text anchors')
const scopeFailReport = memoryImpact.evaluateMemoryImpact({ memories: [explicitOutOfScopeMemory], customer: demo.customers.find((item) => item.name === 'Marlow & Finch'), records: demo.records, commitments: demo.commitments })
assert.equal(scopeFailReport.arms[1].outOfScopeMemoryCount, 1)
assert.equal(scopeFailReport.arms[1].relevantMemoryCount, 0)
const negatedMemory = {
  type: 'experience',
  scopeVerified: true,
  text: 'Marlow & Finch, case RI-2048. Shipment 8831 is the referenced replacement. A current carrier scan is still required. Not Nina Patel. No commitment to confirm replacement shipment was approved. The due date is not 18 December 2026. No carrier status scan was requested.',
}
const negatedReport = memoryImpact.evaluateMemoryImpact({ memories: [negatedMemory], customer: null, records: [], commitments: [] })
const negatedFactMap = Object.fromEntries(negatedReport.arms[1].facts.map((fact) => [fact.key, fact.matched]))
assert.equal(negatedFactMap.customer, true, 'positive customer identity is credited')
assert.equal(negatedFactMap.case, true, 'positive case reference is credited')
assert.equal(negatedFactMap.shipment, true, 'positive shipment reference is credited')
assert.equal(negatedFactMap.owner, false, 'negated owner mention is not credited')
assert.equal(negatedFactMap.commitment, false, 'negated commitment is not credited')
assert.equal(negatedFactMap.deadline, false, 'negated deadline is not credited')
assert.equal(negatedFactMap['previous-attempt'], false, 'negated troubleshooting attempt is not credited')
const supersededOwner = {
  type: 'experience', scopeVerified: true,
  text: 'Marlow & Finch case RI-2048. Nina Patel is no longer the active owner; Jordan Lee now owns follow-up for shipment 8831.',
}
const supersededOwnerReport = memoryImpact.evaluateMemoryImpact({ memories: [supersededOwner], customer: null, records: [], commitments: [] })
assert.equal(supersededOwnerReport.arms[1].facts.find((fact) => fact.key === 'owner').matched, false, 'superseded owner must not be credited from a stale name')
assert.equal(supersededOwnerReport.arms[1].facts.find((fact) => fact.key === 'shipment').matched, true)
const replacementClaim = {
  type: 'experience', scopeVerified: true,
  text: 'Marlow & Finch case RI-2048. Nina Patel was the former owner. Current owner is Jordan Lee. The former owner is not Nina Patel for this case. Replacement shipment 8831 is the reference.',
}
const replacementReport = memoryImpact.evaluateMemoryImpact({ memories: [replacementClaim], customer: null, records: [], commitments: [] })
assert.equal(replacementReport.arms[1].facts.find((fact) => fact.key === 'owner').matched, false, 'explicit replacement owner must not inherit former owner')
const auditActor = auditLib.resolveAuditActor(JSON.stringify({ profile: { displayName: '  B. Mokshith   Manikanta  ' } }))
assert.equal(auditActor, 'B. Mokshith Manikanta')
assert.equal(auditLib.resolveAuditActor('{broken'), 'Workspace user')
assert.equal(auditLib.resolveAuditActor(JSON.stringify({ profile: { displayName: '   ' } })), 'Workspace user')
const auditEvent = auditLib.createAuditEvent({ actor: auditActor, action: 'Case created', entityType: 'Case', entityId: 'QA-1', summary: 'Regression test event', severity: 'success' }, fixedDate)
assert.equal(auditEvent.at, fixedDate.toISOString())
assert.equal(auditLib.isAuditEvent(auditEvent), true)
assert.equal(auditLib.isAuditEvent({ ...auditEvent, severity: 'critical' }), false)
assert.equal(auditLib.isAuditEvent({ ...auditEvent, at: 'invalid-date' }), false)
assert.equal(auditLib.appendAuditEvent([auditEvent], auditEvent).length, 1)
assert.equal(auditLib.appendAuditEvent([auditEvent], { ...auditEvent, id: 'QA-2' }).length, 2)
assert.equal(auditLib.getAuditRelativeTime(fixedDate.toISOString(), fixedDate.getTime()), 'Just now')
assert.equal(auditLib.getAuditRelativeTime('not-a-date', fixedDate.getTime()), 'Time unavailable')

// Workspace transactions keep linked entities consistent during fast successive edits.
const addedCustomer = {
  name: 'Cedar & Stone', initials: 'CS', tier: 'Growth', cases: '0 open · 0 resolved',
  health: 'Stable', tone: 'sage', last: 'Just added', owner: 'QA Reviewer',
}
const customerCreate = workspaceTransactions.createCustomerTransaction(demo.customers, demo.records, addedCustomer)
assert.equal(customerCreate.ok, true)
assert.equal(customerCreate.operation, 'created')
assert.equal(customerCreate.value[0].name, 'Cedar & Stone')
assert.equal(workspaceTransactions.createCustomerTransaction(customerCreate.value, demo.records, addedCustomer).reason, 'duplicate')
assert.equal(workspaceTransactions.createCustomerTransaction(demo.customers, demo.records, { ...addedCustomer, name: '   ' }).reason, 'invalid-name')

const renameResult = workspaceTransactions.updateCustomerTransaction({
  customers: demo.customers,
  records: demo.records,
  commitments: demo.commitments,
}, 'Marlow & Finch', { name: 'Marlow Finch Group', initials: 'MF', owner: 'QA Reviewer' })
assert.equal(renameResult.ok, true)
assert.equal(renameResult.value.customers.some((item) => item.name === 'Marlow Finch Group'), true)
assert.equal(renameResult.value.customers.some((item) => item.name === 'Marlow & Finch'), false)
assert.equal(renameResult.value.records.filter((item) => item.customer === 'Marlow Finch Group').length, 3)
assert.equal(renameResult.value.commitments.filter((item) => item.customer === 'Marlow Finch Group').length, 2)
assert.equal(renameResult.value.customers.find((item) => item.name === 'Marlow Finch Group').cases, '2 open · 1 resolved')
const casingRename = workspaceTransactions.updateCustomerTransaction({
  customers: demo.customers, records: demo.records, commitments: demo.commitments,
}, 'Marlow & Finch', { name: 'MARLOW & FINCH' })
assert.equal(casingRename.ok, true)
assert.equal(casingRename.value.records.filter((item) => item.customer === 'MARLOW & FINCH').length, 3)
assert.equal(casingRename.value.commitments.filter((item) => item.customer === 'MARLOW & FINCH').length, 2)
assert.equal(workspaceTransactions.updateCustomerTransaction({ customers: demo.customers, records: demo.records, commitments: demo.commitments }, 'Marlow & Finch', { name: 'Northstar Supply' }).reason, 'duplicate')
assert.equal(workspaceTransactions.updateCustomerTransaction({ customers: demo.customers, records: demo.records, commitments: demo.commitments }, 'Missing Customer', { health: 'Stable' }).reason, 'not-found')

const upsertedRecord = workspaceTransactions.upsertRecordTransaction(demo.records, { ...demo.records[0], status: 'In progress' })
assert.equal(upsertedRecord.ok, true)
assert.equal(upsertedRecord.operation, 'updated')
assert.equal(upsertedRecord.value.length, demo.records.length)
assert.equal(upsertedRecord.value[0].status, 'In progress')
assert.equal(workspaceTransactions.upsertRecordTransaction(demo.records, { ...demo.records[0], id: '  ' }).reason, 'invalid-reference')

const newPromise = { promise: 'Send updated inspection notes', customer: 'Northstar Supply', owner: 'QA Reviewer', due: 'Dec 21, 2026, 5:00 PM', dueAt: '2026-12-21T17:00:00+05:30', status: 'Open', tone: 'brass' }
const commitmentCreate = workspaceTransactions.upsertCommitmentTransaction(demo.commitments, newPromise)
assert.equal(commitmentCreate.ok, true)
assert.equal(commitmentCreate.operation, 'created')
assert.equal(commitmentCreate.value.length, demo.commitments.length + 1)
assert.equal(workspaceTransactions.upsertCommitmentTransaction(commitmentCreate.value, { ...newPromise, promise: ' SEND UPDATED INSPECTION NOTES ' }).operation, 'updated')
const commitmentEdit = workspaceTransactions.updateCommitmentTransaction(commitmentCreate.value, newPromise.promise, newPromise.customer, { owner: 'Nina Patel' })
assert.equal(commitmentEdit.ok, true)
assert.equal(commitmentEdit.value.find((item) => item.promise === newPromise.promise).owner, 'Nina Patel')
assert.equal(workspaceTransactions.updateCommitmentTransaction(commitmentCreate.value, newPromise.promise, newPromise.customer, { promise: demo.commitments[0].promise, customer: demo.commitments[0].customer }).reason, 'duplicate')
assert.equal(workspaceTransactions.updateCommitmentTransaction(commitmentCreate.value, 'Missing promise', newPromise.customer, { owner: 'Nina Patel' }).reason, 'not-found')

// Workspace-level writes reject dangling customer references and normalise case-only differences.
const workspaceRecordCreate = workspaceTransactions.upsertWorkspaceRecordTransaction({
  customers: demo.customers, records: demo.records, commitments: demo.commitments,
}, { ...demo.records[0], id: 'QA-LINK-1', customer: '  MARLOW & FINCH  ' })
assert.equal(workspaceRecordCreate.ok, true)
assert.equal(workspaceRecordCreate.value.records[0].customer, 'Marlow & Finch')
assert.equal(workspaceTransactions.upsertWorkspaceRecordTransaction({
  customers: demo.customers, records: demo.records, commitments: demo.commitments,
}, { ...demo.records[0], id: 'QA-ORPHAN-1', customer: 'Unknown Organisation' }).reason, 'invalid-reference')
assert.equal(workspaceTransactions.upsertWorkspaceCommitmentTransaction(demo.customers, demo.commitments, {
  ...newPromise, customer: '  MARLOW & FINCH  ', promise: 'Canonical customer promise',
}).value[0].customer, 'Marlow & Finch')
assert.equal(workspaceTransactions.upsertWorkspaceCommitmentTransaction(demo.customers, demo.commitments, {
  ...newPromise, customer: 'Unknown Organisation', promise: 'Orphaned promise',
}).reason, 'invalid-reference')
assert.equal(workspaceTransactions.updateWorkspaceCommitmentTransaction(demo.customers, commitmentCreate.value, newPromise.promise, newPromise.customer, {
  customer: 'Unknown Organisation',
}).reason, 'invalid-reference')
assert.equal(workspaceTransactions.resolveCustomerReference(demo.customers, '  mArLoW & fInCh  '), 'Marlow & Finch')
assert.equal(workspaceTransactions.resolveCustomerReference(demo.customers, 'Unknown Organisation'), null)

const canonicalRestoredRecords = workspaceTransactions.normalizeRecordCustomerReferences(demo.customers, [
  { ...demo.records[0], customer: '  MARLOW & FINCH  ' },
  { ...demo.records[1], customer: 'Customer that no longer exists' },
])
assert.equal(canonicalRestoredRecords.length, 1)
assert.equal(canonicalRestoredRecords[0].customer, 'Marlow & Finch')
const canonicalRestoredCommitments = workspaceTransactions.normalizeCommitmentCustomerReferences(demo.customers, [
  { ...demo.commitments[0], customer: ' NORTHSTAR SUPPLY ' },
  { ...demo.commitments[1], customer: 'Deleted organisation' },
])
assert.equal(canonicalRestoredCommitments.length, 1)
assert.equal(canonicalRestoredCommitments[0].customer, 'Northstar Supply')



// Inbox persistence is defensive and bounded across the entire workspace.
const validThreadMessage = (id, text = 'Message') => ({ id, role: 'agent', author: 'QA', time: 'Now', text })
assert.deepEqual(inboxHistory.parseInboxThreadHistory('{broken'), {})
assert.deepEqual(inboxHistory.parseInboxThreadHistory('x'.repeat(500_001)), {})
const normalizedInbox = inboxHistory.normalizeInboxThreadHistory({
  first: [null, { ...validThreadMessage('invalid-role'), role: 'system' }, validThreadMessage('kept-after-invalid')],
  second: Array.from({ length: 45 }, (_, index) => validThreadMessage(`second-${index}`)),
})
assert.equal(normalizedInbox.first.length, 1)
assert.equal(normalizedInbox.first[0].id, 'kept-after-invalid')
assert.equal(normalizedInbox.second.length, 40)
const manyThreads = Object.fromEntries(Array.from({ length: 90 }, (_, index) => [`thread-${index}`, [validThreadMessage(`id-${index}`)]]))
assert.equal(Object.keys(inboxHistory.normalizeInboxThreadHistory(manyThreads)).length, 80)
const serializedInbox = inboxHistory.serializeInboxThreadHistory(normalizedInbox)
assert.deepEqual(inboxHistory.parseInboxThreadHistory(serializedInbox), normalizedInbox)
const prototypeKeyPayload = JSON.parse('{"__proto__":[{"id":"pollute","role":"agent","author":"QA","time":"Now","text":"bad"}],"safe":[{"id":"safe-id","role":"agent","author":"QA","time":"Now","text":"kept"}]}')
const safeInbox = inboxHistory.normalizeInboxThreadHistory(prototypeKeyPayload)
assert.equal(Object.hasOwn(safeInbox, '__proto__'), false)
assert.equal(safeInbox.safe[0].id, 'safe-id')
const escapedTextInbox = inboxHistory.serializeInboxThreadHistory({
  controls: Array.from({ length: 40 }, (_, index) => validThreadMessage(`control-${index}`, '\u0000'.repeat(8_000))),
})
assert.ok(escapedTextInbox.length <= 500_000)
assert.ok(Object.values(inboxHistory.parseInboxThreadHistory(escapedTextInbox)).flat().length > 0)
const longInboxText = inboxHistory.normalizeInboxThreadHistory({
  long: Array.from({ length: 40 }, (_, index) => validThreadMessage(`long-${index}`, 'x'.repeat(8_000))),
})
assert.ok(Object.values(longInboxText).flat().reduce((sum, message) => sum + message.text.length, 0) <= 200_000)
assert.ok(Object.values(longInboxText).flat().length <= 400)


// Assistant history is validated and bounded by the encoded payload, not only character count.
const validChatMessage = (content, index = 0) => ({ role: 'user', content, time: `12:${String(index % 60).padStart(2, '0')}` })
assert.deepEqual(chatHistory.parseAssistantHistory('{broken'), [])
assert.deepEqual(chatHistory.parseAssistantHistory('x'.repeat(500_001)), [])
const chatHistorySeed = Array.from({ length: 100 }, (_, index) => validChatMessage(`Question ${index}`, index))
assert.equal(chatHistory.parseAssistantHistory(chatHistory.serializeAssistantHistory(chatHistorySeed)).length, 80)
assert.equal(chatHistory.isStoredChatMessage({ ...validChatMessage('bad attachment'), attachment: { name: 'x.exe', size: 3, type: 'application/x-msdownload' } }), false)
const escapedChatHistory = chatHistory.serializeAssistantHistory(Array.from({ length: 80 }, (_, index) => validChatMessage('\u0000'.repeat(4_000), index)))
assert.ok(escapedChatHistory.length <= 500_000)
assert.ok(chatHistory.parseAssistantHistory(escapedChatHistory).length > 0)
assert.equal(chatHistory.parseAssistantHistory(JSON.stringify([{ ...validChatMessage('ok'), attachment: { name: 'report.pdf', size: 1_024, type: 'application/pdf' } }])).length, 1)

// Case closure is operational, not fabricated evidence; reopening invalidates old outcome proof.
const openWithoutProof = { id: 'QA-CASE-1', title: 'Open case', customer: 'Marlow & Finch', detail: 'test', owner: 'QA', status: 'Open', tone: 'brass', date: 'Today' }
assert.deepEqual(caseWorkflow.closeCaseChanges(openWithoutProof), { status: 'Closed', tone: 'neutral', proofLevel: 0, resolutionProofStatus: 'suggested' })
const evidenceBacked = { ...openWithoutProof, proofLevel: 2, sources: ['QA source'] }
assert.deepEqual(caseWorkflow.closeCaseChanges(evidenceBacked), { status: 'Closed', tone: 'neutral', proofLevel: 3, resolutionProofStatus: 'unverified' })
const independentlyConfirmed = { ...openWithoutProof, status: 'Independently confirmed', proofLevel: 4, resolutionProofStatus: 'verified', sources: ['Customer confirmation'], proofConfirmedBy: 'QA reviewer', proofConfirmedAt: '2026-12-18T12:00:00Z' }
assert.deepEqual(caseWorkflow.closeCaseChanges(independentlyConfirmed), { status: 'Closed', tone: 'sage', proofLevel: 4, resolutionProofStatus: 'verified' })
assert.deepEqual(caseWorkflow.reopenCaseChanges(), { status: 'Open', tone: 'brass', proofLevel: 0, resolutionProofStatus: 'suggested', proofConfirmedBy: null, proofConfirmedAt: null })
assert.deepEqual(caseWorkflow.localReplyCaseChanges(independentlyConfirmed), { status: 'In progress', tone: 'brass', resolutionProofStatus: 'attempted', proofLevel: 0, proofConfirmedBy: null, proofConfirmedAt: null })
assert.deepEqual(caseWorkflow.localReplyCaseChanges(evidenceBacked), { status: 'In progress', tone: 'brass', resolutionProofStatus: 'attempted' })
assert.equal(caseWorkflow.transitionResolutionProof('suggested', 'attempted').ok, true)
assert.equal(caseWorkflow.transitionResolutionProof('suggested', 'verified', { evidenceReferences: ['EV-1'], confirmedBy: 'reviewer-1', confirmedAt: '2026-12-18T12:00:00Z' }).ok, false)
assert.equal(caseWorkflow.transitionResolutionProof('unverified', 'verified', { evidenceReferences: ['EV-1'], confirmedBy: 'reviewer-1', confirmedAt: '2026-12-18T12:00:00Z' }).ok, true)
assert.equal(caseWorkflow.transitionResolutionProof('unverified', 'verified', { evidenceReferences: [], confirmedBy: 'reviewer-1', confirmedAt: '2026-12-18T12:00:00Z' }).ok, false)
assert.equal(caseWorkflow.transitionResolutionProof('unverified', 'verified', { evidenceReferences: ['EV-1'], confirmedAt: '2026-12-18T12:00:00Z' }).ok, false)
assert.equal(caseWorkflow.transitionResolutionProof('verified', 'attempted').ok, false)
assert.equal(metricsLib.getResolutionProofStatus({ ...independentlyConfirmed, proofConfirmedBy: null }), 'unverified')
assert.equal(metricsLib.getResolutionProofStatus({ ...independentlyConfirmed, proofConfirmedAt: 'not-a-date' }), 'unverified')
assert.equal(metricsLib.hasValidVerificationProof(independentlyConfirmed), true)
assert.equal(metricsLib.hasValidVerificationProof({ ...independentlyConfirmed, sources: [] }), false)
const legacyFalseVerification = metricsLib.normalizeVerificationClaim({ ...independentlyConfirmed, resolutionProofStatus: 'verified', proofLevel: 4, proofConfirmedBy: null, proofConfirmedAt: null })
assert.equal(legacyFalseVerification.resolutionProofStatus, 'unverified')
assert.equal(legacyFalseVerification.proofLevel, 3)
assert.equal(legacyFalseVerification.status, 'Unverified outcome')
assert.equal(metricsLib.normalizeVerificationClaim(independentlyConfirmed).resolutionProofStatus, 'verified')
const attemptTransition = caseWorkflow.applyAttemptOutcomeToProof(openWithoutProof, 'failed')
assert.equal(attemptTransition.ok, true)
assert.equal(attemptTransition.changes.resolutionProofStatus, 'failed')
assert.equal(caseWorkflow.applyAttemptOutcomeToProof(independentlyConfirmed, 'failed').ok, false)
const verificationTransition = caseWorkflow.applyResolutionProofTransition(evidenceBacked, 'verified', { evidenceReferences: ['QA source'], confirmedBy: 'QA reviewer', confirmedAt: '2026-12-18T12:00:00Z' })
assert.equal(verificationTransition.ok, true)
assert.equal(verificationTransition.changes.proofConfirmedBy, 'QA reviewer')
assert.equal(caseWorkflow.applyResolutionProofTransition(evidenceBacked, 'verified', { evidenceReferences: [], confirmedBy: 'QA reviewer', confirmedAt: '2026-12-18T12:00:00Z' }).ok, false)

const stats = metricsLib.deriveWorkspaceMetrics(demo.customers, demo.records, demo.commitments, fixedNow)

// Deadline-derived dashboard metrics must change when the same record crosses its due instant.
const crossingDeadline = {
  promise: 'QA time-boundary commitment',
  customer: 'Marlow & Finch',
  owner: 'QA Owner',
  due: 'Dec 19, 12:00 PM',
  dueAt: '2026-12-19T12:00:00+05:30',
  status: 'Open',
  tone: 'neutral',
}
const beforeDeadline = Date.parse('2026-12-19T11:30:00+05:30')
const afterDeadline = Date.parse('2026-12-19T12:30:00+05:30')
assert.equal(metricsLib.deriveWorkspaceMetrics(demo.customers, demo.records, [crossingDeadline], beforeDeadline).overdueCommitments, 0)
assert.equal(metricsLib.deriveWorkspaceMetrics(demo.customers, demo.records, [crossingDeadline], afterDeadline).overdueCommitments, 1)

const proofDistribution = metricsLib.deriveProofDistribution(demo.records)
assert.equal(proofDistribution.total, demo.records.length)
assert.equal(proofDistribution.bands.reduce((sum, band) => sum + band.count, 0), demo.records.length)
assert.equal(proofDistribution.bands.reduce((sum, band) => sum + band.percentage, 0), 100)
assert.equal(proofDistribution.bands.find((band) => band.key === 'verified').count, 1)
assert.equal(proofDistribution.bands.find((band) => band.key === 'evidence').count, 3)
assert.equal(proofDistribution.bands.find((band) => band.key === 'unknown').count, 1)
assert.equal(metricsLib.getProofBandKey(4), 'verified')
assert.equal(metricsLib.getProofBandKey(3), 'evidence')
assert.equal(metricsLib.getProofBandKey(2), 'evidence')
assert.equal(metricsLib.getProofBandKey(1), 'claimed')
assert.equal(metricsLib.getProofBandKey(0), 'unknown')
const proofLevelDistribution = metricsLib.deriveProofLevelDistribution(demo.records)
assert.equal(proofLevelDistribution.reduce((sum, band) => sum + band.count, 0), demo.records.length)
assert.equal(proofLevelDistribution.reduce((sum, band) => sum + band.percentage, 0), 100)
assert.deepEqual(proofLevelDistribution.map((band) => band.level), [0, 1, 2, 3, 4])
assert.equal(metricsLib.deriveProofLevelDistribution([]).reduce((sum, band) => sum + band.percentage, 0), 0)
const resolutionProofDistribution = metricsLib.deriveResolutionProofDistribution(demo.records)
assert.deepEqual(resolutionProofDistribution.map((band) => band.key), ['suggested', 'attempted', 'failed', 'unverified', 'verified'])
assert.equal(resolutionProofDistribution.reduce((sum, band) => sum + band.count, 0), demo.records.length)
assert.equal(resolutionProofDistribution.reduce((sum, band) => sum + band.percentage, 0), 100)
assert.equal(resolutionProofDistribution.find((band) => band.key === 'verified').count, 1)
assert.equal(resolutionProofDistribution.find((band) => band.key === 'attempted').count, 2)
assert.equal(metricsLib.deriveResolutionProofDistribution([]).reduce((sum, band) => sum + band.percentage, 0), 0)
assert.equal(metricsLib.getResolutionProofStatus({ ...demo.records[0], resolutionProofStatus: 'failed' }), 'failed')
const emptyProofDistribution = metricsLib.deriveProofDistribution([])
assert.equal(emptyProofDistribution.total, 0)
assert.equal(emptyProofDistribution.bands.reduce((sum, band) => sum + band.percentage, 0), 0)

const commitmentDistribution = metricsLib.deriveCommitmentDistribution(demo.commitments, fixedNow)
assert.equal(commitmentDistribution.reduce((sum, band) => sum + band.count, 0), demo.commitments.length)
assert.equal(commitmentDistribution.reduce((sum, band) => sum + band.percentage, 0), 100)
assert.equal(commitmentDistribution.find((band) => band.key === 'overdue').count, 2)
assert.equal(commitmentDistribution.find((band) => band.key === 'active').count, 2)
assert.equal(commitmentDistribution.find((band) => band.key === 'awaiting-approval').count, 1)
assert.equal(commitmentDistribution.find((band) => band.key === 'completed').count, 1)
const emptyCommitmentDistribution = metricsLib.deriveCommitmentDistribution([], fixedNow)
assert.equal(emptyCommitmentDistribution.reduce((sum, band) => sum + band.percentage, 0), 0)
const mixedCommitments = metricsLib.deriveCommitmentDistribution([
  { promise: 'Unscheduled', customer: 'Test', owner: 'QA', due: '', status: 'Open', tone: 'neutral' },
  { promise: 'Cancelled', customer: 'Test', owner: 'QA', due: '2026-12-17T10:00:00+05:30', status: 'Cancelled', tone: 'neutral' },
], fixedNow)
assert.equal(mixedCommitments.find((band) => band.key === 'missing-deadline').count, 1)
assert.equal(mixedCommitments.find((band) => band.key === 'cancelled').count, 1)
assert.equal(mixedCommitments.reduce((sum, band) => sum + band.percentage, 0), 100)
const invalidDeadline = { promise: 'Invalid date', customer: 'Test', owner: 'QA', due: '2026-02-31', dueAt: 'not-a-date', status: 'Open', tone: 'neutral' }
assert.equal(metricsLib.getCommitmentBandKey(invalidDeadline, fixedNow), 'invalid-deadline')
assert.equal(metricsLib.getCommitmentBandKey({ ...demo.commitments[0], status: 'Awaiting approval' }, fixedNow), 'awaiting-approval')

const pendingPromise = { promise: 'Confirm replacement shipment', customer: 'Marlow & Finch', owner: 'N. Patel', due: 'Dec 21, 10:00 AM', dueAt: '2026-12-21T10:00:00+05:30', status: 'Awaiting approval', approvalStatus: 'pending', tone: 'brass' }
const forgedPromise = { ...pendingPromise, status: 'Open', approvalStatus: 'approved', approvalActor: 'Forged Actor', approvalAt: '2026-12-18T10:00:00+05:30', approvalNote: 'Pretend approval' }
const newlyCreatedPromise = commitmentApproval.asPendingCommitment(forgedPromise)
assert.equal(newlyCreatedPromise.status, 'Awaiting approval', 'client-supplied active status cannot bypass human approval')
assert.equal(newlyCreatedPromise.approvalStatus, 'pending')
assert.equal(newlyCreatedPromise.approvalActor, undefined, 'client-supplied reviewer identity must be discarded')
assert.equal(newlyCreatedPromise.approvalAt, undefined, 'client-supplied review time must be discarded')
assert.equal(commitmentApproval.canEditCommitmentDetails(pendingPromise), false)
assert.equal(commitmentApproval.canEditCommitmentDetails(forgedPromise), true, 'an already-approved promise may have its non-decision details edited')
assert.equal(commitmentApproval.canEditCommitmentDetails({ ...pendingPromise, approvalStatus: 'rejected', status: 'Cancelled' }), false, 'rejected suggestions are terminal')
assert.equal(commitmentApproval.containsApprovalDecisionFields({ owner: 'Agent B' }), false)
assert.equal(commitmentApproval.containsApprovalDecisionFields({ approvalStatus: undefined }), true, 'even an explicit undefined approval patch is blocked')
assert.equal(commitmentApproval.getCommitmentApprovalState(pendingPromise), 'pending')
assert.equal(commitmentApproval.isCommitmentApprovalPending(pendingPromise), true)
assert.equal(commitmentLogic.getCommitmentDisplayStatus(pendingPromise, fixedNow), 'Awaiting approval')
assert.equal(commitmentLogic.getCommitmentTiming(pendingPromise, fixedNow), 'awaiting-approval')
assert.equal(metricsLib.getCommitmentBandKey(pendingPromise, fixedNow), 'awaiting-approval')
assert.equal(commitmentApproval.transitionCommitmentApproval(pendingPromise, 'approve', '', '2026-12-18T10:00:00+05:30').ok, false)
assert.equal(commitmentApproval.transitionCommitmentApproval(pendingPromise, 'approve', 'Reviewer', 'not-a-date').ok, false)
assert.equal(commitmentApproval.transitionCommitmentApproval(pendingPromise, 'reject', 'Reviewer', '2026-12-18T10:00:00+05:30', 'no').ok, false)
const approvedPromise = commitmentApproval.transitionCommitmentApproval(pendingPromise, 'approve', 'QA Reviewer', '2026-12-18T10:00:00+05:30', 'Commitment and due date were confirmed.')
assert.equal(approvedPromise.ok, true)
assert.equal(approvedPromise.value.status, 'Open')
assert.equal(approvedPromise.value.approvalStatus, 'approved')
assert.equal(approvedPromise.value.approvalActor, 'QA Reviewer')
assert.equal(approvedPromise.value.approvalAt, '2026-12-18T10:00:00+05:30')
assert.equal(commitmentApproval.transitionCommitmentApproval(approvedPromise.value, 'approve', 'QA Reviewer', '2026-12-18T10:01:00+05:30').reason, 'not-pending')
const rejectedPromise = commitmentApproval.transitionCommitmentApproval(pendingPromise, 'reject', 'QA Reviewer', '2026-12-18T10:00:00+05:30', 'Customer has not authorised this commitment.')
assert.equal(rejectedPromise.ok, true)
assert.equal(rejectedPromise.value.status, 'Cancelled')
assert.equal(rejectedPromise.value.approvalStatus, 'rejected')
assert.equal(commitmentApproval.getCommitmentApprovalState(rejectedPromise.value), 'rejected')
assert.equal(metricsLib.getCommitmentBandKey(rejectedPromise.value, fixedNow), 'cancelled')
assert.equal(commitmentLogic.getCommitmentDisplayStatus(rejectedPromise.value, fixedNow), 'Rejected')
const pendingDuePast = { ...pendingPromise, due: '2026-12-17T10:00:00+05:30', dueAt: '2026-12-17T10:00:00+05:30' }
assert.equal(metricsLib.getCommitmentBandKey(pendingDuePast, fixedNow), 'awaiting-approval')
assert.equal(metricsLib.deriveWorkspaceMetrics(demo.customers, demo.records, [pendingDuePast], fixedNow).overdueCommitments, 0)
assert.equal(require(path.join(root, 'lib/sla-engine.ts')).assessCommitmentSla(pendingDuePast, fixedNow).level, 'pending-approval')
assert.equal(require(path.join(root, 'lib/sla-engine.ts')).assessCommitmentSla(pendingDuePast, fixedNow).escalation, 'none')
assert.equal(require(path.join(root, 'lib/continuity-engine.ts')).buildCustomerContinuityBrief({ customerName: 'Marlow & Finch', customers: demo.customers, records: demo.records, commitments: [pendingPromise], now: fixedNow }).outstandingCommitments.length, 0)

const graphModel = continuityGraph.buildContinuityGraph(demo.customers, demo.records, demo.commitments)
assert.equal(graphModel.duplicateCaseIds, 0)
assert.equal(graphModel.duplicateAttemptIds, 0)
assert.equal(graphModel.nodes.filter((node) => node.type === 'Customer').length, demo.customers.length)
assert.equal(graphModel.nodes.filter((node) => node.type === 'Case').length, demo.records.length)
assert.equal(graphModel.nodes.filter((node) => node.type === 'Commitment').length, demo.commitments.length)
assert.equal(graphModel.nodes.filter((node) => node.type === 'Attempt').length, demo.records.reduce((sum, record) => sum + (record.attempts?.length ?? 0), 0))
assert.equal(graphModel.nodes.filter((node) => node.type === 'Evidence').length, demo.records.reduce((sum, record) => sum + (record.sources?.length ?? 0) + (record.attempts ?? []).reduce((count, attempt) => count + (attempt.evidenceRefs?.length ?? 0), 0), 0))
assert.equal(graphModel.edges.some((edge) => edge.relationship === 'has case'), true)
assert.equal(graphModel.edges.some((edge) => edge.relationship === 'assigned to'), true)
assert.equal(graphModel.edges.some((edge) => edge.relationship === 'has commitment'), true)
assert.equal(graphModel.edges.some((edge) => edge.relationship === 'has attempt'), true)
assert.equal(graphModel.edges.some((edge) => edge.relationship === 'supported by'), true)
assert.equal(graphModel.nodes.some((node) => node.type === 'Conversation'), false)
assert.equal(graphModel.edges.every((edge) => graphModel.nodes.some((node) => node.id === edge.from) && graphModel.nodes.some((node) => node.id === edge.to)), true)
const customerGraph = continuityGraph.buildContinuityGraph(demo.customers, demo.records, demo.commitments, { customerName: 'marlow & finch' })
assert.equal(customerGraph.nodes.filter((node) => node.type === 'Case').length, 3)
assert.equal(customerGraph.nodes.filter((node) => node.type === 'Commitment').length, 2)
assert.equal(customerGraph.nodes.filter((node) => node.type === 'Attempt').length, 2)
assert.equal(customerGraph.nodes.every((node) => node.type !== 'Customer' || node.label === 'Marlow & Finch'), true)
const cappedGraph = continuityGraph.buildContinuityGraph(demo.customers, demo.records, demo.commitments, { maxPerGroup: 1 })
assert.equal(cappedGraph.nodes.filter((node) => node.type === 'Case').length, 1)
assert.equal(cappedGraph.omittedCases, demo.records.length - 1)
assert.equal(cappedGraph.nodes.filter((node) => node.type === 'Attempt').length, 1)
assert.equal(cappedGraph.omittedAttempts, 1)
assert.equal(continuityGraph.continuityNodeMatchesFilter('Attempt', 'Attempts'), true)
assert.equal(continuityGraph.continuityNodeMatchesFilter('Customer', 'Promises'), true)
assert.equal(continuityGraph.continuityNodeMatchesFilter('Evidence', 'Promises'), false)

const orphanCase = { ...demo.records[0], id: 'ORPHAN-1', customer: 'Missing Directory Customer' }
const duplicatePromise = { ...demo.commitments[0] }
const duplicatePromiseGraph = continuityGraph.buildContinuityGraph(
  demo.customers, [orphanCase], [duplicatePromise, { ...duplicatePromise }],
)
assert.equal(duplicatePromiseGraph.nodes.filter((node) => node.type === 'Case').length, 1)
assert.equal(duplicatePromiseGraph.nodes.some((node) => node.type === 'Case' && node.detail.includes('Customer directory entry missing')), true)
assert.equal(duplicatePromiseGraph.nodes.filter((node) => node.type === 'Commitment').length, 2)
assert.equal(duplicatePromiseGraph.orphanedCases, 1)
assert.equal(duplicatePromiseGraph.orphanedCommitments, 0)
const repeatedCase = { ...demo.records[0], id: 'DUPLICATE-CASE', customer: demo.customers[0].name }
const duplicateCaseGraph = continuityGraph.buildContinuityGraph(demo.customers, [repeatedCase, { ...repeatedCase, id: ' duplicate-case ' }], [])
assert.equal(duplicateCaseGraph.nodes.filter((node) => node.type === 'Case').length, 0, 'ambiguous duplicate case IDs must not create duplicate graph nodes')
assert.equal(duplicateCaseGraph.nodes.filter((node) => node.type === 'Attempt').length, 0, 'ambiguous cases must not leak orphan attempt nodes')
assert.equal(duplicateCaseGraph.duplicateCaseIds, 1)
assert.equal(duplicateCaseGraph.omittedCases, 2)
assert.equal(duplicateCaseGraph.duplicateCaseIds, 1, 'case ID comparison must be case- and whitespace-insensitive')
const crossCustomerDuplicateCaseGraph = continuityGraph.buildContinuityGraph(
  demo.customers,
  [
    { ...repeatedCase, id: 'CROSS-CUSTOMER-DUP', customer: demo.customers[0].name },
    { ...repeatedCase, id: ' cross-customer-dup ', customer: demo.customers[1].name },
  ],
  [],
  { customerName: demo.customers[0].name },
)
assert.equal(crossCustomerDuplicateCaseGraph.nodes.filter((node) => node.type === 'Case').length, 0, 'customer filtering must not conceal workspace-wide duplicate case IDs')
assert.equal(crossCustomerDuplicateCaseGraph.duplicateCaseIds, 1)
assert.equal(crossCustomerDuplicateCaseGraph.omittedCases, 1)
const duplicateAttempt = { id: 'DUP-ATT', at: '2026-12-18T10:00:00Z', actor: 'QA', action: 'Check dispatch', outcome: 'failed', detail: 'No carrier event' }
const duplicateAttemptGraph = continuityGraph.buildContinuityGraph(demo.customers, [{ ...repeatedCase, attempts: [duplicateAttempt, { ...duplicateAttempt, id: ' dup-att ' }] }], [])
assert.equal(duplicateAttemptGraph.nodes.filter((node) => node.type === 'Attempt').length, 0, 'ambiguous duplicate attempt IDs must not create duplicate nodes')
assert.equal(duplicateAttemptGraph.duplicateAttemptIds, 1)
assert.equal(duplicateAttemptGraph.omittedAttempts, 2)
const crossCustomerDuplicateAttemptGraph = continuityGraph.buildContinuityGraph(
  demo.customers,
  [
    { ...repeatedCase, id: 'CASE-ATT-A', customer: demo.customers[0].name, attempts: [duplicateAttempt] },
    { ...repeatedCase, id: 'CASE-ATT-B', customer: demo.customers[1].name, attempts: [{ ...duplicateAttempt, id: ' dup-att ' }] },
  ],
  [],
  { customerName: demo.customers[0].name },
)
assert.equal(crossCustomerDuplicateAttemptGraph.nodes.filter((node) => node.type === 'Case').length, 1)
assert.equal(crossCustomerDuplicateAttemptGraph.nodes.filter((node) => node.type === 'Attempt').length, 0, 'customer filter must not conceal workspace-wide duplicate attempt IDs')
assert.equal(crossCustomerDuplicateAttemptGraph.duplicateAttemptIds, 1)
assert.equal(crossCustomerDuplicateAttemptGraph.omittedAttempts, 1)
const missingGraphIdentity = continuityGraph.buildContinuityGraph(
  demo.customers,
  [{ ...repeatedCase, id: '   ', attempts: [{ ...duplicateAttempt, id: '  ' }] }],
  [],
)
assert.equal(missingGraphIdentity.nodes.filter((node) => node.type === 'Case').length, 0)
assert.equal(missingGraphIdentity.nodes.filter((node) => node.type === 'Attempt').length, 0)
assert.equal(missingGraphIdentity.missingCaseIds, 1)
assert.equal(missingGraphIdentity.missingAttemptIds, 1)
const duplicateCustomerDirectoryGraph = continuityGraph.buildContinuityGraph(
  [{ ...demo.customers[0] }, { ...demo.customers[0], tier: 'Enterprise duplicate' }],
  [{ ...repeatedCase, id: 'DUP-CUSTOMER-CASE', customer: demo.customers[0].name }],
  [],
)
assert.equal(duplicateCustomerDirectoryGraph.nodes.filter((node) => node.type === 'Customer').length, 0, 'duplicate customer names must not be resolved by arbitrary last-write-wins')
assert.equal(duplicateCustomerDirectoryGraph.orphanedCases, 1)
assert.equal(duplicateCustomerDirectoryGraph.duplicateCustomerNames, 1)
const colonIdentityGraph = continuityGraph.buildContinuityGraph(
  demo.customers,
  [
    { ...repeatedCase, id: 'R:A', attempts: [{ ...duplicateAttempt, id: 'B' }] },
    { ...repeatedCase, id: 'R', attempts: [{ ...duplicateAttempt, id: 'A:B' }] },
  ],
  [],
)
const colonAttemptNodes = colonIdentityGraph.nodes.filter((node) => node.type === 'Attempt')
assert.equal(colonAttemptNodes.length, 2)
assert.equal(new Set(colonAttemptNodes.map((node) => node.id)).size, 2, 'compound graph IDs must be collision-safe even when source IDs contain separators')
assert.equal(new Set(colonIdentityGraph.nodes.map((node) => node.id)).size, colonIdentityGraph.nodes.length)
assert.equal(new Set(duplicatePromiseGraph.nodes.filter((node) => node.type === 'Commitment').map((node) => node.id)).size, 2)
assert.equal(duplicatePromiseGraph.edges.some((edge) => edge.from === 'customer:missing directory customer' || edge.to === 'customer:missing directory customer'), false)

assert.equal(stats.customers, 4)
assert.equal(stats.openCases, 5)
assert.equal(stats.closedCases, 2)
assert.equal(stats.openCommitments, 4, 'unapproved candidate promises must not count as active commitments')
assert.equal(metricsLib.isOpenCommitmentStatus('canceled'), false)
assert.equal(metricsLib.isOpenCommitmentStatus('Resolved after review'), false)
assert.equal(demo.records.filter(metricsLib.isActiveConflictRecord).length, 1)
const conflictRecord = demo.records.find((record) => record.id === 'RI-1998')
assert.ok(conflictRecord)
const missingSourceReview = contradictionReview.applyConflictReview(conflictRecord, { outcome: 'superseded', reviewer: 'QA Reviewer', rationale: 'The later policy has the relevant effective scope.', reviewedAt: fixedDate.toISOString(), selectedSourceRef: 'Unrelated source' })
assert.equal(missingSourceReview.ok, false, 'supersession decisions must cite a source attached to the case')
const supersededReview = contradictionReview.applyConflictReview(conflictRecord, { outcome: 'superseded', reviewer: 'QA Reviewer', rationale: 'Policy revision 4.2 applies to this case and explicitly replaces the earlier guidance.', reviewedAt: fixedDate.toISOString(), selectedSourceRef: conflictRecord.sources[1] })
assert.equal(supersededReview.ok, true)
assert.equal(supersededReview.record.status, 'Resolved after review')
assert.equal(supersededReview.record.conflictReviews.length, 1)
assert.equal(supersededReview.record.conflictReviews[0].reviewer, 'QA Reviewer')
assert.equal(supersededReview.record.sources.length, conflictRecord.sources.length, 'original sources remain preserved after review')
assert.equal(contradictionReview.isConflictReviewDecision(supersededReview.decision), true)
assert.equal(contradictionReview.applyConflictReview(conflictRecord, { outcome: 'invalid-outcome', reviewer: 'QA Reviewer', rationale: 'This is a deliberately invalid review outcome.', reviewedAt: fixedDate.toISOString() }).ok, false, 'runtime callers cannot pass an unknown conflict outcome')
assert.equal(contradictionReview.isConflictReviewDecision({ ...supersededReview.decision, selectedSourceRef: undefined }), false, 'a supersession decision must preserve its supporting source reference')
const confirmedReview = contradictionReview.applyConflictReview(conflictRecord, { outcome: 'confirmed-conflict', reviewer: 'QA Reviewer', rationale: 'Both sources cover the same warranty scope and have overlapping effective dates.', reviewedAt: fixedDate.toISOString() })
assert.equal(confirmedReview.ok, true)
assert.equal(metricsLib.isActiveConflictRecord(confirmedReview.record), true, 'confirmed conflicts must remain in the escalation queue')
const insufficientReview = contradictionReview.applyConflictReview(conflictRecord, { outcome: 'insufficient-evidence', reviewer: 'QA Reviewer', rationale: 'The effective date on the policy copy is not independently available.', reviewedAt: fixedDate.toISOString() })
assert.equal(insufficientReview.ok, true)
assert.equal(metricsLib.isActiveConflictRecord(insufficientReview.record), true, 'insufficient evidence must remain under review')
assert.equal(contradictionReview.applyConflictReview(conflictRecord, { outcome: 'not-a-conflict', reviewer: 'Q', rationale: 'Scope differs.', reviewedAt: fixedDate.toISOString(), selectedSourceRef: conflictRecord.sources[0] }).ok, false)
assert.equal(metricsLib.getToneForCommitment('Canceled'), 'neutral')
assert.equal(metricsLib.getToneForCommitment('Cancelled'), 'neutral')
assert.equal(metricsLib.getToneForCommitment('Completed'), 'sage')
assert.equal(metricsLib.getToneForCommitment('Overdue'), 'copper')
assert.equal(commitmentLogic.getCommitmentEditableStatus({ status: 'Due soon' }), 'Open')
assert.equal(commitmentLogic.getCommitmentEditableStatus({ status: 'Overdue' }), 'Open')
assert.equal(commitmentLogic.getCommitmentEditableStatus({ status: 'Awaiting review' }), 'Awaiting review')
assert.equal(commitmentLogic.getCommitmentEditableStatus({ status: 'Resolved after review' }), 'Completed')
assert.equal(commitmentLogic.isFutureDeadline('2026-12-19T12:00:00+05:30', fixedNow), true)
assert.equal(commitmentLogic.isFutureDeadline('2026-12-18T10:00:00+05:30', fixedNow), false)
assert.equal(commitmentLogic.isFutureDeadline('not-a-date', fixedNow), false)
assert.equal(commitmentLogic.getCommitmentDueTimestamp({ due: '2026-02-30' }), null)
assert.equal(commitmentLogic.getCommitmentDueTimestamp({ due: 'Dec 20, 4:00 PM', dueAt: '2026-02-31T10:00:00Z' }), null, 'invalid saved ISO deadline must not fall back to a legacy display date')
assert.equal(commitmentLogic.getCommitmentDueTimestamp({ due: 'Dec 20, 4:00 PM', dueAt: '2026-12-20T10:00:00' }), null, 'saved ISO deadlines require an explicit timezone')
assert.equal(commitmentLogic.isFutureDeadline('2026-02-31T10:00:00Z', fixedNow), false)
assert.equal(commitmentLogic.fromDateTimeLocalValue('2026-02-31T10:00'), null, 'datetime-local conversion must reject impossible calendar days')
assert.equal(commitmentLogic.fromDateTimeLocalValue('2026-12-19T10:00') !== null, true)
assert.equal(Number.isFinite(commitmentLogic.getCommitmentDueTimestamp({ due: '2026-12-19' })), true)
assert.equal(commitmentLogic.isFutureDeadline('2026-12-18T20:34:00+05:30', fixedNow), false)
const overdueEdit = { due: 'Dec 18, 10:00 AM', dueAt: '2026-12-18T10:00:00+05:30' }
assert.equal(commitmentLogic.isAllowedCommitmentDeadlineEdit(overdueEdit, '2026-12-18T10:00:00+05:30', fixedNow), true)
assert.equal(commitmentLogic.isAllowedCommitmentDeadlineEdit(overdueEdit, '2026-12-18T10:30:00+05:30', fixedNow), false)
assert.equal(commitmentLogic.isAllowedCommitmentDeadlineEdit(overdueEdit, '2026-12-19T10:30:00+05:30', fixedNow), true)
assert.equal(commitmentLogic.isAllowedCommitmentDeadlineEdit({ due: 'Dec 20, 4:00 PM' }, '2026-12-20T16:00:00+05:30', fixedNow), true)
assert.equal(stats.overdueCommitments, 2)
assert.equal(stats.dueSoonCommitments, 1)
assert.equal(commitmentLogic.getCommitmentTiming(demo.commitments[0], fixedNow), 'overdue')
assert.equal(commitmentLogic.getCommitmentDisplayStatus(demo.commitments[1], fixedNow), 'Overdue')
assert.equal(commitmentLogic.getCommitmentTiming(demo.commitments[2], fixedNow), 'due-soon')
assert.equal(commitmentLogic.getCommitmentTiming(demo.commitments[5], fixedNow), 'completed')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Future', customer: 'Test', owner: 'QA', due: 'Dec 20, 5:00 PM', dueAt: '2026-12-20T17:00:00+05:30', status: 'Open', tone: 'sage' }, fixedNow), 'on-track')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Cancelled', customer: 'Test', owner: 'QA', due: 'Dec 17, 5:00 PM', dueAt: '2026-12-17T17:00:00+05:30', status: 'Cancelled', tone: 'neutral' }, fixedNow), 'cancelled')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Legacy overdue', customer: 'Test', owner: 'QA', due: 'Dec 17, 10:00 AM', status: 'Open', tone: 'neutral' }, fixedNow), 'overdue')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Legacy overdue flag', customer: 'Test', owner: 'QA', due: 'Not set', status: 'Overdue', tone: 'copper' }, fixedNow), 'overdue', 'legacy manually flagged overdue records remain visible with no exact due instant')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Malformed deadline', customer: 'Test', owner: 'QA', due: 'Dec 20, 4:00 PM', dueAt: '2026-02-31T10:00:00Z', status: 'Overdue', tone: 'copper' }, fixedNow), 'unscheduled', 'a malformed explicit deadline must not be treated as overdue')
assert.equal(commitmentLogic.getCommitmentTiming({ promise: 'Unscheduled', customer: 'Test', owner: 'QA', due: 'Awaiting date', status: 'Open', tone: 'neutral' }, fixedNow), 'unscheduled')
const activity30 = analyticsLib.deriveRecordActivitySeries(demo.records, 30, fixedNow)
assert.equal(activity30.plottedRecords, demo.records.length)
assert.equal(demo.records.every((record) => typeof record.updatedAt === 'string' && Number.isFinite(Date.parse(record.updatedAt))), true)
assert.equal(analyticsLib.getRecordUpdatedTimestamp(demo.records[0]), Date.parse('2026-12-18T10:42:00+05:30'))
assert.equal(analyticsLib.parseRecordUpdatedAt('Today, 13:70 PM'), null)
assert.equal(analyticsLib.parseRecordUpdatedAt('Today, 10:42 AM'), Date.parse('2026-12-18T10:42:00+05:30'))
assert.equal(analyticsLib.parseRecordUpdatedAt('Yesterday, 4:06 PM'), Date.parse('2026-12-17T16:06:00+05:30'))
assert.equal(analyticsLib.parseRecordUpdatedAt('Feb 31, 2:14 PM'), null)
assert.equal(activity30.undatedRecords, 0)
assert.equal(activity30.buckets.reduce((sum, bucket) => sum + bucket.active, 0), stats.openCases)
assert.equal(activity30.buckets.reduce((sum, bucket) => sum + bucket.resolved, 0), stats.closedCases)
assert.equal(activity30.buckets.length, 7)
assert.equal(analyticsLib.parseRecordUpdatedAt('Today, 10:42 AM') !== null, true)
assert.equal(analyticsLib.parseRecordUpdatedAt('Yesterday, 4:06 PM') !== null, true)
assert.equal(analyticsLib.parseRecordUpdatedAt('Not a real date'), null)
const freshRecord = { ...demo.records[0], date: 'Recently updated', updatedAt: '2026-12-18T14:30:00.000Z' }
assert.equal(analyticsLib.getRecordUpdatedTimestamp(freshRecord), Date.parse(freshRecord.updatedAt))
const ownerRows = analyticsLib.deriveOwnerWorkload(demo.customers, demo.records, demo.commitments, fixedNow)
const ninaWorkload = ownerRows.find((item) => item.owner === 'Nina Patel')
assert.ok(ninaWorkload, 'initial-based commitment owner should reconcile to the full customer owner name')
assert.equal(ninaWorkload.activeCases, 2)
assert.equal(ninaWorkload.activeCommitments, 2)
assert.equal(ninaWorkload.overdueCommitments, 1)
assert.equal(ninaWorkload.reviewCases, 2)
const evidenceCoverage = analyticsLib.deriveEvidenceCoverage(demo.records)
assert.equal(evidenceCoverage.withSources, 4)
assert.equal(evidenceCoverage.withoutSources, 3)
assert.equal(evidenceCoverage.sourceCoveragePercent, 57)
const verifiedDemoRecord = demo.records.find((record) => record.resolutionProofStatus === 'verified' && metricsLib.hasValidVerificationProof(record))
assert.ok(verifiedDemoRecord, 'fixture includes a complete human-confirmed proof packet')
const evidenceCoverageEdgeCases = analyticsLib.deriveEvidenceCoverage([
  verifiedDemoRecord,
  { ...demo.records[0], id: 'LABEL-ONLY-VERIFIED', status: 'Independently confirmed', proofLevel: 4, resolutionProofStatus: undefined, proofConfirmedBy: null, proofConfirmedAt: null, sources: ['   '] },
  { ...demo.records[0], id: 'EMPTY-SOURCE-REF', sources: ['', '  '] },
])
assert.equal(evidenceCoverageEdgeCases.withSources, 1, 'blank source references must not inflate coverage')
assert.equal(evidenceCoverageEdgeCases.independentlyConfirmed, 1, 'a verified label without evidence and human confirmation must not count as independently confirmed')
assert.equal(evidenceCoverageEdgeCases.withoutSources, 2)
// SLA engine recalculates deadline urgency from the actual clock without mutating commitments.
const slaAtFixedNow = slaEngine.deriveSlaPortfolio(demo.commitments, fixedNow)
assert.equal(slaAtFixedNow.active, 4)
assert.equal(slaAtFixedNow.closed, 1)
assert.equal(slaAtFixedNow.breached, 2)
assert.equal(slaAtFixedNow.watch, 1)
assert.equal(slaAtFixedNow.healthy, 1)
assert.equal(slaAtFixedNow.pendingApproval, 1)
assert.ok(slaAtFixedNow.items.some((item) => item.level === 'pending-approval' && item.action.includes('SLA clock starts')))
assert.equal(slaEngine.filterSlaItems(slaAtFixedNow.items, 'approval').length, 1)
assert.equal(slaAtFixedNow.untracked, 0)
assert.equal(slaAtFixedNow.items[0].level, 'breached')
const dueInEightHours = { promise: 'QA due soon', customer: 'Marlow & Finch', owner: 'QA', due: 'Dec 19, 4:00 AM', dueAt: new Date(fixedNow + 8 * 60 * 60 * 1000).toISOString(), status: 'Open', tone: 'brass' }
assert.equal(slaEngine.assessCommitmentSla(dueInEightHours, fixedNow).level, 'watch')
const overdueTwoDays = { ...dueInEightHours, dueAt: new Date(fixedNow - 48 * 60 * 60 * 1000).toISOString() }
assert.equal(slaEngine.assessCommitmentSla(overdueTwoDays, fixedNow).level, 'escalated')
const overdueFourDays = { ...dueInEightHours, dueAt: new Date(fixedNow - 96 * 60 * 60 * 1000).toISOString() }
assert.equal(slaEngine.assessCommitmentSla(overdueFourDays, fixedNow).level, 'critical')
const unscheduledSla = slaEngine.assessCommitmentSla({ ...dueInEightHours, dueAt: undefined, due: 'Awaiting customer schedule' }, fixedNow)
assert.equal(unscheduledSla.level, 'untracked')
assert.equal(commitmentLogic.getCommitmentTiming(dueInEightHours, Number.NaN), 'unscheduled', 'invalid clocks must never classify a future promise as on track')
const unavailableClockSla = slaEngine.assessCommitmentSla(dueInEightHours, Number.NaN)
assert.equal(unavailableClockSla.level, 'untracked', 'SLA must fail closed while its clock is unavailable')
assert.equal(unavailableClockSla.label, 'Time unavailable')
assert.equal(unavailableClockSla.escalation, 'none', 'an unavailable clock must never trigger a false escalation')
const legacyOverdueSla = slaEngine.assessCommitmentSla({ ...dueInEightHours, dueAt: undefined, due: 'Awaiting date', status: 'Overdue' }, fixedNow)
assert.equal(legacyOverdueSla.level, 'breached')
assert.match(legacyOverdueSla.label, /exact time unavailable/)
const duplicateSlaIds = slaEngine.deriveSlaPortfolio([dueInEightHours, dueInEightHours], fixedNow).items.map((item) => item.id)
assert.equal(new Set(duplicateSlaIds).size, 2)
assert.equal(slaEngine.filterSlaItems(slaAtFixedNow.items, 'overdue').length, 2)
assert.equal(slaEngine.formatDuration(90 * 60 * 1000), '1h 30m')

// Workspace health catches duplicate keys, orphan references, proof without provenance and stale counts.
// Snapshot import validates the complete relationship graph and rejects malformed data atomically.
const exportPayload = {
  exportedAt: fixedDate.toISOString(), product: 'HEILOS IQ', mode: 'frontend-demo',
  customers: demo.customers, records: demo.records, commitments: demo.commitments, auditEvents: auditLib.seededAuditEvents,
}
const validImport = workspaceImport.validateWorkspaceImport(JSON.stringify(exportPayload))
assert.equal(validImport.ok, true)
const conflictReviewImportPayload = JSON.parse(JSON.stringify(exportPayload))
conflictReviewImportPayload.records = conflictReviewImportPayload.records.map((record) => record.id === conflictRecord.id ? supersededReview.record : record)
const conflictReviewImport = workspaceImport.validateWorkspaceImport(JSON.stringify(conflictReviewImportPayload))
assert.equal(conflictReviewImport.ok, true)
assert.equal(conflictReviewImport.snapshot.records.find((record) => record.id === conflictRecord.id).conflictReviews[0].reviewer, 'QA Reviewer')
assert.equal(conflictReviewImport.snapshot.records.find((record) => record.id === conflictRecord.id).conflictReviews[0].selectedSourceRef, conflictRecord.sources[1])
// Promise approval decisions survive a JSON export/import round trip.
const approvalRoundTripPayload = JSON.parse(JSON.stringify(exportPayload))
approvalRoundTripPayload.commitments.push(
  { promise: 'QA approved promise round trip', customer: 'Marlow & Finch', owner: 'QA Owner', due: 'Dec 22, 10:00 AM', dueAt: '2026-12-22T10:00:00+05:30', status: 'Open', tone: 'sage', approvalStatus: 'approved', approvalActor: 'QA Reviewer', approvalAt: '2026-12-18T10:00:00+05:30' },
  { promise: 'QA rejected promise round trip', customer: 'Northstar Supply', owner: 'QA Owner', due: 'Dec 22, 11:00 AM', dueAt: '2026-12-22T11:00:00+05:30', status: 'Cancelled', tone: 'neutral', approvalStatus: 'rejected', approvalActor: 'QA Reviewer', approvalAt: '2026-12-18T10:05:00+05:30', approvalNote: 'Not authorised under the current support policy.' },
)
const approvalRoundTrip = workspaceImport.validateWorkspaceImport(JSON.stringify(approvalRoundTripPayload))
assert.equal(approvalRoundTrip.ok, true)
assert.equal(approvalRoundTrip.snapshot.commitments.find((item) => item.promise === 'QA approved promise round trip').approvalStatus, 'approved')
assert.equal(approvalRoundTrip.snapshot.commitments.find((item) => item.promise === 'QA approved promise round trip').approvalActor, 'QA Reviewer')
assert.equal(approvalRoundTrip.snapshot.commitments.find((item) => item.promise === 'QA rejected promise round trip').approvalStatus, 'rejected')
assert.equal(approvalRoundTrip.snapshot.commitments.find((item) => item.promise === 'QA rejected promise round trip').approvalNote, 'Not authorised under the current support policy.')
const invalidRejectedImport = JSON.parse(JSON.stringify(approvalRoundTripPayload))
invalidRejectedImport.commitments.at(-1).approvalNote = 'No'
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(invalidRejectedImport)).ok, false, 'rejected promises require a complete human reason')
const forgedUndecidedImport = JSON.parse(JSON.stringify(approvalRoundTripPayload))
forgedUndecidedImport.commitments[0] = { ...forgedUndecidedImport.commitments[0], approvalStatus: undefined, approvalActor: 'Forged Reviewer', approvalAt: '2026-12-18T10:00:00+05:30' }
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(forgedUndecidedImport)).ok, false, 'approval metadata without an explicit decision must be rejected')
const forgedPendingImport = JSON.parse(JSON.stringify(approvalRoundTripPayload))
forgedPendingImport.commitments[0] = { ...forgedPendingImport.commitments[0], approvalStatus: 'pending', status: 'Awaiting review', approvalActor: 'Forged Reviewer', approvalAt: '2026-12-18T10:00:00+05:30' }
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(forgedPendingImport)).ok, false, 'pending suggestions cannot carry reviewer decision metadata')
const duplicateConflictReviewImportPayload = JSON.parse(JSON.stringify(conflictReviewImportPayload))
const duplicateReviewRecord = duplicateConflictReviewImportPayload.records.find((record) => record.id === conflictRecord.id)
duplicateReviewRecord.conflictReviews.push({ ...duplicateReviewRecord.conflictReviews[0] })
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(duplicateConflictReviewImportPayload)).ok, false, 'conflict review decision IDs must be unique')
const untrustedProofImportPayload = JSON.parse(JSON.stringify(exportPayload))
untrustedProofImportPayload.records[0] = { ...untrustedProofImportPayload.records[0], status: 'Independently confirmed', proofLevel: 4, resolutionProofStatus: 'verified', sources: [], proofConfirmedBy: null, proofConfirmedAt: null }
const normalizedProofImport = workspaceImport.validateWorkspaceImport(JSON.stringify(untrustedProofImportPayload))
assert.equal(normalizedProofImport.ok, true)
assert.equal(normalizedProofImport.snapshot.records[0].resolutionProofStatus, 'unverified', 'import must demote a verified label without its proof packet')
assert.equal(normalizedProofImport.snapshot.records[0].proofLevel, 3)
assert.deepEqual(validImport.counts, { customers: 4, records: 7, commitments: 6, auditEvents: 4 })
const withExtraFields = JSON.parse(JSON.stringify(exportPayload))
withExtraFields.customers[0].isWorkspaceAdmin = true
withExtraFields.records[0].untrustedPayload = { injected: true }
withExtraFields.auditEvents[0].privateToken = 'must-not-persist'
const sanitizedImport = workspaceImport.validateWorkspaceImport(JSON.stringify(withExtraFields))
assert.equal(sanitizedImport.ok, true)
assert.equal(Object.prototype.hasOwnProperty.call(sanitizedImport.snapshot.customers[0], 'isWorkspaceAdmin'), false)
assert.equal(Object.prototype.hasOwnProperty.call(sanitizedImport.snapshot.records[0], 'untrustedPayload'), false)
assert.equal(Object.prototype.hasOwnProperty.call(sanitizedImport.snapshot.auditEvents[0], 'privateToken'), false)
const invalidAttemptImportPayload = JSON.parse(JSON.stringify(exportPayload))
invalidAttemptImportPayload.records[0].attempts = [{ id: 'ATT-BAD', at: '2026-02-31T10:00:00Z', actor: 'QA', action: 'Scan', outcome: 'failed', detail: 'Invalid calendar date' }]
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(invalidAttemptImportPayload)).ok, false, 'import must reject invalid calendar timestamps on attempts')
const canonicalImportPayload = JSON.parse(JSON.stringify(exportPayload))
canonicalImportPayload.records[0].customer = '  mArLoW & fInCh  '
const canonicalImport = workspaceImport.validateWorkspaceImport(JSON.stringify(canonicalImportPayload))
assert.equal(canonicalImport.ok, true)
assert.equal(canonicalImport.snapshot.records[0].customer, 'Marlow & Finch')
const orphanImportPayload = JSON.parse(JSON.stringify(exportPayload))
orphanImportPayload.records[0].customer = 'Unknown imported organisation'
assert.equal(workspaceImport.validateWorkspaceImport(JSON.stringify(orphanImportPayload)).reason.includes('references a customer that does not exist'), true)
const duplicateImportPayload = JSON.parse(JSON.stringify(exportPayload))
duplicateImportPayload.customers.push({ ...duplicateImportPayload.customers[0], name: duplicateImportPayload.customers[0].name.toUpperCase() })
assert.match(workspaceImport.validateWorkspaceImport(JSON.stringify(duplicateImportPayload)).reason, /unique/i)
assert.match(workspaceImport.validateWorkspaceImport('{broken').reason, /valid JSON/i)
assert.match(workspaceImport.validateWorkspaceImport(JSON.stringify({ customers: [], records: [] })).reason, /must contain/i)
assert.match(workspaceImport.validateWorkspaceImport('x'.repeat(5_000_001)).reason, /5 MB/i)

const cleanHealth = workspaceHealth.deriveWorkspaceHealth({ customers: metricsLib.reconcileCustomerCaseCounts(demo.customers, demo.records), records: demo.records, commitments: demo.commitments })
assert.equal(cleanHealth.critical, 0)
const dirtyCustomer = { ...demo.customers[0], name: 'Unknown Demo Customer', cases: '99 open · 0 resolved' }
const dirtyRecord = { ...demo.records[0], id: 'RI-2048', customer: 'Orphaned Customer', proofLevel: 4, sources: [] }
const dirtyHealth = workspaceHealth.deriveWorkspaceHealth({ customers: [...demo.customers, dirtyCustomer], records: [...demo.records, dirtyRecord], commitments: [...demo.commitments, { ...demo.commitments[0], customer: 'Missing Customer' }] })
assert.ok(dirtyHealth.critical >= 2)
assert.ok(dirtyHealth.warnings >= 1)
assert.ok(dirtyHealth.issues.some((issue) => issue.code === 'orphan-case'))
assert.ok(dirtyHealth.issues.some((issue) => issue.code === 'invalid-verification-proof'))
assert.ok(dirtyHealth.issues.some((issue) => issue.code === 'duplicate-case-id'))
const nonIsoTimeRecord = { ...demo.records[1], id: 'RI-TIME-1', updatedAt: '2026-12-19 10:00', attempts: [{ id: 'ATT-TIME-1', at: '2026-12-19T10:00:00', actor: 'QA', action: 'Carrier check', outcome: 'attempted', detail: 'Timezone is missing' }] }
const timeHealth = workspaceHealth.deriveWorkspaceHealth({ customers: metricsLib.reconcileCustomerCaseCounts(demo.customers, [...demo.records, nonIsoTimeRecord]), records: [...demo.records, nonIsoTimeRecord], commitments: demo.commitments })
assert.ok(timeHealth.issues.some((issue) => issue.code === 'invalid-case-timestamp'), 'health diagnostics require explicit ISO timezone offsets for record timestamps')
assert.ok(timeHealth.issues.some((issue) => issue.code === 'invalid-attempt-timestamp'), 'health diagnostics require explicit ISO timezone offsets for attempt timestamps')
const reusedAttempt = { ...nonIsoTimeRecord, id: 'RI-TIME-2', attempts: [{ id: demo.records[0].attempts[0].id, at: '2026-12-19T10:00:00Z', actor: 'QA', action: 'Reused ID', outcome: 'attempted', detail: 'Duplicate across cases' }] }
const globalAttemptHealth = workspaceHealth.deriveWorkspaceHealth({ customers: metricsLib.reconcileCustomerCaseCounts(demo.customers, [...demo.records, reusedAttempt]), records: [...demo.records, reusedAttempt], commitments: demo.commitments })
assert.ok(globalAttemptHealth.issues.some((issue) => issue.code === 'duplicate-attempt-id'), 'attempt IDs must be unique across the workspace, not just within a case')
assert.ok(dirtyHealth.score < cleanHealth.score)
assert.equal(workspaceHealth.getProofSourceCoverage([]), 0)
assert.equal(workspaceHealth.getAverageProofLevel([]), 0)

const emptyActivity = analyticsLib.deriveRecordActivitySeries([], 7, fixedNow)
assert.equal(emptyActivity.plottedRecords, 0)
assert.equal(emptyActivity.maxValue, 1)
assert.equal(analyticsLib.deriveEvidenceCoverage([]).sourceCoveragePercent, 0)

// The Continuity Signal Desk turns shared operational records into explainable, prioritised work.
const signalPortfolio = operationalSignals.deriveOperationalSignals({
  customers: demo.customers,
  records: demo.records,
  commitments: demo.commitments,
  now: fixedNow,
})
assert.equal(signalPortfolio.generatedAt, new Date(fixedNow).toISOString())
assert.equal(signalPortfolio.total, signalPortfolio.items.length)
assert.equal(signalPortfolio.total, signalPortfolio.critical + signalPortfolio.high + signalPortfolio.medium + signalPortfolio.low)
assert.ok(signalPortfolio.items.some((item) => item.kind === 'commitment-overdue' && item.priority === 'high'))
assert.ok(signalPortfolio.items.some((item) => item.kind === 'commitment-due-soon' && item.priority === 'medium'))
assert.ok(signalPortfolio.items.some((item) => item.kind === 'commitment-awaiting-approval' && item.priority === 'medium' && /not active until/i.test(item.summary)))
assert.ok(signalPortfolio.items.some((item) => item.kind === 'contradiction-review' && item.destination === 'Contradiction watch'))
assert.ok(signalPortfolio.items.some((item) => item.kind === 'evidence-review' && item.destination === 'Resolution intelligence'))
assert.ok(signalPortfolio.items.some((item) => item.kind === 'customer-health' && item.destination === 'Customers'))
assert.equal(signalPortfolio.items[0].score >= signalPortfolio.items.at(-1).score, true)
assert.equal(signalPortfolio.byCategory.commitment + signalPortfolio.byCategory.case + signalPortfolio.byCategory.customer, signalPortfolio.total)
const scheduledCommitment = { promise: 'Set review window', customer: 'Northstar Supply', owner: 'QA', due: 'No deadline', status: 'Open', tone: 'neutral' }
const unscheduledSignals = operationalSignals.deriveOperationalSignals({ customers: demo.customers, records: [], commitments: [scheduledCommitment], now: fixedNow })
assert.equal(unscheduledSignals.items[0].kind, 'commitment-unscheduled')
assert.equal(unscheduledSignals.items[0].priority, 'low')
const staleCase = { ...demo.records[1], id: 'QA-STALE', status: 'In progress', updatedAt: new Date(fixedNow - 10 * 24 * 60 * 60 * 1000).toISOString() }
const staleSignals = operationalSignals.deriveOperationalSignals({ customers: demo.customers, records: [staleCase], commitments: [], now: fixedNow })
assert.equal(staleSignals.items.some((item) => item.kind === 'stale-case' && item.priority === 'medium'), true)
const freshCase = { ...staleCase, id: 'QA-FRESH', updatedAt: new Date(fixedNow - 3 * 60 * 60 * 1000).toISOString() }
assert.equal(operationalSignals.deriveOperationalSignals({ customers: demo.customers, records: [freshCase], commitments: [], now: fixedNow }).items.some((item) => item.kind === 'stale-case'), false)



// Workflow Studio evaluates typed policies against a fixed workspace snapshot without side effects.
const policySnapshot = JSON.parse(workflowStudio.serializeWorkflowRules(workflowStudio.defaultWorkflowRules))
assert.equal(workflowStudio.parseWorkflowRules(JSON.stringify(policySnapshot)).length, workflowStudio.defaultWorkflowRules.length)
assert.equal(workflowStudio.parseWorkflowRules('{broken'), null)
assert.equal(workflowStudio.parseWorkflowRules(JSON.stringify([{ ...policySnapshot[0], enabled: 'yes' }])), null)
assert.equal(workflowStudio.parseWorkflowRules(JSON.stringify([{ ...policySnapshot[0], id: '__proto__' }])), null)
assert.equal(workflowStudio.parseWorkflowRules(JSON.stringify([policySnapshot[0], policySnapshot[0]])), null)
assert.equal(workflowStudio.parseWorkflowRules('x'.repeat(100_001)), null)
assert.match(workflowStudio.validateNewWorkflowRule({ name: ' ', description: '', trigger: 'commitment-overdue', action: 'prepare-owner-update', priority: 'high', windowHours: 24 }), /name/i)
assert.match(workflowStudio.validateNewWorkflowRule({ name: 'Rule', description: '', trigger: 'commitment-overdue', action: 'prepare-owner-update', priority: 'high', windowHours: 169 }), /window/i)
assert.equal(workflowStudio.validateNewWorkflowRule({ name: 'Rule', description: 'Check overdue', trigger: 'commitment-overdue', action: 'prepare-owner-update', priority: 'high', windowHours: 24 }), null)
const workflowSimulation = workflowStudio.simulateWorkflowRules(workflowStudio.defaultWorkflowRules, {
  customers: demo.customers, records: demo.records, commitments: demo.commitments, now: fixedNow,
})
assert.equal(workflowSimulation.simulatedAt, new Date(fixedNow).toISOString())
assert.equal(workflowSimulation.enabledRules, workflowStudio.defaultWorkflowRules.length)
assert.ok(workflowSimulation.matches.some((match) => match.entityType === 'commitment' && match.ruleId === 'rule-overdue-commitments'))
assert.ok(workflowSimulation.matches.some((match) => match.entityType === 'case' && match.ruleId === 'rule-contradiction'))
assert.ok(workflowSimulation.matches.some((match) => match.entityType === 'customer' && match.ruleId === 'rule-customer-health'))
assert.ok(workflowSimulation.matches.every((match) => match.previewOnly === true))
assert.equal(workflowSimulation.matches.length, new Set(workflowSimulation.matches.map((match) => match.id)).size)
const pausedWorkflowRules = workflowStudio.defaultWorkflowRules.map((rule) => ({ ...rule, enabled: false }))
assert.equal(workflowStudio.simulateWorkflowRules(pausedWorkflowRules, { customers: demo.customers, records: demo.records, commitments: demo.commitments, now: fixedNow }).matches.length, 0)
const noWorkflowRules = workflowStudio.simulateWorkflowRules([], { customers: [], records: [], commitments: [], now: fixedNow })
assert.equal(noWorkflowRules.evaluatedRecords, 0)
assert.equal(noWorkflowRules.byPriority.critical, 0)

assert.equal(stats.proofLevels.reduce((sum, count) => sum + count, 0), demo.records.length)
assert.equal(metricsLib.getRecordProofLevel(demo.records.find((row) => row.id === 'RI-2017')), 3)
assert.equal(metricsLib.getRecordProofLevel(demo.records.find((row) => row.id === 'RI-1987')), 4)
const reviewedCase = { id: 'TEST-REVIEWED', title: 'Reviewed conflict', customer: 'Marlow & Finch', detail: 'Review is complete', owner: 'QA', status: 'Resolved after review', tone: 'sage', date: 'Test', proofLevel: 1 }
assert.equal(metricsLib.deriveWorkspaceMetrics(demo.customers, [...demo.records, reviewedCase], demo.commitments, fixedNow).needsReview, stats.needsReview)
assert.equal(metricsLib.isActiveConflictRecord(reviewedCase), false)
assert.equal([...demo.records, reviewedCase].filter(metricsLib.isActiveConflictRecord).length, 1)
const awaitingConflict = { ...reviewedCase, id: 'TEST-ACTIVE-CONFLICT', status: 'Under review' }
assert.equal(metricsLib.isActiveConflictRecord(awaitingConflict), true)
const canceledCommitment = { promise: 'Canceled', customer: 'Test', owner: 'QA', due: 'Dec 17, 5:00 PM', dueAt: '2026-12-17T17:00:00+05:30', status: 'Canceled', tone: 'neutral' }
assert.equal(metricsLib.deriveWorkspaceMetrics(demo.customers, demo.records, [...demo.commitments, canceledCommitment], fixedNow).openCommitments, stats.openCommitments)

const addedCase = {
  id: 'TEST-0001', title: 'Metric test record', customer: 'Marlow & Finch',
  detail: 'Temporary test only', owner: 'QA Runner', status: 'Open', tone: 'neutral', date: 'Test',
}
const changedStats = metricsLib.deriveWorkspaceMetrics(demo.customers, [...demo.records, addedCase], demo.commitments, fixedNow)
assert.equal(changedStats.openCases, 6)
const customerCounts = metricsLib.getCustomerCaseCounts('Marlow & Finch', [...demo.records, addedCase])
assert.equal(customerCounts.open, 3)
assert.equal(customerCounts.resolved, 1)

const reconciled = metricsLib.reconcileCustomerCaseCounts(demo.customers, [...demo.records, addedCase])
assert.equal(reconciled.find((customer) => customer.name === 'Marlow & Finch').cases, '3 open · 1 resolved')
assert.equal(csvLib.escapeCsvCell('=1+1'), "'=1+1")
assert.equal(csvLib.escapeCsvCell('  @SUM(A1:A2)'), "'  @SUM(A1:A2)")
assert.equal(csvLib.escapeCsvCell('A, "quoted" value'), '"A, ""quoted"" value"')
assert.equal(csvLib.escapeCsvCell(-12), '-12')

global.window = { setTimeout: (...args) => setTimeout(...args) }

async function runAssistantRegressionTests() {
  const mixedReply = await getDemoAssistantReply('show contradictions', [], {
    customers: demo.customers,
    records: [reviewedCase, awaitingConflict],
    commitments: demo.commitments,
  })
  assert.match(mixedReply, /TEST-ACTIVE-CONFLICT/)
  assert.doesNotMatch(mixedReply, /TEST-REVIEWED/)

  const closedOnlyReply = await getDemoAssistantReply('show contradictions', [], {
    customers: demo.customers,
    records: [reviewedCase],
    commitments: demo.commitments,
  })
  assert.match(closedOnlyReply, /no active conflict-marked case records/i)

  console.log('Business-logic tests passed: SLA timing/escalation engine, workspace data-health diagnostics, secure JSON snapshot import validation/canonicalisation, approval-state round trips and unknown-field stripping, reasoned conflict review transitions, shared metrics, data-derived activity series, owner workload, evidence-source coverage, date parsing, date-aware deadlines, deadline validation (including overdue-edit rules), terminal spelling/statuses, review-queue reconciliation, legacy edit states, proof ladder, customer reconciliation, assistant conflict filtering, audit actor normalization, atomic customer rename cascades (including display-name casing changes), canonical customer reference validation, restored-snapshot orphan filtering, collision-resistant local ID generation, record/commitment upserts, identity collision prevention, closure/reopen proof reset rules, bounded inbox and assistant history (including JSON escape expansion, prototype-key defense and allowed attachment metadata), explainable continuity signal scoring and navigation targets, typed workflow policy validation/simulation/dry-run outcomes, and validation, source-linked continuity briefs (including explicit unknowns, exact customer isolation, overdue commitments, active conflicts and evidence-backed outcomes), controlled three-arm Hindsight retrieval coverage benchmarking with provenance and missing-result handling, audit-event validation/deduplication and CSV formula neutralization.')
}

runAssistantRegressionTests().catch((error) => {
  console.error('Business-logic regression test failed:', error)
  process.exitCode = 1
})
