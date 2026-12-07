import test from 'node:test'
import assert from 'node:assert/strict'

// O módulo lê `window.localStorage` e usa `fetch`: ambos são simulados aqui. Sem IndexedDB no Node, a cópia local
// do navegador falha — o que é justamente o caso "só o servidor funcionou".
const guardado = new Map()
globalThis.window = { localStorage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) } }
const entrarNoPharmaMind = () => guardado.set('drogaria:session:gestor', JSON.stringify({ token: 'tok-123', apiBaseUrl: 'http://api.teste/api/' }))
const sairDoPharmaMind = () => guardado.delete('drogaria:session:gestor')

const chamadas = []
let respostas = []
globalThis.fetch = async (url, opcoes = {}) => {
  chamadas.push({ url, ...opcoes })
  const r = respostas.shift() ?? { status: 200, corpo: {} }
  return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.corpo, blob: async () => new Blob([r.corpo ?? '']) }
}

const { loadReconciliationSession, saveReconciliationSession, clearReconciliationSession, listOriginalFiles, uploadOriginalFile, deleteOriginalFile, modoDeArmazenamento, ConflitoDeVersao } = await import('./armazenamento.js')

const estado = { files: { trier: { fileName: 'v.xls', rows: [] } } }
const reiniciar = () => { chamadas.length = 0; respostas = [] }

test('sem login do PharmaMind: só o navegador, e nada é enviado ao servidor', async () => {
  sairDoPharmaMind()
  reiniciar()
  assert.equal(await loadReconciliationSession(), null) // sem IndexedDB no Node = nada salvo
  assert.equal(modoDeArmazenamento(), 'navegador')
  assert.equal(chamadas.length, 0)
  assert.deepEqual(await listOriginalFiles(), {})
  assert.equal(await uploadOriginalFile('trier', { name: 'x.pdf', type: 'application/pdf' }), null)
  assert.equal(chamadas.length, 0)
})

test('com login: carrega do banco (com quem salvou) e salva devolvendo a marca da versão carregada', async () => {
  entrarNoPharmaMind()
  reiniciar()
  respostas = [
    { status: 200, corpo: { sessao: { dados: { ...estado, toleranceValue: 1 }, atualizadoEm: '2026-11-30T10:00:00.000Z', atualizadoPorNome: 'Maria' } } },
    { status: 200, corpo: { atualizadoEm: '2026-11-30T10:05:00.000Z', atualizadoPorNome: 'Joao' } },
    { status: 200, corpo: { atualizadoEm: '2026-11-30T10:06:00.000Z', atualizadoPorNome: 'Joao' } },
  ]
  const carregado = await loadReconciliationSession()
  assert.deepEqual(carregado, { ...estado, toleranceValue: 1, savedAt: '2026-11-30T10:00:00.000Z', savedBy: 'Maria' })
  assert.equal(modoDeArmazenamento(), 'servidor')
  assert.equal(chamadas[0].url, 'http://api.teste/api/conciliador/sessao') // barra final da base não duplica
  assert.equal(chamadas[0].headers.Authorization, 'Bearer tok-123')

  const salvo = await saveReconciliationSession(estado)
  assert.deepEqual(salvo, { modo: 'servidor', savedAt: '2026-11-30T10:05:00.000Z' })
  assert.deepEqual(JSON.parse(chamadas[1].body), { dados: estado, baseadoEm: '2026-11-30T10:00:00.000Z' })
  // a próxima gravação já parte da versão que acabou de ser salva
  await saveReconciliationSession(estado)
  assert.equal(JSON.parse(chamadas[2].body).baseadoEm, '2026-11-30T10:05:00.000Z')
})

test('conflito (409): lança sem sobrescrever; "manter a minha" reenvia com forcar', async () => {
  entrarNoPharmaMind()
  reiniciar()
  respostas = [
    { status: 409, corpo: { details: { atualizadoEm: '2026-11-30T11:00:00.000Z', atualizadoPorNome: 'Maria' } } },
    { status: 200, corpo: { atualizadoEm: '2026-11-30T11:01:00.000Z' } },
  ]
  await assert.rejects(() => saveReconciliationSession(estado), (erro) => erro instanceof ConflitoDeVersao && erro.conflict.atualizadoPorNome === 'Maria')
  const forcado = await saveReconciliationSession(estado, { forcar: true })
  assert.equal(forcado.modo, 'servidor')
  assert.equal(JSON.parse(chamadas[1].body).forcar, true)
})

test('sessão expirada (401) e estado grande demais (413) viram avisos, sem quebrar', async () => {
  entrarNoPharmaMind()
  reiniciar()
  respostas = [{ status: 401, corpo: {} }]
  await saveReconciliationSession(estado).catch(() => null) // a cópia local falha no Node; o que importa é o modo
  assert.equal(modoDeArmazenamento(), 'sessao-expirada')
  respostas = [{ status: 413, corpo: {} }]
  await saveReconciliationSession(estado).catch(() => null)
  assert.equal(modoDeArmazenamento(), 'grande-demais')
})

