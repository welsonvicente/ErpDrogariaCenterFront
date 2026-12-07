import test from 'node:test'
import assert from 'node:assert/strict'
import { canalCompativel, parsePaggpixApi, parseTrierApi, reconcile, reconciliationReceiptKey } from './reconciliation.js'

// Dados 100% inventados; a forma é a que GET /api/conciliador/paggpix/recebimentos devolve.
const recebimento = (id, hora, valor, extra = {}) => ({
  data: '06/12/2026', hora, tipo: null, semCanal: true, operador: null, operadorOriginal: '', status: 'PAGO', valor, pixId: id, raw: `${id} ${hora}`, ...extra,
})
const venda = (numero, hora, valor, extra = {}) => ({
  numero, forma: 'PIX', operador: '8', tele: '', isDev: false, numeroOrigem: null, data: '06/12/2026', hora, valor,
  valorBruto: valor, descontoValor: 0, descontoPercentual: 0, valorLiquido: valor, pagamentos: [{ forma: 'PIX', valor }], ...extra,
})
const concilia = (vendas, recebimentos) => reconcile({ trier: { rows: parseTrierApi(vendas) }, pagpix: { rows: parsePaggpixApi(recebimentos) } }, 0.5, 2)
const porVenda = (saida) => new Map(saida.results.filter((linha) => linha.sale).map((linha) => [linha.sale.numero, linha]))

test('parsePaggpixApi: vira o formato do relatório, sem canal, em ordem de data e hora', () => {
  const linhas = parsePaggpixApi([recebimento('b', '15:16:07', 10), recebimento('a', '09:00:00', 5.5), recebimento('c', '23:00:00', 1, { data: '05/12/2026' }), { data: '', hora: '', valor: 3 }, { data: '06/12/2026', hora: '10:00:00', valor: 'x' }])
  assert.deepEqual(linhas.map((l) => l.pixId), ['c', 'a', 'b'])
  assert.equal(linhas[1].hora, '09:00')
  assert.equal(linhas[1].status, 'PAGO')
  assert.equal(linhas[1].semCanal, true)
  assert.equal(linhas[1].tipo, '')
  assert.equal(linhas[1].operador, null)
  assert.equal(linhas[1].valor, 5.5)
  assert.match(linhas[1].raw, /^06\/12\/2026, 09:00 PIX PaggPix \(API\) R\$ 5\.50 a$/)
  assert.deepEqual(parsePaggpixApi(undefined), [])
})

test('canalCompativel: sem canal (API) serve para qualquer venda; com canal, só o mesmo', () => {
  assert.equal(canalCompativel({ semCanal: true, tipo: '' }, 'Delivery'), true)
  assert.equal(canalCompativel({ tipo: 'Balcao' }, 'Balcao'), true)
  assert.equal(canalCompativel({ tipo: 'Balcao' }, 'Delivery'), false)
  assert.equal(canalCompativel(null, 'Balcao'), false)
})

test('a chave do recebimento muda com o pixId e continua igual à antiga quando não há pixId', () => {
  const base = { fonte: 'PaggPix', data: '06/12/2026', hora: '10:00', valor: 5, tipo: 'Balcao', raw: 'x' }
  assert.equal(reconciliationReceiptKey(base), 'receipt|PaggPix|06/12/2026|10:00|5.00|Balcao||x')
  assert.notEqual(reconciliationReceiptKey({ ...base, pixId: 'a' }), reconciliationReceiptKey({ ...base, pixId: 'b' }))
})

test('concilia vendas de balcão e de delivery com recebimentos da API (sem canal), sem marcar canal divergente', () => {
  const saida = concilia(
    [venda('1', '10:00:00', 40), venda('2', '11:00:00', 25, { tele: 'Sim' })],
    [recebimento('p1', '10:01:00', 40), recebimento('p2', '11:03:00', 25)],
  )
  const linhas = porVenda(saida)
  for (const numero of ['1', '2']) {
    assert.equal(linhas.get(numero).status, 'CONCILIADA')
    assert.equal(linhas.get(numero).canalDivergente, false)
    assert.equal(linhas.get(numero).fonte, 'PaggPix')
  }
  assert.equal(linhas.get('2').canalTrier, 'Delivery')
  assert.equal(linhas.get('2').canalRecebimento, null)
})

test('valores iguais no mesmo dia: cada recebimento atende uma venda e a de horário mais próximo leva a mais próxima', () => {
  const saida = concilia(
    [venda('1', '10:00:00', 20), venda('2', '15:00:00', 20)],
    [recebimento('p1', '10:01:00', 20), recebimento('p2', '15:02:00', 20)],
  )
  const linhas = porVenda(saida)
  assert.equal(linhas.get('1').recebimento.pixId, 'p1')
  assert.equal(linhas.get('2').recebimento.pixId, 'p2')
})

test('venda sem PIX no PaggPix continua sem recebimento, e PIX sem venda aparece como recebimento sem venda', () => {
  const saida = concilia([venda('1', '10:00:00', 40), venda('2', '11:00:00', 99)], [recebimento('p1', '10:01:00', 40), recebimento('p9', '16:00:00', 7.77)])
  const linhas = porVenda(saida)
  assert.equal(linhas.get('1').status, 'CONCILIADA')
  assert.equal(linhas.get('2').status, 'SEM_RECEBIMENTO')
  assert.deepEqual(saida.semVenda.map((r) => r.valor), [7.77])
})

test('o relatório com canal continua exigindo o mesmo canal (ou o mesmo vendedor)', () => {
  const comCanal = (hora, valor, tipo) => ({ data: '06/12/2026', hora, valor, status: 'PAGO', tipo, operador: '15', operadorOriginal: 'x', raw: `r${hora}` })
  const saida = reconcile({ trier: { rows: parseTrierApi([venda('1', '10:00:00', 40, { tele: 'Sim' })]) }, pagpix: { rows: [comCanal('10:01', 40, 'Balcao')] } }, 0.5, 2)
  assert.notEqual(porVenda(saida).get('1').status, 'CONCILIADA') // Balcão × Delivery, vendedor diferente: não pareia sozinho
})
