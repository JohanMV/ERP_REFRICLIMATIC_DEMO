export type Currency = 'USD' | 'PEN'
export const CUT = '2026-12-09'
export const pad = (n: number) => String(n).padStart(3, '0')
export const money = (n: number, c: Currency = 'USD') =>
  new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: c,
    currencyDisplay: 'narrowSymbol',
  })
    .format(n / 100)
    .replace(/^\$\s*/, 'US$ ')
export const date = (d: string) => d.slice(0, 10).split('-').reverse().join('/')
export const days = (a: string, b: string) =>
  (Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000
export const shift = (d: string, n: number) =>
  new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000)
    .toISOString()
    .slice(0, 10)
export function requireThat(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message)
}
export function day(d: string) {
  requireThat(
    /^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(days(CUT, d)) &&
      shift(d, 0) === d,
    'Fecha inválida.',
  )
}
export const positive = (v: number) =>
  requireThat(
    Number.isSafeInteger(v) && v > 0,
    'El importe debe ser positivo y expresado en centavos.',
  )
export interface Customer {
  id: string
  name: string
  sector: string
  tax: string
  place: string
  since: string
  contacts: { name: string; role: string; email: string }[]
}
export interface Model {
  id: string
  name: string
  ton: number
  gas: string
  volts: number
  dims: number[]
  kg: number
}
export const models: Model[] = [
  {
    id: 'MOD-CAR-060-220',
    name: 'Carrier 60-TON',
    ton: 60,
    gas: 'R-410A',
    volts: 220,
    dims: [230, 350, 150],
    kg: 1250,
  },
  {
    id: 'MOD-CAR-080-220',
    name: 'Carrier 80-TON 220V',
    ton: 80,
    gas: 'R-134a',
    volts: 220,
    dims: [230, 320, 220],
    kg: 2800,
  },
  {
    id: 'MOD-CAR-080-460',
    name: 'Carrier 80-TON 460V',
    ton: 80,
    gas: 'R-134a',
    volts: 460,
    dims: [230, 450, 230],
    kg: 2800,
  },
  {
    id: 'MOD-YOR-100-220',
    name: 'York 100-TON',
    ton: 100,
    gas: 'R-410A',
    volts: 220,
    dims: [230, 450, 230],
    kg: 3200,
  },
  {
    id: 'MOD-YOR-150-460',
    name: 'York 150-TON',
    ton: 150,
    gas: 'R-134a',
    volts: 460,
    dims: [230, 650, 230],
    kg: 4800,
  },
]
export interface Unit {
  id: string
  model: string
  serial: string
  blocked: boolean
  blockedSince?: string
}
export interface Terms {
  contactEmail?: string
  customer: string
  model: string
  currency: Currency
  amount: number
  units: number
  cycles: number
  place: string
  terms: string
}
export interface Quote extends Terms {
  plannedFrom?: string
  plannedTo?: string
  id: string
  issued: string
  until: string
  status: 'Borrador' | 'Enviada' | 'Aceptada' | 'Rechazada'
  price: number
  extras: number
  discount: number
  tax: number
}
export interface Rental extends Terms {
  id: string
  quote: string
  start: string
  end: string
  delivered: string
  returned: string
  revision: number
  assigned: string[]
  cancelReason?: string
  pickup?: string
  plannedStart?: string
}
export interface Invoice {
  id: string
  customer: string
  rental: string
  currency: Currency
  issued: string
  from: string
  to: string
  concept: string
  amount: number
  docState?: 'Borrador' | 'Emitida' | 'Anulada'
  voidReason?: string
}
export interface Due {
  id: string
  invoice: string
  n: number
  due: string
  amount: number
}
export interface Allocation {
  due: string
  amount: number
}
export interface Payment {
  id: string
  customer: string
  currency: Currency
  amount: number
  on: string
  recorded: string
  actor: string
  method: string
  ref: string
  note: string
  status: 'Confirmado' | 'Pendiente' | 'Revertido'
  alloc: Allocation[]
  reason: string
  promise: string
}
export interface PromiseRow {
  cancellation?: { on: string; actor: string; reason: string }
  id: string
  customer: string
  invoice: string
  due: string
  amount: number
  on: string
  created: string
  actor: string
}
export interface Activity {
  recordedAt?: string
  dueId?: string
  id: string
  customer: string
  entity: string
  on: string
  actor: string
  note: string
  next: string
}
export interface Service {
  id: string
  unit: string
  rental: string
  customer: string
  kind: string
  on: string
  end: string
  done: string
  agent: string
  note: string
  block: boolean
  priority?: 'Normal' | 'Alta'
  started?: string
  cancelReason?: string
}
export interface Doc {
  id: string
  kind: string
  customer: string
  rental: string
  invoices: string[]
  payment: string
  quote: string
  service: string
  on: string
  actor: string
  title: string
  fields: [string, string][]
  amount: string
  lines: [string, string][]
  file: string
  bytes: number
}
export interface State {
  version: 2 | 3 | 4
  dashboardPeriod?: {
    mode: string
    year: string
    month: string
    from: string
    to: string
  }
  exchangeRate: number
  seq: number
  actor: string
  currency: Currency
  validity: number
  cycle: number
  notice: number
  customers: Customer[]
  units: Unit[]
  quotes: Quote[]
  rentals: Rental[]
  invoices: Invoice[]
  dues: Due[]
  payments: Payment[]
  promises: PromiseRow[]
  events: Activity[]
  services: Service[]
  docs: Doc[]
  saving: number[][]
}
export const uid = (s: State, p: string) => p + '-DEMO-' + ++s.seq
export function get<T extends { id: string }>(rows: T[], id: string): T {
  const r = rows.find((x) => x.id === id)
  requireThat(r, 'Registro inexistente: ' + id)
  return r
}
export const modelOf = (id: string) => get(models, id)
export function event(
  s: State,
  customer: string,
  entity: string,
  note: string,
  on = CUT,
  next = '',
  actor = s.actor,
  dueId?: string,
) {
  const minute = s.events.filter((e) => e.on === on).length
  const recordedAt = new Date(
    Date.parse(on + 'T08:00:00-05:00') + minute * 60000,
  ).toISOString()
  s.events.push({
    id: uid(s, 'EV'),
    customer,
    entity,
    on,
    next,
    note,
    actor,
    recordedAt,
    dueId,
  })
}
export function paidMap(s: State) {
  const map = new Map<string, number>()
  for (const p of s.payments)
    if (p.status === 'Confirmado' && p.on <= CUT)
      for (const a of p.alloc) map.set(a.due, (map.get(a.due) ?? 0) + a.amount)
  return map
}
export function ledger(s: State) {
  const paid = paidMap(s),
    inv = new Map(s.invoices.map((i) => [i.id, i]))
  return s.dues
    .filter((d) => isIssued(inv.get(d.invoice)!))
    .map((d) => {
      const i = inv.get(d.invoice)!
      const collected = paid.get(d.id) ?? 0,
        balance = d.amount - collected,
        age = Math.max(days(d.due, CUT), 0)
      return {
        ...d,
        customer: i.customer,
        rental: i.rental,
        currency: i.currency,
        issued: i.issued,
        collected,
        balance,
        age,
        late: age > 0 ? balance : 0,
      }
    })
}
export type Ledger = ReturnType<typeof ledger>
export const total = (rows: Ledger) =>
  rows.reduce(
    (a, r) => ({
      amount: a.amount + r.amount,
      collected: a.collected + r.collected,
      balance: a.balance + r.balance,
      late: a.late + r.late,
      future: a.future + r.balance - r.late,
    }),
    { amount: 0, collected: 0, balance: 0, late: 0, future: 0 },
  )
