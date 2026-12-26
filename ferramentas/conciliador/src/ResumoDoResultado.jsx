import { useState } from 'react'

const CHAVE_FECHADO = 'drogaria-center:conciliador:resumo-fechado'

/**
 * Resumo da conciliação em um quadro só: quantidade e valor lado a lado, separados por assunto.
 * Linha com `aba` é clicável e abre a lista daquele grupo. Linha zerada só aparece se tiver `sempre`.
 */
export default function ResumoDoResultado({ percentual, larguraDaBarra, conciliado, total, diferenca, filtro, grupos, onAbrir, formatMoney }) {
  // quem minimiza continua vendo minimizado na próxima vez
  const [fechado, setFechado] = useState(() => { try { return window.localStorage.getItem(CHAVE_FECHADO) === 'sim' } catch { return false } })
  const alternar = () => {
    try { window.localStorage.setItem(CHAVE_FECHADO, fechado ? 'nao' : 'sim') } catch { /* sem armazenamento: vale até fechar a página */ }
    setFechado(!fechado)
  }
  return <section className={`resumo${fechado ? ' fechado' : ''}`} aria-label="Resumo da conciliação">
    <div className="resumo-topo">
      <strong className="resumo-percentual">{percentual}%<small>conciliado</small></strong>
      <div className="resumo-medida">
        <p><b>{formatMoney(conciliado)}</b> conciliados de {formatMoney(total)} em vendas{diferenca > 0 && <> · diferença de valor <b className="text-amber">{formatMoney(diferenca)}</b></>}</p>
        <div className="resumo-barra" role="presentation"><i style={{ width: `${Math.min(100, larguraDaBarra)}%` }} /></div>
        <small>{filtro}</small>
      </div>
      <button type="button" className="review-button resumo-alternar no-print" aria-expanded={!fechado} onClick={alternar}>{fechado ? 'Mostrar resumo ▾' : 'Minimizar ▴'}</button>
    </div>
    <div className="resumo-grupos">{grupos.map((grupo) => <div className={`resumo-grupo ${grupo.tom ?? ''}`} key={grupo.titulo}>
      <h4>{grupo.titulo}</h4>
      {grupo.linhas.filter((linha) => linha.sempre || linha.quantidade > 0).map((linha) => {
        const conteudo = <><span>{linha.rotulo}{linha.detalhe && <small>{linha.detalhe}</small>}</span><b>{linha.quantidade}</b><em>{formatMoney(linha.valor)}</em></>
        return linha.aba
          ? <button type="button" className="resumo-linha" key={linha.rotulo} title="Ver a lista" onClick={() => onAbrir(linha.aba)}>{conteudo}</button>
          : <div className="resumo-linha" key={linha.rotulo}>{conteudo}</div>
      })}
    </div>)}</div>
  </section>
}
