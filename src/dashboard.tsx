import { deadline, promiseDelay } from './history'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowUpRight,
  ReceiptText,
  Wallet,
  Clock3,
  TriangleAlert,
  ChartNoAxesColumnIncreasing,
  ArrowRight,
  ChartPie,
  ClipboardList,
  ChevronRight,
} from 'lucide-react'
import {
  CUT,
  get,
  ledger,
  money,
  unitState,
  days,
  date,
  promiseState,
  quoteState,
  rentalState,
} from './domain'
import type { State } from './domain'
import { sumMoney, viewAging, viewMoney, viewTotals } from './money-view'
import { presetById } from './customer-presets'
import { Badge, PageTitle, Table, useERP } from './ui'
import { periodMetrics } from './history'
import {
  defaultPeriod,
  inside,
  periodBuckets,
  rangeFor,
  rangeQuery,
} from './period'
import { PeriodPicker } from './period-picker'
export const fleetColors: Record<string, string> = {
  Alquilado: '#2869b2',
  Disponible: '#50a987',
  Reservado: '#eab05b',
  'En mantenimiento': '#86abc7',
  'Fuera de servicio': '#a2adbb',
}
export function alerts(s: State) {
  const rows = ledger(s)
  return [
    ...s.promises
      .filter((p) => promiseState(s, p) === 'Incumplido')
      .map((p) => ({
        title: 'Compromiso incumplido',
        sub:
          get(s.customers, p.customer).name +
          ' · Prometido ' +
          date(p.on) +
          promiseDelay(p.on) +
          ' · ' +
          viewMoney(s, p.amount, get(s.invoices, p.invoice).currency),
        to: '/facturas/' + p.invoice,
      })),
    ...rows
      .filter((r) => r.late > 0)
      .map((r) => ({
        title: 'Cuota vencida · ' + deadline(r.due),
        sub: r.invoice + ' · ' + viewMoney(s, r.balance, r.currency),
        to: '/facturas/' + r.invoice,
      })),
    ...rows
      .filter((r) => r.balance > 0 && r.due >= CUT && days(CUT, r.due) <= 7)
      .map((r) => ({
        title: 'Próximo vencimiento',
        sub:
          r.invoice +
          ' · ' +
          deadline(r.due) +
          ' · ' +
          viewMoney(s, r.balance, r.currency),
        to: '/facturas/' + r.invoice,
      })),
    ...s.rentals
      .filter((r) => !r.returned && r.pickup)
      .map((r) => ({
        title: 'Recojo coordinado',
        sub: r.id + ' · ' + date(r.pickup!),
        to: '/alquileres/' + r.id,
      })),
    ...s.rentals
      .filter((r) => !r.returned && r.delivered && days(CUT, r.end) <= s.notice)
      .map((r) => ({
        title: 'Alquiler próximo a finalizar',
        sub: r.id + ' · ' + date(r.end),
        to: '/alquileres/' + r.id,
      })),
    ...s.services
      .filter(
        (v) =>
          !v.cancelReason && !v.done && v.on >= CUT && days(CUT, v.on) <= 7,
      )
      .map((v) => ({
        title: v.kind + ' programada',
        sub: v.unit + ' · ' + date(v.on),
        to: '/servicios/' + v.id,
      })),
    ...s.quotes
      .filter((q) => quoteState(q) === 'Enviada' && days(CUT, q.until) <= 8)
      .map((q) => ({
        title: 'Cotización próxima a vencer',
        sub: q.id + ' · ' + date(q.until),
        to: '/cotizaciones/' + q.id,
      })),
  ]
}
export function Dashboard() {
  const { s, change } = useERP(),
    nav = useNavigate(),
    c = s.currency
  const period = s.dashboardPeriod || defaultPeriod()
  const range = rangeFor(period, CUT)
  const {
    rows,
    balances: sum,
    invoices,
    cash,
    invoiceTotal: invAmt,
    cashTotal: payAmt,
    rentals,
    services,
    docs,
    active,
  } = periodMetrics(s, range)
  const query = rangeQuery(range)
  const monthly = periodBuckets(period, range).map((bucket) => ({
    ...bucket,
    inv: sumMoney(
      invoices.filter((i) => inside(i.issued, bucket)),
      s,
    ),
    pay: sumMoney(
      cash.filter((p) => inside(p.on, bucket)),
      s,
    ),
  }))
  const hasNegative = monthly.some((m) => m.pay < 0)
  const step =
    Math.max(
      1,
      Math.ceil(
        Math.max(1, ...monthly.flatMap((m) => [m.inv, Math.abs(m.pay)])) /
          4 /
          100000,
      ),
    ) * 100000
  const counts = Object.keys(fleetColors).map((k) => ({
    k,
    n: s.units.filter((u) => unitState(s, u) === k).length,
  }))
  let arc = 0
  const debt = s.customers
    .map((client) => {
      const dues = rows.filter((r) => r.customer === client.id && r.balance > 0)
      const first = [...dues].sort((a, b) => b.age - a.age)[0]
      return { client, first, ...viewTotals(dues, s) }
    })
    .filter((x) => x.first?.late > 0)
    .sort((a, b) => b.late - a.late)
  const metrics = [
    {
      name: 'Facturado',
      value: invAmt,
      context: invoices.length + ' facturas emitidas',
      icon: ReceiptText,
      tone: 'blue',
      to: '/facturas?' + query + '&emitidas=1&corte=' + range.to,
    },
    {
      name: 'Cobrado',
      value: payAmt,
      context: cash.length + ' movimientos netos',
      icon: Wallet,
      tone: 'green',
      to: '/reportes?vista=cobros&' + query,
    },
    {
      name: 'Por cobrar',
      value: sum.balance,
      context: rows.filter((r) => r.balance > 0).length + ' cuotas pendientes',
      icon: Clock3,
      tone: 'amber',
      to: '/cobranzas?corte=' + range.to,
    },
    {
      name: 'Cartera vencida',
      value: sum.late,
      context: debt.length + ' clientes con mora',
      icon: TriangleAlert,
      tone: 'red',
      to: '/cobranzas?estado=Vencida&corte=' + range.to,
    },
  ]
  return (
    <>
      <PageTitle
        title="Panel general"
        sub={
          'Movimientos del ' +
          date(range.from) +
          ' al ' +
          date(range.to) +
          ' · cartera al cierre'
        }
        actions={
          <PeriodPicker
            value={period}
            cutoff
            change={(value) =>
              change((draft) => {
                draft.dashboardPeriod = value
              })
            }
          />
        }
      />
      <div className="kpis">
        {metrics.map((m) => (
          <Link to={m.to} className="kpi" key={m.name}>
            <div className="kpi-head">
              <span className={'icon-tile ' + m.tone}>
                <m.icon size={18} />
              </span>
              <span>{m.name}</span>
              <ArrowUpRight size={14} className="subtle" />
            </div>
            <strong>{money(m.value, c)}</strong>
            <small>
              <i className={'dot ' + m.tone} />
              {m.context}
            </small>
          </Link>
        ))}
      </div>
      <p className="muted historical-activity">
        {rentals.length} entregas de contratos · {services.length} servicios
        realizados · {docs.length} documentos generados · {active} alquileres
        vigentes al cierre
      </p>
      <div className="chart-grid">
        <section className="panel">
          <div className="section-head">
            <div className="panel-heading">
              <ChartNoAxesColumnIncreasing />
              <h2>Facturación y cobros</h2>
            </div>
            <span className="unit-label">{c}</span>
          </div>
          <div className="bar-content">
            <div className="legend">
              <span>
                <i style={{ background: '#2869b2' }} />
                Facturado
              </span>
              <span>
                <i style={{ background: '#87bfa8' }} />
                Cobrado
              </span>
            </div>
            <div className="bar-chart">
              <div className="axis">
                {(hasNegative ? [4, 2, 0, -2, -4] : [4, 3, 2, 1, 0]).map(
                  (i) => (
                    <span key={i}>
                      {((step * i) / 100000).toLocaleString('es-PE')} mil
                    </span>
                  ),
                )}
              </div>
              <div className="plot">
                <div className="grid-lines">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <i key={i} />
                  ))}
                </div>
                <div className="bars">
                  {monthly.map((m) => (
                    <button
                      key={m.from}
                      title={
                        m.label +
                        ' · Facturado ' +
                        money(m.inv, c) +
                        ' · Cobrado ' +
                        money(m.pay, c)
                      }
                      aria-label={'Facturación de ' + m.label}
                      onClick={() =>
                        nav(
                          '/facturas?' +
                            rangeQuery(m) +
                            '&emitidas=1&corte=' +
                            range.to,
                        )
                      }
                    >
                      <i
                        style={{
                          height:
                            (m.inv / step) * (hasNegative ? 12.5 : 25) + '%',
                          ...(hasNegative
                            ? { position: 'relative', bottom: '50%' }
                            : {}),
                        }}
                      />
                      <i
                        style={{
                          height:
                            (Math.abs(m.pay) / step) *
                              (hasNegative ? 12.5 : 25) +
                            '%',
                          ...(hasNegative
                            ? {
                                position: 'relative',
                                bottom: '50%',
                                transform:
                                  m.pay < 0 ? 'translateY(100%)' : undefined,
                              }
                            : {}),
                        }}
                      />
                      <small>{m.label}</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
        <section className="panel">
          <div className="section-head">
            <div className="panel-heading">
              <ChartPie />
              <h2>Estado de la flota actual</h2>
            </div>
            <Link className="icon" aria-label="Ver equipos" to="/equipos">
              <ArrowUpRight size={16} />
            </Link>
          </div>
          <div className="fleet-chart">
            <div className="donut">
              <svg
                viewBox="0 0 120 120"
                aria-label="Distribución de unidades por estado"
              >
                {counts
                  .filter((v) => v.n > 0)
                  .map((v) => {
                    const start = arc,
                      len = (v.n / s.units.length) * 100
                    arc += len
                    return (
                      <circle
                        key={v.k}
                        cx="60"
                        cy="60"
                        r="49"
                        pathLength="100"
                        fill="none"
                        stroke={fleetColors[v.k]}
                        strokeWidth="12"
                        strokeDasharray={len - 0.9 + ' ' + (100 - len + 0.9)}
                        strokeDashoffset={-start}
                        transform="rotate(-90 60 60)"
                      />
                    )
                  })}
              </svg>
              <div>
                <b>{s.units.length}</b>
                <small>Unidades</small>
              </div>
            </div>
            <div className="fleet-list">
              {counts.map((v) => (
                <Link
                  key={v.k}
                  to={'/equipos?estado=' + encodeURIComponent(v.k)}
                >
                  <i style={{ background: fleetColors[v.k] }} />
                  {v.k}
                  <b>{v.n}</b>
                </Link>
              ))}
            </div>
          </div>
          <div className="panel-foot">
            <span className="dot green" />
            {counts.find((v) => v.k === 'Disponible')?.n} unidades disponibles
            <Link to="/calendario">
              Ver calendario <ArrowRight size={13} />
            </Link>
          </div>
        </section>
      </div>
      <Table
        title="Cobranzas prioritarias"
        cols={[
          'Cliente',
          'Contrato',
          'Saldo pendiente',
          'Saldo vencido',
          'Vencimiento más antiguo',
          'Estado',
          '',
        ]}
        extra={
          <Link className="text-button" to={'/cobranzas?corte=' + range.to}>
            Ver cartera <ArrowRight size={14} />
          </Link>
        }
        hideTools
        rows={debt.map(({ client, first, balance, late }, i) => ({
          id: client.id,
          values: [
            client.name,
            first.rental,
            String(balance),
            String(late),
            String(first.age),
            'Vencida',
            '',
          ],
          cells: [
            <Link className="customer-cell" to={'/clientes/' + client.id}>
              <span className={'initial shade' + (i % 4)}>
                {client.name
                  .split(' ')
                  .filter((a) => a.length > 3)
                  .slice(0, 2)
                  .map((a) => a[0].toUpperCase())
                  .join('')}
              </span>
              <span>
                {client.name}
                <small>
                  {client.id}
                  {presetById.get(client.id)?.illustrative
                    ? ' · Referencia ilustrativa'
                    : ''}
                </small>
              </span>
            </Link>,
            <Link className="ref" to={'/alquileres/' + first.rental}>
              {first.rental}
            </Link>,
            money(balance, c),
            <b className="negative">{money(late, c)}</b>,
            deadline(first.due, range.to),
            <Badge>Vencida</Badge>,
            <Link
              className="icon"
              aria-label={'Abrir ' + client.name}
              to={'/facturas/' + first.invoice}
            >
              <ChevronRight size={16} />
            </Link>,
          ],
        }))}
      />
      <div className="chart-grid">
        <section className="panel">
          <div className="section-head">
            <h2>Antigüedad de la cartera</h2>
            <Link className="text-button" to={'/reportes?' + query}>
              Ver reporte <ArrowRight size={14} />
            </Link>
          </div>
          <div className="aging">
            {viewAging(rows, s).map(({ label: k, amount: value }) => {
              return (
                <div key={k}>
                  <span>{k}</span>
                  <i>
                    <b
                      style={{
                        width:
                          (sum.balance ? (100 * value) / sum.balance : 0) + '%',
                      }}
                    />
                  </i>
                  <strong>{money(value, c)}</strong>
                </div>
              )
            })}
          </div>
        </section>
        <section className="panel">
          <div className="section-head">
            <h2>Seguimiento operativo actual</h2>
          </div>
          <div className="follow-list">
            <Link to="/alquileres?estado=Activo">
              Alquileres activos{' '}
              <b>
                {s.rentals.filter((r) => rentalState(r) === 'Activo').length}
              </b>
            </Link>
            <Link to="/cobranzas/compromisos?estado=Pendiente">
              Compromisos pendientes{' '}
              <b>
                {
                  s.promises.filter((p) => promiseState(s, p) === 'Pendiente')
                    .length
                }
              </b>
            </Link>
            <Link to="/cobranzas/compromisos?estado=Incumplido">
              Compromisos incumplidos{' '}
              <b>
                {
                  s.promises.filter((p) => promiseState(s, p) === 'Incumplido')
                    .length
                }
              </b>
            </Link>
          </div>
        </section>
      </div>
      <section className="panel">
        <div className="section-head">
          <div className="panel-heading">
            <ClipboardList />
            <h2>Alertas y próximos eventos</h2>
          </div>
        </div>
        <div className="event-grid">
          {alerts(s)
            .slice(0, 8)
            .map((a, i) => (
              <Link key={i} to={a.to}>
                <strong>{a.title}</strong>
                <small>{a.sub}</small>
                <ChevronRight size={15} />
              </Link>
            ))}
        </div>
      </section>
    </>
  )
}
