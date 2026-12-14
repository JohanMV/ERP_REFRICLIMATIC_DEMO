import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { jsPDF } from 'jspdf'
import type { State } from '../src/domain'
import { money } from '../src/domain'
import { sumMoney } from '../src/money-view'
import { legacySeed } from '../src/seed'
import { makeRental, reserve } from '../src/commands'
const key = 'refriclimatic.workspace.v1'
const stateFromPage = (serialized: string | null) =>
  JSON.parse(serialized!) as State
test('Panel, resoluciones y navegación sin errores', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.goto('/dashboard')
  await expect(
    page.getByRole('heading', { name: 'Panel general' }),
  ).toBeVisible()
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
    [1920, 1080],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true)
    await page.screenshot({ path: info.outputPath('panel-' + width + '.png') })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  const state = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k)!) as State,
    key,
  )
  const invoiceRows = state.invoices.filter(
    (i) => i.docState === 'Emitida' && i.issued.startsWith('2026'),
  )
  await expect(page.getByLabel('Periodo', { exact: true })).toHaveValue('2026')
  await expect(
    page.getByRole('button', { name: 'PEN', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.kpi').first()).toContainText(
    money(sumMoney(invoiceRows, state), 'PEN'),
  )
  await page.getByRole('button', { name: 'PEN', exact: true }).click()
  await expect(page.locator('.kpi').first()).toContainText(
    money(sumMoney(invoiceRows, { ...state, currency: 'PEN' }), 'PEN'),
  )
  for (const [width, height] of [
    [1366, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.screenshot({
      path: info.outputPath('panel-pen-' + width + '.png'),
    })
  }
  const november = invoiceRows.filter((i) => i.issued.startsWith('2026-11'))
  await expect(
    page.getByRole('button', { name: 'Facturación de Nov' }),
  ).toHaveAttribute(
    'title',
    new RegExp(money(sumMoney(november, { ...state, currency: 'PEN' }), 'PEN')),
  )
  await page.locator('.kpi').first().click()
  await expect(page.getByLabel('Filtrar por moneda original')).toHaveValue('')
  await page.getByLabel('Filtrar por moneda original').selectOption('PEN')
  await expect(page).toHaveURL(/monedaOriginal=PEN/)
  await page.getByRole('button', { name: 'Facturado', exact: true }).click()
  const minimum = Math.min(
    ...invoiceRows.filter((i) => i.currency === 'PEN').map((i) => i.amount),
  )
  await expect(
    page.locator('tbody tr').first().locator('td').nth(4),
  ).toHaveText(money(minimum, 'PEN'))
  await page.goto('/dashboard')
  await expect(
    page.getByRole('button', { name: 'PEN', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await expect(page.locator('.kpi').first()).toContainText(
    money(sumMoney(invoiceRows, { ...state, currency: 'USD' }), 'USD'),
  )
  await page.getByRole('button', { name: 'PEN', exact: true }).click()
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'PEN', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    await page.evaluate(
      (k) => (JSON.parse(localStorage.getItem(k)!) as State).invoices,
      key,
    ),
  ).toEqual(state.invoices)
  await page.keyboard.press('Control+k')
  await page
    .getByPlaceholder('Buscar cliente, contrato, equipo o factura…')
    .fill('Pepsi')
  await page.getByRole('dialog').getByRole('link').first().click()
  await expect(
    page.getByRole('heading', { name: 'Pepsi', exact: true }),
  ).toBeVisible()
  for (const p of [
    'cotizaciones',
    'alquileres',
    'equipos',
    'calendario',
    'servicios',
    'facturas',
    'cobranzas',
    'cobranzas/pagos',
    'cobranzas/compromisos',
    'reportes',
    'ahorro',
    'documentos',
    'configuracion',
  ]) {
    await page.goto('/' + p)
    await expect(page.locator('main h1')).toBeVisible()
  }
  expect(errors).toEqual([])
})
test('Tipo de cambio configurable y reportes en moneda global', async ({
  page,
}) => {
  await page.goto('/configuracion')
  await page.getByLabel('Tipo de cambio de demo (PEN por USD)').fill('4')
  await page.getByRole('button', { name: 'Guardar tipo de cambio' }).click()
  await page.getByRole('button', { name: 'PEN', exact: true }).click()
  await page.goto('/alquileres/ALQ-DEMO-013')
  await expect(page.locator('.summary')).toContainText('60,000.00')
  await expect(page.locator('.context-controls')).toContainText('4.00')
  await page.goto('/reportes')
  await expect(
    page.getByRole('columnheader', { name: 'Importe PEN' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await expect(
    page.getByRole('columnheader', { name: 'Importe USD' }),
  ).toBeVisible()
  await page.goto('/alquileres/ALQ-DEMO-013')
  await expect(page.locator('.summary')).toContainText('15,000.00')
})
test('Cobranza parcial, recibos PDF, adjunto persistente, compromiso y reversión', async ({
  page,
}, info) => {
  test.setTimeout(90000)
  await page.goto('/facturas/FAC-DEMO-013')
  const summary = page.locator('.summary')
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await expect(summary).toContainText('7,000.00')
  await page.getByRole('button', { name: 'PEN', exact: true }).click()
  for (const value of [
    '51,750.00',
    '27,600.00',
    '24,150.00',
    '10,350.00',
    '13,800.00',
  ])
    await expect(summary).toContainText(value)
  await page.getByRole('button', { name: 'Documentos', exact: true }).click()
  for (const [suffix, amount] of [
    ['1301', '3,000.00'],
    ['1302', '4,000.00'],
    ['1303', '1,000.00'],
  ]) {
    const d = await page.evaluate(
      ([key, suffix]) =>
        (JSON.parse(localStorage.getItem(key)!) as State).docs.find(
          (d) => d.payment === 'PAG-DEMO-' + suffix,
        )!.id,
      [key, suffix],
    )
    await page.getByRole('button', { name: 'Ver ' + d, exact: true }).click()
    await expect(page.locator('.sheet')).toContainText(amount)
    await expect(page.locator('.sheet')).toContainText('US$ ' + amount)
    await expect(page.locator('.sheet')).toContainText(
      'Operaciones y datos financieros simulados',
    )
    const ev = page.waitForEvent('download')
    await page
      .getByRole('button', { name: 'Descargar PDF', exact: true })
      .click()
    const dl = await ev,
      buf = await readFile((await dl.path())!)
    expect(buf.toString('latin1')).toContain('%PDF-')
    expect(buf.toString('latin1')).toContain('Pepsi')
    expect(buf.toString('latin1')).toContain(amount)
    expect(buf.toString('latin1')).toContain('US$ ' + amount)
    expect(buf.toString('latin1')).toContain('DEMO-' + suffix)
    if (suffix === '1303') {
      await dl.saveAs(info.outputPath('recibo-1303.pdf'))
      await page.screenshot({ path: info.outputPath('visor.png') })
    }
    await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  }
  await page
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click()
  await page.getByLabel('Importe', { exact: true }).fill('2000')
  await page.getByLabel('Referencia de operación').fill('TRF-DEMO-LIVE-01')
  await page
    .getByLabel('Adjuntar PDF de prueba')
    .setInputFiles(info.outputPath('recibo-1303.pdf'))
  await page.getByRole('button', { name: 'Revisar abono' }).click()
  await expect(page.locator('.confirm-preview')).toContainText(
    'FAC-DEMO-013-C3',
  )
  await page.getByRole('button', { name: 'Confirmar registro' }).click()
  await expect(page).toHaveURL(/\/pagos\//)
  const paymentUrl = page.url()
  // Load a legacy workspace with the local payment and the existing IndexedDB blob.
  const current = stateFromPage(
    await page.evaluate((k) => localStorage.getItem(k), key),
  )
  const previous = legacySeed()
  const payment = current.payments.find(
    (row) => row.ref === 'TRF-DEMO-LIVE-01',
  )!
  previous.currency = 'PEN'
  previous.seq = current.seq
  previous.payments.push(payment)
  previous.docs.push(...current.docs.filter((d) => d.payment === payment.id))
  previous.events.push(
    ...current.events.filter(
      (e) =>
        e.entity === payment.id ||
        current.docs.some((d) => d.payment === payment.id && e.entity === d.id),
    ),
  )
  await page.evaluate(
    ([k, state]) => localStorage.setItem(k, JSON.stringify(state)),
    [key, previous] as const,
  )
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'PEN', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  expect(
    await page.evaluate(
      (k) => (JSON.parse(localStorage.getItem(k)!) as State).payments,
      key,
    ),
  ).toEqual(current.payments)
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!).units.length,
      key,
    ),
  ).toBe(10)
  await expect(
    page.getByText('TRF-DEMO-LIVE-01', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Documentos', exact: true }).click()
  await expect(page.locator('table')).toContainText(
    'Adjunto local · no verificado',
  )
  const attachRow = page
    .getByRole('row')
    .filter({ hasText: 'Adjunto local · no verificado' })
  await attachRow.getByRole('button', { name: /^Ver / }).click()
  await expect(page.locator('object')).toHaveAttribute('data', /^blob:/)
  const dlEvent = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar PDF', exact: true }).click()
  expect(await readFile((await (await dlEvent).path())!)).toEqual(
    await readFile(info.outputPath('recibo-1303.pdf')),
  )
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  const receiptRow = page
    .getByRole('row')
    .filter({ hasText: 'Recibo interno de pago' })
  await receiptRow.getByRole('button', { name: /^Ver / }).click()
  await expect(page.locator('.sheet')).toContainText('2,000.00')
  const dlNew = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar PDF' }).click()
  await (await dlNew).saveAs(info.outputPath('nuevo-recibo.pdf'))
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  for (const path of [
    '/clientes/CLI-013',
    '/alquileres/ALQ-DEMO-013',
    '/facturas/FAC-DEMO-013',
  ]) {
    await page.goto(path)
    for (const val of [
      '51,750.00',
      '34,500.00',
      '17,250.00',
      '3,450.00',
      '13,800.00',
    ])
      await expect(summary).toContainText(val)
  }
  const quota = page
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: '3', exact: true }) })
  await quota.getByRole('button', { name: 'Registrar gestión' }).click()
  await page
    .getByLabel('Resultado de la gestión')
    .fill('Ensayo exclusivo de la cuota 03')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.getByRole('button', { name: 'Historial', exact: true }).click()
  await expect(page.locator('.timeline')).toContainText('FAC-DEMO-013-C3')
  await page.getByRole('button', { name: 'Resumen', exact: true }).click()
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await page.getByRole('button', { name: 'Crear compromiso' }).click()
  await page.getByLabel('Importe', { exact: true }).fill('1000')
  await page.getByLabel('Fecha acordada').fill('2026-12-12')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(summary).toContainText('5,000.00')
  await page.getByRole('button', { name: 'Compromisos', exact: true }).click()
  await expect(page.locator('table')).toContainText('Incumplido')
  await expect(page.locator('table')).toContainText('Pendiente')
  await page
    .getByRole('row')
    .filter({ hasText: '12/12/2026' })
    .getByRole('button', { name: 'Cancelar compromiso' })
    .click()
  await page.getByLabel('Motivo de cancelación').fill('Cambio de coordinación')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.locator('table')).toContainText('Cancelado')
  await expect(page.locator('table')).toContainText('Incumplido')
  await page.getByRole('button', { name: 'PEN', exact: true }).click()
  await page.goto('/dashboard')
  await expect(
    page.getByRole('row').filter({ hasText: 'Pepsi' }),
  ).toContainText('3,450.00')
  await page.goto('/cobranzas')
  await expect(quota.filter({ hasText: 'Pepsi' })).toContainText('3,450.00')
  await page.goto(paymentUrl)
  await page.getByRole('button', { name: 'Revertir pago' }).click()
  await page.getByLabel('Motivo de reversión').fill('Ensayo de reversión')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.goto('/facturas/FAC-DEMO-013')
  await expect(summary).toContainText('24,150.00')
  await expect(summary).toContainText('10,350.00')
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await expect(summary).toContainText('7,000.00')
  await page.goto('/configuracion')
  await page.getByRole('button', { name: 'Restablecer demo' }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Restablecer demo' })
    .click()
  await expect(page).toHaveURL(/dashboard/)
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!).units.length,
      key,
    ),
  ).toBe(10)
  await page.goto('/clientes/CLI-013')
  await expect(
    page.getByRole('heading', { name: 'Pepsi', exact: true }),
  ).toBeVisible()
  expect(
    await page.evaluate(
      (k) =>
        (JSON.parse(localStorage.getItem(k)!) as State).docs.filter(
          (d) => d.file,
        ).length,
      key,
    ),
  ).toBe(0)
})
test('Venta nueva hasta devolución desde formularios', async ({ page }) => {
  await page.goto('/clientes')
  await page.getByRole('button', { name: 'Nuevo cliente' }).click()
  await page.getByLabel('Razón social').fill('Cliente de ensayo')
  await page.getByLabel('Contacto principal').fill('Contacto de prueba')
  await page.getByLabel('Correo de contacto').fill('ensayo@example.com')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Cliente de ensayo', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: 'Crear primera cotización' }),
  ).toBeVisible()
  await page.goto('/clientes/CLI-001')
  await page.getByRole('button', { name: 'Nueva cotización' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page).toHaveURL(/cotizaciones\/COT/)
  await page.getByRole('button', { name: 'Documentos', exact: true }).click()
  await page.getByRole('button', { name: /^Ver DOC/ }).click()
  const quoteDownload = page.waitForEvent('download', { timeout: 15000 })
  await page.getByRole('button', { name: 'Descargar PDF', exact: true }).click()
  expect(
    (await readFile((await (await quoteDownload).path())!)).toString('latin1'),
  ).toContain('RomEx')
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.getByRole('button', { name: 'Actualizar cotización' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.getByRole('button', { name: 'Crear contrato' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.getByRole('button', { name: 'Reservar equipos' }).click()
  await page.getByLabel('CH-005').check()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Conflicto')
  await page.getByLabel('CH-005').uncheck()
  await page.getByLabel('CH-006').check()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  const rental = page.url()
  await page.goto('/calendario')
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: 'CH-006' })
      .getByTitle(/ALQ-DEMO.*RomEx/)
      .first(),
  ).toBeVisible()
  await page.goto(rental)
  await page.getByRole('button', { name: 'Registrar entrega' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.getByRole('button', { name: 'Emitir factura' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page).toHaveURL(/facturas\/FAC/)
  await expect(page.locator('.summary')).toContainText('4,500.00')
  await page
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click()
  await page.getByLabel('Importe', { exact: true }).fill('500')
  await page.getByLabel('Referencia de operación').fill('TRF-VENTA-ENSAYO')
  await page.getByRole('button', { name: 'Revisar abono' }).click()
  await page.getByRole('button', { name: 'Confirmar registro' }).click()
  await expect(page).toHaveURL(/\/pagos\//)
  await page.goto('/clientes/CLI-001')
  await expect(page.locator('.summary')).toContainText('4,000.00')
  await page.goto(rental)
  await page.getByRole('button', { name: 'Renovar', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await page.getByRole('button', { name: 'Registrar devolución' }).click()
  await page
    .getByLabel('Observaciones de inspección')
    .fill('Unidad apta para próximo alquiler.')
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.locator('.page-title')).toContainText('Finalizado')
  await expect(page.locator('.summary')).toContainText('4,000.00')
})

test('PDF inválido, límite, exportación filtrada y recuperación explícita', async ({
  page,
}) => {
  await page.goto('/documentos')
  await page.getByRole('button', { name: 'Adjuntar PDF', exact: true }).click()
  const file = page.getByLabel('Adjuntar PDF de prueba')
  await file.setInputFiles({
    name: 'datos.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('dato de prueba'),
  })
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('PDF válido')
  await file.setInputFiles({
    name: 'grande.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.concat([
      Buffer.from('%PDF-1.4'),
      Buffer.alloc(5 * 1024 * 1024),
    ]),
  })
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('5 MB')
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await page.goto('/cobranzas')
  await page.getByLabel('Buscar en Cartera por cuota').fill('Pepsi')
  const getCsv = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  const csv = await readFile((await (await getCsv).path())!, 'utf8')
  expect(csv).toContain('Pepsi')
  expect(csv).not.toContain('Laive')
  await page.evaluate((k) => localStorage.setItem(k, '{"version":9}'), key)
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'No se pudo abrir la demo' }),
  ).toBeVisible()
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    '{"version":9}',
  )
  page.once('dialog', (d) => d.accept())
  await page
    .getByRole('button', { name: 'Restablecer con confirmación' })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Pagos y cobranzas' }),
  ).toBeVisible()
})

