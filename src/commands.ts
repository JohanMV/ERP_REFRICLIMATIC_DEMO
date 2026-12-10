import {
  CUT,
  allocate,
  available,
  date,
  day,
  event,
  get,
  ledger,
  modelOf,
  money,
  positive,
  promiseState,
  quoteState,
  requireThat,
  shift,
  uid,
} from './domain'
import type {
  State,
  Doc,
  Payment,
  Rental,
  Quote,
  Invoice,
  Service,
} from './domain'

type DocInput = Pick<Doc, 'kind' | 'customer' | 'on'> & Partial<Omit<Doc, 'id'>>
export function document(s: State, input: DocInput) {
  const d: Doc = {
    id: uid(s, 'DOC'),
    rental: '',
    payment: '',
    quote: '',
    service: '',
    invoices: [],
    actor: s.actor,
    file: '',
    bytes: 0,
    amount: '',
    fields: [],
    lines: [],
    title: input.kind,
    ...input,
  }
  d.fields = [
    [
      'Cliente',
      d.customer ? get(s.customers, d.customer).name : 'Taller central',
    ],
    [d.payment ? 'Fecha efectiva' : 'Fecha de emisión', date(d.on)],
    ...d.fields,
  ]
  s.docs.push(d)
  event(s, d.customer, d.id, 'Documento generado · ' + d.kind, d.on)
  return d
}
export function quoteDoc(s: State, q: Quote) {
  return document(s, {
    kind: 'Cotización',
    customer: q.customer,
    on: q.issued,
    quote: q.id,
    amount: money(q.amount, q.currency),
    fields: [
      ['Cotización', q.id],
      [
        'Contacto',
        q.contactEmail ||
          get(s.customers, q.customer).contacts[0]?.email ||
          'Sin asignar',
      ],
      ['Vigente hasta', date(q.until)],
      ...(q.plannedFrom && q.plannedTo
        ? [
            [
              'Periodo previsto',
              date(q.plannedFrom) + ' a ' + date(q.plannedTo),
            ] as [string, string],
          ]
        : []),
      ['Ubicación', q.place],
      ['Condiciones', q.terms],
    ],
    lines: [
      [
        'Alquiler · ' + modelOf(q.model).name,
        q.units + ' unidad(es) × ' + q.cycles + ' ciclo(s)',
      ],
      ['Precio por ciclo', money(q.price, q.currency)],
      [
        'Cargos / descuento',
        money(q.extras, q.currency) + ' / ' + money(q.discount, q.currency),
      ],
      ['Impuesto ilustrativo', money(q.tax, q.currency)],
    ],
  })
}
export function makeRental(s: State, q: Quote, from: string, to: string) {
  day(from)
  day(to)
  requireThat(
    quoteState(q) === 'Aceptada' && !s.rentals.some((r) => r.quote === q.id),
    'Se requiere una oferta aceptada sin contrato previo.',
  )
  requireThat(from < to && from >= CUT, 'Revise el intervalo previsto.')
  const r: Rental = {
    ...q,
    id: uid(s, 'ALQ'),
    quote: q.id,
    start: from,
    end: to,
    delivered: '',
    returned: '',
    assigned: [],
    revision: 1,
  }
  s.rentals.push(r)
  event(s, r.customer, r.id, 'Contrato creado desde ' + q.id)
  return r
}
export function rentalDoc(
  s: State,
  r: Rental,
  kind: string,
  on: string,
  note = '',
) {
  return document(s, {
    kind,
    on,
    customer: r.customer,
    rental: r.id,
    amount: kind === 'Contrato de alquiler' ? money(r.amount, r.currency) : '',
    fields: [
      ['Contrato', r.id],
      ['Modelo', modelOf(r.model).name],
      ['Unidades', r.assigned.join(', ')],
      ['Ubicación', r.place],
      ['Periodo previsto', date(r.start) + ' — ' + date(r.end)],
      ['Condiciones', r.terms],
    ],
    lines: note ? [['Observaciones', note]] : [],
  })
}
export function reserve(s: State, r: Rental, ids: string[]) {
  requireThat(
    !r.cancelReason &&
      !r.assigned.length &&
      ids.length === r.units &&
      new Set(ids).size === r.units,
    'Seleccione la cantidad acordada de unidades distintas.',
  )
  requireThat(
    ids.every((id) =>
      available(s, get(s.units, id), r.model, r.start, r.end, r.id),
    ),
    'Conflicto de disponibilidad o modelo incompatible.',
  )
  r.assigned = ids
  event(s, r.customer, r.id, 'Reserva confirmada · ' + ids.join(', '))
  rentalDoc(s, r, 'Contrato de alquiler', CUT)
  for (const unit of ids)
    s.services.push({
      id: uid(s, 'SER'),
      kind: 'Entrega',
      customer: r.customer,
      unit,
      rental: r.id,
      on: r.start,
      end: r.end,
      done: '',
      block: false,
      agent: 'Operaciones',
      note: 'Entrega programada',
    })
}
export function deliver(s: State, r: Rental, on = CUT, adjust = false) {
  day(on)
  requireThat(
    !r.cancelReason &&
      !r.delivered &&
      r.assigned.length &&
      on >= r.start &&
      on <= CUT,
    'La entrega requiere una reserva iniciada y una fecha efectiva hasta el corte.',
  )
  if (on !== r.start) {
    requireThat(adjust, 'Confirme el ajuste del periodo por entrega diferida.')
    const end = shift(r.end, (Date.parse(on) - Date.parse(r.start)) / 86400000)
    requireThat(
      r.assigned.every((id) =>
        available(s, get(s.units, id), r.model, on, end, r.id),
      ),
      'El nuevo periodo entra en conflicto con otra asignación.',
    )
    r.plannedStart = r.start
    r.start = on
    r.end = end
  }
  r.delivered = on
  for (const v of s.services)
    if (v.rental === r.id && v.kind === 'Entrega') {
      v.done = on
      v.note = 'Entrega en ' + r.place
    }
  event(s, r.customer, r.id, 'Entrega registrada · ' + r.place)
  rentalDoc(s, r, 'Acta de entrega', on)
}
export function renew(s: State, r: Rental, end: string, additional = 0) {
  day(end)
  requireThat(
    Number.isSafeInteger(additional) && additional >= 0,
    'El importe adicional debe ser válido.',
  )
  requireThat(
    r.delivered && !r.returned && end > r.end,
    'La renovación requiere una fecha posterior al fin de un alquiler activo.',
  )
  requireThat(
    r.assigned.every((id) =>
      available(s, get(s.units, id), r.model, r.end, end, r.id),
    ),
    'La extensión entra en conflicto con otra reserva o mantenimiento.',
  )
  const old = r.end
  r.end = end
  r.amount += additional
  r.pickup = ''
  r.revision++
  event(
    s,
    r.customer,
    r.id,
    'Renovación ' +
      r.revision +
      ' · ' +
      date(old) +
      ' → ' +
      date(end) +
      ' · adicional ' +
      money(additional, r.currency),
  )
  rentalDoc(s, r, 'Adenda de renovación', CUT)
}
export function returnRental(
  s: State,
  r: Rental,
  note: string,
  maintenance: boolean,
) {
  requireThat(
    r.delivered && !r.returned && note.trim(),
    'Registre la inspección de un alquiler activo.',
  )
  if (maintenance)
    requireThat(
      r.assigned.every((id) =>
        available(s, get(s.units, id), r.model, CUT, '9999-12-31', r.id),
      ),
      'Hay reservas futuras. Coordine otra unidad antes de bloquearla.',
    )
  r.returned = CUT
  event(s, r.customer, r.id, 'Devolución e inspección · ' + note)
  rentalDoc(s, r, 'Acta de recojo', CUT, note)
  for (const unit of r.assigned) {
    s.services.push({
      id: uid(s, 'SER'),
      kind: 'Recojo',
      on: CUT,
      end: shift(CUT, 1),
      done: CUT,
      rental: r.id,
      customer: r.customer,
      unit,
      block: false,
      agent: s.actor,
      note,
    })
    if (maintenance)
      s.services.push({
        id: uid(s, 'SER'),
        kind: 'Mantenimiento correctivo',
        on: CUT,
        end: '9999-12-31',
        done: '',
        rental: r.id,
        customer: r.customer,
        unit,
        block: true,
        agent: 'Operaciones',
        note,
      })
  }
}
export function issue(
  s: State,
  r: Rental,
  from: string,
  to: string,
  amount: number,
  plan: { due: string; amount: number }[],
  on = CUT,
  id = uid(s, 'FAC'),
  concept = 'Alquiler',
  draft = false,
) {
  day(from)
  day(to)
  positive(amount)
  requireThat(
    r.delivered && from >= r.start && from < to && from <= on && to <= r.end,
    'Periodo de facturación inválido.',
  )
  requireThat(
    !s.invoices.some(
      (i) =>
        i.docState !== 'Anulada' &&
        i.rental === r.id &&
        i.concept === concept &&
        i.from < to &&
        from < i.to,
    ),
    'El periodo ya está facturado para este concepto.',
  )
  requireThat(
    plan.length && plan.reduce((a, b) => a + b.amount, 0) === amount,
    'La suma de las cuotas debe coincidir con el total.',
  )
  plan.forEach((x) => {
    day(x.due)
    positive(x.amount)
    requireThat(x.due >= on, 'El vencimiento precede a la emisión.')
  })
  const i: Invoice = {
    id,
    rental: r.id,
    customer: r.customer,
    currency: r.currency,
    from,
    to,
    issued: on,
    amount,
    concept,
    docState: draft ? 'Borrador' : 'Emitida',
  }
  s.invoices.push(i)
  plan.forEach((v, n) =>
    s.dues.push({ id: id + '-C' + (n + 1), invoice: id, n: n + 1, ...v }),
  )
  if (draft) {
    event(s, i.customer, i.id, 'Factura en borrador', on)
    return i
  }
  invoiceDocument(s, i)
  event(
    s,
    i.customer,
    i.id,
    'Factura emitida · ' + money(amount, i.currency),
    on,
  )
  return i
}
export function invoiceDocument(s: State, i: Invoice) {
  const { id, issued: on, concept, from, to, amount } = i,
    r = get(s.rentals, i.rental),
    plan = s.dues.filter((d) => d.invoice === id)
  document(s, {
    kind: 'Factura de alquiler',
    on,
    customer: r.customer,
    rental: r.id,
    invoices: [id],
    amount: money(amount, r.currency),
    fields: [
      ['Factura', id],
      ['Contrato', r.id],
      ['Concepto', concept + ' · ' + modelOf(r.model).name],
      ['Periodo', date(from) + ' — ' + date(to)],
    ],
    lines: plan.map((p, n) => [
      'Cuota ' + (n + 1) + ' · ' + date(p.due),
      money(p.amount, r.currency),
    ]),
  })
}
export function changeInvoice(s: State, i: Invoice, reason?: string) {
  if (reason !== undefined) {
    requireThat(
      i.docState !== 'Anulada' && reason.trim(),
      'Indique el motivo de anulación.',
    )
    const dueIds = new Set(
      s.dues.filter((d) => d.invoice === i.id).map((d) => d.id),
    )
    requireThat(
      !s.payments.some(
        (p) =>
          p.status !== 'Revertido' && p.alloc.some((a) => dueIds.has(a.due)),
      ),
      'Primero resuelva o revierta los pagos vinculados.',
    )
    i.docState = 'Anulada'
    i.voidReason = reason
    event(s, i.customer, i.id, 'Factura anulada · ' + reason)
  } else {
    requireThat(i.docState === 'Borrador', 'Esta factura ya fue emitida.')
    i.docState = 'Emitida'
    i.issued = CUT
    invoiceDocument(s, i)
    event(s, i.customer, i.id, 'Factura emitida')
  }
}
type PayInput = Pick<
  Payment,
  | 'customer'
  | 'currency'
  | 'amount'
  | 'on'
  | 'method'
  | 'ref'
  | 'note'
  | 'promise'
