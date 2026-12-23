import 'server-only'
import { createHash } from 'node:crypto'
import { createAsyncTtlCache } from '@/lib/server/async-ttl-cache.mjs'
import { readBoundedResponseText } from '@/lib/server/bounded-response.mjs'
import {
  HINDSIGHT_DEMO_BANK_NAME,
  HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER,
  HINDSIGHT_DEMO_TAGS,
  HINDSIGHT_DEMO_DATASET,
  HINDSIGHT_DEMO_CUSTOMER,
  HINDSIGHT_DEMO_CASE_ID,
  HINDSIGHT_DEMO_SHIPMENT,
  HINDSIGHT_DEMO_DOCUMENT_ID,
  isDedicatedHindsightDemoBankId,
  isHindsightDemoRetainAcknowledgement,
} from '@/lib/hindsight-demo-scope'
import { HINDSIGHT_DEMO_CONTEXT, getHindsightUrlPolicyOptions, isAllowedHindsightBaseUrl } from '@/lib/server/hindsight-scope'
import { summariseHindsightDemoRecallPayload } from '@/lib/server/hindsight-recall-results.mjs'
import { hasStrongHindsightOperatorToken } from '@/lib/server/hindsight-config-policy.mjs'

type JsonRecord = Record<string, unknown>

const syntheticBankVerificationCache = createAsyncTtlCache<{ bankId: string; bankName: string }>({ ttlMs: 90_000, maxEntries: 8 })

export function getHindsightConfig() {
  const rawBaseUrl = process.env.HINDSIGHT_BASE_URL ?? 'https://api.hindsight.ai'
  const baseUrl = rawBaseUrl.trim().replace(/\/+$/, '')
  const apiKey = process.env.HINDSIGHT_API_KEY?.trim()
  const bankId = process.env.HINDSIGHT_DEMO_BANK_ID?.trim()
  const operatorToken = process.env.HINDSIGHT_DEMO_OPERATOR_TOKEN?.trim()
  const valid = Boolean(
    apiKey
      && bankId
      && operatorToken
      && hasStrongHindsightOperatorToken(operatorToken)
      && isDedicatedHindsightDemoBankId(bankId)
      && isAllowedHindsightBaseUrl(baseUrl, getHindsightUrlPolicyOptions()),
  )
  return { baseUrl, apiKey, bankId, operatorToken, configured: valid }
}

