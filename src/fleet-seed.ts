import { date, days, get, modelOf, money, pad, shift } from './domain'
import type { Doc, Rental, Service, State } from './domain'
import { rentalDoc } from './commands'

// Retain the asset codes and serials of the surviving units from the previous fleet.
export const FLEET_IDS = [
  'CH-001',
  'CH-003',
  'CH-005',
  'CH-006',
  'CH-009',
  'CH-010',
  'CH-012',
  'CH-014',
  'CH-016',
  'CH-017',
] as const

type Schedule = [
  unit: number,
  start: string,
  end: string,
  status: 'Activo' | 'Finalizado' | 'Reservado',
  weekly?: true,
]
const schedule: Record<number, Schedule> = {
  5: [3, '2026-12-10', '2027-01-09', 'Reservado'],
  6: [10, '2026-10-01', '2026-11-01', 'Finalizado'],
  7: [3, '2026-08-01', '2026-12-01', 'Finalizado'],
  8: [12, '2026-09-01', '2027-01-01', 'Activo'],
  9: [9, '2026-07-01', '2027-01-01', 'Activo'],
  10: [1, '2026-07-01', '2026-10-01', 'Finalizado'],
  11: [1, '2026-10-01', '2027-01-01', 'Activo'],
  12: [5, '2026-08-01', '2026-10-01', 'Finalizado'],
  13: [16, '2026-10-01', '2026-12-30', 'Activo'],
  14: [10, '2026-11-01', '2026-12-08', 'Finalizado'],
  15: [14, '2026-09-01', '2026-12-01', 'Finalizado'],
  16: [17, '2026-09-01', '2026-11-01', 'Finalizado'],
  17: [14, '2026-01-02', '2026-02-02', 'Finalizado'],
  18: [5, '2026-10-01', '2026-12-19', 'Activo'],
  19: [6, '2026-09-01', '2026-12-08', 'Finalizado'],
  20: [6, '2026-07-01', '2026-09-01', 'Finalizado'],
  30: [1, '2026-01-01', '2026-06-01', 'Finalizado'],
  31: [3, '2026-01-01', '2026-07-01', 'Finalizado'],
  32: [5, '2026-01-01', '2026-08-01', 'Finalizado'],
  33: [10, '2026-01-01', '2026-09-01', 'Finalizado'],
  34: [6, '2026-01-01', '2026-06-01', 'Finalizado'],
  35: [9, '2026-01-01', '2026-07-01', 'Finalizado'],
  36: [16, '2026-01-01', '2026-08-01', 'Finalizado'],
  37: [12, '2026-01-01', '2026-09-01', 'Finalizado'],
  38: [17, '2026-11-01', '2026-12-06', 'Finalizado', true],
  39: [14, '2026-03-01', '2026-09-01', 'Finalizado'],
  40: [17, '2026-02-01', '2026-09-01', 'Finalizado'],
}

const unitId = (unit: number) => 'CH-' + pad(unit)
const monthStart = (day: string, offset: number) =>
  new Date(
    Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 + offset, 1),
  )
    .toISOString()
    .slice(0, 10)

