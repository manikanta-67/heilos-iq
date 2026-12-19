import 'server-only'

import { getHindsightUrlPolicyOptions, isAllowedHindsightBaseUrl } from '@/lib/server/hindsight-url-policy.mjs'

export { getHindsightUrlPolicyOptions, isAllowedHindsightBaseUrl }

/** Stable context marker retained with each synthetic fixture memory. */
export const HINDSIGHT_DEMO_CONTEXT =
  'HEILOS RecallIQ synthetic customer-support continuity fixture · heilos-recalliq-synthetic-v1'
