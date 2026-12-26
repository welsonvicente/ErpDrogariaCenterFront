import { parseCieloEdiArquivos } from './cieloEdi.js'

export const OPERADORES = {
  1: 'WELSON VICENTE DA SILVA',
  3: 'Rinaldo Ramos da Silva',
  4: 'José Wesley de Souza Maranhão',
  8: 'Katia Rejane do Nascimento',
  12: 'Joao Victor Dornelas de Araujo',
  13: 'Claudia Rodrigues da Silva Araújo',
  15: 'Willian Cesar Ramos de Souza',
  16: 'Deuzeni Maria da Silva',
  // Mantido para identificar corretamente relatórios históricos. O vendedor
  // não faz mais parte da equipe ativa exibida no cadastro.
  17: 'José Ramos da Silva Junior',
  19: 'Shakira Kessia Santana de Souza',
  20: 'EWERTON GABRIEL BENTO RUFINO FERREIRA',
}

export const STATUS_LABEL = {
  CONCILIADA: 'Conciliada',
  DIVERGENCIA: 'Divergência',
  SEM_RECEBIMENTO: 'Sem recebimento',
  RECEBIMENTO_SEM_VENDA: 'Recebimento sem venda',
  CREDIARIO_CARTAO: 'Crediário recebido no cartão',
  DUPLICADO: 'Duplicado',
  DEVOLUCAO: 'Devolução',
  DEVOLUCAO_CONCILIADA: 'Conciliada por devolução',
}

const DATE_RE = /(\d{2}\/\d{2}\/\d{2,4})/
const TIME_RE = /(\d{2}:\d{2})(?::\d{2})?/
const MONEY_RE = /-?\d{1,3}(?:\.\d{3})*,\d{2}/g
const OP_CODES = Object.keys(OPERADORES)
function normalizeOperatorText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
}

function sameTrierOperator(first, second) {
  const firstCode = String(first?.operador ?? '').trim()
  const secondCode = String(second?.operador ?? '').trim()
  if (firstCode && secondCode) return firstCode === secondCode

  const firstName = normalizeOperatorText(first?.operadorOriginal)
  const secondName = normalizeOperatorText(second?.operadorOriginal)
  return Boolean(firstName && secondName && firstName === secondName)
}

function operatorAliases(operator) {
  const aliases = Array.isArray(operator.pagpixAliases) ? operator.pagpixAliases : String(operator.pagpixName ?? '').split(/[,;\n]/)
  return [operator.name, ...aliases].map(normalizeOperatorText).filter(Boolean).sort((a, b) => b.length - a.length)
}

function containsOperatorAlias(text, alias) {
  return ` ${text} `.includes(` ${alias} `)
}

function inferTrierOperatorCode(row) {
  if (row.operadorOriginal) return String(row.operadorOriginal).trim()
  const raw = String(row.raw ?? '')
  const firstMoneyIndex = raw.search(/-?\d{1,3}(?:\.\d{3})*,\d{2}/)
  const beforeMoney = firstMoneyIndex >= 0 ? raw.slice(0, firstMoneyIndex) : raw
  return [...beforeMoney.matchAll(/\b\d{1,3}\b/g)].at(-1)?.[0] ?? ''
}

export function resolveOperator(row, source, operators = []) {
  if (!row) return null
  const code = String(row.operador ?? '').trim()
  const direct = operators.find((operator) => String(operator.trierCode ?? '').trim() === code)
  if (/trier/i.test(source)) {
    if (direct) return direct
    const inferredCode = inferTrierOperatorCode(row)
    return operators.find((operator) => String(operator.trierCode ?? '').trim() === inferredCode) ?? null
  }
  if (/pagg?pix/i.test(source)) {
    const searchable = normalizeOperatorText(row.operadorOriginal || row.raw)
    return operators.find((operator) => operatorAliases(operator).some((alias) => containsOperatorAlias(searchable, alias))) ?? direct ?? null
  }
  return direct ?? null
}

export async function extractPdfLines(file) {
  const pdfjsLib = await import('pdfjs-dist')
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString()
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise
  const allLines = []

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    const viewport = page.getViewport({ scale: 1 })
    const rows = new Map()

    content.items.forEach((item) => {
      // The source reports can be saved with a 90° page rotation. Converting
      // to viewport coordinates normalizes every orientation before grouping.
      const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5])
      const rowY = Math.round(y)
      const row = rows.get(rowY) ?? []
      row.push({ x, text: item.str })
      rows.set(rowY, row)
    })

    ;[...rows.entries()]
      .sort(([a], [b]) => a - b)
      .forEach(([, row]) => {
        const line = row
          .sort((a, b) => a.x - b.x)
          .map((item) => item.text)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
        if (line) allLines.push(line)
      })
  }

  return allLines
}

/**
 * Dinheiro se compara em CENTAVOS inteiros. Em decimais, 1,00 − 0,99 dá 0,010000000000000009 — maior que a tolerância
 * de 0,01 — e uma conciliação exatamente no limite era recusada (cerca de 1 em cada 5 casos nesse limite).
 */
export const toCents = (value) => Math.round(Number(value) * 100)

// Diferença de até 5 centavos entre a venda e o recebimento é arredondamento do balcão (ex.: Trier 71,99 × pago
// 72,00). Continua registrada como diferença, mas não é tratada como divergência a investigar.
export const LIMITE_ARREDONDAMENTO_CENTAVOS = 5
export const ehArredondamento = (diff) => {
  const centavos = Math.abs(toCents(diff))
  return centavos > 0 && centavos <= LIMITE_ARREDONDAMENTO_CENTAVOS
}
export const rotuloDoStatus = (row) => (row?.arredondamento ? 'Conciliada com arredondamento' : STATUS_LABEL[row?.status] ?? row?.status ?? '')
/** A tolerância em centavos; frações de centavo (ex.: 0,005) contam como "só valor exato". O 1e-6 absorve 0,29×100=28,999… */
const toleranceInCents = (tolerance) => Math.max(0, Math.floor(Number(tolerance || 0) * 100 + 1e-6))
export const withinValueTolerance = (first, second, tolerance) => Math.abs(toCents(first) - toCents(second)) <= toleranceInCents(tolerance)

function timeToMinutes(hhmm = '00:00') {
  const [hours, minutes] = hhmm.split(':').map(Number)
  return hours * 60 + minutes
}

// Stable identifiers used by the manual review action. They intentionally
// include the source row details instead of only the sale number because the
// same number can appear in a different report/date after a new import.
export function reconciliationSaleKey(sale) {
  if (!sale) return ''
  return ['sale', sale.numero, sale.data, sale.hora, sale.forma, Number(sale.valor ?? 0).toFixed(2), sale.raw ?? ''].join('|')
}

export function reconciliationReceiptKey(receipt) {
  if (!receipt) return ''
  return ['receipt', receipt.fonte ?? '', receipt.data, receipt.hora, Number(receipt.valor ?? 0).toFixed(2), receipt.tipo ?? '', receipt.bandeira ?? '', receipt.raw ?? '', ...(receipt.pixId ? [receipt.pixId] : [])].join('|')
}

/**
 * O recebimento PaggPix pode ser compatível com o canal da venda (Balcão/Delivery) de duas formas: o relatório
 * informa o canal e ele coincide, ou o recebimento veio da API do PaggPix, que NÃO informa canal nem operador
 * (`semCanal`). Nesse caso o canal não pode excluir o recebimento do pareamento; vale valor, dia e horário.
 */
export function canalCompativel(recebimento, tipoEsperado) {
  return Boolean(recebimento?.semCanal) || recebimento?.tipo === tipoEsperado
}

function parseDataHora(dataStr, horaStr) {
  if (!dataStr) return null
  let [day, month, year] = dataStr.split('/').map(Number)
  if (year < 100) year += 2000
  const [hours = 0, minutes = 0] = (horaStr ?? '').split(':').map(Number)
  return new Date(year, month - 1, day, hours, minutes)
}

function toNumber(moneyStr) {
  return moneyStr ? Number.parseFloat(moneyStr.replace(/\./g, '').replace(',', '.')) : null
}

function findAllMoney(line) {
  return [...line.matchAll(MONEY_RE)].map((match) => match[0])
}

function discountDetails(values, fallbackTotal = null) {
  const numbers = values.map((value) => typeof value === 'number' ? value : toNumber(value))
  const [valorBruto, percentualInformado, valorDescontoInformado, valorLiquido] = numbers
  const descontoValor = Number.isFinite(valorDescontoInformado) ? Math.max(0, -valorDescontoInformado) : 0
  const descontoPercentualCalculado = Number.isFinite(valorBruto) && valorBruto > 0 ? (descontoValor / valorBruto) * 100 : 0
  return {
    valorBruto: Number.isFinite(valorBruto) ? valorBruto : fallbackTotal,
    descontoPercentual: Number.isFinite(percentualInformado) && percentualInformado > 0 ? percentualInformado : descontoPercentualCalculado,
    descontoValor,
    valorLiquido: Number.isFinite(valorLiquido) ? valorLiquido : fallbackTotal,
  }
}

// Nome → código do Trier, sem depender de acento/maiúscula ("João" = "JOAO") e
// sem confundir dois vendedores com o mesmo primeiro nome (José Wesley × José Ramos).
function nomesDeOperador() {
  const porNome = Object.entries(OPERADORES).map(([code, name]) => ({ code, tokens: normalizeOperatorText(name).split(' ') }))
  return porNome.map(({ code, tokens }) => {
    const primeiroNomeRepetido = porNome.filter((o) => o.tokens[0] === tokens[0]).length > 1
    return { code, tokens, primeiroNomeRepetido }
  })
}
const NOMES_DE_OPERADOR = nomesDeOperador()

export function findOperadorCode(text) {
  const palavras = normalizeOperatorText(text).split(' ').filter(Boolean)
  const contem = (token) => palavras.includes(token)
  // 1) nome completo ou 2 primeiros nomes (resolve os "José")
  const porDoisNomes = NOMES_DE_OPERADOR.filter((o) => o.tokens.length > 1 && palavras.some((p, i) => p === o.tokens[0] && palavras[i + 1] === o.tokens[1]))
  if (porDoisNomes.length === 1) return porDoisNomes[0].code
  // 2) primeiro nome único na equipe
  const porPrimeiroNome = NOMES_DE_OPERADOR.filter((o) => !o.primeiroNomeRepetido && contem(o.tokens[0]))
  if (porPrimeiroNome.length) return porPrimeiroNome[0].code
  // 3) primeiro nome repetido, sem o sobrenome para desempatar: não adivinha
  const codigosOrdenados = [...OP_CODES].sort((x, y) => y.length - x.length)
  return codigosOrdenados.find((code) => new RegExp(`\\b${code}\\b`).test(text)) ?? null
}

function findTrierOperator(chunk, firstMoney) {
  const beforeAmounts = firstMoney ? chunk.slice(0, chunk.indexOf(firstMoney)) : chunk
  const matches = [...beforeAmounts.matchAll(new RegExp(`\\b(${[...OP_CODES].sort((a, b) => b.length - a.length).join('|')})\\b`, 'g'))]
  return matches.at(-1)?.[1] ?? findOperadorCode(beforeAmounts)
}

/**
 * Uma venda paga em mais de uma forma traz, logo abaixo dela no relatório, uma linha por forma. Só vale se as partes
 * fecham com o total da venda (±5 centavos); senão o detalhamento é descartado e a venda é tratada como um pagamento só.
 */
function finalizePayments(sales) {
  return sales.map((sale) => {
    const payments = sale.paymentBreakdown ?? []
    const total = +payments.reduce((sum, payment) => sum + payment.valor, 0).toFixed(2)
    const matchesTotal = payments.length > 0 && Math.abs(total - Math.abs(Number(sale.valor || 0))) <= 0.05
    const validPayments = matchesTotal ? payments : []
    const paymentForms = [...new Set(validPayments.map((payment) => payment.forma))]
    return {
      ...sale,
      paymentBreakdown: validPayments,
      paymentForms,
      paymentBreakdownTotal: matchesTotal ? total : null,
      splitPayment: paymentForms.length > 1,
    }
  })
}

