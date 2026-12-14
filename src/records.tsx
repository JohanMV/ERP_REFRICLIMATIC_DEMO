import { dueCaption, paymentDatesAt, promiseDelay } from './history'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Plus,
  Download,
  Eye,
  Paperclip,
  FileText,
  ChevronRight,
  CalendarDays,
} from 'lucide-react'
import {
  CUT,
  assignmentEnd,
  date,
  days,
  get,
  serviceState,
  ledger,
  modelOf,
  models,
  money,
  outOfServiceOn,
  promiseState,
  quoteState,
  rentalState,
  shift,
  total,
  unitState,
  bucket,
} from './domain'
import type { Doc, Ledger, State } from './domain'
import { Badge, PageTitle, Ref, Summary, Table, Tabs, useERP } from './ui'
import type { Row } from './ui'
import { pdf } from './pdf'
import {
  convertMinor,
  sumMoney,
  viewAging,
  viewMoney,
  viewTotals,
} from './money-view'
import { presetById } from './customer-presets'
import { activeAt, issuedAt, ledgerAt, periodMetrics } from './history'
import {
  defaultPeriod,
  inside,
  periodBuckets,
  periodFromQuery,
  rangeFor,
  YEAR_OPTIONS,
  rangeQuery,
} from './period'
import type { Range } from './period'
import { PeriodPicker } from './period-picker'
export const customerName = (s: State, id: string) =>
  s.customers.find((c) => c.id === id)?.name || 'Taller central'
const ref = (path: string, id: string, label = id) =>
  id ? <Ref to={'/' + path + '/' + id}>{label}</Ref> : '—'
