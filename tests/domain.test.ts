import { beforeEach, describe, expect, it } from 'vitest'
import { legacySeed, seed } from '../src/seed'
import { upgradeState } from '../src/migrate'
import {
  CUT,
  allocate,
  available,
  bucket,
  day,
  days,
  get,
  ledger,
  modelOf,
  promiseState,
  total,
  unitState,
  rentalState,
} from '../src/domain'
import { validateState } from '../src/validate'
import {
  changeInvoice,
  confirmPay,
  createPay,
  deliver,
  issue,
  makeRental,
  promise,
  renew,
  reserve,
  returnRental,
  reverse,
} from '../src/commands'
let s = seed()
const rows = () => ledger(s).filter((d) => d.customer === 'CLI-013'),
  summary = () => total(rows())
const newPay = (amount: number, ref: string, prom = '', pending = false) =>
  createPay(s, {
    customer: 'CLI-013',
    currency: 'USD',
    amount,
    ids: rows().map((d) => d.id),
    ref,
    method: 'Transferencia bancaria',
    note: '',
    on: CUT,
    promise: prom,
    pending,
  })
beforeEach(() => {
  s = seed()
})
describe('Semilla y referencias', () => {
  it('produce datos idénticos y el catálogo completo', () => {
    expect(s).toEqual(seed())
    expect(s.customers).toHaveLength(20)
    expect(s.units).toHaveLength(10)
    expect(new Set(s.units.map((u) => u.model)).size).toBe(5)
    for (const model of new Set(s.units.map((u) => u.model))) {
      expect(s.units.filter((u) => u.model === model)).toHaveLength(2)
    }
    expect(s.units.filter((u) => modelOf(u.model).volts === 220)).toHaveLength(
      6,
    )
    expect(s.units.filter((u) => modelOf(u.model).volts === 460)).toHaveLength(
      4,
    )
    expect(s.units.reduce((sum, u) => sum + modelOf(u.model).ton, 0)).toBe(940)
    const states = s.units.map((u) => unitState(s, u))
    expect(states).toEqual([
      'Alquilado',
      'Reservado',
      'Alquilado',
      'Disponible',
      'Alquilado',
      'Fuera de servicio',
      'Alquilado',
      'En mantenimiento',
      'Alquilado',
      'Disponible',
    ])
    expect(
      s.rentals.map(rentalState).filter((state) => state === 'Activo'),
    ).toHaveLength(5)
    expect(
      s.rentals.map(rentalState).filter((state) => state === 'Reservado'),
    ).toHaveLength(1)
    expect(
      s.rentals.map(rentalState).filter((state) => state === 'Finalizado'),
    ).toHaveLength(21)
    expect(s.invoices.length).toBeGreaterThanOrEqual(100)
  })
  it('conserva integridad monetaria y documental', () => {
    const ids = [
      ...s.customers,
      ...s.units,
      ...s.services,
      ...s.rentals,
      ...s.quotes,
      ...s.invoices,
      ...s.payments,
      ...s.dues,
      ...s.docs,
      ...s.events,
      ...s.promises,
    ].map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const i of s.invoices) {
      expect(total(ledger(s).filter((r) => r.invoice === i.id)).amount).toBe(
        i.amount,
      )
      const rental = get(s.rentals, i.rental)
      expect(rental.customer).toBe(i.customer)
      expect(
        i.from >= rental.start && i.to <= rental.end && i.issued <= CUT,
      ).toBe(true)
    }
    for (const p of s.payments) {
      expect(p.alloc.reduce((a, b) => a + b.amount, 0)).toBe(p.amount)
      for (const a of p.alloc) {
        const i = get(s.invoices, get(s.dues, a.due).invoice)
        expect([i.currency, i.customer]).toEqual([p.currency, p.customer])
      }
    }
    for (const d of s.docs) {
      if (d.customer) expect(get(s.customers, d.customer)).toBeDefined()
      else expect(get(s.services, d.service)).toBeDefined()
      for (const id of d.invoices)
        expect(get(s.invoices, id).customer).toBe(d.customer)
    }
    const previous = legacySeed()
    expect(s.invoices.map((i) => i.id)).toEqual(previous.invoices.map((i) => i.id))
    expect(s.payments.map((p) => p.id)).toEqual(previous.payments.map((p) => p.id))
    expect(s.rentals.map((r) => r.id)).toEqual(
      previous.rentals.map((r) => r.id),
    )
    expect(get(s.rentals, 'ALQ-DEMO-013').assigned).toEqual(['CH-016'])
    expect(ledger(s).every((r) => r.balance >= 0)).toBe(true)
  })
  it('separa monedas y vencidos históricos de futuros', () => {
    expect(
      ledger(s).find((d) => d.invoice === 'FAC-DEMO-017')!.age,
    ).toBeGreaterThan(90)
    expect(ledger(s).find((d) => d.invoice === 'FAC-DEMO-014')!.late).toBe(0)
    for (const c of ['USD', 'PEN']) {
      const rs = ledger(s).filter((r) => r.currency === c)
      expect(
        [...new Set(rs.map((r) => bucket(r.age)))].reduce(
          (a, b) => a + total(rs.filter((r) => bucket(r.age) === b)).balance,
          0,
        ),
      ).toBe(total(rs).balance)
    }
  })
  it('conserva asignaciones físicas sin solapamiento', () => {
    for (const u of s.units) {
      const rs = s.rentals
        .filter((r) => r.assigned.includes(u.id))
        .sort((a, b) => a.start.localeCompare(b.start))
      for (let i = 1; i < rs.length; i++)
        expect((rs[i - 1].returned || rs[i - 1].end) <= rs[i].start).toBe(true)
    }
  })
})
describe('Caso financiero y auditoría', () => {
  it('reconstruye el estado y los tres comprobantes', () => {
    expect(summary()).toEqual({
      amount: 1500000,
      collected: 800000,
      balance: 700000,
      late: 300000,
      future: 400000,
    })
    expect(rows()[2].age).toBe(9)
    expect(days(rows()[1].due, '2026-11-05')).toBe(5)
    expect(
      s.docs.filter((d) => d.customer === 'CLI-013' && d.payment),
    ).toHaveLength(3)
  })
  it('propaga abono, nueva promesa y pago vinculado', () => {
    const p = newPay(200000, 'TRF-DEMO-LIVE-01')
    expect(p.alloc).toEqual([{ due: 'FAC-DEMO-013-C3', amount: 200000 }])
    expect(summary()).toMatchObject({
      collected: 1000000,
      balance: 500000,
      late: 100000,
      future: 400000,
    })
    const snap = structuredClone(s.docs.find((d) => d.payment === p.id))
    promise(s, rows()[2].id, 100000, '2026-12-12')
    expect(summary().late).toBe(100000)
    expect(rows()[2].due).toBe('2026-11-30')
    const pr = s.promises.at(-1)!
    newPay(100000, 'LIVE-02', pr.id)
    expect(promiseState(s, pr)).toBe('Cumplido')
    expect(promiseState(s, s.promises[0])).toBe('Incumplido')
    expect(summary()).toMatchObject({
      collected: 1100000,
      balance: 400000,
      late: 0,
    })
    expect(s.docs.find((d) => d.payment === p.id)).toEqual(snap)
  })
  it('revierte sin eliminar hechos ni PDF', () => {
    const before = summary()
    const p = newPay(200000, 'LIVE')
    const snapshot = structuredClone(s.docs.find((d) => d.payment === p.id))
    reverse(s, p, 'Prueba independiente')
    expect(summary()).toEqual(before)
    expect(s.docs.find((d) => d.payment === p.id)).toEqual(snapshot)
    expect(p.status).toBe('Revertido')
    expect(s.events.at(-1)?.note).toContain('Prueba independiente')
  })
  it('verifica pagos pendientes y rechaza duplicados o saldo cambiado', () => {
    const p = newPay(200000, 'PEND', '', true)
    expect(summary().late).toBe(300000)
    confirmPay(s, p)
    expect(() => confirmPay(s, p)).toThrow()
    expect(() => newPay(3000, 'PEND')).toThrow()
    const pending = newPay(100000, 'PEND2', '', true)
    newPay(100000, 'OTRO')
    expect(() => confirmPay(s, pending)).toThrow()
    expect(pending.status).toBe('Pendiente')
  })
  it('bloquea montos inválidos, fecha futura, mezcla de monedas y clientes', () => {
    for (const n of [-1, 0, 0.5, 700001]) expect(() => newPay(n, 'X')).toThrow()
    expect(() => allocate(s, 'CLI-013', 'PEN', 1000, [rows()[2].id])).toThrow()
    expect(() => allocate(s, 'CLI-014', 'USD', 1000, [rows()[2].id])).toThrow()
    expect(() => day('2026-02-30')).toThrow()
    expect(() =>
      createPay(s, {
        customer: 'CLI-013',
        currency: 'USD',
        amount: 1,
        ids: [rows()[2].id],
        ref: 'F',
        method: 'Otro',
        note: '',
        on: '2026-12-10',
        promise: '',
        pending: false,
      }),
    ).toThrow()
  })
  it('imputa por antigüedad y conserva imputaciones entre facturas', () => {
    expect(newPay(350000, 'MULTI').alloc.map((a) => a.amount)).toEqual([
      300000, 50000,
    ])
    expect(
      s.payments.some(
        (p) => new Set(p.alloc.map((a) => get(s.dues, a.due).invoice)).size > 1,
      ),
    ).toBe(true)
  })
  it('calcula correctamente las fronteras de antigüedad', () => {
    expect([0, 1, 30, 31, 60, 61, 90, 91].map(bucket)).toEqual([
      'Por vencer',
      '1–30 días',
      '1–30 días',
      '31–60 días',
      '31–60 días',
      '61–90 días',
      '61–90 días',
      '>90 días',
    ])
  })
})
it('recorre aprobación, reserva, entrega, facturación, renovación y devolución', () => {
  const q = get(s.quotes, 'COT-DEMO-003'),
    r = makeRental(s, q, CUT, '2027-01-08')
  expect(() => makeRental(s, q, CUT, r.end)).toThrow()
  expect(() => reserve(s, r, ['CH-009'])).toThrow()
  expect(() => reserve(s, r, ['CH-005'])).toThrow()
  reserve(s, r, ['CH-006'])
  deliver(s, r)
  const inv = issue(s, r, CUT, r.end, r.amount, [
    { due: CUT, amount: r.amount },
  ])
  expect(ledger(s).find((d) => d.invoice === inv.id)?.late).toBe(0)
  expect(() =>
    issue(s, r, CUT, r.end, r.amount, [{ due: CUT, amount: r.amount }]),
  ).toThrow()
  renew(s, r, '2027-01-20')
  returnRental(s, r, 'Inspección conforme', false)
  expect(unitState(s, get(s.units, 'CH-006'))).toBe('Disponible')
  expect(ledger(s).find((d) => d.invoice === inv.id)?.balance).toBe(r.amount)
})
it('permite intervalos contiguos y bloquea fuera de servicio o alquiler sin devolver vencido', () => {
  const u = get(s.units, 'CH-003')
  expect(available(s, u, u.model, '2027-01-09', '2027-02-09')).toBe(true)
  expect(available(s, u, u.model, '2027-01-08', '2027-02-09')).toBe(false)
  const blocked = get(s.units, 'CH-010')
  expect(available(s, blocked, blocked.model, CUT, '2027-01-01')).toBe(false)
  expect(available(s, blocked, blocked.model, '2026-12-08', '2026-12-09')).toBe(
    false,
  )
  const maintenance = get(s.units, 'CH-014')
  expect(available(s, maintenance, maintenance.model, CUT, '2026-12-20')).toBe(
    false,
  )
  expect(
    available(s, maintenance, maintenance.model, '2026-12-13', '2026-12-20'),
  ).toBe(true)
  const r = get(s.rentals, 'ALQ-DEMO-013')
  r.end = '2026-12-08'
  expect(
    available(
      s,
      get(s.units, r.assigned[0]),
      r.model,
      '2027-01-01',
      '2027-02-01',
    ),
  ).toBe(false)
})