export function parseTrierLines(lines) {
  const formas = 'CARTAO|PIX|DINHEIRO|CREDIARIO|CHEQUE'
  const parseChunk = (chunk) => {
    const head = chunk.match(new RegExp(`^(\\d{4,8})\\s+\\d{0,3}\\s*(${formas})\\b`))
    const date = chunk.match(DATE_RE)
    const time = chunk.match(TIME_RE)
    const monies = findAllMoney(chunk)
    if (!head || !date || !time || !monies.length) return null
    const valor = toNumber(monies.at(-1))
    return {
      numero: head[1],
      forma: head[2],
      operador: findTrierOperator(chunk, monies[0]),
      operadorOriginal: findTrierOperator(chunk, monies[0]),
      tele: /\bSIM\b/i.test(chunk) ? 'Sim' : '',
      isDev: /\bDev\b/i.test(chunk),
      data: date[1],
      hora: time[1],
      valor,
      ...discountDetails(monies.length >= 4 ? monies.slice(0, 4) : [], valor),
      raw: chunk.slice(0, 140),
    }
  }

  const parsePaymentLine = (raw) => {
    const line = raw.trim()
    const monies = findAllMoney(line)
    if (!monies.length) return null
    const forma = /\bPIX\b/i.test(line) ? 'PIX'
      : /\b(?:TODOS\s+OS\s+CART(?:OES|ÕES)|CARTAO|CARTÃO|VISA|MASTER(?:CARD)?|ELO|AMEX|HIPERCARD)\b/i.test(line) ? 'CARTAO'
        : /\bDINHEIRO\b/i.test(line) ? 'DINHEIRO'
          : /\b(?:CREDIARIO|CREDIÁRIO)\b/i.test(line) ? 'CREDIARIO'
            : /\bCHEQUE\b/i.test(line) ? 'CHEQUE' : null
    const valor = toNumber(monies[0])
    if (!forma || !Number.isFinite(valor) || valor <= 0) return null
    return { forma, valor, raw: line }
  }


  // A word boundary prevents the blob strategy from splitting inside a six-digit
  // sale number (for example, treating "268648" as "8648").
  const start = new RegExp(`(?=\\b\\d{4,8}\\s+\\d{0,3}\\s*(?:${formas})\\b)`)
  const fromBlob = finalizePayments(lines.join(' ').split(start).map((chunk) => parseChunk(chunk.trim())).filter(Boolean))
  const lineSales = []
  let currentSale = null
  lines.forEach((raw) => {
    const line = raw.trim()
    const sale = parseChunk(line)
    if (sale) {
      currentSale = { ...sale, paymentBreakdown: [] }
      lineSales.push(currentSale)
      return
    }
    if (!currentSale) return
    // Os itens da venda encerram o bloco de pagamentos. A quebra de página NÃO: a divisão de pagamento de uma venda que
    // fica no pé da página continua no topo da seguinte (depois do rodapé e do cabeçalho repetido), e esses textos não
    // têm forma de pagamento + valor, então passam batido. Antes a venda era zerada no rodapé e perdia o detalhe.
    if (/^C[oó]digo\s+Descri[cç][aã]o\s+Produto/i.test(line)) {
      currentSale = null
      return
    }
    const payment = parsePaymentLine(line)
    if (payment) currentSale.paymentBreakdown.push(payment)
  })
  const fromLines = finalizePayments(lineSales)
  // Prefer the reconstructed page rows whenever they cover the same report.
  // The blob includes repeated page headings such as "Vend. Dev.", which can
  // incorrectly mark the first sale on a page as a return.
  return fromLines.length >= fromBlob.length * 0.9 ? fromLines : fromBlob
}

function parseLooseNumber(value) {
  if (typeof value === 'number') return value
  const text = String(value ?? '').trim().replace(/[^\d,.-]/g, '')
  if (!text) return null
  const lastComma = text.lastIndexOf(',')
  const lastDot = text.lastIndexOf('.')
  // O último separador é o decimal: "1.234,56" (pt-BR) e "1,234.56" (en-US) leem o mesmo valor; "25,5" e "25.5" também.
  const normalized = lastComma >= 0 && lastDot >= 0
    ? lastComma > lastDot ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, '')
    : lastComma >= 0 ? text.replace(',', '.') : text
  const numeric = Number(normalized)
  return Number.isFinite(numeric) ? numeric : null
}

function findSpreadsheetColumn(headerRow, expectedLabel) {
  return headerRow.findIndex((value) => normalizeSpreadsheetLabel(value).includes(expectedLabel))
}

function findExactSpreadsheetColumn(headerRow, expectedLabel) {
  return headerRow.findIndex((value) => normalizeSpreadsheetLabel(value) === expectedLabel)
}

function findSellerColumn(headerRow) {
  return headerRow.findIndex((value) => normalizeSpreadsheetLabel(value) === 'vend')
}

const PAYMENT_FORMS = ['PIX', 'CARTAO', 'DINHEIRO', 'CREDIARIO', 'CHEQUE']
const normalizedForm = (value) => normalizeSpreadsheetLabel(value).toUpperCase()

/**
 * Entre as colunas vizinhas ao título, a que de fato guarda o valor: as exportações do Trier (XLS e XLSX) deslocam as
 * colunas de jeito diferente, então em vez de fixar a posição, confere qual vizinha tem mais células válidas.
 */
function pickColumn(headerColumn, rows, accepts) {
  if (headerColumn < 0) return -1
  let best = -1
  let bestCount = 0
  for (const offset of [0, -1, 1, -2, 2]) {
    const column = headerColumn + offset
    if (column < 0) continue
    const count = rows.reduce((total, row) => total + (accepts(row[column]) ? 1 : 0), 0)
    if (count > bestCount) { best = column; bestCount = count }
  }
  return best
}

const numeric = (cell) => parseLooseNumber(cell) !== null && String(cell ?? '').trim() !== ''

/**
 * Lê a tabela de vendas do relatório detalhado do Trier (matriz de células). Cada venda é uma linha com número,
 * condição, data, hora, vendedor e totais; logo abaixo vêm as formas de pagamento (e os itens, que são ignorados).
 */
export function parseTrierTable(values) {
  const labels = { sale: 'num venda', payment: 'cond pagto', date: 'emissao', time: 'hora', total: 'total liquido' }
  for (let headerIndex = 0; headerIndex < values.length; headerIndex += 1) {
    const headerRow = values[headerIndex]
    const headerColumns = Object.fromEntries(Object.entries(labels).map(([key, label]) => [key, findSpreadsheetColumn(headerRow, label)]))
    if (Object.values(headerColumns).some((column) => column < 0)) continue

    const below = values.slice(headerIndex + 1)
    // Linha de venda = tem data E hora (as linhas de itens e de pagamento não têm) — e o número da venda, em alguma coluna vizinha.
    const dated = below.filter((row) => row.some((cell) => DATE_RE.test(String(cell))) && row.some((cell) => TIME_RE.test(String(cell))))
    const saleColumn = pickColumn(headerColumns.sale, dated, (cell) => /^\d{4,8}$/.test(String(cell ?? '').trim()))
    if (saleColumn < 0) continue
    const saleRows = new Set(dated.filter((row) => /^\d{4,8}$/.test(String(row[saleColumn] ?? '').trim())))
    const sales = [...saleRows]

    const columns = {
      sale: saleColumn,
      payment: pickColumn(headerColumns.payment, sales, (cell) => PAYMENT_FORMS.includes(normalizedForm(cell))),
      date: pickColumn(headerColumns.date, sales, (cell) => DATE_RE.test(String(cell ?? ''))),
      time: pickColumn(headerColumns.time, sales, (cell) => TIME_RE.test(String(cell ?? ''))),
      total: pickColumn(headerColumns.total, sales, numeric),
      type: pickColumn(findSpreadsheetColumn(headerRow, 'tipo'), sales, (cell) => /^dev/i.test(String(cell ?? '').trim())),
      delivery: pickColumn(findSpreadsheetColumn(headerRow, 'tele'), sales, (cell) => /^sim$/i.test(String(cell ?? '').trim())),
      operator: pickColumn(findSellerColumn(headerRow), sales, (cell) => /^\d{1,3}$/.test(String(cell ?? '').trim())),
      gross: pickColumn(findSpreadsheetColumn(headerRow, 'vlr bruto'), sales, numeric),
      discountPercent: pickColumn(findExactSpreadsheetColumn(headerRow, 'desc'), sales, numeric),
      discountValue: pickColumn(findSpreadsheetColumn(headerRow, 'vlr desc'), sales, numeric),
      liquid: pickColumn(findSpreadsheetColumn(headerRow, 'vlr liquido'), sales, numeric),
    }
    if (columns.payment < 0 || columns.date < 0 || columns.time < 0 || columns.total < 0) continue

    // Cabeçalho das formas de pagamento (a linha de título logo depois: "Forma Pagto | Valor | Moeda ou Cartão").
    let paymentColumns = null
    for (const row of values.slice(headerIndex + 1, headerIndex + 6)) {
      const formColumn = row.findIndex((cell) => normalizeSpreadsheetLabel(cell) === 'forma pagto')
      if (formColumn < 0) continue
      paymentColumns = {
        form: formColumn,
        value: row.findIndex((cell) => normalizeSpreadsheetLabel(cell) === 'valor'),
        currency: row.findIndex((cell) => normalizeSpreadsheetLabel(cell) === 'moeda ou cartao'),
      }
      break
    }

    const rows = []
    let current = null
    for (const sourceRow of below) {
      if (saleRows.has(sourceRow)) {
        const forma = normalizedForm(sourceRow[columns.payment])
        const valor = parseLooseNumber(sourceRow[columns.total])
        const data = String(sourceRow[columns.date] ?? '').trim()
        const hora = String(sourceRow[columns.time] ?? '').trim()
        current = null
        if (!PAYMENT_FORMS.includes(forma) || !DATE_RE.test(data) || !TIME_RE.test(hora) || valor === null) continue
        const operator = String(sourceRow[columns.operator] ?? '').trim()
        current = {
          numero: String(sourceRow[columns.sale]).trim(),
          forma,
          operador: OP_CODES.includes(operator) ? operator : findOperadorCode(operator),
          operadorOriginal: operator,
          tele: /^sim$/i.test(String(sourceRow[columns.delivery] ?? '').trim()) ? 'Sim' : '',
          isDev: /\bdev\b/i.test(String(sourceRow[columns.type] ?? '')),
          data: DATE_RE.exec(data)?.[1] ?? data,
          hora: TIME_RE.exec(hora)?.[1] ?? hora,
          valor,
          ...discountDetails([parseLooseNumber(sourceRow[columns.gross]), parseLooseNumber(sourceRow[columns.discountPercent]), parseLooseNumber(sourceRow[columns.discountValue]), parseLooseNumber(sourceRow[columns.liquid])], valor),
          raw: sourceRow.filter((value) => String(value ?? '').trim() !== '').join(' ').slice(0, 140),
          paymentBreakdown: [],
        }
        rows.push(current)
        continue
      }
      if (!current || !paymentColumns || paymentColumns.value < 0) continue
      let forma = normalizedForm(sourceRow[paymentColumns.form])
      const valor = parseLooseNumber(sourceRow[paymentColumns.value])
      if (!PAYMENT_FORMS.includes(forma) || valor === null || valor <= 0) continue
      // "CARTAO" com moeda/cartão "PIX" é um PIX recebido na maquininha/QR: conta como PIX.
      if (forma === 'CARTAO' && paymentColumns.currency >= 0 && normalizedForm(sourceRow[paymentColumns.currency]) === 'PIX') forma = 'PIX'
      current.paymentBreakdown.push({ forma, valor, raw: sourceRow.filter((value) => String(value ?? '').trim() !== '').join(' ') })
    }
    if (rows.length) return finalizePayments(rows)
  }
  return []
}