> & { ids: string[]; pending: boolean }
export function createPay(
  s: State,
  f: PayInput,
  id = uid(s, 'PAG'),
  recorded = CUT,
) {
  day(f.on)
  requireThat(
    f.on <= CUT &&
      f.ref.trim() &&
      !s.payments.some(
        (p) => p.ref.trim().toUpperCase() === f.ref.trim().toUpperCase(),
      ),
    'Revise la fecha o la referencia de operación duplicada/vacía.',
  )
  const alloc = allocate(s, f.customer, f.currency, f.amount, f.ids, f.on)
  if (f.promise) {
    const pr = get(s.promises, f.promise)
    requireThat(
      !pr.cancellation &&
        pr.customer === f.customer &&
        pr.created <= f.on &&
        f.on <= pr.on &&
        alloc.some((a) => a.due === pr.due),
      'El abono no corresponde al plazo o cuota del compromiso.',
    )
  }
  const p: Payment = {
    id,
    customer: f.customer,
    currency: f.currency,
    amount: f.amount,
    on: f.on,
    method: f.method,
    ref: f.ref.trim(),
    note: f.note,
    promise: f.promise,
    recorded,
    alloc,
    actor: s.actor,
    status: 'Pendiente',
    reason: '',
  }
  s.payments.push(p)
  if (!f.pending) confirmPay(s, p, recorded)
  else
    event(
      s,
      p.customer,
      id,
      'Abono pendiente de verificación · ' + p.ref,
      recorded,
    )
  return p
}
export function confirmPay(s: State, p: Payment, on = CUT) {
  requireThat(p.status === 'Pendiente', 'El pago ya fue procesado.')
  const rows = ledger(s)
  requireThat(
    p.alloc.every((a) =>
      rows.some((d) => d.id === a.due && d.balance >= a.amount),
    ),
    'El saldo disponible cambió. Revise la imputación.',
  )
  p.status = 'Confirmado'
  const ids = [...new Set(p.alloc.map((a) => get(rows, a.due).invoice))],
    rentals = [...new Set(ids.map((i) => get(s.invoices, i).rental))]
  document(s, {
    kind: 'Recibo interno de pago',
    customer: p.customer,
    on: p.on,
    payment: p.id,
    rental: rentals[0],
    invoices: ids,
    amount: money(p.amount, p.currency),
    fields: [
      ['Pago', p.id],
      ['Contrato', rentals.join(', ')],
      ['Factura', ids.join(', ')],
      ['Moneda', p.currency],
      [
        'Concepto',
        rentals
          .map((id) => {
            const m = modelOf(get(s.rentals, id).model)
            return 'Alquiler ' + m.name + ' · ' + m.volts + ' V'
          })
          .join(', '),
      ],
      ['Medio de pago', p.method],
      ['Referencia de operación', p.ref],
      ['Registrado por', p.actor + ' · ' + date(p.recorded)],
    ],
    lines: p.alloc.map((a) => [
      get(rows, a.due).invoice + ' · Cuota ' + get(rows, a.due).n,
      money(a.amount, p.currency),
    ]),
  })
  event(
    s,
    p.customer,
    p.id,
    'Abono confirmado · ' + money(p.amount, p.currency) + ' · ' + p.ref,
    on,
  )
}
export function reverse(s: State, p: Payment, reason: string) {
  requireThat(
    p.status === 'Confirmado' && reason.trim(),
    'Indique el motivo de la reversión de un pago confirmado.',
  )
  p.status = 'Revertido'
  p.reason = reason
  event(s, p.customer, p.id, 'Reversión · ' + reason)
}
export function promise(s: State, id: string, amount: number, on: string) {
  day(on)
  positive(amount)
  const d = get(ledger(s), id)
  requireThat(
    on >= CUT && amount <= d.balance,
    'Revise el monto y la fecha del compromiso.',
  )
  s.promises.push({
    id: uid(s, 'PRO'),
    customer: d.customer,
    invoice: d.invoice,
    due: id,
    amount,
    on,
    created: CUT,
    actor: s.actor,
  })
  event(
    s,
    d.customer,
    d.invoice,
    'Compromiso de pago · ' + money(amount, d.currency),
    CUT,
    on,
  )
}
export function cancelPromise(s: State, id: string, reason: string) {
  const item = get(s.promises, id)
  const note = reason.trim()
  requireThat(
    promiseState(s, item) === 'Pendiente' && note,
    'Indique el motivo de cancelación de un compromiso pendiente.',
  )
  item.cancellation = { on: CUT, actor: s.actor, reason: note }
  event(
    s,
    item.customer,
    item.invoice,
    'Compromiso ' + id + ' cancelado · ' + note,
    CUT,
    '',
    s.actor,
    item.due,
  )
}
export function finishService(s: State, v: Service, note: string) {
  requireThat(
    !v.cancelReason && v.on <= CUT && !v.done && note.trim(),
    'Revise la fecha y el informe del servicio.',
  )
  requireThat(
    v.kind !== 'Entrega' && v.kind !== 'Recojo',
    'Registre esta operación desde el contrato.',
  )
  v.done = CUT
  v.note = note
  event(s, v.customer, v.id, 'Servicio completado · ' + note)
  document(s, {
    customer: v.customer,
    kind: 'Informe técnico',
    on: CUT,
    rental: v.rental,
    service: v.id,
    fields: [
      ['Unidad', v.unit],
      ['Servicio', v.kind],
      ['Responsable', v.agent],
    ],
    lines: [['Resultado', note]],
  })
}
