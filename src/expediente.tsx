import { dueCaption, paymentDatesAt, promiseDelay } from './history'
import type { Stage } from './operation'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown,
  Download,
  FileText,
  Snowflake,
  SlidersHorizontal,
  Truck,
  Wallet,
  CalendarClock,
  Search,
  Paperclip,
} from 'lucide-react'
import { CUT, date, days, money, promiseState } from './domain'
import type { Customer, Ledger } from './domain'
import { Badge, useERP } from './ui'
import { sumMoney, viewMoney, viewTotals } from './money-view'
import { operation, stages } from './operation'
import type { Operation } from './operation'
import { PeriodPicker } from './period-picker'
import { defaultPeriod, inside, rangeFor } from './period'
import { pdf } from './pdf'
import './expediente.css'

export function Cycle({
  op,
  inPortfolio = false,
}: {
  op: Operation
  inPortfolio?: boolean
}) {
  const { s, open, view, notify } = useERP()
  const { r, rows, sum, offer } = op
  const fmt = (n: number) => money(n, s.currency)
  const commitments = s.promises.filter(
    (p) =>
      op.dues.has(p.due) &&
      ['Pendiente', 'Incumplido'].includes(promiseState(s, p)),
  )
  const steps = stages(s, op)
  const [focus, setFocus] = useState('Todo')
  const filtered = steps.filter(
    (e) =>
      focus === 'Todo' || (focus === 'Documentos' ? e.docs?.length : e.payment),
  )
  const paid = paymentDatesAt(s, CUT)
  const confirmed = op.payments.filter((p) => p.status === 'Confirmado')
  const main = [
    'Cotización aprobada',
    'Cotización',
    'Contrato de alquiler',
    'Entrega del equipo',
    'Entrega prevista',
  ]
  const invoices = filtered.filter((e) => e.invoice)
  const receipts = filtered.filter((e) => e.payment)
  const extra = filtered.filter(
    (e) =>
      !main.includes(e.title) &&
      !e.payment &&
      !e.invoice &&
      e.title !== 'Devolución del equipo',
  )
  const parts = [
    ['Cobrado', sum.collected],
    ['Vencido', sum.late],
    ['Por vencer', sum.future],
  ] as const
  function renderStage(e: Stage, index: number) {
    const Icon =
      e.tone === 'cash'
        ? Wallet
        : e.tone === 'truck'
          ? Truck
          : e.tone === 'warn' || e.on > CUT
            ? CalendarClock
            : FileText
    return (
      <div
        className={'stage ' + (e.tone || '') + (e.on > CUT ? ' upcoming' : '')}
        key={focus + e.on + e.title + index}
      >
        <Icon size={28} />
        <details open={focus !== 'Todo' || !!e.invoice || !!e.payment}>
          <summary>
            <span>
              <small>
                {date(e.on)}
                {e.on > CUT && e.status !== 'Programado' ? ' · Programado' : ''}
                {e.docs?.length
                  ? ' · ' +
                    e.docs.length +
                    (e.docs.length === 1 ? ' documento' : ' documentos')
                  : ''}
              </small>
              <strong>{e.title}</strong>
            </span>
            {e.status && <Badge>{e.status}</Badge>}
            {(!r || e.payment || e.invoice || !main.includes(e.title)) && (
              <b>{e.amount}</b>
            )}
            <ChevronDown />
          </summary>
          {e.detail.split(/\n(?=Cuota )/).map((line, index) => (
            <p key={index} className={index ? 'installment-line' : undefined}>
              {line}
            </p>
          ))}
          {e.docs?.map((d) => (
            <div className="stage-doc" key={d.id}>
              <button onClick={() => view(d.id)}>
                <FileText />
                {d.title}
              </button>
              <button
                aria-label={'Descargar ' + d.id}
                onClick={() =>
                  void pdf(s, d).catch((err) => notify(String(err)))
                }
              >
                <Download />
              </button>
            </div>
          ))}
          {e.payment && <Link to={'/pagos/' + e.payment}>Ver pago</Link>}
        </details>
      </div>
    )
  }

  function group(label: string, items: Stage[], amount: string, count: string) {
    if (!items.length) return null
    return (
      <details
        className="stage-group"
        key={focus + label}
        open={focus !== 'Todo'}
      >
        <summary>
          <span>
            <strong>{label}</strong>
            <small>{count}</small>
          </span>
          <b>{amount}</b>
          <ChevronDown />
        </summary>
        {items.map(renderStage)}
      </details>
    )
  }
  return (
    <div className="cycle">
      {r && (
        <section className="cycle-account">
          <h3>
            Estado de cuenta <Badge>{op.financial}</Badge>
          </h3>
          <div className="cycle-money">
            <span>
              Pagado<b>{fmt(sum.collected)}</b>
            </span>
            <span>
              Saldo pendiente<b>{fmt(sum.balance)}</b>
            </span>
          </div>
          {(offer?.amount !== r.amount || sumMoney([r], s) !== sum.amount) && (
            <details>
              <summary>
                Desglose de importes <ChevronDown />
              </summary>
              {offer && (
                <p>Cotizado · {viewMoney(s, offer.amount, offer.currency)}</p>
              )}
              <p>Contratado · {viewMoney(s, r.amount, r.currency)}</p>
              <p>Facturado · {fmt(sum.amount)}</p>
            </details>
          )}
          {sum.amount > 0 && (
            <>
              <div className="split-bar">
                {parts.map(([label, n]) => (
                  <i
                    key={label}
                    style={{ width: (100 * n) / sum.amount + '%' }}
                  />
                ))}
              </div>
              <div className="split-key">
                {parts.map(([label, n]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <small>{((100 * n) / sum.amount).toFixed(1)} %</small>
                    <b>{fmt(n)}</b>
                  </div>
                ))}
              </div>
              <details className="schedule">
                <summary>
                  Cuotas pactadas ({rows.length}) <ChevronDown />
                </summary>
                {rows.map((row) => (
                  <div key={row.id}>
                    <div>
                      <b>
                        Cuota {row.n} · {dueCaption(row, CUT, paid)}
                      </b>
                      <Badge>
                        {!row.balance
                          ? 'Pagada'
                          : row.late
                            ? 'Vencida'
                            : 'Por vencer'}
                      </Badge>
                    </div>
                    <small>
                      {row.invoice} · {viewMoney(s, row.amount, row.currency)}
                    </small>
                    <div>
                      Cobrado {fmt(viewTotals([row], s).collected)}{' '}
                      <b>Saldo {viewMoney(s, row.balance, row.currency)}</b>
                    </div>
                  </div>
                ))}
              </details>
            </>
          )}
          {commitments.map((p) => (
            <p className="commitment" key={p.id}>
              Compromiso de pago · {promiseState(s, p)}
              <br />
              Prometido {date(p.on)} · {viewMoney(s, p.amount, r.currency)}
              {promiseState(s, p) === 'Incumplido' && promiseDelay(p.on)}
              <br />
              Vencimiento original ·{' '}
              {date(rows.find((d) => d.id === p.due)!.due)}
            </p>
          ))}
          {inPortfolio && sum.balance > 0 && (
            <div className="actions wrap">
              {(['pay', 'activity', 'promise'] as const).map((kind, i) => (
                <button
                  key={kind}
                  className={i === 0 ? 'primary' : ''}
                  onClick={() =>
                    open({
                      kind,
                      customer: r.customer,
                      rental: r.id,
                      stay: true,
                    })
                  }
                >
                  {
                    [
                      'Registrar abono',
                      'Registrar gestión',
                      'Crear compromiso',
                    ][i]
                  }
                </button>
              ))}
            </div>
          )}
          <div className="actions wrap">
            {inPortfolio && (
              <Link to={'/alquileres/' + r.id}>Ver contrato</Link>
            )}
            <button
              onClick={() =>
                open({ kind: 'attach', customer: r.customer, rental: r.id })
              }
            >
              <Paperclip />
              Adjuntar PDF
            </button>
          </div>
        </section>
      )}
      <div className="stages">
        <div className="stage-head">
          <h3>
            {r ? 'Línea de tiempo del alquiler' : 'Historial de la cotización'}
          </h3>
          <select
            aria-label="Mostrar etapas"
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
          >
            <option>Todo</option>
            <option>Documentos</option>
            {r && <option>Pagos</option>}
          </select>
        </div>
        {!filtered.length && (
          <p className="muted">Sin registros para esta selección.</p>
        )}

        {filtered.filter((e) => main.includes(e.title)).map(renderStage)}
        {group(
          'Facturación',
          invoices,
          fmt(sum.amount),
          invoices.length === 1 ? '1 factura' : invoices.length + ' facturas',
        )}
        {group(
          'Pagos recibidos',
          receipts,
          fmt(sum.collected),
          confirmed.length +
            (confirmed.length === 1 ? ' confirmado' : ' confirmados') +
            (receipts.length !== confirmed.length
              ? ' · ' +
                (receipts.length - confirmed.length) +
                ' en revisión o revertidos'
              : ''),
        )}
        {filtered
          .filter((e) => e.title === 'Devolución del equipo')
          .map(renderStage)}
        {group(
          'Seguimiento y otros eventos',
          extra,
          '',
          extra.length === 1 ? '1 registro' : extra.length + ' registros',
        )}
        {!r && offer && (
          <Link to={'/cotizaciones/' + offer.id}>Abrir cotización</Link>
        )}
      </div>
    </div>
  )
}

