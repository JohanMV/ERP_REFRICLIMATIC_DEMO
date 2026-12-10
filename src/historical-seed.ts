import {
  CUT,
  date,
  days,
  event,
  get,
  modelOf,
  money,
  pad,
  shift,
} from './domain'
import type { Currency, Doc, State } from './domain'
import { document } from './commands'

// Amounts are negotiated per contract in whole original currency units.
// Last-cycle prices model an explicitly negotiated shorter period.
type Scenario = [
  rate: number,
  currency: Currency,
  start?: string,
  customer?: number,
  lastRate?: number,
  equipment?: string,
]
const agreements: Record<number, Scenario> = {
  5: [4700, 'PEN'],
  6: [5200, 'PEN'],
  7: [4450, 'PEN', '2024-08-01'],
  8: [4400, 'PEN'],
  9: [4600, 'PEN'],
  10: [4650, 'PEN', '2025-07-01', 8],
  11: [3950, 'PEN'],
  12: [4150, 'PEN', '2024-02-01', 8],
  14: [3600, 'PEN', undefined, undefined, 1150],
  15: [4250, 'PEN'],
  16: [4050, 'PEN'],
  17: [5200, 'PEN', '2025-01-02'],
  18: [3750, 'PEN', undefined, undefined, 2200],
  19: [3100, 'PEN', undefined, undefined, 950],
  20: [3850, 'PEN', '2025-04-01'],
  30: [4500, 'PEN', '2023-02-01', 11],
  31: [5750, 'PEN', '2023-05-01'],
  32: [5200, 'PEN', '2023-03-01'],
  33: [1450, 'USD', '2024-01-01'],
  34: [6300, 'PEN', '2023-08-01'],
  35: [6100, 'PEN', '2024-04-01'],
  36: [6500, 'PEN', '2024-06-01'],
  37: [5600, 'PEN', '2025-01-01'],
  38: [5100, 'PEN', '2025-02-01', 11],
  39: [6250, 'PEN', '2025-03-01'],
  40: [5350, 'PEN', '2025-01-01', undefined, undefined, 'CH-016'],
}
const addMonths = (on: string, months: number) =>
  new Date(
    Date.UTC(
      Number(on.slice(0, 4)),
      Number(on.slice(5, 7)) - 1 + months,
      Number(on.slice(8, 10)),
    ),
  )
    .toISOString()
    .slice(0, 10)
const fields = (doc: Doc, values: Record<string, string>) =>
  doc.fields.map(([key, value]): [string, string] => [
    key,
    values[key] ?? value,
  ])

