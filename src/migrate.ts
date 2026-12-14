import { presetById } from './customer-presets'
import type { State } from './domain'
import { DEFAULT_EXCHANGE_RATE } from './money-view'
import { validateState } from './validate'
import { fleetSeed, legacySeed, seed } from './seed'
import { reviseDemoFleet } from './fleet-seed'
import { requireThat } from './domain'

type LegacyState = Omit<State, 'version' | 'exchangeRate'> & { version: 1 }

export function upgradeState(stored: State | LegacyState) {
  if (stored?.version === 1)
    return restorePublishedNames(migrateHistory(
      migrateFleet(
        updateCompanyNames(
          validateState({
            ...stored,
            version: 2,
            exchangeRate: DEFAULT_EXCHANGE_RATE,
          }),
        ),
      ),
    ))
  const state = validateState(stored as State)
  return restorePublishedNames(state.version === 4
    ? state
    : migrateHistory(state.version === 2 ? migrateFleet(state) : state))
}

// Repair only values written by the briefly published anonymous seed.
function restorePublishedNames(state: State): State {
  let changed = false
  const originalName = (id: string) => {
    const preset = presetById.get(id)
    const match = /^CLI-(\d{3})$/.exec(id)
    return preset && match
      ? { preset, anonymous: 'Empresa Demo ' + match[1].slice(1) }
      : undefined
  }
  const customers = state.customers.map((customer) => {
    const entry = originalName(customer.id)
    if (!entry || customer.name !== entry.anonymous) return customer
    changed = true
    return { ...customer, name: entry.preset.name }
  })
  const docs = state.docs.map((doc) => {
    const entry = originalName(doc.customer)
    if (!entry || doc.file) return doc
    let updated = false
    const fields = doc.fields.map(([label, value]): [string, string] => {
      if (label !== 'Cliente' || value !== entry.anonymous) return [label, value]
      updated = true
      return [label, entry.preset.name]
    })
    if (!updated) return doc
    changed = true
    return { ...doc, fields }
  })
  const actor = state.actor === 'Ventas y contabilidad' ? 'Maritza' : state.actor
  if (actor !== state.actor) changed = true
  return changed ? validateState({ ...state, actor, customers, docs }) : state
}

function updateCompanyNames(state: State): State {
  return {
    ...state,
    customers: state.customers.map((customer) => {
      const preset = presetById.get(customer.id)
      return preset
        ? { ...customer, name: preset.name, sector: preset.sector }
        : customer
    }),
    docs: state.docs.map((doc) => {
      const preset = presetById.get(doc.customer)
      if (!preset || doc.file) return doc
      return {
        ...doc,
        fields: doc.fields.map(([label, value]): [string, string] => [
          label,
          label === 'Cliente' ? preset.name : value,
        ]),
      }
    }),
  }
}

const same = (first: unknown, second: unknown) =>
  JSON.stringify(first) === JSON.stringify(second)

function mergeRows<T extends { id: string }>(
  stored: T[],
  before: T[],
  after: T[],
): T[] {
  const baseline = new Map(before.map((row) => [row.id, row]))
  const revision = new Map(after.map((row) => [row.id, row]))
  const existing = new Set(stored.map((row) => row.id))
  const result: T[] = []
  for (const row of stored) {
    const old = baseline.get(row.id)
    const next = revision.get(row.id)
    if (!old) {
      result.push(row)
      continue
    }
    if (!next) {
      requireThat(
        same(row, old),
        row.id + ' es un equipo retirado con cambios locales.',
      )
      continue
    }
    const merged = { ...row }
    for (const key of Object.keys(next) as (keyof T)[]) {
      if (same(old[key], next[key])) continue
      requireThat(
        same(row[key], old[key]) || same(row[key], next[key]),
        row.id +
          ' contiene cambios locales incompatibles en ' +
          String(key) +
          '.',
      )
      merged[key] = next[key]
    }
    result.push(merged)
  }
  for (const row of after)
    if (!existing.has(row.id) && !baseline.has(row.id)) result.push(row)
  return result
}

function migrateFleet(stored: State) {
  const before = legacySeed()
  const after = reviseDemoFleet(structuredClone(before))
  return mergeVersion(stored, before, after, 'La actualización a 10 chillers')
}

function migrateHistory(stored: State) {
  return mergeVersion(
    stored,
    fleetSeed(),
    seed(),
    'La actualización al historial 2023–2026',
  )
}

function mergeVersion(
  stored: State,
  before: State,
  after: State,
  description: string,
) {
  try {
    const result = validateState({
      ...stored,
      version: after.version,
      customers: mergeRows(stored.customers, before.customers, after.customers),
      units: mergeRows(stored.units, before.units, after.units),
      quotes: mergeRows(stored.quotes, before.quotes, after.quotes),
      rentals: mergeRows(stored.rentals, before.rentals, after.rentals),
      services: mergeRows(stored.services, before.services, after.services),
      invoices: mergeRows(stored.invoices, before.invoices, after.invoices),
      dues: mergeRows(stored.dues, before.dues, after.dues),
      payments: mergeRows(stored.payments, before.payments, after.payments),
      promises: mergeRows(stored.promises, before.promises, after.promises),
      docs: mergeRows(stored.docs, before.docs, after.docs),
      events: mergeRows(stored.events, before.events, after.events),
    })
    return result
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw Error(
      description +
        ' entra en conflicto con los datos locales. ' +
        reason +
        ' Se conservan las operaciones y los PDF guardados. Para cargar la flota nueva desde cero, puedes restablecer la demo con confirmación.',
    )
  }
}
