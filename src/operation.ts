import { dueCaption, paymentDatesAt, promiseDelay } from './history'
import {
  CUT,
  date,
  days,
  get,
  modelOf,
  money,
  promiseState,
  quoteState,
  rentalState,
  serviceState,
} from './domain'
import type { Doc, Ledger, Quote, Rental, State } from './domain'
import { viewMoney, viewTotals } from './money-view'

export function operation(s: State, ledger: Ledger, r?: Rental, q?: Quote) {
  const offer = q || s.quotes.find((x) => x.id === r?.quote)
  const invoices = r ? s.invoices.filter((i) => i.rental === r.id) : []
  const ids = new Set(invoices.map((i) => i.id))
  const dues = new Set(
    s.dues.filter((d) => ids.has(d.invoice)).map((d) => d.id),
  )
  const payments = s.payments.filter((p) =>
    p.alloc.some((a) => dues.has(a.due)),
  )
  const services = r ? s.services.filter((v) => v.rental === r.id) : []
  const docs = s.docs.filter(
    (d) =>
      d.quote === offer?.id ||
      d.rental === r?.id ||
      d.invoices.some((i) => ids.has(i)) ||
      payments.some((p) => p.id === d.payment) ||
      services.some((v) => v.id === d.service),
  )
  const rows = ledger.filter((d) => ids.has(d.invoice))
  const sum = viewTotals(rows, s)
  const financial = !sum.amount
    ? 'Sin facturar'
    : sum.late
      ? 'Vencido'
      : sum.balance
        ? 'Por vencer'
        : 'Pagado'
  const item = r || offer!
  const model = modelOf(item.model)
  const equipment = /\d\s?V$/.test(model.name)
    ? model.name
    : model.name + ' · ' + model.volts + ' V'
  const search = [
    item.id,
    offer?.id,
    equipment,
    ...(r?.assigned || []),
    ...ids,
    ...payments.flatMap((p) => [p.id, p.ref]),
    ...docs.map((d) => d.id),
  ]
    .join(' ')
    .toLowerCase()
  return {
    r,
    offer,
    docs,
    rows,
    sum,
    financial,
    payments,
    services,
    invoices,
    dues,
    equipment,
    search,
    id: item.id,
    on: r?.start || offer!.issued,
    status: r ? rentalState(r) : quoteState(offer!),
  }
}
export type Operation = ReturnType<typeof operation>
export interface Stage {
  on: string
  title: string
  detail: string
  status?: string
  amount?: string
  docs?: Doc[]
  invoice?: string
  payment?: string
  tone?: 'cash' | 'warn' | 'truck'
}
export function stages(s: State, op: Operation) {
  const { r, offer, docs, rows, payments, services, invoices, dues } = op
  const list: Stage[] = []
  const used = new Set<string>()
  function add(stage: Stage) {
    stage.docs?.forEach((d) => used.add(d.id))
    list.push(stage)
  }
  if (offer) {
    const history = s.events.filter(
      (e) =>
        e.entity === offer.id &&
        /^Cotización (enviada|aceptada|aprobada|rechazada)/i.test(e.note),
    )
    add({
      on:
        history.find((e) => /aprobada|aceptada/i.test(e.note))?.on ||
        offer.issued,
      title: offer.status === 'Aceptada' ? 'Cotización aprobada' : 'Cotización',
      status: quoteState(offer),
      detail:
        offer.id +
        ' · ' +
        op.equipment +
        ' · Vigencia hasta ' +
        date(offer.until),
      amount: viewMoney(s, offer.amount, offer.currency),
      docs: docs.filter((d) => d.quote === offer.id),
    })
  }
  if (!r) return list.sort((a, b) => a.on.localeCompare(b.on))
  const fmt = (n: number) => viewMoney(s, n, r.currency)
  const events = s.events.filter((e) => e.entity === r.id)
  const contract = docs.filter((d) => d.kind === 'Contrato de alquiler')
  const signed =
    events.find(
      (e) =>
        e.note.startsWith('Contrato confirmado') ||
        e.note.startsWith('Contrato creado'),
    )?.on || contract[0]?.on
  if (signed)
    add({
      on: signed,
      title: 'Contrato de alquiler',
      detail: r.terms,
      amount: fmt(r.amount),
      docs: contract,
    })
  for (const e of events.filter((e) =>
    /^(Reserva confirmada|Contrato cancelado|Recojo coordinado)/.test(e.note),
  ))
    add({
      on: e.on,
      title: e.note.split(' · ')[0],
      detail: e.note.split(' · ').slice(1).join(' · ') || r.id,
    })
  if (r.delivered)
    add({
      on: r.delivered,
      title: 'Entrega del equipo',
      detail: r.assigned.join(', ') + ' · ' + r.place,
      docs: docs.filter((d) => d.kind === 'Acta de entrega'),
      tone: 'truck',
    })
  else if (!r.cancelReason && r.assigned.length)
    add({
      on: r.start,
      title: 'Entrega prevista',
      detail: r.assigned.join(', ') + ' · ' + r.place,
      status: r.start > CUT ? 'Programado' : 'Pendiente',
      tone: 'truck',
    })
  for (const d of docs.filter((d) => d.kind === 'Adenda de renovación'))
    add({
      on: d.on,
      title: 'Renovación del alquiler',
      detail: d.fields.find(([key]) => key === 'Periodo previsto')?.[1] || r.id,
      docs: [d],
    })
  const paid = paymentDatesAt(s, CUT)
  for (const i of invoices) {
    const schedule = rows.filter((row) => row.invoice === i.id)
    const t = viewTotals(schedule, s)
    add({
      on: i.issued,
      title:
        i.docState === 'Borrador' ? 'Borrador de factura' : 'Factura emitida',
      invoice: i.id,
      status: schedule.length
        ? t.late
          ? 'Vencida'
          : !t.balance
            ? 'Pagada'
            : t.collected
              ? 'Parcial'
              : 'Por vencer'
        : i.docState,
      detail: [
        i.id + ' · Periodo ' + date(i.from) + ' — ' + date(i.to),
        ...(schedule.length
          ? [
              'Pagado ' +
                money(t.collected, s.currency) +
                ' · Saldo ' +
                money(t.balance, s.currency),
            ]
          : []),
        ...schedule.map(
          (d) =>
            'Cuota ' +
            d.n +
            ' · ' +
            dueCaption(d, CUT, paid) +
            ' · Pagado ' +
            fmt(d.collected) +
            ' de ' +
            fmt(d.amount) +
            ' · Saldo ' +
            fmt(d.balance),
        ),
      ].join('\n'),
      amount: fmt(i.amount),
      docs: docs.filter((d) => d.invoices.includes(i.id) && !d.payment),
    })
  }
  for (const p of payments) {
    const alloc = p.alloc.filter((a) => dues.has(a.due))
    const part = alloc.reduce((sum, a) => sum + a.amount, 0)
    const info = alloc.map((a) => {
      const due = get(s.dues, a.due)
      const late = days(due.due, p.on)
      return (
        due.invoice +
        ' · Cuota ' +
        due.n +
        ' · ' +
        fmt(a.amount) +
        (late > 0 ? ' · ' + late + ' días de retraso' : '')
      )
    })
    const type =
      p.status === 'Pendiente'
        ? 'Pago por verificar'
        : p.on === r.delivered
          ? 'Abono inicial'
          : alloc.some((a) => a.amount < get(s.dues, a.due).amount)
            ? 'Abono parcial'
            : 'Pago recibido'
    add({
      on: p.on,
      title: type,
      status: p.status,
      detail: [p.ref, p.method, ...info, p.note].filter(Boolean).join(' · '),
      amount: fmt(part),
      docs: docs.filter((d) => d.payment === p.id),
      payment: p.id,
      tone: 'cash',
    })
    for (const e of s.events.filter((e) => e.entity === p.id)) {
      if (e.note.startsWith('Reversión'))
        add({
          on: e.on,
          title: 'Reversión del pago',
          detail: p.ref + ' · ' + p.reason,
          amount: fmt(-part),
          tone: 'warn',
        })
      if (e.note.startsWith('Abono confirmado') && e.on !== p.on)
        add({
          on: e.on,
          title: 'Pago confirmado',
          detail: p.ref + ' · ' + e.actor,
          tone: 'cash',
        })
    }
  }
  for (const p of s.promises.filter((p) => dues.has(p.due))) {
    const status = promiseState(s, p)
    add({
      on: p.created,
      title: 'Compromiso de pago',
      detail:
        p.invoice +
        ' · Cuota ' +
        get(s.dues, p.due).n +
        ' · Fecha acordada ' +
        date(p.on) +
        (status === 'Incumplido' ? promiseDelay(p.on) : '') +
        ' · Vencimiento original ' +
        date(get(s.dues, p.due).due),
      amount: fmt(p.amount),
      status,
      tone: status === 'Incumplido' ? 'warn' : undefined,
    })
    if (p.cancellation)
      add({
        on: p.cancellation.on,
        title: 'Compromiso cancelado',
        detail: p.cancellation.reason,
      })
  }
  for (const e of s.events.filter(
    (e) => e.entity === r.id || invoices.some((i) => i.id === e.entity),
  )) {
    if (e.next)
      add({
        on: e.on,
        title: 'Gestión de cobranza',
        detail: e.note + ' · Seguimiento ' + date(e.next),
      })
    if (e.note.startsWith('Factura anulada'))
      add({
        on: e.on,
        title: 'Factura anulada',
        detail: e.entity + ' · ' + e.note,
        tone: 'warn',
      })
  }
  for (const v of services.filter(
    (v) => !['Entrega', 'Recojo'].includes(v.kind),
  ))
    add({
      on: v.done || v.started || v.on,
      title: v.kind,
      status: serviceState(v),
      detail: v.unit + ' · ' + v.note,
      docs: docs.filter((d) => d.service === v.id),
      tone: 'truck',
    })
  if (r.returned)
    add({
      on: r.returned,
      title: 'Devolución del equipo',
      detail: r.assigned.join(', '),
      docs: docs.filter((d) => d.kind === 'Acta de recojo'),
      tone: 'truck',
    })
  else if (r.delivered && !r.cancelReason)
    add({
      on: r.pickup || r.end,
      title: 'Devolución del equipo',
      status: (r.pickup || r.end) > CUT ? 'Programado' : 'Pendiente',
      detail: 'Pendiente de devolución o renovación',
      tone: 'truck',
    })
  for (const d of docs.filter((d) => !used.has(d.id)))
    add({
      on: d.on,
      title: d.file ? 'Archivo adjunto' : d.kind,
      detail: d.title,
      docs: [d],
    })
  return list.sort((a, b) => a.on.localeCompare(b.on))
}
