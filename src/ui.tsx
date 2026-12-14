import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import {
  ArrowDownToLine,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
  SlidersHorizontal,
  FileSearch,
  ArrowUpDown,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import type { State } from './domain'
import { csv } from './storage'
export type FormKind =
  | 'customer'
  | 'quote'
  | 'quoteStatus'
  | 'contract'
  | 'reserve'
  | 'deliver'
  | 'renew'
  | 'return'
  | 'invoice'
  | 'pay'
  | 'confirm'
  | 'reverse'
  | 'promise'
  | 'cancelPromise'
  | 'activity'
  | 'service'
  | 'finish'
  | 'attach'
  | 'reset'
  | 'guide'
  | 'alerts'
  | 'search'
  | 'invoiceStatus'
  | 'cancelRental'
  | 'pickup'
  | 'serviceStatus'
export type Action = {
  stay?: boolean
  kind: FormKind
  id?: string
  customer?: string
  invoice?: string
  dueId?: string
  rental?: string
  payment?: string
  service?: string
}
export interface Workspace {
  s: State
  change: (fn: (s: State) => void) => void
  open: (a: Action) => void
  view: (id: string) => void
  notify: (text: string) => void
}
export const Context = createContext<Workspace | null>(null)
export const useERP = () => useContext(Context)!
export function CurrencySwitch({ compact = false }: { compact?: boolean }) {
  const { s, change } = useERP()
  return (
    <div
      className={compact ? 'currency global-currency' : 'currency'}
      role="group"
      aria-label="Moneda de visualización"
    >
      {(['USD', 'PEN'] as const).map((currency) => (
        <button
          key={currency}
          aria-pressed={s.currency === currency}
          className={s.currency === currency ? 'selected' : ''}
          onClick={() =>
            change((draft) => {
              draft.currency = currency
            })
          }
        >
          {currency}
        </button>
      ))}
    </div>
  )
}
export function Badge({ children }: { children: string }) {
  const tone =
    /Incumplido|Vencid|Fuera de servicio|Revertido|Rechazada|Mora/.test(
      children,
    )
      ? 'red'
      : /Pendiente|Parcial|Reservado|mantenimiento|Programado|Por vencer/.test(
            children,
          )
        ? 'amber'
        : /Aceptada|Activo|Pagad|Confirmado|Disponible|Completado|Cumplido|Al día/.test(
              children,
            )
          ? 'green'
          : 'blue'
  return (
    <span className={'badge ' + tone}>
      <i />
      {children}
    </span>
  )
}
export function PageTitle({
  title,
  sub,
  actions,
}: {
  title: string
  sub?: string
  actions?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      <div className="actions">{actions}</div>
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const el = useRef<HTMLDialogElement>(null),
    id = useId()
  useEffect(() => {
    const d = el.current
    d?.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={el}
      className={wide ? 'wide' : ''}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button
          type="button"
          className="icon"
          onClick={close}
          aria-label="Cerrar"
        >
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  )
}
export const Ref = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link className="ref" to={to}>
    {children}
  </Link>
)
export function Tabs({
  items,
  value,
  set,
}: {
  items: string[]
  value: string
  set: (v: string) => void
}) {
  return (
    <div className="tabs">
      {items.map((t) => (
        <button
          className={t === value ? 'on' : ''}
          key={t}
          onClick={() => set(t)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}
export interface Row {
  id: string
  cells: ReactNode[]
  values: string[]
  status?: string
}
function compareCellText(left: string, right: string) {
  const amountPattern = /^(-?)(?:US\$|S\/)\s*([\d,]+)\.(\d{2})$/
  const lhs = amountPattern.exec(left)
  const rhs = amountPattern.exec(right)
  if (lhs && rhs) {
    const cents = (parts: RegExpExecArray) =>
      Number(parts[1] + parts[2].replaceAll(',', '') + parts[3])
    return cents(lhs) - cents(rhs)
  }
  const datePattern = /^\d{2}\/\d{2}\/\d{4}$/
  if (datePattern.test(left) && datePattern.test(right)) {
    return left
      .split('/')
      .reverse()
      .join('-')
      .localeCompare(right.split('/').reverse().join('-'))
  }
  return left.localeCompare(right, 'es', { numeric: true })
}
export function Table({
  title,
  cols,
  rows,
  extra,
  limit = 10,
  initial = '',
  hideTools = false,
}: {
  title: string
  cols: string[]
  rows: Row[]
  extra?: ReactNode
  limit?: number
  initial?: string
  hideTools?: boolean
}) {
  const [q, Q] = useState(initial),
    [filter, F] = useState(''),
    [show, S] = useState(false),
    [page, P] = useState(0),
    [order, O] = useState({ i: -1, dir: 1 })
  const filtered = rows.filter(
    (r) =>
      r.values.join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase()) &&
      (!filter || r.status === filter),
  )
  if (order.i >= 0)
    filtered.sort(
      (a, b) =>
        compareCellText(a.values[order.i], b.values[order.i]) * order.dir,
    )
  const pages = Math.max(1, Math.ceil(filtered.length / limit)),
    p = Math.min(page, pages - 1)
  return (
    <section className="panel table-panel">
      <div className="section-head">
        <div className="title-count">
          <h2>{title}</h2>
          <span className="count">{rows.length}</span>
        </div>
        {extra}
      </div>
      {!hideTools && (
        <div className="table-tools">
          <label className="small-search">
            <Search size={15} />
            <input
              placeholder="Buscar en la tabla…"
              aria-label={'Buscar en ' + title}
              value={q}
              onChange={(e) => {
                Q(e.target.value)
                P(0)
              }}
            />
          </label>
          {rows.some((r) => r.status) && (
            <button onClick={() => S(!show)}>
              <SlidersHorizontal size={15} />
              Filtros{filter ? ' · 1' : ''}
            </button>
          )}
          {show && (
            <select
              aria-label="Filtrar por estado"
              value={filter}
              onChange={(e) => {
                F(e.target.value)
                P(0)
              }}
            >
              <option value="">Todos los estados</option>
              {[...new Set(rows.map((r) => r.status).filter(Boolean))].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          )}
          <button
            className="export"
            onClick={() =>
              csv(title, [
                cols,
                ...filtered.map((r) => r.values.slice(0, cols.length)),
              ])
            }
          >
            <ArrowDownToLine size={15} />
            CSV
          </button>
        </div>
      )}
      <div className="scroll-table">
        <table>
          <thead>
            <tr>
              {cols.map((c, i) => (
                <th key={i}>
                  <button
                    onClick={() =>
                      O({ i, dir: order.i === i ? -order.dir : 1 })
                    }
                  >
                    {c}
                    {order.i === i && <ArrowUpDown size={11} />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(p * limit, (p + 1) * limit).map((r) => (
              <tr key={r.id}>
                {r.cells.slice(0, cols.length).map((v, i) => (
                  <td key={i}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <div className="empty">
          <FileSearch />
          No hay registros para esta consulta.
        </div>
      )}
      {!hideTools && (
        <div className="pager">
          <span>
            {filtered.length ? p * limit + 1 : 0}–
            {Math.min((p + 1) * limit, filtered.length)} de {filtered.length}{' '}
            registros
          </span>
          <button
            aria-label="Página anterior"
            disabled={p === 0}
            onClick={() => P(p - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            aria-label="Página siguiente"
            disabled={p + 1 >= pages}
            onClick={() => P(p + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </section>
  )
}
export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Summary({ items }: { items: [string, string][] }) {
  return (
    <div className="summary">
      {items.map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}
