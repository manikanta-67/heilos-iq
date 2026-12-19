export type HindsightUrlPolicyEnvironment = {
  HINDSIGHT_ALLOWED_HOSTS?: string
  NODE_ENV?: string
}

export function getHindsightUrlPolicyOptions(
  environment?: HindsightUrlPolicyEnvironment,
): { production: boolean; allowedHosts: string }

export function isAllowedHindsightBaseUrl(
  value: string,
  options?: { production?: boolean; allowedHosts?: string },
): boolean
