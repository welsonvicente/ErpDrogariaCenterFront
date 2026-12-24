import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCieloCsv, parsePaggpixApi, resumoPorFonte } from './reconciliation.js'

// Valores INVENTADOS.
test('o líquido vem do CSV da Cielo e da API do PaggPix', () => {
  const [linha] = parseCieloCsv(['Data da venda;Hora da venda;Forma de pagamento;Bandeira;Valor bruto;Valor líquido;Status da venda', '23/12/2026;10:00;Crédito à vista;Visa;1.000,00;971,10;Aprovada'].join('\n'))
  assert.equal(linha.valor, 1000)
  assert.equal(linha.valorLiquido, 971.1)
  const [pix, semLiquido] = parsePaggpixApi([{ data: '23/12/2026', hora: '10:00:00', valor: 55, valorLiquido: 54.73 }, { data: '23/12/2026', hora: '11:00:00', valor: 30, valorLiquido: null }])
  assert.equal(pix.valorLiquido, 54.73)
  assert.equal('valorLiquido' in semLiquido, false)
})

test('resumoPorFonte: soma a Trier por forma de pagamento e o bruto, líquido e taxa de cada fonte', () => {
  const venda = (valor, forma, extra = {}) => ({ data: '23/12/2026', valor, forma, ...extra })
  const recebido = (valor, valorLiquido, forma, status) => ({ data: '23/12/2026', valor, valorLiquido, forma, status })
  const files = {
    trier: { rows: [venda(10.1, 'PIX'), venda(100, 'PIX', { paymentBreakdown: [{ forma: 'PIX', valor: 60 }, { forma: 'DINHEIRO', valor: 40 }] }), venda(25.2, 'CARTAO'), venda(5, 'DINHEIRO'), venda(-8, 'PIX', { isDev: true }), { ...venda(999, 'PIX'), data: '22/12/2026' }] },
    pagpix: { rows: [recebido(10.1, 10, undefined, 'PAGO'), recebido(60, 59.7, undefined, 'PAGO')] },
    cielo: { rows: [recebido(25.2, 24.5, 'CARTAO', 'APROVADA'), recebido(14, 13.98, 'PIX', 'APROVADA'), recebido(500, 490, 'CARTAO', 'CANCELADA')] },
  }
  const { trier, pagpix, cielo } = resumoPorFonte(files, (data) => data === '23/12/2026')
  assert.deepEqual([trier.quantidade, trier.total, trier.pix, trier.cartao, trier.outros, trier.devolucoes], [4, 140.3, 70.1, 25.2, 45, 8])
  assert.deepEqual([pagpix.bruto, pagpix.liquido, pagpix.taxa], [70.1, 69.7, 0.4])
  assert.deepEqual([cielo.quantidade, cielo.bruto, cielo.liquido, cielo.taxa, cielo.cartao, cielo.pix], [2, 39.2, 38.48, 0.72, 25.2, 14])
  // uma linha sem líquido: não mostra um líquido pela metade
  files.cielo.rows.push({ data: '23/12/2026', valor: 1, forma: 'CARTAO', status: 'APROVADA' })
  assert.equal(resumoPorFonte(files).cielo.liquido, null)
  assert.equal(resumoPorFonte({}).cielo, null)
})
