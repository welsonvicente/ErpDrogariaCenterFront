import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { ehArquivoCieloEdi, parseCieloEdi, parseCieloEdiArquivos } from './cieloEdi.js'
import { parseTrierApi, reconcile } from './reconciliation.js'

/** Monta um registro de largura fixa colocando cada valor na posição do manual (1 = primeiro caractere). */
function registro(tamanho, campos) {
  const linha = Array(tamanho).fill(' ')
  for (const [posicao, valor] of Object.entries(campos)) {
    String(valor).split('').forEach((c, i) => { linha[Number(posicao) - 1 + i] = c })
  }
  return linha.join('')
}
const dinheiro = (valor) => String(Math.round(Math.abs(valor) * 100)).padStart(13, '0')

const cabecalho = (tipo, extra = {}) => registro(250, { 1: '0', 2: '1234567890', 12: '20261210', 20: '20261210', 28: '20261210', 36: '0001394', 43: 'CIELO', 48: tipo, 50: 'I', 71: '015', 74: '01', 76: 'N', ...extra })
const rodape = (total, extra = {}) => registro(250, { 1: '9', 2: String(total).padStart(11, '0'), 13: '+', 14: '00000000000000000', ...extra })

function vendaE({ nsu = '000123', auth = 'A1B2C3', lancamento = '02', liquidacao = '002', bandeira = '001', parcela = '00', total = '00', totalVenda = 100, bruto = totalVenda, hora = '143015', data = '09122026', terminal = '01457799', rejeitada = 'N', ...resto } = {}) {
  return registro(760, {
    1: 'E', 2: '1234567890', 12: bandeira, 15: liquidacao, 18: parcela, 20: total, 22: auth, 28: lancamento,
    164: rejeitada, 176: nsu, 247: '+', 248: dinheiro(totalVenda), 261: '+', 262: dinheiro(bruto), 275: '+', 276: dinheiro(bruto * 0.97),
    471: hora, 544: terminal, 566: data, 574: data, 582: data, ...resto,
  })
}
const pixRegistro = ({ tipo = '01', data = '261209', hora = '101530', id = 'E00000000202612091015AB12CD34EF56', valor = 50, terminal = '01457799' } = {}) =>
  registro(400, { 1: '8', 2: '1234567890', 12: tipo, 14: data, 20: hora, 26: id, 74: '+', 75: dinheiro(valor), 88: '+', 89: dinheiro(0.07), 102: '+', 103: dinheiro(valor - 0.07), 162: terminal })

const arquivo03 = (...registros) => [cabecalho('03'), ...registros, rodape(registros.length)].join('\n')
const arquivo16 = (...registros) => [cabecalho('16'), ...registros, rodape(registros.length)].join('\n')

/** Confere só os campos informados (o objeto lido tem outros). */
const contem = (real, esperado) => { for (const [chave, valor] of Object.entries(esperado)) assert.deepEqual(real[chave], valor, `campo "${chave}"`) }
const lanca = (fn, padrao) => assert.throws(fn, (erro) => padrao.test(erro.message), `esperava erro com ${padrao}`)