export const recordRow = (
  id: string,
  vals: string[],
  replace: Record<number, ReactNode> = {},
  status = '',
): Row => ({
  id,
  values: vals,
  cells: vals.map((v, i) => replace[i] ?? v),
  status,
})
function docStatus(s: State, d: Doc) {
  if (d.file) return 'Sin verificar'
  if (d.payment) return get(s.payments, d.payment).status
  if (d.kind === 'Factura de alquiler' && d.invoices[0])
    return get(s.invoices, d.invoices[0]).docState || 'Emitida'
  return 'Generado'
}
const documentRelations: [string, (d: Doc) => boolean][] = [
  ['Cliente', (d) => !!d.customer],
  ['Contrato', (d) => !!d.rental || d.invoices.length > 0],
  ['Factura', (d) => d.invoices.length > 0],
  ['Pago', (d) => !!d.payment],
  ['Cotización', (d) => !!d.quote],
  ['Servicio', (d) => !!d.service],
]
export function Docs({ items, extra }: { items: Doc[]; extra?: ReactNode }) {
  const { s, view, notify } = useERP()
  const [filters, Filters] = useState(false),
    [client, C] = useState(''),
    [contract, R] = useState(''),
    [period, P] = useState(defaultPeriod('all')),
    [origin, O] = useState(''),
    [status, S] = useState(''),
    [relation, L] = useState(''),
    [type, Type] = useState(''),
    [currency, Currency] = useState('')
  const range = rangeFor(period)
  const documentCurrency = (d: Doc) =>
    s.payments.find((p) => p.id === d.payment)?.currency ||
    s.invoices.find((i) => d.invoices.includes(i.id))?.currency ||
    s.rentals.find((r) => r.id === d.rental)?.currency ||
    s.quotes.find((q) => q.id === d.quote)?.currency ||
    ''
  const fit = items.filter(
    (d) =>
      (!client || d.customer === client) &&
      (!contract ||
        d.rental === contract ||
        d.invoices.some((i) => get(s.invoices, i).rental === contract)) &&
      (period.mode === 'all' || inside(d.on, range)) &&
      (!type || d.kind === type) &&
      (!currency || documentCurrency(d) === currency) &&
      (!origin || (origin === 'local') === !!d.file) &&
      (!status || docStatus(s, d) === status) &&
      (!relation ||
        documentRelations.some(
          ([label, match]) => label === relation && match(d),
        )),
  )
  return (
    <>
      <PeriodPicker value={period} change={P} label="Periodo documental" />
      {filters && (
        <div className="actions wrap">
          <select
            aria-label="Cliente del documento"
            value={client}
            onChange={(e) => C(e.target.value)}
          >
            <option value="">Todos los clientes</option>
            {[...new Set(items.map((d) => d.customer).filter(Boolean))].map(
              (id) => (
                <option key={id} value={id}>
                  {customerName(s, id)}
                </option>
              ),
            )}
          </select>
          <select
            aria-label="Estado documental"
            value={status}
            onChange={(e) => S(e.target.value)}
          >
            <option value="">Todos los estados</option>
            {[...new Set(items.map((d) => docStatus(s, d)))]
              .sort()
              .map((value) => (
                <option key={value}>{value}</option>
              ))}
          </select>
          <select
            aria-label="Vínculo documental"
            value={relation}
            onChange={(e) => L(e.target.value)}
          >
            <option value="">Todos los vínculos</option>
            {documentRelations.map(([label]) => (
              <option key={label}>{label}</option>
            ))}
          </select>
          <select
            aria-label="Contrato del documento"
            value={contract}
            onChange={(e) => R(e.target.value)}
          >
            <option value="">Todos los contratos</option>
            {[...new Set(items.map((d) => d.rental).filter(Boolean))].map(
              (id) => (
                <option key={id}>{id}</option>
              ),
            )}
          </select>
          <select
            aria-label="Procedencia"
            value={origin}
            onChange={(e) => O(e.target.value)}
          >
            <option value="">Toda procedencia</option>
            <option value="local">Adjuntos locales</option>
            <option value="erp">Generados por el ERP</option>
          </select>
          <select
            aria-label="Tipo documental"
            value={type}
            onChange={(e) => Type(e.target.value)}
          >
            <option value="">Todos los tipos</option>
            {[...new Set(items.map((d) => d.kind))].sort().map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
          <select
            aria-label="Moneda original del documento"
            value={currency}
            onChange={(e) => Currency(e.target.value)}
          >
            <option value="">Todas las monedas</option>
            <option>USD</option>
            <option>PEN</option>
          </select>
        </div>
      )}
      <Table
        title="Documentos"
        extra={
          <div className="actions">
            <button onClick={() => Filters(!filters)}>
              Filtrar biblioteca
            </button>
            {extra}
          </div>
        }
        cols={[
          'Documento',
          'Cliente',
          'Fecha',
          'Origen',
          'Acciones',
          'Estado',
          'Moneda original',
          'Importe original',
        ]}
        rows={[...fit].reverse().map((d) =>
          recordRow(
            d.id,
            [
              d.title + ' ' + d.id,
              customerName(s, d.customer),
              date(d.on),
              d.file ? 'Adjunto local · no verificado' : 'Generado por el ERP',
              'Ver / Descargar',
              docStatus(s, d),
              documentCurrency(d) || '—',
              d.amount || '—',
              d.rental,
              d.quote,
              d.service,
              d.invoices.join(' '),
              d.payment,
              d.actor,
              d.kind,
            ],
            {
              0: (
                <button className="file-link" onClick={() => view(d.id)}>
                  <FileText size={18} />
                  <span>
                    {d.title}
                    <small>
                      {d.id}
                      {d.file ? ' · ' + Math.ceil(d.bytes / 1024) + ' KB' : ''}
                    </small>
                  </span>
                </button>
              ),
              1: ref('clientes', d.customer, customerName(s, d.customer)),
              4: (
                <div className="actions">
                  <button aria-label={'Ver ' + d.id} onClick={() => view(d.id)}>
                    <Eye size={14} />
                  </button>
                  <button
                    aria-label={'Descargar ' + d.id}
                    onClick={() =>
                      void pdf(s, d).catch((e) => notify(String(e)))
                    }
                  >
                    <Download size={14} />
                  </button>
                </div>
              ),
            },
            d.kind,
          ),
        )}
      />
    </>
  )
}
export function Timeline({
  customer,
  entities,
}: {
  customer: string
  entities?: string[]
}) {
  const { s } = useERP()
  const [period, P] = useState(defaultPeriod('all'))
  const ev = s.events
    .filter(
      (e) =>
        e.customer === customer &&
        (!entities || entities.includes(e.entity)) &&
        (period.mode === 'all' || inside(e.on, rangeFor(period))),
    )
    .sort(
      (a, b) =>
        b.on.localeCompare(a.on) ||
        b.id.localeCompare(a.id, undefined, { numeric: true }),
    )
  const { view } = useERP()
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Historial de operaciones</h2>
        <PeriodPicker value={period} change={P} label="Periodo del historial" />
      </div>
      <div className="timeline">
        {ev.map((e) => (
          <article key={e.id}>
            <i />
            <small>
              {date(e.on)}
              {e.recordedAt
                ? ' · ' +
                  new Intl.DateTimeFormat('es-PE', {
                    timeZone: 'America/Lima',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  }).format(new Date(e.recordedAt))
                : ''}{' '}
              · {e.actor}
            </small>
            <b>{e.note}</b>
            {e.dueId && (
              <span>
                Cuota {get(s.dues, e.dueId).n} · {e.dueId}
              </span>
            )}
            {s.docs.some((d) => d.id === e.entity) ? (
              <button className="linklike" onClick={() => view(e.entity)}>
                {e.entity}
              </button>
            ) : (
              <EventOrigin entity={e.entity} />
            )}
            {e.next && <span>Próxima acción · {date(e.next)}</span>}
          </article>
        ))}
        {!ev.length && <p>Sin movimientos registrados.</p>}
      </div>
    </section>
  )
}
function EventOrigin({ entity }: { entity: string }) {
  const routes: Record<string, string> = {
    PAG: 'pagos',
    FAC: 'facturas',
    ALQ: 'alquileres',
    COT: 'cotizaciones',
    CLI: 'clientes',
    SER: 'servicios',
  }
  const path = routes[entity.split('-')[0]]
  return path ? (
    <Link to={'/' + path + '/' + entity}>{entity}</Link>
  ) : (
    <span>{entity}</span>
  )
}
function latestCollectionActivity(s: State, row: Ledger[number], asOf = CUT) {
  return s.events
    .filter(
      (e) =>
        e.customer === row.customer &&
        e.on <= asOf &&
        e.next &&
        (e.dueId
          ? e.dueId === row.id
          : [row.invoice, row.rental, row.customer].includes(e.entity)),
    )
    .sort(
      (a, b) =>
        b.on.localeCompare(a.on) ||
        b.id.localeCompare(a.id, undefined, { numeric: true }),
    )[0]
}
export function DueTable({
  rows,
  collection = false,
  readOnly = false,
  asOf = CUT,
}: {
  rows: Ledger
  collection?: boolean
  readOnly?: boolean
  asOf?: string
}) {
  const { s, open } = useERP()
  const paid = paymentDatesAt(s, asOf)
  return (
    <Table
      title={collection ? 'Cartera por cuota' : 'Cronograma de cuotas'}
      cols={[
        'Cliente / factura',
        'Cuota',
        'Vencimiento',
        'Importe',
        'Cobrado',
        'Saldo',
        'Situación al cierre',
        'Estado',
        'Moneda original',
        '',
        ...(collection
          ? ['Contrato', 'Responsable', 'Última gestión', 'Próxima acción']
          : []),
      ]}
      rows={rows.map((r) => {
        const last = latestCollectionActivity(s, r, asOf)
        const st = !r.balance ? 'Pagada' : r.late ? 'Vencida' : 'Por vencer'
        return recordRow(
          r.id,
          [
            customerName(s, r.customer) + ' ' + r.invoice,
            String(r.n),
            date(r.due),
            viewMoney(s, r.amount, r.currency),
            money(viewTotals([r], s).collected, s.currency),
            viewMoney(s, r.balance, r.currency),
            dueCaption(r, asOf, paid),
            st,
            r.currency,
            'Abonar',
            ...(collection
              ? [
                  r.rental,
                  last?.actor || 'Maritza',
                  last?.note || 'Sin gestión',
                  last ? date(last.next) : '—',
                ]
              : []),
          ],
          {
            0: (
              <div>
                {ref('facturas', r.invoice)}
                <small>{customerName(s, r.customer)}</small>
              </div>
            ),
            7: <Badge>{st}</Badge>,
            9:
              r.balance > 0 && !readOnly ? (
                <div className="actions">
                  <button
                    onClick={() =>
                      open({
                        kind: 'pay',
                        id: r.id,
                        invoice: r.invoice,
                        customer: r.customer,
                      })
                    }
                  >
                    Abonar
                  </button>
                  <button
                    onClick={() =>
                      open({
                        kind: 'activity',
                        dueId: r.id,
                        invoice: r.invoice,
                        customer: r.customer,
                      })
                    }
                  >
                    Registrar gestión
                  </button>
                </div>
              ) : (
                '—'
              ),
          },
          st,
        )
      })}
    />
  )
}
export function RecordTable({
  kind,
  customer = '',
  rental = '',
  invoice = '',
  unit = '',
  ids,
  selectedRange,
}: {
  kind: string
  customer?: string
  rental?: string
  invoice?: string
  unit?: string
  ids?: string[]
  selectedRange?: Range
}) {
  const { s, open } = useERP(),
    location = useLocation(),
    params = new URLSearchParams(location.search)
  const [period, P] = useState(() => periodFromQuery(params))
  const [customerFilter, C] = useState('')
  const [unitFilter, U] = useState('')
  const [originalCurrency, OC] = useState('')
  const cutoff = params.get('corte')
  const asOf =
    cutoff && /^\d{4}-\d{2}-\d{2}$/.test(cutoff) && cutoff < CUT ? cutoff : CUT
  const all = asOf === CUT ? ledger(s) : ledgerAt(s, asOf)
  let cols: string[] = [],
    rows: Row[] = [],
    title = ''
  const c = (id: string) => customerName(s, id)
  const match = (r: { customer: string }) =>
    (!customer || r.customer === customer) &&
    (!customerFilter || r.customer === customerFilter)
  const flt = params.get('estado'),
    cur =
      params.get('monedaOriginal') || params.get('moneda') || originalCurrency
  const window =
    selectedRange || (period.mode === 'all' ? undefined : rangeFor(period))
  const matchesUnit = (rentalId: string) =>
    !unitFilter ||
    !!s.rentals.find((r) => r.id === rentalId)?.assigned.includes(unitFilter)
  const dated: Record<string, Map<string, string>> = {
    cotizaciones: new Map(s.quotes.map((r) => [r.id, r.issued])),
    alquileres: new Map(s.rentals.map((r) => [r.id, r.start])),
    facturas: new Map(s.invoices.map((r) => [r.id, r.issued])),
    pagos: new Map(s.payments.map((r) => [r.id, r.on])),
    compromisos: new Map(s.promises.map((r) => [r.id, r.on])),
    servicios: new Map(s.services.map((r) => [r.id, r.on])),
  }
  if (kind === 'clientes') {
    title = 'Directorio de clientes'
    cols = [
      'Cliente',
      'Código',
      'Sector',
      'Contacto',
      'Alquileres activos',
      'Saldo consolidado · ' + s.currency,
      'Referencia',
    ]
    rows = s.customers.map((x) => {
      const dues = all.filter((r) => r.customer === x.id),
        st = dues.some((r) => r.late)
          ? 'Con mora'
          : x.since === '2026-12-07'
            ? 'Nuevo'
            : 'Al día'
      return recordRow(
        x.id,
        [
          x.name,
          x.id,
          x.sector,
          x.contacts[0]?.name || '—',
          String(
            s.rentals.filter(
              (r) => r.customer === x.id && rentalState(r) === 'Activo',
            ).length,
          ),
          money(viewTotals(dues, s).balance, s.currency),
          presetById.get(x.id)?.illustrative
            ? 'Ilustrativa'
            : presetById.has(x.id)
              ? 'Portafolio informado'
              : 'Registro de demo',
        ],
        { 0: ref(kind, x.id, x.name) },
        st,
      )
    })
  }
  if (kind === 'cotizaciones') {
    title = 'Cotizaciones'
    cols = [
      'Cotización',
      'Cliente',
      'Modelo',
      'Emisión',
      'Vigencia',
      'Total',
      'Estado',
      'Moneda original',
    ]
    rows = [...s.quotes]
      .reverse()
      .filter(match)
      .filter((q) => !cur || q.currency === cur)
      .filter(
        (q) =>
          !unitFilter ||
          matchesUnit(s.rentals.find((r) => r.quote === q.id)?.id || ''),
      )
      .map((q) =>
        recordRow(
          q.id,
          [
            q.id,
            c(q.customer),
            modelOf(q.model).name,
            date(q.issued),
            date(q.until),
            viewMoney(s, q.amount, q.currency),
            quoteState(q),
            q.currency,
          ],
          {
            0: ref(kind, q.id),
            1: ref('clientes', q.customer, c(q.customer)),
            6: <Badge>{quoteState(q)}</Badge>,
          },
          quoteState(q),
        ),
      )
  }
  if (kind === 'alquileres') {
    title = 'Contratos de alquiler'
    cols = [
      'Contrato',
      'Cliente',
      'Equipo',
      'Inicio',
      'Fin previsto',
      'Contratado',
      'Estado',
      'Saldo',
      'Unidades',
      'Entrega',
      'Devolución',
      'Seguimiento',
      'Moneda original',
    ]
    rows = [...s.rentals]
      .reverse()
      .filter(match)
      .filter((r) => !cur || r.currency === cur)
      .filter((r) => !unit || r.assigned.includes(unit))
      .filter((r) => matchesUnit(r.id))
      .filter(
        (r) =>
          !params.has('mora') ||
          all.some((d) => d.rental === r.id && d.late > 0),
      )
      .filter(
        (r) =>
          !params.has('vencimiento') ||
          (r.delivered && !r.returned && days(CUT, r.end) <= s.notice),
      )
      .map((r) =>
        recordRow(
          r.id,
          [
            r.id,
            c(r.customer),
            modelOf(r.model).name,
            date(r.start),
            date(r.end),
            viewMoney(s, r.amount, r.currency),
            rentalState(r),
            money(
              viewTotals(
                all.filter((d) => d.rental === r.id),
                s,
              ).balance,
              s.currency,
            ),
            String(r.units),
            r.delivered ? date(r.delivered) : '—',
            r.returned ? date(r.returned) : '—',
            (all.some((d) => d.rental === r.id && d.late > 0)
              ? 'Con mora'
              : 'Al día') +
              (r.delivered && !r.returned && days(CUT, r.end) <= s.notice
                ? ' · Próximo a finalizar'
                : ''),
            r.currency,
          ],
          {
            0: ref(kind, r.id),
            1: ref('clientes', r.customer, c(r.customer)),
            6: <Badge>{rentalState(r)}</Badge>,
          },
          rentalState(r),
        ),
      )
  }
  if (kind === 'facturas') {
    title = 'Registro de facturas'
    const paid = paymentDatesAt(s, asOf)
    cols = [
      'Factura',
      'Cliente',
      'Contrato',
      'Emisión',
      'Facturado',
      'Pagado',
      'Pendiente',
      'Estado',
      'Vencido',
      'Vencimientos por cuota',
      'Documental',
      'Situación del pago',
      'Concepto',
      'Periodo',
      'Moneda original',
    ]
    rows = [...s.invoices]
      .reverse()
      .filter(match)
      .filter(
        (i) =>
          (!rental || i.rental === rental) &&
          (!params.has('emitidas') || issuedAt(s, i, asOf)) &&
          (!cur || cur === i.currency) &&
          matchesUnit(i.rental),
      )
      .map((i) => {
        const dues = all.filter((d) => d.invoice === i.id)
        const t = viewTotals(dues, s),
          original = total(dues),
          st = !issuedAt(s, i, asOf)
            ? i.docState!
            : original.late
              ? 'Vencida'
              : !original.balance
                ? 'Pagada'
                : original.collected
                  ? 'Parcial'
                  : 'Por vencer'
        return recordRow(
          i.id,
          [
            i.id,
            c(i.customer),
            i.rental,
            date(i.issued),
            viewMoney(s, i.amount, i.currency),
            money(t.collected, s.currency),
            money(t.balance, s.currency),
            st,
            money(t.late, s.currency),
            dues
              .map(
                (d) =>
                  'Cuota ' +
                  d.n +
                  ' · ' +
                  dueCaption(d, asOf, paid) +
                  ' · Saldo ' +
                  viewMoney(s, d.balance, d.currency),
              )
              .join(' | ') || '—',
            i.docState || 'Emitida',
            !issuedAt(s, i, asOf)
              ? '—'
              : !original.balance
                ? 'Pagada'
                : original.collected
                  ? 'Parcial'
                  : 'Sin pago',
            i.concept,
            date(i.from) + ' — ' + date(i.to),
            i.currency,
          ],
          {
            0: ref(kind, i.id),
            9: dues.length
              ? dues.map((d) => (
                  <div key={d.id}>
                    Cuota {d.n} · {dueCaption(d, asOf, paid)} · Saldo{' '}
                    {viewMoney(s, d.balance, d.currency)}
                  </div>
                ))
              : '—',
            1: ref('clientes', i.customer, c(i.customer)),
            2: ref('alquileres', i.rental),
            7: <Badge>{st}</Badge>,
          },
          st,
        )
      })
  }
  if (kind === 'pagos') {
    title = 'Historial de pagos'
    cols = [
      'Pago',
      'Referencia',
      'Cliente',
      'Fecha efectiva',
      'Medio de pago',
      'Importe',
      'Estado',
      'Registrado',
      'Moneda original',
    ]
    rows = [...s.payments]
      .reverse()
      .filter(match)
      .filter((p) => !cur || cur === p.currency)
      .filter((p) =>
        p.alloc.some((a) => {
          const d = get(s.dues, a.due),
            i = get(s.invoices, d.invoice)
          return (
            (!invoice || d.invoice === invoice) &&
            (!rental || i.rental === rental) &&
            matchesUnit(i.rental)
          )
        }),
      )
      .map((p) =>
        recordRow(
          p.id,
          [
            p.id,
            p.ref,
            c(p.customer),
            date(p.on),
            p.method,
            viewMoney(s, p.amount, p.currency),
            p.status,
            date(p.recorded),
            p.currency,
          ],
          {
            0: ref('pagos', p.id),
            2: ref('clientes', p.customer, c(p.customer)),
            6: <Badge>{p.status}</Badge>,
          },
          p.status,
        ),
      )
  }
  if (kind === 'compromisos') {
    title = 'Compromisos de pago'
    cols = [
      'Cliente',
      'Factura',
      'Cuota',
      'Fecha acordada',
      'Importe',
      'Responsable',
      'Estado',
      'Moneda original',
      'Gestión',
    ]
    rows = [...s.promises]
      .reverse()
      .filter(match)
      .filter(
        (p) =>
          (!invoice || p.invoice === invoice) &&
          (!rental || get(s.invoices, p.invoice).rental === rental) &&
          (!cur || get(s.invoices, p.invoice).currency === cur) &&
          matchesUnit(get(s.invoices, p.invoice).rental),
      )
      .map((p) => {
        const i = get(s.invoices, p.invoice)
        return recordRow(
          p.id,
          [
            c(p.customer),
            i.id,
            String(get(s.dues, p.due).n) +
              ' · Vence ' +
              date(get(s.dues, p.due).due),
            date(p.on) +
              (promiseState(s, p) === 'Incumplido' ? promiseDelay(p.on) : ''),
            viewMoney(s, p.amount, i.currency),
            p.actor,
            promiseState(s, p),
            i.currency,
            p.cancellation
              ? p.cancellation.actor +
                ' · ' +
                date(p.cancellation.on) +
                ' · ' +
                p.cancellation.reason
              : '',
          ],
          {
            0: ref('clientes', p.customer, c(p.customer)),
            1: ref('facturas', i.id),
            6: <Badge>{promiseState(s, p)}</Badge>,
            8:
              promiseState(s, p) === 'Pendiente' ? (
                <button
                  onClick={() =>
                    open({
                      kind: 'cancelPromise',
                      id: p.id,
                      customer: p.customer,
                      invoice: i.id,
                    })
                  }
                >
                  Cancelar compromiso
                </button>
              ) : undefined,
          },
          promiseState(s, p),
        )
      })
  }
  if (kind === 'equipos') {
    title = 'Inventario de unidades'
    cols = [
      'Unidad',
      'Modelo',
      'Capacidad',
      'Voltaje',
      'Serie',
      'Ubicación',
      'Estado',
      'Cliente actual',
      'Fin previsto',
    ]
    rows = s.units.map((u) => {
      const m = modelOf(u.model),
        r = s.rentals.find(
          (r) => r.delivered && !r.returned && r.assigned.includes(u.id),
        ),
        st = unitState(s, u)
      return recordRow(
        u.id,
        [
          u.id,
          m.name,
          m.ton + ' TON',
          m.volts + ' V',
          u.serial,
          r?.place || 'Base central',
          st,
          r ? c(r.customer) : '—',
          r ? date(r.end) : '—',
        ],
        { 0: ref(kind, u.id), 6: <Badge>{st}</Badge> },
        st,
      )
    })
  }
  if (kind === 'servicios') {
    title = 'Órdenes de servicio'
    cols = [
      'Orden',
      'Tipo',
      'Equipo',
      'Cliente',
      'Programado',
      'Responsable',
      'Estado',
      'Prioridad',
    ]
    rows = [...s.services]
      .reverse()
      .filter(match)
      .filter(
        (v) => (!rental || v.rental === rental) && (!unit || v.unit === unit),
      )
      .filter((v) => !unitFilter || v.unit === unitFilter)
      .map((v) => {
        const st = serviceState(v)
        return recordRow(
          v.id,
          [
            v.id,
            v.kind,
            v.unit,
            c(v.customer),
            date(v.on),
            v.agent,
            st,
            v.priority || 'Normal',
          ],
          {
            0: ref(kind, v.id),
            2: ref('equipos', v.unit),
            6: <Badge>{st}</Badge>,
          },
          st,
        )
      })
  }
  return (
    <Table
      title={title}
      extra={
        dated[kind] && (
          <div className="actions wrap">
            {!selectedRange && (
              <PeriodPicker
                value={period}
                change={P}
                label="Periodo de registros"
              />
            )}
            {!customer && (
              <select
                aria-label="Empresa del registro"
                value={customerFilter}
                onChange={(e) => C(e.target.value)}
              >
                <option value="">Todas las empresas</option>
                {s.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {!unit && (
              <select
                aria-label="Equipo del registro"
                value={unitFilter}
                onChange={(e) => U(e.target.value)}
              >
                <option value="">Todos los equipos</option>
                {s.units.map((u) => (
                  <option key={u.id}>{u.id}</option>
                ))}
              </select>
            )}
            {(customer || rental || unit || invoice) &&
              kind !== 'servicios' && (
                <select
                  aria-label="Moneda original del registro"
                  value={originalCurrency}
                  onChange={(e) => OC(e.target.value)}
                >
                  <option value="">Todas las monedas</option>
                  <option>PEN</option>
                  <option>USD</option>
                </select>
              )}
          </div>
        )
      }
      cols={cols}
      rows={rows.filter(
        (r) =>
          (!ids || ids.includes(r.id)) &&
          (!flt || r.status === flt) &&
          (!window ||
            !dated[kind] ||
            inside(dated[kind].get(r.id) || '', window)),
      )}
    />
  )
}
const listNames: Record<string, [string, string]> = {
  clientes: [
    'Clientes',
    'Expedientes comerciales, contactos y saldos por cliente.',
  ],
  cotizaciones: [
    'Cotizaciones',
    'Propuestas comerciales y seguimiento de aprobaciones.',
  ],
  alquileres: [
    'Contratos y alquileres',
    'Vigencia, asignaciones y operación de los contratos.',
  ],
  equipos: [
    'Equipos e inventario',
    'Catálogo técnico y disponibilidad de unidades físicas.',
  ],
  servicios: [
    'Servicios técnicos',
    'Entregas, inspecciones y mantenimientos de la flota.',
  ],
  facturas: ['Facturación', 'Documentos emitidos, cuotas y pagos aplicados.'],
  documentos: [
    'Documentos',
    'Biblioteca de documentos generados y adjuntos locales.',
  ],
  cobranzas: [
    'Pagos y cobranzas',
    'Seguimiento de cuotas, abonos y compromisos de pago.',
  ],
}
export function Lists({ kind, sub = '' }: { kind: string; sub?: string }) {
  const { s, open } = useERP(),
    [tab, T] = useState('Flota física'),
    [group, G] = useState(false),
    [age, A] = useState(''),
    [clientFilter, CF] = useState(''),
    [contractFilter, RF] = useState(''),
    [responsible, Resp] = useState(''),
    [start, From] = useState(''),
    [end, To] = useState(''),
    [collectionPeriod, CP] = useState(defaultPeriod('all')),
    [adv, Adv] = useState(false),
    [sort, Sort] = useState('Mayor antigüedad'),
    nav = useNavigate(),
    loc = useLocation()
  const c = s.currency
  const filters = new URLSearchParams(loc.search)
  const origin = filters.get('monedaOriginal') || filters.get('moneda') || ''
  const originalFilter = (
    <label className="selectbox">
      Moneda original
      <select
        aria-label="Filtrar por moneda original"
        value={origin}
        onChange={(e) => {
          const next = new URLSearchParams(loc.search)
          next.delete('moneda')
          if (e.target.value) next.set('monedaOriginal', e.target.value)
          else next.delete('monedaOriginal')
          nav({ pathname: loc.pathname, search: next.toString() })
        }}
      >
        <option value="">Todas</option>
        <option>USD</option>
        <option>PEN</option>
      </select>
    </label>
  )
  const [title, desc] = listNames[kind]
  const listTabs = ['Cartera', 'Pagos', 'Compromisos']
  const active =
    sub === 'pagos'
      ? 'Pagos'
      : sub === 'compromisos'
        ? 'Compromisos'
        : 'Cartera'
  const closing = filters.get('corte') || CUT
  const historical = /^\d{4}-\d{2}-\d{2}$/.test(closing) && closing < CUT
  const dues = (historical ? ledgerAt(s, closing) : ledger(s)).filter(
    (r) => r.balance > 0 && (!origin || r.currency === origin),
  )
  const filtered = dues
    .filter(
      (r) =>
        (!age || bucket(r.age) === age) &&
        (filters.get('estado') !== 'Vencida' || r.late > 0) &&
        (!clientFilter || r.customer === clientFilter) &&
        (!contractFilter || r.rental === contractFilter) &&
        (collectionPeriod.mode === 'all' ||
          inside(r.due, rangeFor(collectionPeriod))) &&
        (!start || r.due >= start) &&
        (!end || r.due <= end) &&
        (!responsible ||
          latestCollectionActivity(s, r, historical ? closing : CUT)?.actor ===
            responsible),
    )
    .sort((a, b) =>
      sort === 'Mayor saldo'
        ? convertMinor(b.balance, b.currency, c, s.exchangeRate) -
          convertMinor(a.balance, a.currency, c, s.exchangeRate)
        : b.age - a.age,
    )
  const sum = viewTotals(filtered, s)
  return (
    <>
      <PageTitle
        title={title}
        sub={desc}
        actions={
          <>
            {kind === 'clientes' ? (
              <button
                className="primary"
                onClick={() => open({ kind: 'customer' })}
              >
                <Plus />
                Nuevo cliente
              </button>
            ) : kind === 'cotizaciones' ? (
              <button
                className="primary"
                onClick={() => open({ kind: 'quote' })}
              >
                <Plus />
                Nueva cotización
              </button>
            ) : kind === 'alquileres' ? (
              <button
                className="primary"
                onClick={() => open({ kind: 'contract' })}
              >
                <Plus />
                Nuevo contrato
              </button>
            ) : kind === 'servicios' ? (
              <button
                className="primary"
                onClick={() => open({ kind: 'service' })}
              >
                <Plus />
                Nuevo servicio
              </button>
            ) : kind === 'cobranzas' && !historical ? (
              <button className="primary" onClick={() => open({ kind: 'pay' })}>
                <Plus />
                Registrar abono
              </button>
            ) : kind === 'documentos' ? (
              <button onClick={() => open({ kind: 'attach' })}>
                <Paperclip />
                Adjuntar PDF
              </button>
            ) : null}
          </>
        }
      />
      {['cotizaciones', 'alquileres', 'facturas'].includes(kind) && (
        <div className="actions">{originalFilter}</div>
      )}
      {kind === 'cotizaciones' && (
        <Summary
          items={['Enviada', 'Aceptada', 'Vencida'].map((status) => [
            status === 'Enviada'
              ? 'Pendientes de respuesta'
              : status === 'Aceptada'
                ? 'Aprobadas'
                : 'Vencidas',
            String(s.quotes.filter((q) => quoteState(q) === status).length),
          ])}
        />
      )}
      {kind === 'alquileres' && (
        <div className="actions wrap">
          <Link className="button" to="/alquileres">
            Todos
          </Link>
          <Link className="button" to="/alquileres?estado=Activo">
            Activos
          </Link>
          <Link className="button" to="/alquileres?estado=Finalizado">
            Finalizados
          </Link>
          <Link className="button" to="/alquileres?vencimiento=1">
            Próximos a finalizar
          </Link>
          <Link className="button" to="/alquileres?mora=1">
            Con mora
          </Link>
        </div>
      )}
      {kind === 'cobranzas' ? (
        <>
          <Tabs
            value={active}
            items={listTabs}
            set={(v) =>
              nav('/cobranzas' + (v === 'Cartera' ? '' : '/' + v.toLowerCase()))
            }
          />
          {active !== 'Cartera' && (
            <div className="actions">{originalFilter}</div>
          )}
          {active === 'Cartera' ? (
            <>
              {historical && (
                <p className="muted">
                  Cartera al {date(closing)} ·{' '}
                  <Link to="/cobranzas">Ver cartera actual</Link>
                </p>
              )}
              <div className="actions wrap">
                {originalFilter}
                <PeriodPicker
                  value={collectionPeriod}
                  change={CP}
                  label="Periodo de vencimiento"
                />
                <select
                  aria-label="Antigüedad"
                  value={age}
                  onChange={(e) => A(e.target.value)}
                >
                  <option value="">Toda antigüedad</option>
                  {[
                    'Por vencer',
                    '1–30 días',
                    '31–60 días',
                    '61–90 días',
                    '>90 días',
                  ].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
                <button onClick={() => Adv(!adv)}>Filtros de cartera</button>
                <button onClick={() => G(!group)}>
                  {group ? 'Ver por cuota' : 'Agrupar por cliente'}
                </button>
              </div>
              {adv && (
                <div className="actions wrap">
                  <select
                    aria-label="Filtrar cliente"
                    value={clientFilter}
                    onChange={(e) => CF(e.target.value)}
                  >
                    <option value="">Todos los clientes</option>
                    {s.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filtrar contrato"
                    value={contractFilter}
                    onChange={(e) => RF(e.target.value)}
                  >
                    <option value="">Todos los contratos</option>
                    {[...new Set(dues.map((d) => d.rental))].map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Responsable de gestión"
                    value={responsible}
                    onChange={(e) => Resp(e.target.value)}
                  >
                    <option value="">Todo responsable</option>
                    {[...new Set(s.events.map((e) => e.actor))].map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                  <label>
                    Desde{' '}
                    <input
                      type="date"
                      value={start}
                      onChange={(e) => From(e.target.value)}
                    />
                  </label>
                  <label>
                    Hasta{' '}
                    <input
                      type="date"
                      value={end}
                      onChange={(e) => To(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Orden de prioridad"
                    value={sort}
                    onChange={(e) => Sort(e.target.value)}
                  >
                    <option>Mayor antigüedad</option>
                    <option>Mayor saldo</option>
                  </select>
                </div>
              )}
              <Summary
                items={(
                  [
                    ['Pendiente', sum.balance],
                    ['Vencido', sum.late],
                    ['Por vencer', sum.future],
                  ] as [string, number][]
                ).map(([k, v]) => [k, money(v, c)])}
              />
              {group ? (
                <Table
                  title="Cartera por cliente"
                  cols={['Cliente', 'Pendiente', 'Vencido', 'Por vencer']}
                  rows={s.customers
                    .filter((x) => filtered.some((d) => d.customer === x.id))
                    .map((x) => {
                      const v = viewTotals(
                        filtered.filter((d) => d.customer === x.id),
                        s,
                      )
                      return recordRow(
                        x.id,
                        [
                          x.name,
                          money(v.balance, c),
                          money(v.late, c),
                          money(v.future, c),
                        ],
                        { 0: ref('clientes', x.id, x.name) },
                      )
                    })}
                />
              ) : (
                <DueTable
                  rows={filtered}
                  collection
                  readOnly={historical}
                  asOf={closing}
                />
              )}
            </>
          ) : (
            <RecordTable kind={sub} />
          )}
        </>
      ) : kind === 'documentos' ? (
        <Docs items={s.docs} />
      ) : kind === 'equipos' ? (
        <>
          <Summary
            items={[
              ['Unidades físicas', String(s.units.length)],
              [
                'Capacidad nominal',
                s.units.reduce(
                  (sum, unit) => sum + modelOf(unit.model).ton,
                  0,
                ) + ' TON',
              ],
              [
                'Equipos de 220 V',
                String(
                  s.units.filter((unit) => modelOf(unit.model).volts === 220)
                    .length,
                ),
              ],
              [
                'Equipos de 460 V',
                String(
                  s.units.filter((unit) => modelOf(unit.model).volts === 460)
                    .length,
                ),
              ],
            ]}
          />
          <Tabs
            items={['Flota física', 'Catálogo técnico']}
            value={tab}
            set={T}
          />
          {tab === 'Flota física' ? (
            <RecordTable kind={kind} />
          ) : (
            <Table
              title="Catálogo de chillers"
              cols={[
                'Modelo',
                'Unidades',
                'Capacidad',
                'Refrigerante',
                'Condensación',
                'Voltaje',
                'Dimensiones (cm)',
                'Peso',
              ]}
              rows={models.map((m) =>
                recordRow(m.id, [
                  m.name,
                  String(s.units.filter((unit) => unit.model === m.id).length),
                  m.ton + ' TON',
                  m.gas,
                  'Aire',
                  m.volts + ' V',
                  m.dims.join(' × '),
                  m.kg.toLocaleString('es-PE') + ' kg',
                ]),
              )}
            />
          )}
        </>
      ) : (
        <RecordTable kind={kind} />
      )}
    </>
  )
}
export function CalendarView() {
  const { s } = useERP(),
    [from, F] = useState('2026-12-07'),
    [model, M] = useState(''),
    [voltage, V] = useState(''),
    [state, St] = useState(''),
    [span, Span] = useState(14)
  const dates = Array.from({ length: span }, (_, i) => shift(from, i))
  return (
    <>
      <PageTitle
        title="Calendario de disponibilidad"
        sub="Reservas, entregas y bloqueos por unidad. El fin del intervalo es exclusivo."
      />
      <div className="actions">
        <label className="selectbox">
          <CalendarDays size={15} />
          <input
            type="date"
            value={from}
            onChange={(e) => e.target.value && F(e.target.value)}
          />
        </label>
        <select
          aria-label="Modelo"
          value={model}
          onChange={(e) => M(e.target.value)}
        >
          <option value="">Todos los modelos</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Voltaje"
          value={voltage}
          onChange={(e) => V(e.target.value)}
        >
          <option value="">Cualquier voltaje</option>
          <option value="220">220 V</option>
          <option value="460">460 V</option>
        </select>
        <select
          aria-label="Estado de flota al corte"
          value={state}
          onChange={(e) => St(e.target.value)}
        >
          <option value="">Todo estado al corte</option>
          {[...new Set(s.units.map((u) => unitState(s, u)))].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="Rango del calendario"
          value={span}
          onChange={(e) => Span(Number(e.target.value))}
        >
          <option value={7}>7 días</option>
          <option value={14}>14 días</option>
          <option value={30}>30 días</option>
        </select>
      </div>
      <section className="panel scroll-table">
        <table className="calendar">
          <thead>
            <tr>
              <th>Unidad / modelo</th>
              {dates.map((d) => (
                <th key={d} className={d === CUT ? 'today' : ''}>
                  {date(d).slice(0, 5)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {s.units
              .filter(
                (u) =>
                  (!model || u.model === model) &&
                  (!voltage || modelOf(u.model).volts === Number(voltage)) &&
                  (!state || unitState(s, u) === state),
              )
              .map((u) => (
                <tr key={u.id}>
                  <td>
                    {ref('equipos', u.id)}
                    <small>{modelOf(u.model).name}</small>
                  </td>
                  {dates.map((d) => {
                    const r = s.rentals.find(
                        (r) =>
                          !r.cancelReason &&
                          r.assigned.includes(u.id) &&
                          r.start <= d &&
                          d < assignmentEnd(r),
                      ),
                      v = s.services.find(
                        (v) =>
                          !v.cancelReason &&
                          v.unit === u.id &&
                          v.block &&
                          v.on <= d &&
                          d < (v.done || v.end),
                      )
                    return (
                      <td key={d} className={d === CUT ? 'today' : ''}>
                        {r ? (
                          <Link
                            title={r.id + ' · ' + customerName(s, r.customer)}
                            className={
                              r.delivered ? 'slot rented' : 'slot reserved'
                            }
                            to={'/alquileres/' + r.id}
                          >
                            {r.delivered ? 'A' : 'R'}
                          </Link>
                        ) : v ? (
                          <Link
                            className="slot repair"
                            to={'/servicios/' + v.id}
                          >
                            M
                          </Link>
                        ) : outOfServiceOn(u, d) ? (
                          'F'
                        ) : (
                          '·'
                        )}
                      </td>
                    )
                  })}
                </tr>
              ))}
          </tbody>
        </table>
      </section>
      <p className="muted">
        A · Alquilado　 R · Reservado　 M · Mantenimiento　 F · Fuera de
        servicio　 · Disponible
      </p>
    </>
  )
}
export function Savings() {
  const { s, change } = useERP()
  const names = [
    'Preparar cotizaciones',
    'Preparar documentos',
    'Consultar deuda',
    'Buscar documentos',
    'Preparar reportes',
  ]
  const before = s.saving.reduce((a, [n, m]) => a + n * m, 0) / 60,
    after = s.saving.reduce((a, [n, , m]) => a + n * m, 0) / 60,
    delta = before - after
  return (
    <>
      <PageTitle
        title="Estimación de ahorro"
        sub="Supuestos editables para la reunión. Los tiempos representan estimaciones sin medición operativa."
      />
      <Summary
        items={[
          ['Ahorro mensual', delta.toFixed(1) + ' h'],
          ['Ahorro anual', (delta * 12).toFixed(1) + ' h'],
          ['Jornadas de 8 h / mes', (delta / 8).toFixed(2)],
          [
            'Reducción',
            (before ? (100 * delta) / before : 0).toFixed(1) + ' %',
          ],
        ]}
      />
      <Table
        title="Supuestos de trabajo"
        hideTools
        cols={[
          'Tarea',
          'Cantidad mensual',
          'Minutos actuales',
          'Minutos con ERP',
        ]}
        rows={s.saving.map((row, i) =>
          recordRow(
            names[i],
            [names[i], ...row.map(String)],
            Object.fromEntries(
              row.map((v, j) => [
                j + 1,
                <input
                  aria-label={names[i] + ' ' + ['cantidad', 'actual', 'ERP'][j]}
                  type="number"
                  min="0"
                  value={v}
                  onChange={(e) =>
                    change((d) => {
                      d.saving[i][j] = Math.max(0, Number(e.target.value))
                    })
                  }
                />,
              ]),
            ),
          ),
        )}
      />
      <p className="muted">
        Tiempo mensual actual {before.toFixed(2)} h · Tiempo mensual estimado
        con ERP {after.toFixed(2)} h
      </p>
    </>
  )
}
export function Reports() {
  const { s } = useERP()
  const loc = useLocation()
  const params = new URLSearchParams(loc.search)
  const [tab, T] = useState(
    params.get('vista') === 'cobros' ? 'Cobros por mes' : 'Antigüedad',
  )
  const [period, P] = useState(() =>
    params.has('desde') ? periodFromQuery(params) : defaultPeriod(),
  )
  const [origin, O] = useState('')
  const range = rangeFor(period, CUT)
  const selected = periodMetrics(s, range, origin)
  const fmt = (amount: number) => money(amount, s.currency)
  const annual = YEAR_OPTIONS.map((year) => {
    const interval = rangeFor(defaultPeriod(year), CUT)
    return { year, interval, report: periodMetrics(s, interval, origin) }
  })
  const maxAnnual = Math.max(
    1,
    ...annual.flatMap(({ report }) => [report.invoiceTotal, report.cashTotal]),
  )
  const title = tab === 'Alquileres activos' ? 'Vigencia al cierre' : tab
  return (
    <>
      <PageTitle
        title="Reportes"
        sub="Consulta y exporta movimientos del periodo y saldos al cierre."
        actions={
          <Link className="button" to="/ahorro">
            Estimación de ahorro <ChevronRight size={15} />
          </Link>
        }
      />
      <Tabs
        items={[
          'Antigüedad',
          'Comparativo anual',
          'Cobros por mes',
          'Facturación por cliente',
          'Alquileres activos',
          'Próximos a finalizar',
          'Utilización',
          'Mantenimiento',
        ]}
        value={tab}
        set={T}
      />
      <div className="actions wrap">
        {tab !== 'Comparativo anual' && (
          <PeriodPicker
            value={period}
            change={P}
            cutoff
            label="Periodo del reporte"
          />
        )}
        <label className="selectbox">
          Moneda original
          <select
            aria-label="Filtrar por moneda original"
            value={origin}
            onChange={(e) => O(e.target.value)}
          >
            <option value="">Todas</option>
            <option>USD</option>
            <option>PEN</option>
          </select>
        </label>
      </div>
      {tab === 'Comparativo anual' ? (
        <>
          <section className="panel">
            <div className="section-head">
              <h2>Facturación y cobro neto por año</h2>
              <span>{s.currency}</span>
            </div>
            <div className="aging report-trend">
              {annual.map(({ year, report }) => (
                <div key={year}>
                  <span>
                    {year}
                    {year === CUT.slice(0, 4) ? ' al corte' : ''}
                  </span>
                  <span className="report-bars">
                    <i title={'Facturado ' + fmt(report.invoiceTotal)}>
                      <b
                        style={{
                          width: (100 * report.invoiceTotal) / maxAnnual + '%',
                        }}
                      />
                    </i>
                    <i title={'Cobro neto ' + fmt(report.cashTotal)}>
                      <b
                        style={{
                          width:
                            (100 * Math.max(0, report.cashTotal)) / maxAnnual +
                            '%',
                        }}
                      />
                    </i>
                  </span>
                  <strong>
                    {fmt(report.invoiceTotal)}
                    <small>{fmt(report.cashTotal)}</small>
                  </strong>
                </div>
              ))}
            </div>
          </section>
          <Table
            title="Comparación anual"
            cols={[
              'Año',
              'Facturado ' + s.currency,
              'Cobrado neto ' + s.currency,
              'Facturas',
              'Contratos entregados',
              'Clientes atendidos',
              'Utilización',
              'Por cobrar al cierre',
              'Vencido al cierre',
              'Servicios realizados',
              'Documentos',
            ]}
            rows={annual.map(({ year, interval, report: r }) =>
              recordRow(
                year,
                [
                  year + (year === CUT.slice(0, 4) ? ' al ' + date(CUT) : ''),
                  fmt(r.invoiceTotal),
                  fmt(r.cashTotal),
                  String(r.invoices.length),
                  String(r.rentals.length),
                  String(r.clients.size),
                  r.utilization.toFixed(1) + ' %',
                  fmt(r.balances.balance),
                  fmt(r.balances.late),
                  String(r.services.length),
                  String(r.docs.length),
                ],
                {
                  3: (
                    <Link
                      to={
                        '/facturas?' +
                        rangeQuery(interval) +
                        '&emitidas=1&corte=' +
                        interval.to
                      }
                    >
                      {r.invoices.length}
                    </Link>
                  ),
                },
              ),
            )}
          />
        </>
      ) : tab === 'Alquileres activos' || tab === 'Próximos a finalizar' ? (
        <>
          <p className="muted">
            {title} · {date(range.to)} · La columna de estado refleja el corte
            de la demo.
          </p>
          <RecordTable
            kind="alquileres"
            ids={s.rentals
              .filter(
                (r) =>
                  (!origin || r.currency === origin) &&
                  activeAt(r, range.to) &&
                  (tab === 'Alquileres activos' ||
                    days(range.to, r.end) <= s.notice),
              )
              .map((r) => r.id)}
          />
        </>
      ) : tab === 'Utilización' ? (
        <>
          <Summary
            items={[
              [
                'Días-equipo alquilados / días calendario',
                selected.utilization.toFixed(1) + ' %',
              ],
              ['Alquileres vigentes al cierre', String(selected.active)],
            ]}
          />
          <p className="muted">Estado de las unidades al corte de la demo</p>
          <RecordTable kind="equipos" />
        </>
      ) : tab === 'Mantenimiento' ? (
        <RecordTable
          kind="servicios"
          selectedRange={range}
          ids={s.services
            .filter((v) => v.kind.includes('Mantenimiento'))
            .map((v) => v.id)}
        />
      ) : (
        <Table
          key={tab}
          title={tab}
          cols={[
            tab === 'Antigüedad'
              ? 'Rango'
              : tab === 'Cobros por mes'
                ? 'Periodo'
                : 'Cliente',
            'Importe ' + s.currency,
          ]}
          rows={
            tab === 'Antigüedad'
              ? viewAging(selected.rows, s).map(({ label, amount }) =>
                  recordRow(label, [label, fmt(amount)]),
                )
              : tab === 'Cobros por mes'
                ? periodBuckets(period, range).map((bucket) =>
                    recordRow(bucket.from, [
                      bucket.label,
                      fmt(
                        sumMoney(
                          selected.cash.filter((p) => inside(p.on, bucket)),
                          s,
                        ),
                      ),
                    ]),
                  )
                : s.customers.map((c) =>
                    recordRow(
                      c.id,
                      [
                        c.name,
                        fmt(
                          sumMoney(
                            selected.invoices.filter(
                              (i) => i.customer === c.id,
                            ),
                            s,
                          ),
                        ),
                      ],
                      { 0: ref('clientes', c.id, c.name) },
                    ),
                  )
          }
        />
      )}
      {tab === 'Antigüedad' && (
        <details className="panel">
          <summary>Cuotas pendientes al {date(range.to)}</summary>
          <DueTable
            rows={selected.rows.filter((row) => row.balance > 0)}
            readOnly
            asOf={range.to}
          />
        </details>
      )}
      {tab === 'Cobros por mes' && (
        <Table
          title="Movimientos de cobro"
          cols={[
            'Pago',
            'Fecha',
            'Movimiento',
            'Empresa',
            'Importe ' + s.currency,
            'Moneda original',
          ]}
          rows={selected.cash.map((m) =>
            recordRow(
              m.id + m.movement,
              [
                m.id,
                date(m.on),
                m.movement,
                customerName(s, m.customer),
                viewMoney(s, m.amount, m.currency),
                m.currency,
              ],
              { 0: ref('pagos', m.id) },
            ),
          )}
        />
      )}
    </>
  )
}
