import { pad } from './domain'

const companies = [
  ['RomEx', 'Agroexportación de café y cacao'],
  ['Industrias San Miguel (ISM)', 'Bebidas y alimentos'],
  ['Surpack', 'Envases y embalajes'],
  ['R&M Consulting', 'Consultoría empresarial'],
  ['Backus', 'Industria cervecera'],
  ['Gloria S.A.', 'Lácteos y alimentos'],
  ['PRECOR', 'Construcción en acero'],
  ['Globalplast Perú', 'Manufactura de plásticos'],
  ['Eurotubo', 'Tuberías y conexiones'],
  ['Iberoplast', 'Envases plásticos'],
  ['Solpack', 'Embalajes flexibles'],
  ['Coca-Cola', 'Bebidas no alcohólicas'],
  ['Pepsi', 'Bebidas no alcohólicas'],
  ['Alicorp', 'Consumo masivo y alimentos'],
  ['Nestlé Perú', 'Alimentos y bebidas'],
  ['San Fernando', 'Avicultura y alimentos'],
  ['Laive', 'Lácteos y alimentos'],
  ['Grupo AJE', 'Bebidas no alcohólicas'],
  ['Molitalia', 'Alimentos procesados'],
  ['UNACEM', 'Cemento y materiales de construcción'],
] as const

export const customerPresets = companies.map(([name, sector], index) => ({
  id: 'CLI-' + pad(index + 1),
  name,
  sector,
  illustrative: index >= 11,
}))

export const presetById = new Map(
  customerPresets.map((preset) => [preset.id, preset]),
)
