import type { Doc, State } from './domain'
import { get } from './domain'
import { download, original } from './storage'
import { DEMO_NOTICE } from './money-view'
import { presetById } from './customer-presets'
export const documentText = (value: string) =>
  value
    .replaceAll('ciclo(s)', 'periodo(s) de alquiler')
    .replaceAll('por ciclo', 'por periodo de alquiler')
export const footer =
  'Documento de demostración. No válido para efectos tributarios ni como acreditación bancaria.'
export async function pdf(s: State, d: Doc) {
  if (d.file) {
    download(await original(d.file), d.title)
    return
  }
  const { jsPDF } = await import('jspdf')
  const p = new jsPDF({ putOnlyUsedFonts: true })
  let y = 22
  const space = (needed: number) => {
    if (y + needed > 267) {
      p.addPage()
      y = 22
    }
  }
  const payment = d.payment ? get(s.payments, d.payment) : undefined
  const invoice =
    d.kind === 'Factura de alquiler' && d.invoices.length
      ? get(s.invoices, d.invoices[0])
      : undefined
  const status = payment?.status || invoice?.docState || ''
  const line = (str: string, size = 10, bold = false, x = 18, width = 174) => {
    p.setFont('helvetica', bold ? 'bold' : 'normal')
    p.setFontSize(size)
    p.setTextColor(23, 43, 61)
    const lines: string[] = p.splitTextToSize(str, width)
    for (const l of lines) {
      if (y > 265) {
        p.addPage()
        y = 22
      }
      p.text(l, x, y)
      y += size * 0.45 + 1
    }
  }
  p.setDrawColor(18, 52, 81)
  p.setLineWidth(0.35)
  const snowflake = { x: 22, y: 22, radius: 4 }
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3
    const x = snowflake.x + Math.cos(angle) * snowflake.radius
    const y = snowflake.y + Math.sin(angle) * snowflake.radius
    p.line(snowflake.x, snowflake.y, x, y)
    for (const offset of [-0.65, 0.65]) {
      p.line(
        x,
        y,
        x - 1.8 * Math.cos(angle + offset),
        y - 1.8 * Math.sin(angle + offset),
      )
    }
  }
  line('REFRICLIMATIC', 19, true, 30)
  line('S.A.C. · Soluciones de refrigeración', 10, false, 30)
  p.setFontSize(10)
  p.text('DEMO', 178, 22)
  p.setDrawColor(18, 52, 81)
  p.line(18, y + 2, 192, y + 2)
  y += 18
  p.setFontSize(16)
  p.setFont('helvetica', 'bold')
  p.text(d.title.toUpperCase(), 105, y, { align: 'center' })
  y += 10
  line(d.id + (status ? '   |   ' + status : ''), 10, true)
  y += 5
  for (let i = 0; i < d.fields.length; i += 2) {
    p.setFontSize(11)
    p.setFont('helvetica', 'bold')
    const needed =
      Math.max(
        ...d.fields
          .slice(i, i + 2)
          .map((f) => p.splitTextToSize(f[1], 78).length),
      ) *
        6 +
      12
    space(needed)
    const start = y
    let bottom = start
    for (let j = 0; j < 2; j++) {
      const f = d.fields[i + j]
      if (!f) continue
      y = start
      line(f[0], 9, false, 18 + j * 90, 78)
      line(f[1], 11, true, 18 + j * 90, 78)
      bottom = Math.max(bottom, y)
    }
    y = bottom + 5
  }
  if (d.amount) {
    space(35)
    p.setFillColor(245, 247, 250)
    p.rect(18, y - 3, 174, 25, 'F')
    y += 4
    line(d.payment ? 'Importe del abono' : 'Importe total', 9, false, 23)
    y += 3
    line(d.amount, 18, true, 23)
    y += 7
  }
  if (d.lines.length) {
    space(19)
    line(
      d.payment ? 'Imputaciones del abono' : 'Detalle del documento',
      11,
      true,
    )
    y += 4
  }
  for (const [key, value] of d.lines) {
    const label = documentText(key),
      val = documentText(value)
    p.setFontSize(10)
    const height =
      Math.max(
        p.splitTextToSize(label, 101).length,
        p.splitTextToSize(val, 65).length,
      ) *
        5.5 +
      4
    space(height)
    p.setDrawColor(220, 227, 234)
    p.line(18, y - 3, 192, y - 3)
    const start = y
    line(label, 10, false, 18, 101)
    const bottom = y
    y = start
    line(val, 10, true, 125, 65)
    y = Math.max(bottom, y) + 4
  }
  if (payment?.reason) line('Reversión: ' + payment.reason)
  if (invoice?.voidReason) line('Anulación: ' + invoice.voidReason)
  for (let n = 1; n <= p.getNumberOfPages(); n++) {
    p.setPage(n)
    p.setFont('helvetica', 'normal')
    p.setFontSize(8)
    if (presetById.get(d.customer)?.illustrative) {
      p.text(
        'Referencia ilustrativa · Vínculo comercial sin confirmar',
        18,
        272,
      )
    }
    p.text(DEMO_NOTICE, 18, 277)
    p.text(footer, 18, 282)
    p.text(n + ' / ' + p.getNumberOfPages(), 185, 288)
  }
  p.save(d.id + '.pdf')
}