export async function parseTrierSpreadsheet(file) {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true })
  for (const sheetName of workbook.SheetNames) {
    const rows = parseTrierTable(XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', raw: false, blankrows: false }))
    if (rows.length) return rows
  }
  throw new Error('Nao encontrei uma tabela de vendas Trier valida nesta planilha.')
}

/**
 * Divide o período `de`..`ate` (aaaa-mm-dd, inclusive) em blocos de até `tamanho` dias. `null` se o período for
 * inválido, ao contrário ou maior que `maximoDias` (o servidor só aceita 7 dias por consulta, e a sessão salva tem limite de tamanho).
 */
export function diasEmBlocos(de, ate, tamanho = 7, maximoDias = 14) {
  const meioDia = (texto) => (/^\d{4}-\d{2}-\d{2}$/.test(String(texto ?? '')) ? Date.parse(`${texto}T12:00:00Z`) : NaN)
  const inicio = meioDia(de)
  const fim = meioDia(ate)
  if (Number.isNaN(inicio) || Number.isNaN(fim) || fim < inicio) return null
  const dias = Math.round((fim - inicio) / 86_400_000) + 1
  if (dias > maximoDias) return null
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
  const blocos = []
  for (let primeiro = 0; primeiro < dias; primeiro += tamanho) {
    blocos.push({ de: iso(inicio + primeiro * 86_400_000), ate: iso(inicio + Math.min(primeiro + tamanho, dias) * 86_400_000 - 86_400_000) })
  }
  return blocos
}

/**
 * Vendas lidas direto do Trier (`GET /api/conciliador/trier/vendas`), no mesmo formato que sai do relatório detalhado.
 * O PIX/cartão de cada venda vem das parcelas do Trier (`pagamentos`); o que sobra do total é dinheiro.
 */
export function parseTrierApi(vendas) {
  const rows = (vendas ?? []).map((venda) => {
    const operatorOriginal = String(venda.operador ?? '').trim()
    const valor = Number(venda.valor)
    const hora = TIME_RE.exec(String(venda.hora ?? ''))?.[1] ?? String(venda.hora ?? '')
    const data = DATE_RE.exec(String(venda.data ?? ''))?.[1] ?? String(venda.data ?? '')
    const pagamentos = (venda.pagamentos ?? []).map((pagamento) => ({ forma: pagamento.forma, valor: Number(pagamento.valor), raw: `${pagamento.forma} ${Number(pagamento.valor).toFixed(2)}` }))
    return {
      numero: String(venda.numero),
      forma: venda.forma,
      operador: OP_CODES.includes(operatorOriginal) ? operatorOriginal : findOperadorCode(operatorOriginal),
      operadorOriginal: operatorOriginal,
      tele: venda.tele === 'Sim' ? 'Sim' : '',
      isDev: Boolean(venda.isDev),
      data,
      hora,
      valor,
      valorBruto: Number.isFinite(Number(venda.valorBruto)) ? Number(venda.valorBruto) : valor,
      descontoPercentual: Number(venda.descontoPercentual) || 0,
      descontoValor: Number(venda.descontoValor) || 0,
      valorLiquido: Number.isFinite(Number(venda.valorLiquido)) ? Number(venda.valorLiquido) : valor,
      raw: `API Trier ${venda.numero} ${venda.forma}${venda.isDev ? ' Dev' : ''} ${data} ${hora} ${valor.toFixed(2)}${venda.numeroOrigem ? ` (origem ${venda.numeroOrigem})` : ''}`,
      paymentBreakdown: pagamentos,
    }
  })
  return finalizePayments(rows)
}

export function findHighDiscountSales(sales, mode = 'percent', threshold = 0) {
  const safeThreshold = Math.max(0, Number(threshold) || 0)
  const metric = mode === 'value' ? 'descontoValor' : 'descontoPercentual'
  return sales
    .filter((sale) => !sale.isDev && Number(sale.descontoValor) > 0.005 && Number(sale[metric]) >= safeThreshold)
    .sort((first, second) => Number(second[metric]) - Number(first[metric]) || Number(second.descontoValor) - Number(first.descontoValor))
}

export function parsePagPixLines(lines) {
  return lines.flatMap((raw) => {
    const line = raw.trim()
    const date = line.match(/(\d{2}\/\d{2}\/\d{4}),?\s*(\d{2}:\d{2}(?::\d{2})?)/)
    const money = line.match(/R\$\s*(-?[\d.,]+)/i)
    if (!date || !money) return []
    const status = /\bPAGO\b/i.test(line) ? 'PAGO'
      : /EXPIRAD/i.test(line) ? 'EXPIRADA'
        : /PENDENTE/i.test(line) ? 'PENDENTE'
          : /CANCELAD/i.test(line) ? 'CANCELADA' : null
    const tipo = /\bdelivery\b/i.test(line) ? 'Delivery' : /\bbalc[aã]o\b/i.test(line) ? 'Balcao' : null
    return [{ data: date[1], hora: date[2], operador: findOperadorCode(line), operadorOriginal: '', tipo, status, valor: toNumber(money[1]), raw: line }]
  })
}

function normalizeStoneDate(value) {
  const match = String(value ?? '').match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/)
  if (!match) return String(value ?? '')
  const year = match[3].length === 2 ? `20${match[3]}` : match[3]
  return `${match[1]}/${match[2]}/${year}`
}

function estimateStonePaggPixGross(netValue) {
  // O extrato Stone registra o repasse da PaggPix já descontado em 0,5%.
  // Reconstituir o bruto permite comparar com o valor lançado na Trier, mas o
  // crédito bancário original continua preservado em valorCreditado.
  return +(Number(netValue || 0) / 0.995).toFixed(2)
}

export function parseStoneLines(lines) {
  const rows = []
  const transactionLine = /^(\d{2}\/\d{2}\/\d{2,4})\s+Entrada\b/i
  const previousBoundary = /^(?:DATA\s+TIPO|Per[ií]odo:|P[aá]gina\s+\d+|Extrato de conta corrente|Transfer[eê]ncia\s*\|\s*Pix)/i
  const institutionText = /\b(?:NU\s+PAGAMENTOS|BANCO|PAGAMENTOS?|INSTITUI[CÇ][AÃ]O|RECARGAPAY|STONE|CAIXA\s+ECONOMICA|EF[IÍ]\s+S\.?A\.?)\b/i

  lines.forEach((raw, index) => {
    const line = raw.trim()
    const date = line.match(transactionLine)
    if (!date) return

    const nextLines = lines.slice(index + 1, index + 5)
    if (!nextLines.some((item) => /Transfer[eê]ncia\s*\|\s*Pix/i.test(item))) return

    const monies = findAllMoney(line)
    if (monies.length < 2) return
    const valorCreditado = toNumber(monies[0])
    if (!Number.isFinite(valorCreditado) || valorCreditado <= 0) return

    const descriptorLines = []
    for (let cursor = index - 1; cursor >= Math.max(0, index - 4); cursor -= 1) {
      const descriptor = lines[cursor].trim()
      if (!descriptor || previousBoundary.test(descriptor) || transactionLine.test(descriptor)) break
      descriptorLines.unshift(descriptor)
    }
    const entryIndex = line.search(/Entrada/i)
    const moneyIndex = line.indexOf('R$', entryIndex)
    const inlineDescriptor = entryIndex >= 0 && moneyIndex > entryIndex ? line.slice(entryIndex + 'Entrada'.length, moneyIndex).trim() : ''
    const descriptorText = [...descriptorLines, inlineDescriptor].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
    const isPaggPix = /\bPAGGPIX\b/i.test(descriptorText)
    const nameParts = [...descriptorLines, inlineDescriptor]
      .map((part) => {
        const cleanPart = part.trim()
        const institutionIndex = cleanPart.search(institutionText)
        return (institutionIndex >= 0 ? cleanPart.slice(0, institutionIndex) : cleanPart).trim()
      })
      .filter((part) => part && !/\bPAGGPIX\b/i.test(part))
    const contraparte = isPaggPix ? 'PAGGPIX GESTAO DE RECEBIVEIS' : nameParts.join(' ').replace(/\s+/g, ' ').trim() || 'PIX direto não identificado'
    const valor = isPaggPix ? estimateStonePaggPixGross(valorCreditado) : valorCreditado

    rows.push({
      data: normalizeStoneDate(date[1]),
      hora: '',
      status: 'PAGO',
      forma: 'PIX',
      fonte: 'Stone',
      tipo: isPaggPix ? 'PaggPix' : 'PIX direto',
      origemStone: isPaggPix ? 'PaggPix' : 'Pix direto',
      contraparte,
      valor,
      valorCreditado,
      tarifaEstimada: isPaggPix ? +(valor - valorCreditado).toFixed(2) : 0,
      semHorario: true,
      raw: [...descriptorLines, line, ...nextLines.slice(0, nextLines.findIndex((item) => /Transfer[eê]ncia\s*\|\s*Pix/i.test(item)) + 1)].join(' ').replace(/\s+/g, ' ').trim(),
    })
  })

  return rows
}

function normalizeSpreadsheetLabel(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function readSpreadsheetCell(cell) {
  if (!cell) return ''
  if (cell.text && cell.text !== '-') return cell.text.trim()
  return cell.value === null || cell.value === undefined || cell.value === '-' ? '' : String(cell.value).trim()
}

function parseSpreadsheetNumber(cell) {
  if (typeof cell?.value === 'number') return cell.value
  const text = readSpreadsheetCell(cell)
  if (!text) return null
  if (text.includes(',')) return toNumber(text)
  const value = Number(text.replace(/[^\d.-]/g, ''))
  return Number.isFinite(value) ? value : null
}

function parseSpreadsheetDateTime(value) {
  const match = String(value ?? '').match(/(\d{2}\/\d{2}\/\d{2,4})\s*,?\s*(\d{2}:\d{2}(?::\d{2})?)/)
  return match ? { data: match[1], hora: match[2] } : null
}

export async function parsePagPixSpreadsheet(file) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())

  const headers = {
    createdAt: 'data criacao brasilia gmt 3',
    type: 'tipo',
    operator: 'operador',
    status: 'status',
    value: 'valor transacao',
  }
  let sheet
  let columns
  for (const candidate of workbook.worksheets) {
    const foundColumns = {}
    candidate.getRow(1).eachCell({ includeEmpty: false }, (cell, columnNumber) => {
      foundColumns[normalizeSpreadsheetLabel(readSpreadsheetCell(cell))] = columnNumber
    })
    if (Object.values(headers).every((header) => foundColumns[header])) {
      sheet = candidate
      columns = foundColumns
      break
    }
  }
  if (!sheet) throw new Error('Nao encontrei as colunas PaggPix esperadas: data criacao (Brasilia), tipo, operador, status e valor transacao.')

  const rows = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber)
    const dateTime = parseSpreadsheetDateTime(readSpreadsheetCell(row.getCell(columns[headers.createdAt])))
    const valor = parseSpreadsheetNumber(row.getCell(columns[headers.value]))
    if (!dateTime || valor === null) continue
    const type = readSpreadsheetCell(row.getCell(columns[headers.type]))
    const operator = readSpreadsheetCell(row.getCell(columns[headers.operator]))
    const status = readSpreadsheetCell(row.getCell(columns[headers.status])).toUpperCase()
    const liquido = columns['valor recebido'] ? parseSpreadsheetNumber(row.getCell(columns['valor recebido'])) : null
    rows.push({
      ...dateTime,
      operador: findOperadorCode(operator),
      operadorOriginal: operator,
      tipo: /^delivery$/i.test(type) ? 'Delivery' : /^balc[a-z]+o$/i.test(type) ? 'Balcao' : type,
      status,
      valor,
      ...(liquido === null ? {} : { valorLiquido: liquido }),
      raw: `${dateTime.data}, ${dateTime.hora} ${type} ${operator} ${status} R$ ${valor.toFixed(2)}`,
    })
  }
  return rows
}

