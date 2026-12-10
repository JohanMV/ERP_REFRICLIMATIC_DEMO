import type { State } from './domain'
import { assignmentEnd, CUT, ledger, overlaps, requireThat } from './domain'
import { FLEET_IDS } from './fleet-seed'
import { validRate } from './money-view'

// Verify persisted records before mounting any screen that follows their references.
export function validateState(s: State) {
  const fail =
    'Los datos guardados son incompatibles o están dañados. Puede restablecer la demo.'
  requireThat(
    s &&
      (s.version === 2 || s.version === 3 || s.version === 4) &&
      validRate(s.exchangeRate) &&
      Number.isSafeInteger(s.seq) &&
      ['USD', 'PEN'].includes(s.currency) &&
      typeof s.actor === 'string',
    fail,
  )
  const tables = [
    s.customers,
    s.units,
    s.quotes,
    s.rentals,
    s.services,
    s.invoices,
    s.dues,
    s.payments,
    s.docs,
    s.promises,
    s.events,
  ]
  requireThat(
    tables.every(Array.isArray) &&
      s.customers.length >= 20 &&
      (s.version === 2
        ? s.units.length === 18
        : s.units.length === FLEET_IDS.length &&
          FLEET_IDS.every((id) => s.units.some((unit) => unit.id === id))) &&
      Array.isArray(s.saving) &&
      s.saving.length === 5,
    fail,
  )
  const ids = tables.flatMap((rows) => rows.map((r) => r.id))
  requireThat(
    ids.every((id) => typeof id === 'string') &&
      new Set(ids).size === ids.length,
    fail,
  )
  const customers = new Set(s.customers.map((c) => c.id)),
    units = new Set(s.units.map((u) => u.id)),
    rentals = new Map(s.rentals.map((r) => [r.id, r])),
    invoices = new Map(s.invoices.map((i) => [i.id, i])),
    dues = new Map(s.dues.map((d) => [d.id, d]))
  requireThat(
    s.customers.every(
      (c) => typeof c.name === 'string' && Array.isArray(c.contacts),
    ),
    fail,
  )
  for (const r of s.rentals) {
    requireThat(customers.has(r.customer) && r.start < r.end, fail)
    if (s.version >= 4 && r.quote) {
      const quote = s.quotes.find((q) => q.id === r.quote)
      requireThat(
        quote &&
          quote.customer === r.customer &&
          quote.currency === r.currency &&
          quote.model === r.model,
        'Las condiciones de ' +
          r.id +
          ' ya no coinciden con su cotización ' +
          r.quote +
          '.',
      )
    }
    const missingUnit = r.assigned.find((id) => !units.has(id))
    requireThat(
      !missingUnit,
      'El contrato ' +
        r.id +
        ' utiliza la unidad retirada ' +
        missingUnit +
        '.',
    )
  }
  if (s.version >= 3) {
    for (const service of s.services) {
      requireThat(
        units.has(service.unit),
        'La orden ' +
          service.id +
          ' usa un equipo retirado (' +
          service.unit +
          ').',
      )
      requireThat(
        !service.rental ||
          rentals.get(service.rental)?.assigned.includes(service.unit),
        'La orden ' +
          service.id +
          ' ya no corresponde a la unidad asignada al contrato.',
      )
      requireThat(!service.customer || customers.has(service.customer), fail)
    }
    for (const unit of s.units) {
      const uses = s.rentals
        .filter((r) => !r.cancelReason && r.assigned.includes(unit.id))
        .sort((a, b) => a.start.localeCompare(b.start))
      for (const [index, rental] of uses.entries()) {
        requireThat(
          rental.model === unit.model,
          'El equipo de ' +
            rental.id +
            ' no coincide con el modelo contratado.',
        )
        const previous = uses[index - 1]
        if (previous)
          requireThat(
            !overlaps(
              previous.start,
              assignmentEnd(previous),
              rental.start,
              assignmentEnd(rental),
            ),
            'Los contratos ' +
              previous.id +
              ' y ' +
              rental.id +
              ' se superponen en ' +
              unit.id +
              '.',
          )
        if (unit.blocked)
          requireThat(
            unit.blockedSince && assignmentEnd(rental) <= unit.blockedSince,
            rental.id + ' ocupa ' + unit.id + ' durante su baja operativa.',
          )
        for (const service of s.services.filter(
          (v) => v.unit === unit.id && v.block && !v.cancelReason,
        )) {
          const until = service.done || service.end
          if (service.on < until)
            requireThat(
              !overlaps(rental.start, assignmentEnd(rental), service.on, until),
              rental.id +
                ' se superpone con el mantenimiento ' +
                service.id +
                '.',
            )
        }
      }
    }
    for (const doc of s.docs) {
      const references = [...doc.fields, ...doc.lines].flatMap((pair) =>
        pair.flatMap((text) => text.match(/\bCH-\d{3}\b/g) || []),
      )
      requireThat(
        doc.file || references.every((id) => units.has(id)),
        'El documento ' +
          doc.id +
          ' conserva una referencia a una unidad retirada.',
      )
    }
  }
  for (const q of s.quotes)
    requireThat(
      customers.has(q.customer) &&
        Number.isSafeInteger(q.amount) &&
        q.amount > 0,
      fail,
    )
  for (const d of s.dues)
    requireThat(
      invoices.has(d.invoice) && Number.isSafeInteger(d.amount) && d.amount > 0,
      fail,
    )
  for (const i of s.invoices)
    requireThat(
      rentals.get(i.rental)?.customer === i.customer &&
        i.amount ===
          s.dues
            .filter((d) => d.invoice === i.id)
            .reduce((a, b) => a + b.amount, 0) &&
        ['USD', 'PEN'].includes(i.currency),
      fail,
    )
  for (const p of s.payments) {
    requireThat(
      p.on <= CUT &&
        ['Confirmado', 'Revertido', 'Pendiente'].includes(p.status) &&
        p.alloc.reduce((a, b) => a + b.amount, 0) === p.amount,
      fail,
    )
    for (const a of p.alloc) {
      const inv = invoices.get(dues.get(a.due)?.invoice || '')
      requireThat(
        inv &&
          inv.customer === p.customer &&
          inv.currency === p.currency &&
          (s.version === 2 || inv.issued <= p.on) &&
          Number.isSafeInteger(a.amount) &&
          a.amount > 0,
        fail,
      )
    }
  }
  for (const d of s.docs)
    requireThat(
      (!d.customer || customers.has(d.customer)) &&
        (!d.rental || rentals.has(d.rental)) &&
        (!d.quote ||
          s.quotes.some(
            (q) =>
              q.id === d.quote && (s.version < 4 || q.customer === d.customer),
          )) &&
        (!d.service || s.services.some((v) => v.id === d.service)) &&
        d.invoices.every(
          (id) =>
            invoices.has(id) &&
            (s.version < 4 || invoices.get(id)?.customer === d.customer),
        ) &&
        (!d.payment || s.payments.some((p) => p.id === d.payment)) &&
        Array.isArray(d.fields) &&
        Array.isArray(d.lines),
      fail,
    )
  for (const p of s.promises)
    requireThat(
      dues.get(p.due)?.invoice === p.invoice &&
        invoices.get(p.invoice)?.customer === p.customer,
      fail,
    )
  requireThat(
    ledger(s).every((d) => d.balance >= 0),
    fail,
  )
  return s
}