export function reviseDemoFleet(s: State): State {
  const initialSequence = s.seq
  s.version = 3
  s.units = FLEET_IDS.map((id) => ({
    ...get(s.units, id),
    blocked: id === 'CH-010',
    ...(id === 'CH-010' ? { blockedSince: '2026-12-08' } : {}),
  }))

  const movedInvoices = new Map<string, { old: string; next: string }>()
  const changedDates = new Map<string, { old: string; next: string }>()
  const newDelivery: Rental[] = [],
    newReturn: Rental[] = []
  for (const rental of s.rentals) {
    const [unit, start, end, status, weekly] =
      schedule[Number(rental.id.slice(-3))]
    const quote = get(s.quotes, rental.quote)
    const oldQuoteDate = quote.issued
    Object.assign(rental, {
      start,
      end,
      model: get(s.units, unitId(unit)).model,
      units: 1,
      assigned: [unitId(unit)],
    })
    if (!rental.delivered && status === 'Finalizado') newDelivery.push(rental)
    if (!rental.returned && status === 'Finalizado') newReturn.push(rental)
    rental.delivered = status === 'Reservado' ? '' : start
    rental.returned = status === 'Finalizado' ? end : ''
    quote.units = rental.units
    quote.model = rental.model
    quote.price = Math.floor(quote.amount / (quote.units * quote.cycles))
    quote.extras = quote.amount % (quote.units * quote.cycles)
    if (status !== 'Reservado' && start !== oldQuoteDate) {
      quote.issued = start
      quote.until = shift(start, 15)
      changedDates.set(rental.id, { old: oldQuoteDate, next: start })
    }

    const invoices = s.invoices
      .filter((invoice) => invoice.rental === rental.id)
      .sort((a, b) => a.from.localeCompare(b.from))
    const boundary = (index: number) =>
      weekly
        ? shift(start, 7 * index)
        : index === 0
          ? start
          : monthStart(start, index)
    invoices.forEach((invoice, index) => {
      const old = invoice.issued
      const from = boundary(index)
      const delta = days(invoice.from, from)
      invoice.from = from
      invoice.to = index === invoices.length - 1 ? end : boundary(index + 1)
      invoice.issued = shift(old, delta)
      if (delta) {
        movedInvoices.set(invoice.id, { old, next: invoice.issued })
        changedDates.set(invoice.id, { old, next: invoice.issued })
        for (const due of s.dues.filter((row) => row.invoice === invoice.id))
          due.due = shift(due.due, delta)
      }
    })
  }

  for (const payment of s.payments) {
    const invoiceIds = payment.alloc.map((a) => get(s.dues, a.due).invoice)
    const moved = invoiceIds
      .map((id) => movedInvoices.get(id))
      .filter((item) => item !== undefined)
    if (!moved.length) continue
    const old = payment.on
    // Keep the original lag from the latest invoice; a weekly cycle can be paid in the next week.
    const lastOld = moved
      .map((item) => item.old)
      .sort()
      .at(-1)!
    const lastNew = invoiceIds
      .map((id) => get(s.invoices, id).issued)
      .sort()
      .at(-1)!
    payment.on = shift(lastNew, days(lastOld, old))
    payment.recorded = shift(payment.recorded, days(old, payment.on))
    changedDates.set(payment.id, { old, next: payment.on })
  }

  for (const service of s.services) {
    const rental = service.rental ? get(s.rentals, service.rental) : undefined
    if (rental) service.unit = rental.assigned[0]
    if (rental && service.kind === 'Entrega') {
      Object.assign(service, {
        on: rental.start,
        end: shift(rental.start, 1),
        done: rental.delivered,
      })
    } else if (rental && service.kind === 'Recojo') {
      Object.assign(service, {
        on: rental.returned,
        end: shift(rental.returned, 1),
        done: rental.returned,
      })
    } else if (service.kind === 'Mantenimiento preventivo') {
      const current = get(s.rentals, 'ALQ-DEMO-018')
      Object.assign(service, {
        unit: current.assigned[0],
        rental: current.id,
        customer: current.customer,
        note: 'Intervención en planta · ' + modelOf(current.model).name,
      })
    }
  }

  for (const doc of s.docs) {
    const old = doc.on
    syncDocument(s, doc)
    if (doc.on !== old) changedDates.set(doc.id, { old, next: doc.on })
  }
  for (const activity of s.events) {
    const moved = changedDates.get(activity.entity)
    if (
      moved &&
      activity.on === moved.old &&
      !activity.note.startsWith('Reversión')
    ) {
      activity.on = moved.next
      if (activity.recordedAt)
        activity.recordedAt = moved.next + activity.recordedAt.slice(10)
    }
    if (
      activity.entity === 'ALQ-DEMO-019' &&
      activity.note.startsWith('Adenda de renovación')
    )
      activity.note = 'Adenda de renovación · nuevo periodo hasta 08/12/2026'
  }

  for (const rental of newDelivery)
    addFleetAct(
      s,
      rental,
      'Acta de entrega',
      rental.delivered,
      'Entrega en ' + rental.place,
    )
  for (const rental of newReturn) {
    addFleetAct(
      s,
      rental,
      'Acta de recojo',
      rental.returned,
      'Inspección conforme. Equipo devuelto.',
    )
    const service: Service = {
      id: 'SER-FLOTA-RECOJO-' + rental.id.slice(-3),
      rental: rental.id,
      customer: rental.customer,
      kind: 'Recojo',
      on: rental.returned,
      end: shift(rental.returned, 1),
      done: rental.returned,
      agent: 'Operaciones',
      unit: rental.assigned[0],
      block: false,
      note: 'Equipo apto',
    }
    s.services.push(service)
  }
  s.seq = initialSequence
  return s
}

