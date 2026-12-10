import { CUT, models, pad, shift, event, uid, get, modelOf } from './domain'
import type { State, Quote, Rental, Currency } from './domain'
import {
  issue,
  createPay,
  rentalDoc,
  quoteDoc,
  document,
  reverse,
} from './commands'

import { customerPresets } from './customer-presets'
import { DEFAULT_EXCHANGE_RATE } from './money-view'
import { reviseDemoFleet } from './fleet-seed'
import { addHistoricalPeriods } from './historical-seed'

export function seed(): State {
  return addHistoricalPeriods(fleetSeed())
}

export function fleetSeed(): State {
  return reviseDemoFleet(legacySeed())
}

// Reconstructs the previous dataset for the local migration, including its stable IDs.
export function legacySeed(): State {
  const s: State = {
    version: 2,
    exchangeRate: DEFAULT_EXCHANGE_RATE,
    seq: 2000,
    actor: 'Ventas y contabilidad',
    currency: 'USD',
    validity: 15,
    cycle: 30,
    notice: 14,
    customers: [],
    units: [],
    rentals: [],
    quotes: [],
    dues: [],
    invoices: [],
    payments: [],
    services: [],
    events: [],
    docs: [],
    promises: [],
    saving: [
      [30, 20, 3],
      [40, 15, 3],
      [40, 10, 1],
      [60, 10, 1],
      [20, 45, 3],
    ],
  }
  customerPresets.forEach(({ id, name, sector }, i) =>
    s.customers.push({
      id,
      tax: 'DEMO-RUC-' + pad(i + 1),
      name,
      sector,
      place: ['Callao', 'Lima', 'Chimbote', 'Arequipa'][i % 4],
      since: i === 0 ? '2026-12-07' : '2026-01-01',
      contacts: [
        {
          name:
            ['Andrea', 'Martín', 'Lucía', 'Diego'][i % 4] +
            ' ' +
            ['Salas', 'Vega', 'Rojas', 'Paz', 'León'][i % 5],
          role: 'Comercial',
          email: 'compras' + (i + 1) + '@example.com',
        },
        ...(i % 3
          ? [
              {
                name: 'Área de contabilidad',
                role: 'Contabilidad',
                email: 'pagos' + (i + 1) + '@example.com',
              },
            ]
          : []),
      ],
    }),
  )
  for (let i = 1; i <= 18; i++)
    s.units.push({
      id: 'CH-' + pad(i),
      serial: 'DEMO-SN-' + pad(i),
      model: models[i <= 4 ? 0 : i <= 8 ? 1 : i <= 11 ? 2 : i <= 15 ? 3 : 4].id,
      blocked: i === 18,
    })
  function quote(
    n: number,
    customer: number,
    unit: number,
    on: string,
    amount: number,
    status: Quote['status'] = 'Aceptada',
    currency: Currency = 'USD',
    units = 1,
    cycles = 1,
  ) {
    const c = s.customers[customer - 1]
    const q: Quote = {
      id: 'COT-DEMO-' + pad(n),
      customer: c.id,
      model: s.units[unit - 1].model,
      units,
      cycles,
      price: Math.floor(amount / (units * cycles)),
      extras: amount % (units * cycles),
      discount: 0,
      tax: 0,
      amount,
      currency,
      place: c.place,
      issued: on,
      until: shift(on, 15),
      status,
      terms: 'Alquiler de equipo. Instalación eléctrica y mecánica excluidas.',
    }
    s.quotes.push(q)
    quoteDoc(s, q)
    return q
  }
  quote(2, 2, 5, '2026-12-02', 465000, 'Enviada')
  quote(3, 3, 8, '2026-12-04', 385000)
  quote(4, 4, 10, '2026-10-15', 420000, 'Rechazada')
  quote(44, 4, 10, '2026-10-18', 413000, 'Enviada')
  function contract(
    n: number,
    c: number,
    units: number[],
    start: string,
    end: string,
    amount: number,
    currency: Currency = 'USD',
    returned = '',
    cycles = 1,
  ) {
    const q = quote(
      n,
      c,
      units[0],
      start > CUT ? '2026-12-02' : start,
      amount,
      'Aceptada',
      currency,
      units.length,
      cycles,
    )
    const r: Rental = {
      ...q,
      id: 'ALQ-DEMO-' + pad(n),
      quote: q.id,
      start,
      end,
      assigned: units.map((i) => s.units[i - 1].id),
      delivered: start <= CUT ? start : '',
      returned,
      revision: 1,
    }
    s.rentals.push(r)
    rentalDoc(s, r, 'Contrato de alquiler', q.issued)
    event(s, r.customer, r.id, 'Contrato confirmado', q.issued)
    if (r.delivered) rentalDoc(s, r, 'Acta de entrega', start)
    s.services.push({
      id: uid(s, 'SER'),
      rental: r.id,
      customer: r.customer,
      kind: 'Entrega',
      on: start,
      end: shift(start, 1),
      done: r.delivered,
      agent: 'Operaciones',
      unit: r.assigned[0],
      block: false,
      note: 'Entrega en ' + r.place,
    })
    if (returned) {
      rentalDoc(
        s,
        r,
        'Acta de recojo',
        returned,
        'Inspección conforme. Equipo devuelto.',
      )
      s.services.push({
        id: uid(s, 'SER'),
        rental: r.id,
        customer: r.customer,
        kind: 'Recojo',
        on: returned,
        end: shift(returned, 1),
        done: returned,
        agent: 'Operaciones',
        unit: r.assigned[0],
        block: false,
        note: 'Equipo apto',
      })
    }
    return r
  }
  function pay(
    r: Rental,
    ids: string[],
    amount: number,
    on: string,
    ref: string,
    pending = false,
    id = uid(s, 'PAG'),
  ) {
    return createPay(
      s,
      {
        customer: r.customer,
        currency: r.currency,
        ids,
        amount,
        on,
        method: ref.startsWith('DEP') ? 'Depósito' : 'Transferencia bancaria',
        ref,
        note: '',
        promise: '',
        pending,
      },
      id,
      on,
    )
  }
  // Campañas históricas cerradas. Los periodos mensuales pueden compartir un depósito.
  for (let j = 0; j < 11; j++) {
    const months = 5 + (j % 4),
      client = [7, 8, 10, 11, 12, 14, 15, 16, 18, 19, 20][j],
      end = '2026-' + String(months + 1).padStart(2, '0') + '-01',
      currency = j % 4 === 1 ? 'PEN' : 'USD'
    const amounts = Array.from(
      { length: months },
      (_, m) => (1450 + j * 45 + m * 135 + ((m * j) % 5) * 120) * 100,
    )
    const r = contract(
      30 + j,
      client,
      [j + 1],
      '2026-01-01',
      end,
      amounts.reduce((a, b) => a + b, 0),
      currency,
      end,
      months,
    )
    let carry = ''
    for (let m = 0; m < months; m++) {
      const from = '2026-' + String(m + 1).padStart(2, '0') + '-01',
        to = '2026-' + String(m + 2).padStart(2, '0') + '-01',
        amt = amounts[m]
      const inv = issue(
        s,
        r,
        from,
        to,
        amt,
        [{ due: shift(from, 15), amount: amt }],
        from,
      )
      const key = inv.id + '-C1'
      if (!j && !m) {
        carry = key
        continue
      }
      const ids = carry ? [carry, key] : [key]
      pay(
        r,
        ids,
        amt + (carry ? amounts[0] : 0),
        shift(from, 8),
        'TRF-H-' + j + '-' + m,
      )
      carry = ''
    }
  }
  contract(5, 5, [3], '2026-12-10', '2027-01-09', 485000)
  contract(6, 6, [9], '2026-12-12', '2027-01-11', 520000)
  const star = contract(
    13,
    13,
    [16],
    '2026-10-01',
    '2026-12-30',
    1500000,
    'USD',
    '',
    3,
  )
  const fi = issue(
    s,
    star,
    star.start,
    star.end,
    1500000,
    [
      { due: '2026-10-01', amount: 300000 },
      { due: '2026-10-31', amount: 400000 },
      { due: '2026-11-30', amount: 400000 },
      { due: '2026-12-30', amount: 400000 },
    ],
    star.start,
    'FAC-DEMO-013',
  )
  ;[
    ['2026-10-01', 300000, 'DEP'],
    ['2026-11-05', 400000, 'TRF'],
    ['2026-12-03', 100000, 'TRF'],
  ].forEach(([on, amt, method], i) =>
    pay(
      star,
      [fi.id + '-C' + (i + 1)],
      Number(amt),
      String(on),
      method + '-DEMO-130' + (i + 1),
      false,
      'PAG-DEMO-130' + (i + 1),
    ),
  )
  for (const [on, note, next] of [
    ['2026-11-02', 'Llamada por cuota 02 vencida', '2026-11-05'],
    ['2026-12-01', 'Contacto por cuota 03 vencida', '2026-12-03'],
    ['2026-12-03', 'Promesa por US$ 3,000.00', '2026-12-05'],
    ['2026-12-06', 'Promesa incumplida · gestionar saldo de cuota 03', CUT],
  ])
    event(s, star.customer, fi.id, note, on, next)
  s.promises.push({
    id: 'PRO-DEMO-013',
    customer: star.customer,
    invoice: fi.id,
    due: fi.id + '-C3',
    amount: 300000,
    on: '2026-12-05',
    created: '2026-12-03',
    actor: 'Ventas y contabilidad',
  })
  const january = contract(
    17,
    17,
    [14],
    '2026-01-02',
    '2026-02-02',
    485000,
    'USD',
    '2026-02-02',
  )
  issue(
    s,
    january,
    january.start,
    january.end,
    january.amount,
    [{ due: '2026-01-31', amount: january.amount }],
    january.start,
    'FAC-DEMO-017',
  )
  for (const [c, units, start, end, monthly, curr, returned] of [
    [7, [1], '2026-09-01', '2027-01-01', 325000, 'USD', ''],
    [8, [12, 13], '2026-09-01', '2027-01-01', 495000, 'USD', ''],
    [9, [10], '2026-07-01', '2027-01-01', 430000, 'USD', ''],
    [10, [4], '2026-10-01', '2027-01-01', 305000, 'PEN', ''],
    [11, [2], '2026-10-01', '2027-01-01', 365000, 'USD', ''],
    [12, [8], '2026-10-01', '2026-12-01', 315000, 'USD', '2026-12-01'],
    [14, [11], '2026-11-01', '2027-01-01', 350000, 'USD', ''],
    [15, [15], '2026-09-01', '2026-12-01', 420000, 'USD', '2026-12-01'],
    [16, [17], '2026-09-01', '2026-11-01', 365000, 'USD', '2026-11-01'],
    [18, [6], '2026-10-01', '2026-12-19', 340000, 'USD', ''],
    [19, [7], '2026-09-01', '2027-01-01', 410000, 'PEN', ''],
    [20, [5], '2026-09-01', '2026-11-01', 285000, 'USD', '2026-11-01'],
  ] as [number, number[], string, string, number, Currency, string][]) {
    const periods: string[] = []
    for (let m = Number(start.slice(5, 7)); m <= 12; m++) {
      const d = '2026-' + String(m).padStart(2, '0') + '-01'
      if (d < end) periods.push(d)
    }
    const r = contract(
      c,
      c,
      units,
      start,
      end,
      monthly * periods.length,
      curr,
      returned,
      periods.length,
    )
    for (const [i, from] of periods.entries()) {
      const to = periods[i + 1] || end
      if (from > CUT) continue
      const special =
        (c === 14 && i === 1) || (c === 15 && i === 2) || (c === 16 && i === 1)
      const due = special
        ? c === 14
          ? '2026-12-12'
          : c === 15
            ? '2026-11-24'
            : '2026-10-10'
        : shift(from, 7)
      const split = c === 8
      const plan = split
        ? [
            { due, amount: monthly / 2 },
            { due: shift(due, 1), amount: monthly / 2 },
          ]
        : [{ due, amount: monthly }]
      const inv = issue(
        s,
        r,
        from,
        to,
        monthly,
        plan,
        from,
        special ? 'FAC-DEMO-' + pad(c) : uid(s, 'FAC'),
      )
      const ids = plan.map((_, j) => inv.id + '-C' + (j + 1))
      if (!special)
        pay(
          r,
          ids,
          monthly,
          shift(from, Math.min(6, i + 2)),
          'TRF-' + c + '-' + i,
        )
      else if (c === 15) {
        pay(r, ids, 100000, '2026-11-20', 'TRF-015-P')
        pay(r, ids, 20000, '2026-12-07', 'TRF-015-V', true)
      } else if (c === 16)
        s.promises.push({
          id: 'PRO-DEMO-016',
          customer: r.customer,
          invoice: inv.id,
          due: ids[0],
          amount: monthly,
          on: '2026-12-15',
          created: '2026-12-04',
          actor: 'Ventas y contabilidad',
        })
    }
    if (c === 19) {
      r.revision = 2
      event(
        s,
        r.customer,
        r.id,
        'Adenda de renovación · nuevo periodo hasta 01/01/2027',
        '2026-11-26',
      )
      rentalDoc(s, r, 'Adenda de renovación', '2026-11-26')
    }
  }
  for (const c of [15, 16, 17]) {
    const r = get(s.rentals, 'ALQ-DEMO-' + pad(c))
    for (let j = 0; j < (c === 17 ? 12 : 6); j++)
      event(
        s,
        r.customer,
        r.id,
        j % 2
          ? 'Seguimiento telefónico · pendiente de respuesta'
          : 'Revisión de cuenta con contabilidad',
        shift('2026-12-06', -j * (c === 17 ? 24 : 2)),
        CUT,
      )
  }
  const example = get(s.rentals, 'ALQ-DEMO-017')
  const correction = pay(
    example,
    ['FAC-DEMO-017-C1'],
    25000,
    '2026-03-02',
    'DEP-017-REV',
  )
  reverse(s, correction, 'Depósito asociado por error; corrección de muestra')
  for (const [c, unit, kind, on, block] of [
    [10, 4, 'Mantenimiento preventivo', '2026-12-11', false],
    [11, 2, 'Incidencia técnica', '2026-12-06', false],
    [0, 14, 'Mantenimiento correctivo', '2026-12-07', true],
  ] as [number, number, string, string, boolean][]) {
    const v = {
      id: uid(s, 'SER'),
      unit: 'CH-' + pad(unit),
      rental: c ? 'ALQ-DEMO-' + pad(c) : '',
      customer: c ? 'CLI-' + pad(c) : '',
      kind,
      on,
      end: shift(on, 6),
      done: '',
      agent: 'Equipo técnico',
      note: block
        ? 'Inspección en taller'
        : 'Intervención en planta · ' + modelOf(s.units[unit - 1].model).name,
      block,
    }
    s.services.push(v)
    if (c === 11)
      document(s, {
        kind: 'Informe de incidencia',
        customer: v.customer,
        rental: v.rental,
        service: v.id,
        on,
        fields: [
          ['Equipo', v.unit],
          ['Intervención', v.note],
        ],
      })
  }
  for (let i = 0; i < 8; i++)
    quote(
      60 + i,
      7 + (i % 5),
      1 + i,
      '2026-12-0' + (1 + i),
      250000 + i * 15000,
      i % 3 ? 'Enviada' : 'Borrador',
    )
  return s
}
