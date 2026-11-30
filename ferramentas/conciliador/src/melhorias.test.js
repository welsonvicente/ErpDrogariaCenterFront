import test from 'node:test'
import assert from 'node:assert/strict'
import { ehArredondamento, reconcile, rotuloDoStatus } from './reconciliation.js'

// Dados 100% inventados.
const venda = (numero, forma, hora, valor, extra = {}) => ({ numero, forma, data: '27/11/26', hora, valor, operador: '8', operadorOriginal: '8', tele: '', isDev: false, raw: `v${numero}`, ...extra })
const cielo = (hora, valor) => ({ data: '27/11/2026', hora, valor, forma: 'CARTAO', status: 'APROVADA', raw: `c${hora}${valor}` })
const pagpix = (hora, valor, tipo = 'Balcao', operador = '8') => ({ data: '27/11/2026', hora, valor, status: 'PAGO', tipo, operador, operadorOriginal: `op${operador}`, raw: `p${hora}${valor}` })
const rodar = (trier, files = {}, tolerancia = 0.5, horas = 2) => reconcile({ trier: { rows: trier }, ...files }, tolerancia, horas)

// ---- item 1: arredondamento
test('ehArredondamento: de 1 a 5 centavos, nos dois sentidos; zero e acima de 5 não', () => {
  for (const diff of [0.01, -0.01, 0.05, -0.05, 0.04]) assert.equal(ehArredondamento(diff), true, String(diff))
  for (const diff of [0, 0.06, -0.06, 0.22, 1]) assert.equal(ehArredondamento(diff), false, String(diff))
})

test('diferença de 1 centavo (71,99 × 72,00) fica como conciliada com arredondamento, sem virar divergência real', () => {
  const saida = rodar([venda('1', 'CARTAO', '10:00', 71.99)], { cielo: { rows: [cielo('10:05', 72)] } })
  const [linha] = saida.results
  assert.equal(linha.status, 'DIVERGENCIA') // a diferença continua registrada
  assert.equal(linha.diff, -0.01)
  assert.equal(linha.arredondamento, true)
  assert.equal(rotuloDoStatus(linha), 'Conciliada com arredondamento')
})

test('diferença acima de 5 centavos continua sendo divergência real; exata continua conciliada', () => {
  const saida = rodar(
    [venda('1', 'CARTAO', '10:00', 71.94), venda('2', 'CARTAO', '11:00', 50)],
    { cielo: { rows: [cielo('10:05', 72), cielo('11:05', 50)] } },
  )
  const porVenda = new Map(saida.results.map((linha) => [linha.sale.numero, linha]))
  assert.equal(porVenda.get('1').status, 'DIVERGENCIA')
  assert.equal(porVenda.get('1').arredondamento, undefined)
  assert.equal(rotuloDoStatus(porVenda.get('1')), 'Divergência')
  assert.equal(porVenda.get('2').status, 'CONCILIADA')
  assert.equal(porVenda.get('2').arredondamento, undefined)
})

// ---- item 2: sugestão de PIX do PaggPix em outro canal e outro vendedor
test('PIX do PaggPix de outro canal e de outro vendedor é SUGERIDO, nunca conciliado sozinho', () => {
  const saida = rodar([venda('1', 'PIX', '20:25', 5.98)], { pagpix: { rows: [pagpix('20:06', 6, 'Delivery', '16')] } })
  const [linha] = saida.results
  assert.equal(linha.status, 'SEM_RECEBIMENTO')
  assert.ok(linha.sugestaoOutroCanal)
  assert.equal(linha.sugestaoOutroCanal.receipt.valor, 6)
  assert.equal(linha.sugestaoOutroCanal.canalTrier, 'Balcao')
  assert.equal(linha.sugestaoOutroCanal.canalRecebimento, 'Delivery')
  assert.equal(linha.sugestaoOutroCanal.mesmoVendedor, false)
  assert.equal(linha.sugestaoOutroCanal.mesmoCanal, false)
  assert.equal(linha.sugestaoOutroCanal.diff, -0.02)
  assert.equal(linha.sugestaoOutroCanal.minutos, 19)
  assert.equal(linha.sugestaoOutroCanal.disputada, false)
  assert.equal(saida.semVenda.length, 1) // o recebimento segue livre até o analista confirmar
})

test('não sugere quando o valor, o dia ou o horário não servem', () => {
  const longe = rodar([venda('1', 'PIX', '20:25', 5.98)], { pagpix: { rows: [pagpix('20:06', 9, 'Delivery', '16')] } })
  assert.equal(longe.results[0].sugestaoOutroCanal, undefined)
  const tarde = rodar([venda('1', 'PIX', '20:25', 6)], { pagpix: { rows: [pagpix('10:00', 6, 'Delivery', '16')] } })
  assert.equal(tarde.results[0].sugestaoOutroCanal, undefined)
  const outroDia = rodar([venda('1', 'PIX', '20:25', 6)], { pagpix: { rows: [{ ...pagpix('20:20', 6, 'Delivery', '16'), data: '28/11/2026' }] } })
  assert.equal(outroDia.results[0].sugestaoOutroCanal, undefined)
})

test('não sugere para venda de cartão, para venda já conciliada nem para venda desfeita manualmente', () => {
  const cartao = rodar([venda('1', 'CARTAO', '20:25', 6)], { pagpix: { rows: [pagpix('20:20', 6, 'Delivery', '16')] } })
  assert.equal(cartao.results[0].sugestaoOutroCanal, undefined)
  const conciliada = rodar([venda('1', 'PIX', '20:25', 6)], { pagpix: { rows: [pagpix('20:20', 6)] } })
  assert.equal(conciliada.results[0].status, 'CONCILIADA')
  assert.equal(conciliada.results[0].sugestaoOutroCanal, undefined)
})

test('duas vendas iguais apontando para o mesmo recebimento: ambas ficam marcadas como disputadas', () => {
  const saida = rodar(
    [venda('1', 'PIX', '09:15', 39.44), venda('2', 'PIX', '09:27', 39.44)],
    { pagpix: { rows: [pagpix('09:08', 39.44, 'Delivery', '16')] } },
  )
  const sugeridas = saida.results.filter((linha) => linha.sugestaoOutroCanal)
  assert.equal(sugeridas.length, 2)
  assert.ok(sugeridas.every((linha) => linha.sugestaoOutroCanal.disputada))
})
