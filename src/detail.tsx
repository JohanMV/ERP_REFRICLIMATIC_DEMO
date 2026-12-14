import { documentText } from './pdf'
import { useState } from 'react'
import { Portfolio, Cycle } from './expediente'
import { operation } from './operation'
import { Link } from 'react-router-dom'
import { ArrowLeft, Plus, Paperclip, Snowflake } from 'lucide-react'
import {
  CUT,
  date,
  get,
  ledger,
  modelOf,
  money,
  isIssued,
  serviceState,
  quoteState,
  rentalState,
  total,
  unitState,
} from './domain'
import type { Doc } from './domain'
import { DEMO_NOTICE, sumMoney, viewMoney, viewTotals } from './money-view'
import { presetById } from './customer-presets'
import { Badge, PageTitle, Summary, Tabs, Table, useERP } from './ui'
import type { Action } from './ui'
import {
  Docs,
  DueTable,
  RecordTable,
  Timeline,
  customerName,
  recordRow,
} from './records'
export function Detail({ kind, id }: { kind: string; id: string }) {
  const { s, open, notify } = useERP(),
    [tab, T] = useState(kind === 'clientes' ? 'Vista integral' : 'Resumen')
  const client =
      kind === 'clientes' ? s.customers.find((x) => x.id === id) : undefined,
    inv = kind === 'facturas' ? s.invoices.find((x) => x.id === id) : undefined,
    p = kind === 'pagos' ? s.payments.find((x) => x.id === id) : undefined,
    q = kind === 'cotizaciones' ? s.quotes.find((x) => x.id === id) : undefined,
    unit = kind === 'equipos' ? s.units.find((x) => x.id === id) : undefined,
    v = kind === 'servicios' ? s.services.find((x) => x.id === id) : undefined,
    r = kind === 'alquileres' ? s.rentals.find((x) => x.id === id) : undefined
  if (!(client || inv || p || q || unit || v || r))
    return (
      <>
        <h1>Registro no encontrado</h1>
        <Link to="/dashboard">Volver al panel</Link>
      </>
    )
  const customer =
      client?.id ||
      inv?.customer ||
      q?.customer ||
      p?.customer ||
      r?.customer ||
      v?.customer ||
      '',
    rental = r?.id || inv?.rental || v?.rental || '',
    originalCurrency =
      inv?.currency || r?.currency || p?.currency || q?.currency
  const rows = ledger(s).filter(
    (d) =>
      d.customer === customer &&
      (!inv || inv.id === d.invoice) &&
      (!r || r.id === d.rental),
  )
  const hasLate = rows.some((row) => row.late > 0)
  const hasBalance = rows.some((row) => row.balance > 0)
  const sum = viewTotals(rows, s),
    items = s.docs.filter((d) =>
      client
        ? d.customer === id
        : inv
          ? d.invoices.includes(id)
          : r
            ? d.rental === id ||
              d.invoices.some((i) => get(s.invoices, i).rental === id)
            : p
              ? d.payment === id
              : q
                ? d.quote === id
                : v
                  ? d.service === id
                  : unit
                    ? s.rentals.some(
                        (rental) =>
                          rental.assigned.includes(unit.id) &&
                          (rental.id === d.rental ||
                            d.invoices.some(
                              (invoice) =>
                                get(s.invoices, invoice).rental === rental.id,
                            )),
                      ) ||
                      s.services.some(
                        (service) =>
                          service.id === d.service && service.unit === unit.id,
                      )
                    : false,
    )
  const title = client?.name || id
  const state = r
    ? rentalState(r)
    : p
      ? p.status
      : q
        ? quoteState(q)
        : unit
          ? unitState(s, unit)
          : v
            ? serviceState(v)
            : inv
              ? !isIssued(inv)
                ? inv.docState!
                : hasLate
                  ? 'Vencida'
                  : hasBalance
                    ? 'Pendiente'
                    : 'Pagada'
              : ''
  const actions: { name: string; a: Action }[] = []
  const add = (
    name: string,
    kind: Action['kind'],
    more: Partial<Action> = {},
  ) =>
    actions.push({
      name,
      a: {
        kind,
        id,
        customer,
        rental,
        invoice: inv?.id,
        payment: p?.id,
        service: v?.id,
        ...more,
      },
    })
  if (client) {
    add('Nueva cotización', 'quote')
    add('Editar cliente', 'customer')
  }
  if (q) {
    if (q.status === 'Borrador' || q.status === 'Enviada')
      add('Actualizar cotización', 'quoteStatus')
    if (q.status === 'Aceptada' && !s.rentals.some((r) => r.quote === q.id))
      add('Crear contrato', 'contract')
  }
  if (r && !r.cancelReason) {
    if (!r.delivered) add('Cancelar contrato', 'cancelRental')
    if (!r.assigned.length) add('Reservar equipos', 'reserve')
    else if (!r.delivered) add('Registrar entrega', 'deliver')
    else if (!r.returned) {
      add('Emitir factura', 'invoice')
      add('Renovar', 'renew')
      add('Registrar devolución', 'return')
      if (!r.pickup) add('Coordinar recojo', 'pickup')
    }
  }
  if ((client || inv || r) && hasBalance) {
    add('Registrar abono', 'pay')
    add('Crear compromiso', 'promise')
    add('Registrar gestión', 'activity')
  }
  if (p?.status === 'Pendiente') add('Confirmar pago', 'confirm')
  if (p?.status === 'Confirmado') add('Revertir pago', 'reverse')
  if (
    v &&
    !v.cancelReason &&
    !v.done &&
    v.kind !== 'Entrega' &&
    v.kind !== 'Recojo'
  ) {
    add('Completar servicio', 'finish')
    add('Actualizar orden', 'serviceStatus')
  }
  if (inv && inv.docState !== 'Anulada')
    add(
      inv.docState === 'Borrador' ? 'Emitir borrador' : 'Anular factura',
      'invoiceStatus',
    )
  const tabs = client
    ? [
        'Vista integral',
        'Datos',
        'Contactos',
        'Cotizaciones',
        'Contratos',
        'Cuotas',
        'Facturas',
        'Pagos',
        'Compromisos',
        'Documentos',
        'Auditoría',
      ]
    : r
      ? [
          'Resumen',
          'Cuotas',
          'Facturas',
          'Pagos',
          'Compromisos',
          'Documentos',
          'Servicios',
          'Historial',
        ]
      : inv
        ? [
            'Resumen',
            'Cuotas',
            'Pagos',
            'Compromisos',
            'Documentos',
            'Historial',
          ]
        : unit
          ? ['Resumen', 'Contratos', 'Servicios', 'Documentos']
          : ['Resumen', 'Documentos', 'Historial']
  const contracted = sumMoney(
    r
      ? [r]
      : inv
        ? [get(s.rentals, inv.rental)]
        : s.rentals.filter(
            (item) => item.customer === customer && !item.cancelReason,
          ),
    s,
  )
  const properties: [string, React.ReactNode][] = []
  const prop = (k: string, val: React.ReactNode) => properties.push([k, val])
  if (customer && !client)
    prop(
      'Cliente',
      <Link to={'/clientes/' + customer}>{customerName(s, customer)}</Link>,
    )
  if (rental && !r)
    prop('Contrato', <Link to={'/alquileres/' + rental}>{rental}</Link>)
  if (originalCurrency) prop('Moneda original', originalCurrency)
  if (presetById.get(customer)?.illustrative)
    prop(
      'Referencia empresarial',
      'Marca ilustrativa · vínculo comercial sin confirmar',
    )
  if (client) {
    prop(
      'Equipos en alquiler',
      s.rentals
        .filter(
          (rr) => rr.customer === client.id && rr.delivered && !rr.returned,
        )
        .flatMap((rr) => rr.assigned)
        .map((id) => (
          <Link key={id} to={'/equipos/' + id}>
            {id}{' '}
          </Link>
        )),
    )
    prop('Identificador', client.tax)
    prop('Sector', client.sector)
    prop('Ubicación simulada', client.place)
    prop('Fecha de alta', date(client.since))
  }
  if (r || q) {
    const z = (r || q)!
    prop('Modelo de chiller', modelOf(z.model).name)
    prop('Ubicación', z.place)
    prop('Condiciones acordadas', z.terms)
    prop(
      'Cantidad y duración',
      z.units + ' unidad(es) · ' + z.cycles + ' periodo(s) de alquiler',
    )
    if (q) {
      prop('Oferta', viewMoney(s, q.amount, q.currency))
      prop(
        'Tarifa por unidad y periodo de alquiler',
        viewMoney(s, q.price, q.currency),
      )
      prop('Vigencia', date(q.issued) + ' — ' + date(q.until))
      const linked = s.rentals.find((r) => r.quote === q.id)
      if (linked)
        prop(
          'Contrato creado',
          <Link to={'/alquileres/' + linked.id}>{linked.id}</Link>,
        )
    }
    if (r) {
      prop('Periodo previsto', date(r.start) + ' — ' + date(r.end))
      prop(
        'Entrega / devolución',
        (r.delivered ? date(r.delivered) : 'Pendiente') +
          ' / ' +
          (r.returned ? date(r.returned) : 'Pendiente'),
      )
      prop(
        'Unidades asignadas',
        r.assigned.map((u) => (
          <Link key={u} to={'/equipos/' + u}>
            {u}{' '}
          </Link>
        )),
      )
      prop('Revisión', r.revision)
      const offer = s.quotes.find((quote) => quote.id === r.quote)
      if (offer) {
        prop(
          'Tarifa cotizada por unidad y periodo de alquiler',
          viewMoney(s, offer.price, offer.currency),
        )
        prop(
          'Cotización',
          <Link to={'/cotizaciones/' + r.quote}>{r.quote}</Link>,
        )
      }
    }
  }
  if (r?.cancelReason) prop('Motivo de cancelación', r.cancelReason)
  if (r?.pickup) prop('Recojo coordinado', date(r.pickup))
  if (r?.plannedStart) prop('Inicio previsto original', date(r.plannedStart))
  if (inv) {
    prop('Estado documental', inv.docState || 'Emitida')
    if (inv.voidReason) prop('Anulación', inv.voidReason)
    prop('Emisión', date(inv.issued))
    prop('Periodo', date(inv.from) + ' — ' + date(inv.to))
    prop('Concepto', inv.concept)
  }
  if (unit) {
    const m = modelOf(unit.model)
    prop('Modelo', m.name)
    prop('Capacidad / voltaje', m.ton + ' TON · ' + m.volts + ' V')
    prop('Refrigerante / condensación', m.gas + ' · Aire')
    prop('Dimensiones', m.dims.join(' × ') + ' cm')
    prop('Peso', m.kg.toLocaleString('es-PE') + ' kg')
    prop('Serie', unit.serial)
  }
  if (v) {
    prop('Operación', v.kind)
    prop('Prioridad', v.priority || 'Normal')
    prop('Unidad', <Link to={'/equipos/' + v.unit}>{v.unit}</Link>)
    prop('Programación', date(v.on))
    prop('Responsable', v.agent)
    prop('Observaciones', v.note)
    if (v.cancelReason) prop('Cancelación', v.cancelReason)
  }
  if (p) {
    prop('Importe', viewMoney(s, p.amount, p.currency))
    prop('Fecha efectiva', date(p.on))
    prop('Registro', date(p.recorded) + ' · ' + p.actor)
    prop('Medio de pago', p.method)
    prop('Referencia', p.ref)
    prop('Nota', p.note || '—')
    if (p.reason) prop('Motivo de reversión', p.reason)
  }
  const extra = (
    <button
      onClick={() =>
        open({
          kind: 'attach',
          customer,
          rental,
          invoice: inv?.id,
          payment: p?.id,
          service: v?.id,
          id: q?.id,
        })
      }
    >
      <Paperclip size={14} />
      Adjuntar PDF
    </button>
  )
  const related = [
    id,
    ...items.map((d) => d.id),
    ...rows.map((d) => d.invoice),
    ...s.promises
      .filter((p) => rows.some((d) => d.id === p.due))
      .map((p) => p.id),
    ...s.payments
      .filter((p) => p.alloc.some((a) => rows.some((d) => d.id === a.due)))
      .map((p) => p.id),
  ]
  return (
    <>
      <Link className="back" to={'/' + (p ? 'cobranzas/pagos' : kind)}>
        <ArrowLeft size={14} />
        Volver al listado
      </Link>
      <PageTitle
        title={title}
        sub={
          client
            ? [id, client.tax, client.sector, client.contacts[0]?.name]
                .filter(Boolean)
                .join(' · ')
            : unit
              ? modelOf(unit.model).name
              : customerName(s, customer)
        }
        actions={
          client ? (
            <Badge>
              {hasLate
                ? 'Mora pendiente'
                : s.rentals.some(
                      (x) => x.customer === id && x.delivered && !x.returned,
                    )
                  ? 'Activo'
                  : s.rentals.some(
                        (x) =>
                          x.customer === id && rentalState(x) === 'Reservado',
                      )
                    ? 'Reservado'
                    : hasBalance
                      ? 'Pendiente'
                      : 'Al día'}
            </Badge>
          ) : (
            state && <Badge>{state}</Badge>
          )
        }
      />
      <div className="actions wrap">
        {actions.map((a, i) => (
          <button
            key={a.name}
            className={i === 0 ? 'primary' : ''}
            onClick={() => open(a.a)}
          >
            {i === 0 && <Plus size={15} />} {a.name}
          </button>
        ))}
        {inv && hasBalance && (
          <button
            onClick={() =>
              void navigator.clipboard
                .writeText(
                  DEMO_NOTICE +
                    '\n\nEstimados ' +
                    customerName(s, customer) +
                    ', al ' +
                    date(CUT) +
                    ' el saldo de ' +
                    id +
                    ' es ' +
                    money(total(rows).balance, inv.currency) +
                    '. Agradeceremos confirmar su fecha de pago.',
                )
                .then(
                  () => notify('Recordatorio copiado.'),
                  () => notify('El navegador bloqueó el portapapeles.'),
                )
            }
          >
            Copiar recordatorio
          </button>
        )}
      </div>
      <Tabs items={tabs} value={tab} set={T} />
      {tab === 'Vista integral' && client ? (
        <Portfolio client={client} rows={rows} />
      ) : tab === 'Resumen' || tab === 'Datos' ? (
        <>
          {(client || r || inv) && (
            <>
              <Summary
                items={(
                  [
                    ...(r && contracted === sum.amount
                      ? [['Contratado y facturado', contracted]]
                      : [
                          ['Contratado', contracted],
                          ['Facturado', sum.amount],
                        ]),
                    ...((r || client) && contracted > sum.amount
                      ? [['Por facturar', Math.max(0, contracted - sum.amount)]]
                      : []),
                    ['Cobrado', sum.collected],
                    ['Pendiente', sum.balance],
                    ['Vencido', sum.late],
                    ['Por vencer', sum.future],
                  ] as [string, number][]
                ).map(([k, n]) => [k, money(n, s.currency)])}
              />
            </>
          )}
          {(inv || r || client) && sum.amount > 0 && (
            <p className="muted">
              Cobrado sobre facturación emitida ·{' '}
              {sum.collectedPercent.toFixed(2)} %
            </p>
          )}
          <section className="panel">
            <div className="section-head">
              <h2>
                Datos del{' '}
                {client ? 'cliente' : unit ? 'equipo' : p ? 'pago' : 'registro'}
              </h2>
            </div>
            <dl className="props">
              {properties.map(([k, val]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
          </section>
          {r && (
            <section className="panel">
              <Cycle op={operation(s, rows, r)} />
            </section>
          )}
          {inv && <DueTable rows={rows} />}{' '}
          {p && (
            <>
              <Table
                title="Imputaciones del pago"
                hideTools
                cols={['Factura', 'Cuota', 'Vencimiento', 'Importe']}
                rows={p.alloc.map((a) => {
                  const d = get(s.dues, a.due)
                  return recordRow(
                    a.due,
                    [
                      d.invoice,
                      String(d.n),
                      date(d.due),
                      viewMoney(s, a.amount, p.currency),
                    ],
                    {
                      0: <Link to={'/facturas/' + d.invoice}>{d.invoice}</Link>,
                    },
                  )
                })}
              />
              <Docs items={items} extra={extra} />
            </>
          )}
        </>
      ) : tab === 'Documentos' ? (
        <Docs items={items} extra={unit ? undefined : extra} />
      ) : tab === 'Historial' || tab === 'Auditoría' ? (
        <Timeline customer={customer} entities={client ? undefined : related} />
      ) : tab === 'Cuotas' ? (
        <DueTable rows={rows} />
      ) : tab === 'Contactos' && client ? (
        <Table
          title="Contactos"
          cols={['Nombre', 'Cargo', 'Correo']}
          rows={client.contacts.map((c, i) =>
            recordRow(String(i), [c.name, c.role, c.email]),
          )}
        />
      ) : (
        <RecordTable
          kind={tab === 'Contratos' ? 'alquileres' : tab.toLowerCase()}
          customer={customer}
          rental={rental}
          invoice={inv?.id}
          unit={unit?.id}
        />
      )}
    </>
  )
}
export function Sheet({ doc }: { doc: Doc }) {
  const { s } = useERP(),
    p = doc.payment && get(s.payments, doc.payment),
    invoice =
      doc.kind === 'Factura de alquiler' && doc.invoices.length
        ? get(s.invoices, doc.invoices[0])
        : undefined
  return (
    <article className="sheet">
      <div className="paper-brand">
        <Snowflake size={32} />
        <div>
          <b>REFRICLIMATIC</b>
          <small>S.A.C. · Soluciones de refrigeración</small>
        </div>
        <strong>DEMO</strong>
      </div>
      <h2>{doc.title.toUpperCase()}</h2>
      <p className="paper-number">
        {doc.id} {p && <Badge>{p.status}</Badge>}
        {invoice && <Badge>{invoice.docState || 'Emitida'}</Badge>}
      </p>
      <dl className="props">
        {doc.fields.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {doc.amount && (
        <div className="paper-amount">
          <small>{p ? 'Importe del abono' : 'Importe total'}</small>
          <b>{doc.amount}</b>
        </div>
      )}
      <div className="paper-lines">
        {doc.lines.map(([k, v], i) => (
          <div key={i}>
            <span>{documentText(k)}</span>
            <b>{documentText(v)}</b>
          </div>
        ))}
      </div>
      {invoice?.voidReason && <p>Anulación · {invoice.voidReason}</p>}
      {p && p.reason && <p>Reversión · {p.reason}</p>}
      <footer>
        {presetById.get(doc.customer)?.illustrative && (
          <>
            <span>
              Referencia ilustrativa · Vínculo comercial sin confirmar
            </span>
            <br />
          </>
        )}
        <strong>{DEMO_NOTICE}</strong>
        <br />
        Documento de demostración. No válido para efectos tributarios ni como
        acreditación bancaria.
      </footer>
    </article>
  )
}