/** Recebimentos que o servidor trouxe da API do PaggPix (já pagos, com data/hora de Brasília) no formato do relatório. */
export function parsePaggpixApi(recebimentos) {
  return (recebimentos ?? [])
    .map((item) => {
      const valor = Number(item.valor)
      const data = DATE_RE.exec(String(item.data ?? ''))?.[1] ?? ''
      const hora = TIME_RE.exec(String(item.hora ?? ''))?.[1] ?? String(item.hora ?? '')
      return {
        data,
        hora,
        operador: null,
        operadorOriginal: '',
        tipo: '',
        semCanal: true,
        status: 'PAGO',
        valor,
        ...(item.valorLiquido == null ? {} : { valorLiquido: Number(item.valorLiquido) }),
        pixId: String(item.pixId ?? ''),
        raw: `${data}, ${hora} PIX PaggPix (API) R$ ${Number.isFinite(valor) ? valor.toFixed(2) : item.valor}${item.pixId ? ` ${item.pixId}` : ''}`,
      }
    })
    .filter((row) => row.data && Number.isFinite(row.valor))
    .sort((a, b) => a.data.split('/').reverse().join('').localeCompare(b.data.split('/').reverse().join('')) || a.hora.localeCompare(b.hora))
}

export function parseCieloLines(lines) {
  return lines.flatMap((raw) => {
    const line = raw.trim()
    const date = line.match(DATE_RE)
    const time = line.match(TIME_RE)
    const money = line.match(/R\$\s*(-?[\d.,]+)/i)
    if (!date || !money) return []
    const status = /N[ÃA]O\s*APROVADA/i.test(line) ? 'NAO_APROVADA'
      : /APROVADA/i.test(line) ? 'APROVADA'
        : /CANCELADA/i.test(line) ? 'CANCELADA' : null
    const isPix = /\bPIX\b/i.test(line)
    const bandeira = line.match(/\b(VISA|MASTER(?:CARD)?|ELO|AMEX|HIPERCARD|DINERS)\b/i)
    const parcelas = line.match(/\b(0[1-9]|[1-9])\b(?=\s+(?:VISA|MASTER(?:CARD)?|ELO|AMEX|HIPERCARD|DINERS))/i)
    const tipo = isPix ? 'PIX' : /D[ÉE]BITO/i.test(line) ? 'Débito' : /CR[ÉE]DITO/i.test(line) ? 'Crédito' : ''
    return [{
      data: date[1], hora: time?.[1] ?? '', valor: toNumber(money[1]),
      forma: isPix ? 'PIX' : 'CARTAO',
      tipo, bandeira: isPix ? 'PIX' : bandeira?.[1].toUpperCase() ?? '', parcelas: parcelas?.[1] ?? '1', status, raw: line,
    }]
  })
}

/** Lê um CSV (aspas, separador ";" ou ","). */
function parseCsv(text, delimiter) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') { if (text[index + 1] === '"') { cell += '"'; index += 1 } else quoted = false } else cell += char
    } else if (char === '"') quoted = true
    else if (char === delimiter) { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += char
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}

/** O CSV da Cielo vem em Windows-1252 (acentos); se não for UTF-8 válido, decodifica como Windows-1252. */
function decodeCsvBytes(buffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '') }
  catch { return new TextDecoder('windows-1252').decode(buffer) }
}

/**
 * Lê o relatório "Vendas — histórico detalhe" da Cielo exportado em CSV/planilha. Vale o VALOR BRUTO da venda (é o que
 * a Trier lança), não o líquido depois da taxa. Cada linha vira o mesmo formato que a leitura do PDF produz.
 */
export function parseCieloTable(values) {
  const find = (row, label) => row.findIndex((cell) => normalizeSpreadsheetLabel(cell) === label)
  const headerIndex = values.findIndex((row) => find(row, 'data da venda') >= 0 && find(row, 'valor bruto') >= 0 && find(row, 'status da venda') >= 0)
  if (headerIndex < 0) return []
  const header = values[headerIndex]
  const col = Object.fromEntries(Object.entries({
    date: 'data da venda', time: 'hora da venda', form: 'forma de pagamento', brand: 'bandeira', gross: 'valor bruto', net: 'valor liquido', status: 'status da venda',
    entry: 'tipo de lancamento', nsu: 'nsu doc', auth: 'codigo de autorizacao', pix: 'id pix',
  }).map(([key, label]) => [key, find(header, label)]))
  const text = (row, key) => (col[key] >= 0 ? String(row[col[key]] ?? '').trim() : '')

  return values.slice(headerIndex + 1).flatMap((row) => {
    const data = DATE_RE.exec(text(row, 'date'))?.[1]
    const valor = parseLooseNumber(text(row, 'gross'))
    if (!data || valor === null) return []
    const hora = TIME_RE.exec(text(row, 'time'))?.[1] ?? ''
    const liquido = text(row, 'net') ? parseLooseNumber(text(row, 'net')) : null
    const form = text(row, 'form')
    const entry = text(row, 'entry')
    const brand = text(row, 'brand')
    const isPix = /\bpix\b/i.test(`${form} ${brand} ${entry}`) || Boolean(text(row, 'pix'))
    const statusText = normalizeSpreadsheetLabel(text(row, 'status'))
    const status = /cancel|estorn|chargeback/.test(`${statusText} ${normalizeSpreadsheetLabel(entry)}`) ? 'CANCELADA'
      : /nao aprov|negad|recusad/.test(statusText) ? 'NAO_APROVADA'
        : /aprovad/.test(statusText) ? 'APROVADA' : null
    const installments = /(\d{1,2})\s*x\b/i.exec(form)?.[1]
    return [{
      data, hora, valor,
      ...(liquido === null ? {} : { valorLiquido: liquido }),
      forma: isPix ? 'PIX' : 'CARTAO',
      tipo: isPix ? 'PIX' : /d[eé]bito/i.test(`${form} ${entry}`) ? 'Débito' : /cr[eé]dito/i.test(`${form} ${entry}`) ? 'Crédito' : '',
      bandeira: isPix ? 'PIX' : brand.toUpperCase(),
      parcelas: installments ? String(Number(installments)) : '1',
      status,
      raw: `${data} ${hora} ${form} ${brand} R$ ${valor.toFixed(2).replace('.', ',')} NSU ${text(row, 'nsu')} Aut ${text(row, 'auth')}`.replace(/\s+/g, ' ').trim(),
    }]
  })
}

export function parseCieloCsv(text) {
  const firstLines = text.split(/\r?\n/)
  const headerLine = firstLines.find((line) => /data da venda/i.test(line) && /valor bruto/i.test(line)) ?? ''
  const delimiter = (headerLine.match(/;/g) ?? []).length >= (headerLine.match(/,/g) ?? []).length ? ';' : ','
  return parseCieloTable(parseCsv(text, delimiter))
}

/** Cielo em CSV, XLS ou XLSX (o que a Cielo exporta em "Vendas > histórico detalhe"). */
export async function parseCieloFile(file) {
  if (/\.csv$/i.test(file.name)) {
    const rows = parseCieloCsv(decodeCsvBytes(await file.arrayBuffer()))
    if (!rows.length) throw new Error('Nao encontrei as colunas da Cielo (data da venda, valor bruto, status da venda) neste CSV.')
    return rows
  }
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true })
  for (const sheetName of workbook.SheetNames) {
    const rows = parseCieloTable(XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', raw: false, blankrows: false }))
    if (rows.length) return rows
  }
  throw new Error('Nao encontrei as colunas da Cielo (data da venda, valor bruto, status da venda) nesta planilha.')
}

/**
 * Arquivos do Extrato Eletrônico (EDI) da Cielo, .TXT: CIELO03 (cartão) e CIELO16 (Pix), um ou vários dias de uma vez.
 * Devolve as linhas no mesmo formato do relatório de vendas e o que foi ignorado (ajustes, devoluções), para avisar a pessoa.
 */
export async function parseCieloEdiFiles(files) {
  const arquivos = await Promise.all(files.map(async (file) => ({ nome: file.name, texto: new TextDecoder('windows-1252').decode(await file.arrayBuffer()) })))
  const { rows, ignorados } = parseCieloEdiArquivos(arquivos)
  if (!rows.length) throw new Error('Os arquivos da Cielo não trazem nenhuma venda.')
  return { rows, ignorados }
}

/**
 * Arquivos que vieram direto da API da Cielo. Eles são pedidos com alguns dias de folga, então aqui ficam só as vendas
 * feitas em `de`..`ate` (aaaa-mm-dd), e são listados os dias que ficaram sem nenhuma venda.
 */
export function parseCieloApi(arquivos, de, ate) {
  const { rows } = parseCieloEdiArquivos(arquivos ?? [])
  const iso = (row) => row.data.split('/').reverse().join('-')
  const doPeriodo = rows.filter((row) => iso(row) >= de && iso(row) <= ate)
  const comVenda = new Set(doPeriodo.map(iso))
  const diasSemVendas = []
  for (let instante = Date.parse(`${de}T12:00:00Z`); instante <= Date.parse(`${ate}T12:00:00Z`); instante += 86_400_000) {
    const dia = new Date(instante).toISOString().slice(0, 10)
    if (!comVenda.has(dia)) diasSemVendas.push(dia)
  }
  return { rows: doPeriodo, diasSemVendas }
}

const centavosDe = (valor) => Math.round(Number(valor || 0) * 100)
const periodoDe = (rows) => {
  const ordem = (data) => data.split('/').reverse().join('')
  const datas = [...new Set(rows.map((row) => row.data).filter(Boolean))].sort((a, b) => ordem(a).localeCompare(ordem(b)))
  return datas.length > 1 ? `${datas[0]} a ${datas.at(-1)}` : datas[0] ?? ''
}
const somar = (rows, campo = 'valor') => rows.reduce((total, row) => total + centavosDe(row[campo]), 0) / 100

/** Bruto, líquido e taxa de uma fonte de recebimentos. O líquido só aparece se TODAS as linhas o informarem. */
function totaisDeRecebimentos(rows, statusValido) {
  const validos = rows.filter((row) => !row.status || row.status === statusValido)
  if (!validos.length) return null
  const bruto = somar(validos)
  const liquido = validos.every((row) => Number.isFinite(row.valorLiquido)) ? somar(validos, 'valorLiquido') : null
  const pix = validos.filter((row) => row.forma === 'PIX')
  const cartao = validos.filter((row) => row.forma === 'CARTAO')
  return {
    periodo: periodoDe(validos), quantidade: validos.length, bruto, liquido,
    taxa: liquido === null ? null : (centavosDe(bruto) - centavosDe(liquido)) / 100,
    pix: somar(pix), quantidadePix: pix.length, cartao: somar(cartao), quantidadeCartao: cartao.length,
  }
}

/**
 * Quanto cada fonte trouxe, antes de qualquer cruzamento: as vendas da Trier (todas as formas de pagamento, com as
 * devoluções à parte) e o bruto/líquido do PaggPix (ou Stone) e da Cielo. `dataIncluida` é o filtro de data da tela.
 */
