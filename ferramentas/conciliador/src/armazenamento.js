import * as navegador from './browserStorage.js'

/**
 * Onde o conciliador guarda o que o gestor importou e decidiu.
 *
 *  - Dentro do PharmaMind (há uma sessão de gerente no localStorage — este app roda num iframe do mesmo site): grava
 *    no BANCO, por organização, e por isso o trabalho aparece em qualquer aparelho. O arquivo original de cada
 *    relatório também vai para o banco. O IndexedDB do navegador continua recebendo uma cópia, como plano B.
 *  - Sem sessão (o app aberto sozinho), ou se o servidor não responde: só o navegador, como sempre foi.
 *
 * A leitura e a conciliação dos relatórios continuam acontecendo no navegador; o servidor só guarda.
 */

const CHAVE_SESSAO_PHARMAMIND = 'drogaria:session:gestor'

/** 'servidor' | 'navegador' | 'sessao-expirada' | 'grande-demais' — o que a tela mostra ao lado de "salvo". */
let modo = 'navegador'
/** Marca da última versão do servidor que esta tela conhece (devolvida ao salvar, para o servidor detectar conflito). */
let marca = null

export class ConflitoDeVersao extends Error {
  constructor(detalhes) {
    super('Outro aparelho salvou uma versão mais nova do conciliador.')
    this.conflict = detalhes || {}
  }
}

function credenciais() {
  try {
    const sessao = JSON.parse(window.localStorage.getItem(CHAVE_SESSAO_PHARMAMIND) || 'null')
    if (sessao?.token && sessao?.apiBaseUrl) return { token: sessao.token, base: String(sessao.apiBaseUrl).replace(/\/+$/, '') }
  } catch { /* sem armazenamento ou sessão ilegível: trata como "sem login" */ }
  return null
}

function chamar(caminho, { headers = {}, ...opcoes } = {}) {
  const acesso = credenciais()
  if (!acesso) return Promise.reject(new Error('Sem sessão do PharmaMind.'))
  return fetch(`${acesso.base}/conciliador${caminho}`, { ...opcoes, headers: { Authorization: `Bearer ${acesso.token}`, ...headers } })
}

export const modoDeArmazenamento = () => modo
export const temServidor = () => credenciais() !== null

function modoDaFalha(status) {
  if (status === 401) return 'sessao-expirada'
  if (status === 413) return 'grande-demais'
  return 'navegador'
}

// -------------------------------------------------------------------- sessão

/** O estado salvo: do banco, se houver; senão o que estiver no navegador. `savedAt`/`savedBy` dizem quando e quem salvou. */
export async function loadReconciliationSession() {
  if (credenciais()) {
    try {
      const resposta = await chamar('/sessao')
      if (resposta.ok) {
        const { sessao } = await resposta.json()
        modo = 'servidor'
        if (sessao) {
          marca = sessao.atualizadoEm
          return { ...sessao.dados, savedAt: sessao.atualizadoEm, savedBy: sessao.atualizadoPorNome }
        }
        marca = null // o banco ainda está vazio: o que houver no navegador sobe no próximo salvamento
      } else modo = modoDaFalha(resposta.status)
    } catch { modo = 'navegador' }
  } else modo = 'navegador'
  return navegador.loadReconciliationSession()
}

/** A versão que esta tela conhece (a que carregou ou a última que ela mesma salvou). */
export const marcaConhecida = () => marca

/**
 * Pergunta ao banco, sem baixar os relatórios, qual é a versão mais recente. `disponivel: false` = não deu para
 * saber (sem login, sem rede, sessão expirada); `marca: null` = o banco ainda está vazio.
 */
export async function marcaDoServidor() {
  if (!credenciais()) return { disponivel: false, marca: null }
  try {
    const resposta = await chamar('/sessao/marca')
    if (!resposta.ok) {
      if (resposta.status === 401) modo = 'sessao-expirada'
      return { disponivel: false, marca: null }
    }
    return { disponivel: true, marca: (await resposta.json()).marca ?? null }
  } catch { return { disponivel: false, marca: null } }
}

/**
 * Salva no banco (e, como plano B, no navegador). Devolve `{ modo, savedAt }`. Se outro aparelho salvou uma versão
 * mais nova, lança `ConflitoDeVersao` SEM sobrescrever — a tela pergunta o que fazer. `forcar` mantém a versão desta tela.
 */
