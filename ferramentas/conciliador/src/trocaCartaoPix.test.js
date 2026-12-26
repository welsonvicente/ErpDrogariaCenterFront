import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcile, reconciliationSaleKey } from './reconciliation.js'

const venda = (numero, hora, valor, forma) => ({ numero, data: '24/12/2026', hora, valor, forma, tele: 'Sim', raw: `API Trier ${numero}` })
const pix = (hora, valor) => ({ data: '24/12/2026', hora, valor, forma: 'PIX', tipo: 'PIX', bandeira: 'PIX', status: 'APROVADA', raw: `24/12/2026 ${hora} PIX Cielo ${valor}` })
const conciliar = (vendas, pixes, recusas = {}) => reconcile({ trier: { rows: vendas }, cielo: { rows: pixes } }, 2, 2, recusas)
const linha = (resultado, numero) => resultado.results.find((r) => r.sale.numero === numero)

// o caso real: o cliente da 309616 não pagou; o da 309628 pediu cartão e pagou no Pix da maquininha
const expirada = venda('309616', '19:19', 24.99, 'PIX')
const trocou = venda('309628', '20:06', 25, 'CARTAO')

test('sugere a troca e reserva o Pix, que deixa de ir para a venda de valor parecido', () => {
  const r = conciliar([expirada, trocou], [pix('20:27', 25)])
  assert.equal(linha(r, '309616').status, 'SEM_RECEBIMENTO')
  assert.equal(linha(r, '309628').status, 'SEM_RECEBIMENTO') // só sugere, não concilia
  assert.equal(linha(r, '309628').trocaSugerida.receipt.hora, '20:27')
  assert.equal(linha(r, '309628').trocaSugerida.outraVenda, '309616')
  assert.equal(r.semVenda[0].reservadoParaTroca, '309628')
})

test('recusada a troca, o Pix volta a valer para a venda Pix', () => {
  const sugestao = linha(conciliar([expirada, trocou], [pix('20:27', 25)]), '309628').trocaSugerida
  const recusas = { x: { recusaDeTroca: true, saleKey: reconciliationSaleKey(trocou), receiptKey: sugestao.receiptKey } }
  const r = conciliar([expirada, trocou], [pix('20:27', 25)], recusas)
  assert.equal(linha(r, '309616').recebimento.hora, '20:27')
  assert.equal(linha(r, '309628').trocaSugerida, undefined)
  assert.equal(linha(r, '309628').manualUnmatch, undefined)
})

test('não mexe em par Pix firme (valor exato e horário próximo)', () => {
  const firme = venda('1', '20:20', 25, 'PIX')
  const r = conciliar([firme, trocou], [pix('20:27', 25)])
  assert.equal(linha(r, '1').status, 'CONCILIADA')
  assert.equal(linha(r, '309628').trocaSugerida, undefined)
})

test('Pix sem venda nenhuma também é sugerido; valor ou horário distante não', () => {
  assert.ok(linha(conciliar([trocou], [pix('20:10', 25)]), '309628').trocaSugerida)
  assert.equal(linha(conciliar([trocou], [pix('20:10', 26)]), '309628').trocaSugerida, undefined)
  assert.equal(linha(conciliar([trocou], [pix('17:00', 25)]), '309628').trocaSugerida, undefined)
  assert.equal(linha(conciliar([trocou], [pix('22:30', 25)]), '309628').trocaSugerida, undefined)
})