export function resumoPorFonte(files, dataIncluida = () => true) {
  const doFiltro = (chave) => (files?.[chave]?.rows ?? []).filter((row) => dataIncluida(row.data))
  const trier = doFiltro('trier')
  const vendas = trier.filter((row) => !row.isDev)
  const devolucoes = trier.filter((row) => row.isDev)
  const porForma = { PIX: 0, CARTAO: 0, outros: 0 }
  for (const venda of vendas) {
    // venda paga em mais de uma forma: cada parte vai para a sua
    const partes = venda.paymentBreakdown?.length ? venda.paymentBreakdown : [{ forma: venda.forma, valor: venda.valor }]
    for (const parte of partes) porForma[parte.forma === 'PIX' || parte.forma === 'CARTAO' ? parte.forma : 'outros'] += centavosDe(parte.valor)
  }
  return {
    trier: trier.length ? {
      periodo: periodoDe(trier), quantidade: vendas.length, total: somar(vendas),
      pix: porForma.PIX / 100, cartao: porForma.CARTAO / 100, outros: porForma.outros / 100,
      quantidadeDevolucoes: devolucoes.length, devolucoes: Math.abs(somar(devolucoes)),
    } : null,
    pagpix: totaisDeRecebimentos(doFiltro('pagpix'), 'PAGO'),
    cielo: totaisDeRecebimentos(doFiltro('cielo'), 'APROVADA'),
  }
}

export function parseFechamentoLines(lines) {
  const periodLine = lines.find((line) => /PER[IÍ]ODO/i.test(line) && DATE_RE.test(line))
  const reportDate = periodLine?.match(DATE_RE)?.[1] ?? lines.find((line) => DATE_RE.test(line))?.match(DATE_RE)?.[1] ?? ''
  const pattern = /CONTAS\s+RECEBIDAS\s+CREDI[AÁ]RIO\s*\(\s*CART[AÃ]O\s*\)\s*:\s*(-?[\d.]+,\d{2})/i
  const seen = new Set()
  return lines.flatMap((raw) => {
    const match = raw.match(pattern)
    if (!match) return []
    const valor = toNumber(match[1])
    const signature = `${reportDate}|${valor}`
    if (!Number.isFinite(valor) || valor <= 0 || seen.has(signature)) return []
    seen.add(signature)
    return [{
      data: reportDate,
      hora: '',
      valor,
      tipo: 'Crediário (Cartão)',
      status: 'INFORMADO',
      raw: raw.trim(),
    }]
  })
}