export const bucket = (age: number) =>
  age === 0
    ? 'Por vencer'
    : age <= 30
      ? '1–30 días'
      : age <= 60
        ? '31–60 días'
        : age <= 90
          ? '61–90 días'
          : '>90 días'
export const isIssued = (i: Invoice) => !i.docState || i.docState === 'Emitida'
export const serviceState = (v: Service) =>
  v.cancelReason
    ? 'Cancelado'
    : v.done
      ? 'Completado'
      : v.started
        ? 'En curso'
        : 'Programado'
export const rentalState = (r: Rental) =>
  r.cancelReason
    ? 'Cancelado'
    : r.returned
      ? 'Finalizado'
      : r.pickup
        ? 'Recojo pendiente'
        : r.delivered
          ? 'Activo'
          : r.assigned.length
            ? 'Reservado'
            : 'Borrador'
export const quoteState = (q: Quote) =>
  q.status === 'Enviada' && q.until < CUT ? 'Vencida' : q.status
export const overlaps = (a: string, b: string, c: string, d: string) =>
  a < d && c < b
export const outOfServiceOn = (unit: Unit, on: string) =>
  unit.blocked && (!unit.blockedSince || unit.blockedSince <= on)
export const assignmentEnd = (rental: Rental) =>
  rental.returned ||
  (rental.delivered && rental.end <= CUT ? '9999-12-31' : rental.end)