async function hindsightRequest(path: string, method: 'GET' | 'POST' | 'PUT', apiKey: string, baseUrl: string, body?: JsonRecord) {
  const url = new URL(path, `${baseUrl}/`)
  const response = await fetch(url, {
    method,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  let responseText: string
  try {
    responseText = await readBoundedResponseText(response, 2_000_000)
  } catch {
    throw new Error('HINDSIGHT_RESPONSE_INVALID_OR_TOO_LARGE')
  }
  let payload: unknown = null
  try { payload = JSON.parse(responseText) } catch { /* handled by the generic provider failure below */ }
  if (!response.ok || !payload || typeof payload !== 'object' || Array.isArray(payload)) {
    // Provider body is deliberately not returned or logged: it may disclose internal details.
    const error = new Error(`Hindsight request failed (${response.status}).`)
    Object.assign(error, { status: response.status })
    throw error
  }
  return payload as JsonRecord
}

export async function verifySyntheticDemoBank(
  config = getHindsightConfig(),
  options: { forceRefresh?: boolean } = {},
) {
  if (!config.configured || !config.apiKey || !config.bankId) throw new Error('HINDSIGHT_NOT_CONFIGURED')
  const verificationKey = createHash('sha256')
    .update([config.baseUrl, config.apiKey, config.bankId, HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER].join('\\0'))
    .digest('hex')

  return syntheticBankVerificationCache.get(verificationKey, async () => {
    const query = new URLSearchParams({ q: config.bankId!, limit: '100', offset: '0' })
    const listBanks = async () => {
      const payload = await hindsightRequest(`/v1/default/banks?${query.toString()}`, 'GET', config.apiKey!, config.baseUrl)
      const banks = Array.isArray(payload.banks) ? payload.banks : []
      return banks.find((bank) => Boolean(bank && typeof bank === 'object' && !Array.isArray(bank)
        && 'bank_id' in bank && bank.bank_id === config.bankId)) as JsonRecord | undefined
    }

    let match = await listBanks()
    if (!match) {
      const marker = HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER
      const created = await hindsightRequest(`/v1/default/banks/${encodeURIComponent(config.bankId!)}`, 'PUT', config.apiKey!, config.baseUrl, {
        name: HINDSIGHT_DEMO_BANK_NAME,
        reflect_mission: `HEILOS IQ synthetic benchmark memory only. ${marker} Use only the fictional Marlow & Finch support fixture. Never mix real customer records into this bank.`,
        retain_mission: `Retain only the fixed fictional HEILOS IQ benchmark scenario. ${marker} Do not retain arbitrary user-entered or production customer data.`,
        retain_extraction_mode: 'concise',
      })
      if (created.bank_id !== config.bankId) throw new Error('HINDSIGHT_DEMO_BANK_CREATE_UNCONFIRMED')
      match = await listBanks()
    }

    if (!match || match.name !== HINDSIGHT_DEMO_BANK_NAME
        || typeof match.mission !== 'string' || !match.mission.includes(HINDSIGHT_DEMO_BANK_DESCRIPTION_MARKER)) {
      throw new Error('HINDSIGHT_DEMO_BANK_SCOPE_INVALID')
    }
    return { bankId: config.bankId!, bankName: HINDSIGHT_DEMO_BANK_NAME }
  }, options)
}

export async function retainSyntheticScenario() {
  const config = getHindsightConfig()
  const bank = await verifySyntheticDemoBank(config)
  const timestamp = new Date().toISOString()
  const content = [
    `Customer: ${HINDSIGHT_DEMO_CUSTOMER}.`,
    `Support case: ${HINDSIGHT_DEMO_CASE_ID}, replacement shipment ${HINDSIGHT_DEMO_SHIPMENT}.`,
    'The customer asked for a delivery-window update for the replacement shipment.',
    'Nina Patel owns the follow-up. The recorded commitment is to confirm the replacement shipment; its due time was 18 December 2026 at 10:00 Asia/Kolkata.',
    'A carrier status scan was requested, but the carrier portal had no current acceptance scan.',
    'A dispatch reference was located, but there was no independent carrier event.',
    'The delivery status is not verified. A current carrier scan is required before making any delivery claim.',
    'This is a fixed fictional benchmark scenario. Do not treat it as live customer information.',
  ].join(' ')

  const payload = await hindsightRequest(`/v1/default/banks/${encodeURIComponent(bank.bankId)}/memories`, 'POST', config.apiKey!, config.baseUrl, {
    async: false,
    items: [{
      content,
      context: HINDSIGHT_DEMO_CONTEXT,
      timestamp,
      document_id: HINDSIGHT_DEMO_DOCUMENT_ID,
      metadata: {
        dataset: HINDSIGHT_DEMO_DATASET,
        customer: HINDSIGHT_DEMO_CUSTOMER,
        caseId: HINDSIGHT_DEMO_CASE_ID,
        shipment: HINDSIGHT_DEMO_SHIPMENT,
        scope: 'synthetic-demo-only',
      },
      tags: [...HINDSIGHT_DEMO_TAGS],
    }],
  })
  if (!isHindsightDemoRetainAcknowledgement(payload, bank.bankId)) throw new Error('HINDSIGHT_RETAIN_ACKNOWLEDGEMENT_INVALID')
  return { bankName: bank.bankName, occurredAt: timestamp, message: 'Synchronous Hindsight retain completed for the fixed synthetic fixture.' }
}

export async function recallSyntheticScenario() {
  const config = getHindsightConfig()
  const bank = await verifySyntheticDemoBank(config)
  const query = 'Recall the prior support interaction, case RI-2048, replacement shipment 8831, follow-up owner, outstanding commitment, and the evidence required before confirming delivery.'
  const payload = await hindsightRequest(`/v1/default/banks/${encodeURIComponent(bank.bankId)}/memories/recall`, 'POST', config.apiKey!, config.baseUrl, {
    query,
    tags: [...HINDSIGHT_DEMO_TAGS],
    tags_match: 'all_strict',
    budget: 'mid',
    max_tokens: 1_200,
  })
  const summary = summariseHindsightDemoRecallPayload(payload, HINDSIGHT_DEMO_CONTEXT, 12)
  return {
    bankName: bank.bankName,
    occurredAt: new Date().toISOString(),
    ...summary,
  }
}