describe('Cielo EDI — CIELO03 (cartão)', () => {
  it('lê uma venda de crédito à vista com data, hora, valor bruto, bandeira, NSU, autorização e terminal', () => {
    const { rows, tipoArquivo } = parseCieloEdi(arquivo03(vendaE({ totalVenda: 137.5 })))
    assert.equal(tipoArquivo, '03')
    assert.equal(rows.length, 1)
    contem(rows[0], { data: '09/12/2026', hora: '14:30', valor: 137.5, valorLiquido: 133.38, forma: 'CARTAO', tipo: 'Crédito', bandeira: 'VISA', parcelas: '1', status: 'APROVADA', nsu: '000123', autorizacao: 'A1B2C3', terminal: '01457799' })
    assert.equal(rows[0].raw, '09/12/2026 14:30 Crédito VISA R$ 137,50 NSU 000123 Aut A1B2C3 Term 01457799')
    assert.doesNotMatch(rows[0].raw, /PIX/i)
  })

  it('venda parcelada vira UMA venda, pelo valor total (não pela parcela)', () => {
    const parcelas = [1, 2, 3].map((n) => vendaE({ nsu: '000500', auth: 'ZZ9988', lancamento: '03', parcela: `0${n}`, total: '03', totalVenda: 300, bruto: 100 }))
    const { rows } = parseCieloEdi(arquivo03(...parcelas))
    assert.equal(rows.length, 1)
    contem(rows[0], { valor: 300, parcelas: '3', tipo: 'Crédito', valorLiquido: 291 })
    assert.match(rows[0].raw, /3x/)
  })

  it('débito, voucher e as bandeiras conhecidas; código de bandeira desconhecido não é inventado', () => {
    const { rows } = parseCieloEdi(arquivo03(
      vendaE({ nsu: '000001', lancamento: '01', liquidacao: '001', bandeira: '002' }),
      vendaE({ nsu: '000002', liquidacao: '004', bandeira: '007' }),
      vendaE({ nsu: '000003', bandeira: '099' }),
    ))
    assert.deepEqual(rows.map((r) => [r.tipo, r.bandeira]), [['Débito', 'MASTERCARD'], ['Voucher', 'ELO'], ['Crédito', 'Bandeira 099']])
  })

  it('ignora o que não é venda (ajustes/débitos de tipo 10) e vendas rejeitadas, e conta o que ignorou', () => {
    const { rows, ignorados } = parseCieloEdi(arquivo03(
      vendaE({ nsu: '000001' }),
      vendaE({ nsu: '000000', lancamento: '10', totalVenda: 29.13 }),
      vendaE({ nsu: '000002', rejeitada: 'S' }),
    ))
    assert.equal(rows.length, 1)
    assert.deepEqual(ignorados, { 'lançamento tipo 10 (ajuste ou débito, não é venda)': 1, 'venda rejeitada': 1 })
  })

  it('o mesmo arquivo lido duas vezes (ou um reprocessado) não duplica venda', () => {
    const texto = arquivo03(vendaE({ nsu: '000001' }), vendaE({ nsu: '000002', totalVenda: 20 }))
    const { rows } = parseCieloEdiArquivos([{ nome: 'a.TXT', texto }, { nome: 'a-de-novo.TXT', texto }])
    assert.equal(rows.length, 2)
  })

  it('duas vendas iguais em valor, mas com NSU/hora diferentes, continuam duas vendas', () => {
    const { rows } = parseCieloEdi(arquivo03(vendaE({ nsu: '000001', hora: '100000' }), vendaE({ nsu: '000002', hora: '100100' })))
    assert.equal(rows.length, 2)
  })

  it('tolera linhas com os espaços finais cortados e fim de linha do Windows', () => {
    const texto = arquivo03(vendaE({ nsu: '000007' })).split('\n').map((l) => l.trimEnd()).join('\r\n') + '\r\n'
    assert.equal(parseCieloEdi(texto).rows.length, 1)
  })
})

describe('Cielo EDI — CIELO16 (Pix)', () => {
  it('lê o Pix da maquininha com data AAMMDD, hora HHMMSS, valor bruto, ID Pix e terminal', () => {
    const { rows, tipoArquivo } = parseCieloEdi(arquivo16(pixRegistro({ valor: 64.9 })))
    assert.equal(tipoArquivo, '16')
    assert.equal(rows.length, 1)
    contem(rows[0], { data: '09/12/2026', hora: '10:15', valor: 64.9, valorLiquido: 64.83, forma: 'PIX', tipo: 'PIX', bandeira: 'PIX', pixId: 'E00000000202612091015AB12CD34EF56', terminal: '01457799', status: 'APROVADA' })
    assert.match(rows[0].raw, /PIX/)
  })

  it('devolução, ajuste e Pix entre pessoas não entram como venda', () => {
    const { rows, ignorados } = parseCieloEdi(arquivo16(pixRegistro(), pixRegistro({ tipo: '03', id: 'E1' }), pixRegistro({ tipo: '04', id: 'E2' })))
    assert.equal(rows.length, 1)
    assert.deepEqual(ignorados, { 'ajuste ou devolução de Pix': 1, 'Pix entre pessoas (P2P)': 1 })
  })

  it('CIELO03 e CIELO16 juntos viram uma lista só, em ordem de data e hora', () => {
    const { rows, resumo } = parseCieloEdiArquivos([
      { nome: 'CIELO16.TXT', texto: arquivo16(pixRegistro({ hora: '090000' })) },
      { nome: 'CIELO03.TXT', texto: arquivo03(vendaE({ hora: '080000' }), vendaE({ nsu: '000002', hora: '100000' })) },
    ])
    assert.deepEqual(rows.map((r) => r.hora), ['08:00', '09:00', '10:00'])
    assert.deepEqual(resumo.map((r) => [r.tipoArquivo, r.linhas]), [['16', 1], ['03', 2]])
  })
})

