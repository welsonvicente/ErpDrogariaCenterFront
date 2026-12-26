import test from 'node:test'
import assert from 'node:assert/strict'
import { DIAS_DE_GUARDA, descartarAntigas, recuperarDoHistorico } from './conciliacoesManuais.js'
import { reconcile, reconciliationReceiptKey, reconciliationSaleKey } from './reconciliation.js'

const venda = (numero, hora, valor, forma = 'PIX') => ({ numero, data: '24/12/2026', hora, valor, forma, tele: 'Sim', raw: `API Trier ${numero}` })
const pix = (hora, valor) => ({ data: '24/12/2026', hora, valor, forma: 'PIX', tipo: 'PIX', bandeira: 'PIX', status: 'APROVADA', raw: `24/12/2026 ${hora} PIX Cielo ${valor}` })
const expirada = venda('309616', '19:19', 24.99)
const trocouParaPix = venda('309628', '20:06', 25, 'CARTAO')
const vendas = [expirada, trocouParaPix]
const relatorios = { trier: { rows: vendas }, cielo: { rows: [pix('20:27', 25)] } }
const reciboCielo = reconciliationReceiptKey({ ...pix('20:27', 25), fonte: 'Cielo' })
const reciboManual = 'receipt|Manual|24/12/2026|19:19|24.99|PIX||Pagamento informado manualmente | PIX | sem observação | 2026-12-26T17:54:09.856Z'
const agora = Date.parse('2026-12-26T21:00:00Z')

let sequencia = 0
const anotacao = (type, sale, receiptKey, description, timestamp) => ({ id: `h${sequencia++}`, type, timestamp, saleKey: reconciliationSaleKey(sale), receiptKey, saleNumber: sale.numero, description })
const conciliou = (sale, receiptKey, quando, quantos = 1) => anotacao('manual_match', sale, receiptKey, `a venda ${sale.numero}, somando R$ 1,00, foram vinculadas a ${quantos} recebimento(s), somando R$ 1,00.`, quando)
const situacao = (resultado, numero) => resultado.results.find((r) => r.sale.numero === numero)

test('a decisão fica guardada enquanto a venda não está no relatório e volta a valer quando ela reaparece', () => {
  const par = { g: { saleKey: reconciliationSaleKey(trocouParaPix), receiptKey: reciboCielo, createdAt: '2026-12-26T17:00:00Z' } }
  const semAVenda = reconcile({ ...relatorios, trier: { rows: [expirada] } }, 2, 2, {}, par)
  assert.equal(situacao(semAVenda, '309628'), undefined)
  const comAVenda = reconcile(relatorios, 2, 2, {}, par)
  assert.equal(situacao(comAVenda, '309628').manualMatch, true)
  assert.equal(situacao(comAVenda, '309616').status, 'SEM_RECEBIMENTO')
})

test('recupera pelo histórico o que foi apagado, inclusive o pagamento informado à mão', () => {
  // o histórico é guardado do mais novo para o mais antigo
  const historico = [
    anotacao('note', expirada, '', 'Cliente pagou só agora', '2026-12-26T17:54:16Z'),
    conciliou(expirada, reciboManual, '2026-12-26T17:54:18Z'),
    conciliou(trocouParaPix, reciboCielo, '2026-12-26T17:33:00Z'),
    conciliou(trocouParaPix, reciboCielo, '2026-12-25T18:33:00Z'),
  ]
  assert.equal(situacao(reconcile(relatorios, 2, 2), '309616').status, 'SEM_RECEBIMENTO') // sem a decisão manual, o Pix fica reservado como possível troca
  const r = recuperarDoHistorico(historico, vendas, {}, agora)
  assert.equal(r.total, 2)
  assert.deepEqual(r.refazer, [])
  assert.equal(reconciliationReceiptKey(r.manualReceipts[reciboManual]), reciboManual)
  const depois = reconcile(relatorios, 2, 2, r.manualUnmatches, r.manualMatches, r.manualReceipts, 15, r.returnMatches)
  assert.equal(situacao(depois, '309628').recebimento.fonte, 'Cielo')
  assert.equal(situacao(depois, '309616').recebimento.fonte, 'Manual')
  assert.equal(recuperarDoHistorico(historico, vendas, r, agora).total, 0)
})

test('respeita o que foi desfeito e o que está conciliado hoje; vários recebimentos ficam para refazer', () => {
  const desfeita = [anotacao('unmatch', trocouParaPix, reciboCielo, 'separados', '2026-12-26T18:00:00Z'), conciliou(trocouParaPix, reciboCielo, '2026-12-26T17:00:00Z')]
  const r = recuperarDoHistorico(desfeita, vendas, {}, agora)
  assert.equal(r.total, 0)
  assert.ok(r.manualUnmatches[reconciliationSaleKey(trocouParaPix)])

  const atual = { manualMatches: { g: { saleKey: reconciliationSaleKey(expirada), receiptKey: reciboCielo } } }
  assert.equal(recuperarDoHistorico([conciliou(trocouParaPix, reciboCielo, '2026-12-26T17:00:00Z')], vendas, atual, agora).total, 0)

  const varias = recuperarDoHistorico([conciliou(expirada, reciboCielo, '2026-12-26T17:00:00Z', 2)], vendas, {}, agora)
  assert.equal(varias.total, 0)
  assert.deepEqual(varias.refazer, ['309616'])
})

test('descarta o que passou do prazo de guarda', () => {
  const velho = new Date(agora - (DIAS_DE_GUARDA + 1) * 86_400_000).toISOString()
  assert.deepEqual(Object.keys(descartarAntigas({ a: { createdAt: velho }, b: { createdAt: '2026-12-26T00:00:00Z' }, c: {} }, agora)), ['b', 'c'])
  assert.equal(recuperarDoHistorico([conciliou(trocouParaPix, reciboCielo, velho)], vendas, {}, agora).total, 0)
})
