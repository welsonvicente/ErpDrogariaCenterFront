import test from 'node:test'
import assert from 'node:assert/strict'
import { findOperadorCode, parseCieloCsv, parseCieloFile, parseCieloTable, parseTrierLines, parseTrierTable, reconcile } from './reconciliation.js'

// Todos os dados abaixo são INVENTADOS; só a ESTRUTURA copia a dos relatórios reais.

/** Monta uma linha de planilha de `largura` colunas com os valores nas colunas indicadas. */
const linha = (celulas, largura = 70) => {
  const row = Array(largura).fill('')
  Object.entries(celulas).forEach(([coluna, valor]) => { row[Number(coluna)] = valor })
  return row
}

// ---------------------------------------------------------------------------------------------------------------
// Planilha do Trier (.xlsx do relatório detalhado): título nas primeiras linhas; cabeçalho com rótulos quebrados em
// duas linhas ("Núm.\nVenda"); logo abaixo vêm as formas de pagamento e os itens da venda.
// ---------------------------------------------------------------------------------------------------------------
const cabecalhoTrier = linha({ 1: 'Núm.\nVenda', 4: 'Fil.', 5: 'Cond.Pagto', 12: 'Tipo', 15: 'Tele', 17: 'Emissão', 21: 'Hora', 50: 'Vend\nDev.', 53: 'Vend.', 57: 'Vlr.bruto', 58: '% Desc.', 60: 'Vlr.Desc.', 64: 'Vlr.Reemb.', 65: 'Total\nLíquido' })
const subCabecalho = linha({ 1: 'Código', 6: 'Forma Pagto', 13: 'Valor', 18: 'Moeda ou Cartão', 32: 'Banco' })
const venda = (n, cond, hora, { tipo = '', tele = '', vend = '8', bruto, pct = '0.00', desc = '0.00', total }) =>
  linha({ 1: String(n), 4: '1', 5: cond, 12: tipo, 15: tele, 17: '27/11/2026', 21: hora, 50: '0', 53: vend, 57: bruto, 58: pct, 59: desc, 61: total, 65: total })
const pagamento = (forma, valor, moeda = '') => linha({ 6: forma, 13: valor, 18: moeda, 43: '0' })
const item = (codigo, descricao) => linha({ 2: String(codigo), 7: descricao, 19: '1', 20: '5.00', 25: '0.00', 30: '5.00', 39: '8' })
const cabItens = linha({ 2: 'Código', 7: 'Descrição Produto', 19: 'Quant.', 20: 'Vlr.Unit' })

const planilhaTrier = [
  linha({ 1: 'FARMACIA - LOJA TESTE' }),
  linha({ 1: 'Período:', 52: '27/11/2026 00:00 A 29/11/2026 23:59' }),
  cabecalhoTrier,
  linha({}),
  subCabecalho,
  // 1) PIX simples: "CARTAO" com moeda "PIX" na linha de pagamento
  venda(301244, 'PIX', '07:07:24', { bruto: '26.48', pct: '4.98', desc: '-1.32', total: '25.16' }),
  pagamento('CARTAO', '25.16', 'PIX'),
  cabItens, item(36036, 'PRODUTO A'), item(51490, 'PRODUTO B'), // códigos de 5 dígitos NÃO podem virar "vendas"
  // 2) mista: PIX 85 + dinheiro 5 = 90
  venda(301307, 'PIX', '09:59:11', { tele: 'Sim', vend: '3', bruto: '101.66', pct: '11.47', desc: '-11.66', total: '90.00' }),
  pagamento('CARTAO', '85.00', 'PIX'),
  pagamento('DINHEIRO', '5.00'),
  cabItens, item(18345, 'PRODUTO C'),
  // 3) cartão com total ≥ 1000 (formato en-US "1,234.56")
  venda(301310, 'CARTAO', '10:30:00', { bruto: '1,234.56', total: '1,234.56' }),
  pagamento('CARTAO', '1,234.56', 'TODOS OS CARTOES'),
  // 4) devolução (Tipo = Dev, total negativo)
  venda(301253, 'PIX', '08:15:02', { tipo: 'Dev', vend: '16', bruto: '-37.79', pct: '28.55', desc: '10.79', total: '-27.00' }),
  // 5) dinheiro puro: entra na leitura (como no PDF), mas não é eletrônico
  venda(301311, 'DINHEIRO', '11:00:00', { bruto: '20.00', total: '20.00' }),
  pagamento('DINHEIRO', '20.00'),
  // 6) "GANHOU" (brinde) não é forma de pagamento: ignorada
  venda(301312, 'GANHOU', '11:05:00', { bruto: '9.00', total: '0.00' }),
  // 7) detalhamento que NÃO fecha com o total é descartado (trata como pagamento único)
  venda(301313, 'CARTAO', '12:00:00', { bruto: '50.00', total: '50.00' }),
  pagamento('CARTAO', '30.00', 'TODOS OS CARTOES'),
]

