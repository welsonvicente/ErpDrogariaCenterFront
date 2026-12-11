/**
 * Leitor dos arquivos do Extrato Eletrônico (EDI) da Cielo — layout 015, texto de largura fixa.
 *
 *  - CIELO03 (Captura e Previsão): uma linha "E" por venda (ou por parcela, nas vendas parceladas). Aqui vira UMA venda, pelo
 *    valor TOTAL (o que a Trier lança), não pela parcela.
 *  - CIELO16 (Pix): linhas "8" de Pix da maquininha.
 *  - CIELO04 (pagamentos) e os demais não trazem vendas: o leitor avisa em vez de importar errado.
 *
 * Posições conferidas contra arquivos reais (os totais do rodapé fecham com a soma dos registros) e contra o manual
 * https://docs.cielo.com.br/extrato-webview/docs/tipos-de-registro-e-estrutura. Posições começam em 1, como no manual.
 */

const TAMANHO_E = 760
const TAMANHO_8 = 400
const VERSAO_LAYOUT = '015'

/** Bandeiras confirmadas com os BIN dos arquivos reais; a tabela completa não está no manual. Os outros códigos aparecem como "Bandeira NNN". */
const BANDEIRAS = { '001': 'VISA', '002': 'MASTERCARD', '007': 'ELO' }
/** Tipo de lançamento do registro E: só estes são vendas (01 débito, 02 crédito à vista, 03 crédito parcelado). */
const LANCAMENTOS_DE_VENDA = new Set(['01', '02', '03'])
const TIPO_LIQUIDACAO = { '001': 'Débito', '002': 'Crédito', '004': 'Voucher' }

const cmp = (linha, inicio, fim) => linha.slice(inicio - 1, fim)
const numero = (texto) => (/^\d+$/.test(texto.trim()) ? Number(texto) : NaN)
/** Valor com 2 casas implícitas e sinal em campo próprio ("-" = débito). */
const dinheiro = (linha, posSinal, inicio, fim) => {
  const valor = numero(cmp(linha, inicio, fim)) / 100
  return linha[posSinal - 1] === '-' ? -valor : valor
}
const dataDdmmaaaa = (texto) => (/^\d{8}$/.test(texto) && texto !== '00000000' ? `${texto.slice(0, 2)}/${texto.slice(2, 4)}/${texto.slice(4, 8)}` : '')
const dataAammdd = (texto) => (/^\d{6}$/.test(texto) ? `${texto.slice(4, 6)}/${texto.slice(2, 4)}/20${texto.slice(0, 2)}` : '')
const horaHhmmss = (texto) => (/^\d{6}$/.test(texto) ? `${texto.slice(0, 2)}:${texto.slice(2, 4)}` : '')
const brl = (valor) => valor.toFixed(2).replace('.', ',')

/** O texto é um arquivo EDI da Cielo? (cabeçalho: "0", matriz, datas, sequência e "CIELO" + tipo do arquivo) */
export function ehArquivoCieloEdi(texto) {
  const cabecalho = String(texto ?? '').slice(0, 80)
  return cabecalho[0] === '0' && cabecalho.slice(42, 47).toUpperCase() === 'CIELO' && /^\d{2}$/.test(cabecalho.slice(47, 49))
}

/**
 * Lê UM arquivo EDI (CIELO03 ou CIELO16). Devolve as linhas no formato do Conciliador (as mesmas do relatório de vendas da Cielo).
 * Lança erro com mensagem clara se não for um arquivo de vendas, se o layout for outro ou se faltar registro.
 */
export function parseCieloEdi(texto, nomeDoArquivo = 'arquivo') {
  if (!ehArquivoCieloEdi(texto)) throw new Error(`“${nomeDoArquivo}” não parece um arquivo do Extrato Eletrônico da Cielo (CIELO03 ou CIELO16).`)
  const linhas = String(texto).split(/\r?\n/).filter((linha) => linha.trim() !== '')
  const cabecalho = linhas[0]
  const tipoArquivo = cmp(cabecalho, 48, 49)
  const versao = cmp(cabecalho, 71, 73)
  if (versao !== VERSAO_LAYOUT) throw new Error(`“${nomeDoArquivo}” usa o layout ${versao || '?'} do extrato da Cielo; o sistema lê o layout ${VERSAO_LAYOUT}. Avise o suporte.`)
  if (tipoArquivo === '04') throw new Error(`“${nomeDoArquivo}” é o CIELO04 (pagamentos), que não traz as vendas. Para conciliar, envie o CIELO03 (cartão) e o CIELO16 (Pix).`)
  if (tipoArquivo !== '03' && tipoArquivo !== '16') throw new Error(`“${nomeDoArquivo}” é o CIELO${tipoArquivo}, que não traz vendas. Para conciliar, envie o CIELO03 (cartão) e o CIELO16 (Pix).`)

  const rodape = linhas[linhas.length - 1]
  const detalhes = linhas.slice(1, rodape?.[0] === '9' ? -1 : undefined)
  if (rodape?.[0] !== '9') throw new Error(`“${nomeDoArquivo}” está incompleto (sem o rodapé do arquivo). Baixe-o de novo no Site Cielo.`)
  const informados = numero(cmp(rodape, 2, 12))
  if (informados !== detalhes.length) throw new Error(`“${nomeDoArquivo}” está incompleto ou alterado: o rodapé informa ${informados} registros e li ${detalhes.length}. Baixe-o de novo no Site Cielo.`)

  const ignorados = {}
  const ignorar = (motivo) => { ignorados[motivo] = (ignorados[motivo] ?? 0) + 1 }
  const rows = tipoArquivo === '03' ? lerVendas(detalhes, ignorar) : lerPix(detalhes, ignorar)
  return { tipoArquivo, rows, ignorados }
}

