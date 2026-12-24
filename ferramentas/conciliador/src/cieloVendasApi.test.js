import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCieloApi } from './reconciliation.js'

// Arquivo INVENTADO no layout 015 (posições começam em 1, como no manual).
const fixo = (tamanho, campos) => {
  const linha = Array(tamanho).fill(' ')
  for (const [posicao, valor] of campos) [...valor].forEach((c, i) => { linha[posicao - 1 + i] = c })
  return linha.join('')
}
const venda = (nsu, ddmmaaaa) => fixo(760, [[1, 'E'], [12, '001'], [15, '001'], [20, '01'], [22, 'A1B2C3'], [28, '01'], [176, nsu], [247, '+'], [248, '0000000004500'], [275, '+'], [276, '0000000004400'], [471, '101500'], [566, ddmmaaaa]])
const arquivo = (vendas) => ({
  nome: 'CIELO03',
  texto: [fixo(100, [[1, '0'], [43, 'CIELO'], [48, '03'], [71, '015']]), ...vendas, fixo(40, [[1, '9'], [2, String(vendas.length).padStart(11, '0')]])].join('\r\n'),
})

test('parseCieloApi: fica só com as vendas do período, sem repetir, e diz os dias sem venda', () => {
  const { rows, diasSemVendas } = parseCieloApi([
    arquivo([venda('000001', '22122026'), venda('000002', '23122026')]),
    arquivo([venda('000002', '23122026'), venda('000003', '24122026')]),
  ], '2026-12-23', '2026-12-23')
  assert.deepEqual(rows.map((row) => [row.data, row.nsu, row.valor, row.forma]), [['23/12/2026', '000002', 45, 'CARTAO']])
  assert.deepEqual(diasSemVendas, [])
  assert.deepEqual(parseCieloApi([], '2026-12-30', '2027-01-01').diasSemVendas, ['2026-12-30', '2026-12-31', '2027-01-01'])
})
