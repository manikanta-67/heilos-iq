import 'server-only'

// Kept at the old import path while the application routes are migrated.
// This adapter only exposes a small allowlist of server maintenance queries.
export { createSupabaseAdminClient } from '@/lib/server/neon-admin'