describe('Cielo EDI — arquivos que não servem', () => {
  it('reconhece o cabeçalho do EDI da Cielo', () => {
    assert.equal(ehArquivoCieloEdi(arquivo03(vendaE())), true)
    assert.equal(ehArquivoCieloEdi('Data da venda;Valor bruto\n09/12/2026;10,00'), false)
    assert.equal(ehArquivoCieloEdi(''), false)
  })

  it('CIELO04 (pagamentos) é recusado com orientação, sem importar nada', () => {
    lanca(() => parseCieloEdi([cabecalho('04'), rodape(0)].join('\n'), 'CIELO04D.TXT'), /CIELO04 \(pagamentos\).*CIELO03.*CIELO16/)
  })

  it('arquivo de outro tipo (09, 15) e arquivo que não é da Cielo também são recusados', () => {
    lanca(() => parseCieloEdi([cabecalho('09'), rodape(0)].join('\n'), 'x.TXT'), /CIELO09/)
    lanca(() => parseCieloEdi('qualquer coisa', 'x.TXT'), /não parece um arquivo do Extrato Eletrônico/)
  })

  it('layout de outra versão é recusado em vez de ler campos nas posições erradas', () => {
    lanca(() => parseCieloEdi([cabecalho('03', { 71: '016' }), rodape(0)].join('\n'), 'x.TXT'), /layout 016/)
  })

  it('arquivo cortado (sem rodapé ou com menos registros que o rodapé informa) é recusado', () => {
    const completo = arquivo03(vendaE({ nsu: '000001' }), vendaE({ nsu: '000002' }))
    lanca(() => parseCieloEdi(completo.split('\n').slice(0, -1).join('\n'), 'x.TXT'), /incompleto/)
    lanca(() => parseCieloEdi(completo.split('\n').filter((_, i) => i !== 1).join('\n'), 'x.TXT'), /rodapé informa 2 registros e li 1/)
  })
})

describe('Cielo EDI — conciliação com a Trier', () => {
  it('as linhas do EDI (cartão, parcelado e Pix) conciliam com as vendas da Trier', () => {
    const parcelas = [1, 2].map((n) => vendaE({ nsu: '000900', auth: 'PARC01', lancamento: '03', parcela: `0${n}`, total: '02', totalVenda: 200, bruto: 100, hora: '110000' }))
    const { rows } = parseCieloEdiArquivos([
      { nome: 'CIELO03.TXT', texto: arquivo03(vendaE({ totalVenda: 137.5, hora: '143015' }), ...parcelas) },
      { nome: 'CIELO16.TXT', texto: arquivo16(pixRegistro({ valor: 64.9, hora: '101530' })) },
    ])
    const trier = (numero, forma, hora, valor) => ({ numero, forma, operador: '8', tele: '', isDev: false, numeroOrigem: null, data: '09/12/2026', hora, valor, valorBruto: valor, descontoValor: 0, descontoPercentual: 0, valorLiquido: valor, pagamentos: [{ forma, valor }] })
    const vendas = parseTrierApi([trier('1', 'CARTAO', '14:30:10', 137.5), trier('2', 'CARTAO', '11:00:05', 200), trier('3', 'PIX', '10:15:40', 64.9)])
    const saida = reconcile({ trier: { rows: vendas }, cielo: { rows } }, 0.01, 2)
    const porVenda = new Map(saida.results.filter((linha) => linha.sale).map((linha) => [linha.sale.numero, linha.status]))
    assert.deepEqual([...porVenda.entries()].sort(), [['1', 'CONCILIADA'], ['2', 'CONCILIADA'], ['3', 'CONCILIADA']])
  })
})
