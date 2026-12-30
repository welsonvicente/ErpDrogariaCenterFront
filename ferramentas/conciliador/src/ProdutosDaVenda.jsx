import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { buscarItensDaVendaTrier, temServidor } from './armazenamento.js'
import { formatMoney } from './reconciliation.js'
import CopiarNumero from './CopiarNumero.jsx'

/** Venda já aberta nesta visita não é buscada de novo no Trier. */
const jaBuscadas = new Map()

const dataIso = (data) => {
  const partes = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(data || '')
  return partes ? `${partes[3]}-${partes[2]}-${partes[1]}` : ''
}

/**
 * O número da venda, clicável: abre os produtos vendidos, lidos do Trier na hora. Vale para venda que veio da API ou da
 * planilha (o número e o dia são os mesmos). Sem login no PharmaMind ou sem data, não abre produtos: fica o texto e o botão
 * de copiar.
 */
export default function NumeroDaVenda({ venda, rotulo }) {
  const [aberta, setAberta] = useState(false)
  const numero = String(venda?.numero ?? '').split('#')[0]
  const data = dataIso(venda?.data)
  const texto = rotulo ?? numero
  if (!/^\d+$/.test(numero)) return texto
  const temProdutos = Boolean(data) && temServidor()
  return <span className="venda-numero">
    {temProdutos ? <button type="button" className="venda-link" title="Ver os produtos desta venda" onClick={() => setAberta(true)}>{texto}</button> : texto}
    <CopiarNumero numero={numero} />
    {aberta && <ProdutosDaVenda numero={numero} data={data} devolucao={Boolean(venda.isDev)} onClose={() => setAberta(false)} />}
  </span>
}

function ProdutosDaVenda({ numero, data, devolucao, onClose }) {
  const chave = `${data}:${numero}:${devolucao}`
  const [resposta, setResposta] = useState(() => jaBuscadas.get(chave) ?? null)
  const [erro, setErro] = useState('')
  const [tentativa, setTentativa] = useState(0)

  useEffect(() => {
    if (jaBuscadas.has(chave)) return undefined
    let ativo = true
    setErro('')
    buscarItensDaVendaTrier(numero, data, devolucao)
      .then((corpo) => { jaBuscadas.set(chave, corpo); if (ativo) setResposta(corpo) })
      .catch((falha) => { if (ativo) setErro(falha.message) })
    return () => { ativo = false }
  }, [chave, numero, data, devolucao, tentativa])

  // Na captura: o Esc fecha só esta janela, não a investigação que estiver por baixo.
  useEffect(() => {
    const fechar = (event) => {
      if (event.key !== 'Escape' && event.key !== 'Esc') return
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', fechar, true)
    return () => window.removeEventListener('keydown', fechar, true)
  }, [onClose])

  return createPortal(
    <div className="itens-fundo no-print" role="presentation" onMouseDown={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) onClose() }}>
      <section className="itens-janela" role="dialog" aria-modal="true" aria-label={`Produtos da venda ${numero}`}>
        <header>
          <div><h3>{resposta?.devolucao ? 'Devolução' : 'Venda'} {numero}</h3>{resposta && <p>{resposta.data} · {resposta.hora}</p>}</div>
          <button type="button" onClick={onClose} aria-label="Fechar">×</button>
        </header>
        {!resposta && !erro && <p className="itens-aviso">Buscando os produtos no Trier…</p>}
        {erro && !resposta && <div className="itens-aviso erro"><p>{erro}</p><button type="button" onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</button></div>}
        {resposta && <>
          <ul>
            {resposta.itens.map((item, indice) => <li key={`${item.codigo}-${indice}`}>
              <div><b>{item.nome}</b><small>{item.quantidade.toLocaleString('pt-BR')} un.{item.desconto > 0 ? ` · desconto ${formatMoney(item.desconto)}` : ''}</small></div>
              <strong>{formatMoney(item.liquido)}</strong>
            </li>)}
            {!resposta.itens.length && <li><small>O Trier não informou produtos nesta venda.</small></li>}
          </ul>
          <footer>
            <span>{resposta.desconto > 0 ? `Sem desconto: ${formatMoney(resposta.bruto)} · desconto: ${formatMoney(resposta.desconto)}` : 'Sem desconto'}</span>
            <b>Total: {formatMoney(resposta.liquido)}</b>
          </footer>
        </>}
      </section>
    </div>,
    document.body,
  )
}
