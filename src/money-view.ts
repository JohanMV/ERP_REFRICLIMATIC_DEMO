import { bucket, money, requireThat, total } from './domain'
import type { Currency, Ledger, State } from './domain'

// PEN per USD, stored with four decimal places.
export const RATE_SCALE = 10000
export const DEFAULT_EXCHANGE_RATE = 34500
export const DEMO_NOTICE =
  'Entorno de demostración — Operaciones y datos financieros simulados.'

export function validRate(rate: number) {
  return Number.isSafeInteger(rate) && rate >= 100 && rate <= 100 * RATE_SCALE
}

export function convertMinor(
  amount: number,
  from: Currency,
  to: Currency,
  rate: number,
) {
  requireThat(
    Number.isSafeInteger(amount) && validRate(rate),
    'Importe o tipo de cambio inválido.',
  )
  if (from === to) return amount
  const numerator =
    BigInt(Math.abs(amount)) * BigInt(from === 'USD' ? rate : RATE_SCALE)
  const denominator = BigInt(from === 'USD' ? RATE_SCALE : rate)
  // Round to the nearest cent, with ties away from zero.
  const result = Number((2n * numerator + denominator) / (2n * denominator))
  requireThat(
    Number.isSafeInteger(result),
    'El equivalente supera el límite monetario de la demo.',
  )
  return amount < 0 ? -result : result
}

type View = Pick<State, 'currency' | 'exchangeRate'>
type Value = { amount: number; currency: Currency }
export function sumMoney(
  values: readonly Value[],
  { currency, exchangeRate }: View,
) {
  const byCurrency = { USD: 0, PEN: 0 }
  for (const value of values) byCurrency[value.currency] += value.amount
  const other = currency === 'USD' ? 'PEN' : 'USD'
  return (
    byCurrency[currency] +
    convertMinor(byCurrency[other], other, currency, exchangeRate)
  )
}

export function viewMoney(view: View, amount: number, original: Currency) {
  return money(
    convertMinor(amount, original, view.currency, view.exchangeRate),
    view.currency,
  )
}

export function viewTotals(rows: Ledger, view: View) {
  const byCurrency = (['USD', 'PEN'] as const).map((currency) => ({
    currency,
    values: total(rows.filter((row) => row.currency === currency)),
  }))
  const equivalent = (key: 'amount' | 'balance' | 'late') =>
    sumMoney(
      byCurrency.map(({ currency, values }) => ({
        currency,
        amount: values[key],
      })),
      view,
    )
  const amount = equivalent('amount')
  const balance = equivalent('balance')
  const collected = amount - balance
  const late = equivalent('late')
  const weighted = (key: 'amount' | 'collected') =>
    byCurrency.reduce(
      (sum, row) =>
        sum +
        BigInt(row.values[key]) *
          BigInt(row.currency === 'USD' ? view.exchangeRate : RATE_SCALE),
      0n,
    )
  const weight = weighted('amount')
  const collectedPercent = weight
    ? (Number(weighted('collected')) / Number(weight)) * 100
    : 0
  return {
    amount,
    collected,
    balance,
    late,
    future: balance - late,
    collectedPercent,
  }
}

export function viewAging(rows: Ledger, view: View) {
  // Round the cumulative balance from oldest to newest so totals match the portfolio.
  let roundedBefore = 0
  const accumulated: Value[] = []
  return ['>90 días', '61–90 días', '31–60 días', '1–30 días', 'Por vencer']
    .map((label) => {
      accumulated.push(
        ...rows
          .filter((row) => row.balance > 0 && bucket(row.age) === label)
          .map((row) => ({ currency: row.currency, amount: row.balance })),
      )
      const rounded = sumMoney(accumulated, view)
      const amount = rounded - roundedBefore
      roundedBefore = rounded
      return { label, amount }
    })
    .reverse()
}

export function rateCaption(rate: number) {
  const formatted = new Intl.NumberFormat('es-PE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(rate / RATE_SCALE)
  return 'TC referencial · 1 USD = S/ ' + formatted
}
