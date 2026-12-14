import { describe, expect, it } from 'vitest'
import { customerPresets } from '../src/customer-presets'
import { cancelPromise, createPay, promise, reverse } from '../src/commands'
import { CUT, get, ledger, promiseState, total } from '../src/domain'
import { upgradeState } from '../src/migrate'
import {
  convertMinor,
  DEFAULT_EXCHANGE_RATE,
  sumMoney,
  viewAging,
  viewTotals,
} from '../src/money-view'
import { legacySeed, seed } from '../src/seed'

const exchangeRate = DEFAULT_EXCHANGE_RATE
const usd = { currency: 'USD', exchangeRate } as const
const pen = { currency: 'PEN', exchangeRate } as const

describe('Moneda referencial de visualización', () => {
  it('convierte en ambos sentidos y conserva la moneda de origen', () => {
    expect(convertMinor(1_500_000, 'USD', 'PEN', exchangeRate)).toBe(5_175_000)
    expect(convertMinor(5_175_000, 'PEN', 'USD', exchangeRate)).toBe(1_500_000)
    expect(convertMinor(111, 'USD', 'USD', exchangeRate)).toBe(111)
  })

  it('redondea empates fuera de cero y consolida operaciones antes de redondear', () => {
    expect(convertMinor(10, 'USD', 'PEN', exchangeRate)).toBe(35)
    expect(convertMinor(-10, 'USD', 'PEN', exchangeRate)).toBe(-35)
    expect(convertMinor(3, 'PEN', 'USD', 20000)).toBe(2)
    expect(convertMinor(1, 'PEN', 'USD', exchangeRate)).toBe(0)
    expect(() => convertMinor(100, 'USD', 'PEN', 0)).toThrow()
    const values = [
      { amount: 1, currency: 'PEN' },
      { amount: 1, currency: 'PEN' },
      { amount: 100, currency: 'USD' },
    ] as const
    expect(sumMoney(values, usd)).toBe(101)
    expect(sumMoney(values, pen)).toBe(347)
  })

  it('consolida cartera y antigüedad en ambas monedas sin cambiar hechos ni proporciones', () => {
    const state = seed()
    const rows = ledger(state)
    const snapshot = structuredClone(state)
    for (const view of [pen, usd, pen, usd]) {
      const result = viewTotals(rows, view)
      expect(result.balance).toBe(
        sumMoney(
          rows.map((row) => ({ ...row, amount: row.balance })),
          view,
        ),
      )
      expect(result.amount).toBe(result.collected + result.balance)
      expect(result.balance).toBe(result.late + result.future)
      expect(viewAging(rows, view).reduce((a, b) => a + b.amount, 0)).toBe(
        result.balance,
      )
      expect(result.collectedPercent).toBe(
        viewTotals(rows, usd).collectedPercent,
      )
    }
    expect(state).toEqual(snapshot)
  })

  it('recalcula CLI-013 tras un abono y su reversión desde la moneda original', () => {
    const state = seed()
    const rows = () => ledger(state).filter((d) => d.customer === 'CLI-013')
    const original = total(rows())
    expect(viewTotals(rows(), pen)).toMatchObject({
      amount: 5_175_000,
      collected: 2_760_000,
      balance: 2_415_000,
      late: 1_035_000,
      future: 1_380_000,
    })
    const pay = createPay(state, {
      customer: 'CLI-013',
      currency: 'USD',
      amount: 200000,
      ids: ['FAC-DEMO-013-C3'],
      on: CUT,
      method: 'Transferencia',
      ref: 'PRUEBA-MONEDA',
      note: '',
      promise: '',
      pending: false,
    })
    expect(viewTotals(rows(), pen)).toMatchObject({
      amount: 5_175_000,
      collected: 3_450_000,
      balance: 1_725_000,
      late: 345_000,
      future: 1_380_000,
    })
    expect(viewTotals(rows(), usd)).toMatchObject({
      collected: 1_000_000,
      balance: 500_000,
      late: 100_000,
      future: 400_000,
    })
    const doc = state.docs.find((d) => d.payment === pay.id)!
    expect(doc.amount).toBe('US$ 2,000.00')
    expect(doc.fields).toContainEqual(['Moneda', 'USD'])
    reverse(state, pay, 'Prueba de reversión')
    expect(total(rows())).toEqual(original)
    expect(viewTotals(rows(), pen).balance).toBe(2_415_000)
    expect(promiseState(state, get(state.promises, 'PRO-DEMO-013'))).toBe(
      'Incumplido',
    )
  })
})