it('aísla el borrador y la anulación de la cartera', () => {
  const r = makeRental(s, get(s.quotes, 'COT-DEMO-003'), CUT, '2027-01-08')
  reserve(s, r, ['CH-006'])
  deliver(s, r)
  const i = issue(
    s,
    r,
    CUT,
    r.end,
    r.amount,
    [{ due: CUT, amount: r.amount }],
    CUT,
    'FAC-DEMO-BOR',
    'Alquiler',
    true,
  )
  expect(ledger(s).some((d) => d.invoice === i.id)).toBe(false)
  changeInvoice(s, i)
  expect(ledger(s).some((d) => d.invoice === i.id)).toBe(true)
  changeInvoice(s, i, 'Corrección de periodo')
  expect(ledger(s).some((d) => d.invoice === i.id)).toBe(false)
  expect(() =>
    changeInvoice(s, get(s.invoices, 'FAC-DEMO-013'), 'Anulación'),
  ).toThrow()
  expect(s.docs.some((d) => d.invoices.includes(i.id))).toBe(true)
})
it('exige confirmar una entrega diferida y mantiene duración y trazabilidad', () => {
  const r = makeRental(s, get(s.quotes, 'COT-DEMO-003'), CUT, '2027-01-08')
  r.start = '2026-12-08'
  reserve(s, r, ['CH-006'])
  expect(() => deliver(s, r)).toThrow()
  deliver(s, r, CUT, true)
  expect(r.plannedStart).toBe('2026-12-08')
  expect(r.end).toBe('2027-01-09')
})

it('actualiza la flota de la versión anterior con los mismos identificadores financieros', () => {
  expect(upgradeState(legacySeed())).toEqual({ ...seed(), currency: 'USD' })
})

it('detecta una reserva local en una unidad retirada sin cambiar el estado original', () => {
  const legacy = legacySeed()
  const contract = makeRental(
    legacy,
    get(legacy.quotes, 'COT-DEMO-003'),
    CUT,
    '2027-01-10',
  )
  reserve(legacy, contract, ['CH-008'])
  const before = structuredClone(legacy)
  expect(() => upgradeState(legacy)).toThrow(/conflicto con los datos locales/)
  expect(legacy).toEqual(before)
})
it('detecta corrupción en referencias y saldos persistidos', () => {
  expect(validateState(s)).toBe(s)
  const bad = structuredClone(s)
  bad.payments[0].alloc[0].due = 'inexistente'
  expect(() => validateState(bad)).toThrow()
  s.dues[0].amount++
  expect(() => validateState(s)).toThrow()
})
