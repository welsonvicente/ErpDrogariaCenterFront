import { useEffect, useState } from 'react';
import type { CampanhaDoMes, CampanhaNova, MesDeMetas } from '../../services/metasService';
import { metasService } from '../../services/metasService';
import { dinheiro, lerValor, numeroBr } from './comum';
import type { Acoes } from './tipos';

const diaBr = (iso: string) => iso.split('-').reverse().join('/');

function Formulario({ mes, campanha, aoSalvar, aoCancelar }: { mes: MesDeMetas; campanha: CampanhaDoMes | null; aoSalvar: (c: CampanhaNova) => Promise<boolean>; aoCancelar: () => void }) {
  const [grupos, setGrupos] = useState<string[]>([]);
  const ultimo = new Date(Date.UTC(Number(mes.competencia.slice(0, 4)), Number(mes.competencia.slice(5)), 0)).toISOString().slice(0, 10);
  const [f, setF] = useState({
    nome: campanha?.nome ?? '',
    inicio: campanha?.inicio ?? `${mes.competencia}-01`,
    fim: campanha?.fim ?? ultimo,
    grupo: campanha?.grupo ?? '',
    criterio: campanha?.criterio ?? ('QUANTIDADE' as const),
    premioPrimeiro: String(campanha?.premioPrimeiro ?? 100),
    premioSegundo: String(campanha?.premioSegundo ?? 50),
    segundoAposEmpate: campanha?.segundoAposEmpate ?? false,
  });
  useEffect(() => {
    metasService.grupos().then(setGrupos).catch(() => undefined);
  }, []);
  const mudar = (novo: Partial<typeof f>) => setF((atual) => ({ ...atual, ...novo }));

  return (
    <form
      className="card mt-cartao"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await aoSalvar({ ...f, premioPrimeiro: lerValor(f.premioPrimeiro) ?? 0, premioSegundo: lerValor(f.premioSegundo) ?? 0 });
        if (ok) aoCancelar();
      }}
    >
      <h3>{campanha ? 'Editar campanha' : 'Nova campanha'}</h3>
      <div className="mt-form">
        <label className="mt-campo mt-largo">
          <span>Nome</span>
          <input required value={f.nome} onChange={(e) => mudar({ nome: e.target.value })} placeholder="Campanha de vitaminas" />
        </label>
        <label className="mt-campo mt-largo">
          <span>Grupo de produtos (nome exato do Trier)</span>
          <input required list="mt-grupos" value={f.grupo} onChange={(e) => mudar({ grupo: e.target.value })} placeholder="CAMPANHA DE VITAMINAS" />
          <datalist id="mt-grupos">
            {grupos.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </label>
        <label className="mt-campo">
          <span>De</span>
          <input type="date" required value={f.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
        </label>
        <label className="mt-campo">
          <span>Até</span>
          <input type="date" required value={f.fim} onChange={(e) => mudar({ fim: e.target.value })} />
        </label>
        <label className="mt-campo">
          <span>Vale por</span>
          <select value={f.criterio} onChange={(e) => mudar({ criterio: e.target.value as CampanhaNova['criterio'] })}>
            <option value="QUANTIDADE">Quantidade</option>
            <option value="VALOR">Valor vendido</option>
          </select>
        </label>
        <label className="mt-campo">
          <span>Prêmio 1º</span>
          <input inputMode="decimal" value={f.premioPrimeiro} onChange={(e) => mudar({ premioPrimeiro: e.target.value })} />
        </label>
        <label className="mt-campo">
          <span>Prêmio 2º</span>
          <input inputMode="decimal" value={f.premioSegundo} onChange={(e) => mudar({ premioSegundo: e.target.value })} />
        </label>
      </div>
      <label className="mt-marca">
        <input type="checkbox" checked={f.segundoAposEmpate} onChange={(e) => mudar({ segundoAposEmpate: e.target.checked })} />
        Se houver empate no 1º lugar, o próximo colocado também recebe o 2º prêmio
      </label>
      <div className="mt-linha">
        <button type="submit" className="mt-mini mt-principal">
          Salvar
        </button>
        <button type="button" className="mt-mini" onClick={aoCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

export function Campanhas({ mes, acoes }: { mes: MesDeMetas; acoes: Acoes }) {
  const [editando, setEditando] = useState<string | 'nova' | null>(null);
  const aberto = mes.status === 'ABERTO';
  return (
    <div className="mt-coluna">
      {aberto && editando === null && (
        <div>
          <button type="button" className="mt-mini mt-principal" onClick={() => setEditando('nova')}>
            + Nova campanha
          </button>
        </div>
      )}
      {editando === 'nova' && <Formulario mes={mes} campanha={null} aoSalvar={(c) => acoes.campanha(null, c)} aoCancelar={() => setEditando(null)} />}
      {!mes.campanhas.length && editando === null && <p className="mt-dica">Nenhuma campanha neste mês.</p>}

      {mes.campanhas.map((c) =>
        editando === c.id ? (
          <Formulario key={c.id} mes={mes} campanha={c} aoSalvar={(d) => acoes.campanha(c.id, d)} aoCancelar={() => setEditando(null)} />
        ) : (
          <article key={c.id} className="card mt-cartao">
            <header>
              <h3>{c.nome}</h3>
              {aberto && (
                <span className="mt-linha">
                  <button type="button" className="mt-mini" onClick={() => setEditando(c.id)}>
                    Editar
                  </button>
                  <button type="button" className="mt-mini" onClick={() => window.confirm(`Excluir a campanha "${c.nome}"?`) && acoes.removerCampanha(c.id)}>
                    Excluir
                  </button>
                </span>
              )}
            </header>
            <p className="mt-dica">
              {c.grupo} · {diaBr(c.inicio)} a {diaBr(c.fim)} · 1º {dinheiro(c.premioPrimeiro)} · 2º {dinheiro(c.premioSegundo)}
            </p>
            {!c.ranking.length && <p className="mt-dica">Ninguém vendeu produtos deste grupo ainda (ou falta atualizar do Trier).</p>}
            {c.ranking.map((r) => (
              <details key={r.participanteId} className="mt-posicao">
                <summary>
                  <b>{r.posicao}º</b>
                  <span>{r.nome}</span>
                  <strong>{c.criterio === 'VALOR' ? dinheiro(r.pontos) : `${numeroBr(r.pontos)} un.`}</strong>
                  <em>{r.premio > 0 ? dinheiro(r.premio) : ''}</em>
                </summary>
                <table className="mt-tabela">
                  <tbody>
                    {r.produtos.map((p) => (
                      <tr key={p.codigo}>
                        <td>{p.nome}</td>
                        <td>{numeroBr(p.quantidade)} un.</td>
                        <td>{dinheiro(p.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ))}
          </article>
        ),
      )}
    </div>
  );
}
