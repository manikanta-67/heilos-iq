export function createAsyncTtlCache({ ttlMs, maxEntries = 128 }) {
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new TypeError('ttlMs must be a positive number')
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new TypeError('maxEntries must be a positive integer')

  const entries = new Map()

  return {
    async get(key, loader, options = {}) {
      if (typeof key !== 'string' || !key || typeof loader !== 'function') {
        throw new TypeError('A non-empty key and loader function are required')
      }

      const now = Date.now()
      const cached = entries.get(key)
      if (!options.forceRefresh && cached && cached.expiresAt > now) {
        return cached.promise ?? cached.value
      }
      if (cached) entries.delete(key)

      const entry = { expiresAt: now + ttlMs, promise: null, value: undefined }
      const pending = Promise.resolve().then(loader)
      entry.promise = pending
      entries.set(key, entry)

      while (entries.size > maxEntries) {
        const oldestKey = entries.keys().next().value
        if (oldestKey === undefined) break
        entries.delete(oldestKey)
      }

      try {
        const value = await pending
        if (entries.get(key) === entry) {
          entry.value = value
          entry.promise = null
          entry.expiresAt = Date.now() + ttlMs
        }
        return value
      } catch (error) {
        if (entries.get(key) === entry) entries.delete(key)
        throw error
      }
    },
    clear() {
      entries.clear()
    },
    size() {
      return entries.size
    },
  }
}