function lerVendas(detalhes, ignorar) {
  const vendas = new Map()
  for (const bruto of detalhes) {
    if (bruto[0] !== 'E') { ignorar(`registro ${bruto[0]}`); continue }
    const linha = bruto.padEnd(TAMANHO_E)
    const lancamento = cmp(linha, 28, 29)
    if (!LANCAMENTOS_DE_VENDA.has(lancamento)) { ignorar(`lançamento tipo ${lancamento} (ajuste ou débito, não é venda)`); continue }
    if (linha[163] === 'S') { ignorar('venda rejeitada'); continue }
    const nsu = cmp(linha, 176, 181)
    const autorizacao = cmp(linha, 22, 27).trim()
    const terminal = cmp(linha, 544, 551).trim()
    const data = dataDdmmaaaa(cmp(linha, 566, 573)) || dataDdmmaaaa(cmp(linha, 574, 581))
    const hora = horaHhmmss(cmp(linha, 471, 476))
    const chave = [nsu, autorizacao, data, hora, terminal, cmp(linha, 12, 14)].join('|')
    const parcelaLiquida = dinheiro(linha, 275, 276, 288)
    const existente = vendas.get(chave)
    if (existente) { existente.liquido += parcelaLiquida; existente.parcelasLidas += 1; continue }
    const valorTotal = dinheiro(linha, 247, 248, 260)
    if (!data || !(valorTotal > 0)) { ignorar('venda sem data ou valor'); continue }
    vendas.set(chave, {
      chave, data, hora, valor: valorTotal, liquido: parcelaLiquida, parcelasLidas: 1,
      liquidacao: cmp(linha, 15, 17), bandeiraCodigo: cmp(linha, 12, 14), parcelas: Math.max(1, numero(cmp(linha, 20, 21)) || 1),
      nsu, autorizacao, terminal,
    })
  }
  return [...vendas.values()].map((v) => {
    const tipo = TIPO_LIQUIDACAO[v.liquidacao] ?? 'Crédito'
    const bandeira = BANDEIRAS[v.bandeiraCodigo] ?? `Bandeira ${v.bandeiraCodigo}`
    return {
      data: v.data, hora: v.hora, valor: v.valor, valorLiquido: Math.round(v.liquido * 100) / 100,
      forma: 'CARTAO', tipo, bandeira, parcelas: String(v.parcelas), status: 'APROVADA',
      nsu: v.nsu, autorizacao: v.autorizacao, terminal: v.terminal, idEdi: v.chave,
      raw: `${v.data} ${v.hora} ${tipo} ${bandeira}${v.parcelas > 1 ? ` ${v.parcelas}x` : ''} R$ ${brl(v.valor)} NSU ${v.nsu} Aut ${v.autorizacao} Term ${v.terminal}`.replace(/\s+/g, ' ').trim(),
    }
  })
}

function lerPix(detalhes, ignorar) {
  return detalhes.flatMap((bruto) => {
    if (bruto[0] !== '8') { ignorar(`registro ${bruto[0]}`); return [] }
    const linha = bruto.padEnd(TAMANHO_8)
    const tipoTransacao = cmp(linha, 12, 13)
    if (tipoTransacao !== '01') { ignorar(tipoTransacao === '04' ? 'Pix entre pessoas (P2P)' : 'ajuste ou devolução de Pix'); return [] }
    const data = dataAammdd(cmp(linha, 14, 19))
    const valor = dinheiro(linha, 74, 75, 87)
    if (!data || !(valor > 0)) { ignorar('Pix sem data ou valor'); return [] }
    const hora = horaHhmmss(cmp(linha, 20, 25))
    const pixId = cmp(linha, 26, 61).trim()
    const terminal = cmp(linha, 162, 169).trim()
    return [{
      data, hora, valor, valorLiquido: dinheiro(linha, 102, 103, 115),
      forma: 'PIX', tipo: 'PIX', bandeira: 'PIX', parcelas: '1', status: 'APROVADA',
      pixId, terminal, idEdi: pixId,
      raw: `${data} ${hora} PIX Cielo R$ ${brl(valor)} ${pixId}${terminal ? ` Term ${terminal}` : ''}`.trim(),
    }]
  })
}

/**
 * Lê vários arquivos de uma vez (um por dia, CIELO03 e CIELO16 juntos). Um arquivo reprocessado ou enviado duas vezes não
 * duplica venda: cada linha tem o seu identificador (NSU+autorização+hora+terminal, ou o ID do Pix).
 * @param {Array<{nome: string, texto: string}>} arquivos
 */
export function parseCieloEdiArquivos(arquivos) {
  const vistos = new Set()
  const rows = []
  const ignorados = {}
  const resumo = []
  for (const { nome, texto } of arquivos) {
    const lido = parseCieloEdi(texto, nome)
    resumo.push({ nome, tipoArquivo: lido.tipoArquivo, linhas: lido.rows.length })
    for (const [motivo, quantidade] of Object.entries(lido.ignorados)) ignorados[motivo] = (ignorados[motivo] ?? 0) + quantidade
    for (const linha of lido.rows) {
      if (vistos.has(linha.idEdi)) continue
      vistos.add(linha.idEdi)
      rows.push(linha)
    }
  }
  const ordem = (r) => `${r.data.split('/').reverse().join('')}${r.hora}`
  rows.sort((a, b) => ordem(a).localeCompare(ordem(b)))
  return { rows, ignorados, resumo }
}
