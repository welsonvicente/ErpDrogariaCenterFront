import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { mesmoPeriodo, periodoDoRelatorio } from './periodoDosRelatorios.js'

const pasta = new URL('./', import.meta.url)

test('nenhuma tela usa caixinha do navegador (confirm, alert, prompt)', () => {
  const fontes = readdirSync(pasta).filter((nome) => /\.(js|jsx)$/.test(nome) && !nome.endsWith('.test.js'))
  assert.ok(fontes.includes('App.jsx'))
  for (const nome of fontes) {
    const codigo = readFileSync(new URL(nome, pasta), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
    assert.doesNotMatch(codigo, /(window\.|(?<![\w.]))(confirm|alert|prompt)\s*\(/, nome)
  }
})

test('período do relatório: guardado, pelo nome da busca ou pelas datas do arquivo', () => {
  assert.deepEqual(periodoDoRelatorio({ periodo: { de: '2026-12-01', ate: '2026-12-02' }, rows: [] }), { de: '2026-12-01', ate: '2026-12-02' })
  assert.deepEqual(periodoDoRelatorio({ fileName: 'Trier (API) 06/12/2026', rows: [] }), { de: '2026-12-06', ate: '2026-12-06' })
  assert.deepEqual(periodoDoRelatorio({ fileName: 'PaggPix (API) 05/12/2026 a 07/12/2026', rows: [] }), { de: '2026-12-05', ate: '2026-12-07' })
  assert.deepEqual(periodoDoRelatorio({ fileName: 'vendas.xlsx', rows: [{ data: '24/12/2026' }, { data: '23/12/26' }] }), { de: '2026-12-23', ate: '2026-12-24' })
  assert.equal(periodoDoRelatorio({ fileName: 'vazio.pdf', rows: [] }), null)
})

test('só é o mesmo período quando todos os relatórios a trocar são dos dias pedidos', () => {
  const dia6 = { fileName: 'Trier (API) 06/12/2026', rows: [] }
  const dia5 = { fileName: 'PaggPix (API) 05/12/2026', rows: [] }
  assert.equal(mesmoPeriodo([dia6, null], '2026-12-06', '2026-12-06'), true)
  assert.equal(mesmoPeriodo([], '2026-12-06', '2026-12-06'), true)
  assert.equal(mesmoPeriodo([dia6, dia5], '2026-12-06', '2026-12-06'), false)
  assert.equal(mesmoPeriodo([dia6], '2026-12-06', '2026-12-07'), false)
  assert.equal(mesmoPeriodo([{ rows: [] }], '2026-12-06', '2026-12-06'), false)
})