test('planilha do Trier (xlsx real): lê as vendas, ignora itens e "GANHOU", e divide pagamento misto', () => {
  const rows = parseTrierTable(planilhaTrier)
  assert.deepEqual(rows.map((r) => r.numero), ['301244', '301307', '301310', '301253', '301311', '301313'])

  const pix = rows[0]
  assert.equal(pix.forma, 'PIX')
  assert.equal(pix.valor, 25.16)
  assert.equal(pix.data, '27/11/2026')
  assert.equal(pix.hora, '07:07') // o segundo (07:07:24) sai
  assert.equal(pix.operador, '8')
  assert.equal(pix.isDev, false)
  assert.equal(pix.valorBruto, 26.48)
  assert.equal(pix.descontoPercentual, 4.98)
  assert.equal(pix.descontoValor, 1.32) // a coluna do desconto fica 1 à esquerda do título: o leitor acha
  assert.equal(pix.paymentBreakdown.length, 1)
  assert.deepEqual([pix.paymentBreakdown[0].forma, pix.paymentBreakdown[0].valor], ['PIX', 25.16])
  assert.equal(pix.splitPayment, false)

  const mista = rows[1]
  assert.equal(mista.tele, 'Sim')
  assert.equal(mista.operador, '3')
  assert.equal(mista.valor, 90)
  assert.deepEqual(mista.paymentBreakdown.map((p) => [p.forma, p.valor]), [['PIX', 85], ['DINHEIRO', 5]])
  assert.equal(mista.splitPayment, true)

  assert.equal(rows[2].valor, 1234.56) // "1,234.56" não vira 1,23456
  assert.equal(rows[3].isDev, true)
  assert.equal(rows[3].valor, -27)
  assert.equal(rows[4].forma, 'DINHEIRO')
  assert.deepEqual(rows[5].paymentBreakdown, []) // 30 ≠ 50: detalhamento descartado
})

test('planilha do Trier (xls antigo, colunas deslocadas) continua sendo lida', () => {
  const antiga = [
    ['RELATÓRIO'],
    ['', 'Num Venda', '', 'Cond Pagto', '', '', 'Emissao', 'Hora', '', 'Total Liquido', 'Vend'],
    ['268648', '', '', '', 'CARTAO', '30/07/26', '', '07:20', '', '44,99', '65'],
    ['268669', '', '', '', 'PIX', '30/07/26', '', '08:37', '', '34,00', '65'],
  ]
  const rows = parseTrierTable(antiga)
  assert.deepEqual(rows.map((r) => [r.numero, r.forma, r.data, r.hora, r.valor]), [['268648', 'CARTAO', '30/07/26', '07:20', 44.99], ['268669', 'PIX', '30/07/26', '08:37', 34]])
})

test('planilha do Trier: sem a tabela de vendas devolve vazio (a tela mostra o erro)', () => {
  assert.deepEqual(parseTrierTable([['a', 'b'], ['c', 'd']]), [])
})

test('planilha do Trier concilia com o recebimento certo, inclusive a venda mista', () => {
  const rows = parseTrierTable(planilhaTrier)
  const saida = reconcile({
    trier: { rows },
    pagpix: { rows: [{ data: '27/11/2026', hora: '09:58', valor: 85, status: 'PAGO', tipo: 'Delivery', operador: '3', raw: 'p' }, { data: '27/11/2026', hora: '07:08', valor: 25.16, status: 'PAGO', tipo: 'Balcao', operador: '8', raw: 'q' }] },
    cielo: { rows: [{ data: '27/11/2026', hora: '10:31', valor: 1234.56, forma: 'CARTAO', status: 'APROVADA', raw: 'c' }] },
  }, 0.5, 2)
  const porNumero = Object.fromEntries(saida.results.filter((r) => r.sale).map((r) => [r.sale.numero, r]))
  assert.equal(porNumero['301244'].status, 'CONCILIADA')
  assert.equal(porNumero['301307'].status, 'CONCILIADA') // 85 no PIX + 5 em dinheiro = 90
  assert.equal(porNumero['301310'].status, 'CONCILIADA')
  assert.equal(porNumero['301253'].status, 'DEVOLUCAO')
  assert.equal(porNumero['301313'].status, 'SEM_RECEBIMENTO')
  assert.equal(porNumero['301311'], undefined) // dinheiro puro não entra
})

