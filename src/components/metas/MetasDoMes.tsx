import type { MesDeMetas, PessoaDoMes } from '../../services/metasService';
import { CampoValor, dinheiro, nomeDoMes } from './comum';
import type { Acoes } from './tipos';

const NIVEIS = [
  ['verde', 'Verde', 'pctVerde', 'metaVerde'],
  ['ouro', 'Ouro', 'pctOuro', 'metaOuro'],
  ['diamante', 'Diamante', 'pctDiamante', 'metaDiamante'],
] as const;

function Pessoa({ p, mes, acoes }: { p: PessoaDoMes; mes: MesDeMetas; acoes: Acoes }) {
  const aberto = mes.status === 'ABERTO';
  const aprovadas = !!mes.metasAprovadasEm;
  const podeRecalcular = aberto && !aprovadas;
  return (
    <article className="card mt-cartao">
      <header>
        <h3>{p.nome}</h3>
        <label className="mt-marca">
          <input type="checkbox" checked={p.ferias} disabled={!podeRecalcular} onChange={(e) => acoes.linha(p.id, { ferias: e.target.checked })} />
          Férias
        </label>
      </header>

      <table className="mt-tabela">
        <tbody>
          {p.meses.map((m) => (
            <tr key={m.competencia}>
              <td>
                <label className="mt-marca">
                  <input type="checkbox" checked={m.usar} disabled={!podeRecalcular} onChange={(e) => acoes.linha(p.id, { base: { [m.competencia]: { usar: e.target.checked } } })} />
                  {nomeDoMes(m.competencia)}
                </label>
              </td>
              <td className={m.usar ? '' : 'mt-fora'}>
                {dinheiro(m.valor)}
                {m.digitado && <span className="mt-manual"> à mão</span>}
              </td>
            </tr>
          ))}
          <tr>
            <td>Base usada</td>
            <td>
              <strong>{dinheiro(p.base)}</strong>
            </td>
          </tr>
          {p.anoAnterior !== null && (
            <tr>
              <td>{nomeDoMes(mes.mesAnoAnterior)}</td>
              <td className="mt-dica">{dinheiro(p.anoAnterior)}</td>
            </tr>
          )}
        </tbody>
      </table>

      {p.ferias ? (
        <p className="mt-dica">De férias: sem meta neste mês. Parte das vendas vai para a Ouro e a Diamante dos colegas do turno.</p>
      ) : (
        <div className="mt-niveis">
          {NIVEIS.map(([chave, rotulo, campoPct, campoMeta]) => (
            <div key={chave} className={`mt-nivel ${chave}`}>
              <label className="mt-campo mt-pct">
                <span>{rotulo} +%</span>
                <input
                  key={`${p.id}-${chave}-${p.pct[chave]}`}
                  inputMode="decimal"
                  defaultValue={String(p.pct[chave]).replace('.', ',')}
                  disabled={!podeRecalcular}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  onBlur={(e) => {
                    const v = Number(e.target.value.replace(',', '.'));
                    if (Number.isFinite(v) && v >= 0 && v !== p.pct[chave]) acoes.linha(p.id, { [campoPct]: v });
                  }}
                />
              </label>
              <CampoValor rotulo="Meta" valor={p.metas?.[chave] ?? null} disabled={!aberto} aoGravar={(v) => acoes.linha(p.id, { [campoMeta]: v })} />
            </div>
          ))}
        </div>
      )}

      {podeRecalcular && (
        <details>
          <summary>Digitar a base ou um mês</summary>
          <CampoValor rotulo="Base (vazio = média dos meses marcados)" valor={p.baseManual} aoGravar={(v) => acoes.linha(p.id, { baseManual: v })} />
          {p.meses.map((m) => (
            <CampoValor key={m.competencia} rotulo={`Venda de ${nomeDoMes(m.competencia)}`} valor={m.digitado ? m.valor : null} aoGravar={(v) => acoes.linha(p.id, { base: { [m.competencia]: { valor: v } } })} placeholder="Usa o Trier" />
          ))}
        </details>
      )}
    </article>
  );
}

export function MetasDoMes({ mes, acoes }: { mes: MesDeMetas; acoes: Acoes }) {
  const vendedores = mes.pessoas.filter((p) => p.funcao === 'VENDEDOR');
  const aberto = mes.status === 'ABERTO';
  return (
    <div className="mt-coluna">
      <div className="card mt-cartao">
        <header>
          <h3>{mes.metasAprovadasEm ? '✅ Metas aprovadas' : 'Sugestão: confira e aprove'}</h3>
          {aberto &&
            (mes.metasAprovadasEm ? (
              <button type="button" className="mt-mini" onClick={() => acoes.reabrirMetas()}>
                Reabrir metas
              </button>
            ) : (
              <button type="button" className="mt-mini mt-principal" disabled={!vendedores.length} onClick={() => acoes.aprovar()}>
                Aprovar metas
              </button>
            ))}
        </header>
        <p className="mt-dica">Meta = base × (1 + percentual). A base é a média dos meses marcados. O valor da meta também pode ser digitado.</p>
        {mes.loja.metas && (
          <p>
            <strong>Loja:</strong> Verde {dinheiro(mes.loja.metas.verde)} · Ouro {dinheiro(mes.loja.metas.ouro)} · Diamante {dinheiro(mes.loja.metas.diamante)}
          </p>
        )}
      </div>
      {!vendedores.length && <p className="mt-dica">Cadastre a equipe na aba Configuração.</p>}
      <div className="mt-grade">
        {vendedores.map((p) => (
          <Pessoa key={p.id} p={p} mes={mes} acoes={acoes} />
        ))}
      </div>
    </div>
  );
}
