export type HindsightDemoRecallMemory = {
  id: string
  type: 'world' | 'experience' | 'observation'
  text: string
  scopeVerified: true
}

export type HindsightDemoRecallClassification =
  | { status: 'invalid' }
  | { status: 'out_of_scope' }
  | { status: 'verified'; memory: HindsightDemoRecallMemory }

export function classifyHindsightDemoRecallResult(
  value: unknown,
  expectedContext: string,
): HindsightDemoRecallClassification

export function summariseHindsightDemoRecallResults(
  results: unknown[],
  expectedContext: string,
  limit?: number,
): {
  memories: HindsightDemoRecallMemory[]
  resultCount: number
  suppressedOutOfScopeCount: number
  suppressedInvalidResultCount: number
  omittedByResultLimitCount: number
}


export function summariseHindsightDemoRecallPayload(
  payload: unknown,
  expectedContext: string,
  limit?: number,
): {
  memories: HindsightDemoRecallMemory[]
  resultCount: number
  suppressedOutOfScopeCount: number
  suppressedInvalidResultCount: number
  omittedByResultLimitCount: number
}
