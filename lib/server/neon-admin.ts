import 'server-only'
import { neon } from '@neondatabase/serverless'

type Row = Record<string, unknown>
type AdminError = { code?: string; message: string }
type AdminResult<T> = { data: T | null; error: AdminError | null }

const allowedTables = new Set([
  'customer_memory_banks',
  'recalliq_hindsight_outbox',
  'messages',
  'customers',
  'tickets',
])

const rpcArguments: Record<string, string[]> = {
  consume_recalliq_rate_limit: ['p_key', 'p_maximum', 'p_window_seconds'],
  claim_recalliq_hindsight_outbox: ['p_limit', 'p_worker_id'],
  complete_recalliq_hindsight_outbox: ['p_outbox_id', 'p_worker_id'],
  fail_recalliq_hindsight_outbox: ['p_outbox_id', 'p_worker_id', 'p_error_code', 'p_terminal', 'p_retry_at'],
}

function getSql() {
  const connectionString = process.env.DATABASE_URL?.trim()
  if (!connectionString) throw new Error('DATABASE_URL is not configured.')
  return neon(connectionString)
}

function safeIdentifier(value: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(value)) throw new Error('Invalid database identifier.')
  return `"${value}"`
}

function asAdminError(cause: unknown): AdminError {
  if (cause && typeof cause === 'object') {
    const item = cause as { code?: unknown; message?: unknown }
    return {
      ...(typeof item.code === 'string' ? { code: item.code } : {}),
      message: typeof item.message === 'string' ? item.message : 'Database operation failed.',
    }
  }
  return { message: 'Database operation failed.' }
}

class AdminQuery implements PromiseLike<AdminResult<Row[]>> {
  private columns = '*'
  private readonly filters: Array<{ column: string; value: unknown }> = []
  private ordering: { column: string; ascending: boolean } | null = null
  private rowLimit: number | null = null

  constructor(private readonly table: string) {
    if (!allowedTables.has(table)) throw new Error('This table is not available to the server admin adapter.')
  }

  select(columns = '*') {
    const requested = columns.split(',').map((column) => column.trim())
    if (!requested.length || requested.some((column) => column !== '*' && !/^[a-z_][a-z0-9_]*$/i.test(column))) {
      throw new Error('Invalid database column selection.')
    }
    this.columns = requested.map((column) => column === '*' ? '*' : safeIdentifier(column)).join(', ')
    return this
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column: safeIdentifier(column), value })
    return this
  }

  order(column: string, options: { ascending?: boolean } = {}) {
    this.ordering = { column: safeIdentifier(column), ascending: options.ascending !== false }
    return this
  }

  limit(value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 1000) throw new Error('Invalid database row limit.')
    this.rowLimit = value
    return this
  }

  async maybeSingle(): Promise<AdminResult<Row>> {
    const result = await this.execute()
    return { data: result.data?.[0] ?? null, error: result.error }
  }

  async insert(value: Row): Promise<AdminResult<Row>> {
    if (this.table !== 'customer_memory_banks') throw new Error('Insert is not allowed for this admin table.')
    const entries = Object.entries(value)
    if (!entries.length || entries.some(([key]) => !/^[a-z_][a-z0-9_]*$/i.test(key))) {
      throw new Error('Invalid insert payload.')
    }
    const columns = entries.map(([key]) => safeIdentifier(key)).join(', ')
    const placeholders = entries.map((_, index) => `$${index + 1}`).join(', ')
    try {
      const rows = await getSql().query(
        `INSERT INTO public.customer_memory_banks (${columns}) VALUES (${placeholders}) RETURNING *`,
        entries.map(([, item]) => item),
      ) as Row[]
      return { data: rows[0] ?? null, error: null }
    } catch (cause) {
      return { data: null, error: asAdminError(cause) }
    }
  }

  private async execute(): Promise<AdminResult<Row[]>> {
    const values = this.filters.map((filter) => filter.value)
    const where = this.filters.length
      ? ` WHERE ${this.filters.map((filter, index) => `${filter.column} = $${index + 1}`).join(' AND ')}`
      : ''
    const order = this.ordering
      ? ` ORDER BY ${this.ordering.column} ${this.ordering.ascending ? 'ASC' : 'DESC'}`
      : ''
    const limit = this.rowLimit === null ? '' : ` LIMIT ${this.rowLimit}`
    try {
      const rows = await getSql().query(
        `SELECT ${this.columns} FROM public.${safeIdentifier(this.table)}${where}${order}${limit}`,
        values,
      ) as Row[]
      return { data: rows, error: null }
    } catch (cause) {
      return { data: null, error: asAdminError(cause) }
    }
  }

  then<TResult1 = AdminResult<Row[]>, TResult2 = never>(
    onfulfilled?: ((value: AdminResult<Row[]>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled ?? undefined, onrejected ?? undefined)
  }
}

/**
 * Restricted database-owner adapter for server-only maintenance paths.
 * User-facing API reads/writes must continue through the Neon Data API client
 * with the authenticated user's JWT and the database RLS policies.
 */
export function createSupabaseAdminClient() {
  return {
    from(table: string) {
      return new AdminQuery(table)
    },
    async rpc(name: string, args: Row = {}): Promise<AdminResult<unknown>> {
      const expected = rpcArguments[name]
      if (!expected) return { data: null, error: { message: 'This admin RPC is not allowlisted.' } }
      if (expected.some((key) => !(key in args))) {
        return { data: null, error: { message: 'Required RPC parameters are missing.' } }
      }
      const placeholders = expected.map((_, index) => `$${index + 1}`).join(', ')
      try {
        const rows = await getSql().query(
          `SELECT * FROM public.${safeIdentifier(name)}(${placeholders})`,
          expected.map((key) => args[key]),
        ) as Row[]
        if (name === 'complete_recalliq_hindsight_outbox' || name === 'fail_recalliq_hindsight_outbox') {
          const firstRow = rows[0] ?? {}
          return { data: rows.length === 1 ? Object.values(firstRow)[0] ?? false : false, error: null }
        }
        return { data: rows, error: null }
      } catch (cause) {
        return { data: null, error: asAdminError(cause) }
      }
    },
  }
}