export async function saveReconciliationSession(sessao, { forcar = false } = {}) {
  const copiaLocal = navegador.saveReconciliationSession(sessao).then(() => true, () => false)
  if (credenciais()) {
    try {
      const resposta = await chamar('/sessao', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dados: sessao, baseadoEm: marca, ...(forcar ? { forcar: true } : {}) }),
      })
      if (resposta.ok) {
        const corpo = await resposta.json()
        marca = corpo.atualizadoEm
        modo = 'servidor'
        await copiaLocal
        return { modo, savedAt: corpo.atualizadoEm }
      }
      if (resposta.status === 409) throw new ConflitoDeVersao((await resposta.json().catch(() => ({}))).details)
      modo = modoDaFalha(resposta.status)
    } catch (erro) {
      if (erro instanceof ConflitoDeVersao) throw erro
      modo = 'navegador'
    }
  } else modo = 'navegador'
  if (!(await copiaLocal)) throw new Error('Não foi possível salvar o histórico.')
  return { modo, savedAt: new Date().toISOString() }
}

/** Apaga o estado e os arquivos originais do banco (e do navegador). Se o banco não responder, falha — senão voltariam ao recarregar. */
export async function clearReconciliationSession() {
  const limpouNoNavegador = navegador.clearReconciliationSession().then(() => true, () => false)
  if (credenciais()) {
    const [sessao, arquivos] = await Promise.all([chamar('/sessao', { method: 'DELETE' }), chamar('/arquivos', { method: 'DELETE' })])
    if (!sessao.ok || !arquivos.ok) throw new Error('Não foi possível limpar o histórico no banco.')
    marca = null
    await limpouNoNavegador // a cópia local é só plano B: se ela falhar, o que vale é o banco ter sido limpo
    return
  }
  if (!(await limpouNoNavegador)) throw new Error('Não foi possível limpar o histórico.')
}

// ---------------------------------------------------------- arquivos originais

/** Os arquivos originais guardados no banco, por fonte: `{ trier: { nome, tamanho, enviadoEm, enviadoPorNome }, … }`. */
export async function listOriginalFiles() {
  if (!credenciais()) return {}
  try {
    const resposta = await chamar('/arquivos')
    if (!resposta.ok) return {}
    return Object.fromEntries((await resposta.json()).map((arquivo) => [arquivo.chave, arquivo]))
  } catch { return {} }
}

/**
 * Vendas do Trier (API de integração) dos dias `de`..`ate` (aaaa-mm-dd, no máximo 7 dias), no lugar de importar o
 * relatório. Exige o login do PharmaMind e a conexão com o Trier configurada em Estoque parado.
 */
export async function buscarVendasTrierApi(de, ate) {
  if (!credenciais()) throw new Error('Entre no PharmaMind como gerente para buscar as vendas direto do Trier.')
  let resposta
  try { resposta = await chamar(`/trier/vendas?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`) }
  catch { throw new Error('Sem conexão com o servidor do PharmaMind.') }
  if (resposta.status === 401) throw new Error('Sua sessão do PharmaMind expirou. Entre de novo e repita a busca.')
  const corpo = await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new Error(corpo.message || corpo.error || `O servidor respondeu ${resposta.status}.`)
  return corpo
}

/** Produtos de uma venda (número + dia aaaa-mm-dd), lidos do Trier quando alguém clica no número dela. */
export async function buscarItensDaVendaTrier(numero, data, devolucao = false) {
  if (!credenciais()) throw new Error('Entre no PharmaMind como gerente para ver os produtos da venda.')
  let resposta
  try { resposta = await chamar(`/trier/venda?numero=${encodeURIComponent(numero)}&data=${encodeURIComponent(data)}${devolucao ? '&devolucao=1' : ''}`) }
  catch { throw new Error('Sem conexão com o servidor do PharmaMind.') }
  return corpoOuErro(resposta)
}

/** Lê o corpo de uma resposta do servidor; erro vira mensagem em português (401 = sessão do PharmaMind expirada). */
async function corpoOuErro(resposta) {
  if (resposta.status === 401) throw new Error('Sua sessão do PharmaMind expirou. Entre de novo e repita a operação.')
  const corpo = resposta.status === 204 ? {} : await resposta.json().catch(() => ({}))
  if (!resposta.ok) throw new Error(corpo.message || corpo.error || `O servidor respondeu ${resposta.status}.`)
  return corpo
}

async function chamarPaggpix(caminho, opcoes) {
  if (!credenciais()) throw new Error('Entre no PharmaMind como gerente para usar a integração com o PaggPix.')
  let resposta
  try { resposta = await chamar(`/paggpix${caminho}`, opcoes) }
  catch { throw new Error('Sem conexão com o servidor do PharmaMind.') }
  return corpoOuErro(resposta)
}

