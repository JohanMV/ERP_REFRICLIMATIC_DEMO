import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, useLocation } from 'react-router-dom'
import {
  ArrowDownToLine,
  Bell,
  BookOpen,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FileText,
  FolderClosed,
  HandCoins,
  House,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Snowflake,
  UsersRound,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { CUT, date, get, requireThat } from './domain'
import type { State, Doc } from './domain'
import { Context, CurrencySwitch, Field, Modal, PageTitle, useERP } from './ui'
import { DEMO_NOTICE, RATE_SCALE, rateCaption, validRate } from './money-view'
import type { Action } from './ui'
import { clearFiles, KEY, original, readState, save } from './storage'
import { seed } from './seed'
import { pdf } from './pdf'
import { Dashboard, alerts } from './dashboard'
import { CalendarView, Lists, Reports, Savings } from './records'
import { Detail, Sheet } from './detail'
import { FormDialog } from './forms'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import './styles.css'
type NavItem = [string, string, LucideIcon]
const menu: { name: string; items: NavItem[] }[] = [
  {
    name: 'Principal',
    items: [['dashboard', 'Panel general', LayoutDashboard]],
  },
  {
    name: 'Comercial',
    items: [
      ['clientes', 'Clientes', UsersRound],
      ['cotizaciones', 'Cotizaciones', FileText],
      ['alquileres', 'Contratos y alquileres', ClipboardList],
    ],
  },
  {
    name: 'Operaciones',
    items: [
      ['equipos', 'Equipos e inventario', Warehouse],
      ['calendario', 'Calendario', CalendarDays],
      ['servicios', 'Servicios técnicos', Wrench],
    ],
  },
  {
    name: 'Finanzas',
    items: [
      ['facturas', 'Facturación', ReceiptText],
      ['cobranzas', 'Pagos y cobranzas', HandCoins],
      ['reportes', 'Reportes', ChartColumn],
    ],
  },
  {
    name: 'Administración',
    items: [
      ['documentos', 'Documentos', FolderClosed],
      ['configuracion', 'Configuración', Settings],
    ],
  },
]
function SettingsView() {
  const { s, change, open } = useERP()
  const [rate, setRate] = useState(String(s.exchangeRate / RATE_SCALE))
  return (
    <>
      <PageTitle
        title="Configuración"
        sub="Preferencias de trabajo para esta demostración local."
      />
      <section className="panel">
        <div className="section-head">
          <h2>Preferencias de la demo</h2>
        </div>
        <div className="form-grid settings">
          <Field label="Perfil simulado">
            <select
              value={s.actor}
              onChange={(e) =>
                change((d) => {
                  d.actor = e.target.value
                })
              }
            >
              <option>Ventas y contabilidad</option>
              <option>Gerencia</option>
              <option>Operaciones</option>
            </select>
          </Field>
          <form
            className="exchange-settings"
            onSubmit={(e) => {
              e.preventDefault()
              const value = Math.round(Number(rate) * RATE_SCALE)
              if (validRate(value))
                change((draft) => {
                  draft.exchangeRate = value
                })
            }}
          >
            <Field label="Tipo de cambio de demo (PEN por USD)">
              <input
                type="number"
                value={rate}
                min="0.01"
                max="100"
                step="0.0001"
                required
                onChange={(e) => setRate(e.target.value)}
              />
            </Field>
            <button type="submit">Guardar tipo de cambio</button>
            <small>{rateCaption(s.exchangeRate)} · Simulación</small>
          </form>
          {(
            [
              ['validity', 'Vigencia sugerida de cotización'],
              ['cycle', 'Días por ciclo'],
              ['notice', 'Aviso de recojo (días)'],
            ] as const
          ).map(([key, label]) => (
            <Field key={key} label={label}>
              <input
                type="number"
                value={s[key]}
                min="1"
                max="365"
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (Number.isInteger(n) && n > 0 && n <= 365)
                    change((d) => {
                      d[key] = n
                    })
                }}
              />
            </Field>
          ))}
          <Field label="Fecha de corte fija">
            <input readOnly value={date(CUT)} />
          </Field>
        </div>
      </section>
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>Datos de demostración</h2>
            <p>Versión {s.version} · Almacenamiento local en este navegador</p>
          </div>
          <button onClick={() => open({ kind: 'reset' })}>
            Restablecer demo
          </button>
        </div>
      </section>
    </>
  )
}
function Viewer({ d, close }: { d: Doc; close: () => void }) {
  const { s, notify } = useERP(),
    [url, U] = useState(''),
    [error, E] = useState('')
  useEffect(() => {
    let mounted = true,
      u = ''
    if (d.file)
      original(d.file)
        .then((blob) => {
          if (mounted) {
            u = URL.createObjectURL(blob)
            U(u)
          }
        })
        .catch((e) => E(String(e)))
    return () => {
      mounted = false
      if (u) URL.revokeObjectURL(u)
    }
  }, [d])
  const refs = [
    ...d.invoices.map((id) => ['facturas', id]),
    ['alquileres', d.rental],
    ['pagos', d.payment],
    ['cotizaciones', d.quote],
    ['servicios', d.service],
    ['clientes', d.customer],
  ].filter((x) => x[1])
  return (
    <Modal title={d.title} close={close} wide>
      <div className="viewer-tools">
        <span>
          {d.file
            ? 'Adjunto local · no verificado'
            : d.id + ' · Datos simulados'}
        </span>
        <button
          className="primary"
          onClick={() => void pdf(s, d).catch((e) => notify(String(e)))}
        >
          <ArrowDownToLine size={15} />
          Descargar PDF
        </button>
      </div>
      <div className="viewer">
        {d.file ? (
          <>
            {error && <p>{error}</p>}
            {url && (
              <>
                <object data={url} type="application/pdf" aria-label={d.title}>
                  <p>
                    El visor integrado no está disponible. Puedes descargar el
                    archivo original.
                  </p>
                </object>
                <a href={url} target="_blank" rel="noreferrer">
                  Abrir original en otra pestaña
                </a>
              </>
            )}
          </>
        ) : (
          <Sheet doc={d} />
        )}
      </div>
      <div className="viewer-links">
        {refs.map(([path, id]) => (
          <Link key={id} to={'/' + path + '/' + id} onClick={close}>
            {id}
          </Link>
        ))}
      </div>
    </Modal>
  )
}
function Utility({ a, close }: { a: Action; close: () => void }) {
  const { s, view } = useERP(),
    [q, Q] = useState('')
  let items: {
    title: string
    sub: string
    to: string
    document?: string
    keys?: string
  }[] = []
  const client = (id: string) => get(s.customers, id).name
  if (a.kind === 'alerts') items = alerts(s)
  else if (a.kind === 'guide')
    items = [
      ['Panel gerencial', 'Facturación, cobros y disponibilidad', '/dashboard'],
      [
        'Auditoría documental 2023–2026',
        client('CLI-008') + ' · Contratos y recibos de los cuatro años',
        '/clientes/CLI-008',
      ],
      [
        'Venta nueva',
        client('CLI-001') + ' · Crear cotización Carrier 80-TON 220V',
        '/clientes/CLI-001',
      ],
      [
        'Aprobación y reserva',
        'Oferta aceptada de ' + client('CLI-003'),
        '/cotizaciones/COT-DEMO-003',
      ],
      [
        'Cobranza prioritaria',
        client('CLI-013') + ' · Registrar un abono simulado de US$ 2,000',
        '/alquileres/ALQ-DEMO-013',
      ],
      [
        'Morosidad histórica',
        client('CLI-017') + ' · Deuda simulada desde enero de 2025',
        '/clientes/CLI-017',
      ],
      [
        'Próximo vencimiento',
        client('CLI-014') + ' · Cuota del 12 de diciembre',
        '/clientes/CLI-014',
      ],
      [
        'Renovación',
        client('CLI-018') + ' · Revisar fin previsto',
        '/alquileres/ALQ-DEMO-018',
      ],
      [
        'Devolución histórica',
        client('CLI-020') + ' · Ver acta de recojo',
        '/alquileres/ALQ-DEMO-020',
      ],
      [
        'Estimación de ahorro',
        'Ajustar tiempos y volúmenes con Ventas y contabilidad',
        '/ahorro',
      ],
    ].map(([title, sub, to]) => ({ title, sub, to }))
  else {
    const entry = (
      path: string,
      type: string,
      id: string,
      on: string,
      customer = '',
      extra = '',
      title = id,
    ) => ({
      title,
      sub: [type, on ? date(on) : '', customer ? client(customer) : '', extra]
        .filter(Boolean)
        .join(' · '),
      to: '/' + path + '/' + id,
      keys: id + ' ' + on + ' ' + customer + ' ' + extra,
    })
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    const search = normalize(q.trim())
    items = [
      ...s.customers.map((c) =>
        entry('clientes', 'Empresa', c.id, c.since, '', c.id, c.name),
      ),
      ...s.rentals.map((r) =>
        entry(
          'alquileres',
          'Alquiler',
          r.id,
          r.start,
          r.customer,
          r.assigned.join(', '),
        ),
      ),
      ...s.invoices.map((i) =>
        entry('facturas', 'Factura', i.id, i.issued, i.customer, i.rental),
      ),
      ...s.units.map((u) =>
        entry('equipos', 'Chiller', u.id, '', '', u.serial),
      ),
      ...s.quotes.map((q) =>
        entry('cotizaciones', 'Cotización', q.id, q.issued, q.customer),
      ),
      ...s.payments.map((p) =>
        entry('pagos', 'Pago', p.id, p.on, p.customer, p.ref),
      ),
      ...s.services.map((v) =>
        entry('servicios', v.kind, v.id, v.on, v.customer, v.unit),
      ),
      ...s.docs.map((d) => ({
        ...entry(
          'documentos',
          d.kind,
          d.id,
          d.on,
          d.customer,
          [
            d.rental,
            d.payment,
            d.quote,
            ...d.invoices,
            s.payments.find((p) => p.id === d.payment)?.ref,
          ]
            .filter(Boolean)
            .join(' · '),
          d.title + ' · ' + d.id,
        ),
        to: '/documentos',
        document: d.id,
      })),
    ]
      .filter((v) =>
        search
          .split(/\s+/)
          .every((token) =>
            normalize(v.title + ' ' + v.sub + ' ' + v.keys).includes(token),
          ),
      )
      .sort(
        (a, b) =>
          Number(normalize(b.title) === search) -
          Number(normalize(a.title) === search),
      )
      .slice(0, 60)
  }
  return (
    <Modal
      title={
        a.kind === 'guide'
          ? 'Guía de demostración'
          : a.kind === 'alerts'
            ? 'Centro de alertas'
            : 'Búsqueda global'
      }
      close={close}
    >
      <div className="dialog-body">
        {a.kind === 'alerts' && <p className="muted">{DEMO_NOTICE}</p>}
        {a.kind === 'search' && (
          <label className="small-search">
            <Search size={16} />
            <input
              autoFocus
              placeholder="Buscar cliente, contrato, equipo o factura…"
              value={q}
              onChange={(e) => Q(e.target.value)}
            />
          </label>
        )}
        <div className="utility-list">
          {items.map((v, i) => (
            <Link
              key={i}
              to={v.to}
              onClick={() => {
                close()
                if (v.document) view(v.document)
              }}
            >
              <span>
                <b>{v.title}</b>
                <small>{v.sub}</small>
              </span>
              <ChevronRight size={16} />
            </Link>
          ))}
          {!items.length && <p>Sin resultados.</p>}
        </div>
      </div>
    </Modal>
  )
}
function App() {
  const [initial] = useState(() => {
      try {
        return { s: readState(), error: '' }
      } catch (e) {
        return { s: null, error: String(e) }
      }
    }),
    [s, S] = useState(initial.s),
    [err, E] = useState(initial.error),
    [action, A] = useState<Action | null>(null),
    [documentId, D] = useState(''),
    [toast, N] = useState(''),
    [fold, F] = useState(false),
    [mobile, M] = useState(false)
  const current = useRef(s),
    snapshot = useRef<string | null>(null),
    location = useLocation()
  useEffect(() => {
    snapshot.current = localStorage.getItem(KEY)
    const h = (e: StorageEvent) => {
      if (e.key === KEY) {
        try {
          const n = readState()
          current.current = n
          S(n)
          snapshot.current = localStorage.getItem(KEY)
          A(null)
          D('')
        } catch (error) {
          E(String(error))
          S(null)
        }
      }
    }
    window.addEventListener('storage', h)
    return () => window.removeEventListener('storage', h)
  }, [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => N(''), 4500)
    return () => clearTimeout(t)
  }, [toast])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        D('')
        A({ kind: 'search' })
      }
      if (e.key === 'Escape') M(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    M(false)
    window.scrollTo(0, 0)
  }, [location.pathname])
  if (!s)
    return (
      <main className="recovery">
        <ShieldCheck />
        <h1>No se pudo abrir la demo</h1>
        <p>{err}</p>
        <button
          onClick={async () => {
            if (
              window.confirm(
                '¿Restablecer los datos locales y eliminar los PDF de prueba?',
              )
            ) {
              try {
                await clearFiles()
                const d = seed()
                save(d)
                current.current = d
                snapshot.current = localStorage.getItem(KEY)
                S(d)
                E('')
              } catch (e) {
                E(String(e))
              }
            }
          }}
        >
          Restablecer con confirmación
        </button>
      </main>
    )
  function change(fn: (d: State) => void) {
    requireThat(current.current, 'No hay datos disponibles.')
    requireThat(
      localStorage.getItem(KEY) === snapshot.current,
      'Otra pestaña actualizó la demo. Recargue la página.',
    )
    const d = structuredClone(current.current)
    fn(d)
    save(d)
    snapshot.current = localStorage.getItem(KEY)
    current.current = d
    S(d)
  }
  const [kind = 'dashboard', id = ''] = location.pathname
      .split('/')
      .filter(Boolean),
    navKind =
      kind === 'pagos' ? 'cobranzas' : kind === 'ahorro' ? 'reportes' : kind
  const group = menu.find((g) => g.items.some((i) => i[0] === navKind)),
    item = group?.items.find((i) => i[0] === navKind)
  const title = item?.[1] || 'Panel general'
  const alertCount = alerts(s).length
  const d = s.docs.find((x) => x.id === documentId)
  let content
  if (kind === 'dashboard') content = <Dashboard />
  else if (kind === 'calendario') content = <CalendarView />
  else if (kind === 'reportes') content = <Reports />
  else if (kind === 'ahorro') content = <Savings />
  else if (kind === 'configuracion') content = <SettingsView />
  else if (kind === 'cobranzas' || (!id && item))
    content = (
      <Lists key={kind + '/' + id + location.search} kind={kind} sub={id} />
    )
  else if (id) content = <Detail key={kind + id} kind={kind} id={id} />
  else
    content = (
      <p>
        Ruta no encontrada. <Link to="/dashboard">Volver al panel</Link>
      </p>
    )
  return (
    <Context.Provider value={{ s, change, open: A, view: D, notify: N }}>
      <div
        className={
          'workspace ' +
          (fold ? 'collapsed ' : '') +
          (mobile ? 'mobile-open' : '')
        }
      >
        {mobile && (
          <button
            aria-label="Cerrar navegación"
            className="scrim"
            onClick={() => M(false)}
          />
        )}
        <aside>
          <Link to="/dashboard" className="brand">
            <span className="brand-mark">
              <Snowflake />
            </span>
            <span>
              <b>REFRICLIMATIC</b>
              <small>Gestión empresarial</small>
            </span>
          </Link>
          <nav>
            {menu.map((g) => (
              <section key={g.name}>
                <h3>{g.name}</h3>
                {g.items.map(([path, label, Icon]) => (
                  <Link
                    key={path}
                    title={label}
                    className={path === navKind ? 'active' : ''}
                    to={'/' + path}
                  >
                    <Icon size={17} />
                    <span>{label}</span>
                    {path === navKind && <i />}
                  </Link>
                ))}
              </section>
            ))}
          </nav>
          <div className="sidebar-end">
            <button
              title="Guía de demostración"
              onClick={() => A({ kind: 'guide' })}
            >
              <BookOpen size={17} />
              <span>Guía de demostración</span>
            </button>
            <div className="demo-mode">
              <i />
              <span>
                Modo demostración<small>Datos simulados</small>
              </span>
            </div>
          </div>
        </aside>
        <div className="main-col">
          <header className="topbar">
            <button
              className="icon mobile-menu"
              onClick={() => M(true)}
              aria-label="Abrir menú"
            >
              <Menu />
            </button>
            <button
              className="icon fold"
              onClick={() => F(!fold)}
              aria-label="Plegar o expandir menú"
            >
              {fold ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            <div className="bread">
              <House size={14} />
              <ChevronRight size={12} />
              <span>{group?.name}</span>
              <ChevronRight size={12} />
              <b>{title}</b>
            </div>
            <div className="top-right">
              <button
                className="search-trigger"
                onClick={() => A({ kind: 'search' })}
              >
                <Search size={15} />
                <span>Buscar en el ERP…</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                className="icon alert-trigger"
                aria-label={'Alertas (' + alertCount + ')'}
                onClick={() => A({ kind: 'alerts' })}
              >
                <Bell />
                {alertCount > 0 && <i />}
              </button>
              <label className="top-profile">
                <span className="avatar">
                  {s.actor === 'Ventas y contabilidad'
                    ? 'MA'
                    : s.actor.slice(0, 2).toUpperCase()}
                </span>
                <span>
                  <b>{s.actor}</b>
                  <small>
                    {s.actor === 'Ventas y contabilidad'
                      ? 'Ventas y contabilidad'
                      : 'Perfil simulado'}
                  </small>
                </span>
                <ChevronDown size={13} />
                <select
                  value={s.actor}
                  aria-label="Cambiar perfil"
                  onChange={(e) =>
                    change((d) => {
                      d.actor = e.target.value
                    })
                  }
                >
                  <option>Ventas y contabilidad</option>
                  <option>Gerencia</option>
                  <option>Operaciones</option>
                </select>
              </label>
            </div>
          </header>
          <main key={location.pathname}>
            <div className="cutline workspace-context">
              <span>
                <i />
                {DEMO_NOTICE}
              </span>
              <div className="context-controls">
                <span className="context-date">
                  <CalendarDays size={13} /> Corte · {date(CUT)}
                </span>
                <small>{rateCaption(s.exchangeRate)}</small>
                <CurrencySwitch compact />
              </div>
            </div>
            {content}
          </main>
          <footer className="app-footer">
            <span>REFRICLIMATIC S.A.C.</span>
            <button onClick={() => A({ kind: 'guide' })}>
              <CircleHelp size={13} />
              Guía de demostración
            </button>
          </footer>
        </div>
      </div>
      {action &&
        (['guide', 'alerts', 'search'].includes(action.kind) ? (
          <Utility a={action} close={() => A(null)} />
        ) : (
          <FormDialog
            key={JSON.stringify(action)}
            a={action}
            close={() => A(null)}
          />
        ))}
      {d && <Viewer d={d} close={() => D('')} />}{' '}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
          <button aria-label="Cerrar aviso" onClick={() => N('')}>
            <X size={14} />
          </button>
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
)
