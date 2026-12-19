import type { CommitmentRecord, CustomerRecord, RecordRow } from '@/lib/demo-data'
import { reconcileCustomerCaseCounts } from '@/lib/metrics'

export type TransactionFailure = 'not-found' | 'duplicate' | 'invalid-name' | 'invalid-reference'

export type TransactionResult<T> =
  | { ok: true; value: T; operation: 'created' | 'updated' }
  | { ok: false; reason: TransactionFailure }

export type WorkspaceCollections = {
  customers: CustomerRecord[]
  records: RecordRow[]
  commitments: CommitmentRecord[]
}

const normalizedKey = (value: string) => value.trim().normalize('NFKC').toLocaleLowerCase()

function initialsFor(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase() ?? '')
    .join('')
    .slice(0, 2) || 'CU'
}

/** Add a customer without allowing case-insensitive duplicate identities. */
export function createCustomerTransaction(
  customers: CustomerRecord[],
  records: RecordRow[],
  customer: CustomerRecord,
): TransactionResult<CustomerRecord[]> {
  const name = customer.name.trim()
  if (!name) return { ok: false, reason: 'invalid-name' }
  if (customers.some((item) => normalizedKey(item.name) === normalizedKey(name))) {
    return { ok: false, reason: 'duplicate' }
  }

  const nextCustomer: CustomerRecord = {
    ...customer,
    name,
    initials: customer.initials.trim() || initialsFor(name),
  }
  return {
    ok: true,
    operation: 'created',
    value: reconcileCustomerCaseCounts([nextCustomer, ...customers], records),
  }
}

/**
 * Update a customer atomically across the local collections.
 * Renaming a customer cascades to its cases and commitments so linked records
 * cannot become orphaned. Historical audit events deliberately retain the name
 * that was in effect when each event was created.
 */
export function updateCustomerTransaction(
  collections: WorkspaceCollections,
  currentName: string,
  changes: Partial<CustomerRecord>,
): TransactionResult<WorkspaceCollections> {
  const currentKey = normalizedKey(currentName)
  const current = collections.customers.find((item) => normalizedKey(item.name) === currentKey)
  if (!current) return { ok: false, reason: 'not-found' }

  const nextName = (changes.name ?? current.name).trim()
  if (!nextName) return { ok: false, reason: 'invalid-name' }
  const nextKey = normalizedKey(nextName)
  if (collections.customers.some((item) => normalizedKey(item.name) === nextKey && normalizedKey(item.name) !== currentKey)) {
    return { ok: false, reason: 'duplicate' }
  }

  // A display-name casing change also needs to cascade so references stay canonical.
  const renamed = nextName !== current.name
  const nextCustomer: CustomerRecord = {
    ...current,
    ...changes,
    name: nextName,
    initials: changes.initials?.trim() || (renamed ? initialsFor(nextName) : current.initials),
    last: changes.last ?? (renamed ? 'Just updated' : current.last),
  }
  const customers = collections.customers.map((item) => normalizedKey(item.name) === currentKey ? nextCustomer : item)
  const records = renamed
    ? collections.records.map((item) => normalizedKey(item.customer) === currentKey ? { ...item, customer: nextName } : item)
    : collections.records
  const commitments = renamed
    ? collections.commitments.map((item) => normalizedKey(item.customer) === currentKey ? { ...item, customer: nextName } : item)
    : collections.commitments

  return {
    ok: true,
    operation: 'updated',
    value: {
      customers: reconcileCustomerCaseCounts(customers, records),
      records,
      commitments,
    },
  }
}

/** Insert or replace a case by stable ID, always returning a new collection. */
export function upsertRecordTransaction(
  records: RecordRow[],
  record: RecordRow,
): TransactionResult<RecordRow[]> {
  const id = record.id.trim()
  if (!id) return { ok: false, reason: 'invalid-reference' }
  const exists = records.some((item) => item.id === id)
  const normalizedRecord = { ...record, id }
  return {
    ok: true,
    operation: exists ? 'updated' : 'created',
    value: [normalizedRecord, ...records.filter((item) => item.id !== id)],
  }
}

/** Insert or replace a commitment by its customer + promise identity. */
export function upsertCommitmentTransaction(
  commitments: CommitmentRecord[],
  commitment: CommitmentRecord,
): TransactionResult<CommitmentRecord[]> {
  const promise = commitment.promise.trim()
  const customer = commitment.customer.trim()
  if (!promise || !customer) return { ok: false, reason: 'invalid-reference' }
  const key = `${normalizedKey(customer)}\u0000${normalizedKey(promise)}`
  const exists = commitments.some((item) => `${normalizedKey(item.customer)}\u0000${normalizedKey(item.promise)}` === key)
  const normalizedCommitment = { ...commitment, promise, customer }
  return {
    ok: true,
    operation: exists ? 'updated' : 'created',
    value: [normalizedCommitment, ...commitments.filter((item) => `${normalizedKey(item.customer)}\u0000${normalizedKey(item.promise)}` !== key)],
  }
}

