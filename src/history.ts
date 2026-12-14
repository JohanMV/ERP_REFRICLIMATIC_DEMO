import { date, CUT, days, shift } from './domain'
import type { Invoice, Ledger, Payment, Rental, State } from './domain'
import { inside } from './period'
import type { Range } from './period'
import { sumMoney, viewTotals } from './money-view'

export function issuedAt(s: State, i: Invoice, close: string) {
  return (
    i.issued <= close &&
    i.docState !== 'Borrador' &&
    (i.docState !== 'Anulada' ||
      s.events.some(
        (e) =>
          e.entity === i.id &&
          e.note.startsWith('Factura anulada') &&
          close < e.on,
      ))
  )
}
function paymentDates(s: State) {
  const confirmed = new Map<string, string>(),
    reversed = new Map<string, string>()
  for (const event of s.events) {
    if (event.note.startsWith('Abono confirmado'))
      confirmed.set(event.entity, event.on)
    if (event.note.startsWith('Reversión')) reversed.set(event.entity, event.on)
  }
  return { confirmed, reversed }
}
function recognized(p: Payment, confirmed: Map<string, string>) {
  const verified = confirmed.get(p.id) || p.recorded || p.on
  return verified > p.on ? verified : p.on
}
export function cashMovements(s: State) {
  const { confirmed, reversed } = paymentDates(s)
  return s.payments
    .flatMap((p) => {
      if (p.status === 'Pendiente') return []
      const reversal = reversed.get(p.id)
      if (p.status === 'Revertido' && !reversal) return []
      const paid = {
        ...p,
        on: recognized(p, confirmed),
        movement: 'Confirmación' as const,
      }
      return reversal && p.status === 'Revertido'
        ? [
            paid,
            {
              ...p,
              on: reversal,
              amount: -p.amount,
              movement: 'Reversión' as const,
            },
          ]
        : [paid]
    })
    .filter((p) => p.on <= CUT)
}
export function ledgerAt(s: State, close: string): Ledger {
  const asOf = close > CUT ? CUT : close
  const paid = new Map<string, number>()
  for (const movement of cashMovements(s).filter((p) => p.on <= asOf))
    for (const a of movement.alloc)
      paid.set(
        a.due,
        (paid.get(a.due) || 0) +
          (movement.movement === 'Reversión' ? -a.amount : a.amount),
      )
  const invoices = new Map(
    s.invoices.filter((i) => issuedAt(s, i, asOf)).map((i) => [i.id, i]),
  )
  return s.dues.flatMap((d) => {
    const i = invoices.get(d.invoice)
    if (!i) return []
    const collected = paid.get(d.id) || 0,
      balance = d.amount - collected,
      age = Math.max(0, days(d.due, asOf))
    return [
      {
        ...d,
        customer: i.customer,
        rental: i.rental,
        currency: i.currency,
        issued: i.issued,
        collected,
        balance,
        age,
        late: age ? balance : 0,
      },
    ]
  })
}
export const activeAt = (r: Rental, on: string) =>
  !!r.delivered &&
  r.delivered <= on &&
  (!r.returned || on < r.returned) &&
  !r.cancelReason

export function periodMetrics(s: State, range: Range, origin = '') {
  const close = range.to > CUT ? CUT : range.to
  const atPeriod = { ...range, to: close }
  const movements = s.invoices.filter(
    (i) =>
      inside(i.issued, atPeriod) &&
      i.docState !== 'Borrador' &&
      (!origin || i.currency === origin),
  )
  const invoices = movements.filter((i) => issuedAt(s, i, close))
  const cash = cashMovements(s).filter(
    (p) => inside(p.on, atPeriod) && (!origin || p.currency === origin),
  )
  const rentals = s.rentals.filter(
    (r) => !r.cancelReason && inside(r.delivered, atPeriod),
  )
  const clients = new Set(rentals.map((r) => r.customer))
  const services = s.services.filter((v) => inside(v.done, atPeriod))
  const docs = s.docs.filter((d) => !d.file && inside(d.on, atPeriod))
  const quotes = s.quotes.filter((q) => inside(q.issued, atPeriod))
  const fleetDays =
    s.units.length * Math.max(0, days(range.from, shift(close, 1)))
  const used = s.rentals.reduce((sum, r) => {
    if (!r.delivered || r.cancelReason) return sum
    const from = range.from > r.delivered ? range.from : r.delivered
    const end = shift(close, 1),
      to = r.returned && r.returned < end ? r.returned : end
    return sum + Math.max(0, days(from, to)) * r.assigned.length
  }, 0)
  const rows = ledgerAt(s, close).filter(
    (r) => !origin || r.currency === origin,
  )
  return {
    invoices,
    cash,
    rentals,
    clients,
    services,
    docs,
    quotes,
    rows,
    invoiceTotal: sumMoney(invoices, s),
    cashTotal: sumMoney(cash, s),
    balances: viewTotals(rows, s),
    active: s.rentals.filter((r) => activeAt(r, close)).length,
    utilization: fleetDays ? (100 * used) / fleetDays : 0,
  }
}

export function deadline(due: string, close = CUT) {
  const distance = days(close, due)
  const span =
    Math.abs(distance) + (Math.abs(distance) === 1 ? ' día' : ' días')
  if (!distance) return 'Vence hoy · ' + date(due)
  return (
    date(due) +
    ' · ' +
    (distance < 0
      ? span + ' de atraso'
      : (distance === 1 ? 'Falta ' : 'Faltan ') + span)
  )
}
export function paymentDatesAt(s: State, close: string) {
  const dates = new Map<string, string>()
  for (const p of cashMovements(s)) {
    if (p.on > close || p.movement === 'Reversión') continue
    if (
      p.status === 'Revertido' &&
      s.events.some(
        (e) =>
          e.entity === p.id && e.on <= close && e.note.startsWith('Reversión'),
      )
    )
      continue
    for (const a of p.alloc)
      if ((dates.get(a.due) || '') < p.on) dates.set(a.due, p.on)
  }
  return dates
}
export function dueCaption(
  row: Ledger[number],
  close: string,
  paid: Map<string, string>,
) {
  if (row.balance)
    return (
      (row.late ? 'Vencida · ' : row.due > close ? 'Por vencer · ' : '') +
      deadline(row.due, close)
    )
  const on = paid.get(row.id)
  return 'Vence ' + date(row.due) + ' · Pagada' + (on ? ' el ' + date(on) : '')
}
export function promiseDelay(on: string, close = CUT) {
  const n = days(on, close)
  return n > 0
    ? ' · ' + n + (n === 1 ? ' día' : ' días') + ' de incumplimiento'
    : ''
}