// ---------------------------------------------------------------------------------------------------------------
// PDF do Trier: a divisão de pagamento de uma venda no pé da página continua no topo da seguinte
// ---------------------------------------------------------------------------------------------------------------
test('PDF do Trier: pagamento dividido que continua na página seguinte não se perde', () => {
  const linhas = [
    '301306 1 DINHEIRO * 27/11/2026 09:50:00 0 65 108512 0 0 16 20,00 0,00 0,00 20,00 20,00',
    'DINHEIRO 20,00',
    '301307 1 PIX * 27/11/2026 09:59:11 0 65 108513 0 0 3 101,66 11,47 -11,66 90,00 90,00',
    'Página 9 de 120',
    'Data:30/11/2026',
    'FARMACIA - LOJA TESTE',
    'Hora: 14:50:10',
    'Relação de Vendas',
    'Núm. Documento Vend % Vlr.Reem Total',
    'Venda Fil. Cond.Pagto Tipo Tele Emissão Hora ECF Modelo Fiscal Cliente Matríc. Dev. Vend. Vlr.bruto Desc. Vlr.Desc. Vlr.Líquido b. Líquido',
    'CARTAO 85,00 PIX',
    'DINHEIRO 5,00',
    'Código Descrição Produto Quant. Vlr.Unit',
    '18345 DORFLEX 1 8,77',
    '301308 1 DINHEIRO 27/11/2026 09:57:19 0 65 108514 0 0 16 63,96 36,01 -36,00 63,96 63,96',
    'DINHEIRO 63,96',
  ]
  const vendas = parseTrierLines(linhas)
  const mista = vendas.find((v) => v.numero === '301307')
  assert.deepEqual(mista.paymentBreakdown.map((p) => [p.forma, p.valor]), [['PIX', 85], ['DINHEIRO', 5]])
  assert.equal(mista.splitPayment, true)
  // a venda seguinte não herda pagamentos da anterior
  assert.deepEqual(vendas.find((v) => v.numero === '301308').paymentBreakdown.map((p) => p.valor), [63.96])
})

// ---------------------------------------------------------------------------------------------------------------
// Cielo em CSV (";" e Windows-1252) ou planilha
// ---------------------------------------------------------------------------------------------------------------
const cabecalhoCielo = 'Data da venda;Hora da venda;Estabelecimento;Forma de pagamento;Bandeira;Valor bruto;Valor Taxa/Tarifa;Valor líquido;Status da venda;Tipo de lançamento;Motivo;Data do lançamento;Data prevista do pagamento;Código de autorização;NSU/DOC;Código da venda;TID;Origem do cartão;ID Pix'
const csvCielo = [
  'Ouvidoria', '0800 000 0000', 'Atendimento de segunda a sexta', '', 'Relatório de vendas', cabecalhoCielo,
  '27/11/2026;07:52;123;Débito à vista;Visa;18,00;-0,14;17,86;Aprovada;Venda débito;;27/11/2026;28/11/2026;128337;587331;A1;;Emitido no Brasil;',
  '27/11/2026;08:42;123;Crédito parcelado loja 03x;Mastercard;1.114,00;-5,49;1.108,51;Aprovada;Venda parcelada;;27/11/2026;28/11/2026;211690;396088;A2;;Emitido no Brasil;',
  '27/11/2026;09:10;123;Pix;Pix;50,00;-0,35;49,65;Aprovada;Venda Pix;;27/11/2026;27/11/2026;;;A3;;;E123456789',
  '27/11/2026;09:30;123;Crédito à vista;Elo;75,50;-2,00;73,50;Cancelada;Venda crédito;;27/11/2026;28/11/2026;999;111;A4;;Emitido no Brasil;',
].join('\r\n')

test('Cielo em CSV: forma, bandeira, valor BRUTO, Pix e status', () => {
  const rows = parseCieloCsv(csvCielo)
  assert.equal(rows.length, 4)
  assert.deepEqual([rows[0].forma, rows[0].tipo, rows[0].bandeira, rows[0].valor, rows[0].status, rows[0].hora, rows[0].data], ['CARTAO', 'Débito', 'VISA', 18, 'APROVADA', '07:52', '27/11/2026'])
  assert.deepEqual([rows[1].tipo, rows[1].bandeira, rows[1].valor, rows[1].parcelas], ['Crédito', 'MASTERCARD', 1114, '3']) // "1.114,00" → 1114
  assert.deepEqual([rows[2].forma, rows[2].tipo, rows[2].bandeira], ['PIX', 'PIX', 'PIX'])
  assert.equal(rows[3].status, 'CANCELADA') // fica de fora da conciliação (só APROVADA entra)
  assert.ok(rows[0].raw.includes('NSU 587331')) // o NSU torna cada linha única
  assert.equal(new Set(rows.map((r) => r.raw)).size, 4)
})