const jsonPaggpix = (corpo) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })

/** { configurada, clientIdFinal } — o servidor nunca devolve o segredo. */
export const obterPaggpixApi = () => chamarPaggpix('')
export const salvarPaggpixApi = (clientId, clientSecret) => chamarPaggpix('', { method: 'PUT', ...jsonPaggpix({ clientId, clientSecret }) })
export const removerPaggpixApi = () => chamarPaggpix('', { method: 'DELETE' })
/** Sem argumentos testa o que está salvo; com argumentos, testa antes de salvar. */
export const testarPaggpixApi = (clientId, clientSecret) => chamarPaggpix('/testar', { method: 'POST', ...jsonPaggpix({ clientId, clientSecret }) })

/**
 * Recebimentos PIX pagos no PaggPix (API) dos dias `de`..`ate` (aaaa-mm-dd, no máximo 14 dias), no lugar de importar o
 * relatório. A API não informa balcão/delivery nem operador.
 */
export const buscarRecebimentosPaggpixApi = (de, ate) => chamarPaggpix(`/recebimentos?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`)

// -------------------------------------------------------------------- Cielo (EXTC)

async function chamarCielo(caminho, opcoes) {
  if (!credenciais()) throw new Error('Entre no PharmaMind como gerente para usar a integração com a Cielo.')
  let resposta
  try { resposta = await chamar(`/cielo${caminho}`, opcoes) }
  catch { throw new Error('Sem conexão com o servidor do PharmaMind.') }
  return corpoOuErro(resposta)
}

/** Só o que ficou configurado (e o que falta); Client Secret, chave HMAC, certificado e chave privada nunca voltam. */
export const obterCieloApi = () => chamarCielo('')
/** Salva só os campos informados (a Cielo entrega as peças em momentos diferentes). */
export const salvarCieloApi = (dados) => chamarCielo('', { method: 'PUT', ...jsonPaggpix(dados) })
export const removerCieloApi = () => chamarCielo('', { method: 'DELETE' })
/** Testa o que está salvo: certificado + credenciais (token) e depois a chave HMAC (pedido de links). */
export const testarCieloApi = () => chamarCielo('/testar', { method: 'POST' })
/** Arquivos de vendas (cartão e Pix) da Cielo que cobrem os dias `de`..`ate` (aaaa-mm-dd, no máximo 14 dias). */
export const buscarVendasCieloApi = (de, ate) => chamarCielo(`/vendas?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`)

/**
 * Lê o arquivo que a Cielo devolveu (.cer) ou o .key. Texto PEM vai como está; o .cer binário (DER) vai em base64.
 * O servidor valida; aqui só se evita mandar um arquivo enorme por engano.
 */
export async function lerArquivoDeCertificado(arquivo) {
  if (!arquivo) return ''
  if (arquivo.size > 30_000) throw new Error('Esse arquivo é grande demais para ser um certificado ou chave da Cielo.')
  const bytes = new Uint8Array(await arquivo.arrayBuffer())
  const texto = new TextDecoder('utf-8').decode(bytes)
  if (texto.includes('-----BEGIN')) return texto
  let binario = ''
  for (const byte of bytes) binario += String.fromCharCode(byte)
  return btoa(binario)
}

/** Manda o arquivo original (PDF/XLS/XLSX) para o banco. Devolve os dados guardados, ou null se não deu. */
export async function uploadOriginalFile(chave, arquivo) {
  if (!credenciais()) return null
  try {
    const resposta = await chamar(`/arquivos/${chave}`, {
      method: 'PUT',
      headers: { 'Content-Type': arquivo.type || 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(arquivo.name) },
      body: arquivo,
    })
    if (!resposta.ok) return null
    const guardado = await resposta.json()
    return { nome: guardado.nome, tamanho: guardado.tamanho, enviadoEm: new Date().toISOString() }
  } catch { return null }
}

export async function deleteOriginalFile(chave) {
  if (!credenciais()) return
  try { await chamar(`/arquivos/${chave}`, { method: 'DELETE' }) } catch { /* se não der, o próximo envio da fonte substitui */ }
}

/** Baixa o arquivo original de volta (abre o download do navegador). */
export async function downloadOriginalFile(chave, nome) {
  const resposta = await chamar(`/arquivos/${chave}`)
  if (!resposta.ok) throw new Error('Não encontrei o arquivo original no banco.')
  const url = URL.createObjectURL(await resposta.blob())
  const link = Object.assign(document.createElement('a'), { href: url, download: nome })
  link.click()
  URL.revokeObjectURL(url)
}
