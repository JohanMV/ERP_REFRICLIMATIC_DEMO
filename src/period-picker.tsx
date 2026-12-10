import { CalendarDays } from 'lucide-react'
import { CUT } from './domain'
import {
  CUT_YEAR,
  FIRST_DAY,
  MONTHS,
  YEAR_OPTIONS,
  monthNumber,
} from './period'
import type { PeriodSelection } from './period'

export function PeriodPicker({
  value,
  change,
  cutoff = false,
  label = 'Periodo',
}: {
  value: PeriodSelection
  change: (value: PeriodSelection) => void
  cutoff?: boolean
  label?: string
}) {
  return (
    <div className="actions wrap historical-controls">
      <label className="selectbox">
        <CalendarDays size={15} />
        <select
          aria-label={label}
          value={value.mode}
          onChange={(e) => change({ ...value, mode: e.target.value })}
        >
          {YEAR_OPTIONS.map((year) => (
            <option key={year} value={year}>
              Año {year}
            </option>
          ))}
          <option value="all">Todos los años</option>
          <option value="month">Mes y año</option>
          <option value="custom">Rango personalizado</option>
        </select>
      </label>
      {value.mode === 'month' && (
        <>
          <select
            aria-label="Año del mes"
            value={value.year}
            onChange={(e) => change({ ...value, year: e.target.value })}
          >
            {YEAR_OPTIONS.map((year) => (
              <option key={year}>{year}</option>
            ))}
          </select>
          <select
            aria-label="Mes"
            value={value.month}
            onChange={(e) => change({ ...value, month: e.target.value })}
          >
            {MONTHS.map((month, i) => (
              <option key={month} value={monthNumber(i)}>
                {month}
              </option>
            ))}
          </select>
        </>
      )}
      {value.mode === 'custom' && (
        <>
          <label className="selectbox">
            Desde{' '}
            <input
              aria-label="Fecha inicial"
              type="date"
              min={FIRST_DAY}
              max={cutoff ? CUT : undefined}
              value={value.from}
              onChange={(e) => {
                const from = e.target.value
                if (from >= FIRST_DAY && (!cutoff || from <= CUT))
                  change({
                    ...value,
                    from,
                    to: from > value.to ? from : value.to,
                  })
              }}
            />
          </label>
          <label className="selectbox">
            Hasta{' '}
            <input
              aria-label="Fecha final"
              type="date"
              min={value.from}
              max={cutoff ? CUT : undefined}
              value={value.to}
              onChange={(e) => {
                const to = e.target.value
                if (to >= value.from && (!cutoff || to <= CUT))
                  change({ ...value, to })
              }}
            />
          </label>
        </>
      )}
      {value.mode === CUT_YEAR && cutoff && <small>Hasta el 09/12</small>}
    </div>
  )
}