test('Cielo em CSV: arquivo em Windows-1252 (acentos) e separador "," também são lidos', async () => {
  const bytes = Buffer.from(csvCielo, 'latin1')
  const viaArquivo = await parseCieloFile({ name: 'Vendas_cielo.csv', arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) })
  assert.equal(viaArquivo[0].tipo, 'Débito') // "Débito" decodificado certo, sem �
  const virgulas = ['Data da venda,Hora da venda,Forma de pagamento,Bandeira,Valor bruto,Status da venda', '27/11/2026,07:52,Débito à vista,Visa,"18,00",Aprovada'].join('\n')
  assert.equal(parseCieloCsv(virgulas)[0].valor, 18)
})

test('Cielo: arquivo sem as colunas esperadas dá erro claro; planilha em matriz também é lida', async () => {
  await assert.rejects(() => parseCieloFile({ name: 'qualquer.csv', arrayBuffer: async () => new TextEncoder().encode('a;b\n1;2').buffer }), /colunas da Cielo/)
  const matriz = [['Data da venda', 'Hora da venda', 'Forma de pagamento', 'Bandeira', 'Valor bruto', 'Status da venda'], ['27/11/2026', '07:52', 'Débito à vista', 'Visa', '18.00', 'Aprovada']]
  assert.equal(parseCieloTable(matriz)[0].valor, 18)
})

test('Cielo CSV concilia com a venda do Trier (valor bruto) e deixa o Pix para o caminho do Pix', () => {
  const rows = parseCieloCsv(csvCielo)
  const vendas = [
    { numero: '1', forma: 'CARTAO', data: '27/11/2026', hora: '07:50', valor: 18, operador: '8', tele: '', isDev: false, raw: 'a' },
    { numero: '2', forma: 'CARTAO', data: '27/11/2026', hora: '08:40', valor: 1114, operador: '8', tele: '', isDev: false, raw: 'b' },
    { numero: '3', forma: 'PIX', data: '27/11/2026', hora: '09:08', valor: 50, operador: '8', tele: '', isDev: false, raw: 'c' },
  ]
  const saida = reconcile({ trier: { rows: vendas }, cielo: { rows } }, 0.5, 2)
  assert.deepEqual(saida.results.map((r) => r.status), ['CONCILIADA', 'CONCILIADA', 'CONCILIADA']) // o Pix da Cielo também concilia vendas em PIX
  assert.equal(saida.semVenda.length, 0) // a venda cancelada não é recebimento
})

// ---------------------------------------------------------------------------------------------------------------
// Janela de horário
// ---------------------------------------------------------------------------------------------------------------
test('conciliação fora da janela de horário é sinalizada (não aparece como conciliação normal)', () => {
  const venda = (hora) => ({ numero: '1', forma: 'CARTAO', data: '27/11/2026', hora, valor: 36.99, operador: '8', tele: '', isDev: false, raw: 'x' })
  const recebimento = { data: '27/11/2026', hora: '13:41', valor: 36.99, forma: 'CARTAO', status: 'APROVADA', raw: 'y' }
  const longe = reconcile({ trier: { rows: [venda('10:51')] }, cielo: { rows: [recebimento] } }, 0.5, 2).results[0]
  assert.equal(longe.status, 'CONCILIADA')
  assert.equal(longe.foraDaJanela, true)
  assert.equal(longe.diferencaMinutos, 170)
  assert.match(longe.motivo, /fora da janela de 2 h/)

  const perto = reconcile({ trier: { rows: [venda('13:35')] }, cielo: { rows: [recebimento] } }, 0.5, 2).results[0]
  assert.equal(perto.foraDaJanela, false)
  assert.equal(perto.motivo, null)
})

// ---------------------------------------------------------------------------------------------------------------
// Vendedor do PaggPix (texto) → código do Trier: independe de acento/maiúscula e não confunde os dois "José".
// ---------------------------------------------------------------------------------------------------------------
test('findOperadorCode reconhece o nome com acento, minúscula e nome parcial', () => {
  assert.equal(findOperadorCode('João victor dornelas de araujo'), '12')
  assert.equal(findOperadorCode('JOAO VICTOR'), '12')
  assert.equal(findOperadorCode('Cláudia Rodrigues'), '13')
  assert.equal(findOperadorCode('katia rejane do nascimento'), '8')
})

test('findOperadorCode separa os dois José pelo segundo nome e não adivinha quando só há "José"', () => {
  assert.equal(findOperadorCode('José Wesley de Souza Maranhão'), '4')
  assert.equal(findOperadorCode('JOSE RAMOS DA SILVA JUNIOR'), '17')
  assert.equal(findOperadorCode('José'), null)
  assert.equal(findOperadorCode('Fulano de Tal'), null)
})

test('findOperadorCode ainda lê o código numérico do Trier numa linha de PDF', () => {
  assert.equal(findOperadorCode('301244 PIX 07:07 12 25,16'), '12')
})
