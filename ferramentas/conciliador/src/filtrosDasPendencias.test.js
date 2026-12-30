import test from 'node:test'
import assert from 'node:assert/strict'
import { estadoInicialDasPendencias } from './filtrosDasPendencias.js'

const principais = ['all', 'critical', 'missing-receipt', 'missing-sale', 'unreviewed']

test('filtro escondido em "Mais filtros" não volta ligado ao reabrir a tela', () => {
  const salvo = { filter: 'missing-receipt', search: 'joão', caseType: 'receipt', channel: 'delivery', source: 'cielo', timeStart: '08:00', timeEnd: '12:00', splitWindow: 30 }
  assert.deepEqual(estadoInicialDasPendencias(salvo, principais), { filter: 'missing-receipt', search: 'joão', caseType: 'all', channel: 'all', source: 'all', timeStart: '', timeEnd: '', splitWindow: 30 })
})

test('botão que só existe dentro de "Mais filtros", ou nada salvo, abre em "Todas"', () => {
  assert.equal(estadoInicialDasPendencias({ filter: 'swap' }, principais).filter, 'all')
  assert.equal(estadoInicialDasPendencias({}, principais).filter, 'all')
  assert.equal(estadoInicialDasPendencias(null, principais).search, '')
})