test('arquivos originais: envia o arquivo cru com o nome codificado, lista por fonte e apaga', async () => {
  entrarNoPharmaMind()
  reiniciar()
  const arquivo = { name: 'Relação — Trier.xls', type: 'application/vnd.ms-excel' }
  respostas = [
    { status: 200, corpo: { chave: 'trier', nome: 'Relação — Trier.xls', tamanho: 10 } },
    { status: 200, corpo: [{ chave: 'trier', nome: 'Relação — Trier.xls', tamanho: 10, enviadoEm: 'T' }] },
    { status: 204, corpo: null },
  ]
  const enviado = await uploadOriginalFile('trier', arquivo)
  assert.equal(enviado.nome, 'Relação — Trier.xls')
  assert.equal(chamadas[0].method, 'PUT')
  assert.equal(chamadas[0].url, 'http://api.teste/api/conciliador/arquivos/trier')
  assert.equal(chamadas[0].headers['Content-Type'], 'application/vnd.ms-excel')
  assert.equal(decodeURIComponent(chamadas[0].headers['x-nome-arquivo']), 'Relação — Trier.xls')
  assert.equal(chamadas[0].body, arquivo)

  assert.deepEqual(Object.keys(await listOriginalFiles()), ['trier'])
  await deleteOriginalFile('trier')
  assert.equal(chamadas[2].method, 'DELETE')

  respostas = [{ status: 500, corpo: {} }]
  assert.equal(await uploadOriginalFile('cielo', { name: 'c.pdf', type: '' }), null) // falha de rede/servidor não derruba a tela
  assert.equal(chamadas.at(-1).headers['Content-Type'], 'application/octet-stream')
})

test('limpar: com login, apaga sessão e arquivos no banco; se o banco recusar, avisa (não finge que limpou)', async () => {
  entrarNoPharmaMind()
  reiniciar()
  respostas = [{ status: 204, corpo: null }, { status: 204, corpo: null }]
  await clearReconciliationSession()
  assert.deepEqual(chamadas.map((c) => `${c.method} ${c.url.split('/conciliador')[1]}`).sort(), ['DELETE /arquivos', 'DELETE /sessao'])
  respostas = [{ status: 500, corpo: {} }, { status: 204, corpo: null }]
  await assert.rejects(() => clearReconciliationSession(), /limpar o histórico no banco/)
})

test('PaggPix: credenciais e recebimentos passam pelo servidor, com o token e sem vazar segredo nos erros', async () => {
  const { obterPaggpixApi, salvarPaggpixApi, testarPaggpixApi, removerPaggpixApi, buscarRecebimentosPaggpixApi } = await import('./armazenamento.js')
  entrarNoPharmaMind()
  reiniciar()
  respostas = [
    { status: 200, corpo: { configurada: false, clientIdFinal: null } },
    { status: 200, corpo: { ok: true, mensagem: 'ok' } },
    { status: 200, corpo: { configurada: true, clientIdFinal: 'ABCD' } },
    { status: 200, corpo: { total: 1, recebimentos: [{ pixId: 'a' }] } },
    { status: 502, corpo: { message: 'O PaggPix recusou as credenciais.' } },
    { status: 401, corpo: {} },
    { status: 204, corpo: {} },
  ]
  assert.equal((await obterPaggpixApi()).configurada, false)
  assert.equal((await testarPaggpixApi('id', 'segredo')).ok, true)
  assert.equal((await salvarPaggpixApi('id', 'segredo')).clientIdFinal, 'ABCD')
  assert.equal((await buscarRecebimentosPaggpixApi('2026-12-06', '2026-12-06')).total, 1)
  await assert.rejects(() => buscarRecebimentosPaggpixApi('2026-12-06', '2026-12-06'), /recusou as credenciais/)
  await assert.rejects(() => obterPaggpixApi(), /sessão do PharmaMind expirou/)
  await removerPaggpixApi()
  assert.deepEqual(chamadas.map((c) => [c.method ?? 'GET', c.url.replace('http://api.teste/api', '')]), [
    ['GET', '/conciliador/paggpix'],
    ['POST', '/conciliador/paggpix/testar'],
    ['PUT', '/conciliador/paggpix'],
    ['GET', '/conciliador/paggpix/recebimentos?de=2026-12-06&ate=2026-12-06'],
    ['GET', '/conciliador/paggpix/recebimentos?de=2026-12-06&ate=2026-12-06'],
    ['GET', '/conciliador/paggpix'],
    ['DELETE', '/conciliador/paggpix'],
  ])
  assert.equal(chamadas[0].headers.Authorization, 'Bearer tok-123')
  assert.deepEqual(JSON.parse(chamadas[2].body), { clientId: 'id', clientSecret: 'segredo' })
  sairDoPharmaMind()
  await assert.rejects(() => obterPaggpixApi(), /Entre no PharmaMind/)
})
