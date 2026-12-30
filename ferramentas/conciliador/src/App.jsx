import { useEffect, useRef, useState } from 'react'
import { buscarRecebimentosPaggpixApi, buscarVendasCieloApi, buscarVendasTrierApi, clearReconciliationSession, deleteOriginalFile, downloadOriginalFile, lerArquivoDeCertificado, listOriginalFiles, loadReconciliationSession, marcaConhecida, marcaDoServidor, modoDeArmazenamento, obterCieloApi, obterPaggpixApi, removerCieloApi, removerPaggpixApi, saveReconciliationSession, salvarCieloApi, salvarPaggpixApi, temServidor, testarCieloApi, testarPaggpixApi, uploadOriginalFile } from './armazenamento.js'
import {
  diasEmBlocos, extractPdfLines, findHighDiscountSales, formatMoney, OPERADORES, operatorName, parseCieloApi, parseCieloEdiFiles, parseCieloFile, parseCieloLines, parseFechamentoLines, parsePagPixLines, parsePaggpixApi,
  parsePagPixSpreadsheet, parseStoneLines, parseTrierApi, parseTrierLines, parseTrierSpreadsheet, receiptsForManualReview, reconcile, reconciliationReceiptKey, reconciliationSaleKey, resolveOperator, resumoPorFonte, rotuloDoStatus, STATUS_LABEL,
} from './reconciliation.js'
import { descartarAntigas, recuperarDoHistorico } from './conciliacoesManuais.js'
import ResumoDoResultado from './ResumoDoResultado.jsx'
import NumeroDaVenda from './ProdutosDaVenda.jsx'
import CopiarNumero from './CopiarNumero.jsx'
import { confirmar, JanelaDeConfirmacao, temConfirmacaoAberta } from './Confirmacao.jsx'
import { mesmoPeriodo } from './periodoDosRelatorios.js'
import { estadoInicialDasPendencias, SEM_FILTROS_ESCONDIDOS } from './filtrosDasPendencias.js'

