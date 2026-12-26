import test from 'node:test'
import assert from 'node:assert/strict'
import { reconcile } from './reconciliation.js'

const venda = (numero, hora, valor) => ({ numero, data: '24/12/2026', hora, valor, forma: 'PIX', tele: 'Nao', raw: `API Trier ${numero}` })
const pix = (hora, valor) => ({ data: '24/12/2026', hora, valor, forma: 'PIX', tipo: 'PIX', bandeira: 'PIX', status: 'APROVADA', raw: `24/12/2026 ${hora} PIX ${valor}` })
const recebido = (vendas, pixes) => Object.fromEntries(reconcile({ trier: { rows: vendas }, cielo: { rows: pixes } }, 2, 2).results.map((r) => [r.sale.numero, r.recebimento?.valor ?? null]))

test('o valor exato ganha do valor aproximado que está mais perto no horário', () => {
  assert.deepEqual(recebido([venda('1', '10:00', 25)], [pix('10:05', 24), pix('14:00', 25)]), { 1: 25 })
})

test('não desfaz um par exato para conseguir conciliar mais uma venda', () => {
  assert.deepEqual(recebido([venda('1', '10:00', 25), venda('2', '10:10', 27)], [pix('10:01', 25), pix('10:11', 23)]), { 1: 25, 2: null })
})

test('entre aproximados vale a menor diferença, e o horário só desempata', () => {
  assert.deepEqual(recebido([venda('1', '10:00', 25)], [pix('10:01', 26.5), pix('10:50', 25.1)]), { 1: 25.1 })
  assert.deepEqual(recebido([venda('1', '10:00', 25)], [pix('11:30', 25), pix('10:02', 25)]), { 1: 25 })
  assert.equal(reconcile({ trier: { rows: [venda('1', '10:00', 25)] }, cielo: { rows: [pix('11:30', 25), pix('10:02', 25)] } }, 2, 2).results[0].recebimento.hora, '10:02')
})

const cartao = (hora, valor) => ({ data: '24/12/2026', hora, valor, forma: 'CARTAO', tipo: 'Débito', bandeira: 'VISA', status: 'APROVADA', raw: `24/12/2026 ${hora} cartao ${valor}` })
const vendaCartao = (numero, hora, valor, parcelas) => ({ numero, data: '24/12/2026', hora, valor, forma: parcelas ? 'DINHEIRO' : 'CARTAO', tele: '', raw: `API Trier ${numero}`, ...(parcelas ? { splitPayment: true, paymentBreakdown: parcelas.map(([forma, v]) => ({ forma, valor: v })) } : {}) })
const horas = (vendas, cartoes) => Object.fromEntries(reconcile({ trier: { rows: vendas }, cielo: { rows: cartoes } }, 2, 2).results.map((r) => [r.sale.numero, (r.recebimentos ?? [r.recebimento]).filter(Boolean).map((x) => x.hora).join('+')]))

test('pagamento misto não toma o recebimento exato de outra venda', () => {
  const misto = vendaCartao('1', '09:50', 38.98, [['CARTAO', 3], ['CARTAO', 6], ['DINHEIRO', 29.98]])
  assert.deepEqual(horas([misto, vendaCartao('2', '10:52', 5), vendaCartao('3', '16:07', 7)], [cartao('09:48', 9), cartao('10:51', 5), cartao('16:06', 7)]), { 1: '09:48', 2: '10:51', 3: '16:06' })
})

test('parcelas pagas em separado continuam conciliando', () => {
  const misto = vendaCartao('1', '09:50', 38.98, [['CARTAO', 3], ['CARTAO', 6], ['DINHEIRO', 29.98]])
  assert.deepEqual(horas([misto], [cartao('09:48', 3), cartao('09:49', 6)]), { 1: '09:48+09:49' })
})