it('migra clientes por código y conserva operaciones, preferencias y originales adjuntos', () => {
  const initial = seed()
  const state = legacySeed()
  const extra = { ...state.customers[0], id: 'CLI-021', name: 'Registro local' }
  state.customers.push(extra)
  state.currency = 'PEN'
  get(state.customers, 'CLI-013').name = 'Nombre anterior'
  const receipt = state.docs.find((d) => d.payment === 'PAG-DEMO-1303')!
  receipt.fields = receipt.fields.map(([label, value]) => [
    label,
    label === 'Cliente' ? 'Nombre anterior' : value,
  ])
  const attachment = {
    ...receipt,
    id: 'ADJ-LOCAL',
    file: 'blob-preservado',
    bytes: 1024,
  }
  state.docs.push(attachment)
  const legacy = { ...state, version: 1 as const }
  const upgraded = upgradeState(legacy)
  expect(
    upgraded.customers
      .slice(0, 20)
      .map(({ id, name, sector }) => ({ id, name, sector })),
  ).toEqual(
    customerPresets.map(({ id, name, sector }) => ({ id, name, sector })),
  )
  expect(customerPresets.filter((c) => c.illustrative)).toHaveLength(9)
  expect(upgraded.customers.at(-1)).toEqual(extra)
  expect(upgraded.currency).toBe('PEN')
  expect(upgraded.invoices).toEqual(initial.invoices)
  expect(upgraded.payments).toEqual(initial.payments)
  expect(get(upgraded.docs, receipt.id)).toEqual(get(initial.docs, receipt.id))
  expect(get(upgraded.docs, attachment.id)).toEqual(attachment)
  expect(upgradeState(upgraded)).toEqual(upgraded)
})

it('recupera los nombres de la publicación anterior sin borrar cambios locales', () => {
  const state = seed()
  state.actor = 'Ventas y contabilidad'
  state.currency = 'USD'
  get(state.customers, 'CLI-001').name = 'Empresa Demo 01'
  get(state.customers, 'CLI-002').name = 'Nombre editado localmente'
  get(state.customers, 'CLI-013').name = 'Empresa Demo 13'
  const receipt = state.docs.find((doc) => doc.customer === 'CLI-013')!
  receipt.fields = receipt.fields.map(([label, value]) => [label, label === 'Cliente' ? 'Empresa Demo 13' : value])
  const attachment = { ...receipt, id: 'ADJ-LOCAL', file: 'pdf-original', bytes: 100 }
  state.docs.push(attachment)
  const payments = structuredClone(state.payments)
  const upgraded = upgradeState(state)
  expect(get(upgraded.customers, 'CLI-001').name).toBe('RomEx')
  expect(get(upgraded.customers, 'CLI-002').name).toBe('Nombre editado localmente')
  expect(get(upgraded.docs, receipt.id).fields).toContainEqual(['Cliente', 'Pepsi'])
  expect(get(upgraded.docs, attachment.id)).toEqual(attachment)
  expect(upgraded.actor).toBe('Maritza')
  expect(upgraded.currency).toBe('USD')
  expect(upgraded.payments).toEqual(payments)
  expect(upgradeState(upgraded)).toBe(upgraded)
})

it('cancela un compromiso pendiente conservando el saldo y el historial de mora', () => {
  const state = seed()
  const before = ledger(state)
  promise(state, 'FAC-DEMO-013-C3', 100000, '2026-12-12')
  const pending = state.promises.at(-1)!
  cancelPromise(state, pending.id, 'Cambio de coordinación')
  expect(promiseState(state, pending)).toBe('Cancelado')
  expect(ledger(state)).toEqual(before)
  expect(state.events.at(-1)?.dueId).toBe('FAC-DEMO-013-C3')
  expect(() => cancelPromise(state, 'PRO-DEMO-013', 'No procede')).toThrow()
})
