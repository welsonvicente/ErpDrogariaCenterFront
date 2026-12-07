import test from 'node:test'
import assert from 'node:assert/strict'
import { diasEmBlocos, parseTrierApi, reconcile } from './reconciliation.js'

// Dados 100% inventados; a forma é a que o endpoint GET /api/conciliador/trier/vendas devolve.
const venda = (numero, forma, hora, valor, extra = {}) => ({
  numero, forma, operador: '8', tele: '', isDev: false, numeroOrigem: null, data: '05/12/2026', hora, valor,
  valorBruto: valor, descontoValor: 0, descontoPercentual: 0, valorLiquido: valor, pagamentos: [], ...extra,
})
const pagpix = (hora, valor) => ({ data: '05/12/2026', hora, valor, status: 'PAGO', tipo: 'Balcao', operador: '8', operadorOriginal: 'op8', raw: `p${hora}${valor}` })
const cielo = (hora, valor) => ({ data: '05/12/2026', hora, valor, forma: 'CARTAO', status: 'APROVADA', raw: `c${hora}${valor}` })

test('parseTrierApi: vira o mesmo formato do relatório (hora HH:MM, operador, tele, desconto, pagamentos)', () => {
  const [pix, cartao, dividida] = parseTrierApi([
    venda('100', 'PIX', '15:16:07', 10, { pagamentos: [{ forma: 'PIX', valor: 10 }] }),
    venda('101', 'CARTAO', '08:00:00', 90, { operador: '8', tele: 'Sim', valorBruto: 100, descontoValor: 10, descontoPercentual: 10, pagamentos: [{ forma: 'CARTAO', valor: 90 }] }),
    venda('103', 'PIX', '10:00:00', 125.36, { pagamentos: [{ forma: 'PIX', valor: 65.36 }, { forma: 'DINHEIRO', valor: 60 }] }),
  ])
  assert.equal(pix.hora, '15:16')
  assert.equal(pix.data, '05/12/2026')
  assert.equal(pix.forma, 'PIX')
  assert.equal(pix.splitPayment, false)
  assert.equal(cartao.tele, 'Sim')
  assert.equal(cartao.valorBruto, 100)
  assert.equal(cartao.descontoValor, 10)
  assert.equal(cartao.descontoPercentual, 10)
  assert.equal(dividida.splitPayment, true)
  assert.deepEqual(dividida.paymentForms, ['PIX', 'DINHEIRO'])
  assert.match(pix.raw, /^API Trier 100 PIX 05\/12\/2026 15:16 10\.00$/)
})

test('parseTrierApi: pagamentos que não fecham com o total são descartados (venda vira pagamento único)', () => {
  const [linha] = parseTrierApi([venda('1', 'PIX', '10:00:00', 50, { pagamentos: [{ forma: 'PIX', valor: 20 }] })])
  assert.deepEqual(linha.paymentBreakdown, [])
  assert.equal(linha.splitPayment, false)
})

test('parseTrierApi: devolução e a chave única por venda', () => {
  const linhas = parseTrierApi([
    venda('300', 'PIX', '09:15:51', -51.99, { isDev: true, numeroOrigem: '102', valorBruto: -51.99, valorLiquido: -51.99, pagamentos: [{ forma: 'PIX', valor: 51.99 }] }),
    venda('301', 'PIX', '09:16:00', 51.99),
  ])
  assert.equal(linhas[0].isDev, true)
  assert.equal(linhas[0].valor, -51.99) // o relatório do Trier lista a devolução com valor negativo
  assert.deepEqual(linhas[0].paymentForms, ['PIX']) // o pagamento (positivo) fecha com o módulo do total
  assert.match(linhas[0].raw, /Dev .*origem 102/)
  assert.notEqual(linhas[0].raw, linhas[1].raw)
})

test('concilia vendas vindas da API com PaggPix e Cielo, incluindo a parte PIX de um pagamento dividido', () => {
  const rows = parseTrierApi([
    venda('1', 'PIX', '10:00:00', 40, { pagamentos: [{ forma: 'PIX', valor: 40 }] }),
    venda('2', 'CARTAO', '11:00:00', 25, { pagamentos: [{ forma: 'CARTAO', valor: 25 }] }),
    venda('3', 'DINHEIRO', '12:00:00', 30), // dinheiro puro: fora da conciliação
    venda('4', 'PIX', '13:00:00', 125.36, { pagamentos: [{ forma: 'PIX', valor: 65.36 }, { forma: 'DINHEIRO', valor: 60 }] }),
  ])
  const saida = reconcile({ trier: { rows }, pagpix: { rows: [pagpix('10:01', 40), pagpix('13:02', 65.36)] }, cielo: { rows: [cielo('11:02', 25)] } }, 0.5, 2)
  const porVenda = new Map(saida.results.filter((linha) => linha.sale).map((linha) => [linha.sale.numero, linha]))
  assert.equal(porVenda.get('1').status, 'CONCILIADA')
  assert.equal(porVenda.get('2').status, 'CONCILIADA')
  assert.equal(porVenda.has('3'), false) // dinheiro não entra
  assert.equal(porVenda.get('4').status, 'CONCILIADA') // a parte PIX (65,36) casou com o recebimento; o resto é dinheiro
})

test('diasEmBlocos: quebra o período em blocos de 7 dias e recusa o que o servidor não aceitaria', () => {
  assert.deepEqual(diasEmBlocos('2026-12-05', '2026-12-05'), [{ de: '2026-12-05', ate: '2026-12-05' }])
  assert.deepEqual(diasEmBlocos('2026-11-30', '2026-12-06'), [{ de: '2026-11-30', ate: '2026-12-06' }])
  assert.deepEqual(diasEmBlocos('2026-11-27', '2026-12-09'), [{ de: '2026-11-27', ate: '2026-12-03' }, { de: '2026-12-04', ate: '2026-12-09' }])
  assert.equal(diasEmBlocos('2026-12-06', '2026-12-05'), null) // ao contrário
  assert.equal(diasEmBlocos('2026-11-01', '2026-11-30'), null) // 30 dias > 14
  assert.equal(diasEmBlocos('', '2026-12-05'), null)
  assert.equal(diasEmBlocos('2026-12-01', '2026-12-14').length, 2) // 14 dias: 2 blocos
})
