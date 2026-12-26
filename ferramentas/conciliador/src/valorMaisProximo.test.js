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