function OperationCard({ op }: { op: Operation }) {
  const { s } = useERP()
  const { r, offer } = op
  const item = r || offer!
  const [expanded, setExpanded] = useState(false)
  return (
    <article className={'operation-card' + (expanded ? ' expanded' : '')}>
      <button
        className="operation-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <span className="machine">
          <Snowflake />
          <span>
            <strong>{op.equipment}</strong>
            <small>
              {op.id} ·{' '}
              {r
                ? r.assigned.join(', ') || 'Sin asignar'
                : 'Oportunidad comercial'}
            </small>
          </span>
        </span>
        <span className="op-dates">
          <small>
            {r
              ? r.returned
                ? 'Entrega y devolución'
                : r.delivered
                  ? 'Inicio y fin previsto'
                  : 'Periodo previsto'
              : 'Vigencia'}
          </small>
          {date(r?.delivered || r?.plannedStart || op.on)} —{' '}
          {date(r?.returned || r?.end || offer!.until)}
        </span>
        <span className="op-value">
          <small>{r ? 'Contratado' : 'Cotizado'}</small>
          <strong>{viewMoney(s, item.amount, item.currency)}</strong>
        </span>
        <span className="op-state">
          <Badge>{op.status}</Badge>
          {r && <Badge>{op.financial}</Badge>}
        </span>
        <ChevronDown />
      </button>
      {expanded && (
        <>
          {r && (
            <div className="op-meta">
              <span>
                {r.units} {r.units === 1 ? 'equipo' : 'equipos'} ·{' '}
                {days(r.plannedStart || r.start, r.end)} días previstos
                {r.returned &&
                  r.delivered &&
                  ' · ' + days(r.delivered, r.returned) + ' días efectivos'}
              </span>
              <span>
                Entrega · {r.delivered ? date(r.delivered) : 'Sin entregar'}
              </span>
              <span>
                Devolución · {r.returned ? date(r.returned) : 'Sin registrar'}
              </span>
              <span>{op.docs.length} documentos</span>
              {r.returned && <span>Fin previsto · {date(r.end)}</span>}
              <span>Moneda original · {r.currency}</span>
            </div>
          )}
          <Cycle op={op} inPortfolio />
        </>
      )}
    </article>
  )
}

