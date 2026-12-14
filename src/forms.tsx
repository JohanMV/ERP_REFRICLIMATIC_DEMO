import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Paperclip } from 'lucide-react'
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
  models,
  money,
  pad,
  positive,
  promiseState,
  quoteState,
  requireThat,
  shift,
  uid,
} from './domain'
import type { Currency, Quote, State } from './domain'
import {
  cancelPromise,
  changeInvoice,
  confirmPay,
  createPay,
  deliver,
  finishService,
  issue,
  makeRental,
  promise,
  quoteDoc,
  renew,
  reserve,
  returnRental,
  reverse,
} from './commands'
import { attach, clearFiles, putFile, removeFile } from './storage'
import { seed } from './seed'
import { Field, Modal, useERP } from './ui'
import type { Action } from './ui'
import { viewMoney } from './money-view'
const labels: Partial<Record<Action['kind'], string>> = {
  invoiceStatus: 'Actualizar factura',
  pickup: 'Coordinar recojo',
  cancelRental: 'Cancelar contrato',
  serviceStatus: 'Actualizar orden',
  customer: 'Ficha del cliente',
  quote: 'Nueva cotización',
  quoteStatus: 'Actualizar cotización',
  contract: 'Crear contrato',
  reserve: 'Reservar equipos',
  deliver: 'Registrar entrega',
  renew: 'Renovar contrato',
  return: 'Registrar devolución',
  invoice: 'Emitir factura',
  pay: 'Registrar abono',
  confirm: 'Confirmar pago',
  reverse: 'Revertir pago',
  promise: 'Crear compromiso',
  cancelPromise: 'Cancelar compromiso',
  activity: 'Registrar gestión',
  service: 'Nuevo servicio',
  finish: 'Completar servicio',
  attach: 'Adjuntar PDF',
  reset: 'Restablecer datos',
}
export function FormDialog({ a, close }: { a: Action; close: () => void }) {
  const { s, change, notify } = useERP(),
    nav = useNavigate(),
    k = a.kind
  const r = s.rentals.find((r) => r.id === (a.rental || a.id)),
    editing =
      k === 'customer' ? s.customers.find((c) => c.id === a.id) : undefined
  const availableDues = ledger(s)
  const billed = r
    ? s.invoices.filter(
        (i) =>
          i.rental === r.id &&
          i.docState !== 'Anulada' &&
          i.concept === 'Alquiler',
      )
    : []
  const remaining = r
    ? Math.max(0, r.amount - billed.reduce((a, i) => a + i.amount, 0))
    : 0
  const [f, F] = useState<Record<string, string>>(() => ({
    customer:
      a.customer ||
      (k === 'pay' || k === 'promise' ? 'CLI-013' : s.customers[0].id),
    name: editing?.name || '',
    sector: editing?.sector || 'Industrial',
    place:
      editing?.place ||
      r?.place ||
      s.customers.find((c) => c.id === a.customer)?.place ||
      'Lima',
    contact: editing?.contacts[0]?.name || '',
    email: editing?.contacts[0]?.email || '',
    tax: editing?.tax || 'DEMO-RUC-' + pad(s.customers.length + 1),
    currency:
      (a.invoice
        ? s.invoices.find((i) => i.id === a.invoice)?.currency
        : r?.currency) ||
      (k === 'pay' || k === 'promise'
        ? availableDues.find(
            (d) => d.customer === (a.customer || 'CLI-013') && d.balance > 0,
          )?.currency
        : undefined) ||
      'PEN',
    model: models[1].id,
    quantity: '1',
    cycles: '1',
    price: '4500',
    discount: '0',
    extras: '0',
    taxRate: '0',
    valid: shift(CUT, s.validity),
    terms: 'Alquiler de equipo. Instalación eléctrica y mecánica excluidas.',
    quote:
      a.id && s.quotes.some((q) => q.id === a.id)
        ? a.id
        : s.quotes.find(
            (q) =>
              q.status === 'Aceptada' &&
              !s.rentals.some((r) => r.quote === q.id),
          )?.id || '',
    start: s.quotes.find((q) => q.id === a.id)?.plannedFrom || CUT,
    end:
      s.quotes.find((q) => q.id === a.id)?.plannedTo ||
      shift(CUT, s.cycle * (s.quotes.find((q) => q.id === a.id)?.cycles || 1)),
    on: CUT,
    amount:
      k === 'invoice' && r
        ? String(remaining / 100)
        : k === 'renew' && r
          ? String(Math.round(r.amount / r.cycles) / 100)
          : '',
    method: 'Transferencia bancaria',
    reference: '',
    note: '',
    promise: '',
    due: a.id && s.dues.some((d) => d.id === a.id) ? a.id : '',
    promised: shift(CUT, 3),
    invoiceMode: 'Emitida',
    priority: 'Normal',
    serviceMode: 'En curso',
    adjust: 'No',
    quoteState: 'Enviada',
    until: r ? shift(r.end, s.cycle) : shift(CUT, s.cycle),
    unit: r?.assigned[0] || s.units[0].id,
    kind: 'Inspección',
    agent: 'Operaciones',
    blocks: 'No',
    condition: 'Apto',
    mode: 'Confirmado',
    next: shift(CUT, 1),
    concept: 'Alquiler',
    periodFrom:
      billed
        .map((i) => i.to)
        .sort()
        .at(-1) ||
      r?.start ||
      CUT,
    periodTo: r?.end || shift(CUT, s.cycle),
    schedule: '1',
    action: 'Llamada',
    invoice: a.invoice || '',
    contractMode: 'Desde cotización',
    serviceRental: a.rental || '',
  }))
  const [ids, I] = useState<string[]>([]),
    [preview, P] = useState(false),
    [error, E] = useState(''),
    [busy, B] = useState(false),
    [file, SF] = useState<File | null>(null),
    [manual, Man] = useState(!!(a.id && s.dues.some((d) => d.id === a.id))),
    [selected, Select] = useState<string[]>(
      a.id && s.dues.some((d) => d.id === a.id) ? [a.id] : [],
    ),
    [plan, Plan] = useState([
      { due: CUT, amount: r ? String(remaining / 100) : '' },
    ])
  const set = (key: string, value: string) => {
    F((o) => ({
      ...o,
      [key]: value,
      ...(key === 'quote'
        ? (() => {
            const offer = s.quotes.find((q) => q.id === value)
            const start = offer?.plannedFrom || CUT
            return {
              start,
              end:
                offer?.plannedTo ||
                shift(start, s.cycle * (offer?.cycles || 1)),
            }
          })()
        : {}),
      ...(key === 'customer' || key === 'currency'
        ? { due: '', invoice: '', promise: '', contactEmail: '' }
        : {}),
    }))
    E('')
    P(false)
    if (key === 'customer' || key === 'currency' || key === 'invoice') {
      Select([])
      Man(false)
    }
  }
  const input = (
    key: string,
    label: string,
    type = 'text',
    required = true,
    attrs: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <Field label={label}>
      <input
        type={type}
        value={f[key] || ''}
        onChange={(e) => set(key, e.target.value)}
        required={required}
        {...attrs}
      />
    </Field>
  )
  const choose = (
    key: string,
    label: string,
    opts: (string | [string, string])[],
  ) => (
    <Field label={label}>
      <select
        disabled={
          Boolean(
            (k === 'pay' || k === 'promise' || k === 'quote') &&
            a.customer &&
            key === 'customer',
          ) ||
          Boolean(
            (k === 'pay' || k === 'promise') &&
            (a.invoice || a.rental) &&
            key === 'currency',
          )
        }
        value={f[key]}
        onChange={(e) => set(key, e.target.value)}
      >
        {opts.map((x) => {
          const [v, l] = typeof x === 'string' ? [x, x] : x
          return (
            <option key={v} value={v}>
              {l}
            </option>
          )
        })}
      </select>
    </Field>
  )
  const customerSelect = choose(
    'customer',
    'Cliente',
    s.customers.map((c) => [c.id, c.name]),
  )
  const currencySelect = choose('currency', 'Moneda original de la operación', [
    'USD',
    'PEN',
  ])
  const amountInput = input('amount', 'Importe', 'number', true, {
    step: '.01',
    min: '.01',
  })
  const notes = (label = 'Observaciones', req = false) => (
    <Field label={label}>
      <textarea
        required={req}
        value={f.note}
        onChange={(e) => set('note', e.target.value)}
      />
    </Field>
  )
  const fileField = (
    <Field label="Adjuntar PDF de prueba (máximo 5 MB)">
      <input
        type="file"
        accept=".pdf,application/pdf"
        required={k === 'attach'}
        onChange={(e) => SF(e.target.files?.[0] || null)}
      />
    </Field>
  )
  const cur = f.currency as Currency,
    amount = Math.round(Number(f.amount) * 100),
    dues = availableDues.filter(
      (d) =>
        d.customer === f.customer &&
        d.currency === cur &&
        d.balance > 0 &&
        (!a.rental || d.rental === a.rental) &&
        (!f.invoice || d.invoice === f.invoice),
    ),
    due = f.due || dues[0]?.id || '',
    targets = manual ? selected : dues.map((d) => d.id)
  const qty = Number(f.quantity),
    cycles = Number(f.cycles),
    price = Math.round(Number(f.price) * 100),
    extras = Math.round(Number(f.extras) * 100),
    discount = Math.round(Number(f.discount) * 100),
    sub = qty * cycles * price + extras - discount,
    tax = Math.round((sub * Number(f.taxRate)) / 100),
    offered = sub + tax
  const serviceUnit = s.units.find((u) => u.id === f.unit)!,
    forUnit = s.rentals.filter(
      (r) => r.assigned.includes(f.unit) && !r.returned,
    )
  const createQuote = (d: State, status: Quote['status']) => {
    positive(offered)
    requireThat(
      Number.isInteger(qty) &&
        qty > 0 &&
        Number.isInteger(cycles) &&
        cycles > 0 &&
        discount >= 0 &&
        extras >= 0 &&
        sub > 0 &&
        Number(f.taxRate) >= 0,
      'Revise cantidades, cargos y descuentos.',
    )
    day(f.valid)
    day(f.start)
    day(f.end)
    requireThat(
      f.valid >= CUT && f.start >= CUT && f.start < f.end,
      'Revise la vigencia y el intervalo previsto.',
    )
    const q: Quote = {
      id: uid(d, 'COT'),
      customer: f.customer,
      contactEmail:
        f.contactEmail || get(d.customers, f.customer).contacts[0]?.email,
      plannedFrom: f.start,
      plannedTo: f.end,
      model: f.model,
      units: qty,
      cycles,
      price,
      extras,
      discount,
      tax,
      amount: offered,
      currency: cur,
      issued: CUT,
      until: f.valid,
      status,
      terms: f.terms,
      place: f.place,
    }
    d.quotes.push(q)
    quoteDoc(d, q)
    event(d, q.customer, q.id, 'Cotización ' + status.toLowerCase())
    return q
  }
  const quoteFields = (
    <>
      {customerSelect}
      {choose('contactEmail', 'Contacto comercial', [
        ['', 'Contacto principal'],
        ...get(s.customers, f.customer).contacts.map(
          (c) => [c.email, c.name + ' · ' + c.role] as [string, string],
        ),
      ])}
      {choose(
        'model',
        'Modelo y requerimiento técnico',
        models.map((m) => [m.id, m.name + ' · ' + m.volts + ' V']),
      )}
      {currencySelect}
      {input('quantity', 'Unidades', 'number', true, { min: 1, max: 18 })}
      {input('cycles', 'Periodos de alquiler', 'number', true, { min: 1 })}
      {input(
        'price',
        'Tarifa por unidad y periodo de alquiler',
        'number',
        true,
        {
          min: '.01',
          step: '.01',
        },
      )}
      {input('discount', 'Descuento', 'number', true, { min: 0, step: '.01' })}
      {input('extras', 'Cargos adicionales', 'number', true, {
        min: 0,
        step: '.01',
      })}
      {input('taxRate', 'Impuesto ilustrativo (%)', 'number', true, {
        min: 0,
        max: 100,
        step: '.01',
      })}
      {input('valid', 'Vigente hasta', 'date')}
      {k === 'quote' &&
        input('start', 'Inicio previsto', 'date', true, { min: CUT })}
      {k === 'quote' && input('end', 'Fin previsto exclusivo', 'date')}
      {input('place', 'Lugar de servicio')}
      {input('terms', 'Condiciones')}
      <div className="form-info">
        Disponibilidad referencial en el intervalo ·{' '}
        {s.units.filter((u) => available(s, u, f.model, f.start, f.end)).length}{' '}
        unidades. Subtotal {money(sub, cur)} · Total {money(offered, cur)}
        {cur !== s.currency && Number.isSafeInteger(offered) && (
          <small>Equivalente referencial · {viewMoney(s, offered, cur)}</small>
        )}
      </div>
    </>
  )
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    E('')
    B(true)
    let key = '',
      go = ''
    try {
      if (k === 'pay' && !preview) {
        day(f.on)
        requireThat(f.on <= CUT, 'El abono no puede ser futuro.')
        allocate(s, f.customer, cur, amount, targets, f.on)
        requireThat(
          f.reference.trim() &&
            !s.payments.some(
              (p) => p.ref.toUpperCase() === f.reference.trim().toUpperCase(),
            ),
          'Ingrese una referencia única.',
        )
        P(true)
        return
      }
      if (file) key = await putFile(file, s)
      if (k === 'reset') {
        change((d) => Object.assign(d, seed()))
        await clearFiles()
        go = '/dashboard'
      } else
        change((d) => {
          const rent = () => get(d.rentals, a.rental || a.id || ''),
            payment = () => get(d.payments, a.payment || a.id || '')
          let paymentId = a.payment || ''
          let invoices = a.invoice ? [a.invoice] : [],
            rentalId = a.rental || '',
            cid = f.customer
          switch (k) {
            case 'customer': {
              requireThat(
                f.name.trim() &&
                  f.contact.trim() &&
                  !d.customers.some(
                    (c) =>
                      c.id !== editing?.id &&
                      (c.tax === f.tax ||
                        c.name.toLowerCase() === f.name.trim().toLowerCase()),
                  ),
                'Indique una razón social e identificador únicos.',
              )
              const c = {
                id: editing?.id || 'CLI-' + pad(d.customers.length + 1),
                name: f.name.trim(),
                tax: f.tax,
                sector: f.sector,
                place: f.place,
                since: editing?.since || CUT,
                contacts: [
                  { name: f.contact, role: 'Comercial', email: f.email },
                  ...(editing?.contacts.slice(1) || []),
                ],
              }
              if (editing) Object.assign(get(d.customers, editing.id), c)
              else d.customers.push(c)
              event(d, c.id, c.id, 'Ficha de cliente actualizada')
              go = '/clientes/' + c.id
              break
            }
            case 'quote': {
              const q = createQuote(d, f.quoteState as Quote['status'])
              go = '/cotizaciones/' + q.id
              break
            }
            case 'quoteStatus': {
              const q = get(d.quotes, a.id!)
              if (quoteState(q) === 'Vencida') {
                q.until = shift(CUT, d.validity)
                q.status = 'Enviada'
                quoteDoc(d, q)
              } else
                q.status =
                  q.status === 'Borrador'
                    ? 'Enviada'
                    : f.mode === 'Rechazada'
                      ? 'Rechazada'
                      : 'Aceptada'
              event(
                d,
                q.customer,
                q.id,
                'Cotización ' + q.status + ' · vigencia ' + date(q.until),
              )
              break
            }
            case 'contract': {
              const q =
                f.contractMode === 'Directo'
                  ? createQuote(d, 'Aceptada')
                  : get(d.quotes, f.quote)
              const rr = makeRental(d, q, f.start, f.end)
              go = '/alquileres/' + rr.id
              break
            }
            case 'reserve':
              reserve(d, rent(), ids)
              break
            case 'deliver':
              deliver(d, rent(), f.on, f.adjust === 'Sí')
              break
            case 'pickup': {
              const rr = rent()
              day(f.promised)
              requireThat(
                rr.delivered && !rr.returned && f.promised >= CUT,
                'Revise la fecha de recojo del alquiler activo.',
              )
              rr.pickup = f.promised
              event(
                d,
                rr.customer,
                rr.id,
                'Recojo coordinado · ' + date(f.promised),
                CUT,
                f.promised,
              )
              break
            }
            case 'cancelRental': {
              const rr = rent()
              requireThat(
                !rr.delivered && !rr.cancelReason && f.note.trim(),
                'Solo se cancelan contratos sin entrega, indicando el motivo.',
              )
              rr.cancelReason = f.note
              d.services
                .filter((v) => v.rental === rr.id && !v.done)
                .forEach((v) => {
                  v.cancelReason = f.note
                })
              event(d, rr.customer, rr.id, 'Contrato cancelado · ' + f.note)
              break
            }
            case 'invoiceStatus': {
              const inv = get(d.invoices, a.id!)
              changeInvoice(
                d,
                inv,
                inv.docState === 'Borrador' ? undefined : f.note,
              )
              break
            }
            case 'serviceStatus': {
              const v = get(d.services, a.id!)
              requireThat(
                !v.done && !v.cancelReason,
                'La orden ya está cerrada.',
              )
              if (f.serviceMode === 'Cancelado') {
                requireThat(f.note.trim(), 'Indique el motivo de cancelación.')
                v.cancelReason = f.note
              } else {
                requireThat(
                  v.on <= CUT && !v.started,
                  'La orden debe estar programada y haber llegado a su fecha.',
                )
                v.started = CUT
              }
              event(
                d,
                v.customer,
                v.id,
                'Orden ' + f.serviceMode + ' · ' + f.note,
              )
              break
            }
            case 'renew':
              renew(d, rent(), f.until, amount)
              break
            case 'return':
              returnRental(
                d,
                rent(),
                f.note,
                f.condition === 'Requiere mantenimiento',
              )
              break
            case 'invoice': {
              const inv = issue(
                d,
                rent(),
                f.periodFrom,
                f.periodTo,
                amount,
                plan.map((p) => ({
                  due: p.due,
                  amount: Math.round(Number(p.amount) * 100),
                })),
                CUT,
                uid(d, 'FAC'),
                f.concept,
                f.invoiceMode === 'Borrador',
              )
              go = '/facturas/' + inv.id
              break
            }
            case 'pay': {
              const p = createPay(d, {
                customer: f.customer,
                currency: cur,
                amount,
                on: f.on,
                method: f.method,
                ref: f.reference,
                note: f.note,
                promise: f.promise,
                ids: targets,
                pending: f.mode === 'Pendiente',
              })
              paymentId = p.id
              invoices = [
                ...new Set(p.alloc.map((a) => get(d.dues, a.due).invoice)),
              ]
              rentalId = get(d.invoices, invoices[0]).rental
              go = '/pagos/' + p.id
              break
            }
            case 'confirm':
              confirmPay(d, payment())
              break
            case 'reverse':
              reverse(d, payment(), f.note)
              break
            case 'promise':
              promise(d, due, amount, f.promised)
              break
            case 'cancelPromise':
              cancelPromise(d, a.id!, f.note)
              break
            case 'activity':
              day(f.next)
              requireThat(
                f.next >= CUT && f.note.trim(),
                'Registre el resultado y la próxima acción.',
              )
              event(
                d,
                f.customer,
                a.invoice || a.rental || a.customer || f.customer,
                f.action + ' · ' + f.note,
                CUT,
                f.next,
                d.actor,
                a.dueId,
              )
              break
            case 'service': {
              day(f.on)
              day(f.end)
              requireThat(
                f.on < f.end && f.agent.trim(),
                'Revise el periodo y el responsable.',
              )
              if (f.blocks === 'Sí')
                requireThat(
                  available(d, serviceUnit, serviceUnit.model, f.on, f.end),
                  'El bloqueo se superpone con un alquiler o servicio.',
                )
              const rr =
                forUnit.find((r) => r.id === f.serviceRental) || forUnit[0]
              const v = {
                id: uid(d, 'SER'),
                customer: rr?.customer || '',
                rental: rr?.id || '',
                unit: f.unit,
                kind: f.kind,
                on: f.on,
                end: f.end,
                done: '',
                agent: f.agent,
                priority:
                  f.priority === 'Alta'
                    ? ('Alta' as const)
                    : ('Normal' as const),
                block: f.blocks === 'Sí',
                note: f.note,
              }
              d.services.push(v)
              event(d, v.customer, v.id, 'Servicio programado · ' + v.kind)
              go = '/servicios/' + v.id
              break
            }
            case 'finish':
              finishService(d, get(d.services, a.id!), f.note)
              break
            case 'attach':
              requireThat(file, 'Seleccione el archivo a adjuntar.')
              break
          }
          if (key && file) {
            if (a.service) cid = get(d.services, a.service).customer
            if (paymentId) {
              const p = get(d.payments, paymentId)
              cid = p.customer
              invoices = [
                ...new Set(p.alloc.map((x) => get(d.dues, x.due).invoice)),
              ]
              rentalId = get(d.invoices, invoices[0]).rental
            }
            attach(d, key, file, {
              customer: cid,
              invoices,
              rental: rentalId,
              payment: paymentId,
              service: a.service || '',
              quote: d.quotes.some((q) => q.id === a.id) ? a.id! : '',
            })
          }
        })
      notify(
        k === 'reset'
          ? 'Datos iniciales restablecidos.'
          : 'Operación guardada.',
      )
      close()
      if (go && !a.stay) nav(go)
    } catch (err) {
      if (key) await removeFile(key).catch(() => undefined)
      E(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la operación.',
      )
    } finally {
      B(false)
    }
  }
  const quote = s.quotes.find((q) => q.id === a.id)
  return (
    <Modal title={labels[k] || 'Operación'} close={close}>
      <form onSubmit={submit}>
        <div className="dialog-body">
          <div className="form-grid">
            {k === 'customer' && (
              <>
                {input('name', 'Razón social')}
                {input('tax', 'Identificador demo')}
                {input('sector', 'Sector')}
                {input('place', 'Ubicación')}
                {input('contact', 'Contacto principal')}
                {input('email', 'Correo de contacto', 'email')}
              </>
            )}
            {k === 'quote' && (
              <>
                {quoteFields}
                {choose('quoteState', 'Estado inicial', [
                  'Enviada',
                  'Borrador',
                ])}
              </>
            )}
            {k === 'quoteStatus' && (
              <>
                {quote?.status === 'Enviada' &&
                quoteState(quote) !== 'Vencida' ? (
                  choose('mode', 'Decisión', [
                    ['Confirmado', 'Aceptar oferta'],
                    'Rechazada',
                  ])
                ) : (
                  <p>
                    {quote?.status === 'Borrador'
                      ? 'Enviar la cotización simulada.'
                      : 'Renovar la vigencia de la oferta vencida.'}
                  </p>
                )}
              </>
            )}
            {k === 'contract' && (
              <>
                {!a.id &&
                  choose('contractMode', 'Origen', [
                    'Desde cotización',
                    'Directo',
                  ])}
                {f.contractMode === 'Directo'
                  ? quoteFields
                  : choose(
                      'quote',
                      'Cotización aceptada',
                      s.quotes
                        .filter(
                          (q) =>
                            q.status === 'Aceptada' &&
                            !s.rentals.some((r) => r.quote === q.id),
                        )
                        .map((q) => [
                          q.id,
                          q.id + ' · ' + get(s.customers, q.customer).name,
                        ]),
                    )}
                {input('start', 'Inicio de reserva', 'date')}
                {input('end', 'Fin exclusivo', 'date')}
              </>
            )}
            {k === 'reserve' && r && (
              <>
                <p className="full">
                  {modelOf(r.model).name} · Se requieren {r.units} unidad(es)
                  para {date(r.start)} — {date(r.end)}.
                </p>
                {s.units
                  .filter((u) => u.model === r.model)
                  .map((u) => (
                    <label className="check" key={u.id}>
                      <input
                        type="checkbox"
                        checked={ids.includes(u.id)}
                        onChange={(e) =>
                          I(
                            e.target.checked
                              ? [...ids, u.id]
                              : ids.filter((id) => id !== u.id),
                          )
                        }
                      />
                      {u.id} ·{' '}
                      {available(s, u, r.model, r.start, r.end)
                        ? 'Disponible'
                        : 'En conflicto'}
                    </label>
                  ))}
              </>
            )}
            {k === 'cancelRental' && notes('Motivo de cancelación', true)}
            {k === 'pickup' &&
              input('promised', 'Fecha de recojo', 'date', true, { min: CUT })}
            {k === 'serviceStatus' && (
              <>
                {choose('serviceMode', 'Cambio de estado', [
                  'En curso',
                  'Cancelado',
                ])}
                {notes('Motivo u observación', f.serviceMode === 'Cancelado')}
              </>
            )}
            {k === 'invoiceStatus' &&
              (s.invoices.find((i) => i.id === a.id)?.docState ===
              'Borrador' ? (
                <p>Confirmar emisión del borrador.</p>
              ) : (
                notes('Motivo de anulación', true)
              ))}
            {k === 'deliver' && r && (
              <>
                {input('on', 'Fecha efectiva', 'date', true, {
                  min: r.start,
                  max: CUT,
                })}
                {f.on !== r.start &&
                  choose(
                    'adjust',
                    'Ajustar el periodo conservando la duración',
                    ['No', 'Sí'],
                  )}
                <p className="full">
                  Confirmar entrega de {r.assigned.join(', ')} en {r.place} con
                  fecha efectiva {date(f.on)}. Inicio previsto {date(r.start)}.
                </p>
              </>
            )}
            {k === 'renew' && (
              <>
                {input('until', 'Nuevo fin exclusivo', 'date')}
                {input('amount', 'Importe adicional acordado', 'number', true, {
                  min: 0,
                  step: '.01',
                })}
              </>
            )}
            {k === 'return' && (
              <>
                {choose('condition', 'Resultado de inspección', [
                  'Apto',
                  'Requiere mantenimiento',
                ])}
                {notes('Observaciones de inspección', true)}
              </>
            )}
            {k === 'invoice' && (
              <>
                {choose('invoiceMode', 'Estado documental', [
                  'Emitida',
                  'Borrador',
                ])}
                {input('concept', 'Concepto')}
                {amountInput}
                {input('periodFrom', 'Inicio del periodo', 'date')}
                {input('periodTo', 'Fin exclusivo', 'date')}
                <div className="full">
                  <h3>Cronograma de cuotas</h3>
                  {plan.map((p, i) => (
                    <div key={i} className="actions">
                      <Field label={'Vencimiento ' + (i + 1)}>
                        <input
                          required
                          type="date"
                          value={p.due}
                          onChange={(e) =>
                            Plan(
                              plan.map((v, j) =>
                                j === i ? { ...v, due: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </Field>
                      <Field label={'Monto cuota ' + (i + 1)}>
                        <input
                          required
                          type="number"
                          step=".01"
                          min=".01"
                          value={p.amount}
                          onChange={(e) =>
                            Plan(
                              plan.map((v, j) =>
                                j === i ? { ...v, amount: e.target.value } : v,
                              ),
                            )
                          }
                        />
                      </Field>
                      {plan.length > 1 && (
                        <button
                          type="button"
                          onClick={() => Plan(plan.filter((_, j) => i !== j))}
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      Plan([
                        ...plan,
                        { due: shift(CUT, 30 * plan.length), amount: '' },
                      ])
                    }
                  >
                    Añadir cuota
                  </button>
                </div>
              </>
            )}
            {(k === 'pay' || k === 'promise') &&
              (!preview ? (
                <>
                  {customerSelect}
                  {currencySelect}
                  {choose('invoice', 'Factura', [
                    ['', 'Todas las facturas'],
                    ...s.invoices
                      .filter(
                        (i) =>
                          i.customer === f.customer &&
                          i.currency === cur &&
                          (!a.rental || i.rental === a.rental),
                      )
                      .map((i) => [i.id, i.id] as [string, string]),
                  ])}
                  {amountInput}
                  {k === 'pay' ? (
                    <>
                      {input('on', 'Fecha efectiva', 'date', true, {
                        max: CUT,
                      })}
                      {choose('method', 'Medio de pago', [
                        'Transferencia bancaria',
                        'Depósito',
                        'Otro',
                      ])}
                      {input('reference', 'Referencia de operación')}
                      {choose('mode', 'Estado del pago', [
                        'Confirmado',
                        'Pendiente',
                      ])}
                      {choose('promise', 'Vincular compromiso', [
                        ['', 'Sin vincular'],
                        ...s.promises
                          .filter(
                            (p) =>
                              p.customer === f.customer &&
                              promiseState(s, p) === 'Pendiente',
                          )
                          .map(
                            (p) =>
                              [p.id, date(p.on) + ' · ' + p.id] as [
                                string,
                                string,
                              ],
                          ),
                      ])}
                      <div className="full">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={manual}
                            onChange={(e) => Man(e.target.checked)}
                          />
                          Seleccionar cuotas manualmente
                        </label>
                        <div className="allocation-list">
                          {dues.map((d) => (
                            <label className="check" key={d.id}>
                              {manual && (
                                <input
                                  type="checkbox"
                                  checked={selected.includes(d.id)}
                                  onChange={(e) =>
                                    Select(
                                      e.target.checked
                                        ? [...selected, d.id]
                                        : selected.filter((x) => x !== d.id),
                                    )
                                  }
                                />
                              )}
                              <span>
                                {d.invoice} · Cuota {d.n}
                                <small>
                                  Vence {date(d.due)} · {d.age} días de mora
                                </small>
                              </span>
                              <b>{money(d.balance, cur)}</b>
                            </label>
                          ))}
                        </div>
                      </div>
                      {notes()}
                      {fileField}
                    </>
                  ) : (
                    <>
                      {choose('due', 'Cuota', [
                        ['', 'Primera cuota pendiente'],
                        ...dues.map(
                          (d) =>
                            [
                              d.id,
                              d.invoice +
                                ' · Cuota ' +
                                d.n +
                                ' · ' +
                                money(d.balance, cur),
                            ] as [string, string],
                        ),
                      ])}
                      {input('promised', 'Fecha acordada', 'date', true, {
                        min: CUT,
                      })}
                      <p className="form-info">
                        El compromiso conserva el saldo y el vencimiento
                        original.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <div className="full confirm-preview">
                  <h3>Revisar imputación</h3>
                  <strong>{money(amount, cur)}</strong>
                  <p>
                    {get(s.customers, f.customer).name} · {date(f.on)} ·{' '}
                    {f.reference}
                  </p>
                  {allocate(s, f.customer, cur, amount, targets, f.on).map(
                    (x) => (
                      <div key={x.due}>
                        {x.due} <b>{money(x.amount, cur)}</b>
                      </div>
                    ),
                  )}
                  <p>
                    {f.mode === 'Pendiente'
                      ? 'El saldo se actualizará al verificar este pago.'
                      : 'El sistema generará el recibo interno y actualizará los saldos.'}
                  </p>
                </div>
              ))}
            {k === 'confirm' && (
              <p className="full">
                Verificar y aplicar el abono {a.id}. El sistema comprobará el
                saldo disponible de cada cuota.
              </p>
            )}
            {k === 'reverse' && notes('Motivo de reversión', true)}
            {k === 'cancelPromise' && notes('Motivo de cancelación', true)}
            {k === 'activity' && (
              <>
                {a.dueId && (
                  <p className="full">
                    {a.invoice} · Cuota {get(s.dues, a.dueId).n}
                  </p>
                )}
                {choose('action', 'Medio de contacto', [
                  'Llamada',
                  'Correo simulado',
                  'Visita',
                  'Nota',
                  'WhatsApp simulado',
                ])}
                {input('next', 'Próxima acción', 'date')}
                {notes('Resultado de la gestión', true)}
              </>
            )}
            {k === 'service' && (
              <>
                {choose('kind', 'Tipo de orden', [
                  'Inspección',
                  'Mantenimiento preventivo',
                  'Mantenimiento correctivo',
                  'Incidencia técnica',
                ])}
                {choose(
                  'unit',
                  'Unidad',
                  s.units.map((u) => [
                    u.id,
                    u.id + ' · ' + modelOf(u.model).name,
                  ]),
                )}
                {input('on', 'Fecha programada', 'date')}
                {input('end', 'Fin del servicio', 'date')}
                {input('agent', 'Responsable')}
                {choose('priority', 'Prioridad', ['Normal', 'Alta'])}
                {choose('blocks', 'Bloquear disponibilidad', ['No', 'Sí'])}
                {notes()}
              </>
            )}
            {k === 'finish' && notes('Informe del servicio', true)}
            {k === 'attach' && (
              <>
                {a.service && !a.customer ? (
                  <p>Taller central</p>
                ) : a.customer ? (
                  <p>{get(s.customers, a.customer).name}</p>
                ) : (
                  customerSelect
                )}
                {fileField}
                <p className="form-info">
                  <Paperclip size={14} /> El original se conserva en este
                  navegador como adjunto local sin verificar.
                </p>
              </>
            )}
            {k === 'reset' && (
              <p className="full">
                Esta acción elimina los cambios y PDF adjuntos en este navegador
                y recupera los datos de demostración del {date(CUT)}.
              </p>
            )}
          </div>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
        <footer className="dialog-foot">
          <button
            type="button"
            disabled={busy}
            onClick={preview ? () => P(false) : close}
          >
            {preview ? 'Volver' : 'Cancelar'}
          </button>
          <button disabled={busy} className="primary" type="submit">
            <Check size={15} />
            {busy
              ? 'Guardando…'
              : k === 'pay'
                ? preview
                  ? 'Confirmar registro'
                  : 'Revisar abono'
                : k === 'reset'
                  ? 'Restablecer demo'
                  : 'Confirmar'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