export function addHistoricalPeriods(s: State): State {
  s.version = 4
  s.currency = 'PEN'
  const oldInvoices = new Map(s.invoices.map((i) => [i.id, { ...i }]))
  const oldDues = new Map(s.dues.map((d) => [d.id, d.amount]))
  const oldPayments = new Map(
    s.payments.map((p) => [p.id, { on: p.on, ref: p.ref }]),
  )
  const originalSequence = s.seq
  const newDates = new Map<string, { on: string; customer: string }>()
  const contractDates = new Map<string, string>()
  const changedRentals = new Set<string>()
  const changedQuotes = new Set<string>()
  for (const rental of s.rentals) {
    const number = Number(rental.id.slice(-3))
    const plan = agreements[number]
    if (!plan) continue // ALQ-DEMO-013 is the protected USD scenario.
    const [rate, currency, start, client, lastRate = rate, equipment] = plan
    const quote = get(s.quotes, rental.quote)
    const invoices = s.invoices
      .filter((i) => i.rental === rental.id)
      .sort((a, b) => a.from.localeCompare(b.from))
    if (start) {
      rental.start = start
      rental.end = addMonths(start, rental.cycles)
      rental.delivered = start
      rental.returned = rental.end
    }
    if (client) rental.customer = 'CLI-' + pad(client)
    rental.place = get(s.customers, rental.customer).place
    if (equipment) {
      rental.assigned = [equipment]
      rental.model = get(s.units, equipment).model
    }
    rental.currency = currency
    rental.amount = (rate * (rental.cycles - 1) + lastRate) * 100
    const signed = number === 5 ? '2026-12-07' : shift(rental.start, -2)
    contractDates.set(rental.id, signed)
    Object.assign(quote, {
      customer: rental.customer,
      model: rental.model,
      place: rental.place,
      currency,
      amount: rental.amount,
      price: rate * 100,
      extras: 0,
      discount: (rate - lastRate) * 100,
      issued: shift(signed, -5),
      until: shift(signed, 10),
    })
    changedRentals.add(rental.id)
    changedQuotes.add(quote.id)
    newDates.set(rental.id, { on: signed, customer: rental.customer })
    invoices.forEach((invoice, index) => {
      const final = index === invoices.length - 1
      const from = start ? addMonths(start, index) : invoice.from
      const delta = days(invoice.from, from)
      Object.assign(invoice, {
        customer: rental.customer,
        currency,
        from,
        to: final
          ? rental.end
          : start
            ? addMonths(start, index + 1)
            : invoice.to,
        issued: from,
        amount: (final ? lastRate : rate) * 100,
      })
      const dues = s.dues.filter((d) => d.invoice === invoice.id)
      let distributed = 0
      dues.forEach((due, i) => {
        const value =
          i === dues.length - 1
            ? invoice.amount - distributed
            : Math.floor(
                (due.amount * invoice.amount) /
                  oldInvoices.get(invoice.id)!.amount,
              )
        due.amount = value
        due.due = shift(due.due, delta)
        distributed += value
      })
      newDates.set(invoice.id, {
        on: invoice.issued,
        customer: invoice.customer,
      })
    })
  }

  const offerRates: Record<number, number> = {
    2: 4450,
    3: 3850,
    4: 3600,
    44: 3750,
    60: 4200,
    61: 5200,
    62: 4800,
    63: 3900,
    64: 5400,
    65: 4100,
    66: 4950,
    67: 3750,
  }
  const offerDates: Record<number, string> = {
    60: '2024-07-12',
    61: '2023-04-08',
    62: '2023-02-12',
    63: '2025-06-07',
    64: '2025-01-05',
    65: '2024-11-18',
  }
  for (const quote of s.quotes) {
    const number = Number(quote.id.slice(-3))
    const price = offerRates[number]
    if (!price) continue
    quote.price = price * 100
    quote.amount = quote.price * quote.units * quote.cycles
    quote.currency = 'PEN'
    if (offerDates[number]) {
      quote.issued = offerDates[number]
      quote.until = shift(quote.issued, 15)
    }
    changedQuotes.add(quote.id)
  }

  const changedPayments = new Set<string>()
  for (const payment of s.payments) {
    const dues = payment.alloc.map((a) => get(s.dues, a.due))
    const invoices = dues.map((d) => get(s.invoices, d.invoice))
    if (!invoices.some((i) => changedRentals.has(i.rental))) continue
    const prior = invoices
      .map((i) => oldInvoices.get(i.id)!.issued)
      .sort()
      .at(-1)!
    const current = invoices
      .map((i) => i.issued)
      .sort()
      .at(-1)!
    const on =
      payment.ref === 'TRF-H-4-4'
        ? '2024-01-10'
        : payment.ref === 'TRF-H-3-1'
          ? '2024-02-23'
          : shift(current, days(prior, payment.on))
    payment.on = on
    payment.recorded = on
    payment.customer = invoices[0].customer
    payment.currency = invoices[0].currency
    for (const a of payment.alloc)
      a.amount = Math.round(
        (a.amount * get(s.dues, a.due).amount) / oldDues.get(a.due)!,
      )
    payment.amount = payment.alloc.reduce((sum, a) => sum + a.amount, 0)
    changedPayments.add(payment.id)
    newDates.set(payment.id, { on, customer: payment.customer })
  }
  for (const promise of s.promises) {
    const invoice = get(s.invoices, promise.invoice)
    if (changedRentals.has(invoice.rental))
      promise.amount = get(s.dues, promise.due).amount
  }
  for (const service of s.services) {
    const rental = s.rentals.find((r) => r.id === service.rental)
    if (!rental || !changedRentals.has(rental.id)) continue
    service.customer = rental.customer
    service.unit = rental.assigned[0]
    if (service.kind === 'Entrega' || service.kind === 'Recojo') {
      service.on = service.kind === 'Entrega' ? rental.start : rental.returned
      service.end = shift(service.on, 1)
      service.done =
        service.kind === 'Entrega' ? rental.delivered : rental.returned
      service.note =
        service.kind === 'Entrega' ? 'Entrega en ' + rental.place : service.note
    } else if (service.on <= CUT) service.started = service.on
  }
  const workshop = s.services.find((v) => v.unit === 'CH-014' && v.block)
  if (workshop) workshop.started = workshop.on

  for (const doc of s.docs) {
    const rental = s.rentals.find((r) => r.id === doc.rental)
    const quote = s.quotes.find((q) => q.id === doc.quote)
    const payment = s.payments.find((p) => p.id === doc.payment)
    if (quote && changedQuotes.has(quote.id)) {
      doc.on = quote.issued
      doc.customer = quote.customer
      doc.amount = money(quote.amount, quote.currency)
      doc.fields = fields(doc, {
        'Vigente hasta': date(quote.until),
        Ubicación: quote.place,
        Contacto: get(s.customers, quote.customer).contacts[0].email,
      })
      doc.lines = [
        [
          'Alquiler · ' + modelOf(quote.model).name,
          quote.units + ' unidad(es) × ' + quote.cycles + ' ciclo(s)',
        ],
        ['Precio por ciclo', money(quote.price, quote.currency)],
        [
          'Cargos / descuento',
          money(quote.extras, quote.currency) +
            ' / ' +
            money(quote.discount, quote.currency),
        ],
        ['Impuesto ilustrativo', money(quote.tax, quote.currency)],
      ]
    } else if (payment && changedPayments.has(payment.id)) {
      doc.on = payment.on
      doc.customer = payment.customer
      doc.amount = money(payment.amount, payment.currency)
      doc.fields = fields(doc, {
        Moneda: payment.currency,
        'Registrado por': payment.actor + ' · ' + date(payment.recorded),
        Concepto: rental
          ? 'Alquiler ' +
            modelOf(rental.model).name +
            ' · ' +
            modelOf(rental.model).volts +
            ' V'
          : '',
      })
      doc.lines = payment.alloc.map((a) => {
        const d = get(s.dues, a.due)
        return [
          d.invoice + ' · Cuota ' + d.n,
          money(a.amount, payment.currency),
        ]
      })
    } else if (rental && changedRentals.has(rental.id)) {
      doc.customer = rental.customer
      if (doc.kind === 'Factura de alquiler') {
        const invoice = get(s.invoices, doc.invoices[0])
        doc.on = invoice.issued
        doc.amount = money(invoice.amount, invoice.currency)
        doc.fields = fields(doc, {
          Periodo: date(invoice.from) + ' — ' + date(invoice.to),
          Concepto: invoice.concept + ' · ' + modelOf(rental.model).name,
        })
        doc.lines = s.dues
          .filter((d) => d.invoice === invoice.id)
          .map((d) => [
            'Cuota ' + d.n + ' · ' + date(d.due),
            money(d.amount, invoice.currency),
          ])
      } else {
        if (doc.kind === 'Contrato de alquiler') {
          doc.on = contractDates.get(rental.id)!
          doc.amount = money(rental.amount, rental.currency)
        } else if (doc.kind === 'Acta de entrega') doc.on = rental.delivered
        else if (doc.kind === 'Acta de recojo') doc.on = rental.returned
        doc.fields = fields(doc, {
          Modelo: modelOf(rental.model).name,
          Unidades: rental.assigned.join(', '),
          Ubicación: rental.place,
          'Periodo previsto': date(rental.start) + ' — ' + date(rental.end),
        })
        if (doc.kind === 'Acta de entrega' && doc.lines.length)
          doc.lines = [['Observaciones', 'Entrega en ' + rental.place]]
      }
    } else continue
    doc.fields = fields(doc, {
      Cliente: get(s.customers, doc.customer).name,
      [doc.payment ? 'Fecha efectiva' : 'Fecha de emisión']: date(doc.on),
    })
    newDates.set(doc.id, { on: doc.on, customer: doc.customer })
  }

  for (const activity of s.events) {
    const next = newDates.get(activity.entity)
    if (!next || activity.note.startsWith('Reversión')) continue
    if (
      activity.note === 'Contrato confirmado' ||
      activity.note.startsWith('Documento generado') ||
      activity.note.startsWith('Factura emitida') ||
      oldPayments.has(activity.entity)
    ) {
      activity.on = next.on
      activity.customer = next.customer
      if (activity.recordedAt)
        activity.recordedAt = next.on + activity.recordedAt.slice(10)
    }
    if (activity.note.startsWith('Factura emitida')) {
      const inv = get(s.invoices, activity.entity)
      activity.note = 'Factura emitida · ' + money(inv.amount, inv.currency)
    } else if (activity.note.startsWith('Abono confirmado')) {
      const p = get(s.payments, activity.entity)
      activity.note =
        'Abono confirmado · ' + money(p.amount, p.currency) + ' · ' + p.ref
    }
  }
  for (const rental of s.rentals.filter((r) => changedRentals.has(r.id))) {
    event(
      s,
      rental.customer,
      rental.quote,
      'Cotización aprobada',
      shift(contractDates.get(rental.id)!, -1),
    )
    s.events.at(-1)!.id = 'EV-HIST-APROB-' + rental.id.slice(-3)
  }
  for (const [unit, on, end] of [
    ['CH-003', '2023-02-10', '2023-02-15'],
    ['CH-009', '2024-11-18', '2024-11-23'],
    ['CH-014', '2025-10-06', '2025-10-10'],
  ]) {
    const id = 'SER-HIST-' + on.slice(0, 4)
    const note = 'Inspección preventiva y prueba de marcha en taller.'
    s.services.push({
      id,
      unit,
      rental: '',
      customer: '',
      kind: 'Mantenimiento preventivo',
      on,
      end,
      done: end,
      agent: 'Operaciones',
      note,
      block: true,
    })
    const doc = document(s, {
      kind: 'Informe técnico',
      on: end,
      customer: '',
      service: id,
      fields: [
        ['Unidad', unit],
        ['Resultado', note],
      ],
    })
    doc.id = 'DOC-HIST-' + on.slice(0, 4)
    const activity = s.events.at(-1)!
    activity.id = 'EV-' + doc.id
    activity.entity = doc.id
  }
  for (const customer of s.customers) {
    const dates = s.quotes
      .filter((q) => q.customer === customer.id)
      .map((q) => q.issued)
      .sort()
    if (dates.length) customer.since = shift(dates[0], -4)
  }
  s.seq = originalSequence
  return s
}
