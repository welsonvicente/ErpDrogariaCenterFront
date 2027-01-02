import type { Metas, MesDeMetas, Nivel, Proximo } from '../../services/metasService';
import { ROTULO_NIVEL } from '../../services/metasService';
import { CampoValor, dinheiro, SeloNivel } from './comum';
import type { Acoes } from './tipos';

function Barra({ venda, metas }: { venda: number | null; metas: Metas | null }) {
  if (venda === null || !metas || metas.diamante <= 0) return null;
  const largura = (v: number) => `${Math.min(100, (v / metas.diamante) * 100)}%`;
  return (
    <div className="mt-barra" aria-hidden>
      <i style={{ width: largura(venda) }} />
      <b style={{ left: largura(metas.verde) }} />
      <b style={{ left: largura(metas.ouro) }} />
    </div>
  );
}

function Falta({ venda, nivel, proximo }: { venda: number | null; nivel: Nivel | null; proximo: Proximo | null }) {
  if (venda === null) return <p className="mt-dica">Sem leitura de vendas ainda.</p>;
  if (!proximo) return nivel === 'DIAMANTE' ? <p className="mt-dica">🎉 Bateu a Diamante.</p> : null;
  return (
    <p className="mt-dica">
      Falta <strong>{dinheiro(proximo.falta)}</strong> para a {ROTULO_NIVEL[proximo.nivel]}
      {proximo.porDia !== null && (
        <>
          {' '}
          · <strong>{dinheiro(proximo.porDia)}</strong> por dia
        </>
      )}
    </p>
  );
}

export function Painel({ mes, acoes }: { mes: MesDeMetas; acoes: Acoes }) {
  const aberto = mes.status === 'ABERTO';
  const vendedores = mes.pessoas.filter((p) => p.funcao === 'VENDEDOR' && !p.ferias).sort((a, b) => (b.venda ?? -1) - (a.venda ?? -1));
  return (
    <div className="mt-coluna">
      <article className="card mt-cartao mt-loja">
        <header>
          <h3>Loja</h3>
          <SeloNivel nivel={mes.loja.nivel} />
        </header>
        <strong className="mt-grande">{dinheiro(mes.loja.venda)}</strong>
        <Barra venda={mes.loja.venda} metas={mes.loja.metas} />
        {mes.loja.metas && (
          <p className="mt-dica">
            Verde {dinheiro(mes.loja.metas.verde)} · Ouro {dinheiro(mes.loja.metas.ouro)} · Diamante {dinheiro(mes.loja.metas.diamante)}
          </p>
        )}
        <Falta venda={mes.loja.venda} nivel={mes.loja.nivel} proximo={mes.loja.proximo} />
        {mes.loja.anoAnterior !== null && <p className="mt-dica">Mesmo mês do ano passado: {dinheiro(mes.loja.anoAnterior)}</p>}
        {aberto && <CampoValor rotulo="Total digitado (se o Trier não responder)" valor={mes.vendaLojaManual} aoGravar={(v) => acoes.mes({ vendaLojaManual: v })} placeholder="Usa o Trier" />}
      </article>

      {!vendedores.length && <p className="mt-dica">Cadastre a equipe na aba Configuração.</p>}
      <div className="mt-grade">
        {vendedores.map((p) => (
          <article key={p.id} className="card mt-cartao">
            <header>
              <h3>{p.nome}</h3>
              <SeloNivel nivel={p.nivel} />
            </header>
            <strong className="mt-grande">{dinheiro(p.venda)}</strong>
            {p.vendaManual !== null && <span className="mt-manual">digitado à mão</span>}
            <Barra venda={p.venda} metas={p.metas} />
            <Falta venda={p.venda} nivel={p.nivel} proximo={p.proximo} />
            {aberto && (
              <details>
                <summary>Digitar a venda</summary>
                <CampoValor rotulo="Venda do mês (vazio = usa o Trier)" valor={p.vendaManual} aoGravar={(v) => acoes.linha(p.id, { vendaManual: v })} />
              </details>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