function addFleetAct(
  s: State,
  rental: Rental,
  kind: string,
  on: string,
  note: string,
) {
  const doc = rentalDoc(s, rental, kind, on, note)
  doc.id =
    'DOC-FLOTA-' +
    rental.id.slice(-3) +
    '-' +
    (kind === 'Acta de entrega' ? 'ENTREGA' : 'RECOJO')
  const activity = s.events.at(-1)!
  activity.id = 'EV-' + doc.id
  activity.entity = doc.id
}

function syncDocument(s: State, doc: Doc) {
  const rental = doc.rental ? get(s.rentals, doc.rental) : undefined
  const model = rental ? modelOf(rental.model) : undefined
  const setField = (label: string, value: string) => {
    const field = doc.fields.find(([key]) => key === label)
    if (field) field[1] = value
  }
  if (doc.quote) {
    const quote = get(s.quotes, doc.quote)
    doc.on = quote.issued
    setField('Vigente hasta', date(quote.until))
    doc.lines[0] = [
      'Alquiler · ' + modelOf(quote.model).name,
      quote.units + ' unidad(es) × ' + quote.cycles + ' ciclo(s)',
    ]
    doc.lines[1][1] = money(quote.price, quote.currency)
    doc.lines[2][1] =
      money(quote.extras, quote.currency) +
      ' / ' +
      money(quote.discount, quote.currency)
  } else if (doc.payment && model) {
    const payment = get(s.payments, doc.payment)
    doc.on = payment.on
    setField('Concepto', 'Alquiler ' + model.name + ' · ' + model.volts + ' V')
    setField('Registrado por', payment.actor + ' · ' + date(payment.recorded))
  } else if (doc.kind === 'Factura de alquiler' && model) {
    const invoice = get(s.invoices, doc.invoices[0])
    doc.on = invoice.issued
    setField('Concepto', invoice.concept + ' · ' + model.name)
    setField('Periodo', date(invoice.from) + ' — ' + date(invoice.to))
    const dues = s.dues.filter((due) => due.invoice === invoice.id)
    doc.lines = dues.map((due, index) => [
      'Cuota ' + due.n + ' · ' + date(due.due),
      doc.lines[index][1],
    ])
  } else if (
    rental &&
    model &&
    [
      'Contrato de alquiler',
      'Acta de entrega',
      'Acta de recojo',
      'Adenda de renovación',
    ].includes(doc.kind)
  ) {
    setField('Modelo', model.name)
    setField('Unidades', rental.assigned.join(', '))
    setField('Periodo previsto', date(rental.start) + ' — ' + date(rental.end))
    if (doc.kind === 'Contrato de alquiler')
      doc.on = get(s.quotes, rental.quote).issued
    else if (doc.kind === 'Acta de entrega') doc.on = rental.delivered
    else if (doc.kind === 'Acta de recojo') doc.on = rental.returned
  } else if (doc.service) {
    const service = get(s.services, doc.service)
    setField('Equipo', service.unit)
    setField('Intervención', service.note)
  }
  setField(doc.payment ? 'Fecha efectiva' : 'Fecha de emisión', date(doc.on))
}
