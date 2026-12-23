export type AsyncTtlCache<T> = {
  get(key: string, loader: () => Promise<T>, options?: { forceRefresh?: boolean }): Promise<T>
  clear(): void
  size(): number
}

export function createAsyncTtlCache<T>(options: { ttlMs: number; maxEntries?: number }): AsyncTtlCache<T>