export function available(
  s: State,
  u: Unit,
  model: string,
  from: string,
  to: string,
  except = '',
) {
  return (
    from < to &&
    u.model === model &&
    !(u.blocked && (!u.blockedSince || u.blockedSince < to)) &&
    !s.rentals.some(
      (r) =>
        !r.cancelReason &&
        r.id !== except &&
        r.assigned.includes(u.id) &&
        overlaps(from, to, r.start, assignmentEnd(r)),
    ) &&
    !s.services.some(
      (v) =>
        !v.cancelReason &&
        v.unit === u.id &&
        v.block &&
        !v.done &&
        overlaps(from, to, v.on, v.end),
    )
  )
}
export function unitState(s: State, u: Unit, on = CUT) {
  if (outOfServiceOn(u, on)) return 'Fuera de servicio'
  if (
    s.services.some(
      (v) =>
        !v.cancelReason &&
        v.unit === u.id &&
        v.block &&
        !v.done &&
        v.on <= on &&
        on < v.end,
    )
  )
    return 'En mantenimiento'
  const rs = s.rentals.filter(
    (r) =>
      !r.cancelReason &&
      r.assigned.includes(u.id) &&
      (!r.returned || r.returned > on),
  )
  if (rs.some((r) => r.delivered && r.delivered <= on)) return 'Alquilado'
  if (rs.some((r) => !r.delivered && on < r.end)) return 'Reservado'
  return 'Disponible'
}
export function promiseState(s: State, p: PromiseRow) {
  if (p.cancellation) return 'Cancelado'
  const covered = s.payments
    .filter(
      (v) =>
        v.promise === p.id &&
        v.status === 'Confirmado' &&
        v.on >= p.created &&
        v.on <= p.on,
    )
    .flatMap((v) => v.alloc)
    .filter((a) => a.due === p.due)
    .reduce((a, b) => a + b.amount, 0)
  return covered >= p.amount
    ? 'Cumplido'
    : p.on < CUT
      ? 'Incumplido'
      : 'Pendiente'
}
export function allocate(
  s: State,
  customer: string,
  currency: Currency,
  amount: number,
  ids: string[],
  on = CUT,
) {
  positive(amount)
  const all = ledger(s)
  const selected = ids.map((id) => get(all, id))
  requireThat(
    new Set(ids).size === ids.length &&
      selected.every(
        (r) =>
          r.customer === customer && r.currency === currency && r.issued <= on,
      ),
    'La selección mezcla clientes, fechas o monedas.',
  )
  const rows = selected.sort(
    (a, b) =>
      a.due.localeCompare(b.due) ||
      a.invoice.localeCompare(b.invoice) ||
      a.n - b.n,
  )
  let rest = amount
  const result: Allocation[] = []
  for (const r of rows) {
    const take = Math.min(rest, r.balance)
    if (take > 0) {
      result.push({ due: r.id, amount: take })
      rest -= take
    }
  }
  requireThat(!rest, 'El importe supera el saldo de las cuotas seleccionadas.')
  return result
}