/** Update a commitment by its current identity, rejecting identity collisions. */
export function updateCommitmentTransaction(
  commitments: CommitmentRecord[],
  currentPromise: string,
  currentCustomer: string,
  changes: Partial<CommitmentRecord>,
): TransactionResult<CommitmentRecord[]> {
  const currentKey = `${normalizedKey(currentCustomer)}\u0000${normalizedKey(currentPromise)}`
  const current = commitments.find((item) => `${normalizedKey(item.customer)}\u0000${normalizedKey(item.promise)}` === currentKey)
  if (!current) return { ok: false, reason: 'not-found' }

  const nextPromise = (changes.promise ?? current.promise).trim()
  const nextCustomer = (changes.customer ?? current.customer).trim()
  if (!nextPromise || !nextCustomer) return { ok: false, reason: 'invalid-reference' }
  const nextKey = `${normalizedKey(nextCustomer)}\u0000${normalizedKey(nextPromise)}`
  if (commitments.some((item) => {
    const key = `${normalizedKey(item.customer)}\u0000${normalizedKey(item.promise)}`
    return key === nextKey && key !== currentKey
  })) return { ok: false, reason: 'duplicate' }

  const updated: CommitmentRecord = { ...current, ...changes, promise: nextPromise, customer: nextCustomer }
  return {
    ok: true,
    operation: 'updated',
    value: commitments.map((item) => `${normalizedKey(item.customer)}\u0000${normalizedKey(item.promise)}` === currentKey ? updated : item),
  }
}

/** Resolve a customer reference case-insensitively and return its canonical name. */
export function resolveCustomerReference(customers: CustomerRecord[], candidate: string): string | null {
  const key = normalizedKey(candidate)
  if (!key) return null
  return customers.find((item) => normalizedKey(item.name) === key)?.name ?? null
}

/** Canonicalise restored case references and discard records with no customer. */
export function normalizeRecordCustomerReferences(customers: CustomerRecord[], records: RecordRow[]): RecordRow[] {
  const normalized: RecordRow[] = []
  for (const record of records) {
    const customer = resolveCustomerReference(customers, record.customer)
    if (customer) normalized.push(customer === record.customer ? record : { ...record, customer })
  }
  return normalized
}

/** Canonicalise restored commitment references and discard orphan promises. */
export function normalizeCommitmentCustomerReferences(customers: CustomerRecord[], commitments: CommitmentRecord[]): CommitmentRecord[] {
  const normalized: CommitmentRecord[] = []
  for (const commitment of commitments) {
    const customer = resolveCustomerReference(customers, commitment.customer)
    if (customer) normalized.push(customer === commitment.customer ? commitment : { ...commitment, customer })
  }
  return normalized
}

/** Upsert a case only when its customer reference exists in the workspace. */
export function upsertWorkspaceRecordTransaction(
  collections: WorkspaceCollections,
  record: RecordRow,
): TransactionResult<WorkspaceCollections> {
  const customer = resolveCustomerReference(collections.customers, record.customer)
  if (!customer) return { ok: false, reason: 'invalid-reference' }
  const transaction = upsertRecordTransaction(collections.records, { ...record, customer })
  if (!transaction.ok) return transaction
  return {
    ok: true,
    operation: transaction.operation,
    value: {
      customers: reconcileCustomerCaseCounts(collections.customers, transaction.value),
      records: transaction.value,
      commitments: collections.commitments,
    },
  }
}

/** Upsert a commitment only when it references an existing customer. */
export function upsertWorkspaceCommitmentTransaction(
  customers: CustomerRecord[],
  commitments: CommitmentRecord[],
  commitment: CommitmentRecord,
): TransactionResult<CommitmentRecord[]> {
  const customer = resolveCustomerReference(customers, commitment.customer)
  if (!customer) return { ok: false, reason: 'invalid-reference' }
  return upsertCommitmentTransaction(commitments, { ...commitment, customer })
}

/** Update a commitment while keeping its customer reference canonical and valid. */
export function updateWorkspaceCommitmentTransaction(
  customers: CustomerRecord[],
  commitments: CommitmentRecord[],
  currentPromise: string,
  currentCustomer: string,
  changes: Partial<CommitmentRecord>,
): TransactionResult<CommitmentRecord[]> {
  const currentCustomerName = resolveCustomerReference(customers, currentCustomer)
  const nextCustomerName = resolveCustomerReference(customers, changes.customer ?? currentCustomer)
  if (!currentCustomerName || !nextCustomerName) return { ok: false, reason: 'invalid-reference' }
  return updateCommitmentTransaction(commitments, currentPromise, currentCustomerName, {
    ...changes,
    customer: nextCustomerName,
  })
}