function manualReviewDateKey(value) {
  const [day = '', month = '', rawYear = ''] = String(value ?? '').trim().split('/')
  if (!day || !month || !rawYear) return ''
  const year = rawYear.length === 2 ? `20${rawYear}` : rawYear
  return `${year.padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

function cieloReceiptIsPix(receipt) {
  return receipt?.forma === 'PIX' || receipt?.tipo === 'PIX' || /\bPIX\b/i.test(receipt?.raw || '')
}

// A revisão manual precisa enxergar todas as fontes da mesma data, mesmo se a
// forma informada na Trier estiver errada. Essa função não participa do
// pareamento automático; ela apenas prepara as opções que o analista poderá
// escolher conscientemente na investigação.
export function receiptsForManualReview(files, sale) {
  if (!sale) return []
  const saleDate = manualReviewDateKey(sale.data)
  return [
    ...(files.pagpix?.rows ?? []).map((item) => ({ ...item, fonte: item.fonte || 'PaggPix', forma: 'PIX' })),
    ...(files.cielo?.rows ?? []).map((item) => cieloReceiptIsPix(item)
      ? { ...item, fonte: 'Cielo', forma: 'PIX', tipo: item.tipo || 'PIX', bandeira: item.bandeira || 'PIX' }
      : { ...item, fonte: 'Cielo', forma: 'CARTAO' }),
  ].filter((item) => ['PAGO', 'APROVADA'].includes(item.status) && manualReviewDateKey(item.data) === saleDate)
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function betterClosingSubset(candidate, current, targetCents) {
  if (!current) return true
  const candidateDifference = Math.abs(candidate.sum - targetCents)
  const currentDifference = Math.abs(current.sum - targetCents)
  if (candidateDifference !== currentDifference) return candidateDifference < currentDifference
  if (candidate.usedValue !== current.usedValue) return candidate.usedValue < current.usedValue
  if (candidate.usedCount !== current.usedCount) return candidate.usedCount < current.usedCount
  return candidate.items.length < current.items.length
}

function findClosingReceiptSubset(receipts, target, toleranceValue) {
  const targetCents = Math.round(Number(target) * 100)
  const toleranceCents = Math.max(0, Math.round(Number(toleranceValue || 0) * 100))
  if (!targetCents) return []
  const maximum = targetCents + toleranceCents
  const states = new Map([[0, { sum: 0, items: [], usedValue: 0, usedCount: 0 }]])
  receipts.forEach((receipt) => {
    const cents = Math.round(Number(receipt.valor) * 100)
    if (cents <= 0 || cents > maximum) return
    const previousStates = [...states.values()].sort((first, second) => second.sum - first.sum)
    previousStates.forEach((state) => {
      const sum = state.sum + cents
      if (sum > maximum) return
      const candidate = {
        sum,
        items: [...state.items, receipt],
        usedValue: state.usedValue + (receipt.used ? cents : 0),
        usedCount: state.usedCount + (receipt.used ? 1 : 0),
      }
      if (betterClosingSubset(candidate, states.get(sum), targetCents)) states.set(sum, candidate)
    })
  })
  let best = null
  states.forEach((state) => {
    if (state.items.length && Math.abs(state.sum - targetCents) <= toleranceCents && betterClosingSubset(state, best, targetCents)) best = state
  })
  return best?.items ?? []
}

// ---- cartão trocado por Pix na maquininha ----
// O cliente pede cartão e paga no QR Code Pix da Cielo; a Trier fica como cartão. Como venda no cartão não recebe Pix
// sozinha, esse Pix acabava em outra venda Pix de valor parecido. Aqui ele é só sugerido (e fica reservado) até o
// analista confirmar ou recusar.
const TROCA_DIFERENCA_MAXIMA = 0.05
const TROCA_MINUTOS_ANTES = 10
/** Um Pix já ligado a uma venda com o valor exato e até este intervalo não é questionado. */
const TROCA_MINUTOS_PAR_FIRME = 30

function sugerirTrocas({ results, semVenda }, toleranceHours, recusas) {
  const centavos = (a, b) => Math.round(Math.abs(Number(a) - Number(b)) * 100)
  const cartoes = results.filter((row) => row.status === 'SEM_RECEBIMENTO' && row.sale && row.sale.forma === 'CARTAO' && !row.sale.splitPayment && !row.manualUnmatch)
  if (!cartoes.length) return new Map()
  const pixDaMaquininha = (item) => item?.fonte === 'Cielo' && item.forma === 'PIX'
  const disponiveis = [
    ...semVenda.filter(pixDaMaquininha).map((receipt) => ({ receipt, dono: null })),
    ...results.filter((row) => row.sale?.forma === 'PIX' && !row.manualMatch && !row.sale.splitPayment && pixDaMaquininha(row.recebimento)).map((row) => ({ receipt: row.recebimento, dono: row.sale })),
  ]
  const janela = (Number(toleranceHours) || 0) * 60
  const pares = []
  for (const { sale } of cartoes) {
    for (const { receipt, dono } of disponiveis) {
      const diferenca = centavos(receipt.valor, sale.valor)
      const minutos = receipt.min - sale.min
      if (receipt.data !== sale.data || diferenca > TROCA_DIFERENCA_MAXIMA * 100 || !(minutos >= -TROCA_MINUTOS_ANTES && minutos <= janela)) continue
      if (dono) {
        const diferencaDoDono = centavos(receipt.valor, dono.valor)
        const minutosDoDono = Math.abs(receipt.min - dono.min)
        if (diferencaDoDono === 0 && minutosDoDono <= TROCA_MINUTOS_PAR_FIRME) continue
        if (!(diferenca < diferencaDoDono || (diferenca === diferencaDoDono && Math.abs(minutos) < minutosDoDono))) continue
      }
      const saleKey = reconciliationSaleKey(sale)
      const receiptKey = reconciliationReceiptKey(receipt)
      if (recusas.some((recusa) => recusa.saleKey === saleKey && recusa.receiptKey === receiptKey)) continue
      pares.push({ saleKey, receiptKey, receipt, numero: sale.numero, minutos, diferenca, outraVenda: dono?.numero ?? '' })
    }
  }
  pares.sort((a, b) => a.diferenca - b.diferenca || Math.abs(a.minutos) - Math.abs(b.minutos))
  const escolhidas = new Map()
  const usados = new Set()
  for (const par of pares) {
    if (escolhidas.has(par.saleKey) || usados.has(par.receiptKey)) continue
    escolhidas.set(par.saleKey, par)
    usados.add(par.receiptKey)
  }
  return escolhidas
}

export function reconcile(files, toleranceValue, toleranceHours, manualUnmatches = {}, manualMatches = {}, manualReceipts = {}, splitSuggestionMinutes = 15, returnMatches = {}) {
  const argumentos = [files, toleranceValue, toleranceHours, manualUnmatches, manualMatches, manualReceipts, splitSuggestionMinutes, returnMatches]
  const primeira = conciliar(...argumentos, new Set())
  const recusas = Object.values(manualUnmatches ?? {}).filter((item) => item?.recusaDeTroca)
  const trocas = sugerirTrocas(primeira, toleranceHours, recusas)
  if (!trocas.size) return primeira

  // Refaz com os Pix sugeridos fora do pareamento automático, para não irem para outra venda enquanto esperam resposta.
  const reservados = new Map([...trocas.values()].map((troca) => [troca.receiptKey, troca.numero]))
  const final = conciliar(...argumentos, reservados)
  for (const row of final.results) {
    const troca = row.status === 'SEM_RECEBIMENTO' && row.sale ? trocas.get(reconciliationSaleKey(row.sale)) : null
    if (!troca) continue
    row.trocaSugerida = troca
    row.motivo = `Possível troca de cartão por Pix: há um Pix na Cielo de ${formatMoney(troca.receipt.valor)} às ${troca.receipt.hora}. Confirme antes de conciliar.`
  }
  for (const receipt of final.semVenda) {
    const numero = reservados.get(reconciliationReceiptKey(receipt))
    if (numero) receipt.reservadoParaTroca = numero
  }
  return final
}

function conciliar(files, toleranceValue, toleranceHours, manualUnmatches, manualMatches, manualReceipts, splitSuggestionMinutes, returnMatches, reservados) {
  const trier = files.trier.rows
    .filter((row) => row.valor !== null && row.data)
    .map((row) => ({ ...row, dt: parseDataHora(row.data, row.hora), min: timeToMinutes(row.hora) }))
  if (!trier.length) throw new Error('Não encontrei vendas válidas no PDF da Trier. Confira as linhas extraídas e o formato do relatório.')

  const makePool = (key, acceptedStatus, fonte) => (files[key]?.rows ?? [])
    .filter((row) => row.status === acceptedStatus && row.valor !== null && row.data)
    .map((row) => {
      const cieloPix = key === 'cielo' && (row.forma === 'PIX' || row.tipo === 'PIX' || /\bPIX\b/i.test(row.raw || ''))
      return {
        ...row,
        ...(key === 'cielo' ? { forma: cieloPix ? 'PIX' : 'CARTAO', tipo: cieloPix ? 'PIX' : row.tipo, bandeira: cieloPix ? 'PIX' : row.bandeira } : {}),
        dt: parseDataHora(row.data, row.hora), min: timeToMinutes(row.hora), used: false, fonte: row.fonte || fonte,
      }
    })
  const pagpixPool = makePool('pagpix', 'PAGO', 'PaggPix')
  const cieloPool = makePool('cielo', 'APROVADA', 'Cielo')
  const manualReceiptPool = Object.values(manualReceipts ?? {})
    .filter((row) => row && row.valor !== null && row.valor !== undefined && row.data)
    .map((row) => ({
      ...row,
      fonte: 'Manual',
      status: row.status || 'MANUAL',
      dt: parseDataHora(row.data, row.hora),
      min: timeToMinutes(row.hora),
      used: false,
    }))
  const allReceipts = [...pagpixPool, ...cieloPool, ...manualReceiptPool]
  const fechamentoCrediario = (files.fechamento?.rows ?? [])
    .filter((row) => row.valor > 0 && row.data)
    .map((row) => ({ ...row, dt: parseDataHora(row.data, row.hora) }))
  const results = []
  const pending = []

  const pairReceiptKeys = (pair) => [...new Set((Array.isArray(pair?.receiptKeys) ? pair.receiptKeys : [pair?.receiptKey]).filter(Boolean))]
  const pairSaleKeys = (pair) => [...new Set((Array.isArray(pair?.saleKeys) ? pair.saleKeys : [pair?.saleKey]).filter(Boolean))]
  const confirmedPairs = Object.values(manualMatches ?? {}).filter((pair) => pairSaleKeys(pair).length && pairReceiptKeys(pair).length)
  const confirmedSaleKeys = new Set(confirmedPairs.flatMap(pairSaleKeys))
  const confirmedReceiptKeys = new Set(confirmedPairs.flatMap(pairReceiptKeys))
  const manualPairs = Object.values(manualUnmatches ?? {}).filter((pair) => pair?.saleKey && !pair.recusaDeTroca && !confirmedSaleKeys.has(pair.saleKey) && pairReceiptKeys(pair).every((key) => !confirmedReceiptKeys.has(key)))
  const manualBySale = new Map(manualPairs.map((pair) => [pair.saleKey, pair]))
  const manualByReceipt = new Map(manualPairs.flatMap((pair) => pairReceiptKeys(pair).map((key) => [key, pair])))
  const blockedReceipts = new Set(manualByReceipt.keys())
  const trierByKey = new Map(trier.map((sale) => [reconciliationSaleKey(sale), sale]))
  const confirmedReturnBySale = new Map(Object.values(returnMatches ?? {})
    .filter((pair) => pair?.saleKey && pair?.returnSaleKey)
    .map((pair) => [pair.saleKey, pair]))

  trier.forEach((sale) => {
    if (sale.isDev) results.push({ sale, status: 'DEVOLUCAO', fonte: null, motivo: 'Linha de devolução — não é recebimento a conciliar' })
    else if (!['PIX', 'CARTAO'].includes(sale.forma) && !(sale.paymentBreakdown ?? []).some((payment) => ['PIX', 'CARTAO'].includes(payment.forma))) {
      // A conciliação financeira procura somente pagamentos eletrônicos. Uma
      // venda exclusivamente em dinheiro, cheque ou crediário não deve entrar
      // nos totais, pendências ou indicadores de vendas conciliadas.
      return
    } else if (confirmedReturnBySale.has(reconciliationSaleKey(sale))) {
      const returnPair = confirmedReturnBySale.get(reconciliationSaleKey(sale))
      const returnedSale = trierByKey.get(returnPair.returnSaleKey)
      if (returnedSale?.isDev) results.push({
        sale,
        status: 'DEVOLUCAO_CONCILIADA',
        fonte: 'Devolução Trier',
        returnedSale,
        returnMatch: true,
        returnMatchCreatedAt: returnPair.createdAt,
        returnMatchSaleKey: returnPair.saleKey,
        returnMatchReturnSaleKey: returnPair.returnSaleKey,
        motivo: `Venda vinculada manualmente à devolução ${returnedSale.numero}`,
      })
      else pending.push(sale)
    }
    else pending.push(sale)
  })
  pending.sort((a, b) => a.min - b.min)

  const getPool = (sale) => {
    if (sale.forma === 'PIX') {
      const expectedType = sale.tele === 'Sim' ? 'Delivery' : 'Balcao'
      const available = pagpixPool.filter((item) => !item.used && !blockedReceipts.has(reconciliationReceiptKey(item)) && sameDay(item.dt, sale.dt))
      const stone = available.filter((item) => item.fonte === 'Stone')
      const sameChannel = available.filter((item) => item.fonte !== 'Stone' && canalCompativel(item, expectedType))
      // Algumas vendas são marcadas como Tele/Delivery na Trier, mas o QR Code
      // fica registrado como Balcão no PaggPix (ou o inverso). Nesse caso,
      // somente permita atravessar o canal quando o vendedor também coincidir.
      const sameSellerOtherChannel = sale.operador
        ? available.filter((item) => item.fonte !== 'Stone' && !canalCompativel(item, expectedType) && item.operador && String(item.operador) === String(sale.operador))
        : []
      const cieloPix = cieloPool.filter((item) => item.forma === 'PIX' && !item.used && !item.reservedClosing && !blockedReceipts.has(reconciliationReceiptKey(item)) && !reservados.has(reconciliationReceiptKey(item)) && sameDay(item.dt, sale.dt))
      return { pool: [...sameChannel, ...sameSellerOtherChannel, ...stone, ...cieloPix], fonte: 'PaggPix, Stone ou Cielo', expectedType }
    }
    if (sale.forma === 'CARTAO') return { pool: cieloPool.filter((item) => item.forma !== 'PIX' && !item.used && !item.reservedClosing && !blockedReceipts.has(reconciliationReceiptKey(item)) && sameDay(item.dt, sale.dt)), fonte: 'Cielo' }
    return { pool: [], fonte: null }
  }

  const buildMatchedResult = (sale, recebimento, fonte, expectedType) => {
    recebimento.used = true
    const diff = +(sale.valor - recebimento.valor).toFixed(2)
    const channelMismatch = fonte === 'PaggPix' && !canalCompativel(recebimento, expectedType)
    // A segunda passada do pareamento ignora o horário (para não deixar sobrar um recebimento que "cabe"). Quando o par
    // fica fora da janela configurada, o resultado precisa dizer isso — senão aparece como conciliação normal.
    const minutesApart = !recebimento.semHorario && Number.isFinite(recebimento.min) && Number.isFinite(sale.min) ? Math.abs(recebimento.min - sale.min) : 0
    const outsideWindow = minutesApart > (Number(toleranceHours) || 0) * 60
    const windowReason = outsideWindow ? `Recebimento ${minutesApart} min distante da venda (fora da janela de ${Number(toleranceHours) || 0} h): confira se é o mesmo pagamento` : null
    const stoneReason = fonte === 'Stone'
      ? recebimento.origemStone === 'PaggPix'
        ? `Crédito PaggPix confirmado no extrato Stone; valor bruto reconstruído antes da tarifa estimada de ${formatMoney(recebimento.tarifaEstimada)}; o extrato não informa horário, canal ou operador`
        : `PIX direto de ${recebimento.contraparte || 'pessoa não identificada'} confirmado no extrato Stone; o extrato não informa horário, canal ou operador`
      : null
    return {
      sale,
      status: Math.abs(diff) < 0.005 ? 'CONCILIADA' : 'DIVERGENCIA',
      fonte,
      recebimento,
      recebimentos: [recebimento],
      diff,
      canalTrier: fonte === 'PaggPix' ? expectedType : null,
      canalRecebimento: fonte === 'PaggPix' ? (recebimento.tipo || null) : null,
      canalDivergente: channelMismatch,
      foraDaJanela: outsideWindow,
      diferencaMinutos: minutesApart,
      motivo: [stoneReason || (channelMismatch ? `Canal divergente: Trier ${expectedType}, PaggPix ${recebimento.tipo || 'não informado'}; vendedor correspondente` : null), windowReason].filter(Boolean).join(' · ') || null,
    }
  }

  const applyConfirmedMatches = (resolved) => {
    confirmedPairs.forEach((pair, pairIndex) => {
      const saleKeys = pairSaleKeys(pair)
      const sales = saleKeys.map((key) => pending.find((item) => reconciliationSaleKey(item) === key)).filter(Boolean)
      const receiptKeys = pairReceiptKeys(pair)
      const receipts = receiptKeys.map((key) => allReceipts.find((item) => reconciliationReceiptKey(item) === key)).filter(Boolean)
      if (sales.length !== saleKeys.length || receipts.length !== receiptKeys.length || receipts.some((item) => item.used || item.reservedClosing)) return
      receipts.forEach((item) => { item.used = true })
      const receivedValue = +receipts.reduce((sum, item) => sum + Number(item.valor || 0), 0).toFixed(2)
      const salesValue = +sales.reduce((sum, item) => sum + Number(item.valor || 0), 0).toFixed(2)
      const internalPayments = sales.length === 1 && sales[0].splitPayment
        ? (sales[0].paymentBreakdown ?? []).filter((payment) => !['PIX', 'CARTAO'].includes(payment.forma))
        : []
      const internalPaymentValue = +internalPayments.reduce((sum, payment) => sum + Number(payment.valor || 0), 0).toFixed(2)
      const accountedValue = +(receivedValue + internalPaymentValue).toFixed(2)
      const sources = [...new Set([...receipts.map((item) => item.fonte || 'Manual'), ...internalPayments.map((payment) => payment.forma === 'DINHEIRO' ? 'Dinheiro' : payment.forma)])]
      const types = [...new Set(receipts.map((item) => item.tipo || item.bandeira).filter(Boolean))]
      const receipt = receipts.length === 1 && !internalPaymentValue ? receipts[0] : {
        data: receipts[0]?.data || sales[0]?.data,
        hora: receipts.map((item) => item.hora).filter(Boolean).join(' + '),
        valor: accountedValue,
        tipo: sales[0]?.splitPayment ? paymentBreakdownText(sales[0]) : types.join(' + ') || 'Pagamento dividido',
        fonte: 'Múltiplos',
        raw: receipts.map((item) => item.raw || `${item.fonte} ${item.tipo || ''} ${item.valor}`).join(' | '),
      }
      const diff = +(salesValue - accountedValue).toFixed(2)
      const fonte = sales.length === 1 && sales[0].splitPayment ? sources.join(' + ') : sources.length === 1 ? sources[0] : 'Múltiplos'
      const groupId = pair.groupId || `manual-group-${pairIndex}-${saleKeys.join(':')}`
      sales.forEach((sale) => {
        resolved.set(sale.numero, {
          sale,
          status: Math.abs(diff) < 0.005 ? 'CONCILIADA' : 'DIVERGENCIA',
          fonte,
          recebimento: receipt,
          recebimentos: receipts,
          diff,
          manualMatch: true,
          manualMatchCreatedAt: pair.createdAt,
          manualMatchGroupId: groupId,
          manualMatchSaleKey: saleKeys[0],
          manualMatchSaleKeys: saleKeys,
          manualMatchReceiptKey: receiptKeys[0],
          manualMatchReceiptKeys: receiptKeys,
          groupSales: sales,
          groupSalesValue: salesValue,
          groupReceivedValue: accountedValue,
          splitPaymentDetected: Boolean(sale.splitPayment),
          motivo: sales.length > 1
            ? `Conciliação manual em grupo: ${sales.length} vendas somando ${salesValue.toFixed(2)} com ${receipts.length} recebimento(s) somando ${receivedValue.toFixed(2)}`
            : sale.splitPayment
              ? `Pagamento misto confirmado manualmente: ${paymentBreakdownText(sale)}`
              : receipts.length > 1
              ? `Conciliação manual com ${receipts.length} recebimentos (${types.join(' + ') || 'pagamento dividido'})`
              : `Conciliação confirmada manualmente pelo analista${fonte === 'Manual' ? ' com forma de pagamento informada' : ''}`,
        })
      })
    })
  }

  // Resolve todas as disputas entre vendas e recebimentos em conjunto. O fluxo
  // maximo evita perder conciliacoes e o menor custo reserva primeiro os pares
  // de valor exato, canal/vendedor compativel e horario mais proximo.
  const assignGlobally = (sales, requireTime, diferencaExata = null, diferencaMaxima = null) => {
    const candidates = []
    const receipts = []
    const receiptIndexes = new Map()
    sales.forEach((sale, saleIndex) => {
      const { pool, fonte, expectedType } = getPool(sale)
      if (!fonte) return
      pool.forEach((receipt) => {
        const valueDifference = Math.abs(receipt.valor - sale.valor)
        const timeDifferenceMinutes = Math.abs(receipt.min - sale.min)
        if (!withinValueTolerance(receipt.valor, sale.valor, toleranceValue)) return
        if (diferencaExata !== null && Math.abs(toCents(receipt.valor) - toCents(sale.valor)) !== diferencaExata) return
        if (diferencaMaxima !== null && Math.abs(toCents(receipt.valor) - toCents(sale.valor)) > diferencaMaxima) return
        if (requireTime && !receipt.semHorario && timeDifferenceMinutes > toleranceHours * 60) return
        if (!receiptIndexes.has(receipt)) {
          receiptIndexes.set(receipt, receipts.length)
          receipts.push(receipt)
        }
        let channelPriority = 0
        const receiptSource = receipt.fonte || fonte
        if (receiptSource === 'PaggPix') {
          const sameSeller = sale.operador && receipt.operador && String(receipt.operador) === String(sale.operador)
          const sameChannel = canalCompativel(receipt, expectedType)
          channelPriority = sameSeller && sameChannel ? 0 : sameSeller ? 1 : sameChannel ? 2 : 3
        }
        candidates.push({
          sale,
          saleIndex,
          receipt,
          receiptIndex: receiptIndexes.get(receipt),
          fonte: receiptSource,
          expectedType,
          // Um centavo vale mais que qualquer diferenca de canal/horario.
          cost: Math.round(valueDifference * 100) * 1_000_000_000
            + channelPriority * 100_000_000
            + Math.round(Math.abs(receipt.dt - sale.dt) / 1000) * 100
            + saleIndex,
        })
      })
    })
    if (!candidates.length) return []

    const source = 0
    const saleOffset = 1
    const receiptOffset = saleOffset + sales.length
    const sink = receiptOffset + receipts.length
    const graph = Array.from({ length: sink + 1 }, () => [])
    const addEdge = (from, to, capacity, cost, candidate = null) => {
      const forward = { to, reverse: graph[to].length, capacity, cost, candidate }
      const backward = { to: from, reverse: graph[from].length, capacity: 0, cost: -cost, candidate: null }
      graph[from].push(forward)
      graph[to].push(backward)
    }
    sales.forEach((sale, index) => addEdge(source, saleOffset + index, 1, 0))
    receipts.forEach((receipt, index) => addEdge(receiptOffset + index, sink, 1, 0))
    candidates.forEach((candidate) => addEdge(saleOffset + candidate.saleIndex, receiptOffset + candidate.receiptIndex, 1, candidate.cost, candidate))

    while (true) {
      const distances = Array(graph.length).fill(Infinity)
      const previousNode = Array(graph.length).fill(-1)
      const previousEdge = Array(graph.length).fill(-1)
      const queued = Array(graph.length).fill(false)
      const queue = [source]
      distances[source] = 0
      queued[source] = true
      while (queue.length) {
        const node = queue.shift()
        queued[node] = false
        graph[node].forEach((edge, edgeIndex) => {
          if (!edge.capacity || distances[edge.to] <= distances[node] + edge.cost) return
          distances[edge.to] = distances[node] + edge.cost
          previousNode[edge.to] = node
          previousEdge[edge.to] = edgeIndex
          if (!queued[edge.to]) { queue.push(edge.to); queued[edge.to] = true }
        })
      }
      if (!Number.isFinite(distances[sink])) break
      for (let node = sink; node !== source; node = previousNode[node]) {
        const edge = graph[previousNode[node]][previousEdge[node]]
        edge.capacity -= 1
        graph[node][edge.reverse].capacity += 1
      }
    }

    return graph.slice(saleOffset, receiptOffset).flatMap((edges) => edges
      .filter((edge) => edge.candidate && edge.capacity === 0)
      .map((edge) => edge.candidate))
  }

  const paymentBreakdownText = (sale) => (sale.paymentBreakdown ?? [])
    .map((payment) => `${payment.forma === 'CARTAO' ? 'Cartão' : payment.forma === 'PIX' ? 'PIX' : payment.forma.charAt(0) + payment.forma.slice(1).toLowerCase()} ${formatMoney(payment.valor)}`)
    .join(' + ')

  const comoVenda = (sale, forma, valor, indice) => ({ ...sale, numero: `${sale.numero}#${indice}`, forma, valor, splitParentNumber: sale.numero, splitPartIndex: indice })

  // Formas de cobrar a parte eletrônica de uma venda mista. Duas parcelas na mesma forma costumam ter sido pagas de uma
  // vez (a Trier lança Cartão 3 + Cartão 6 e a maquininha cobra 9), então a soma é tentada antes das parcelas soltas.
  const arranjosDaVenda = (sale) => {
    const partes = (sale.paymentBreakdown ?? []).filter((payment) => ['PIX', 'CARTAO'].includes(payment.forma))
    if (!partes.length) return []
    const separadas = partes.map((payment, indice) => comoVenda(sale, payment.forma, payment.valor, indice))
    const formas = [...new Set(partes.map((payment) => payment.forma))]
    if (formas.length === partes.length) return [separadas]
    const juntas = formas.map((forma, indice) => comoVenda(sale, forma, +partes.filter((payment) => payment.forma === forma).reduce((sum, payment) => sum + Number(payment.valor || 0), 0).toFixed(2), indice))
    return [juntas, separadas]
  }

  const conciliarMisto = (sale, resolved, exigeHorario, diferencaMaxima) => {
    for (const partes of arranjosDaVenda(sale)) {
      const saleMatches = assignGlobally(partes, exigeHorario, null, diferencaMaxima)
      if (saleMatches.length !== partes.length) continue
      registrarMisto(sale, saleMatches, resolved)
      return
    }
  }

  const registrarMisto = (sale, saleMatches, resolved) => {
      const nonElectronicParts = (sale.paymentBreakdown ?? []).filter((payment) => !['PIX', 'CARTAO'].includes(payment.forma))

      const receipts = saleMatches.map((match) => match.receipt)
      receipts.forEach((receipt) => { receipt.used = true })
      const externalReceived = receipts.reduce((sum, receipt) => sum + Number(receipt.valor || 0), 0)
      const internallyPaid = nonElectronicParts.reduce((sum, payment) => sum + Number(payment.valor || 0), 0)
      const accountedValue = +(externalReceived + internallyPaid).toFixed(2)
      const diff = +(Number(sale.valor || 0) - accountedValue).toFixed(2)
      const sources = [...new Set([
        ...receipts.map((receipt) => receipt.fonte || 'Recebimento'),
        ...nonElectronicParts.map((payment) => payment.forma === 'DINHEIRO' ? 'Dinheiro' : payment.forma),
      ])]
      const sourceLabel = sources.join(' + ') || 'Pagamento misto'
      const receipt = {
        data: sale.data,
        hora: receipts.map((item) => item.hora).filter(Boolean).join(' + '),
        valor: accountedValue,
        forma: 'MISTO',
        tipo: paymentBreakdownText(sale),
        fonte: sourceLabel,
        raw: receipts.map((item) => item.raw || `${item.fonte} ${item.valor}`).join(' | '),
      }
      resolved.set(sale.numero, {
        sale,
        status: Math.abs(diff) < 0.005 ? 'CONCILIADA' : 'DIVERGENCIA',
        fonte: sourceLabel,
        recebimento: receipt,
        recebimentos: receipts,
        diff,
        splitPaymentDetected: true,
        automaticSplitMatch: true,
        motivo: `Pagamento misto identificado no relatório detalhado da Trier: ${paymentBreakdownText(sale)}`,
      })
  }

  const resolvePending = (resolved) => {
    applyConfirmedMatches(resolved)
    const mistas = pending.filter((sale) => sale.splitPayment && !resolved.has(sale.numero) && !manualBySale.has(reconciliationSaleKey(sale)))
    const eligiblePending = pending.filter((sale) => !sale.splitPayment && !resolved.has(sale.numero) && !manualBySale.has(reconciliationSaleKey(sale)))
    // O valor mais próximo sempre ganha: primeiro todos os pares de valor exato, depois os de 1 centavo de diferença,
    // e assim por diante até a tolerância. O horário só desempata entre pares com a mesma diferença.
    const diferencas = [...new Set([...eligiblePending, ...mistas.flatMap((sale) => arranjosDaVenda(sale).flat())].flatMap((sale) => getPool(sale).pool
      .filter((receipt) => withinValueTolerance(receipt.valor, sale.valor, toleranceValue))
      .map((receipt) => Math.abs(toCents(receipt.valor) - toCents(sale.valor)))))].sort((a, b) => a - b)
    diferencas.forEach((diferenca) => {
      for (const exigeHorario of [true, false]) {
        assignGlobally(eligiblePending.filter((sale) => !resolved.has(sale.numero)), exigeHorario, diferenca)
          .forEach(({ sale, receipt, fonte, expectedType }) => resolved.set(sale.numero, buildMatchedResult(sale, receipt, receipt.fonte || fonte, expectedType)))
        mistas.forEach((sale) => { if (!resolved.has(sale.numero)) conciliarMisto(sale, resolved, exigeHorario, diferenca) })
      }
    })
    pending.forEach((sale) => {
      if (resolved.has(sale.numero)) return
      const manualPair = manualBySale.get(reconciliationSaleKey(sale))
      if (manualPair) {
        resolved.set(sale.numero, {
          sale,
          status: 'SEM_RECEBIMENTO',
          fonte: getPool(sale).fonte,
          motivo: 'Desconciliado manualmente pelo analista',
          manualUnmatch: true,
          manualUnmatchSaleKey: manualPair.saleKey,
          manualUnmatchReceiptKey: pairReceiptKeys(manualPair)[0] || '',
          manualUnmatchReceiptKeys: pairReceiptKeys(manualPair),
        })
      } else if (sale.splitPayment) resolved.set(sale.numero, {
        sale,
        status: 'SEM_RECEBIMENTO',
        fonte: 'Pagamento misto',
        splitPaymentDetected: true,
        motivo: `Pagamento misto identificado na Trier (${paymentBreakdownText(sale)}), mas nem todas as parcelas eletrônicas foram localizadas`,
      })
      else resolved.set(sale.numero, { sale, status: 'SEM_RECEBIMENTO', fonte: getPool(sale).fonte, motivo: 'Nenhum recebimento correspondente encontrado' })
    })
  }

  const resolved = new Map()
  resolvePending(resolved)

  let requiresRematch = false
  const closingGroups = fechamentoCrediario.map((closing, index) => {
    const candidates = cieloPool.filter((item) => item.forma !== 'PIX' && !item.reservedClosing && !blockedReceipts.has(reconciliationReceiptKey(item)) && !confirmedReceiptKeys.has(reconciliationReceiptKey(item)) && sameDay(item.dt, closing.dt))
    const receipts = findClosingReceiptSubset(candidates, closing.valor, toleranceValue)
    if (receipts.some((receipt) => receipt.used)) requiresRematch = true
    receipts.forEach((receipt) => { receipt.reservedClosing = true; receipt.closingGroup = index })
    const totalEncontrado = receipts.reduce((sum, receipt) => sum + receipt.valor, 0)
    return {
      ...closing,
      receipts,
      totalEncontrado: +totalEncontrado.toFixed(2),
      diff: +(closing.valor - totalEncontrado).toFixed(2),
      conciliado: receipts.length > 0 && withinValueTolerance(closing.valor, totalEncontrado, toleranceValue),
    }
  })

  if (requiresRematch) {
    pagpixPool.forEach((item) => { item.used = false })
    cieloPool.forEach((item) => { item.used = false })
    manualReceiptPool.forEach((item) => { item.used = false })
    resolved.clear()
    resolvePending(resolved)
  }
  pending.forEach((sale) => results.push(resolved.get(sale.numero)))

  // Uma devolucao nao deve conciliar automaticamente uma venda. Ainda assim,
  // quando data, colaborador e valor absoluto coincidem, o caso e forte o
  // suficiente para ser destacado ao analista na lista de sem recebimento.
  const returnRows = results.filter((row) => row.status === 'DEVOLUCAO' && row.sale)
  results.forEach((row) => {
    if (row.status !== 'SEM_RECEBIMENTO' || !row.sale) return
    const candidates = returnRows
      .map((returnRow) => returnRow.sale)
      .filter((returnedSale) => sameDay(row.sale.dt, returnedSale.dt)
        && sameTrierOperator(row.sale, returnedSale)
        && Math.abs(Math.abs(Number(row.sale.valor || 0)) - Math.abs(Number(returnedSale.valor || 0))) < 0.005)
      .sort((first, second) => Math.abs(first.min - row.sale.min) - Math.abs(second.min - row.sale.min))
    if (!candidates.length) return
    const closest = candidates[0]
    row.returnSuggestion = {
      returns: candidates,
      closest,
      count: candidates.length,
      timeDifferenceMinutes: Math.abs(closest.min - row.sale.min),
      criteria: 'Mesmo valor, data e colaborador',
    }
  })

  const crediarioCartao = closingGroups.flatMap((group) => group.receipts.map((item) => ({
    ...item,
    status: 'CREDIARIO_CARTAO',
    fechamentoValor: group.valor,
    fechamentoData: group.data,
  })))
  const semVendaPool = [...pagpixPool, ...cieloPool, ...manualReceiptPool.filter((item) => trierByKey.has(manualByReceipt.get(reconciliationReceiptKey(item))?.saleKey))]
  const semVenda = semVendaPool.filter((item) => !item.used && !item.reservedClosing).map((item) => {
    const manualPair = manualByReceipt.get(reconciliationReceiptKey(item))
    return {
      ...item,
      status: 'RECEBIMENTO_SEM_VENDA',
      ...(manualPair ? {
        manualUnmatch: true,
        manualUnmatchSaleKey: manualPair.saleKey,
        manualUnmatchReceiptKey: pairReceiptKeys(manualPair)[0] || '',
        manualUnmatchReceiptKeys: pairReceiptKeys(manualPair),
        motivo: 'Desconciliado manualmente pelo analista',
      } : {}),
    }
  })
  semVenda.forEach((item, index) => {
    semVenda.slice(index + 1).forEach((other) => {
      if (!item.semHorario && !other.semHorario && other.status !== 'DUPLICADO' && item.fonte === other.fonte && Math.abs(item.valor - other.valor) < 0.005 && Math.abs(item.dt - other.dt) <= 60000) {
        item.status = 'DUPLICADO'
        other.status = 'DUPLICADO'
      }
    })
  })

  // Sugere, sem confirmar automaticamente, quando dois recebimentos de meios
  // diferentes fecham uma venda pendente e aconteceram muito perto dela.
  // Quinze minutos mantém a sugestão conservadora mesmo quando a tolerância
  // geral de horário foi configurada para várias horas.
  const splitSuggestionWindowMinutes = Math.min(720, Math.max(1, Number(splitSuggestionMinutes) || 15))
  const paymentMethodKey = (receipt) => [receipt.fonte, receipt.tipo, receipt.bandeira].filter(Boolean).join('|').toUpperCase()
  results.forEach((row) => {
    if (row.status !== 'SEM_RECEBIMENTO' || !row.sale) return
    const sale = row.sale
    const expectedType = sale.tele === 'Sim' ? 'Delivery' : 'Balcao'
    const candidates = semVenda.filter((receipt) => {
      if (!sameDay(receipt.dt, sale.dt) || Math.abs(receipt.min - sale.min) > splitSuggestionWindowMinutes) return false
      if (sale.forma === 'CARTAO') return receipt.fonte === 'Cielo' && receipt.forma !== 'PIX'
      if (sale.forma !== 'PIX') return false
      if (receipt.fonte === 'Cielo') return receipt.forma === 'PIX'
      if (receipt.fonte !== 'PaggPix') return false
      const sameChannel = canalCompativel(receipt, expectedType)
      const sameSeller = sale.operador && receipt.operador && String(sale.operador) === String(receipt.operador)
      return sameChannel || sameSeller
    })
    let best = null
    candidates.forEach((first, firstIndex) => {
      candidates.slice(firstIndex + 1).forEach((second) => {
        if (paymentMethodKey(first) === paymentMethodKey(second)) return
        const total = +(Number(first.valor || 0) + Number(second.valor || 0)).toFixed(2)
        const diff = +(Number(sale.valor || 0) - total).toFixed(2)
        if (Math.abs(diff) > Number(toleranceValue || 0)) return
        const maxTimeDifferenceMinutes = Math.max(Math.abs(first.min - sale.min), Math.abs(second.min - sale.min))
        const score = Math.round(Math.abs(diff) * 100) * 1_000_000 + maxTimeDifferenceMinutes * 1_000 + Math.abs(first.min - second.min)
        if (!best || score < best.score) best = { receipts: [first, second], total, diff, maxTimeDifferenceMinutes, score }
      })
    })
    if (best) row.splitPaymentSuggestion = {
      receipts: best.receipts,
      total: best.total,
      diff: best.diff,
      maxTimeDifferenceMinutes: best.maxTimeDifferenceMinutes,
      windowMinutes: splitSuggestionWindowMinutes,
    }
  })

  // PIX pago no PaggPix por outro canal e outro vendedor nunca entra no pareamento automático (poderia ser de outra
  // venda). Mas, quando sobra um recebimento livre com o mesmo valor e perto do horário, a venda "sem recebimento"
  // ganha uma SUGESTÃO para o analista conferir. Nada é conciliado sem confirmação.
  const toleranciaHorarioMinutos = (Number(toleranceHours) || 0) * 60
  const sugestoesOutroCanal = []
  results.forEach((row) => {
    if (row.status !== 'SEM_RECEBIMENTO' || !row.sale || row.manualUnmatch || row.sale.splitPayment || row.sale.forma !== 'PIX') return
    const sale = row.sale
    const tipoEsperado = sale.tele === 'Sim' ? 'Delivery' : 'Balcao'
    const candidatos = semVenda
      .filter((receipt) => receipt.fonte === 'PaggPix' && receipt.status !== 'DUPLICADO' && sameDay(receipt.dt, sale.dt)
        && !blockedReceipts.has(reconciliationReceiptKey(receipt))
        && withinValueTolerance(receipt.valor, sale.valor, toleranceValue)
        && (receipt.semHorario || Math.abs(receipt.min - sale.min) <= toleranciaHorarioMinutos))
      .map((receipt) => ({ receipt, centavos: Math.abs(toCents(receipt.valor) - toCents(sale.valor)), minutos: receipt.semHorario ? 0 : Math.abs(receipt.min - sale.min) }))
      .sort((a, b) => a.centavos - b.centavos || a.minutos - b.minutos)
    const melhor = candidatos[0]
    if (!melhor) return
    const { receipt } = melhor
    const mesmoVendedor = Boolean(sale.operador && receipt.operador && String(sale.operador) === String(receipt.operador))
    row.sugestaoOutroCanal = {
      receipt,
      diff: +(sale.valor - receipt.valor).toFixed(2),
      minutos: melhor.minutos,
      canalTrier: tipoEsperado,
      canalRecebimento: receipt.tipo || null,
      mesmoCanal: canalCompativel(receipt, tipoEsperado),
      mesmoVendedor,
      vendedorRecebimento: receipt.operadorOriginal || receipt.operador || null,
      disputada: false,
    }
    sugestoesOutroCanal.push(row)
  })
  // Duas vendas apontando para o MESMO recebimento: avisa (uma delas pode ser lançamento repetido no Trier).
  const porRecebimento = new Map()
  sugestoesOutroCanal.forEach((row) => {
    const chave = reconciliationReceiptKey(row.sugestaoOutroCanal.receipt)
    porRecebimento.set(chave, [...(porRecebimento.get(chave) ?? []), row])
  })
  porRecebimento.forEach((rows) => {
    if (rows.length > 1) rows.forEach((row) => { row.sugestaoOutroCanal.disputada = true })
  })

  // Arredondamento do balcão: diferença de centavos dentro do limite fica identificada, mantendo a diferença registrada.
  results.forEach((row) => {
    if (row.status === 'DIVERGENCIA' && ehArredondamento(row.diff)) row.arredondamento = true
  })

  semVenda.forEach((receipt) => {
    const sales = results.filter((row) => {
      if (row.status !== 'SEM_RECEBIMENTO' || !row.sale || !sameDay(row.sale.dt, receipt.dt) || Math.abs(row.sale.min - receipt.min) > splitSuggestionWindowMinutes) return false
      if (receipt.fonte === 'PaggPix') {
        if (row.sale.forma !== 'PIX') return false
        const expectedType = row.sale.tele === 'Sim' ? 'Delivery' : 'Balcao'
        const sameChannel = canalCompativel(receipt, expectedType)
        const sameSeller = row.sale.operador && receipt.operador && String(row.sale.operador) === String(receipt.operador)
        return sameChannel || sameSeller
      }
      if (receipt.fonte !== 'Cielo') return false
      return receipt.forma === 'PIX' ? row.sale.forma === 'PIX' : row.sale.forma === 'CARTAO'
    })
    let best = null
    sales.forEach((first, firstIndex) => {
      sales.slice(firstIndex + 1).forEach((second) => {
        const salesDistanceMinutes = Math.abs(first.sale.min - second.sale.min)
        if (salesDistanceMinutes > splitSuggestionWindowMinutes) return
        const total = +(Number(first.sale.valor || 0) + Number(second.sale.valor || 0)).toFixed(2)
        const diff = +(total - Number(receipt.valor || 0)).toFixed(2)
        // Em uma sugestão (que ainda exige confirmação), aceite também pequenas
        // diferenças proporcionais. Isso cobre o caso real de R$ 348,49 x
        // R$ 350,00 sem ampliar a conciliação automática normal.
        const allowedDifference = Math.max(Number(toleranceValue || 0), Math.min(5, Number(receipt.valor || 0) * 0.01))
        if (Math.abs(diff) > allowedDifference) return
        const maxTimeDifferenceMinutes = Math.max(Math.abs(first.sale.min - receipt.min), Math.abs(second.sale.min - receipt.min))
        const score = Math.round(Math.abs(diff) * 100) * 1_000_000 + maxTimeDifferenceMinutes * 1_000 + salesDistanceMinutes
        if (!best || score < best.score) best = { rows: [first, second], total, diff, maxTimeDifferenceMinutes, salesDistanceMinutes, allowedDifference, score }
      })
    })
    if (best) receipt.splitSalesSuggestion = {
      sales: best.rows.map((row) => row.sale),
      total: best.total,
      diff: best.diff,
      maxTimeDifferenceMinutes: best.maxTimeDifferenceMinutes,
      salesDistanceMinutes: best.salesDistanceMinutes,
      allowedDifference: best.allowedDifference,
      windowMinutes: splitSuggestionWindowMinutes,
    }
  })
  return { results, semVenda, crediarioCartao, fechamentoCrediario: closingGroups.map(({ receipts, ...group }) => ({ ...group, quantidadeRecebimentos: receipts.length })) }
}

export function operatorName(code) {
  return code ? OPERADORES[code] ?? code : '—'
}

export function formatMoney(value) {
  return value === null || value === undefined || Number.isNaN(value) ? '—' : value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}
