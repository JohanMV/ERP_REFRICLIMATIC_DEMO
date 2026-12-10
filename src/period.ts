import { CUT, shift } from './domain'

export const FIRST_YEAR = '2023'
export const CUT_YEAR = CUT.slice(0, 4)
export const YEAR_OPTIONS = Array.from(
  { length: Number(CUT_YEAR) - Number(FIRST_YEAR) + 1 },
  (_, i) => String(Number(FIRST_YEAR) + i),
)
export const MONTHS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]
export const FIRST_DAY = FIRST_YEAR + '-01-01'
export interface Range {
  from: string
  to: string
}
export interface PeriodSelection extends Range {
  mode: string
  year: string
  month: string
}
export const defaultPeriod = (mode = CUT_YEAR): PeriodSelection => ({
  mode,
  year: CUT_YEAR,
  month: CUT.slice(5, 7),
  from: FIRST_DAY,
  to: CUT,
})
export const monthNumber = (i: number) => String(i + 1).padStart(2, '0')
export const monthLastDay = (y: string, m: string) =>
  new Date(Date.UTC(Number(y), Number(m), 0)).toISOString().slice(0, 10)
export const inside = (date: string, range: Range) =>
  !!date && range.from <= date && date <= range.to
export function rangeFor(selection: PeriodSelection, cutoff?: string): Range {
  const { mode, month, year, from, to } = selection
  const range =
    mode === 'custom'
      ? { from, to }
      : mode === 'month'
        ? { from: year + '-' + month + '-01', to: monthLastDay(year, month) }
        : mode === 'all'
          ? { from: FIRST_DAY, to: cutoff || '9999-12-31' }
          : { from: mode + '-01-01', to: mode + '-12-31' }
  return { ...range, to: cutoff && range.to > cutoff ? cutoff : range.to }
}
export function periodFromQuery(params: URLSearchParams): PeriodSelection {
  const selection = defaultPeriod('all')
  const from = params.get('desde'),
    to = params.get('hasta'),
    month = params.get('mes')
  if (from && to && from <= to)
    return { ...selection, mode: 'custom', from, to }
  if (month && YEAR_OPTIONS.includes(month))
    return { ...selection, mode: month }
  if (
    month &&
    YEAR_OPTIONS.includes(month.slice(0, 4)) &&
    /^(?:\d{4})-(?:0[1-9]|1[0-2])$/.test(month)
  )
    return {
      ...selection,
      mode: 'month',
      year: month.slice(0, 4),
      month: month.slice(5, 7),
    }
  return selection
}
export const rangeQuery = (range: Range) =>
  'desde=' + range.from + '&hasta=' + range.to
export function periodBuckets(selection: PeriodSelection, range: Range) {
  if (selection.mode === 'all')
    return YEAR_OPTIONS.map((year) => ({
      label: year,
      from: year + '-01-01',
      to: year === CUT_YEAR ? CUT : year + '-12-31',
    }))
  if (
    selection.mode === 'month' ||
    (selection.mode === 'custom' &&
      range.from.slice(0, 7) === range.to.slice(0, 7))
  ) {
    const length =
      (Date.parse(range.to) - Date.parse(range.from)) / 86400000 + 1
    return Array.from(
      { length: Math.max(0, Math.ceil(length / 7)) },
      (_, i) => {
        const from = shift(range.from, i * 7),
          to = shift(from, Math.min(6, length - i * 7 - 1))
        return { label: from.slice(8) + '–' + to.slice(8), from, to }
      },
    )
  }
  const months = YEAR_OPTIONS.flatMap((y) =>
    MONTHS.map((label, i) => {
      const m = monthNumber(i),
        from = y + '-' + m + '-01',
        to = monthLastDay(y, m)
      return {
        label: selection.mode === 'custom' ? label + ' ' + y.slice(2) : label,
        from,
        to,
      }
    }),
  )
    .filter((bucket) => bucket.from <= range.to && range.from <= bucket.to)
    .map((bucket) => ({
      ...bucket,
      from: bucket.from < range.from ? range.from : bucket.from,
      to: bucket.to > range.to ? range.to : bucket.to,
    }))
  return months.length > 12
    ? YEAR_OPTIONS.filter(
        (y) => range.from.slice(0, 4) <= y && y <= range.to.slice(0, 4),
      ).map((y) => ({
        label: y,
        from: y === range.from.slice(0, 4) ? range.from : y + '-01-01',
        to: y === range.to.slice(0, 4) ? range.to : y + '-12-31',
      }))
    : months
}
