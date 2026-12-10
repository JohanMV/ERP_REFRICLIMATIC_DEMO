import { pad } from './domain'

const companies = [
  ['Empresa Demo 01', 'Agroexportación de café y cacao'],
  ['Empresa Demo 02', 'Bebidas y alimentos'],
  ['Empresa Demo 03', 'Envases y embalajes'],
  ['Empresa Demo 04', 'Consultoría empresarial'],
  ['Empresa Demo 05', 'Industria cervecera'],
  ['Empresa Demo 06', 'Lácteos y alimentos'],
  ['Empresa Demo 07', 'Construcción en acero'],
  ['Empresa Demo 08', 'Manufactura de plásticos'],
  ['Empresa Demo 09', 'Tuberías y conexiones'],
  ['Empresa Demo 10', 'Envases plásticos'],
  ['Empresa Demo 11', 'Embalajes flexibles'],
  ['Empresa Demo 12', 'Bebidas no alcohólicas'],
  ['Empresa Demo 13', 'Bebidas no alcohólicas'],
  ['Empresa Demo 14', 'Consumo masivo y alimentos'],
  ['Empresa Demo 15', 'Alimentos y bebidas'],
  ['Empresa Demo 16', 'Avicultura y alimentos'],
  ['Empresa Demo 17', 'Lácteos y alimentos'],
  ['Empresa Demo 18', 'Bebidas no alcohólicas'],
  ['Empresa Demo 19', 'Alimentos procesados'],
  ['Empresa Demo 20', 'Cemento y materiales de construcción'],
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