export function Portfolio({
  client,
  rows,
}: {
  client: Customer
  rows: Ledger
}) {
  const { s, open } = useERP()
  const [period, setPeriod] = useState(defaultPeriod('all'))
  const [query, setQuery] = useState('')
  const [more, setMore] = useState(false)
  const [unit, setUnit] = useState(''),
    [status, setStatus] = useState(''),
    [financial, setFinancial] = useState('')
  const rentals = s.rentals.filter((r) => r.customer === client.id)
  const quotes = s.quotes.filter((q) => q.customer === client.id)
  const entries = [
    ...rentals.map((r) => operation(s, rows, r)),
    ...quotes
      .filter((q) => !rentals.some((r) => r.quote === q.id))
      .map((q) => operation(s, rows, undefined, q)),
  ].sort((a, b) => b.on.localeCompare(a.on))
  const units = [...new Set(rentals.flatMap((r) => r.assigned))]
  const shown = entries.filter(
    (o) =>
      (period.mode === 'all' || inside(o.on, rangeFor(period))) &&
      (!unit || o.r?.assigned.includes(unit)) &&
      (!status || o.status === status) &&
      (!financial ||
        (!!o.r &&
          (financial === 'Con deuda'
            ? o.sum.balance > 0
            : o.financial === financial))) &&
      o.search.includes(query.trim().toLowerCase()),
  )
  const active = rentals.filter(
    (r) => r.delivered && !r.returned && !r.cancelReason,
  )
  const upcoming = active.map((r) => r.pickup || r.end).sort()
  const sum = viewTotals(rows, s)
  const contracted = sumMoney(
    rentals.filter((r) => !r.cancelReason),
    s,
  )
  const values = [
    ['Cotizado', sumMoney(quotes, s)],
    ['Contratado', contracted],
    ['Facturado', sum.amount],
    ['Por facturar', Math.max(0, contracted - sum.amount)],
    ['Cobrado', sum.collected],
    ['Pendiente', sum.balance],
    ['Vencido', sum.late],
    ['Por vencer', sum.future],
  ] as const
  const reserved = entries.filter((o) => o.status === 'Reservado')
  const latest = s.events
    .filter((e) => e.customer === client.id && e.on <= CUT)
    .map((e) => e.on)
    .sort()
    .at(-1)
  const next = rows
    .filter((d) => d.balance)
    .sort((a, b) => a.due.localeCompare(b.due))[0]
  const action = next
    ? (next.late ? 'Gestionar mora · ' : 'Cobrar · ') +
      next.invoice +
      ' · ' +
      date(next.due)
    : reserved.length
      ? 'Entrega · ' + date(reserved.at(-1)!.on)
      : upcoming.length
        ? 'Revisar devolución · ' + date(upcoming[0])
        : 'Sin acciones programadas'
  return (
    <>
      <section className="portfolio panel">
        <div className="portfolio-top">
          <h2>Resumen financiero</h2>
          <small>
            Todo el historial · Al {date(CUT)} · {s.currency}
          </small>
        </div>
        <div className="summary portfolio-values">
          {values.map(([k, n]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{money(n, s.currency)}</strong>
            </div>
          ))}
        </div>
        <div className="portfolio-bottom">
          <span>
            Alquileres activos <b>{active.length}</b>
          </span>
          <span>
            Finalizados <b>{rentals.filter((r) => r.returned).length}</b>
          </span>
          <span>
            Reservas <b>{reserved.length}</b>
          </span>
          <span>
            Equipos asociados <b>{units.length}</b>
          </span>
          <span>Última actividad · {latest ? date(latest) : '—'}</span>
          {upcoming.length > 0 && (next || reserved.length > 0) && (
            <span>Próxima devolución · {date(upcoming[0])}</span>
          )}
          <strong>{action}</strong>
        </div>
      </section>
      <div className="portfolio-filters">
        <h2>Historial comercial ({shown.length})</h2>
        <label className="small-search">
          <Search size={16} />
          <input
            placeholder="Contrato, factura, pago o equipo"
            aria-label="Buscar operación"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <PeriodPicker
          value={period}
          change={setPeriod}
          label="Periodo de operaciones"
        />
        <button aria-expanded={more} onClick={() => setMore(!more)}>
          <SlidersHorizontal />
          Filtros {[unit, status, financial].filter(Boolean).length || ''}
        </button>
      </div>
      {more && (
        <div className="actions wrap">
          {(
            [
              ['Equipo', unit, setUnit, units],
              [
                'Estado operativo',
                status,
                setStatus,
                [...new Set(entries.map((o) => o.status))],
              ],
              [
                'Estado financiero',
                financial,
                setFinancial,
                [
                  'Con deuda',
                  'Vencido',
                  'Por vencer',
                  'Pagado',
                  'Sin facturar',
                ],
              ],
            ] as const
          ).map(([label, val, set, options]) => (
            <select
              key={label}
              aria-label={label}
              value={val}
              onChange={(e) => set(e.target.value)}
            >
              <option value="">{label}</option>
              {options.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ))}
        </div>
      )}
      {!shown.length && (
        <div className="empty-portfolio panel">
          <h3>
            {entries.length
              ? 'Sin coincidencias'
              : 'Este cliente aún no tiene operaciones'}
          </h3>
          {entries.length ? (
            <button
              onClick={() => {
                setPeriod(defaultPeriod('all'))
                setQuery('')
                setUnit('')
                setStatus('')
                setFinancial('')
              }}
            >
              Limpiar filtros
            </button>
          ) : (
            <button
              onClick={() => open({ kind: 'quote', customer: client.id })}
            >
              Crear primera cotización
            </button>
          )}
        </div>
      )}
      <div className="op-years">
        {[...new Set(shown.map((o) => o.on.slice(0, 4)))].map((year) => (
          <section key={year}>
            <h3>{year}</h3>
            <div>
              {shown
                .filter((o) => o.on.startsWith(year))
                .map((o) => (
                  <OperationCard key={o.id} op={o} />
                ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
