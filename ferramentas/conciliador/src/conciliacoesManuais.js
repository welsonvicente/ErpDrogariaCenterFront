// Decisões manuais do analista (conciliar, desconciliar, vincular devolução). Cada uma vale para a venda e o recebimento
// em que foi feita, e não para o relatório: por isso sobrevive a uma nova busca e volta a valer quando os dois reaparecem.
import { reconciliationSaleKey } from './reconciliation.js'

/** Depois disso a decisão é descartada, para o que é salvo no banco não crescer sem fim. */
export const DIAS_DE_GUARDA = 90

const chavesDeVenda = (par) => par.saleKeys || [par.saleKey]
const chavesDeRecebimento = (par) => par.receiptKeys || [par.receiptKey]
const cruza = (a, b) => a.some((chave) => b.includes(chave))

function recente(data, agora) {
  const instante = Date.parse(data ?? '')
  return !Number.isFinite(instante) || agora - instante <= DIAS_DE_GUARDA * 86_400_000
}

export function descartarAntigas(mapa, agora = Date.now()) {
  return Object.fromEntries(Object.entries(mapa ?? {}).filter(([, item]) => recente(item?.createdAt, agora)))
}

/** O recebimento informado à mão está todo na própria chave: receipt|Manual|data|hora|valor|tipo|bandeira|texto. */
function recebimentoManual(chave, criadoEm) {
  const partes = String(chave).split('|')
  if (partes[0] !== 'receipt' || partes[1] !== 'Manual' || partes.length < 8) return null
  const [, , data, hora, valor, tipo, bandeira, ...texto] = partes
  return { fonte: 'Manual', data, hora, valor: Number(valor), tipo, forma: tipo, bandeira, raw: texto.join('|'), status: 'MANUAL', createdAt: criadoEm }
}

/**
 * Refaz, a partir do histórico de alterações, as decisões que não estão mais aplicadas (versões antigas apagavam tudo a
 * cada busca). Devolve só o que falta: o que existe hoje nunca é trocado. O histórico guarda apenas o primeiro
 * recebimento de cada conciliação, então as que juntaram vários vêm em `refazer`, com o número das vendas.
 */
export function recuperarDoHistorico(historico, vendas, atuais = {}, agora = Date.now()) {
  const porNumero = new Map((vendas ?? []).map((venda) => [String(venda.numero), reconciliationSaleKey(venda)]))
  let pares = []
  const recibos = {}
  const bloqueios = {}
  const devolucoes = {}
  const incompletas = new Map()

  const emOrdem = [...(historico ?? [])].filter((item) => recente(item.timestamp, agora)).sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
  for (const item of emOrdem) {
    const { type: tipo, saleKey, receiptKey, timestamp } = item
    const descricao = String(item.description ?? '')
    if (!saleKey) continue
    if (tipo === 'manual_match') {
      const grupo = /^\d+ vendas \(([^)]+)\)/.exec(descricao)
      const numeros = grupo ? grupo[1].split(',').map((n) => n.trim()) : [String(item.saleNumber ?? '')]
      const saleKeys = grupo ? numeros.map((n) => porNumero.get(n)) : [saleKey]
      const quantos = Number(/vinculadas a (\d+) recebimento/.exec(descricao)?.[1] ?? 1)
      const conhecidas = saleKeys.filter(Boolean)
      pares = pares.filter((par) => !cruza(par.saleKeys, conhecidas.length ? conhecidas : [saleKey]) && !par.receiptKeys.includes(receiptKey))
      for (const chave of [saleKey, ...conhecidas]) delete bloqueios[chave]
      if (quantos !== 1 || !receiptKey || conhecidas.length !== saleKeys.length) { incompletas.set(saleKey, numeros.join(', ')); continue }
      incompletas.delete(saleKey)
      pares.push({ groupId: `recuperado-${item.id}`, saleKey: saleKeys[0], saleKeys, receiptKey, receiptKeys: [receiptKey], createdAt: timestamp })
      const manual = recebimentoManual(receiptKey, timestamp)
      if (manual) recibos[receiptKey] = { ...manual, saleKey: saleKeys[0] }
    } else if (tipo === 'unmatch' && receiptKey) {
      pares = pares.filter((par) => !par.saleKeys.includes(saleKey) && !par.receiptKeys.includes(receiptKey))
      incompletas.delete(saleKey)
      bloqueios[saleKey] = { saleKey, receiptKey, receiptKeys: [receiptKey], createdAt: timestamp }
    } else if (tipo === 'restore') {
      delete bloqueios[saleKey]
    } else if (tipo === 'return_match') {
      const devolvida = porNumero.get(/devolução (\d+)/.exec(descricao)?.[1] ?? '')
      if (devolvida) devolucoes[saleKey] = { saleKey, returnSaleKey: devolvida, createdAt: timestamp }
    } else if (tipo === 'return_restore') {
      delete devolucoes[saleKey]
    }
  }

  const paresAtuais = Object.values(atuais.manualMatches ?? {})
  const bloqueiosAtuais = atuais.manualUnmatches ?? {}
  const jaDecidida = (chave) => Boolean(bloqueiosAtuais[chave] || atuais.returnMatches?.[chave] || paresAtuais.some((par) => chavesDeVenda(par).includes(chave)))
  const novos = pares.filter((par) => !par.saleKeys.some(jaDecidida) && !paresAtuais.some((atual) => cruza(chavesDeRecebimento(atual), par.receiptKeys)))
  const manualMatches = Object.fromEntries(novos.map((par) => [par.groupId, par]))
  const manualReceipts = Object.fromEntries(novos.flatMap((par) => par.receiptKeys).filter((chave) => recibos[chave]).map((chave) => [chave, recibos[chave]]))
  const manualUnmatches = Object.fromEntries(Object.entries(bloqueios).filter(([chave]) => !jaDecidida(chave)))
  const returnMatches = Object.fromEntries(Object.entries(devolucoes).filter(([chave]) => !jaDecidida(chave)))
  const refazer = [...incompletas].filter(([chave]) => !jaDecidida(chave)).map(([, numeros]) => numeros)

  return { manualMatches, manualReceipts, manualUnmatches, returnMatches, refazer, total: novos.length + Object.keys(returnMatches).length }
}