const EMPTY_FILES = { trier: null, pagpix: null, cielo: null, fechamento: null }
const ANALYST_MARKERS_STORAGE_KEY = 'drogaria-center:trier:analyst-markers:v1'
const STAFF_STORAGE_KEY = 'drogaria-center:trier:staff-directory:v1'
const STAFF_MIGRATION_KEY = 'drogaria-center:trier:staff-directory:migration:v3'
const RESULT_TAB_STORAGE_KEY = 'drogaria-center:trier:result-tab:v1'
const RESULT_DATE_STORAGE_KEY = 'drogaria-center:trier:result-date:v1'
const RESULT_STAFF_STORAGE_KEY = 'drogaria-center:trier:result-staff:v1'
const TABLE_UI_STORAGE_PREFIX = 'drogaria-center:trier:table-ui:v1:'
const PENDING_UI_STORAGE_KEY = 'drogaria-center:trier:pending-ui:v1'
const APP_BASE_PATH = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`
const assetPath = (path) => `${APP_BASE_PATH}${String(path).replace(/^\/+/, '')}`
const SOURCES = {
  trier: { title: 'Relação de Vendas (Trier)', hint: 'Base principal — relatório detalhado de vendas', color: 'bg-ink', step: '01', badge: 'Obrigatório' },
  pagpix: { title: 'Recebimentos PIX', hint: 'Escolha PaggPix ou extrato do banco Stone', color: 'bg-teal', step: '02', badge: 'PIX' },
  cielo: { title: 'Relatório Detalhado Cielo', hint: 'Recebimentos cartão e PIX', color: 'bg-amber', step: '03', badge: 'Cartão + PIX' },
  fechamento: { title: 'Fechamento de Caixa', hint: 'Opcional', color: 'bg-muted', step: '04', badge: 'Opcional' },
}

const DEFAULT_PAGPIX_ALIASES = {
  1: ['WELSON', 'VICENTE', 'WELSON VICENTE', 'WELSON VICENTE DA SILVA'],
  12: ['JOAO', 'VICTOR', 'JOAO VICTOR', 'JOAO VICTOR DORNELAS DE ARAUJO'],
  20: ['EWERTON', 'GABRIEL', 'EWERTON GABRIEL', 'EWERTON GABRIEL BENTO RUFINO FERREIRA'],
}

const DEFAULT_STAFF = Object.entries(OPERADORES).filter(([trierCode]) => trierCode !== '17').map(([trierCode, name]) => ({
  id: `trier-${trierCode}`,
  name,
  trierCode,
  pagpixAliases: DEFAULT_PAGPIX_ALIASES[trierCode] ?? [name],
  active: true,
}))

function loadStaffDirectory() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STAFF_STORAGE_KEY) || 'null')
    let directory = Array.isArray(saved) && saved.length ? saved : DEFAULT_STAFF
    if (window.localStorage.getItem(STAFF_MIGRATION_KEY) !== 'done') {
      directory = directory.filter((person) => String(person.trierCode) !== '17' && !/^jos[eé]\s+ramos\s+da\s+silva\s+junior$/i.test(person.name || ''))
      const requiredStaff = DEFAULT_STAFF.filter((person) => ['1', '12', '20'].includes(String(person.trierCode)))
      const requiredCodes = new Set(requiredStaff.map((person) => String(person.trierCode)))
      directory = [...directory.filter((person) => !requiredCodes.has(String(person.trierCode))), ...requiredStaff]
      window.localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(directory))
      window.localStorage.setItem(STAFF_MIGRATION_KEY, 'done')
    }
    return directory.map((person) => ({ ...person, pagpixAliases: Array.isArray(person.pagpixAliases) ? person.pagpixAliases : [], active: person.active !== false }))
  } catch { /* usa a equipe inicial */ }
  return DEFAULT_STAFF
}

function loadResultTab() {
  try { return window.localStorage.getItem(RESULT_TAB_STORAGE_KEY) || 'resumo' }
  catch { return 'resumo' }
}

function loadResultDate() {
  try { return window.localStorage.getItem(RESULT_DATE_STORAGE_KEY) || 'all' }
  catch { return 'all' }
}

function loadResultStaff() {
  try { return window.localStorage.getItem(RESULT_STAFF_STORAGE_KEY) || 'all' }
  catch { return 'all' }
}

function loadPendingUiState() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PENDING_UI_STORAGE_KEY) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

function loadTableUiState(viewKey) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(`${TABLE_UI_STORAGE_PREFIX}${viewKey}`) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

function usePersistentTableUi(viewKey) {
  const initial = useRef(loadTableUiState(viewKey))
  const [filters, setFilters] = useState(initial.current.filters ?? {})
  const [reviewFilter, setReviewFilter] = useState(initial.current.reviewFilter || 'all')
  const [selectedStaff, setSelectedStaff] = useState(initial.current.selectedStaff ?? [])
  const [timeStart, setTimeStart] = useState(initial.current.timeStart || '')
  const [timeEnd, setTimeEnd] = useState(initial.current.timeEnd || '')
  const scrollRef = useRef(null)
  const storageKey = `${TABLE_UI_STORAGE_PREFIX}${viewKey}`

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = Number(initial.current.scrollTop) || 0
    })
    return () => window.cancelAnimationFrame(frame)
  }, [storageKey])

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({
        filters, reviewFilter, selectedStaff, timeStart, timeEnd,
        scrollTop: (scrollRef.current?.scrollTop ?? Number(initial.current.scrollTop)) || 0,
      }))
    } catch { /* o navegador pode bloquear o armazenamento local */ }
  }, [filters, reviewFilter, selectedStaff, timeStart, timeEnd, storageKey])

  function saveScroll(event) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify({
        filters, reviewFilter, selectedStaff, timeStart, timeEnd, scrollTop: event.currentTarget.scrollTop,
      }))
    } catch { /* mantém a navegação funcionando mesmo sem armazenamento */ }
  }

  const activeFilterCount = Object.values(filters).filter((value) => String(value ?? '').trim()).length
    + (reviewFilter !== 'all' ? 1 : 0)
    + (selectedStaff.length ? 1 : 0)
    + (timeStart ? 1 : 0)
    + (timeEnd ? 1 : 0)

  function clearTableFilters() {
    setFilters({})
    setReviewFilter('all')
    setSelectedStaff([])
    setTimeStart('')
    setTimeEnd('')
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }

  return { filters, setFilters, reviewFilter, setReviewFilter, selectedStaff, setSelectedStaff, timeStart, setTimeStart, timeEnd, setTimeEnd, scrollRef, saveScroll, activeFilterCount, clearTableFilters }
}

function staffForRow(row, source, staff) {
  return resolveOperator(row, source, staff)
}

function staffNameForRow(row, source, staff) {
  const person = staffForRow(row, source, staff)
  if (person) return `${person.name}${person.trierCode ? ` · nº ${person.trierCode}` : ''}${person.active === false ? ' · inativo' : ''}`
  return row?.operador ? operatorName(row.operador) : 'Não identificado'
}

function minutesFromTime(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function secondsFromTime(value) {
  const match = String(value ?? '').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/)
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0) : null
}

function receiptTimeDifference(row) {
  const saleSeconds = secondsFromTime(row.sale?.hora)
  const receiptSeconds = secondsFromTime(row.recebimento?.hora)
  if (saleSeconds === null || receiptSeconds === null) return null
  const difference = Math.abs(saleSeconds - receiptSeconds)
  if (difference === 0) return { seconds: 0, label: 'mesmo horário' }
  const hours = Math.floor(difference / 3600)
  const minutes = Math.floor((difference % 3600) / 60)
  const seconds = difference % 60
  const parts = []
  if (hours) parts.push(`${hours}h`)
  if (minutes) parts.push(`${minutes}min`)
  if (seconds && !hours) parts.push(`${seconds}s`)
  const direction = receiptSeconds < saleSeconds ? 'antes da venda' : 'depois da venda'
  return { seconds: difference, label: `${parts.join(' ')} ${direction}` }
}

function timeIsInRange(value, start, end) {
  const current = minutesFromTime(value)
  const startMinutes = minutesFromTime(start)
  const endMinutes = minutesFromTime(end)
  if (current === null) return !start && !end
  if (startMinutes === null && endMinutes === null) return true
  if (startMinutes !== null && endMinutes !== null && startMinutes > endMinutes) return current >= startMinutes || current <= endMinutes
  return (startMinutes === null || current >= startMinutes) && (endMinutes === null || current <= endMinutes)
}

function importedReportTotal(sourceKey, report) {
  const rows = report?.rows ?? []
  return rows.filter((row) => {
    if (sourceKey === 'trier') return !row.isDev && (['PIX', 'CARTAO'].includes(row.forma) || (row.paymentBreakdown ?? []).some((payment) => ['PIX', 'CARTAO'].includes(payment.forma)))
    if (sourceKey === 'pagpix') return !row.status || row.status === 'PAGO'
    if (sourceKey === 'cielo') return !row.status || row.status === 'APROVADA'
    return true
  }).reduce((sum, row) => sum + Number(row.valor || 0), 0)
}

const isoDate = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** "Ou busque direto do Trier": período + botão, no cartão das vendas (só dentro do PharmaMind, com a conexão do Trier configurada). */
function TrierApiBox({ onFetch, busy, progress }) {
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  const [de, setDe] = useState(isoDate(ontem))
  const [ate, setAte] = useState(isoDate(ontem))
  const invalido = !de || !ate || de > ate
  return <div className="trier-api-box">
    <small className="hint"><b>Ou busque direto do Trier</b> — sem importar o relatório de vendas</small>
    <div className="trier-api-fields">
      <label>De<input type="date" value={de} max={isoDate(hoje)} onChange={(event) => setDe(event.target.value)} disabled={busy} /></label>
      <label>Até<input type="date" value={ate} max={isoDate(hoje)} onChange={(event) => setAte(event.target.value)} disabled={busy} /></label>
      <button type="button" className="swap-button" disabled={busy || invalido} onClick={() => onFetch(de, ate)}>{busy ? 'Buscando…' : 'Buscar do Trier'}</button>
    </div>
    {busy && progress && <small className="hint">{progress}</small>}
  </div>
}

/** Barra no topo dos cartões: um período e um botão que busca o Trier, o PaggPix e a Cielo de uma vez. */
function BuscaIntegracoesBar({ onFetch, busy, progress }) {
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  const [de, setDe] = useState(isoDate(ontem))
  const [ate, setAte] = useState(isoDate(ontem))
  const invalido = !de || !ate || de > ate
  return <div className="integracoes-bar">
    <div className="integracoes-bar-texto"><b>Buscar nas integrações</b><small>Vendas do Trier + PIX do PaggPix + cartão da Cielo do mesmo período, num clique</small></div>
    <label>De<input type="date" value={de} max={isoDate(hoje)} onChange={(event) => setDe(event.target.value)} disabled={busy} /></label>
    <label>Até<input type="date" value={ate} max={isoDate(hoje)} onChange={(event) => setAte(event.target.value)} disabled={busy} /></label>
    <button type="button" className="swap-button" disabled={busy || invalido} onClick={() => onFetch(de, ate)}>{busy ? 'Buscando…' : 'Buscar tudo'}</button>
    {busy && progress && <small className="hint integracoes-bar-progresso">{progress}</small>}
  </div>
}

/**
 * "Ou busque direto do PaggPix": credenciais da API (guardadas cifradas no servidor, nunca voltam para a tela) e período.
 * A API não informa balcão/delivery nem operador; por isso o pareamento usa valor, dia e horário.
 */
function PaggpixApiBox({ onFetch, busy, progress }) {
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  const [de, setDe] = useState(isoDate(ontem))
  const [ate, setAte] = useState(isoDate(ontem))
  const [config, setConfig] = useState(null)
  const [editando, setEditando] = useState(false)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [mensagem, setMensagem] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let vivo = true
    obterPaggpixApi().then((atual) => { if (vivo) setConfig(atual) }).catch(() => { if (vivo) setConfig({ configurada: false, indisponivel: true }) })
    return () => { vivo = false }
  }, [])
  if (!config) return <div className="trier-api-box"><small className="hint">Verificando a conexão com o PaggPix…</small></div>
  if (config.indisponivel) return null
  const invalido = !de || !ate || de > ate
  const mostrarFormulario = !config.configurada || editando

  async function salvar() {
    setOcupado(true)
    setMensagem(null)
    try {
      const id = clientId.trim() || undefined
      const segredo = clientSecret.trim() || undefined
      const teste = await testarPaggpixApi(id, segredo)
      if (!teste.ok) { setMensagem({ tipo: 'erro', texto: teste.mensagem }); return }
      setConfig(await salvarPaggpixApi(id, segredo))
      setClientId('')
      setClientSecret('')
      setEditando(false)
      setMensagem({ tipo: 'ok', texto: 'Conectado ao PaggPix. As credenciais ficaram guardadas, cifradas, no servidor.' })
    } catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
    finally { setOcupado(false) }
  }

  async function desconectar() {
    if (!(await confirmar('Remover as credenciais do PaggPix deste servidor? Será preciso informá-las de novo para buscar pela API.'))) return
    setOcupado(true)
    try { await removerPaggpixApi(); setConfig({ configurada: false, clientIdFinal: null }); setMensagem(null); setEditando(false) }
    catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
    finally { setOcupado(false) }
  }

  return <div className="trier-api-box">
    <small className="hint"><b>Ou busque direto do PaggPix</b> — sem importar o relatório de recebimentos</small>
    {mostrarFormulario ? <div className="trier-api-fields">
      <label>Client ID<input type="text" autoComplete="off" spellCheck="false" value={clientId} onChange={(event) => setClientId(event.target.value)} placeholder={config.configurada ? `mantém o atual (final ${config.clientIdFinal})` : ''} disabled={ocupado} /></label>
      <label>Client Secret<input type="password" autoComplete="new-password" value={clientSecret} onChange={(event) => setClientSecret(event.target.value)} disabled={ocupado} /></label>
      <button type="button" className="swap-button" disabled={ocupado || (!config.configurada && (!clientId.trim() || !clientSecret.trim())) || (config.configurada && !clientId.trim() && !clientSecret.trim())} onClick={salvar}>{ocupado ? 'Conectando…' : 'Testar e salvar'}</button>
      {config.configurada && <button type="button" className="review-button" disabled={ocupado} onClick={() => { setEditando(false); setClientId(''); setClientSecret(''); setMensagem(null) }}>Cancelar</button>}
    </div> : <>
      <div className="trier-api-fields">
        <label>De<input type="date" value={de} max={isoDate(hoje)} onChange={(event) => setDe(event.target.value)} disabled={busy} /></label>
        <label>Até<input type="date" value={ate} max={isoDate(hoje)} onChange={(event) => setAte(event.target.value)} disabled={busy} /></label>
        <button type="button" className="swap-button" disabled={busy || invalido} onClick={() => onFetch(de, ate)}>{busy ? 'Buscando…' : 'Buscar do PaggPix'}</button>
      </div>
      <small className="hint">Conectado (Client ID terminado em {config.clientIdFinal}) · <button type="button" className="link-button" onClick={() => { setEditando(true); setMensagem(null) }} disabled={busy}>trocar credenciais</button> · <button type="button" className="link-button" onClick={desconectar} disabled={busy || ocupado}>remover</button></small>
    </>}
    {busy && progress && <small className="hint">{progress}</small>}
    {mensagem && <small className={mensagem.tipo === 'erro' ? 'error-box' : 'hint'} role={mensagem.tipo === 'erro' ? 'alert' : 'status'}>{mensagem.texto}</small>}
  </div>
}

/**
 * "Conexão com a Cielo (Extrato Eletrônico)": as peças que a Cielo entrega (Matriz, Client ID/Secret, chave HMAC, certificado
 * .cer e chave .key) ficam cifradas no servidor e nunca voltam para a tela. Cada peça pode ser salva quando chegar.
 * Com a conexão pronta, "Buscar da Cielo" traz as vendas do período no lugar de enviar o relatório.
 */
function CieloConexaoBox({ onFetch, busy, progress }) {
  const hoje = new Date()
  const ontem = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1)
  const [de, setDe] = useState(isoDate(ontem))
  const [ate, setAte] = useState(isoDate(ontem))
  const invalido = !de || !ate || de > ate
  const [config, setConfig] = useState(null)
  const [editando, setEditando] = useState(false)
  const [form, setForm] = useState({ ambiente: 1, merchantCode: '', clientId: '', clientSecret: '', hmacChave: '' })
  const [certificado, setCertificado] = useState(null)
  const [chavePrivada, setChavePrivada] = useState(null)
  const [mensagem, setMensagem] = useState(null)
  const [teste, setTeste] = useState(null)
  const [ocupado, setOcupado] = useState(false)
  const inputCert = useRef(null)
  const inputChave = useRef(null)
  useEffect(() => {
    let vivo = true
    obterCieloApi().then((atual) => { if (vivo) setConfig(atual) }).catch(() => { if (vivo) setConfig({ indisponivel: true }) })
    return () => { vivo = false }
  }, [])
  if (!config) return <div className="trier-api-box"><small className="hint">Verificando a conexão com a Cielo…</small></div>
  if (config.indisponivel) return null
  const mostrarFormulario = !config.configurada || editando
  const preenchido = form.merchantCode.trim() || form.clientId.trim() || form.clientSecret.trim() || form.hmacChave.trim() || certificado || chavePrivada
  const mudouAmbiente = form.ambiente !== config.ambiente
  const campo = (nome) => (event) => setForm((atual) => ({ ...atual, [nome]: event.target.value }))
  const limpar = () => { setForm({ ambiente: config.ambiente ?? 1, merchantCode: '', clientId: '', clientSecret: '', hmacChave: '' }); setCertificado(null); setChavePrivada(null) }

  async function escolherArquivo(evento, definir) {
    const arquivo = evento.target.files?.[0]
    evento.target.value = ''
    if (!arquivo) return
    try { definir({ nome: arquivo.name, texto: await lerArquivoDeCertificado(arquivo) }); setMensagem(null) }
    catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
  }

  async function salvar() {
    setOcupado(true)
    setMensagem(null)
    setTeste(null)
    try {
      const dados = {}
      for (const nome of ['merchantCode', 'clientId', 'clientSecret', 'hmacChave']) if (form[nome].trim()) dados[nome] = form[nome].trim()
      if (certificado) dados.certificado = certificado.texto
      if (chavePrivada) dados.chavePrivada = chavePrivada.texto
      if (mudouAmbiente) dados.ambiente = form.ambiente
      const novo = await salvarCieloApi(dados)
      setConfig(novo)
      limpar()
      setEditando(!novo.configurada)
      setMensagem({ tipo: 'ok', texto: novo.configurada ? 'Dados da Cielo guardados, cifrados, no servidor. Toque em "Testar conexão".' : `Guardado. Ainda falta: ${novo.faltando.join(', ')}.` })
    } catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
    finally { setOcupado(false) }
  }

  async function testar() {
    setOcupado(true)
    setMensagem(null)
    setTeste(null)
    try { setTeste(await testarCieloApi()) }
    catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
    finally { setOcupado(false) }
  }

  async function desconectar() {
    if (!(await confirmar('Remover os dados da Cielo (certificado, chaves e credenciais) deste servidor? Será preciso informá-los de novo.'))) return
    setOcupado(true)
    try { await removerCieloApi(); setConfig(await obterCieloApi()); setMensagem(null); setTeste(null); setEditando(false); limpar() }
    catch (exception) { setMensagem({ tipo: 'erro', texto: exception.message }) }
    finally { setOcupado(false) }
  }

  const cert = config.certificado
  const situacaoCert = !cert?.cadastrado ? null : cert.situacao === 'vencido' ? 'vencido' : cert.situacao === 'vencendo' ? `vence em ${cert.diasParaVencer} dia(s)` : `válido até ${new Date(cert.validoAte).toLocaleDateString('pt-BR')}`
  return <div className="trier-api-box">
    <small className="hint"><b>Conexão com a Cielo (Extrato Eletrônico)</b> — para buscar as vendas da maquininha sem importar o relatório</small>
    {config.configurada && !editando && <small className="hint">Conectada · Matriz terminada em {config.merchantCodeFinal} · Client ID terminado em {config.clientIdFinal} · certificado {situacaoCert}{config.ambiente === 2 ? ' · SANDBOX (testes)' : ''}</small>}
    {!config.configurada && <small className="hint">Ainda falta: {config.faltando.join(', ')}.</small>}
    {mostrarFormulario && <>
      <div className="trier-api-fields">
        <label>Matriz de Extrato<input type="text" inputMode="numeric" autoComplete="off" value={form.merchantCode} onChange={campo('merchantCode')} placeholder={config.merchantCodeFinal ? `mantém o atual (final ${config.merchantCodeFinal})` : 'número mostrado no Site Cielo'} disabled={ocupado} /></label>
        <label>Ambiente<select value={form.ambiente} onChange={(event) => setForm((atual) => ({ ...atual, ambiente: Number(event.target.value) }))} disabled={ocupado}><option value={1}>Produção</option><option value={2}>Sandbox (testes)</option></select></label>
      </div>
      <div className="trier-api-fields">
        <label>Client ID<input type="text" autoComplete="off" spellCheck="false" value={form.clientId} onChange={campo('clientId')} placeholder={config.clientIdFinal ? `mantém o atual (final ${config.clientIdFinal})` : ''} disabled={ocupado} /></label>
        <label>Client Secret<input type="password" autoComplete="new-password" value={form.clientSecret} onChange={campo('clientSecret')} placeholder={config.faltando?.includes('Client Secret') ? '' : 'mantém o atual'} disabled={ocupado} /></label>
        <label>Chave HMAC<input type="password" autoComplete="new-password" value={form.hmacChave} onChange={campo('hmacChave')} placeholder={config.hmacConfigurada ? 'mantém a atual' : ''} disabled={ocupado} /></label>
      </div>
      <div className="trier-api-fields">
        <input ref={inputCert} className="hidden" type="file" accept=".cer,.crt,.pem,.der" onChange={(event) => escolherArquivo(event, setCertificado)} />
        <input ref={inputChave} className="hidden" type="file" accept=".key,.pem" onChange={(event) => escolherArquivo(event, setChavePrivada)} />
        <button type="button" className="review-button" disabled={ocupado} onClick={() => inputCert.current?.click()}>{certificado ? `✓ ${certificado.nome}` : cert?.cadastrado ? 'Trocar certificado (.cer)' : 'Escolher certificado (.cer)'}</button>
        <button type="button" className="review-button" disabled={ocupado} onClick={() => inputChave.current?.click()}>{chavePrivada ? `✓ ${chavePrivada.nome}` : config.faltando?.includes('Chave privada (.key)') ? 'Escolher chave privada (.key)' : 'Trocar chave privada (.key)'}</button>
      </div>
      <div className="trier-api-fields">
        <button type="button" className="swap-button" disabled={ocupado || (!preenchido && !mudouAmbiente)} onClick={salvar}>{ocupado ? 'Salvando…' : 'Salvar'}</button>
        {config.configurada && <button type="button" className="review-button" disabled={ocupado} onClick={() => { setEditando(false); limpar(); setMensagem(null) }}>Cancelar</button>}
      </div>
      <small className="hint">Os dados ficam cifrados no servidor e não voltam para a tela. A chave privada (.key) é a gerada junto com o .csr; nunca a envie por e-mail ou chat.</small>
    </>}
    {config.configurada && !editando && onFetch && <div className="trier-api-fields">
      <label>De<input type="date" value={de} max={isoDate(hoje)} onChange={(event) => setDe(event.target.value)} disabled={busy} /></label>
      <label>Até<input type="date" value={ate} max={isoDate(hoje)} onChange={(event) => setAte(event.target.value)} disabled={busy} /></label>
      <button type="button" className="swap-button" disabled={busy || ocupado || invalido} onClick={() => onFetch(de, ate)}>{busy ? 'Buscando…' : 'Buscar da Cielo'}</button>
    </div>}
    {busy && progress && <small className="hint">{progress}</small>}
    {config.configurada && !editando && <div className="trier-api-fields">
      <button type="button" className="swap-button" disabled={ocupado} onClick={testar}>{ocupado ? 'Testando…' : 'Testar conexão'}</button>
      <button type="button" className="review-button" disabled={ocupado} onClick={() => { setEditando(true); setForm((atual) => ({ ...atual, ambiente: config.ambiente ?? 1 })); setMensagem(null); setTeste(null) }}>Alterar dados</button>
    </div>}
    {(!mostrarFormulario || config.faltando.length < 6) && <small className="hint"><button type="button" className="link-button" onClick={desconectar} disabled={ocupado}>remover os dados da Cielo guardados</button></small>}
    {teste && <div role="status" className={teste.ok ? 'hint' : 'error-box'}>
      <b>{teste.ok ? '✓ ' : '✗ '}{teste.mensagem}</b>
      {teste.etapas.map((etapa) => <div key={etapa.nome}><small>{etapa.ok ? '✓' : '✗'} {etapa.nome}: {etapa.mensagem}</small></div>)}
    </div>}
    {mensagem && <small className={mensagem.tipo === 'erro' ? 'error-box' : 'hint'} role={mensagem.tipo === 'erro' ? 'alert' : 'status'}>{mensagem.texto}</small>}
  </div>
}

function FileSlot({ sourceKey, source, file, onFile, onDelete, original, onDownloadOriginal, pixSourceType = 'paggpix', onPixSourceTypeChange, onFetchTrierApi, trierApiBusy, trierApiProgress, onFetchPaggpixApi, paggpixApiBusy, paggpixApiProgress, onFetchCieloApi, cieloApiBusy, cieloApiProgress }) {
  const [reviewOpen, setReviewOpen] = useState(false)
  const [detalhesAbertos, setDetalhesAbertos] = useState(false)
  const input = useRef(null)
  const isPagPix = sourceKey === 'pagpix'
  const isTrier = sourceKey === 'trier'
  const isCielo = sourceKey === 'cielo'
  const isStone = isPagPix && pixSourceType === 'stone'
  const acceptedFiles = isPagPix
    ? isStone ? '.pdf,application/pdf' : '.pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    : isTrier ? '.xls,.xlsx,.pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf'
      : isCielo ? '.txt,.csv,.xlsx,.xls,.pdf,text/plain,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf' : '.pdf,application/pdf'
  const uploadLabel = isPagPix ? isStone ? 'Enviar extrato Stone em PDF' : 'Enviar PaggPix em XLSX ou PDF' : isTrier ? 'Enviar planilha XLS/XLSX ou PDF' : isCielo ? 'Enviar TXT do Extrato, CSV, XLSX ou PDF' : 'Enviar PDF'
  const title = isPagPix ? isStone ? 'Extrato do banco Stone' : 'Relatório Detalhado PaggPix' : source.title
  return <article className="upload-card">
    <div className={`upload-accent ${source.color}`} />
    <div className="upload-card-body">
      <div className="upload-meta"><span className="upload-step">{source.step}</span><h2 title={title}>{title}</h2><span className={file ? 'upload-state loaded' : 'upload-state'}>{file ? 'Carregado' : source.badge}</span></div>
      <input ref={input} className="hidden" type="file" accept={acceptedFiles} multiple={isCielo} onChange={(event) => { onFile(isCielo ? [...(event.target.files ?? [])] : event.target.files?.[0]); event.target.value = '' }} />
      {!file ? <button className="dropzone" onClick={() => input.current?.click()}><span className="dropzone-icon">＋</span><span>{uploadLabel}</span><small>Toque para selecionar o arquivo</small></button> : <div className="loaded-file">
        <span className="loaded-file-icon">✓</span><b className="truncate">{file.fileName}</b><span className="loaded-file-summary"><small>{file.rows.length} linhas</small><strong>{formatMoney(importedReportTotal(sourceKey, file))}</strong></span>
      </div>}
      <button type="button" className="card-details-toggle" aria-expanded={detalhesAbertos} onClick={() => setDetalhesAbertos((aberto) => !aberto)}>{detalhesAbertos ? 'Ocultar detalhes ▴' : 'Mostrar detalhes ▾'}</button>
      <div className="card-details" hidden={!detalhesAbertos}>
      <p className="hint">{isPagPix ? isStone ? 'Entradas PIX creditadas na conta Stone — PDF' : 'Recebimentos PIX com horário, canal e operador — XLSX (recomendado) ou PDF' : isTrier ? `${source.hint} — planilha XLS/XLSX (recomendado) ou PDF` : isCielo ? `${source.hint} — arquivos CIELO03 (cartão) e CIELO16 (Pix) do Extrato Eletrônico, .TXT (pode escolher vários de uma vez); ou CSV/XLSX/PDF` : source.hint}</p>
      {isPagPix && <div className="pix-source-switch" role="group" aria-label="Fonte dos recebimentos PIX"><button type="button" className={!isStone ? 'active' : ''} aria-pressed={!isStone} onClick={() => onPixSourceTypeChange?.('paggpix')}>PaggPix</button><button type="button" className={isStone ? 'active' : ''} aria-pressed={isStone} onClick={() => onPixSourceTypeChange?.('stone')}>Banco Stone</button></div>}
      {file && <>
        <div className="file-actions"><button className="swap-button" onClick={() => input.current?.click()}>Trocar arquivo</button><button className="review-button" onClick={() => setReviewOpen(!reviewOpen)}>{reviewOpen ? 'Ocultar linhas' : 'Revisar extração'}</button>{original && <button className="review-button" onClick={() => onDownloadOriginal?.(sourceKey)} title={`Baixar o arquivo original: ${original.nome}`}>⬇ Original</button>}<button className="delete-file-button" onClick={() => onDelete?.(sourceKey)}>Apagar</button></div>
        {original && <small className="hint">✓ Arquivo original guardado no banco{original.tamanho ? ` · ${(original.tamanho / 1024 / 1024).toFixed(original.tamanho > 1024 * 1024 ? 1 : 2)} MB` : ''}</small>}
        {reviewOpen && <div className="review-box">{file.lines.map((line, index) => <div key={`${line}-${index}`}>{line}</div>)}</div>}
      </>}
      {isTrier && onFetchTrierApi && <TrierApiBox onFetch={onFetchTrierApi} busy={trierApiBusy} progress={trierApiProgress} />}
      {isCielo && temServidor() && <CieloConexaoBox onFetch={onFetchCieloApi} busy={cieloApiBusy} progress={cieloApiProgress} />}
      {isPagPix && !isStone && onFetchPaggpixApi && <PaggpixApiBox onFetch={onFetchPaggpixApi} busy={paggpixApiBusy} progress={paggpixApiProgress} />}
      </div>
    </div>
  </article>
}

function receiptSourceLabel(source, receipt) {
  if (source !== 'Stone') return source || '—'
  return receipt?.origemStone === 'PaggPix' ? 'Stone · PaggPix' : 'Stone · PIX direto'
}

function stoneCreditLabel(receipt) {
  if (receipt?.fonte !== 'Stone' && receipt?.valorCreditado === undefined) return '—'
  return receipt?.valorCreditado === undefined ? '—' : formatMoney(receipt.valorCreditado)
}

function paymentBreakdownLabel(sale) {
  return (sale?.paymentBreakdown ?? []).map((payment) => {
    const label = payment.forma === 'CARTAO' ? 'Cartão' : payment.forma === 'PIX' ? 'PIX' : payment.forma.charAt(0) + payment.forma.slice(1).toLowerCase()
    return `${label} ${formatMoney(payment.valor)}`
  }).join(' + ') || '—'
}

function PaymentBreakdown({ sale, matched }) {
  if (!sale?.splitPayment) return <span>—</span>
  return <div className="payment-breakdown"><b>{matched ? '✓ Pagamento misto identificado' : '⚑ Pagamento misto'}</b>{sale.paymentBreakdown.map((payment, index) => <span key={`${payment.forma}-${payment.valor}-${index}`}><i>{payment.forma === 'CARTAO' ? 'Cartão' : payment.forma === 'PIX' ? 'PIX' : payment.forma.charAt(0) + payment.forma.slice(1).toLowerCase()}</i><strong>{formatMoney(payment.valor)}</strong></span>)}</div>
}

function StatusPill({ status, row }) { return row?.arredondamento ? <span className="status status-ARREDONDAMENTO" title={`Diferença de ${formatMoney(Math.abs(row.diff))}: arredondamento do balcão`}>{rotuloDoStatus(row)}</span> : <span className={`status status-${status}`}>{STATUS_LABEL[status]}</span> }

function trierChannel(row) {
  if (!row.sale) return '—'
  return row.canalTrier || (row.sale.tele === 'Sim' ? 'Delivery' : 'Balcão')
}

function receiptChannel(row) {
  if (row.fonte === 'Stone' && row.recebimento) return 'Não informado no extrato Stone'
  if (row.fonte !== 'PaggPix' || !row.recebimento) return '—'
  if (row.recebimento.semCanal) return 'Não informado pela API'
  return row.canalRecebimento || row.recebimento.tipo || 'Não informado'
}

function channelComparison(row) {
  if (!row.recebimento) return '—'
  const timing = receiptTimeDifference(row)
  const timingText = timing ? ` · Diferença: ${timing.label}` : ''
  if (row.fonte !== 'PaggPix') return `${receiptSourceLabel(row.fonte, row.recebimento)}${row.fonte === 'Stone' ? ' · sem horário no extrato' : timingText}`
  const trier = trierChannel(row)
  const receipt = receiptChannel(row)
  return !row.recebimento.semCanal && (row.canalDivergente || trier !== receipt)
    ? `Divergente · Trier ${trier} → PaggPix ${receipt}${timingText}`
    : `Compatível · ${trier}${timingText}`
}

const rotuloCanal = (tipo) => (/^balc/i.test(tipo || '') ? 'Balcão' : /^delivery$/i.test(tipo || '') ? 'Delivery' : tipo || 'canal não informado')

function textoSugestaoOutroCanal(sugestao) {
  const recebimento = sugestao.receipt
  const partes = [`PaggPix de ${formatMoney(recebimento.valor)} às ${recebimento.hora || '—'} (${sugestao.minutos} min da venda) ainda sem venda`]
  partes.push(`Canal: Trier ${rotuloCanal(sugestao.canalTrier)} × PaggPix ${rotuloCanal(sugestao.canalRecebimento)}`)
  if (sugestao.vendedorRecebimento) partes.push(`vendedor no PaggPix: ${sugestao.vendedorRecebimento}${sugestao.mesmoVendedor ? '' : ' (diferente do Trier)'}`)
  if (sugestao.diff) partes.push(`diferença ${formatMoney(Math.abs(sugestao.diff))}`)
  if (sugestao.disputada) partes.push('outra venda de mesmo valor aponta para este mesmo recebimento: pode ser lançamento repetido no Trier')
  return partes.join(' · ')
}

function ChannelComparison({ row }) {
  if (!row.recebimento) return row.sugestaoOutroCanal ? <span className="outro-canal-hint" title={textoSugestaoOutroCanal(row.sugestaoOutroCanal)}>Sugestão: PaggPix {formatMoney(row.sugestaoOutroCanal.receipt.valor)} às {row.sugestaoOutroCanal.receipt.hora} · {rotuloCanal(row.sugestaoOutroCanal.canalRecebimento)}</span> : <span>—</span>
  const timing = receiptTimeDifference(row)
  const divergent = row.fonte === 'PaggPix' && !row.recebimento.semCanal && (row.canalDivergente || trierChannel(row) !== receiptChannel(row))
  const valorDivergente = row.status === 'DIVERGENCIA' && !row.arredondamento
  const status = valorDivergente ? 'Valor divergente' : row.arredondamento ? `Arredondamento (${formatMoney(Math.abs(row.diff))})` : divergent ? 'Canal divergente' : 'Recebimento conciliado'
  const channel = row.fonte === 'PaggPix'
    ? (divergent ? `Trier: ${trierChannel(row)} → PaggPix: ${receiptChannel(row)}` : `Canal: ${trierChannel(row)}`)
    : row.fonte === 'Stone'
      ? `${receiptSourceLabel(row.fonte, row.recebimento)} · conciliação: ${formatMoney(row.recebimento.valor)} · crédito no banco: ${stoneCreditLabel(row.recebimento)}`
      : `${row.fonte || 'Recebimento'} · ${formatMoney(row.recebimento.valor)}`
  return <span className={`channel-check ${divergent || valorDivergente ? 'divergent' : 'compatible'}`}>
    <b>{divergent || valorDivergente ? '⚠' : '✓'} {status}{row.manualMatch ? ' · manual' : ''}</b>
    <small>{channel}</small>
    {row.groupSales?.length > 1 && <small>Grupo: vendas {row.groupSales.map((sale) => sale.numero).join(' + ')} · total {formatMoney(row.groupSalesValue)}</small>}
    <small>Venda: {row.sale.hora || '—'} · Receb.: {row.recebimento.hora || '—'}</small>
    {row.fonte === 'Stone' && <em className="stone-no-time">Extrato Stone sem horário, canal e operador; conferência feita pelo mesmo dia e valor.</em>}
    {timing && <em className={timing.seconds ? 'time-difference' : 'time-difference exact'}>⏱ Diferença de horário: {timing.label}</em>}
  </span>
}

function normalizedDateKey(value) {
  const match = String(value ?? '').match(/(\d{2})\/(\d{2})\/(\d{2,4})/)
  if (!match) return String(value ?? '')
  return `${match[1]}/${match[2]}/${match[3].slice(-2)}`
}

function dateKeyValue(value) {
  const match = normalizedDateKey(value).match(/(\d{2})\/(\d{2})\/(\d{2})/)
  return match ? Number(`20${match[3]}${match[2]}${match[1]}`) : 0
}

function isCieloPixReceipt(receipt) {
  return receipt?.forma === 'PIX' || receipt?.tipo === 'PIX' || /\bPIX\b/i.test(receipt?.raw || '')
}

function timeDistanceSeconds(first, second) {
  const firstSeconds = secondsFromTime(first)
  const secondSeconds = secondsFromTime(second)
  return firstSeconds === null || secondSeconds === null ? Number.POSITIVE_INFINITY : Math.abs(firstSeconds - secondSeconds)
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return 'horário não informado'
  if (seconds === 0) return 'mesmo horário'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainder = seconds % 60
  return [hours ? `${hours}h` : '', minutes ? `${minutes}min` : '', remainder && !hours ? `${remainder}s` : ''].filter(Boolean).join(' ')
}

function buildPendingCases(results, noSale, toleranceHours, history = []) {
  const receiptsByKey = new Map(noSale.map((receipt) => [reconciliationReceiptKey(receipt), receipt]))
  const cases = []
  results.forEach((row) => {
    if (!row.sale || row.status === 'DEVOLUCAO') return
    const timing = receiptTimeDifference(row)
    const issues = []
    if (row.manualUnmatch) issues.push('manual')
    if (row.status === 'SEM_RECEBIMENTO') issues.push('missing-receipt')
    if (row.returnSuggestion) issues.push('possible-return')
    if (row.trocaSugerida) issues.push('swap')
    if (row.splitPaymentSuggestion || row.sale.splitPayment) issues.push('split-payment')
    if (row.status === 'DIVERGENCIA' && !row.arredondamento) issues.push('value')
    if (row.sugestaoOutroCanal) issues.push('other-channel')
    if (row.canalDivergente) issues.push('channel')
    if (row.recebimento && timing?.seconds > Number(toleranceHours || 0) * 3600) issues.push('time')
    if (!issues.length) return
    const manualReceipt = row.manualUnmatchReceiptKey ? receiptsByKey.get(row.manualUnmatchReceiptKey) : null
    const priority = issues.includes('manual') || issues.includes('missing-receipt') ? 1 : issues.includes('value') ? 2 : 3
    cases.push({
      id: `sale:${reconciliationSaleKey(row.sale)}`,
      kind: 'sale',
      priority,
      issues,
      sale: row.sale,
      receipt: row.recebimento || manualReceipt || null,
      row,
      value: Number(row.sale.valor || 0),
      title: row.manualUnmatch ? 'Desconciliado manualmente' : row.trocaSugerida ? 'Possível troca de cartão por Pix' : row.returnSuggestion ? 'Possível devolução' : row.sale.splitPayment ? row.status === 'SEM_RECEBIMENTO' ? 'Pagamento misto incompleto' : 'Pagamento misto com divergência' : row.splitPaymentSuggestion ? 'Possível pagamento dividido' : row.sugestaoOutroCanal ? 'Possível PIX de outro canal ou vendedor' : row.status === 'SEM_RECEBIMENTO' ? 'Venda sem recebimento' : row.status === 'DIVERGENCIA' && !row.arredondamento ? 'Diferença de valor' : row.canalDivergente ? 'Canal divergente' : 'Horário fora da tolerância',
    })
  })
  noSale.filter((receipt) => !receipt.manualUnmatch && !receipt.reservadoParaTroca).forEach((receipt, index) => {
    const splitSuggestion = Boolean(receipt.splitSalesSuggestion)
    cases.push({
      id: `receipt:${reconciliationReceiptKey(receipt)}:${index}`,
      kind: 'receipt',
      priority: splitSuggestion ? 1 : receipt.status === 'DUPLICADO' ? 2 : 1,
      issues: [receipt.status === 'DUPLICADO' ? 'duplicate' : 'missing-sale', ...(splitSuggestion ? ['split-payment'] : [])],
      sale: null,
      receipt,
      row: receipt,
      value: Number(receipt.valor || 0),
      title: splitSuggestion ? 'Possível pagamento de duas vendas' : receipt.status === 'DUPLICADO' ? 'Possível recebimento duplicado' : 'Recebimento sem venda',
    })
  })
  cases.forEach((item) => {
    const saleKey = item.sale ? reconciliationSaleKey(item.sale) : ''
    const receiptKey = item.receipt ? reconciliationReceiptKey(item.receipt) : ''
    const related = history.filter((event) => (saleKey && event.saleKey === saleKey) || (receiptKey && event.receiptKey === receiptKey))
    const lastReview = related.find((event) => ['note', 'manual_match', 'unmatch', 'restore'].includes(event.type))
    item.reviewed = Boolean(lastReview)
    item.reviewNote = related.find((event) => event.type === 'note')?.description || lastReview?.description || ''
  })
  return cases.sort((first, second) => Number(first.reviewed) - Number(second.reviewed) || first.priority - second.priority || second.value - first.value)
}

function historyTypeLabel(type) {
  return ({ manual_match: 'Conciliação manual', return_match: 'Devolução conciliada', return_restore: 'Conciliação da devolução desfeita', unmatch: 'Conciliação desfeita', restore: 'Conciliação restaurada', note: 'Observação adicionada' })[type] || 'Alteração'
}

function loadAnalystMarkers() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(ANALYST_MARKERS_STORAGE_KEY) || '{}')
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
  } catch { return {} }
}

function markerSignature(kind, row) {
  if (kind === 'sem_recebimento') {
    return [row.sale.numero, row.sale.data, row.sale.hora, row.sale.forma, row.sale.valor, row.sale.operador, row.sale.raw].join('|')
  }
  return [row.fonte, row.data, row.hora, row.valor, row.operador, row.tipo, row.bandeira, row.raw].join('|')
}

function rowsWithMarkerKeys(rows, kind) {
  if (!kind) return rows
  const occurrences = new Map()
  return rows.map((row) => {
    const signature = markerSignature(kind, row)
    const occurrence = occurrences.get(signature) || 0
    occurrences.set(signature, occurrence + 1)
    return { ...row, __markerKey: `${kind}:${signature}:${occurrence}` }
  })
}

function columnFilter(rows, columns, filters) {
  return rows.filter((row) => columns.every((column) => {
    const filter = filters[column.key]?.trim().toLocaleLowerCase('pt-BR')
    return !filter || column.value(row).toLocaleLowerCase('pt-BR').includes(filter)
  }))
}

function FilterRow({ columns, rows, filters, onChange, tableId }) {
  return <tr className="filter-row no-print">{columns.map((column) => <th key={column.key}>
    {column.filterable !== false && <><input
      aria-label={`Filtrar ${column.label}`}
      value={filters[column.key] ?? ''}
      list={`${tableId}-${column.key}-options`}
      placeholder="Selecionar ou digitar"
      onChange={(event) => onChange(column.key, event.target.value)}
    />
    <datalist id={`${tableId}-${column.key}-options`}>
      {[...new Set(rows.map(column.value).filter((value) => value && value !== '—'))]
        .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
        .map((value) => <option value={value} key={value} />)}
    </datalist></>}
  </th>)}</tr>
}

function useReorderableColumns(columns, storageKey) {
  const [columnOrder, setColumnOrder] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || '[]')
      return Array.isArray(saved) ? saved : []
    } catch { return [] }
  })
  const columnMap = new Map(columns.map((column) => [column.key, column]))
  // Coluna nova entra no fim; a que pede resposta (destaque) entra logo depois do número, para não ficar fora da tela.
  const incluirNovas = (ordem) => {
    const novas = columns.filter((column) => !ordem.includes(column.key))
    const lista = [...ordem, ...novas.filter((column) => !column.destaque).map((column) => column.key)]
    lista.splice(lista.indexOf('sale') + 1, 0, ...novas.filter((column) => column.destaque).map((column) => column.key))
    return lista
  }
  const visibleKeys = incluirNovas(columnOrder).filter((key) => columnMap.has(key))
  const orderedColumns = visibleKeys.map((key) => columnMap.get(key))

  useEffect(() => {
    const missingKeys = columns.map((column) => column.key).filter((key) => !columnOrder.includes(key))
    if (missingKeys.length) setColumnOrder(incluirNovas)
  }, [columns.map((column) => column.key).join('|')])

  useEffect(() => { window.localStorage.setItem(storageKey, JSON.stringify(columnOrder)) }, [columnOrder, storageKey])

  function moveColumn(sourceKey, targetKey) {
    if (!sourceKey || sourceKey === targetKey) return
    setColumnOrder((current) => {
      const complete = [...current, ...columns.map((column) => column.key).filter((key) => !current.includes(key))]
      const sourceIndex = complete.indexOf(sourceKey)
      const targetIndex = complete.indexOf(targetKey)
      if (sourceIndex < 0 || targetIndex < 0) return current
      const next = [...complete]
      const [moved] = next.splice(sourceIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
  }

  function shiftColumn(key, direction) {
    const index = visibleKeys.indexOf(key)
    const target = visibleKeys[index + direction]
    if (target) moveColumn(key, target)
  }

  return { orderedColumns, moveColumn, shiftColumn }
}

function ReorderableColumnHeader({ column, index, total, onMove, onShift }) {
  return <th className="reorderable-column" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); onMove(event.dataTransfer.getData('text/plain'), column.key) }}>
    <div className="column-heading" draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', column.key) }} title="Arraste para mudar esta coluna de lugar">
      <span className="column-drag-handle" aria-hidden="true">⠿</span><span>{column.label}</span>
      <span className="column-move-buttons no-print"><button type="button" disabled={index === 0} onClick={(event) => { event.stopPropagation(); onShift(column.key, -1) }} aria-label={`Mover ${column.label} para a esquerda`}>←</button><button type="button" disabled={index === total - 1} onClick={(event) => { event.stopPropagation(); onShift(column.key, 1) }} aria-label={`Mover ${column.label} para a direita`}>→</button></span>
    </div>
  </th>
}

function StaffDirectory({ staff, onSave, onToggleActive, onDelete }) {
  const emptyForm = { id: '', name: '', trierCode: '', pagpixAliases: '' }
  const [form, setForm] = useState(emptyForm)
  const [message, setMessage] = useState('')
  const activeCount = staff.filter((person) => person.active !== false).length

  function submit(event) {
    event.preventDefault()
    const name = form.name.trim()
    const trierCode = form.trierCode.trim()
    const aliases = form.pagpixAliases.split(/[,;\n]/).map((alias) => alias.trim()).filter(Boolean)
    if (!name || !trierCode) { setMessage('Informe o nome e o número usado na Trier.'); return }
    if (!/^\d{1,4}$/.test(trierCode)) { setMessage('O número da Trier deve conter apenas dígitos.'); return }
    if (staff.some((person) => person.id !== form.id && String(person.trierCode) === trierCode)) { setMessage('Esse número da Trier já pertence a outro vendedor.'); return }
    onSave({ id: form.id || `staff-${Date.now()}`, name, trierCode, pagpixAliases: aliases.length ? aliases : [name], active: true })
    setForm(emptyForm)
    setMessage('Cadastro salvo. A identificação foi atualizada nos relatórios já importados.')
  }

  function edit(person) {
    setForm({ id: person.id, name: person.name, trierCode: String(person.trierCode ?? ''), pagpixAliases: (person.pagpixAliases ?? []).join(', ') })
    setMessage('')
  }

  async function remove(person) {
    if (!(await onDelete(person))) return
    if (form.id === person.id) setForm(emptyForm)
    setMessage(`${person.name} foi apagado da equipe. Relatórios históricos continuam preservados.`)
  }

  return <details className="staff-directory no-print">
    <summary><span className="staff-directory-icon">♟</span><span><b>Equipe e identificação dos vendedores</b><small>{activeCount} ativo(s) · relacione o número da Trier ao nome exibido no PaggPix</small></span><strong>Gerenciar equipe</strong></summary>
    <div className="staff-directory-body">
      <form className="staff-form" onSubmit={submit}>
        <div className="staff-form-heading"><div><span className="section-kicker">Cadastro local</span><b>{form.id ? 'Editar vendedor' : 'Adicionar vendedor'}</b></div>{form.id && <button type="button" onClick={() => { setForm(emptyForm); setMessage('') }}>Cancelar edição</button>}</div>
        <label>Nome do vendedor<input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: João Victor" /></label>
        <label>Número na Trier<input inputMode="numeric" value={form.trierCode} onChange={(event) => setForm((current) => ({ ...current, trierCode: event.target.value.replace(/\D/g, '') }))} placeholder="Ex.: 20" /></label>
        <label>Nome(s) no PaggPix<input value={form.pagpixAliases} onChange={(event) => setForm((current) => ({ ...current, pagpixAliases: event.target.value }))} placeholder="Ex.: João Victor, Joao V." /><small>Separe por vírgula quando o nome aparecer escrito de mais de uma forma.</small></label>
        <button className="staff-save" type="submit">{form.id ? 'Salvar alterações' : 'Adicionar à equipe'}</button>
        {message && <p className="staff-message">{message}</p>}
      </form>
      <div className="staff-list">{[...staff].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name, 'pt-BR')).map((person) => <article className={person.active === false ? 'inactive' : ''} key={person.id}><div><b>{person.name}</b><small>Trier nº {person.trierCode} · PaggPix: {(person.pagpixAliases ?? []).join(', ') || person.name}</small></div><span>{person.active === false ? 'Inativo' : 'Ativo'}</span><button type="button" onClick={() => edit(person)}>Editar</button><button type="button" onClick={() => onToggleActive(person.id)}>{person.active === false ? 'Reativar' : 'Desativar'}</button><button type="button" className="staff-delete" onClick={() => remove(person)}>Apagar</button></article>)}</div>
    </div>
  </details>
}

function SavedReportsPanel({ files, savedAt, savedBy, mode, conflict, onKeepMine, onLoadServer, restoring, message, onClear, onDelete }) {
  const loadedReports = Object.keys(SOURCES).filter((key) => files[key]).map((key) => [key, files[key]])
  const savedDate = savedAt ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(savedAt)) : ''

  return <section className="saved-reports-panel no-print" aria-live="polite">
    <div className="saved-reports-heading">
      <span className="saved-reports-icon" aria-hidden="true">↻</span>
      <div><span className="section-kicker">{mode === 'servidor' ? 'Salvo no banco · acesso em qualquer aparelho' : 'Histórico neste navegador'}</span><strong>{restoring ? 'Restaurando seus relatórios...' : loadedReports.length ? 'Relatórios salvos automaticamente' : 'Importe uma vez e continue depois'}</strong><small>{loadedReports.length ? `${loadedReports.length} relatório(s) disponível(is) ${mode === 'servidor' ? 'em qualquer aparelho' : 'neste navegador'}${savedDate ? ` · salvo em ${savedDate}${savedBy ? ` por ${savedBy}` : ''}` : ''}.` : mode === 'servidor' ? 'Os relatórios importados ficam guardados no banco do PharmaMind e voltam em qualquer aparelho.' : 'Os próximos relatórios importados ficarão guardados somente neste dispositivo.'}</small></div>
      {loadedReports.length > 0 && <button type="button" onClick={onClear}>Limpar histórico</button>}
    </div>
    {loadedReports.length > 0 && <div className="saved-reports-list">{loadedReports.map(([key, report]) => <article key={key}><span>✓</span><div><b>{key === 'pagpix' ? report.reportType === 'stone' ? 'Extrato do banco Stone' : 'Relatório Detalhado PaggPix' : SOURCES[key].title}</b><small title={report.fileName}>{report.fileName} · {report.rows?.length ?? 0} linhas</small><strong>Total para conciliação: {formatMoney(importedReportTotal(key, report))}</strong></div><button type="button" className="saved-report-delete" onClick={() => onDelete(key)} aria-label={`Apagar ${report.fileName}`} title={`Apagar ${report.fileName}`}>Apagar</button></article>)}</div>}
    {conflict && <div className="saved-reports-conflict" role="alert"><p><b>Outro aparelho salvou uma versão mais nova</b>{conflict.atualizadoPorNome ? ` (${conflict.atualizadoPorNome}` : ''}{conflict.atualizadoEm ? `${conflict.atualizadoPorNome ? ', ' : ' ('}${new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(conflict.atualizadoEm))}` : ''}{conflict.atualizadoPorNome || conflict.atualizadoEm ? ')' : ''}. O salvamento automático foi pausado para não apagar o trabalho de ninguém.</p><div><button type="button" onClick={onLoadServer}>Carregar a versão salva</button><button type="button" onClick={onKeepMine}>Manter a minha e sobrescrever</button></div></div>}
    {message && <p className="saved-reports-message">{message}</p>}
  </section>
}

/** "Encontrei R$ X de vendas na Cielo no dia tal, líquido R$ Y": o que cada fonte trouxe, antes do cruzamento. */
function SourceTotals({ resumo, nomeDoPix }) {
  const [aberto, setAberto] = useState(false) // começa fechado: só abre quem quer conferir
  const { trier, pagpix, cielo } = resumo
  if (!trier && !pagpix && !cielo) return null
  const liquido = (fonte) => fonte.liquido === null
    ? <span>Líquido não informado neste relatório — busque de novo pela integração ou envie o arquivo outra vez.</span>
    : <span><b>Líquido {formatMoney(fonte.liquido)}</b> · taxa {formatMoney(fonte.taxa)}</span>
  return <section className={`financial-totals source-totals${aberto ? '' : ' fechado'}`} aria-label="Totais por fonte">
    <div className="financial-totals-heading"><div><span className="section-kicker">O que foi encontrado</span><h3>Totais por fonte</h3>{aberto && <p>Soma de cada relatório na data escolhida. O filtro de colaborador não muda estes valores.</p>}</div><button type="button" className="review-button source-totals-toggle no-print" aria-expanded={aberto} onClick={() => setAberto((atual) => !atual)}>{aberto ? 'Ocultar valores ▴' : 'Mostrar valores ▾'}</button></div>
    {aberto && <div className="financial-totals-grid">
      {trier && <article><small>Vendas na Trier · {trier.periodo}</small><strong>{formatMoney(trier.total)}</strong><span>{trier.quantidade} {trier.quantidade === 1 ? 'venda' : 'vendas'}, todas as formas de pagamento</span><span>Pix {formatMoney(trier.pix)} · cartão {formatMoney(trier.cartao)} · dinheiro e outros {formatMoney(trier.outros)}</span>{trier.quantidadeDevolucoes > 0 && <span>Devoluções: {formatMoney(trier.devolucoes)} ({trier.quantidadeDevolucoes}), não descontadas acima</span>}</article>}
      {pagpix && <article className="success"><small>Recebido no {nomeDoPix} · {pagpix.periodo}</small><strong>{formatMoney(pagpix.bruto)}</strong>{liquido(pagpix)}<span>{pagpix.quantidade} {pagpix.quantidade === 1 ? 'recebimento' : 'recebimentos'}</span></article>}
      {cielo && <article className="success"><small>Vendas na Cielo · {cielo.periodo}</small><strong>{formatMoney(cielo.bruto)}</strong>{liquido(cielo)}<span>{cielo.quantidade} {cielo.quantidade === 1 ? 'venda' : 'vendas'}: cartão {formatMoney(cielo.cartao)} ({cielo.quantidadeCartao}) · Pix {formatMoney(cielo.pix)} ({cielo.quantidadePix})</span></article>}
    </div>}
  </section>
}

function ReviewToolbar({ rows, markers, reviewFilter, onReviewFilter, onSetAll, staff, selectedStaff, onSelectedStaff, timeStart, timeEnd, onTimeStart, onTimeEnd }) {
  const marked = rows.filter((row) => markers[row.__markerKey]).length
  return <div className="analyst-review-toolbar no-print">
    <div className="analyst-review-copy"><span className="analyst-review-icon">✓</span><div><strong>Revisão do analista</strong><small>{marked} de {rows.length} registro(s) marcados como conciliados manualmente. A marcação não altera o resultado automático.</small></div></div>
    <div className="analyst-review-controls">
      <div className="analyst-review-bulk" role="group" aria-label="Marcar registros em lote">
        <button type="button" disabled={marked === rows.length} onClick={() => onSetAll(rows.map((row) => row.__markerKey), true)}>✓ Marcar todos</button>
        <button type="button" disabled={marked === 0} onClick={() => onSetAll(rows.map((row) => row.__markerKey), false)}>○ Desmarcar todos</button>
      </div>
      <div className="analyst-review-filters" role="group" aria-label="Filtrar revisão manual">
        {[['all', 'Todos'], ['pending', 'Pendentes'], ['marked', 'Marcados']].map(([key, label]) => <button type="button" key={key} className={reviewFilter === key ? 'active' : ''} onClick={() => onReviewFilter(key)}>{label}</button>)}
      </div>
      <details className="review-advanced-filters"><summary>Filtrar colaboradores e horário{selectedStaff.length || timeStart || timeEnd ? ` · ${selectedStaff.length} colaborador(es)` : ''}</summary><div className="review-advanced-body"><fieldset><legend>Colaboradores — selecione um ou mais</legend><div className="review-staff-options">{staff.map((person) => <label key={person.id} className={selectedStaff.includes(person.id) ? 'selected' : ''}><input type="checkbox" checked={selectedStaff.includes(person.id)} onChange={() => onSelectedStaff(selectedStaff.includes(person.id) ? selectedStaff.filter((id) => id !== person.id) : [...selectedStaff, person.id])} /><span>{person.name}</span><small>nº {person.trierCode}</small></label>)}</div></fieldset><div className="review-time-range"><label>De<input type="time" value={timeStart} onChange={(event) => onTimeStart(event.target.value)} /></label><label>Até<input type="time" value={timeEnd} onChange={(event) => onTimeEnd(event.target.value)} /></label><button type="button" onClick={() => { onSelectedStaff([]); onTimeStart(''); onTimeEnd('') }}>Limpar filtros</button></div></div></details>
    </div>
  </div>
}

function AnalystMarker({ marker, onOpen, staff }) {
  const collaborators = (marker?.staffIds ?? []).map((id) => staff.find((person) => person.id === id)?.name).filter(Boolean)
  const details = [collaborators.join(', '), marker?.resolvedTime, marker?.note].filter(Boolean).join(' · ')
  return <button type="button" className={marker ? 'analyst-marker marked' : 'analyst-marker'} onClick={onOpen} aria-pressed={Boolean(marker)} title={details || (marker ? 'Editar revisão deste registro' : 'Registrar motivo identificado')}>
    <span>{marker ? '✓' : '○'}</span><span>{marker ? 'Revisado' : 'Revisar'}{marker && details && <small>{details}</small>}</span>
  </button>
}

const ehEscolhaManual = (row) => Boolean(row.manualMatch || row.returnMatch)

function escolhidos(row) {
  if (row.returnMatch) return [`Devolução ${row.returnedSale?.numero ?? ''} · ${formatMoney(Math.abs(row.returnedSale?.valor ?? 0))}`]
  return (row.recebimentos ?? [row.recebimento]).filter(Boolean).map((receipt) => `${receipt.fonte === 'Manual' ? 'Informado à mão' : receiptSourceLabel(receipt.fonte, receipt)} · ${formatMoney(receipt.valor)} · ${receipt.hora || 'sem horário'}`)
}

function quandoFoiEscolhido(row) {
  const data = new Date(row.manualMatchCreatedAt || row.returnMatchCreatedAt || '')
  return Number.isNaN(data.getTime()) ? '—' : data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function ReconciliationAction({ row, onUnconcile, onRestore, onRestoreReturn }) {
  if (row.returnMatch && onRestoreReturn) return <button type="button" className="reconciliation-action restore" onClick={() => onRestoreReturn(row)} title="Desfazer o vínculo com esta devolução">↶ Desfazer devolução</button>
  if (row.manualUnmatch && onRestore) return <button type="button" className="reconciliation-action restore" onClick={() => onRestore(row)} title="Voltar a considerar este par na conciliação">↶ Restaurar</button>
  if (row.recebimento && onUnconcile) return <button type="button" className="reconciliation-action" onClick={() => onUnconcile(row)} title="Desfazer esta conciliação e devolver aos pendentes">↶ Desconciliar</button>
  return null
}

function ReturnSuggestion({ suggestion, staff, onReview, onConfirm }) {
  if (!suggestion?.closest) return <span>—</span>
  const returnedSale = suggestion.closest
  return <div className="return-suggestion">
    <b>↩ Sugestão: possível devolução</b>
    <span>Devolução <NumeroDaVenda venda={returnedSale} /> · {formatMoney(Math.abs(returnedSale.valor))}</span>
    <small>{returnedSale.data} · {returnedSale.hora || 'sem horário'} · {staffNameForRow(returnedSale, 'Trier', staff)}</small>
    <small>Diferença de horário: {formatDuration(Number(suggestion.timeDifferenceMinutes || 0) * 60)}{suggestion.count > 1 ? ` · ${suggestion.count} opções` : ''}</small>
    {(onConfirm || onReview) && <span className="return-suggestion-actions">{onConfirm && <button type="button" onClick={onConfirm}>✓ Conciliar devolução</button>}{onReview && <button type="button" onClick={onReview}>Registrar observação</button>}</span>}
  </div>
}

function SwapSuggestion({ suggestion, onConfirm, onReject }) {
  if (!suggestion?.receipt) return <span>—</span>
  const quando = suggestion.minutos < 0 ? `${-suggestion.minutos} min antes da venda` : `${suggestion.minutos} min depois da venda`
  return <div className="return-suggestion">
    <b>⇄ Cartão trocado por Pix?</b>
    <span>Pix Cielo · {formatMoney(suggestion.receipt.valor)} · {suggestion.receipt.hora}</span>
    <small>{quando}{suggestion.outraVenda ? ` · valor parecido com o da venda ${suggestion.outraVenda}` : ''}</small>
    {(onConfirm || onReject) && <span className="return-suggestion-actions">{onConfirm && <button type="button" onClick={onConfirm}>✓ Confirmar troca</button>}{onReject && <button type="button" onClick={onReject}>Não foi troca</button>}</span>}
  </div>
}

function ConfirmedReturn({ row, staff }) {
  if (!row.returnedSale) return <span>—</span>
  return <div className="confirmed-return"><b>✓ Devolução conciliada</b><span>Devolução <NumeroDaVenda venda={row.returnedSale} /> · {formatMoney(Math.abs(row.returnedSale.valor))}</span><small>{row.returnedSale.data} · {row.returnedSale.hora || 'sem horário'} · {staffNameForRow(row.returnedSale, 'Trier', staff)}</small></div>
}

function ReviewEditor({ entry, staff, onSave, onRemove, onClose }) {
  const marker = entry.marker ?? {}
  const [staffIds, setStaffIds] = useState(marker.staffIds ?? [])
  const [resolvedTime, setResolvedTime] = useState(marker.resolvedTime || entry.defaultTime || '')
  const [note, setNote] = useState(marker.note ?? '')
  const selectableStaff = staff.filter((person) => person.active !== false || staffIds.includes(person.id))
  return <div className="review-modal-backdrop no-print" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="review-modal" role="dialog" aria-modal="true" aria-labelledby="review-modal-title"><div className="review-modal-heading"><div><span className="section-kicker">Revisão manual</span><h3 id="review-modal-title">Registrar motivo localizado</h3><p>Essa informação fica salva neste navegador e acompanha as exportações.</p></div><button type="button" onClick={onClose} aria-label="Fechar">×</button></div><form onSubmit={(event) => { event.preventDefault(); onSave(entry.key, { ...marker, markedAt: marker.markedAt || new Date().toISOString(), updatedAt: new Date().toISOString(), staffIds, resolvedTime, note: note.trim() }); onClose() }}><fieldset><legend>Colaboradores envolvidos</legend><div className="review-modal-staff">{selectableStaff.map((person) => <label key={person.id} className={staffIds.includes(person.id) ? 'selected' : ''}><input type="checkbox" checked={staffIds.includes(person.id)} onChange={() => setStaffIds((current) => current.includes(person.id) ? current.filter((id) => id !== person.id) : [...current, person.id])} /><span>{person.name}</span><small>Trier nº {person.trierCode}</small></label>)}</div></fieldset><label>Horário em que o lançamento foi localizado<input type="time" value={resolvedTime} onChange={(event) => setResolvedTime(event.target.value)} /></label><label>Observação<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: recebimento localizado no fechamento do caixa seguinte; horário informado incorretamente." /></label><div className="review-modal-actions">{entry.marker && <button className="review-reopen" type="button" onClick={() => { onRemove(entry.key); onClose() }}>Reabrir como pendente</button>}<button type="button" onClick={onClose}>Cancelar</button><button className="review-confirm" type="submit">Salvar como revisado</button></div></form></section></div>
}

function SalesTable({ rows, markers = {}, onSaveMarker, onRemoveMarker, onSetMarkers, markerKind, staff = DEFAULT_STAFF, viewKey = 'vendas', onUnconcile, onRestore, onConfirmReturn, onRestoreReturn, onConfirmSwap, onRejectSwap }) {
  const { filters, setFilters, reviewFilter, setReviewFilter, selectedStaff, setSelectedStaff, timeStart, setTimeStart, timeEnd, setTimeEnd, scrollRef, saveScroll, activeFilterCount, clearTableFilters } = usePersistentTableUi(viewKey)
  const [editingReview, setEditingReview] = useState(null)
  const columns = [
    { key: 'sale', label: 'Nº venda', value: (row) => row.sale.numero, render: (row) => <NumeroDaVenda venda={row.sale} /> },
    ...(viewKey === 'manuais' ? [
      { key: 'chosen', destaque: true, label: 'Você escolheu', value: (row) => escolhidos(row).join(' + '), render: (row) => <div className="chosen-receipts">{escolhidos(row).map((text, index) => <span key={index}>{text}</span>)}{row.groupSales?.length > 1 && <small>Junto com as vendas {row.groupSales.filter((sale) => sale !== row.sale).map((sale) => sale.numero).join(', ')}</small>}</div> },
      { key: 'chosenAt', destaque: true, label: 'Feita em', value: quandoFoiEscolhido },
    ] : []),
    { key: 'date', label: 'Data', value: (row) => row.sale.data },
    { key: 'saleTime', label: 'Hora venda', value: (row) => row.sale.hora || '—' },
    { key: 'operator', label: 'Vendedor Trier', value: (row) => staffNameForRow(row.sale, 'Trier', staff) },
    { key: 'receiptOperator', label: 'Operador PaggPix', value: (row) => row.recebimento && row.fonte === 'PaggPix' ? staffNameForRow(row.recebimento, 'PaggPix', staff) : '—' },
    { key: 'method', label: 'Forma', value: (row) => row.sale.forma || '—' },
    ...(rows.some((row) => row.sale.splitPayment) ? [{ key: 'paymentBreakdown', label: 'Formas detalhadas', value: (row) => paymentBreakdownLabel(row.sale), render: (row) => <PaymentBreakdown sale={row.sale} matched={row.automaticSplitMatch} /> }] : []),
    { key: 'channel', label: 'Canal Trier', value: trierChannel },
    { key: 'channelComparison', label: 'Conferência do canal', value: channelComparison, render: (row) => <ChannelComparison row={row} /> },
    { key: 'saleValue', label: 'Valor venda', value: (row) => formatMoney(row.sale.valor) },
    { key: 'receivedValue', label: 'Valor conciliado', value: (row) => row.recebimento ? formatMoney(row.recebimento.valor) : '—' },
    ...(rows.some((row) => row.recebimento?.valorCreditado !== undefined) ? [{ key: 'stoneCredit', label: 'Crédito Stone', value: (row) => stoneCreditLabel(row.recebimento) }] : []),
    { key: 'source', label: 'Origem', value: (row) => receiptSourceLabel(row.fonte, row.recebimento) },
    { key: 'receivedTime', label: 'Hora receb.', value: (row) => row.recebimento?.hora || '—', render: (row) => row.foraDaJanela ? <span className="out-of-window" title={row.motivo}>⚠ {row.recebimento?.hora} · {row.diferencaMinutos} min</span> : row.recebimento?.hora || '—' },
    { key: 'difference', label: 'Diferença', value: (row) => row.diff !== undefined ? formatMoney(row.diff) : '—' },
    ...(rows.some((row) => row.returnSuggestion) ? [{ key: 'returnSuggestion', label: 'Possível devolução', value: (row) => row.returnSuggestion ? `Verificar devolução ${row.returnSuggestion.closest.numero}` : '—', render: (row) => <ReturnSuggestion suggestion={row.returnSuggestion} staff={staff} onConfirm={row.returnSuggestion && onConfirmReturn ? () => onConfirmReturn(row) : null} onReview={row.returnSuggestion && markerKind ? () => setEditingReview({ key: row.__markerKey, marker: markers[row.__markerKey], defaultTime: row.returnSuggestion.closest.hora || row.sale.hora }) : null} /> }] : []),
    ...(rows.some((row) => row.trocaSugerida) ? [{ key: 'swapSuggestion', destaque: true, label: 'Troca por Pix', value: (row) => row.trocaSugerida ? `Pix ${row.trocaSugerida.receipt.hora}` : '—', render: (row) => <SwapSuggestion suggestion={row.trocaSugerida} onConfirm={onConfirmSwap ? () => onConfirmSwap(row) : null} onReject={onRejectSwap ? () => onRejectSwap(row) : null} /> }] : []),
    ...(rows.some((row) => row.returnMatch) ? [{ key: 'confirmedReturn', label: 'Devolução vinculada', value: (row) => row.returnedSale ? `Devolução ${row.returnedSale.numero}` : '—', render: (row) => <ConfirmedReturn row={row} staff={staff} /> }] : []),
    { key: 'status', label: 'Status', value: (row) => rotuloDoStatus(row), render: (row) => <StatusPill status={row.status} row={row} /> },
    ...((onUnconcile || onRestore || onRestoreReturn) ? [{ key: 'reconciliationAction', label: 'Ação', filterable: false, value: () => '', render: (row) => <ReconciliationAction row={row} onUnconcile={onUnconcile} onRestore={onRestore} onRestoreReturn={onRestoreReturn} /> }] : []),
    ...(markerKind ? [{ key: 'analysis', label: 'Análise', filterable: false, value: () => '', render: (row) => <AnalystMarker marker={markers[row.__markerKey]} staff={staff} onOpen={() => setEditingReview({ key: row.__markerKey, marker: markers[row.__markerKey], defaultTime: row.sale.hora })} /> }] : []),
  ]
  const { orderedColumns, moveColumn, shiftColumn } = useReorderableColumns(columns, 'drogaria-center:trier:sales-column-order:v1')
  const keyedRows = rowsWithMarkerKeys(rows, markerKind)
  const columnFilteredRows = columnFilter(keyedRows, columns, filters)
  const filteredRows = columnFilteredRows.filter((row) => {
    if (markerKind && reviewFilter !== 'all' && (reviewFilter === 'marked') !== Boolean(markers[row.__markerKey])) return false
    const seller = staffForRow(row.sale, 'Trier', staff)
    if (selectedStaff.length && (!seller || !selectedStaff.includes(seller.id))) return false
    return timeIsInRange(row.sale.hora, timeStart, timeEnd)
  })
  if (!rows.length) return <EmptyTable />
  return <>{markerKind && <ReviewToolbar rows={keyedRows} markers={markers} reviewFilter={reviewFilter} onReviewFilter={setReviewFilter} onSetAll={onSetMarkers} staff={staff} selectedStaff={selectedStaff} onSelectedStaff={setSelectedStaff} timeStart={timeStart} timeEnd={timeEnd} onTimeStart={setTimeStart} onTimeEnd={setTimeEnd} />}<div className="table-meta"><div className="filter-result">Exibindo {filteredRows.length} de {rows.length} registro(s). <b>Soma exibida: {formatMoney(filteredRows.reduce((sum, row) => sum + Number(row.sale.valor || 0), 0))}</b>{activeFilterCount > 0 && <span className="active-filter-count">{activeFilterCount} filtro(s) ativo(s)</span>}</div><div className="table-meta-actions no-print">{activeFilterCount > 0 && <button type="button" className="clear-table-filters" onClick={clearTableFilters}>Limpar filtros</button>}<div className="column-order-hint">⠿ Arraste uma coluna ou use as setas para reorganizar</div></div></div><Table scrollRef={scrollRef} onScroll={saveScroll}><thead><tr>{orderedColumns.map((column, index) => <ReorderableColumnHeader key={column.key} column={column} index={index} total={orderedColumns.length} onMove={moveColumn} onShift={shiftColumn} />)}</tr><FilterRow tableId={`sales-filter-${viewKey}`} columns={orderedColumns} rows={keyedRows} filters={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} /></thead><tbody>
    {filteredRows.map((row) => { const sale = row.sale; const marker = markers[row.__markerKey]; const rowClass = [row.returnSuggestion || row.trocaSugerida ? 'possible-return' : '', sale.splitPayment ? 'split-payment-row' : '', marker ? 'manually-reconciled' : ''].filter(Boolean).join(' '); return <tr className={rowClass} key={row.__markerKey || `${sale.numero}-${row.status}`}>{orderedColumns.map((column) => <td key={column.key}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr> })}
    {!filteredRows.length && <tr className="empty-row"><td colSpan={orderedColumns.length}>Nenhum registro corresponde aos filtros.</td></tr>}
  </tbody></Table>{editingReview && <ReviewEditor key={editingReview.key} entry={editingReview} staff={staff} onSave={onSaveMarker} onRemove={onRemoveMarker} onClose={() => setEditingReview(null)} />}</>
}

function DiscountAuditTable({ rows, staff = DEFAULT_STAFF }) {
  const [filters, setFilters] = useState({})
  const columns = [
    { key: 'sale', label: 'Nº venda', value: (sale) => sale.numero, render: (sale) => <NumeroDaVenda venda={sale} /> },
    { key: 'date', label: 'Data', value: (sale) => sale.data },
    { key: 'time', label: 'Hora', value: (sale) => sale.hora || '—' },
    { key: 'operator', label: 'Vendedor Trier', value: (sale) => staffNameForRow(sale, 'Trier', staff) },
    { key: 'method', label: 'Forma', value: (sale) => sale.forma || '—' },
    { key: 'channel', label: 'Delivery/Balcão', value: (sale) => sale.tele === 'Sim' ? 'Delivery' : 'Balcão' },
    { key: 'gross', label: 'Valor bruto', value: (sale) => formatMoney(sale.valorBruto) },
    { key: 'discountPercent', label: 'Desconto %', value: (sale) => `${Number(sale.descontoPercentual || 0).toFixed(2).replace('.', ',')}%`, render: (sale) => <strong className="discount-high-percent">{Number(sale.descontoPercentual || 0).toFixed(2).replace('.', ',')}%</strong> },
    { key: 'discountValue', label: 'Desconto R$', value: (sale) => formatMoney(sale.descontoValor), render: (sale) => <strong className="discount-high-value">{formatMoney(sale.descontoValor)}</strong> },
    { key: 'liquid', label: 'Valor líquido', value: (sale) => formatMoney(sale.valorLiquido) },
    { key: 'total', label: 'Total líquido', value: (sale) => formatMoney(sale.valor) },
  ]
  const { orderedColumns, moveColumn, shiftColumn } = useReorderableColumns(columns, 'drogaria-center:trier:discount-column-order:v1')
  const filteredRows = columnFilter(rows, columns, filters)
  if (!rows.length) return <EmptyTable />
  return <><div className="table-meta"><div className="filter-result">Exibindo {filteredRows.length} de {rows.length} venda(s) com desconto alto. <b>Soma exibida: {formatMoney(filteredRows.reduce((sum, sale) => sum + Number(sale.valor || 0), 0))}</b></div><div className="column-order-hint no-print">⠿ Arraste uma coluna ou use as setas para reorganizar</div></div><Table><thead><tr>{orderedColumns.map((column, index) => <ReorderableColumnHeader key={column.key} column={column} index={index} total={orderedColumns.length} onMove={moveColumn} onShift={shiftColumn} />)}</tr><FilterRow tableId="discount-filter" columns={orderedColumns} rows={rows} filters={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} /></thead><tbody>
    {filteredRows.map((sale) => <tr className="discount-high-row" key={`${sale.numero}-${sale.data}-${sale.hora}`}>{orderedColumns.map((column) => <td key={column.key}>{column.render ? column.render(sale) : column.value(sale)}</td>)}</tr>)}
    {!filteredRows.length && <tr className="empty-row"><td colSpan={orderedColumns.length}>Nenhum registro corresponde aos filtros.</td></tr>}
  </tbody></Table></>
}

function NoSaleTable({ rows, markers = {}, onSaveMarker, onRemoveMarker, onSetMarkers, markerKind, staff = DEFAULT_STAFF, viewKey = 'recebimentos', onRestore }) {
  const { filters, setFilters, reviewFilter, setReviewFilter, selectedStaff, setSelectedStaff, timeStart, setTimeStart, timeEnd, setTimeEnd, scrollRef, saveScroll, activeFilterCount, clearTableFilters } = usePersistentTableUi(viewKey)
  const [editingReview, setEditingReview] = useState(null)
  const columns = [
    { key: 'source', label: 'Origem', value: (row) => receiptSourceLabel(row.fonte, row) },
    { key: 'date', label: 'Data', value: (row) => row.data },
    { key: 'time', label: 'Hora', value: (row) => row.hora || '—' },
    { key: 'operator', label: 'Operador PaggPix', value: (row) => row.fonte === 'PaggPix' ? staffNameForRow(row, 'PaggPix', staff) : '—' },
    { key: 'type', label: 'Tipo/Bandeira', value: (row) => row.tipo || row.bandeira || '—' },
    { key: 'value', label: 'Valor para conciliação', value: (row) => formatMoney(row.valor) },
    ...(rows.some((row) => row.valorCreditado !== undefined) ? [{ key: 'stoneCredit', label: 'Crédito Stone', value: (row) => stoneCreditLabel(row) }] : []),
    ...(rows.some((row) => row.contraparte) ? [{ key: 'counterparty', label: 'Contraparte Stone', value: (row) => row.contraparte || '—' }] : []),
    { key: 'status', label: 'Status', value: (row) => rotuloDoStatus(row), render: (row) => <StatusPill status={row.status} row={row} /> },
    ...(onRestore ? [{ key: 'reconciliationAction', label: 'Ação', filterable: false, value: () => '', render: (row) => <ReconciliationAction row={row} onRestore={onRestore} /> }] : []),
    ...(markerKind ? [{ key: 'analysis', label: 'Análise', filterable: false, value: () => '', render: (row) => <AnalystMarker marker={markers[row.__markerKey]} staff={staff} onOpen={() => setEditingReview({ key: row.__markerKey, marker: markers[row.__markerKey], defaultTime: row.hora })} /> }] : []),
  ]
  const { orderedColumns, moveColumn, shiftColumn } = useReorderableColumns(columns, 'drogaria-center:trier:no-sale-column-order:v1')
  const keyedRows = rowsWithMarkerKeys(rows, markerKind)
  const columnFilteredRows = columnFilter(keyedRows, columns, filters)
  const filteredRows = columnFilteredRows.filter((row) => {
    if (markerKind && reviewFilter !== 'all' && (reviewFilter === 'marked') !== Boolean(markers[row.__markerKey])) return false
    const seller = row.fonte === 'PaggPix' ? staffForRow(row, 'PaggPix', staff) : null
    if (selectedStaff.length && (!seller || !selectedStaff.includes(seller.id))) return false
    return timeIsInRange(row.hora, timeStart, timeEnd)
  })
  if (!rows.length) return <EmptyTable />
  return <>{markerKind && <ReviewToolbar rows={keyedRows} markers={markers} reviewFilter={reviewFilter} onReviewFilter={setReviewFilter} onSetAll={onSetMarkers} staff={staff} selectedStaff={selectedStaff} onSelectedStaff={setSelectedStaff} timeStart={timeStart} timeEnd={timeEnd} onTimeStart={setTimeStart} onTimeEnd={setTimeEnd} />}<div className="table-meta"><div className="filter-result">Exibindo {filteredRows.length} de {rows.length} registro(s). <b>Soma exibida: {formatMoney(filteredRows.reduce((sum, row) => sum + Number(row.valor || 0), 0))}</b>{activeFilterCount > 0 && <span className="active-filter-count">{activeFilterCount} filtro(s) ativo(s)</span>}</div><div className="table-meta-actions no-print">{activeFilterCount > 0 && <button type="button" className="clear-table-filters" onClick={clearTableFilters}>Limpar filtros</button>}<div className="column-order-hint">⠿ Arraste uma coluna ou use as setas para reorganizar</div></div></div><Table scrollRef={scrollRef} onScroll={saveScroll}><thead><tr>{orderedColumns.map((column, index) => <ReorderableColumnHeader key={column.key} column={column} index={index} total={orderedColumns.length} onMove={moveColumn} onShift={shiftColumn} />)}</tr><FilterRow tableId={`no-sale-filter-${viewKey}`} columns={orderedColumns} rows={keyedRows} filters={filters} onChange={(key, value) => setFilters((current) => ({ ...current, [key]: value }))} /></thead><tbody>
    {filteredRows.map((row, index) => { const marker = markers[row.__markerKey]; return <tr className={marker ? 'manually-reconciled' : ''} key={row.__markerKey || `${row.fonte}-${row.data}-${row.hora}-${row.valor}-${index}`}>{orderedColumns.map((column) => <td key={column.key}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr> })}
    {!filteredRows.length && <tr className="empty-row"><td colSpan={orderedColumns.length}>Nenhum registro corresponde aos filtros.</td></tr>}
  </tbody></Table>{editingReview && <ReviewEditor key={editingReview.key} entry={editingReview} staff={staff} onSave={onSaveMarker} onRemove={onRemoveMarker} onClose={() => setEditingReview(null)} />}</>
}

const ISSUE_LABELS = {
  manual: 'Desfeito manualmente',
  'missing-receipt': 'Sem recebimento',
  'missing-sale': 'Sem venda',
  'other-channel': 'PIX de outro canal',
  value: 'Valor divergente',
  channel: 'Canal divergente',
  time: 'Horário distante',
  duplicate: 'Possível duplicidade',
  'split-payment': 'Sugestão: pagamento dividido',
  'possible-return': 'Sugestão: possível devolução',
  swap: 'Sugestão: cartão trocado por Pix',
}

/** Onde cada aba aparece; toda aba precisa estar em um dos grupos. */
const GRUPOS_DE_ABAS = [
  ['Visão geral', ['resumo', 'pendencias']],
  ['Falta resolver', ['sem_recebimento', 'sem_venda', 'divergencia', 'crediario_cartao']],
  ['Já conferidas', ['conciliada', 'manuais', 'arredondamento', 'pagamento_misto', 'devolucao']],
]

/** Os filtros do dia a dia ficam à vista; os demais, em "Mais filtros". */
const FILTROS_PRINCIPAIS = [['all', 'Todas'], ['critical', 'Urgentes'], ['missing-receipt', 'Sem recebimento'], ['missing-sale', 'Sem venda'], ['unreviewed', 'Ainda não vistas']]
const OUTROS_FILTROS = [['reviewed', 'Já analisadas'], ['possible-return', 'Possível devolução'], ['swap', 'Troca por Pix'], ['split-payment', 'Agrupar vendas/recebimentos'], ['value', 'Valor diferente'], ['channel', 'Canal divergente'], ['other-channel', 'PIX de outro canal'], ['time', 'Horário distante']]

function PendingCenter({ cases, history, staff, splitSuggestionMinutes, onSimulateSplitPayments, onOpen }) {
  const [maisFiltros, setMaisFiltros] = useState(false)
  const initial = useRef(estadoInicialDasPendencias(loadPendingUiState(), FILTROS_PRINCIPAIS.map(([chave]) => chave)))
  const [filter, setFilter] = useState(initial.current.filter || 'all')
  const [search, setSearch] = useState(initial.current.search || '')
  const [caseType, setCaseType] = useState(initial.current.caseType || 'all')
  const [channel, setChannel] = useState(initial.current.channel || 'all')
  const [source, setSource] = useState(initial.current.source || 'all')
  const [timeStart, setTimeStart] = useState(initial.current.timeStart || '')
  const [timeEnd, setTimeEnd] = useState(initial.current.timeEnd || '')
  const [splitWindow, setSplitWindow] = useState(initial.current.splitWindow || splitSuggestionMinutes || 15)

  useEffect(() => {
    try { window.localStorage.setItem(PENDING_UI_STORAGE_KEY, JSON.stringify({ filter, search, caseType, channel, source, timeStart, timeEnd, splitWindow })) }
    catch { /* mantém os filtros ativos mesmo se o armazenamento estiver bloqueado */ }
  }, [filter, search, caseType, channel, source, timeStart, timeEnd, splitWindow])

  function simulateSplitPayments() {
    const minutes = Math.min(720, Math.max(1, Math.round(Number(splitWindow) || 15)))
    setSplitWindow(minutes)
    onSimulateSplitPayments(minutes)
    setFilter('split-payment')
  }

  function itemChannel(item) {
    if (item.sale) return item.sale.tele === 'Sim' ? 'delivery' : 'balcao'
    if (item.receipt?.fonte === 'PaggPix') return /^delivery$/i.test(item.receipt.tipo || '') ? 'delivery' : /^balc/i.test(item.receipt.tipo || '') ? 'balcao' : ''
    return ''
  }

  function itemSources(item) {
    if (item.receipt?.fonte) return [item.receipt.fonte.toLocaleLowerCase('pt-BR')]
    if (item.sale?.forma === 'CARTAO') return ['cielo']
    if (item.sale?.forma === 'PIX') return ['paggpix', 'stone', 'cielo']
    return []
  }

  /** Com o painel fechado, o número do botão tem de ser o que aparece: os filtros que não estão à vista são desligados. */
  function escolherFiltro(chave) {
    setFilter(chave)
    if (maisFiltros) return
    setCaseType(SEM_FILTROS_ESCONDIDOS.caseType); setChannel(SEM_FILTROS_ESCONDIDOS.channel); setSource(SEM_FILTROS_ESCONDIDOS.source)
    setTimeStart(SEM_FILTROS_ESCONDIDOS.timeStart); setTimeEnd(SEM_FILTROS_ESCONDIDOS.timeEnd)
  }

  function clearFilters() {
    setFilter('all'); setSearch(''); setCaseType('all'); setChannel('all'); setSource('all'); setTimeStart(''); setTimeEnd('')
  }

  const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR')
  const visibleCases = cases.filter((item) => {
    if (filter === 'critical' && item.priority !== 1) return false
    if (filter === 'reviewed' && !item.reviewed) return false
    if (filter === 'unreviewed' && item.reviewed) return false
    if (!['all', 'critical', 'reviewed', 'unreviewed'].includes(filter) && !item.issues.includes(filter)) return false
    if (caseType !== 'all' && item.kind !== caseType) return false
    if (channel !== 'all' && itemChannel(item) !== channel) return false
    if (source !== 'all' && !itemSources(item).includes(source)) return false
    if (!timeIsInRange(item.sale?.hora || item.receipt?.hora, timeStart, timeEnd)) return false
    if (!normalizedSearch) return true
    const searchable = [item.title, item.sale?.numero, item.sale?.data, item.sale?.hora, item.sale?.valor, item.sale?.operador, item.sale ? staffNameForRow(item.sale, 'Trier', staff) : '', item.receipt?.data, item.receipt?.hora, item.receipt?.valor, item.receipt?.fonte, item.receipt?.tipo, item.receipt?.bandeira].join(' ').toLocaleLowerCase('pt-BR')
    return searchable.includes(normalizedSearch)
  })
  const analysisValue = cases.reduce((sum, item) => sum + item.value, 0)
  const criticalValue = cases.filter((item) => item.priority === 1).reduce((sum, item) => sum + item.value, 0)
  const quantos = (chave) => cases.filter((item) => chave === 'all' || (chave === 'critical' ? item.priority === 1 : chave === 'reviewed' ? item.reviewed : chave === 'unreviewed' ? !item.reviewed : item.issues.includes(chave))).length
  const escondidos = [!FILTROS_PRINCIPAIS.some(([chave]) => chave === filter), caseType !== 'all', channel !== 'all', source !== 'all', Boolean(timeStart || timeEnd)].filter(Boolean).length
  const filtrando = filter !== 'all' || Boolean(search.trim()) || escondidos > 0
  const botaoDeFiltro = ([chave, rotulo]) => <button type="button" key={chave} className={filter === chave ? 'active' : ''} title={chave === 'critical' ? `Somam ${formatMoney(criticalValue)}` : undefined} onClick={() => (chave === 'split-payment' ? simulateSplitPayments() : escolherFiltro(chave))}>{rotulo}{chave !== 'split-payment' && <i>{quantos(chave)}</i>}</button>
  const splitSuggestionFor = (item) => item.row?.splitPaymentSuggestion || item.row?.splitSalesSuggestion || item.row?.sugestaoOutroCanal || item.sale?.splitPayment
  const splitSuggestionText = (item) => item.sale?.splitPayment
    ? `Trier informa ${paymentBreakdownLabel(item.sale)}`
    : item.row?.splitSalesSuggestion
    ? `2 vendas somam ${formatMoney(item.row.splitSalesSuggestion.total)} · recebimento ${formatMoney(item.receipt?.valor)} · intervalo ${item.row.splitSalesSuggestion.salesDistanceMinutes}min`
    : item.row?.splitPaymentSuggestion
    ? `2 recebimentos somam ${formatMoney(item.row.splitPaymentSuggestion.total)} · diferença ${formatMoney(item.row.splitPaymentSuggestion.diff)}`
    : textoSugestaoOutroCanal(item.row.sugestaoOutroCanal)

  return <section className="pending-center">
    <div className="pc-topo"><div><h3>Central de pendências</h3><p><b>{cases.length}</b> pendência(s) · <b>{formatMoney(analysisValue)}</b> em análise. Clique em uma para comparar e decidir.</p></div></div>
    <div className="pc-filtros no-print">
      <label className="pending-search"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar venda, valor, horário, vendedor ou origem" /></label>
      <div className="pending-filter-list">{FILTROS_PRINCIPAIS.map(botaoDeFiltro)}<button type="button" className="pc-mais" aria-expanded={maisFiltros} onClick={() => setMaisFiltros((aberto) => !aberto)}>{maisFiltros ? 'Menos filtros ▴' : 'Mais filtros ▾'}{escondidos > 0 && <i>{escondidos}</i>}</button></div>
    </div>
    {maisFiltros && <div className="pc-painel no-print">
      <div className="pending-filter-list">{OUTROS_FILTROS.filter(([chave]) => chave === 'split-payment' || chave === filter || quantos(chave) > 0).map(botaoDeFiltro)}</div>
      <div className="pending-advanced-filters"><label>Mostrar<select value={caseType} onChange={(event) => setCaseType(event.target.value)}><option value="all">Vendas e recebimentos</option><option value="sale">Somente vendas</option><option value="receipt">Somente recebimentos</option></select></label><label>Canal<select value={channel} onChange={(event) => setChannel(event.target.value)}><option value="all">Balcão e Delivery</option><option value="balcao">Somente Balcão</option><option value="delivery">Somente Delivery</option></select></label><label>Origem<select value={source} onChange={(event) => setSource(event.target.value)}><option value="all">PaggPix, Stone e Cielo</option><option value="paggpix">Somente PaggPix</option><option value="stone">Somente Stone</option><option value="cielo">Somente Cielo</option></select></label><label>Horário inicial<input type="time" value={timeStart} onChange={(event) => setTimeStart(event.target.value)} /></label><label>Horário final<input type="time" value={timeEnd} onChange={(event) => setTimeEnd(event.target.value)} /></label><label>Juntar pagamentos em até (min)<input type="number" min="1" max="720" step="1" value={splitWindow} onChange={(event) => setSplitWindow(event.target.value)} /></label><button type="button" className="pending-simulate" onClick={simulateSplitPayments}>Simular agrupamentos 1↔2</button></div>
      <p className="pending-simulation-note">A simulação considera vendas e recebimentos dentro de {splitSuggestionMinutes} minuto(s). Ela apenas sugere combinações; a conciliação só acontece depois da sua confirmação.</p>
    </div>}
    {filtrando && <div className="pending-filter-result">Exibindo <b>{visibleCases.length}</b> de {cases.length} pendência(s) · Soma exibida: <b>{formatMoney(visibleCases.reduce((sum, item) => sum + Number(item.value || 0), 0))}</b> <button type="button" className="pc-limpar no-print" onClick={clearFilters}>Limpar filtros</button></div>}
    <div className="pending-center-layout"><div className="pending-case-list">{visibleCases.map((item) => <article className={`pending-case priority-${item.priority}${item.reviewed ? ' reviewed' : ''}${splitSuggestionFor(item) ? ' split-suggestion' : ''}`} key={item.id} onClick={() => onOpen(item)}><span className="pending-priority">{item.reviewed ? '✓ Visto' : splitSuggestionFor(item) ? 'Sugestão' : item.priority === 1 ? 'Alta' : item.priority === 2 ? 'Média' : 'Revisar'}</span><div className="pending-case-main"><strong>{item.title}</strong><div className="pending-case-titulo"><button type="button">{item.sale ? `Venda ${item.sale.numero}` : `${item.receipt.fonte} · recebimento`}</button>{item.sale && <CopiarNumero numero={String(item.sale.numero).split('#')[0]} />}</div><small>{item.sale ? `${item.sale.data} · ${item.sale.hora || 'sem horário'} · ${staffNameForRow(item.sale, 'Trier', staff)}` : `${item.receipt.data} · ${item.receipt.hora || 'sem horário'} · ${item.receipt.tipo || item.receipt.bandeira || 'tipo não informado'}`}</small>{splitSuggestionFor(item) && <small className="pending-split-note">{splitSuggestionText(item)}</small>}{item.reviewNote && <small className="pending-review-note">✓ {item.reviewNote}</small>}<span className="pending-tags"><i>{item.sale ? (item.sale.tele === 'Sim' ? 'Delivery' : 'Balcão') : item.receipt?.fonte || 'Recebimento'}</i>{item.issues.map((issue) => <i key={issue}>{ISSUE_LABELS[issue]}</i>)}</span></div><div className="pending-case-value"><strong>{formatMoney(item.value)}</strong>{item.receipt && item.sale && <small>Receb.: {formatMoney(item.receipt.valor)}</small>}<span>Investigar →</span></div></article>)}{!visibleCases.length && <div className="pending-empty"><span>✓</span><b>Nenhuma ocorrência corresponde a esses filtros.</b></div>}</div>
      <aside className="change-history"><div><span className="section-kicker">Rastreabilidade</span><h4>Histórico de alterações</h4><p>As decisões ficam salvas junto com a conciliação.</p></div><div className="history-list">{history.slice(0, 12).map((entry) => <article key={entry.id}><span className={`history-dot ${entry.type}`} /><div><b>{historyTypeLabel(entry.type)}</b><small>{entry.saleNumber ? `Venda ${entry.saleNumber} · ` : ''}{entry.description}</small><time>{new Date(entry.timestamp).toLocaleString('pt-BR')}</time></div></article>)}{!history.length && <div className="history-empty">As próximas conciliações, desfazimentos e observações aparecerão aqui.</div>}</div></aside>
    </div>
  </section>
}

function InvestigationModal({ entry, files, results, noSale, manualReceipts, toleranceHours, history, staff, onClose, onMatch, onUnconcile, onRestore, onConfirmReturn, onAddNote, onConfirmSwap, onRejectSwap }) {
  const [note, setNote] = useState('')
  const [selectedReceiptKeys, setSelectedReceiptKeys] = useState(() => {
    const currentReceipts = entry.row?.recebimentos?.length ? entry.row.recebimentos : entry.row?.recebimento ? [entry.row.recebimento] : []
    const suggestedReceipts = entry.row?.splitPaymentSuggestion?.receipts ?? (entry.row?.sugestaoOutroCanal ? [entry.row.sugestaoOutroCanal.receipt] : [])
    return [...new Set([...currentReceipts, ...suggestedReceipts].map(reconciliationReceiptKey))]
  })
  const [selectedSaleKeys, setSelectedSaleKeys] = useState(() => (entry.row?.splitSalesSuggestion?.sales ?? []).map(reconciliationSaleKey))
  const [receiptSearch, setReceiptSearch] = useState('')
  const [saleSearch, setSaleSearch] = useState('')
  const [manualDrafts, setManualDrafts] = useState([])
  const sale = entry.sale
  const receipt = entry.receipt
  const suggestedReceiptKeys = new Set((entry.row?.splitPaymentSuggestion?.receipts ?? (entry.row?.sugestaoOutroCanal ? [entry.row.sugestaoOutroCanal.receipt] : [])).map(reconciliationReceiptKey))
  const suggestedSaleKeys = new Set((entry.row?.splitSalesSuggestion?.sales ?? []).map(reconciliationSaleKey))
  const [manualPayment, setManualPayment] = useState(() => ({ tipo: 'Dinheiro', valor: '', data: sale?.data || '', hora: sale?.hora || '', descricao: '' }))

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' || event.key === 'Esc') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  const availableReceiptKeys = new Set(noSale.map(reconciliationReceiptKey))
  const currentReceiptKey = receipt ? reconciliationReceiptKey(receipt) : ''
  const currentReceiptKeys = new Set((entry.row?.recebimentos?.length ? entry.row.recebimentos : receipt ? [receipt] : []).map(reconciliationReceiptKey))
  // Na investigação manual, mostre todas as formas de recebimento da mesma
  // data. A forma registrada na Trier pode estar errada (por exemplo, CARTAO
  // quando o cliente dividiu entre PaggPix e dinheiro), portanto ela gera um
  // aviso, mas não deve impedir o analista de selecionar o recebimento real.
  const rawReceipts = receiptsForManualReview(files, sale)
  const storedManualReceipts = sale ? Object.values(manualReceipts ?? {}).filter((item) => item.saleKey === reconciliationSaleKey(sale)) : []
  const receiptCandidates = sale ? [...rawReceipts.map((item) => {
      const candidate = item
      const valueDifference = Math.abs(Number(candidate.valor || 0) - Number(sale.valor || 0))
      const timeDifference = timeDistanceSeconds(candidate.hora, sale.hora)
      const key = reconciliationReceiptKey(candidate)
      return { receipt: candidate, key, valueDifference, timeDifference, formCompatible: candidate.forma === sale.forma, available: availableReceiptKeys.has(key) || currentReceiptKeys.has(key), current: currentReceiptKeys.has(key) }
    })
    .sort((first, second) => Number(second.current) - Number(first.current) || Number(suggestedReceiptKeys.has(second.key)) - Number(suggestedReceiptKeys.has(first.key)) || Number(second.available) - Number(first.available) || first.timeDifference - second.timeDifference || first.valueDifference - second.valueDifference), ...[...storedManualReceipts, ...manualDrafts].map((candidate) => ({
      receipt: candidate,
      key: reconciliationReceiptKey(candidate),
      valueDifference: Math.abs(Number(candidate.valor || 0) - Number(sale.valor || 0)),
      timeDifference: timeDistanceSeconds(candidate.hora, sale.hora),
      formCompatible: true,
      available: true,
      current: false,
      manual: true,
    }))] : []
  const saleCandidates = receipt ? results
    .filter((item) => item.status === 'SEM_RECEBIMENTO' && item.sale && normalizedDateKey(item.sale.data) === normalizedDateKey(receipt.data))
    .map((item) => {
      const receiptForm = receipt.forma === 'PIX' || receipt.fonte === 'PaggPix' || receipt.fonte === 'Stone' || (receipt.fonte === 'Cielo' && isCieloPixReceipt(receipt)) ? 'PIX' : 'CARTAO'
      const saleForms = new Set([item.sale.forma, ...(item.sale.paymentBreakdown ?? []).map((payment) => payment.forma)])
      return { key: reconciliationSaleKey(item.sale), row: item, receiptForm, formCompatible: saleForms.has(receiptForm), valueDifference: Math.abs(Number(item.sale.valor || 0) - Number(receipt.valor || 0)), timeDifference: timeDistanceSeconds(item.sale.hora, receipt.hora) }
    })
    .sort((first, second) => Number(suggestedSaleKeys.has(second.key)) - Number(suggestedSaleKeys.has(first.key)) || Number(second.formCompatible) - Number(first.formCompatible) || first.timeDifference - second.timeDifference || first.valueDifference - second.valueDifference) : []
  const saleKey = sale ? reconciliationSaleKey(sale) : entry.row?.manualUnmatchSaleKey || ''
  const receiptKey = receipt ? reconciliationReceiptKey(receipt) : ''
  const relatedHistory = history.filter((item) => (saleKey && item.saleKey === saleKey) || (receiptKey && item.receiptKey === receiptKey)).slice(0, 8)
  const selectedReceipts = receiptCandidates.filter((candidate) => selectedReceiptKeys.includes(candidate.key)).map((candidate) => candidate.receipt)
  const normalizedReceiptSearch = receiptSearch.trim().toLocaleLowerCase('pt-BR')
  const visibleReceiptCandidates = receiptCandidates.filter((candidate) => {
    if (!normalizedReceiptSearch) return true
    const item = candidate.receipt
    return [item.fonte, item.forma, item.tipo, item.bandeira, item.data, item.hora, item.valor, formatMoney(item.valor), item.operadorOriginal, item.raw]
      .join(' ')
      .toLocaleLowerCase('pt-BR')
      .includes(normalizedReceiptSearch)
  })
  const normalizedSaleSearch = saleSearch.trim().toLocaleLowerCase('pt-BR')
  const visibleSaleCandidates = saleCandidates.filter((candidate) => {
    if (!normalizedSaleSearch) return true
    const item = candidate.row.sale
    return [item.numero, item.data, item.hora, item.forma, item.valor, formatMoney(item.valor), item.operador, staffNameForRow(item, 'Trier', staff)]
      .join(' ')
      .toLocaleLowerCase('pt-BR')
      .includes(normalizedSaleSearch)
  }).slice(0, 80)
  const selectedTotal = selectedReceipts.reduce((sum, item) => sum + Number(item.valor || 0), 0)
  const internalPaymentTotal = sale?.splitPayment ? (sale.paymentBreakdown ?? []).filter((payment) => !['PIX', 'CARTAO'].includes(payment.forma)).reduce((sum, payment) => sum + Number(payment.valor || 0), 0) : 0
  const selectedAccountedTotal = selectedTotal + internalPaymentTotal
  const selectedDifference = sale ? +(Number(sale.valor || 0) - selectedAccountedTotal).toFixed(2) : 0
  const selectedSales = saleCandidates.filter((candidate) => selectedSaleKeys.includes(candidate.key)).map((candidate) => candidate.row.sale)
  const selectedSalesTotal = selectedSales.reduce((sum, item) => sum + Number(item.valor || 0), 0)
  const selectedSalesDifference = receipt ? +(selectedSalesTotal - Number(receipt.valor || 0)).toFixed(2) : 0

  function toggleReceipt(candidate) {
    if (candidate.current) return
    setSelectedReceiptKeys((current) => current.includes(candidate.key) ? current.filter((key) => key !== candidate.key) : [...current, candidate.key])
  }

  function toggleSale(candidate) {
    setSelectedSaleKeys((current) => current.includes(candidate.key) ? current.filter((key) => key !== candidate.key) : [...current, candidate.key])
  }

  function receiptMethod(item) {
    if (item.tipo) return item.bandeira && item.bandeira !== item.tipo ? `${item.tipo} · ${item.bandeira}` : item.tipo
    if (/D[ÉE]BITO/i.test(item.raw || '')) return `Débito${item.bandeira ? ` · ${item.bandeira}` : ''}`
    if (/CR[ÉE]DITO/i.test(item.raw || '')) return `Crédito${item.bandeira ? ` · ${item.bandeira}` : ''}`
    return item.bandeira || 'Recebimento'
  }

  function addManualPayment() {
    const value = Number(String(manualPayment.valor).replace(/\./g, '').replace(',', '.'))
    if (!sale || !Number.isFinite(value) || value <= 0 || !manualPayment.data) return
    const createdAt = new Date().toISOString()
    const draft = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      saleKey,
      fonte: 'Manual',
      status: 'MANUAL',
      tipo: manualPayment.tipo,
      valor: +value.toFixed(2),
      data: manualPayment.data,
      hora: manualPayment.hora,
      raw: `Pagamento informado manualmente | ${manualPayment.tipo} | ${manualPayment.descricao || 'sem observação'} | ${createdAt}`,
      createdAt,
    }
    const key = reconciliationReceiptKey(draft)
    setManualDrafts((current) => [...current, draft])
    setSelectedReceiptKeys((current) => [...current, key])
    setManualPayment((current) => ({ ...current, valor: '', descricao: '' }))
  }

  return <div className="investigation-backdrop no-print" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section className="investigation-modal" role="dialog" aria-modal="true" aria-labelledby="investigation-title">
      <header><div><span className="section-kicker">Investigação lado a lado</span><h3 id="investigation-title">{entry.title}</h3><p>{sale ? 'Compare valor, horário, canal e operador. Você pode somar vários recebimentos para uma única venda.' : 'Selecione uma ou mais vendas para conferir o total com este recebimento.'}</p></div><div className="investigation-close"><small>Esc para sair</small><button type="button" onClick={onClose} aria-label="Fechar investigação">×</button></div></header>
      <div className="investigation-columns">
        <article className="investigation-primary"><span>{sale ? 'Venda Trier' : 'Recebimento sem venda'}</span>{sale ? <><h4>Venda <NumeroDaVenda venda={sale} /></h4><dl><div><dt>Valor</dt><dd>{formatMoney(sale.valor)}</dd></div><div><dt>Data e hora</dt><dd>{sale.data} · {sale.hora || '—'}</dd></div><div><dt>Forma</dt><dd>{sale.forma}</dd></div><div><dt>Canal Trier</dt><dd>{sale.tele === 'Sim' ? 'Delivery' : 'Balcão'}</dd></div><div><dt>Vendedor</dt><dd>{staffNameForRow(sale, 'Trier', staff)}</dd></div></dl></> : <><h4>{receipt.fonte}</h4><dl><div><dt>Valor</dt><dd>{formatMoney(receipt.valor)}</dd></div><div><dt>Data e hora</dt><dd>{receipt.data} · {receipt.hora || '—'}</dd></div><div><dt>Forma</dt><dd>{receipt.tipo || receipt.bandeira || '—'}</dd></div></dl></>}{entry.issues.length > 0 && <div className="investigation-alerts">{entry.issues.map((issue) => <span key={issue}>{ISSUE_LABELS[issue]}</span>)}</div>}{entry.row?.manualUnmatch && <button type="button" className="investigation-restore" onClick={() => onRestore(entry.row)}>↶ Restaurar conciliação automática</button>}{sale && entry.row?.recebimento && !entry.row?.manualUnmatch && <button type="button" className="investigation-unmatch" onClick={() => onUnconcile(entry.row)}>↶ Desconciliar este vínculo</button>}</article>
        <div className="candidate-panel">
          <div className="candidate-heading"><div><span>{sale ? 'Possíveis recebimentos' : 'Possíveis vendas'}</span><b>{sale ? `${visibleReceiptCandidates.length} de ${receiptCandidates.length}` : `${visibleSaleCandidates.length} de ${saleCandidates.length}`} opção(ões) da mesma data</b></div><small>{sale ? 'Marque dois ou mais recebimentos quando o cliente dividiu o pagamento' : 'Marque duas ou mais vendas quando um recebimento pagou várias compras'}</small></div>
          <div className="group-match-guide"><strong>{sale ? '1 venda + vários recebimentos' : 'Várias vendas + 1 recebimento'}</strong><span>{sale ? 'Selecione, por exemplo, crédito e débito. O total será somado antes da confirmação.' : 'Selecione, por exemplo, duas vendas. O total delas será comparado com este recebimento.'}</span></div>
          {sale && entry.row?.trocaSugerida && <div className="split-payment-suggestion"><b>⇄ Cartão trocado por Pix?</b><span>A venda está como cartão, sem recebimento, e há um Pix na Cielo de {formatMoney(entry.row.trocaSugerida.receipt.valor)} às {entry.row.trocaSugerida.receipt.hora}. Confirme só se o cliente realmente pagou no Pix da maquininha.</span><button type="button" onClick={() => onConfirmSwap(entry.row)}>✓ Confirmar troca</button><button type="button" onClick={() => onRejectSwap(entry.row)}>Não foi troca</button></div>}
          {sale && entry.row?.returnSuggestion && <div className="split-payment-suggestion return-investigation-suggestion"><b>↩ Verifique uma possível devolução</b><span>A devolução {entry.row.returnSuggestion.closest.numero}, de {formatMoney(Math.abs(entry.row.returnSuggestion.closest.valor))}, foi lançada no mesmo dia pelo mesmo colaborador. O sistema apenas sugere: confirme no relatório antes de conciliar.</span><button type="button" onClick={() => onConfirmReturn(entry.row)}>✓ Conciliar esta devolução</button></div>}
          {sale?.splitPayment && <div className="split-payment-suggestion detected-split-payment"><b>Pagamento misto informado pela Trier</b><span>{paymentBreakdownLabel(sale)}. O sistema procura somente as parcelas eletrônicas; dinheiro, crediário ou cheque já ficam contabilizados pela própria venda.</span></div>}
          {sale && entry.row?.splitPaymentSuggestion && <div className="split-payment-suggestion"><b>Possível pagamento dividido</b><span>Dois recebimentos próximos somam {formatMoney(entry.row.splitPaymentSuggestion.total)}, com diferença de {formatMoney(entry.row.splitPaymentSuggestion.diff)}. Eles foram pré-selecionados apenas como sugestão; confirme somente após revisar.</span></div>}
          {sale && entry.row?.sugestaoOutroCanal && !entry.row?.splitPaymentSuggestion && <div className="split-payment-suggestion"><b>Possível PIX de outro canal ou vendedor</b><span>{textoSugestaoOutroCanal(entry.row.sugestaoOutroCanal)}. O sistema não concilia esse tipo de par sozinho. O recebimento foi pré-selecionado apenas como sugestão; confirme somente após revisar.</span></div>}
          {!sale && entry.row?.splitSalesSuggestion && <div className="split-payment-suggestion"><b>Possível pagamento de duas vendas</b><span>As vendas {entry.row.splitSalesSuggestion.sales.map((item) => item.numero).join(' + ')} somam {formatMoney(entry.row.splitSalesSuggestion.total)} para este recebimento de {formatMoney(receipt.valor)}. Diferença de {formatMoney(entry.row.splitSalesSuggestion.diff)} e intervalo de {entry.row.splitSalesSuggestion.salesDistanceMinutes} minutos entre as vendas. Elas foram pré-selecionadas apenas como sugestão; confirme somente após revisar.</span></div>}
          {sale ? <label className="candidate-search"><span>Buscar recebimento</span><input value={receiptSearch} onChange={(event) => setReceiptSearch(event.target.value)} placeholder="Digite valor, horário, PaggPix, Stone, Cielo, PIX ou cartão" /></label> : <label className="candidate-search"><span>Buscar venda</span><input value={saleSearch} onChange={(event) => setSaleSearch(event.target.value)} placeholder="Digite número da venda, valor, horário ou colaborador" /></label>}
          <div className="candidate-list">
            {sale && visibleReceiptCandidates.map((candidate) => <article className={`${candidate.current ? 'current' : !candidate.available ? 'unavailable' : ''}${selectedReceiptKeys.includes(candidate.key) ? ' selected' : ''}`} key={candidate.key}><div><b>{receiptSourceLabel(candidate.receipt.fonte, candidate.receipt)} · {receiptMethod(candidate.receipt)}</b><small>{candidate.receipt.data} · {candidate.receipt.hora || 'sem horário no extrato'}</small>{candidate.receipt.fonte === 'Stone' ? <><span>Contraparte: {candidate.receipt.contraparte}</span><span>Crédito no banco: {stoneCreditLabel(candidate.receipt)} · valor para conciliação: {formatMoney(candidate.receipt.valor)}</span></> : <span>Diferença de horário: {formatDuration(candidate.timeDifference)}</span>}{!candidate.formCompatible && <span className="candidate-form-warning">Forma diferente da Trier ({sale.forma} × {candidate.receipt.forma}) — seleção manual permitida</span>}{!candidate.available && !candidate.current && <span className="candidate-reassign-warning">Usado em outra venda — pode ser reatribuído manualmente</span>}</div><div className="candidate-price"><strong>{formatMoney(candidate.receipt.valor)}</strong><small>Dif. individual: {formatMoney(candidate.valueDifference)}</small>{candidate.current ? <em>✓ Vínculo atual incluído</em> : <button type="button" className={selectedReceiptKeys.includes(candidate.key) ? 'selected' : ''} onClick={() => toggleReceipt(candidate)}>{selectedReceiptKeys.includes(candidate.key) ? '✓ Selecionado' : candidate.available ? '+ Selecionar' : '↔ Reatribuir'}</button>}</div></article>)}
            {!sale && visibleSaleCandidates.map((candidate) => <article className={selectedSaleKeys.includes(candidate.key) ? 'selected' : ''} key={candidate.key}><div><b>Venda <NumeroDaVenda venda={candidate.row.sale} /></b><small>{candidate.row.sale.data} · {candidate.row.sale.hora || '—'} · {staffNameForRow(candidate.row.sale, 'Trier', staff)}</small><span>{candidate.row.sale.tele === 'Sim' ? 'Delivery' : 'Balcão'} · diferença de horário: {formatDuration(candidate.timeDifference)}</span>{!candidate.formCompatible && <span className="candidate-form-warning">Forma diferente ({candidate.row.sale.forma} × {candidate.receiptForm}) — seleção manual permitida</span>}</div><div className="candidate-price"><strong>{formatMoney(candidate.row.sale.valor)}</strong><button type="button" className={selectedSaleKeys.includes(candidate.key) ? 'selected' : ''} onClick={() => toggleSale(candidate)}>{selectedSaleKeys.includes(candidate.key) ? '✓ Selecionada' : '+ Selecionar'}</button></div></article>)}
            {!(sale ? visibleReceiptCandidates.length : visibleSaleCandidates.length) && <div className="candidate-empty">Nenhuma opção corresponde à busca nesta data. Limpe o campo ou tente buscar apenas pelo valor.</div>}
          </div>
          {sale ? <><div className="selected-receipts-summary"><div><small>Recebimentos selecionados</small><strong>{selectedReceipts.length} recebimento(s) · {formatMoney(selectedTotal)}</strong>{internalPaymentTotal > 0 && <em>+ {formatMoney(internalPaymentTotal)} já informado pela Trier em dinheiro/forma não eletrônica · total considerado {formatMoney(selectedAccountedTotal)}</em>}<span className={Math.abs(selectedDifference) < .005 ? 'exact' : ''}>Diferença para a venda: {formatMoney(selectedDifference)}</span></div><button type="button" disabled={!selectedReceipts.length} onClick={() => onMatch(sale, selectedReceipts)}>{selectedReceipts.length > 1 ? `Conciliar 1 venda + ${selectedReceipts.length} recebimentos` : 'Conciliar recebimento selecionado'}</button></div><details className="manual-payment"><summary>+ Acrescentar outra forma de pagamento</summary><div className="manual-payment-grid"><label>Forma<select value={manualPayment.tipo} onChange={(event) => setManualPayment((current) => ({ ...current, tipo: event.target.value }))}><option>Dinheiro</option><option>PIX</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Outro pagamento</option></select></label><label>Valor<input inputMode="decimal" value={manualPayment.valor} onChange={(event) => setManualPayment((current) => ({ ...current, valor: event.target.value }))} placeholder="0,00" /></label><label>Data<input value={manualPayment.data} onChange={(event) => setManualPayment((current) => ({ ...current, data: event.target.value }))} placeholder="dd/mm/aaaa" /></label><label>Hora<input type="time" value={manualPayment.hora} onChange={(event) => setManualPayment((current) => ({ ...current, hora: event.target.value }))} /></label><label className="manual-payment-description">Descrição opcional<input value={manualPayment.descricao} onChange={(event) => setManualPayment((current) => ({ ...current, descricao: event.target.value }))} placeholder="Ex.: cliente completou em dinheiro" /></label><button type="button" disabled={!manualPayment.valor || !manualPayment.data} onClick={addManualPayment}>Adicionar à seleção</button></div></details></> : <div className="selected-receipts-summary selected-sales-summary"><div><small>Vendas selecionadas</small><strong>{selectedSales.length} venda(s) · {formatMoney(selectedSalesTotal)}</strong><span className={Math.abs(selectedSalesDifference) < .005 ? 'exact' : ''}>Diferença para o recebimento: {formatMoney(selectedSalesDifference)}</span></div><button type="button" disabled={!selectedSales.length} onClick={() => onMatch(selectedSales, [receipt])}>{selectedSales.length > 1 ? `Conciliar ${selectedSales.length} vendas + 1 recebimento` : 'Conciliar venda selecionada'}</button></div>}
          <p className="candidate-tolerance">Tolerância automática: {toleranceHours}h. Na investigação, todos os recebimentos da mesma data continuam disponíveis, mesmo com outra forma ou valor, e só são usados após sua confirmação manual.</p>
        </div>
      </div>
      <div className="investigation-footer"><div className="investigation-note"><label>Observação da análise<textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: pagamento localizado em horário diferente; confirmado com o operador." /></label><button type="button" disabled={!note.trim()} onClick={() => { onAddNote(entry, note.trim()); setNote('') }}>Salvar observação</button></div><aside><b>Histórico deste registro</b>{relatedHistory.map((item) => <p key={item.id}><span>{historyTypeLabel(item.type)}</span><small>{item.description} · {new Date(item.timestamp).toLocaleString('pt-BR')}</small></p>)}{!relatedHistory.length && <small>Nenhuma alteração registrada ainda.</small>}</aside></div>
    </section>
  </div>
}

function Table({ children, scrollRef, onScroll }) { return <div className="table-frame"><div className="table-scroll" ref={scrollRef} onScroll={onScroll}><table>{children}</table></div></div> }
function EmptyTable() { return <div className="table-frame p-7 text-center text-sm text-muted">Nada nessa categoria.</div> }

function ClosingCreditSummary({ groups }) {
  if (!groups.length) return null
  return <div className="closing-credit-groups">{groups.map((group, index) => <article key={`${group.data}-${group.valor}-${index}`} className={group.conciliado ? 'matched' : 'pending'}><div><span>{group.conciliado ? '✓ Conciliado pelo fechamento' : '! Valor ainda não localizado'}</span><strong>Contas recebidas crediário (Cartão)</strong><small>Fechamento de {group.data}</small></div><dl><div><dt>Informado</dt><dd>{formatMoney(group.valor)}</dd></div><div><dt>Encontrado na Cielo</dt><dd>{formatMoney(group.totalEncontrado)}</dd></div><div><dt>Recebimentos</dt><dd>{group.quantidadeRecebimentos}</dd></div><div><dt>Diferença</dt><dd>{formatMoney(group.diff)}</dd></div></dl></article>)}</div>
}

function markerExportFields(marker, staff, applicable = true) {
  return {
    'Revisão do analista': applicable ? (marker ? 'Revisado' : 'Pendente') : '',
    'Data da revisão': marker?.markedAt ? new Date(marker.markedAt).toLocaleString('pt-BR') : '',
    'Colaboradores envolvidos': (marker?.staffIds ?? []).map((id) => staff.find((person) => person.id === id)?.name).filter(Boolean).join(', '),
    'Horário localizado': marker?.resolvedTime || '',
    'Observação da revisão': marker?.note || '',
  }
}

function exportRows(output, markers = {}, staff = DEFAULT_STAFF) {
  const sales = rowsWithMarkerKeys(output.results, 'sem_recebimento')
  const receipts = rowsWithMarkerKeys(output.semVenda, 'sem_venda')
  const closingReceipts = output.crediarioCartao ?? []
  return [
    ...sales.map((row) => ({
      'Número da venda': row.sale.numero, Data: row.sale.data, 'Hora da venda': row.sale.hora || '', 'Vendedor Trier': staffNameForRow(row.sale, 'Trier', staff), 'Operador PaggPix': row.recebimento && row.fonte === 'PaggPix' ? staffNameForRow(row.recebimento, 'PaggPix', staff) : '', 'Forma de pagamento': row.sale.forma || '—', 'Pagamento misto': row.sale.splitPayment ? 'Sim' : 'Não', 'Formas informadas na Trier': paymentBreakdownLabel(row.sale) === '—' ? '' : paymentBreakdownLabel(row.sale), 'Recebimentos utilizados': (row.recebimentos ?? []).map((receipt) => `${receiptSourceLabel(receipt.fonte, receipt)} ${formatMoney(receipt.valor)}`).join(' + '), 'Canal Trier': trierChannel(row) === '—' ? '' : trierChannel(row), 'Canal do recebimento': receiptChannel(row) === '—' ? '' : receiptChannel(row), 'Conferência de canal': channelComparison(row) === '—' ? '' : channelComparison(row), 'Valor da venda': row.sale.valor, 'Valor para conciliação': row.recebimento?.valor ?? '', 'Valor creditado Stone': row.recebimento?.valorCreditado ?? '', 'Contraparte Stone': row.recebimento?.contraparte ?? '', Origem: receiptSourceLabel(row.fonte, row.recebimento), 'Hora do recebimento': row.recebimento?.hora || '', 'Diferença de valor': row.diff ?? '', 'Vendas agrupadas': row.groupSales?.map((sale) => sale.numero).join(', ') || '', 'Total das vendas agrupadas': row.groupSalesValue ?? '', 'Total recebido no grupo': row.groupReceivedValue ?? '', Status: rotuloDoStatus(row), 'Sugestão de devolução': row.returnMatch ? `Conciliada com a devolução ${row.returnedSale?.numero || ''}` : row.returnSuggestion ? `Verificar devolução ${row.returnSuggestion.closest.numero} de ${formatMoney(Math.abs(row.returnSuggestion.closest.valor))}; mesmo valor, data e colaborador` : '', 'Motivo da conciliação': row.motivo || '', 'Ação manual': row.returnMatch ? 'Devolução conciliada manualmente' : row.manualMatch ? 'Conciliado manualmente' : row.manualUnmatch ? 'Desconciliado manualmente' : '', ...markerExportFields(markers[row.__markerKey], staff, row.status === 'SEM_RECEBIMENTO'),
    })),
    ...receipts.map((row) => ({
      'Número da venda': '', Data: row.data, 'Hora da venda': '', 'Vendedor Trier': '', 'Operador PaggPix': row.fonte === 'PaggPix' ? staffNameForRow(row, 'PaggPix', staff) : '', 'Forma de pagamento': '', 'Pagamento misto': '', 'Formas informadas na Trier': '', 'Recebimentos utilizados': '', 'Canal Trier': '', 'Canal do recebimento': row.tipo || row.bandeira || '', 'Conferência de canal': '', 'Valor da venda': '', 'Valor para conciliação': row.valor, 'Valor creditado Stone': row.valorCreditado ?? '', 'Contraparte Stone': row.contraparte ?? '', Origem: receiptSourceLabel(row.fonte, row), 'Hora do recebimento': row.hora || '', 'Diferença de valor': '', Status: rotuloDoStatus(row), 'Sugestão de devolução': '', 'Motivo da conciliação': row.motivo || '', 'Ação manual': row.manualUnmatch ? 'Desconciliado manualmente' : '', ...markerExportFields(markers[row.__markerKey], staff),
    })),
    ...closingReceipts.map((row) => ({
      'Número da venda': '', Data: row.data, 'Hora da venda': '', 'Vendedor Trier': '', 'Operador PaggPix': '', 'Forma de pagamento': '', 'Pagamento misto': '', 'Formas informadas na Trier': '', 'Recebimentos utilizados': '', 'Canal Trier': '', 'Canal do recebimento': row.tipo || row.bandeira || '', 'Conferência de canal': '', 'Valor da venda': '', 'Valor para conciliação': row.valor, 'Valor creditado Stone': '', 'Contraparte Stone': '', Origem: 'Cielo / Fechamento de Caixa', 'Hora do recebimento': row.hora || '', 'Diferença de valor': '', Status: rotuloDoStatus(row), 'Sugestão de devolução': '', ...markerExportFields(null, staff, false),
    })),
  ]
}

function downloadCsv(output, markers, staff) {
  const rows = exportRows(output, markers, staff); if (!rows.length) return
  const headers = Object.keys(rows[0]); const content = [headers.join(';'), ...rows.map((row) => headers.map((key) => String(row[key]).replace(/[;\r\n]+/g, ' ')).join(';'))].join('\n')
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'concilia_trier.csv' }); link.click(); URL.revokeObjectURL(url)
}

async function downloadExcel(output, markers, staff) {
  const rows = exportRows(output, markers, staff); if (!rows.length) return
  const { default: ExcelJS } = await import('exceljs')
  const headers = Object.keys(rows[0])
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Conciliação')
  sheet.columns = headers.map((header) => ({ header, key: header, width: Math.max(header.length + 2, 18) }))
  rows.forEach((row) => sheet.addRow(row))
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  const data = await workbook.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: 'concilia_trier.xlsx' })
  link.click()
  URL.revokeObjectURL(url)
}

export default function App() {
  const [files, setFiles] = useState(EMPTY_FILES)
  const [pixSourceType, setPixSourceType] = useState('paggpix')
  const [toleranceValue, setToleranceValue] = useState(0.5)
  const [toleranceHours, setToleranceHours] = useState(2)
  const [splitSuggestionMinutes, setSplitSuggestionMinutes] = useState(15)
  const [output, setOutput] = useState(null)
  const [tab, setTab] = useState(loadResultTab)
  const [resultDate, setResultDate] = useState(loadResultDate)
  const [resultStaffId, setResultStaffId] = useState(loadResultStaff)
  const [error, setError] = useState('')
  const [analystMarkers, setAnalystMarkers] = useState(loadAnalystMarkers)
  const [manualUnmatches, setManualUnmatches] = useState({})
  const [manualMatches, setManualMatches] = useState({})
  const [manualReceipts, setManualReceipts] = useState({})
  const [returnMatches, setReturnMatches] = useState({})
  const [reconciliationHistory, setReconciliationHistory] = useState([])
  const [investigatingCase, setInvestigatingCase] = useState(null)
  const [staff, setStaff] = useState(loadStaffDirectory)
  const [discountMode, setDiscountMode] = useState('percent')
  const [discountPercentThreshold, setDiscountPercentThreshold] = useState(30)
  const [discountValueThreshold, setDiscountValueThreshold] = useState(20)
  const [discountAudit, setDiscountAudit] = useState(null)
  const [historyReady, setHistoryReady] = useState(false)
  const [historySavedAt, setHistorySavedAt] = useState('')
  const [historyMessage, setHistoryMessage] = useState('')
  const [trierApiBusy, setTrierApiBusy] = useState(false)
  const [trierApiProgress, setTrierApiProgress] = useState('')
  const [paggpixApiBusy, setPaggpixApiBusy] = useState(false)
  const [paggpixApiProgress, setPaggpixApiProgress] = useState('')
  const [cieloApiBusy, setCieloApiBusy] = useState(false)
  const [cieloApiProgress, setCieloApiProgress] = useState('')
  const [historySavedBy, setHistorySavedBy] = useState('')
  const [storageMode, setStorageMode] = useState(modoDeArmazenamento())
  const [originals, setOriginals] = useState({})
  const [conflict, setConflict] = useState(null)
  const canRun = files.trier && (files.pagpix || files.cielo)
  // Sincronização com o banco: o que ainda não foi confirmado lá, a fila de gravações e o que veio de outro aparelho.
  const pendenteRef = useRef(false)
  const versaoRef = useRef(0)
  const filaRef = useRef(Promise.resolve())
  const ultimoSalvoRef = useRef(null)
  const restauradoRef = useRef(false)
  const editouEquipeRef = useRef(false)
  const verificandoRef = useRef(false)
  const investigandoRef = useRef(null)
  const buscandoIntegracoesRef = useRef(false)
  const verificarRef = useRef(() => {})
  const [tentarDeNovo, setTentarDeNovo] = useState(0)
  investigandoRef.current = investigatingCase

  useEffect(() => {
    window.localStorage.setItem(ANALYST_MARKERS_STORAGE_KEY, JSON.stringify(analystMarkers))
  }, [analystMarkers])

  useEffect(() => { window.localStorage.setItem(STAFF_STORAGE_KEY, JSON.stringify(staff)) }, [staff])

  useEffect(() => {
    try { window.localStorage.setItem(RESULT_TAB_STORAGE_KEY, tab) }
    catch { /* mantém a troca de abas funcionando mesmo sem armazenamento */ }
  }, [tab])

  useEffect(() => {
    try { window.localStorage.setItem(RESULT_DATE_STORAGE_KEY, resultDate) }
    catch { /* mantém o filtro funcionando mesmo sem armazenamento */ }
  }, [resultDate])

  useEffect(() => {
    try { window.localStorage.setItem(RESULT_STAFF_STORAGE_KEY, resultStaffId) }
    catch { /* mantém o filtro funcionando mesmo sem armazenamento */ }
  }, [resultStaffId])

  /** Aplica um estado salvo (do banco ou do navegador) nas telas. */
  function applySavedSession(saved, message, doServidor = false) {
    const restoredFiles = Object.fromEntries(Object.keys(EMPTY_FILES).map((key) => [key, saved.files[key] || null]))
    const restoredPixSource = restoredFiles.pagpix?.reportType === 'stone' || restoredFiles.pagpix?.rows?.some((row) => row.fonte === 'Stone') ? 'stone' : 'paggpix'
    const restoredValueTolerance = saved.toleranceValue ?? 0.5
    const restoredHourTolerance = saved.toleranceHours ?? 2
    const restoredSplitSuggestionMinutes = saved.splitSuggestionMinutes ?? 15
    const guardadas = (mapa) => (mapa && typeof mapa === 'object' ? descartarAntigas(mapa) : {})
    const restoredManualUnmatches = guardadas(saved.manualUnmatches)
    const restoredManualMatches = guardadas(saved.manualMatches)
    const restoredManualReceipts = guardadas(saved.manualReceipts)
    const restoredReturnMatches = guardadas(saved.returnMatches)
    const restoredHistory = Array.isArray(saved.reconciliationHistory) ? saved.reconciliationHistory : []
    // O que veio do banco já está no banco: não precisa gravar de volta (senão cada aparelho que abre a tela viraria "o último a salvar").
    restauradoRef.current = Boolean(doServidor)
    const auditoria = saved.auditoriaDesconto
    if (auditoria && typeof auditoria === 'object') {
      if (auditoria.mode === 'percent' || auditoria.mode === 'value') setDiscountMode(auditoria.mode)
      if (Number.isFinite(Number(auditoria.percent))) setDiscountPercentThreshold(auditoria.percent)
      if (Number.isFinite(Number(auditoria.value))) setDiscountValueThreshold(auditoria.value)
    }
    setFiles(restoredFiles)
    setPixSourceType(restoredPixSource)
    setToleranceValue(restoredValueTolerance)
    setToleranceHours(restoredHourTolerance)
    setSplitSuggestionMinutes(restoredSplitSuggestionMinutes)
    setManualUnmatches(restoredManualUnmatches)
    setManualMatches(restoredManualMatches)
    setManualReceipts(restoredManualReceipts)
    setReturnMatches(restoredReturnMatches)
    setReconciliationHistory(restoredHistory)
    // A equipe e as marcações do analista também vêm do banco: assim a identificação dos vendedores vale em qualquer aparelho.
    if (Array.isArray(saved.staff) && saved.staff.length) setStaff(saved.staff)
    if (saved.analystMarkers && typeof saved.analystMarkers === 'object') setAnalystMarkers(saved.analystMarkers)
    setHistorySavedAt(saved.savedAt || '')
    setHistorySavedBy(saved.savedBy || '')
    setHistoryMessage(message)
    if (restoredFiles.trier && (restoredFiles.pagpix || restoredFiles.cielo)) {
      try {
        setOutput(reconcile(restoredFiles, Number(restoredValueTolerance) || 0, Number(restoredHourTolerance) || 0, restoredManualUnmatches, restoredManualMatches, restoredManualReceipts, restoredSplitSuggestionMinutes, restoredReturnMatches))
      } catch {
        setHistoryMessage('Os relatórios foram restaurados. Execute a conciliação para atualizar o resultado.')
      }
    }
  }

  useEffect(() => {
    let active = true
    loadReconciliationSession().then((saved) => {
      if (!active) return
      setStorageMode(modoDeArmazenamento())
      if (saved?.files) {
        const doBanco = modoDeArmazenamento() === 'servidor' && marcaConhecida() !== null
        applySavedSession(saved, doBanco ? 'Sessão restaurada do banco. Você pode trocar qualquer relatório quando quiser.' : 'Última sessão restaurada. Você pode trocar qualquer relatório quando quiser.', doBanco)
      }
    }).finally(() => { if (active) setHistoryReady(true) })
    listOriginalFiles().then((list) => { if (active) setOriginals(list) })
    return () => { active = false }
  }, [])

  const currentSession = () => ({ files, toleranceValue, toleranceHours, splitSuggestionMinutes, manualUnmatches, manualMatches, manualReceipts, returnMatches, reconciliationHistory, staff, analystMarkers, auditoriaDesconto: { mode: discountMode, percent: discountPercentThreshold, value: discountValueThreshold } })
  const modeMessage = (mode) => mode === 'servidor'
    ? 'Salvo automaticamente no banco — disponível em qualquer aparelho.'
    : mode === 'sessao-expirada' ? 'Sua sessão do PharmaMind expirou: entre de novo para salvar no banco. Por enquanto fica só neste navegador e será enviado ao banco assim que você entrar.'
      : mode === 'grande-demais' ? 'Os relatórios são grandes demais para o banco; ficaram salvos só neste navegador.'
        : 'Salvo só neste navegador (sem conexão com o banco do PharmaMind). Será enviado ao banco quando a conexão voltar.'

  // Toda alteração (relatórios, conciliações manuais, observações, equipe, marcações, tolerâncias) é gravada no banco depois
  // de 0,3 s sem mexer. As gravações entram numa fila — uma não começa antes de a anterior terminar, para a marca da
  // versão nunca ficar velha — e, se o banco não responder, a tela tenta de novo sozinha.
  useEffect(() => {
    if (!historyReady || conflict) return undefined
    const sessao = currentSession()
    const corpo = JSON.stringify(sessao)
    if (restauradoRef.current) { restauradoRef.current = false; ultimoSalvoRef.current = corpo; pendenteRef.current = false; return undefined }
    if (!Object.values(files).some(Boolean) && !editouEquipeRef.current) return undefined
    if (corpo === ultimoSalvoRef.current) { pendenteRef.current = false; return undefined }
    pendenteRef.current = true
    const versao = ++versaoRef.current
    const timer = window.setTimeout(() => {
      filaRef.current = filaRef.current.catch(() => {}).then(() => saveReconciliationSession(sessao)
        .then((info) => {
          setStorageMode(info.modo)
          setHistorySavedAt(info.savedAt)
          setHistorySavedBy('')
          setHistoryMessage(modeMessage(info.modo))
          // "Salvo" só vale de verdade se foi para o banco (ou se não há banco para usar, como no app aberto sozinho).
          if (info.modo === 'servidor' || info.modo === 'grande-demais' || !temServidor()) {
            ultimoSalvoRef.current = corpo
            if (versaoRef.current === versao) pendenteRef.current = false
          }
        })
        .catch((exception) => {
          if (exception?.conflict) { setConflict(exception.conflict); setHistoryMessage(''); return }
          setHistoryMessage('Não foi possível salvar o histórico. Verifique a conexão e se o armazenamento do navegador está permitido.')
        }))
    }, 300)
    return () => window.clearTimeout(timer)
  }, [files, discountMode, discountPercentThreshold, discountValueThreshold, tentarDeNovo, toleranceValue, toleranceHours, splitSuggestionMinutes, manualUnmatches, manualMatches, manualReceipts, returnMatches, reconciliationHistory, staff, analystMarkers, conflict, historyReady])


  /**
   * Mantém esta tela em dia com o banco: tenta de novo o que não foi gravado e, se outro aparelho salvou algo mais novo
   * (e aqui não há nada por gravar nem investigação aberta), carrega a versão dele.
   */
  async function verificarOutroAparelho() {
    if (!historyReady || conflict || !temServidor() || document.visibilityState === 'hidden') return
    if (pendenteRef.current) { setTentarDeNovo((n) => n + 1); return }
    if (investigandoRef.current || verificandoRef.current || temConfirmacaoAberta()) return
    verificandoRef.current = true
    try {
      const { disponivel, marca } = await marcaDoServidor()
      setStorageMode(modoDeArmazenamento())
      if (!disponivel || !marca || marca.atualizadoEm === marcaConhecida() || pendenteRef.current) return
      const saved = await loadReconciliationSession()
      if (!saved?.files || pendenteRef.current) return
      const hora = saved.savedAt ? new Date(saved.savedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''
      applySavedSession(saved, `Atualizado com as alterações de ${saved.savedBy || 'outro aparelho'}${hora ? ` às ${hora}` : ''}.`, true)
      listOriginalFiles().then(setOriginals)
    } finally { verificandoRef.current = false }
  }
  verificarRef.current = verificarOutroAparelho

  useEffect(() => {
    const verificar = () => verificarRef.current()
    const emIntervalo = window.setInterval(verificar, 20000)
    const aoVoltar = () => { if (document.visibilityState === 'visible') verificar() }
    const avisoAoSair = (event) => { if (pendenteRef.current && temServidor()) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('focus', verificar)
    window.addEventListener('online', verificar)
    window.addEventListener('storage', verificar) // o PharmaMind renovou a sessão (login de novo): reenvia o que ficou pendente
    document.addEventListener('visibilitychange', aoVoltar)
    window.addEventListener('beforeunload', avisoAoSair)
    return () => {
      window.clearInterval(emIntervalo)
      window.removeEventListener('focus', verificar)
      window.removeEventListener('online', verificar)
      window.removeEventListener('storage', verificar)
      document.removeEventListener('visibilitychange', aoVoltar)
      window.removeEventListener('beforeunload', avisoAoSair)
    }
  }, [])

  /** Conflito: a pessoa escolheu manter o que está nesta tela. */
  async function keepMine() {
    try {
      const info = await saveReconciliationSession(currentSession(), { forcar: true })
      setConflict(null)
      setStorageMode(info.modo)
      setHistorySavedAt(info.savedAt)
      setHistoryMessage('Sua versão foi salva no banco, no lugar da outra.')
    } catch { setHistoryMessage('Não foi possível sobrescrever agora. Tente de novo.') }
  }

  /** Conflito: a pessoa escolheu a versão que outro aparelho salvou. */
  async function loadServerVersion() {
    const saved = await loadReconciliationSession()
    setConflict(null)
    setStorageMode(modoDeArmazenamento())
    if (saved?.files) applySavedSession(saved, 'Versão salva por outro aparelho carregada.', true)
    listOriginalFiles().then(setOriginals)
  }

  /** Guarda o arquivo original no banco (sem travar a tela: a leitura já foi feita no navegador). */
  async function sendOriginal(key, file) {
    if (!temServidor()) return
    const saved = await uploadOriginalFile(key, file)
    if (saved) {
      setOriginals((current) => ({ ...current, [key]: saved }))
      setHistoryMessage(`“${file.name}” guardado no banco: dá para baixar o original de qualquer aparelho.`)
    } else setHistoryMessage('Li o relatório, mas não consegui guardar o arquivo original no banco (limite de 25 MB ou sem conexão).')
  }

  function downloadOriginal(key) {
    downloadOriginalFile(key, originals[key]?.nome || files[key]?.fileName || 'relatorio').catch((exception) => setError(exception.message))
  }

  function saveStaffMember(person) {
    editouEquipeRef.current = true
    setStaff((current) => current.some((item) => item.id === person.id) ? current.map((item) => item.id === person.id ? { ...item, ...person } : item) : [...current, person])
  }

  function toggleStaffActive(personId) {
    editouEquipeRef.current = true
    setStaff((current) => current.map((person) => person.id === personId ? { ...person, active: person.active === false } : person))
  }

  async function deleteStaffMember(person) {
    if (!(await confirmar(`Apagar ${person.name} da equipe? O cadastro será removido da equipe, mas os dados dos relatórios já importados não serão apagados.`))) return false
    editouEquipeRef.current = true
    setStaff((current) => current.filter((item) => item.id !== person.id))
    return true
  }

  async function clearSavedHistory() {
    if (!(await confirmar('Limpar os relatórios salvos? Os arquivos importados (inclusive os originais guardados no banco) e o resultado atual serão removidos, para todos os aparelhos.'))) return
    try {
      await clearReconciliationSession()
      editouEquipeRef.current = false
      pendenteRef.current = false
      ultimoSalvoRef.current = null
      setFiles({ ...EMPTY_FILES })
      setPixSourceType('paggpix')
      setOutput(null)
      setResultDate('all')
      setResultStaffId('all')
      setManualUnmatches({})
      setManualMatches({})
      setManualReceipts({})
      setReturnMatches({})
      setReconciliationHistory([])
      setInvestigatingCase(null)
      setDiscountAudit(null)
      setError('')
      setHistorySavedAt('')
      setOriginals({})
      setHistoryMessage('Histórico removido.')
    } catch {
      setHistoryMessage('Não foi possível limpar o histórico (sem conexão com o banco?). Tente novamente.')
    }
  }

  async function deleteReport(key) {
    const report = files[key]
    if (!report) return
    const reportTitle = key === 'pagpix'
      ? report.reportType === 'stone' ? 'Extrato do banco Stone' : 'Relatório Detalhado PaggPix'
      : SOURCES[key]?.title || 'relatório'
    if (!(await confirmar(`Apagar somente “${reportTitle}” (${report.fileName})? Os outros relatórios continuarão salvos. As conciliações manuais são mantidas e voltam a valer quando o relatório voltar.`))) return

    const nextFiles = { ...files, [key]: null }
    setFiles(nextFiles)
    setInvestigatingCase(null)
    setResultDate('all')
    setResultStaffId('all')
    setError('')
    if (key === 'trier') setDiscountAudit(null)

    if (nextFiles.trier && (nextFiles.pagpix || nextFiles.cielo)) {
      try {
        setOutput(reconcile(nextFiles, Number(toleranceValue) || 0, Number(toleranceHours) || 0, manualUnmatches, manualMatches, manualReceipts, splitSuggestionMinutes, returnMatches))
      } catch (exception) {
        setOutput(null)
        setError(exception.message)
      }
    } else setOutput(null)

    try {
      deleteOriginalFile(key)
      setOriginals((current) => { const next = { ...current }; delete next[key]; return next })
      const hasRemainingReports = Object.values(nextFiles).some(Boolean)
      if (hasRemainingReports) {
        const sessaoDepois = { ...currentSession(), files: nextFiles }
        const info = await saveReconciliationSession(sessaoDepois)
        if (info.modo === 'servidor') ultimoSalvoRef.current = JSON.stringify(sessaoDepois)
        const savedAt = new Date().toISOString()
        setHistorySavedAt(savedAt)
        setHistoryMessage(`“${report.fileName}” foi apagado. Os demais relatórios continuam salvos.`)
      } else {
        await clearReconciliationSession()
        setHistorySavedAt('')
        setHistoryMessage('O último relatório foi apagado.')
      }
    } catch {
      setHistoryMessage('O relatório saiu da tela, mas não foi possível atualizar o histórico salvo. Tente novamente.')
    }
  }

  function saveAnalystMarker(markerKey, marker) {
    editouEquipeRef.current = true
    setAnalystMarkers((current) => ({ ...current, [markerKey]: marker }))
  }

  function removeAnalystMarker(markerKey) {
    editouEquipeRef.current = true
    setAnalystMarkers((current) => { const next = { ...current }; delete next[markerKey]; return next })
  }

  function setAnalystMarkerGroup(markerKeys, shouldMark) {
    editouEquipeRef.current = true
    setAnalystMarkers((current) => {
      const next = { ...current }
      if (shouldMark) {
        const markedAt = new Date().toISOString()
        markerKeys.forEach((markerKey) => { next[markerKey] = next[markerKey] || { markedAt, staffIds: [], resolvedTime: '', note: '' } })
      } else markerKeys.forEach((markerKey) => { delete next[markerKey] })
      return next
    })
  }

  async function changePixSourceType(nextType) {
    if (nextType === pixSourceType) return
    if (files.pagpix && !(await confirmar('Trocar a fonte PIX removerá o relatório atual. As conciliações manuais são mantidas. Deseja continuar?'))) return
    setPixSourceType(nextType)
    if (!files.pagpix) return
    setFiles((current) => ({ ...current, pagpix: null }))
    setOutput(null)
    setInvestigatingCase(null)
  }

  /** Busca as vendas direto da API do Trier (em blocos de 7 dias) e as coloca no lugar do relatório de vendas. */
  async function fetchTrierApi(de, ate, { agrupado = false } = {}) {
    // Devolve a mensagem de erro (ou null). Na busca agrupada quem chamou junta as mensagens e já confirmou a troca.
    const falha = (mensagem) => { if (!agrupado) setError(mensagem); return mensagem }
    const blocos = diasEmBlocos(de, ate, 7)
    if (!blocos) return falha('Escolha um período de no máximo 14 dias (a data final não pode ser antes da inicial).')
    if (!agrupado && files.trier && !(await confirmar('Buscar do Trier substituirá o relatório de vendas atual e as conciliações manuais ligadas a ele. Deseja continuar?'))) return null
    if (!agrupado) setError('')
    setTrierApiBusy(true)
    try {
      const vendas = []
      for (let indice = 0; indice < blocos.length; indice += 1) {
        setTrierApiProgress(`Lendo ${indice + 1} de ${blocos.length}: ${blocos[indice].de.split('-').reverse().join('/')} a ${blocos[indice].ate.split('-').reverse().join('/')}…`)
        vendas.push(...(await buscarVendasTrierApi(blocos[indice].de, blocos[indice].ate)).vendas)
      }
      const rows = parseTrierApi(vendas)
      if (!rows.length) return falha('O Trier não devolveu nenhuma venda nesse período.')
      const nome = `Trier (API) ${de.split('-').reverse().join('/')}${de === ate ? '' : ` a ${ate.split('-').reverse().join('/')}`}`
      setFiles((previous) => ({ ...previous, trier: { fileName: nome, lines: rows.map((row) => row.raw), rows, origem: 'api', periodo: { de, ate } } }))
      setOutput(null)
      setInvestigatingCase(null)
      setDiscountAudit(null)
      // não há arquivo original: apaga um antigo para o botão "⬇ Original" não apontar para outro relatório
      deleteOriginalFile('trier')
      setOriginals((current) => { const next = { ...current }; delete next.trier; return next })
      setHistoryMessage(`${rows.length} vendas lidas direto do Trier (${rows.filter((row) => !row.isDev && (row.paymentBreakdown ?? []).some((payment) => ['PIX', 'CARTAO'].includes(payment.forma))).length} com PIX ou cartão).`)
      return null
    } catch (exception) { return falha(exception.message || 'Não consegui buscar as vendas no Trier.') }
    finally { setTrierApiBusy(false); setTrierApiProgress('') }
  }

  /** Busca os recebimentos PIX direto da API do PaggPix e os coloca no lugar do relatório de recebimentos. */
  async function fetchPaggpixApi(de, ate, { agrupado = false } = {}) {
    const falha = (mensagem) => { if (!agrupado) setError(mensagem); return mensagem }
    const blocos = diasEmBlocos(de, ate, 14)
    if (!blocos) return falha('Escolha um período de no máximo 14 dias (a data final não pode ser antes da inicial).')
    if (!agrupado && files.pagpix && !(await confirmar('Buscar do PaggPix substituirá o relatório de recebimentos atual. As conciliações manuais são mantidas. Deseja continuar?'))) return null
    if (!agrupado) setError('')
    setPaggpixApiBusy(true)
    try {
      setPaggpixApiProgress(`Lendo ${de.split('-').reverse().join('/')}${de === ate ? '' : ` a ${ate.split('-').reverse().join('/')}`}…`)
      const { recebimentos } = await buscarRecebimentosPaggpixApi(blocos[0].de, blocos[0].ate)
      const rows = parsePaggpixApi(recebimentos)
      if (!rows.length) return falha('O PaggPix não devolveu nenhum PIX pago nesse período.')
      const nome = `PaggPix (API) ${de.split('-').reverse().join('/')}${de === ate ? '' : ` a ${ate.split('-').reverse().join('/')}`}`
      setPixSourceType('paggpix')
      setFiles((previous) => ({ ...previous, pagpix: { fileName: nome, lines: rows.map((row) => row.raw), rows, reportType: 'paggpix', origem: 'api', periodo: { de, ate } } }))
      setOutput(null)
      setInvestigatingCase(null)
      setDiscountAudit(null)
      // não há arquivo original: apaga um antigo para o botão "⬇ Original" não apontar para outro relatório
      deleteOriginalFile('pagpix')
      setOriginals((current) => { const next = { ...current }; delete next.pagpix; return next })
      setHistoryMessage(`${rows.length} PIX pagos lidos direto do PaggPix. A API não informa balcão/delivery nem operador: a conferência usa valor, dia e horário.`)
      return null
    } catch (exception) { return falha(exception.message || 'Não consegui buscar os recebimentos no PaggPix.') }
    finally { setPaggpixApiBusy(false); setPaggpixApiProgress('') }
  }

  /** Busca as vendas da maquininha (cartão e Pix) direto da Cielo e as coloca no lugar do relatório da Cielo. */
  async function fetchCieloApi(de, ate, { agrupado = false, mesmosDias = false } = {}) {
    const falha = (mensagem) => {
      if (!agrupado) setError(mensagem)
      // na busca agrupada o período mudou: o que tinha vindo da API antes não vale mais
      else if (!mesmosDias) setFiles((previous) => previous.cielo?.origem === 'api' ? { ...previous, cielo: null } : previous)
      return { erro: mensagem, aviso: null }
    }
    if (!diasEmBlocos(de, ate, 14)) return falha('Escolha um período de no máximo 14 dias (a data final não pode ser antes da inicial).')
    if (!agrupado && files.cielo && !(await confirmar('Buscar da Cielo substituirá o relatório da Cielo atual. As conciliações manuais são mantidas. Deseja continuar?'))) return { erro: null, aviso: null }
    if (!agrupado) setError('')
    setCieloApiBusy(true)
    try {
      const dia = (iso) => iso.split('-').reverse().join('/')
      setCieloApiProgress(`Lendo a Cielo: ${dia(de)}${de === ate ? '' : ` a ${dia(ate)}`}…`)
      const { arquivos } = await buscarVendasCieloApi(de, ate)
      const { rows, diasSemVendas } = parseCieloApi(arquivos, de, ate)
      const aviso = diasSemVendas.length ? `A Cielo ainda não entregou vendas de ${diasSemVendas.map(dia).join(', ')} (o arquivo costuma sair no dia seguinte) ou não houve venda na maquininha.` : null
      if (!rows.length) return falha(aviso || 'A Cielo não devolveu nenhuma venda nesse período.')
      const nome = `Cielo (API) ${dia(de)}${de === ate ? '' : ` a ${dia(ate)}`}`
      setFiles((previous) => ({ ...previous, cielo: { fileName: nome, lines: rows.map((row) => row.raw), rows, origem: 'api', periodo: { de, ate } } }))
      setOutput(null)
      setInvestigatingCase(null)
      // não há arquivo original: apaga um antigo para o botão "⬇ Original" não apontar para outro relatório
      deleteOriginalFile('cielo')
      setOriginals((current) => { const next = { ...current }; delete next.cielo; return next })
      setHistoryMessage(`${rows.length} vendas lidas direto da Cielo.${aviso ? ` ${aviso}` : ''}`)
      return { erro: null, aviso }
    } catch (exception) { return falha(exception.message || 'Não consegui buscar as vendas na Cielo.') }
    finally { setCieloApiBusy(false); setCieloApiProgress('') }
  }

  /** Um clique só: busca Trier, PaggPix e (se conectada) Cielo do mesmo período, ao mesmo tempo. Uma falha não impede as outras. */
  async function fetchIntegracoes(de, ate) {
    if (buscandoIntegracoesRef.current) return // clique repetido enquanto a anterior ainda está indo
    buscandoIntegracoesRef.current = true
    try { await buscarNasIntegracoes(de, ate) }
    finally { buscandoIntegracoesRef.current = false }
  }

  async function buscarNasIntegracoes(de, ate) {
    if (!diasEmBlocos(de, ate, 7)) { setError('Escolha um período de no máximo 14 dias (a data final não pode ser antes da inicial).'); return }
    const comCielo = await obterCieloApi().then((config) => Boolean(config?.configurada)).catch(() => false)
    const aTrocar = [files.trier, files.pagpix, comCielo ? files.cielo : null]
    const atualizaOsMesmosDias = mesmoPeriodo(aTrocar, de, ate)
    if (!atualizaOsMesmosDias && !(await confirmar('Buscar nas integrações substituirá os relatórios atuais de vendas e de recebimentos. As conciliações manuais são mantidas. Deseja continuar?'))) return
    setError('')
    const [erroTrier, erroPaggpix, cielo] = await Promise.all([
      fetchTrierApi(de, ate, { agrupado: true }),
      fetchPaggpixApi(de, ate, { agrupado: true }),
      comCielo ? fetchCieloApi(de, ate, { agrupado: true, mesmosDias: atualizaOsMesmosDias }) : null,
    ])
    const erros = [erroTrier && `Trier: ${erroTrier}`, erroPaggpix && `PaggPix: ${erroPaggpix}`, cielo?.erro && `Cielo: ${cielo.erro}`].filter(Boolean)
    if (erros.length) setError(erros.join(' · '))
    else setHistoryMessage(`${comCielo ? 'Trier, PaggPix e Cielo atualizados' : 'Vendas do Trier e PIX do PaggPix atualizados'} direto das integrações.${cielo?.aviso ? ` ${cielo.aviso}` : ''}`)
  }

  async function handleFile(key, selecionado, reportType = pixSourceType) {
    // O cartão da Cielo aceita vários arquivos .TXT do Extrato Eletrônico (um por dia); os demais, um arquivo só.
    const arquivos = (Array.isArray(selecionado) ? selecionado : [selecionado]).filter(Boolean)
    const file = arquivos[0]
    if (!file) return
    const isCieloEdi = key === 'cielo' && arquivos.every((arquivo) => /\.txt$/i.test(arquivo.name))
    setError('')
    try {
      const isPagPixSpreadsheet = key === 'pagpix' && reportType !== 'stone' && /\.xlsx$/i.test(file.name)
      const isTrierSpreadsheet = key === 'trier' && /\.xlsx?$/i.test(file.name)
      const isCieloTable = key === 'cielo' && /\.(csv|xlsx?)$/i.test(file.name)
      let cieloEdi = null
      if (isCieloEdi) cieloEdi = await parseCieloEdiFiles(arquivos)
      const spreadsheetRows = cieloEdi
        ? cieloEdi.rows
        : isPagPixSpreadsheet
          ? await parsePagPixSpreadsheet(file)
          : isTrierSpreadsheet ? await parseTrierSpreadsheet(file) : isCieloTable ? await parseCieloFile(file) : null
      const lines = spreadsheetRows ? spreadsheetRows.map((row) => row.raw) : await extractPdfLines(file)
      const detectedStone = key === 'pagpix' && !spreadsheetRows && (reportType === 'stone' || lines.some((line) => /Extrato de conta corrente/i.test(line)) && lines.some((line) => /Stone Institui[cç][aã]o de Pagamento/i.test(line)))
      const rows = spreadsheetRows ?? (key === 'trier' ? parseTrierLines(lines) : key === 'pagpix' ? detectedStone ? parseStoneLines(lines) : parsePagPixLines(lines) : key === 'cielo' ? parseCieloLines(lines) : key === 'fechamento' ? parseFechamentoLines(lines) : [])
      const normalizedReportType = key === 'pagpix' ? detectedStone ? 'stone' : 'paggpix' : undefined
      if (key === 'pagpix') setPixSourceType(normalizedReportType)
      const fileName = arquivos.length > 1 ? `${arquivos.length} arquivos do Extrato Eletrônico` : file.name
      setFiles((previous) => ({ ...previous, [key]: { fileName, lines, rows, ...(normalizedReportType ? { reportType: normalizedReportType } : {}) } }))
      // Vários arquivos viram uma única fonte; o "arquivo original" guardado no banco é um só, então só é guardado quando há um.
      if (lines.length && arquivos.length === 1) sendOriginal(key, file)
      setOutput(null)
      setInvestigatingCase(null)
      if (key === 'trier') setDiscountAudit(null)
      if (!lines.length) setError(`Não consegui extrair nenhum texto de “${file.name}”. Se for um PDF escaneado (imagem), será necessário OCR.`)
      else if (cieloEdi && Object.keys(cieloEdi.ignorados).length) setHistoryMessage(`Cielo: li ${rows.length} vendas. Não entraram: ${Object.entries(cieloEdi.ignorados).map(([motivo, quantidade]) => `${quantidade} ${motivo}`).join('; ')}.`)
      else if (key !== 'fechamento' && !rows.length) setError(`Li ${lines.length} linhas de “${file.name}”, mas não reconheci registros no formato esperado. Abra “Ver linhas extraídas” para revisar o conteúdo.`)
    } catch (exception) { setError(`Não consegui ler “${file.name}”. Confira se é um arquivo válido (planilha, CSV ou PDF com texto). Detalhe: ${exception.message || exception}`) }
  }

  const recuperaveis = recuperarDoHistorico(reconciliationHistory, files.trier?.rows, { manualMatches, manualUnmatches, returnMatches })

  async function recuperarConciliacoes() {
    const { total, refazer } = recuperaveis
    if (!(await confirmar(`Recuperar ${total} conciliação(ões) manual(is) pelo histórico? O que está conciliado hoje não muda.`))) return
    const nextUnmatches = { ...manualUnmatches, ...recuperaveis.manualUnmatches }
    const nextMatches = { ...manualMatches, ...recuperaveis.manualMatches }
    const nextReceipts = { ...manualReceipts, ...recuperaveis.manualReceipts }
    const nextReturns = { ...returnMatches, ...recuperaveis.returnMatches }
    const temRelatorios = files.trier && (files.pagpix || files.cielo)
    if (temRelatorios && !recalculateWithOverrides(nextUnmatches, nextMatches, nextReceipts, tab, nextReturns)) return
    if (!temRelatorios) {
      setManualUnmatches(nextUnmatches)
      setManualMatches(nextMatches)
      setManualReceipts(nextReceipts)
      setReturnMatches(nextReturns)
    }
    setHistoryMessage(`${total} conciliação(ões) recuperada(s). As de outros dias voltam a aparecer quando você buscar o período delas.${refazer.length ? ` Refaça à mão (tinham vários recebimentos): venda(s) ${refazer.join('; ')}.` : ''}`)
  }

  function runReconciliation() {
    setError('')
    try { setOutput(reconcile(files, Number(toleranceValue) || 0, Number(toleranceHours) || 0, manualUnmatches, manualMatches, manualReceipts, splitSuggestionMinutes, returnMatches)) }
    catch (exception) { setOutput(null); setError(exception.message) }
  }

  function simulateSplitPayments(minutes) {
    const normalizedMinutes = Math.min(720, Math.max(1, Math.round(Number(minutes) || 15)))
    setError('')
    try {
      setOutput(reconcile(files, Number(toleranceValue) || 0, Number(toleranceHours) || 0, manualUnmatches, manualMatches, manualReceipts, normalizedMinutes, returnMatches))
      setSplitSuggestionMinutes(normalizedMinutes)
      setTab('pendencias')
      setHistoryMessage(`Simulação de pagamentos divididos atualizada para ${normalizedMinutes} minuto(s). Nenhuma conciliação foi aplicada automaticamente.`)
    } catch (exception) {
      setError(exception.message || 'Não foi possível simular os pagamentos divididos.')
    }
  }

  function appendReconciliationHistory(type, sale, receipt, description) {
    const entry = {
      id: `history-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      timestamp: new Date().toISOString(),
      saleKey: sale ? reconciliationSaleKey(sale) : '',
      receiptKey: receipt ? reconciliationReceiptKey(receipt) : '',
      saleNumber: sale?.numero || '',
      description,
    }
    setReconciliationHistory((current) => [entry, ...current].slice(0, 300))
  }

  function recalculateWithOverrides(nextManualUnmatches, nextManualMatches, nextManualReceipts = manualReceipts, nextTab = tab, nextReturnMatches = returnMatches) {
    try {
      const nextOutput = reconcile(files, Number(toleranceValue) || 0, Number(toleranceHours) || 0, nextManualUnmatches, nextManualMatches, nextManualReceipts, splitSuggestionMinutes, nextReturnMatches)
      setManualUnmatches(nextManualUnmatches)
      setManualMatches(nextManualMatches)
      setManualReceipts(nextManualReceipts)
      setReturnMatches(nextReturnMatches)
      setOutput(nextOutput)
      setTab(nextTab)
      setHistoryMessage('A decisão manual foi salva.')
      setInvestigatingCase(null)
      return true
    } catch (exception) {
      setError(exception.message || 'Não foi possível atualizar a conciliação.')
      return false
    }
  }

  async function handleUnconcile(row) {
    if (!row?.sale || !row?.recebimento) return
    const saleKey = reconciliationSaleKey(row.sale)
    const saleKeys = row.manualMatchSaleKeys?.length ? row.manualMatchSaleKeys : [saleKey]
    const sales = row.groupSales?.length ? row.groupSales : (files.trier?.rows ?? []).filter((item) => saleKeys.includes(reconciliationSaleKey(item)))
    const receipts = row.recebimentos?.length ? row.recebimentos : [row.recebimento]
    const receiptKeys = receipts.map(reconciliationReceiptKey).filter(Boolean)
    if (!saleKey || !receiptKeys.length) return
    const saleLabel = sales.length > 1 ? `${sales.length} vendas (${sales.map((item) => item.numero).join(', ')})` : row.sale.numero ? `venda ${row.sale.numero}` : 'esta venda'
    if (!(await confirmar(`Desconciliar ${saleLabel}? As vendas voltarão para “Sem recebimento” e o recebimento para “Sem venda”.`))) return
    const pairSaleKeys = (pair) => pair.saleKeys || [pair.saleKey]
    const pairReceiptKeys = (pair) => pair.receiptKeys || [pair.receiptKey]
    const nextMatches = Object.fromEntries(Object.entries(manualMatches).filter(([, pair]) => !pairSaleKeys(pair).some((key) => saleKeys.includes(key)) && !pairReceiptKeys(pair).some((key) => receiptKeys.includes(key))))
    const createdAt = new Date().toISOString()
    const nextUnmatches = { ...manualUnmatches }
    saleKeys.forEach((key) => { nextUnmatches[key] = { saleKey: key, receiptKey: receiptKeys[0], receiptKeys, createdAt } })
    if (recalculateWithOverrides(nextUnmatches, nextMatches, manualReceipts, 'pendencias')) appendReconciliationHistory('unmatch', row.sale, receipts[0], `${saleLabel} e ${receipts.length} recebimento(s), somando ${formatMoney(receipts.reduce((sum, item) => sum + Number(item.valor || 0), 0))}, foram separados.`)
  }

  function handleRestoreReconciliation(row) {
    const saleKey = row?.manualUnmatchSaleKey || (row?.sale ? reconciliationSaleKey(row.sale) : '')
    if (!saleKey || !manualUnmatches[saleKey]) return
    const next = { ...manualUnmatches }
    const pair = next[saleKey]
    delete next[saleKey]
    const sale = row.sale || files.trier?.rows?.find((item) => reconciliationSaleKey(item) === saleKey)
    const receipt = [...(files.pagpix?.rows ?? []).map((item) => ({ ...item, fonte: item.fonte || 'PaggPix' })), ...(files.cielo?.rows ?? []).map((item) => ({ ...item, fonte: 'Cielo' })), ...Object.values(manualReceipts)].find((item) => reconciliationReceiptKey(item) === pair.receiptKey)
    if (recalculateWithOverrides(next, manualMatches, manualReceipts, 'pendencias')) appendReconciliationHistory('restore', sale, receipt, 'O bloqueio manual foi removido e o cálculo automático foi executado novamente.')
  }

  async function handleManualMatch(saleList, receiptList) {
    const sales = (Array.isArray(saleList) ? saleList : [saleList]).filter(Boolean)
    const receipts = (Array.isArray(receiptList) ? receiptList : [receiptList]).filter(Boolean).map((item) => ({ ...item, fonte: item.fonte || 'Manual' }))
    if (!sales.length || !receipts.length) return
    const saleKeys = sales.map(reconciliationSaleKey)
    const receiptKeys = receipts.map(reconciliationReceiptKey)
    const receiptTotal = receipts.reduce((sum, item) => sum + Number(item.valor || 0), 0)
    const salesTotal = sales.reduce((sum, item) => sum + Number(item.valor || 0), 0)
    const internalPaymentTotal = sales.length === 1 && sales[0].splitPayment ? (sales[0].paymentBreakdown ?? []).filter((payment) => !['PIX', 'CARTAO'].includes(payment.forma)).reduce((sum, payment) => sum + Number(payment.valor || 0), 0) : 0
    const accountedTotal = receiptTotal + internalPaymentTotal
    const salesLabel = sales.length > 1 ? `${sales.length} vendas (${sales.map((item) => item.numero).join(', ')})` : `a venda ${sales[0].numero}`
    if (!(await confirmar(`Conciliar manualmente ${salesLabel}, somando ${formatMoney(salesTotal)}, com ${receipts.length} recebimento(s), totalizando ${formatMoney(receiptTotal)}${internalPaymentTotal ? `, mais ${formatMoney(internalPaymentTotal)} já informado pela Trier em dinheiro/forma não eletrônica` : ''}? Diferença: ${formatMoney(salesTotal - accountedTotal)}. Vínculos anteriores com esses registros serão substituídos.`))) return
    const pairSaleKeys = (pair) => pair.saleKeys || [pair.saleKey]
    const pairReceiptKeys = (pair) => pair.receiptKeys || [pair.receiptKey]
    const overlaps = (pair) => pairSaleKeys(pair).some((key) => saleKeys.includes(key)) || pairReceiptKeys(pair).some((key) => receiptKeys.includes(key))
    const nextMatches = Object.fromEntries(Object.entries(manualMatches).filter(([, pair]) => !overlaps(pair)))
    const groupId = `group-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    nextMatches[groupId] = { groupId, saleKey: saleKeys[0], saleKeys, receiptKey: receiptKeys[0], receiptKeys, createdAt: new Date().toISOString() }
    const nextUnmatches = Object.fromEntries(Object.entries(manualUnmatches).filter(([, pair]) => !saleKeys.includes(pair.saleKey) && !(pair.receiptKeys || [pair.receiptKey]).some((key) => receiptKeys.includes(key))))
    const nextManualReceipts = { ...manualReceipts }
    receipts.filter((item) => item.fonte === 'Manual').forEach((item) => { nextManualReceipts[reconciliationReceiptKey(item)] = { ...item, saleKey: saleKeys[0] } })
    if (recalculateWithOverrides(nextUnmatches, nextMatches, nextManualReceipts, 'pendencias')) appendReconciliationHistory('manual_match', sales[0], receipts[0], `${salesLabel}, somando ${formatMoney(salesTotal)}, foram vinculadas a ${receipts.length} recebimento(s), somando ${formatMoney(receiptTotal)}.`)
  }

  function handleConfirmSwap(row) {
    if (row?.sale && row.trocaSugerida) handleManualMatch(row.sale, row.trocaSugerida.receipt)
  }

  async function handleRejectSwap(row) {
    const troca = row?.trocaSugerida
    if (!row?.sale || !troca) return
    if (!(await confirmar(`A venda ${row.sale.numero} não foi paga com o Pix das ${troca.receipt.hora}? A sugestão sai e o Pix fica livre para outra venda.`))) return
    const { saleKey, receiptKey } = troca
    const nextUnmatches = { ...manualUnmatches, [`troca|${saleKey}|${receiptKey}`]: { recusaDeTroca: true, saleKey, receiptKey, createdAt: new Date().toISOString() } }
    if (recalculateWithOverrides(nextUnmatches, manualMatches, manualReceipts, tab)) appendReconciliationHistory('note', row.sale, troca.receipt, `Não foi troca de cartão por Pix (Pix das ${troca.receipt.hora}).`)
  }

  async function handleConfirmReturn(row) {
    const sale = row?.sale
    const returnedSale = row?.returnSuggestion?.closest
    if (!sale || !returnedSale) return
    if (!(await confirmar(`Confirmar que a venda ${sale.numero}, de ${formatMoney(sale.valor)}, corresponde à devolução ${returnedSale.numero}, de ${formatMoney(Math.abs(returnedSale.valor))}? A venda sairá de “Sem recebimento”.`))) return
    const saleKey = reconciliationSaleKey(sale)
    const returnSaleKey = reconciliationSaleKey(returnedSale)
    const nextReturnMatches = { ...returnMatches, [saleKey]: { saleKey, returnSaleKey, createdAt: new Date().toISOString() } }
    const nextUnmatches = { ...manualUnmatches }
    delete nextUnmatches[saleKey]
    if (recalculateWithOverrides(nextUnmatches, manualMatches, manualReceipts, tab, nextReturnMatches)) {
      appendReconciliationHistory('return_match', sale, null, `Venda ${sale.numero} vinculada à devolução ${returnedSale.numero}, com mesmo valor, data e colaborador.`)
    }
  }

  async function handleRestoreReturn(row) {
    const saleKey = row?.returnMatchSaleKey || (row?.sale ? reconciliationSaleKey(row.sale) : '')
    if (!saleKey || !returnMatches[saleKey]) return
    if (!(await confirmar(`Desfazer a conciliação da venda ${row.sale.numero} com a devolução ${row.returnedSale?.numero || ''}? A venda voltará para “Sem recebimento”.`))) return
    const nextReturnMatches = { ...returnMatches }
    delete nextReturnMatches[saleKey]
    if (recalculateWithOverrides(manualUnmatches, manualMatches, manualReceipts, 'sem_recebimento', nextReturnMatches)) {
      appendReconciliationHistory('return_restore', row.sale, null, `O vínculo com a devolução ${row.returnedSale?.numero || ''} foi removido.`)
    }
  }

  function handleInvestigationNote(entry, note) {
    appendReconciliationHistory('note', entry.sale, entry.receipt, note)
    setHistoryMessage('Observação adicionada ao histórico deste registro.')
  }

  function runDiscountAudit() {
    const threshold = discountMode === 'value' ? Number(discountValueThreshold) : Number(discountPercentThreshold)
    if (!files.trier?.rows?.length) { setError('Importe a Relação de Vendas Trier antes de verificar os descontos.'); return }
    if (!Number.isFinite(threshold) || threshold < 0) { setError('Informe um limite de desconto válido, igual ou maior que zero.'); return }
    setError('')
    setDiscountAudit({ mode: discountMode, threshold })
  }

  const allResults = output?.results ?? []
  const allNoSale = output?.semVenda ?? []
  const allCrediarioCartao = output?.crediarioCartao ?? []
  const allFechamentoCrediario = output?.fechamentoCrediario ?? []
  const resultStaffOptions = [...staff].filter((person) => person.active !== false || person.id === resultStaffId).sort((first, second) => first.name.localeCompare(second.name, 'pt-BR'))
  const staffMatchesSale = (row) => {
    if (resultStaffId === 'all') return true
    return staffForRow(row.sale, 'Trier', staff)?.id === resultStaffId
  }
  const staffMatchesReceipt = (row) => {
    if (resultStaffId === 'all') return true
    return row.fonte === 'PaggPix' && staffForRow(row, 'PaggPix', staff)?.id === resultStaffId
  }
  const staffScopedResults = allResults.filter(staffMatchesSale)
  const staffScopedNoSale = allNoSale.filter(staffMatchesReceipt)
  const staffScopedCrediario = resultStaffId === 'all' ? allCrediarioCartao : []
  const staffScopedFechamento = resultStaffId === 'all' ? allFechamentoCrediario : []
  const availableDates = [...new Set([...staffScopedResults.map((row) => row.sale?.data), ...staffScopedNoSale.map((row) => row.data), ...staffScopedCrediario.map((row) => row.data)].filter(Boolean).map(normalizedDateKey))].sort((first, second) => dateKeyValue(second) - dateKeyValue(first))
  const dateMatches = (value) => resultDate === 'all' || normalizedDateKey(value) === resultDate
  const results = staffScopedResults.filter((row) => dateMatches(row.sale?.data))
  const noSale = staffScopedNoSale.filter((row) => dateMatches(row.data))
  const crediarioCartao = staffScopedCrediario.filter((row) => dateMatches(row.data))
  const fechamentoCrediario = staffScopedFechamento.filter((row) => dateMatches(row.data))
  const visibleOutput = output ? { ...output, results, semVenda: noSale, crediarioCartao, fechamentoCrediario } : null
  const pendingCases = buildPendingCases(results, noSale, toleranceHours, reconciliationHistory)
  const accounting = results.filter((row) => !['DEVOLUCAO', 'DEVOLUCAO_CONCILIADA'].includes(row.status))
  const reconciledRows = accounting.filter((row) => row.status === 'CONCILIADA')
  const roundingRows = accounting.filter((row) => row.status === 'DIVERGENCIA' && row.arredondamento)
  const divergentRows = accounting.filter((row) => row.status === 'DIVERGENCIA' && !row.arredondamento)
  const missingRows = accounting.filter((row) => row.status === 'SEM_RECEBIMENTO')
  const splitRows = accounting.filter((row) => row.sale.splitPayment)
  const returnRows = results.filter((row) => row.status === 'DEVOLUCAO')
  const counts = {
    total: accounting.length, pix: accounting.filter((row) => row.sale.forma === 'PIX').length, card: accounting.filter((row) => row.sale.forma === 'CARTAO').length, splitPayments: splitRows.length, reconciled: reconciledRows.length, rounding: roundingRows.length, missing: missingRows.length, divergent: divergentRows.length, pixNoSale: noSale.filter((row) => ['PaggPix', 'Stone'].includes(row.fonte)).length, cardNoSale: noSale.filter((row) => row.fonte === 'Cielo').length, duplicates: noSale.filter((row) => row.status === 'DUPLICADO').length, returns: returnRows.length, returnedReconciled: results.filter((row) => row.status === 'DEVOLUCAO_CONCILIADA').length,
  }
  const totalValue = accounting.reduce((sum, row) => sum + row.sale.valor, 0)
  const reconciledValue = reconciledRows.reduce((sum, row) => sum + row.sale.valor, 0)
  const divergentSalesValue = divergentRows.reduce((sum, row) => sum + row.sale.valor, 0)
  const missingValue = missingRows.reduce((sum, row) => sum + row.sale.valor, 0)
  const noSaleValue = noSale.reduce((sum, row) => sum + Number(row.valor || 0), 0)
  const splitValue = splitRows.reduce((sum, row) => sum + row.sale.valor, 0)
  const returnValue = returnRows.reduce((sum, row) => sum + Math.abs(Number(row.sale.valor || 0)), 0)
  const pendingValue = pendingCases.reduce((sum, item) => sum + Number(item.value || 0), 0)
  const crediarioValue = crediarioCartao.reduce((sum, row) => sum + Number(row.valor || 0), 0)
  const roundingValue = roundingRows.reduce((sum, row) => sum + row.sale.valor, 0)
  const roundingDiff = roundingRows.reduce((sum, row) => sum + Math.abs(row.diff), 0)
  const matchedValue = reconciledValue + roundingValue + divergentSalesValue
  const divergentValue = [...divergentRows.reduce((groups, row) => {
    const key = row.manualMatchGroupId || `sale:${reconciliationSaleKey(row.sale)}`
    if (!groups.has(key)) groups.set(key, Math.abs(row.diff))
    return groups
  }, new Map()).values()].reduce((sum, value) => sum + value, 0)
  const highDiscountRows = discountAudit ? findHighDiscountSales(files.trier?.rows ?? [], discountAudit.mode, discountAudit.threshold) : []
  const highDiscountTotal = highDiscountRows.reduce((sum, sale) => sum + Number(sale.descontoValor || 0), 0)
  const highDiscountMaxPercent = highDiscountRows.reduce((highest, sale) => Math.max(highest, Number(sale.descontoPercentual || 0)), 0)
  const somaDasVendas = (linhas) => linhas.reduce((sum, row) => sum + row.sale.valor, 0)
  const devolvidas = results.filter((row) => row.status === 'DEVOLUCAO_CONCILIADA')
  const gruposDoResumo = [
    { titulo: 'Vendas', linhas: [
      { rotulo: 'Total de vendas', quantidade: counts.total, valor: totalValue, sempre: true },
      { rotulo: 'No Pix', quantidade: counts.pix, valor: somaDasVendas(accounting.filter((row) => row.sale.forma === 'PIX')), sempre: true },
      { rotulo: 'No cartão', quantidade: counts.card, valor: somaDasVendas(accounting.filter((row) => row.sale.forma === 'CARTAO')), sempre: true },
      { rotulo: 'Pagamentos mistos', quantidade: counts.splitPayments, valor: splitValue, aba: 'pagamento_misto' },
      { rotulo: 'Devoluções', detalhe: 'fora do total', quantidade: counts.returns, valor: returnValue, aba: 'devolucao' },
    ] },
    { titulo: 'Já conferidas', tom: 'certo', linhas: [
      { rotulo: 'Conciliadas', quantidade: counts.reconciled, valor: reconciledValue, aba: 'conciliada', sempre: true },
      { rotulo: 'Com arredondamento', detalhe: `diferença ${formatMoney(roundingDiff)}`, quantidade: counts.rounding, valor: roundingValue, aba: 'arredondamento' },
      { rotulo: 'Por devolução', quantidade: counts.returnedReconciled, valor: Math.abs(somaDasVendas(devolvidas)), aba: 'devolucao' },
      { rotulo: 'Crediário no cartão', quantidade: fechamentoCrediario.length ? crediarioCartao.length : 0, valor: crediarioValue, aba: 'crediario_cartao' },
    ] },
    { titulo: 'Falta resolver', tom: 'falta', linhas: [
      { rotulo: 'Sem recebimento', quantidade: counts.missing, valor: missingValue, aba: 'sem_recebimento', sempre: true },
      { rotulo: 'Sem venda', detalhe: `${counts.pixNoSale} Pix · ${counts.cardNoSale} Cielo${counts.duplicates ? ` · ${counts.duplicates} duplicado(s)` : ''}`, quantidade: noSale.length, valor: noSaleValue, aba: 'sem_venda', sempre: true },
      { rotulo: 'Valor diferente', detalhe: `diferença ${formatMoney(divergentValue)}`, quantidade: counts.divergent, valor: divergentSalesValue, aba: 'divergencia', sempre: true },
      { rotulo: 'Pendências', detalhe: 'total em análise', quantidade: pendingCases.length, valor: pendingValue, aba: 'pendencias', sempre: true },
    ] },
  ]
  const abrirAba = (aba) => { setTab(aba); document.querySelector('.abas')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const selectedResultStaff = resultStaffOptions.find((person) => person.id === resultStaffId)
  const resultFilterLabel = `${resultDate === 'all' ? 'Todas as datas' : resultDate} · ${selectedResultStaff?.name || 'Todos os colaboradores'}`
  const tabs = [['resumo', 'Resumo'], ['pendencias', `Central de pendências (${pendingCases.length})`], ...(counts.splitPayments ? [['pagamento_misto', `Pagamentos mistos (${counts.splitPayments})`]] : []), ['conciliada', `Conciliadas (${counts.reconciled})`], ['manuais', `Conciliadas manualmente (${results.filter(ehEscolhaManual).length})`], ...(counts.rounding ? [['arredondamento', `Arredondamento (${counts.rounding})`]] : []), ['divergencia', `Divergências (${counts.divergent})`], ['sem_recebimento', `Sem recebimento (${counts.missing})`], ['sem_venda', `Sem venda (${noSale.length})`], ...(fechamentoCrediario.length ? [['crediario_cartao', `Crediário cartão (${crediarioCartao.length})`]] : []), ...((counts.returns || counts.returnedReconciled) ? [['devolucao', `Devoluções (${counts.returns}${counts.returnedReconciled ? ` · ${counts.returnedReconciled} conciliada(s)` : ''})`]] : [])]

  useEffect(() => {
    if (output && resultDate !== 'all' && !availableDates.includes(resultDate)) setResultDate('all')
  }, [output, resultDate, availableDates.join('|')])

  useEffect(() => {
    if (resultStaffId !== 'all' && !staff.some((person) => person.id === resultStaffId)) setResultStaffId('all')
  }, [resultStaffId, staff])

  useEffect(() => {
    if (output && !tabs.some(([key]) => key === tab)) setTab('resumo')
  }, [output, tab, tabs.map(([key]) => key).join('|')])

  return <main className="app-shell"><div className="brand-glow brand-glow-one" /><div className="brand-glow brand-glow-two" /><div className="app-container">
    <header className="brand-header">
      <div className="brand-topline"><div className="brand-logo-wrap"><img className="brand-logo" src={assetPath('pharmamind-logo.png')} alt="PharmaMind" /></div><div className="local-chip"><span />Processamento local</div></div>
      <div className="brand-content"><p className="brand-kicker">Conciliação financeira</p><h1>Vendas e recebimentos,<br />lado a lado.</h1><p className="sub">Cruze a Trier com PaggPix ou Stone, além da Cielo, e encontre diferenças antes do fechamento.</p></div>
      <div className="hero-mark" aria-hidden="true">+</div>
    </header>
    <section className="section-heading no-print"><div><span className="section-kicker">Etapa 1</span><h2>Importe os relatórios</h2><p>Comece pela Relação de Vendas e adicione pelo menos uma fonte de recebimentos.</p></div><div className="privacy-note"><span>✓</span> {storageMode === 'servidor' ? 'Lidos no seu navegador · salvos no banco do PharmaMind' : 'Seus arquivos não saem deste dispositivo'}</div></section>
    <StaffDirectory staff={staff} onSave={saveStaffMember} onToggleActive={toggleStaffActive} onDelete={deleteStaffMember} />
    <SavedReportsPanel files={files} savedAt={historySavedAt} savedBy={historySavedBy} mode={storageMode} conflict={conflict} onKeepMine={keepMine} onLoadServer={loadServerVersion} restoring={!historyReady} message={historyMessage} onClear={clearSavedHistory} onDelete={deleteReport} />
    {historyReady && recuperaveis.total > 0 && <section className="no-print recuperar-conciliacoes" aria-label="Conciliações manuais a recuperar"><div><strong>{recuperaveis.total} conciliação(ões) manual(is) que você fez não estão aplicadas</strong><p>Elas se perderam quando os relatórios foram trocados e podem ser refeitas pelo histórico.</p></div><button type="button" className="primary-button" onClick={recuperarConciliacoes}>Recuperar conciliações</button></section>}
    {temServidor() && <BuscaIntegracoesBar onFetch={fetchIntegracoes} busy={trierApiBusy || paggpixApiBusy || cieloApiBusy} progress={[trierApiProgress, paggpixApiProgress, cieloApiProgress].filter(Boolean).join(' · ')} />}
    <section className="no-print upload-grid">{Object.entries(SOURCES).map(([key, source]) => <FileSlot key={key} sourceKey={key} source={source} file={files[key]} pixSourceType={pixSourceType} onPixSourceTypeChange={changePixSourceType} onDelete={deleteReport} original={originals[key]} onDownloadOriginal={downloadOriginal} onFile={(file) => handleFile(key, file, key === 'pagpix' ? pixSourceType : undefined)} onFetchTrierApi={key === 'trier' && temServidor() ? fetchTrierApi : undefined} trierApiBusy={trierApiBusy} trierApiProgress={trierApiProgress} onFetchPaggpixApi={key === 'pagpix' && temServidor() ? fetchPaggpixApi : undefined} paggpixApiBusy={paggpixApiBusy} paggpixApiProgress={paggpixApiProgress} onFetchCieloApi={key === 'cielo' && temServidor() ? fetchCieloApi : undefined} cieloApiBusy={cieloApiBusy} cieloApiProgress={cieloApiProgress} />)}</section>
    {error && <div role="alert" className="error-box">{error}</div>}
    <section className="no-print controls"><div className="controls-title"><span className="section-kicker">Etapa 2</span><strong>Defina as tolerâncias</strong></div><label>Tolerância de valor (R$)<input type="number" min="0" step="0.1" value={toleranceValue} onChange={(event) => setToleranceValue(event.target.value)} /></label><label>Tolerância de horário (h)<input type="number" min="0" step="0.5" value={toleranceHours} onChange={(event) => setToleranceHours(event.target.value)} /></label><button className="primary-button" disabled={!canRun} onClick={runReconciliation}><span>Executar conciliação</span><b aria-hidden="true">→</b></button></section>
    <section className="discount-audit-controls no-print"><div className="discount-audit-heading"><span className="discount-audit-icon">%</span><div><span className="section-kicker">Auditoria da Trier</span><strong>Verificar vendas com desconto alto</strong><small>Escolha um limite por percentual ou por valor. Devoluções não entram nessa análise.</small></div></div><div className="discount-audit-form"><div className="discount-mode-toggle" role="group" aria-label="Tipo do limite de desconto"><button type="button" className={discountMode === 'percent' ? 'active' : ''} aria-pressed={discountMode === 'percent'} onClick={() => setDiscountMode('percent')}>% Percentual</button><button type="button" className={discountMode === 'value' ? 'active' : ''} aria-pressed={discountMode === 'value'} onClick={() => setDiscountMode('value')}>R$ Valor</button></div><label>{discountMode === 'percent' ? 'Desconto mínimo (%)' : 'Desconto mínimo (R$)'}<input type="number" min="0" step={discountMode === 'percent' ? '0.1' : '0.01'} value={discountMode === 'percent' ? discountPercentThreshold : discountValueThreshold} onChange={(event) => discountMode === 'percent' ? setDiscountPercentThreshold(event.target.value) : setDiscountValueThreshold(event.target.value)} /></label><button type="button" className="discount-audit-button" disabled={!files.trier} onClick={runDiscountAudit}>Verificar descontos altos <b aria-hidden="true">→</b></button></div></section>
    {discountAudit && <section className="discount-audit-results"><div className="discount-results-heading"><div><span className="section-kicker">Resultado da auditoria</span><h2>Descontos altos</h2><p>Limite aplicado: <b>{discountAudit.mode === 'percent' ? `${discountAudit.threshold.toFixed(2).replace('.', ',')}%` : formatMoney(discountAudit.threshold)}</b>. A lista está ordenada do maior desconto para o menor.</p></div><button type="button" className="discount-close no-print" onClick={() => setDiscountAudit(null)}>Fechar análise</button></div><div className="discount-kpis"><article><small>Vendas encontradas</small><strong>{highDiscountRows.length}</strong></article><article><small>Total concedido</small><strong>{formatMoney(highDiscountTotal)}</strong></article><article><small>Maior percentual</small><strong>{highDiscountMaxPercent.toFixed(2).replace('.', ',')}%</strong></article></div>{highDiscountRows.length ? <DiscountAuditTable rows={highDiscountRows} staff={staff} /> : <div className="discount-empty"><span>✓</span><div><b>Nenhuma venda ultrapassou esse limite.</b><small>Você pode reduzir o percentual ou o valor e verificar novamente.</small></div></div>}</section>}
    {output && <section className="results-section"><div className="results-heading"><span className="section-kicker">Etapa 3</span><h2>Resultado da conciliação</h2><p>Revise os indicadores e filtre cada coluna para investigar os registros.</p></div><div className="result-date-filter no-print"><label>Data<select value={resultDate} onChange={(event) => setResultDate(event.target.value)}><option value="all">Todas as datas</option>{availableDates.map((date) => <option value={date} key={date}>{date}</option>)}</select></label><label>Colaborador<select value={resultStaffId} onChange={(event) => setResultStaffId(event.target.value)}><option value="all">Todos os colaboradores</option>{resultStaffOptions.map((person) => <option value={person.id} key={person.id}>{person.name} · nº {person.trierCode}</option>)}</select></label>{(resultDate !== 'all' || resultStaffId !== 'all') && <button type="button" onClick={() => { setResultDate('all'); setResultStaffId('all') }}>Limpar filtros</button>}</div><SourceTotals resumo={resumoPorFonte(files, dateMatches)} nomeDoPix={files.pagpix?.reportType === 'stone' ? 'Stone' : 'PaggPix'} /><ResumoDoResultado percentual={totalValue ? ((matchedValue / totalValue) * 100).toFixed(1).replace('.', ',') : '0,0'} larguraDaBarra={totalValue ? (matchedValue / totalValue) * 100 : 0} conciliado={matchedValue} total={totalValue} diferenca={divergentValue} filtro={resultFilterLabel} grupos={gruposDoResumo} onAbrir={abrirAba} formatMoney={formatMoney} />
      <div className="no-print abas">{GRUPOS_DE_ABAS.map(([rotulo, chaves]) => <div className="abas-grupo" key={rotulo}><span>{rotulo}</span><div className="tab-list">{chaves.map((chave) => tabs.find(([key]) => key === chave)).filter(Boolean).map(([key, label]) => <button key={key} className={tab === key ? 'tab active' : 'tab'} onClick={() => setTab(key)}>{label}</button>)}</div></div>)}<div className="abas-grupo abas-baixar"><span>Baixar</span><div className="export-list"><button onClick={() => downloadCsv(visibleOutput, analystMarkers, staff)}>⇩ CSV</button><button onClick={() => downloadExcel(visibleOutput, analystMarkers, staff)}>⇩ Excel</button><button onClick={() => window.print()}>⇩ PDF</button></div></div></div>
      {tab === 'resumo' && <div className="summary-card">Das <b>{counts.total}</b> vendas eletrônicas da Relação de Vendas, <b className="text-green">{counts.reconciled}</b> foram conciliadas{counts.rounding > 0 && <>, <b className="text-green">{counts.rounding}</b> foram conciliadas com arredondamento de até R$ 0,05 (diferença total de <b>{formatMoney(roundingDiff)}</b>)</>}, <b className="text-amber">{counts.divergent}</b> tiveram divergência de valor dentro da tolerância e <b className="text-rust">{counts.missing}</b> não encontraram recebimento correspondente.{counts.splitPayments > 0 && <><br /><br /><b className="text-green">{counts.splitPayments}</b> venda(s) tiveram duas ou mais formas de pagamento identificadas diretamente no relatório detalhado da Trier.</>}{counts.returnedReconciled > 0 && <><br /><br /><b className="text-green">{counts.returnedReconciled}</b> venda(s) foram confirmadas manualmente como devolvidas e saíram de “Sem recebimento”.</>}{noSale.length > 0 && <><br /><br />Também foram encontrados <b className="text-rust">{noSale.length}</b> recebimentos sem venda correspondente, sendo <b>{counts.duplicates}</b> identificados como possível duplicidade.</>}{crediarioCartao.length > 0 && <><br /><br /><b className="text-green">{crediarioCartao.length}</b> recebimento(s) da Cielo, somando <b>{formatMoney(crediarioCartao.reduce((sum, row) => sum + row.valor, 0))}</b>, foram identificados como <b>Contas Recebidas Crediário (Cartão)</b> pelo Fechamento de Caixa.</>}{counts.returns > 0 && <><br /><br /><b>{counts.returns}</b> linha(s) de devolução foram identificadas no relatório Trier.</>}<br /><br />Use as abas para revisar cada grupo ou exporte a tabela final em Excel, CSV ou PDF.</div>}
      {tab === 'pendencias' && <PendingCenter cases={pendingCases} history={reconciliationHistory} staff={staff} splitSuggestionMinutes={splitSuggestionMinutes} onSimulateSplitPayments={simulateSplitPayments} onOpen={setInvestigatingCase} />}
      {tab === 'pagamento_misto' && <SalesTable key="pagamento_misto" viewKey="pagamento_misto" rows={results.filter((row) => row.sale.splitPayment)} staff={staff} onUnconcile={handleUnconcile} />}{tab === 'conciliada' && <SalesTable key="conciliada" viewKey="conciliada" rows={results.filter((row) => row.status === 'CONCILIADA')} staff={staff} onUnconcile={handleUnconcile} />}{tab === 'manuais' && <><p className="manual-tab-note">Vendas do período carregado em que você escolheu o recebimento ou a devolução. Para ver as de outros dias, busque o período.</p><SalesTable key="manuais" viewKey="manuais" rows={results.filter(ehEscolhaManual)} staff={staff} onUnconcile={handleUnconcile} onRestoreReturn={handleRestoreReturn} /></>}{tab === 'arredondamento' && <SalesTable key="arredondamento" viewKey="arredondamento" rows={results.filter((row) => row.status === 'DIVERGENCIA' && row.arredondamento)} staff={staff} onUnconcile={handleUnconcile} />}{tab === 'divergencia' && <SalesTable key="divergencia" viewKey="divergencia" rows={results.filter((row) => row.status === 'DIVERGENCIA' && !row.arredondamento)} staff={staff} onUnconcile={handleUnconcile} />}{tab === 'sem_recebimento' && <SalesTable key="sem_recebimento" viewKey="sem_recebimento" rows={results.filter((row) => row.status === 'SEM_RECEBIMENTO')} markers={analystMarkers} onSaveMarker={saveAnalystMarker} onRemoveMarker={removeAnalystMarker} onSetMarkers={setAnalystMarkerGroup} markerKind="sem_recebimento" staff={staff} onRestore={handleRestoreReconciliation} onConfirmReturn={handleConfirmReturn} onConfirmSwap={handleConfirmSwap} onRejectSwap={handleRejectSwap} />}{tab === 'devolucao' && <SalesTable key="devolucao" viewKey="devolucao" rows={results.filter((row) => ['DEVOLUCAO', 'DEVOLUCAO_CONCILIADA'].includes(row.status))} staff={staff} onRestoreReturn={handleRestoreReturn} />}{tab === 'sem_venda' && <NoSaleTable key="sem_venda" viewKey="sem_venda" rows={noSale} markers={analystMarkers} onSaveMarker={saveAnalystMarker} onRemoveMarker={removeAnalystMarker} onSetMarkers={setAnalystMarkerGroup} markerKind="sem_venda" staff={staff} onRestore={handleRestoreReconciliation} />}{tab === 'crediario_cartao' && <><ClosingCreditSummary groups={fechamentoCrediario} /><NoSaleTable key="crediario_cartao" viewKey="crediario_cartao" rows={crediarioCartao} staff={staff} /></>}
    </section>}
    {investigatingCase && <InvestigationModal entry={investigatingCase} files={files} results={results} noSale={noSale} manualReceipts={manualReceipts} toleranceHours={toleranceHours} history={reconciliationHistory} staff={staff} onClose={() => setInvestigatingCase(null)} onMatch={handleManualMatch} onUnconcile={handleUnconcile} onRestore={handleRestoreReconciliation} onConfirmReturn={handleConfirmReturn} onAddNote={handleInvestigationNote} onConfirmSwap={handleConfirmSwap} onRejectSwap={handleRejectSwap} />}
    <JanelaDeConfirmacao />
    <footer className="app-footer"><img src={assetPath('pharmamind-logo.png')} alt="PharmaMind" /><span>Conciliação segura, simples e local.</span></footer>
  </div></main>
}
