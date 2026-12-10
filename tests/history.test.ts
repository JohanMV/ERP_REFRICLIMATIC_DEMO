import { describe, expect, it } from 'vitest'
import { CUT, get, ledger, unitState } from '../src/domain'
import { cashMovements, ledgerAt, periodMetrics } from '../src/history'
import {
  defaultPeriod,
  periodBuckets,
  rangeFor,
  YEAR_OPTIONS,
} from '../src/period'
import { fleetSeed, seed } from '../src/seed'
import { upgradeState } from '../src/migrate'
import { validateState } from '../src/validate'

describe('Historial 2023–2026', () => {
  it('concilia el escenario moderado por año y la cartera al corte', () => {
    const s = validateState(seed())
    expect([s.version, s.currency, s.customers.length, s.units.length]).toEqual(
      [4, 'PEN', 20, 10],
    )
    const annual = YEAR_OPTIONS.map((year) =>
      periodMetrics(s, rangeFor(defaultPeriod(year), CUT)),
    )
    expect(annual.map((a) => a.invoices.length)).toEqual([23, 27, 32, 28])
    expect(annual.map((a) => a.invoiceTotal)).toEqual([
      12490000, 14822000, 17210000, 15435000,
    ])
    expect(annual.map((a) => a.balances.balance)).toEqual([
      630000, 0, 493196, 3778810,
    ])
    expect(annual.map((a) => a.balances.late)).toEqual([
      630000, 0, 493196, 2283810,
    ])
    const all = periodMetrics(s, rangeFor(defaultPeriod('all'), CUT))
    expect(all.invoiceTotal).toBe(59957000)
    expect(annual.reduce((a, b) => a + b.cashTotal, 0)).toBe(all.cashTotal)
    expect(all.invoiceTotal - all.cashTotal).toBe(all.balances.balance)
    expect(all.rows).toEqual(ledger(s))
    expect(s.invoices.filter((i) => i.currency === 'PEN')).toHaveLength(101)
    expect(s.units.filter((u) => unitState(s, u) === 'Alquilado')).toHaveLength(
      5,
    )
    for (const customer of ['CLI-008', 'CLI-011']) {
      expect(
        s.rentals
          .filter((r) => r.customer === customer)
          .map((r) => r.start.slice(0, 4))
          .sort(),
      ).toEqual(YEAR_OPTIONS)
    }
    for (const invoice of s.invoices) {
      const rental = get(s.rentals, invoice.rental)
      expect(
        invoice.from >= rental.start &&
          invoice.to <= rental.end &&
          invoice.issued <= CUT,
      ).toBe(true)
      expect(invoice.currency).toBe(rental.currency)
    }
  })

  it('conserva la factura de diciembre pendiente mientras el abono es de enero', () => {
    const s = seed()
    const invoice = 'FAC-DEMO-2300'
    expect(
      ledgerAt(s, '2023-12-31').find((r) => r.invoice === invoice)?.balance,
    ).toBe(630000)
    expect(
      ledgerAt(s, '2024-01-09').find((r) => r.invoice === invoice)?.balance,
    ).toBe(630000)
    expect(
      ledgerAt(s, '2024-01-10').find((r) => r.invoice === invoice)?.balance,
    ).toBe(0)
  })

  it('aplica la reversión en 2026 conservando el cobro reconocido en 2025', () => {
    const s = seed()
    const invoice = 'FAC-DEMO-017'
    expect(
      ledgerAt(s, '2025-12-31').find((r) => r.invoice === invoice)?.collected,
    ).toBe(26804)
    expect(ledgerAt(s, CUT).find((r) => r.invoice === invoice)?.collected).toBe(
      0,
    )
    expect(
      cashMovements(s)
        .filter((p) => p.ref === 'DEP-017-REV')
        .map((p) => [p.on, p.amount]),
    ).toEqual([
      ['2025-03-02', 26804],
      ['2026-12-09', -26804],
    ])
  })

  it('agrupa el año en 12 meses, el acumulado en 4 años y admite mes y rango parcial', () => {
    const year = defaultPeriod('2023')
    expect(periodBuckets(year, rangeFor(year, CUT))).toHaveLength(12)
    const all = defaultPeriod('all')
    expect(periodBuckets(all, rangeFor(all, CUT))).toHaveLength(4)
    const may = { ...defaultPeriod('month'), year: '2024', month: '05' }
    expect(rangeFor(may, CUT)).toEqual({ from: '2024-05-01', to: '2024-05-31' })
    const custom = {
      ...defaultPeriod('custom'),
      from: '2026-12-01',
      to: '2026-12-31',
    }
    expect(rangeFor(custom, CUT).to).toBe(CUT)
    expect(periodBuckets(custom, rangeFor(custom, CUT)).at(-1)?.to).toBe(CUT)
  })

  it('actualiza v3 sin cambiar la moneda elegida, el tipo o el original de un adjunto', () => {
    const v3 = fleetSeed()
    v3.exchangeRate = 36500
    v3.docs.push({
      id: 'ADJ-LOCAL',
      customer: 'CLI-013',
      kind: 'Adjunto local',
      rental: 'ALQ-DEMO-013',
      invoices: ['FAC-DEMO-013'],
      payment: '',
      quote: '',
      service: '',
      on: CUT,
      actor: 'Ventas y contabilidad',
      title: 'Adjunto de usuario.pdf',
      fields: [],
      lines: [],
      amount: '',
      file: 'blob-preservado',
      bytes: 3000,
    })
    const v4 = upgradeState(v3)
    expect(v4.version).toBe(4)
    expect(v4.currency).toBe('USD')
    expect(v4.exchangeRate).toBe(36500)
    expect(get(v4.docs, 'ADJ-LOCAL')).toEqual(get(v3.docs, 'ADJ-LOCAL'))
    expect(upgradeState(v4)).toEqual(v4)
  })
})