test('No crea pago ni referencia si IndexedDB aborta la escritura', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      this.transaction.abort()
      return request
    }
  })
  await page.goto('/facturas/FAC-DEMO-013')
  const before = stateFromPage(
    await page.evaluate((k) => localStorage.getItem(k), key),
  )
  await page
    .getByRole('button', { name: 'Registrar abono', exact: true })
    .click()
  await page.getByLabel('Importe', { exact: true }).fill('2000')
  await page.getByLabel('Referencia de operación').fill('IDB-ABORTADO')
  await page.getByLabel('Adjuntar PDF de prueba').setInputFiles({
    name: 'muestra.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(new jsPDF().output('arraybuffer')),
  })
  await page.getByRole('button', { name: 'Revisar abono' }).click()
  await page.getByRole('button', { name: 'Confirmar registro' }).click()
  await expect(page.getByRole('alert')).toContainText(
    'No se pudo completar la operación con el PDF local',
  )
  const after = stateFromPage(
    await page.evaluate((k) => localStorage.getItem(k), key),
  )
  expect(after).toEqual(before)
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await expect(page.locator('.summary')).toContainText('24,150.00')
})

test('Aplica el límite acumulado de 30 MB y filtra adjuntos por estado y vínculo', async ({
  page,
}) => {
  await page.goto('/documentos')
  const pdf = Buffer.from(new jsPDF().output('arraybuffer'))
  const atMax = Buffer.alloc(5 * 1024 * 1024, 32)
  pdf.copy(atMax)
  for (let i = 0; i < 6; i++) {
    await page
      .getByRole('button', { name: 'Adjuntar PDF', exact: true })
      .click()
    await page.getByLabel('Adjuntar PDF de prueba').setInputFiles({
      name: 'prueba-' + i + '.pdf',
      mimeType: 'application/pdf',
      buffer: atMax,
    })
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Adjuntar PDF', exact: true }).click()
  await page.getByLabel('Adjuntar PDF de prueba').setInputFiles({
    name: 'excede.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  })
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('30 MB')
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
  const snapshot = stateFromPage(
    await page.evaluate((k) => localStorage.getItem(k), key),
  )
  expect(snapshot.docs.filter((d) => d.file)).toHaveLength(6)
  expect(snapshot.docs.reduce((a, b) => a + b.bytes, 0)).toBe(30 * 1024 * 1024)
  await page.getByRole('button', { name: 'Filtrar biblioteca' }).click()
  await page
    .getByLabel('Estado documental', { exact: true })
    .selectOption('Sin verificar')
  await page
    .getByLabel('Vínculo documental', { exact: true })
    .selectOption('Cliente')
  await expect(
    page.getByRole('row').filter({ hasText: 'Adjunto local · no verificado' }),
  ).toHaveCount(6)
  await page
    .getByLabel('Vínculo documental', { exact: true })
    .selectOption('Factura')
  await expect(
    page.getByText('No hay registros para esta consulta.'),
  ).toBeVisible()
})

test('Flota de diez equipos en panel, calendario, reportes y expedientes', async ({
  page,
}, info) => {
  await page.goto('/dashboard')
  const fleet = page.locator('.fleet-chart')
  await expect(fleet.locator('.donut b')).toHaveText('10')
  await expect(fleet.getByRole('link', { name: /^Alquilado/ })).toContainText(
    '5',
  )
  await expect(fleet.getByRole('link', { name: /^Disponible/ })).toContainText(
    '2',
  )
  await page.goto('/equipos')
  await expect(page.locator('.summary')).toContainText('940 TON')
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await expect(
    page.getByRole('row').filter({ hasText: 'CH-010' }),
  ).toContainText('Fuera de servicio')
  await page.screenshot({ path: info.outputPath('inventario.png') })
  await page.goto('/calendario')
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await expect(
    page
      .getByRole('row')
      .filter({ hasText: 'CH-014' })
      .getByRole('link', { name: 'M' })
      .first(),
  ).toBeVisible()
  await page.goto('/reportes')
  await page.getByRole('button', { name: 'Utilización', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(10)
  await page.goto('/equipos/CH-016')
  await page.getByRole('button', { name: 'Documentos', exact: true }).click()
  await expect(
    page.getByRole('row').filter({ hasText: 'Pepsi' }).first(),
  ).toBeVisible()
  await page.keyboard.press('Control+k')
  await page
    .getByPlaceholder('Buscar cliente, contrato, equipo o factura…')
    .fill('CH-018')
  await expect(
    page.getByRole('dialog').getByText('Sin resultados.'),
  ).toBeVisible()
})

test('Una reserva antigua incompatible se conserva hasta confirmar el restablecimiento', async ({
  page,
}) => {
  await page.goto('/dashboard')
  const previous = legacySeed()
  const offer = previous.quotes.find((q) => q.id === 'COT-DEMO-003')!
  const local = makeRental(previous, offer, '2026-12-09', '2027-01-08')
  reserve(previous, local, ['CH-008'])
  await page.evaluate(
    ([k, state]) => localStorage.setItem(k, JSON.stringify(state)),
    [key, previous] as const,
  )
  await page.reload()
  await expect(
    page.getByText(/actualización a 10 chillers entra en conflicto/),
  ).toBeVisible()
  await expect(page.getByText(/unidad retirada CH-008/)).toBeVisible()
  const persisted = stateFromPage(
    await page.evaluate((k) => localStorage.getItem(k), key),
  )
  expect(persisted.rentals.find((r) => r.id === local.id)?.assigned).toEqual([
    'CH-008',
  ])
  expect(persisted.version).toBe(2)
  page.once('dialog', (dialog) => dialog.accept())
  await page
    .getByRole('button', { name: 'Restablecer con confirmación' })
    .click()
  await expect(page.locator('.donut b')).toHaveText('10')
  expect(
    stateFromPage(await page.evaluate((k) => localStorage.getItem(k), key))
      .version,
  ).toBe(4)
})

test('Panel histórico por año, todos, mes y rango con preferencia persistente', async ({
  page,
}) => {
  await page.goto('/dashboard')
  const period = page.getByLabel('Periodo', { exact: true })
  const kpis = page.locator('.kpi')
  for (const [year, amount, cartera] of [
    ['2023', '124,900.00', '6,300.00'],
    ['2024', '148,220.00', '0.00'],
    ['2025', '172,100.00', '4,931.96'],
    ['2026', '154,350.00', '37,788.10'],
  ]) {
    await period.selectOption(year)
    await expect(kpis.first()).toContainText(amount)
    await expect(kpis.nth(2)).toContainText(cartera)
    await expect(page.locator('.bars button')).toHaveCount(12)
  }
  await period.selectOption('all')
  await expect(kpis.first()).toContainText('599,570.00')
  await expect(page.locator('.bars button')).toHaveCount(4)
  await period.selectOption('month')
  await page.getByLabel('Año del mes').selectOption('2023')
  await page.getByLabel('Mes', { exact: true }).selectOption('12')
  await expect(kpis.first()).toContainText('6,300.00')
  await expect(kpis.nth(1)).toContainText('0.00')
  await period.selectOption('custom')
  await page.getByLabel('Fecha inicial').fill('2024-01-01')
  await page.getByLabel('Fecha final').fill('2024-01-10')
  await expect(kpis.nth(1)).toContainText('11,302.50')
  await page.getByRole('button', { name: 'USD', exact: true }).click()
  await page.reload()
  await expect(period).toHaveValue('custom')
  await expect(page.getByLabel('Fecha final')).toHaveValue('2024-01-10')
  await expect(
    page.getByRole('button', { name: 'USD', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/reportes')
  await page
    .getByRole('button', { name: 'Comparativo anual', exact: true })
    .click()
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(5)
})

test('Auditoría de Globalplast y descarga de un recibo original de 2023', async ({
  page,
}, info) => {
  await page.goto('/dashboard')
  await page.getByRole('button', { name: /Buscar en el ERP/ }).click()
  await page
    .getByPlaceholder('Buscar cliente, contrato, equipo o factura…')
    .fill('Globalplast Perú')
  await page.getByRole('dialog').getByRole('link').first().click()
  await expect(page).toHaveURL(/clientes\/CLI-008/)
  await page.getByRole('button', { name: 'Contratos', exact: true }).click()
  await expect(page.getByRole('row')).toHaveCount(5)
  await page.getByLabel('Periodo de registros').selectOption('2023')
  await expect(page.getByRole('row')).toHaveCount(2)
  await page.getByRole('link', { name: 'ALQ-DEMO-031', exact: true }).click()
  await page.getByRole('button', { name: 'Facturas', exact: true }).click()
  await expect(page.getByRole('table')).toContainText('01/05/2023')
  await page.getByRole('button', { name: 'Documentos', exact: true }).click()
  await page.getByLabel('Periodo documental').selectOption('2023')
  const row = page
    .getByRole('row')
    .filter({ hasText: 'Recibo interno de pago' })
    .first()
  const doc = await row
    .getByRole('button', { name: /^Ver DOC/ })
    .getAttribute('aria-label')
  await page.getByRole('button', { name: /Buscar en el ERP/ }).click()
  await page
    .getByPlaceholder('Buscar cliente, contrato, equipo o factura…')
    .fill(doc!.slice(4))
  await page.getByRole('dialog').getByRole('link').first().click()
  await expect(page.locator('.sheet')).toContainText('Globalplast Perú')
  await expect(page.locator('.sheet')).toContainText('/2023')
  await expect(page.locator('.sheet')).toContainText('5,750.00')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descargar PDF' }).click()
  const pdf = await download
  const bytes = await readFile((await pdf.path())!)
  expect(bytes.toString('latin1')).toContain('%PDF-')
  expect(bytes.toString('latin1')).toContain('/2023')
  await pdf.saveAs(info.outputPath('recibo-2023.pdf'))
  await page.screenshot({ path: info.outputPath('visor-historico.png') })
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.goto('/equipos/CH-003')
  await page.getByRole('button', { name: 'Contratos', exact: true }).click()
  await page.getByLabel('Periodo de registros').selectOption('2023')
  await expect(page.getByRole('table')).toContainText('ALQ-DEMO-031')
})

test('Expediente integral con filtros, documentos y estados independientes', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const period = page.getByLabel('Periodo de operaciones')
  for (const [customer, year, code] of [
    ['008', '2023', '031'],
    ['007', '2024', '007'],
  ]) {
    await page.goto('/clientes/CLI-' + customer)
    if (customer === '008')
      await expect(page.locator('.op-years>section>h3')).toHaveText([
        '2026',
        '2025',
        '2024',
        '2023',
      ])
    await period.selectOption(year)
    const toggle = page
      .locator('.operation-toggle')
      .filter({ hasText: 'ALQ-DEMO-' + code })
    await toggle.click()
    const cycle = page.locator('.cycle')
    await expect(cycle).toContainText('Factura emitida')
    await cycle.getByLabel('Mostrar etapas').selectOption('Pagos')
    await cycle.locator('.stage-doc button:first-child').first().click()
    await expect(page.locator('dialog .sheet')).toContainText('/' + year)
    await page.keyboard.press('Escape')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(period).toHaveValue(year)
    const download = page.waitForEvent('download', { timeout: 15000 })
    await cycle.locator('.stage-doc button:last-child').first().click()
    expect(
      (await readFile((await (await download).path())!)).toString('latin1'),
    ).toContain('/' + year)
    await toggle.click()
    await expect(cycle).toHaveCount(0)
  }
  await page.goto('/clientes/CLI-005')
  await page
    .locator('.operation-toggle')
    .filter({ hasText: 'Reservado' })
    .click()
  await expect(page.locator('.cycle')).toContainText('Entrega prevista')
  await expect(page.locator('.cycle')).not.toContainText('Factura emitida')
  await expect(page.locator('.cycle')).not.toContainText('Entrega e inicio')
  await page.goto('/clientes/CLI-017')
  const closed = page
    .locator('.operation-toggle')
    .filter({ hasText: 'Finalizado' })
  await expect(closed).toContainText('Vencido')
  await closed.click()
  await expect(page.locator('.cycle')).toContainText('Reversión del pago')
  expect(errors).toEqual([])
})

test('Abono contextual conserva la operación y actualiza la cartera', async ({
  page,
}) => {
  await page.goto('/clientes/CLI-013')
  await page.getByLabel('Buscar operación').fill('TRF-DEMO-1303')
  await page.locator('.operation-toggle').click()
  const cycle = page.locator('.cycle')
  await expect(cycle.locator('.schedule>div')).toHaveCount(4)
  const billing = cycle.locator('.stage-group').filter({ hasText: 'Facturación' })
  await expect(billing).not.toHaveAttribute('open', '')
  await billing.locator(':scope > summary').click()
  await expect(billing).toContainText('30/11/2026 · 9 días de atraso')
  await expect(billing).toContainText('30/12/2026 · Faltan 21 días')
  await expect(billing).toContainText('Pagada el 05/11/2026')
  await expect(cycle.locator('.commitment')).toContainText('4 días de incumplimiento')
  await expect(cycle).toContainText('Incumplido')
  await expect(cycle).toContainText('24,150.00')
  await cycle.getByLabel('Mostrar etapas').selectOption('Pagos')
  await expect(cycle.locator('.stage')).toHaveCount(3)
  await cycle.getByRole('button', { name: 'Registrar abono' }).click()
  await page.getByLabel('Importe', { exact: true }).fill('2000')
  await page.getByLabel('Referencia de operación').fill('PRUEBA-360')
  await page.getByRole('button', { name: 'Revisar abono' }).click()
  await page.getByRole('button', { name: 'Confirmar registro' }).click()
  await expect(cycle).toContainText('PRUEBA-360')
  await expect(cycle).toContainText('17,250.00')
  await expect(cycle.locator('.stage')).toHaveCount(4)
  await page.goto('/facturas/FAC-DEMO-013')
  await expect(page.locator('.summary')).toContainText('3,450.00')
  await page.goto('/dashboard')
  await expect(page.locator('.kpi').nth(2)).toContainText('30,888.10')
})
