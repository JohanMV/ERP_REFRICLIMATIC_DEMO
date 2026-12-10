import type { State, Doc } from './domain'
import { CUT, event, requireThat, uid } from './domain'
import { upgradeState } from './migrate'
import { seed } from './seed'
export const KEY = 'refriclimatic.workspace.v1'
export function readState(): State {
  const value = localStorage.getItem(KEY)
  if (!value) {
    const initial = seed()
    save(initial)
    return initial
  }
  const stored = JSON.parse(value)
  const state = upgradeState(stored)
  if (stored.version !== state.version) save(state)
  return state
}
export function save(s: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    throw Error(
      'No se pudo guardar en este navegador. Revise el espacio disponible.',
    )
  }
}
const openFiles = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const q = indexedDB.open('refriclimatic.archivos', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('pdf')
    q.onerror = () =>
      reject(Error('No se pudo abrir el almacenamiento de adjuntos.'))
    q.onsuccess = () => resolve(q.result)
  })
async function files<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await openFiles()
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction
    let req: IDBRequest<T>
    try {
      tx = db.transaction('pdf', mode)
      req = op(tx.objectStore('pdf'))
    } catch {
      db.close()
      reject(Error('No se pudo completar la operación con el PDF local.'))
      return
    }
    tx.oncomplete = () => {
      db.close()
      resolve(req.result)
    }
    tx.onabort = tx.onerror = () => {
      db.close()
      reject(Error('No se pudo completar la operación con el PDF local.'))
    }
  })
}
export const original = async (key: string): Promise<Blob> => {
  const blob = await files('readonly', (s) => s.get(key))
  requireThat(blob instanceof Blob, 'No se encontró el archivo original.')
  return blob
}
export const clearFiles = () => files('readwrite', (s) => s.clear())
export const removeFile = (key: string) =>
  files('readwrite', (s) => s.delete(key))
const MIB = 1024 * 1024
function checkAttachmentLimit(file: File, s: State) {
  requireThat(
    file.size <= 5 * MIB &&
      s.docs.reduce((total, doc) => total + doc.bytes, 0) + file.size <=
        30 * MIB,
    'Límite de 5 MB por PDF y 30 MB por demo.',
  )
}
export async function putFile(file: File, s: State) {
  requireThat(
    file.name.toLowerCase().endsWith('.pdf') &&
      (!file.type || file.type === 'application/pdf') &&
      (await file.slice(0, 5).text()) === '%PDF-',
    'Seleccione un PDF válido.',
  )
  checkAttachmentLimit(file, s)
  const key = crypto.randomUUID()
  await files('readwrite', (o) => o.put(file, key))
  return key
}
export function attach(
  s: State,
  key: string,
  f: File,
  links: Pick<
    Doc,
    'customer' | 'rental' | 'invoices' | 'payment' | 'service' | 'quote'
  >,
) {
  checkAttachmentLimit(f, s)
  const d: Doc = {
    ...links,
    id: uid(s, 'ADJ'),
    file: key,
    title: f.name,
    bytes: f.size,
    kind: 'Adjunto local',
    on: CUT,
    actor: s.actor,
    amount: '',
    fields: [],
    lines: [],
  }
  s.docs.push(d)
  event(s, d.customer, d.id, 'PDF adjuntado · ' + f.name)
  return d
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export function csv(name: string, rows: string[][]) {
  download(
    new Blob(
      [
        '\uFEFF' +
          rows
            .map((r) =>
              r
                .map(
                  (cell) =>
                    '"' +
                    (/^[=+@-]/.test(cell) ? "'" : '') +
                    cell.replaceAll('"', '""') +
                    '"',
                )
                .join(';'),
            )
            .join('\r\n'),
      ],
      { type: 'text/csv;charset=utf-8' },
    ),
    name + '.csv',
  )
}
