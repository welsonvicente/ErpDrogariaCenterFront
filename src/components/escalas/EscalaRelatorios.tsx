import { useEffect, useState } from 'react';
import type { ColaboradorEscala, Relatorio, Setor } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, ROTULO_STATUS_TROCA, ROTULO_TROCA, SETORES, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, hojeISO, somarDias } from '../../utils/escalas';

function Cartao({ valor, rotulo, classe }: { valor: string | number; rotulo: string; classe?: string }) {
  return (
    <div className={`es-cartao ${classe ?? ''}`}>
      <strong>{valor}</strong>
      <span>{rotulo}</span>
    </div>
  );
}

function BarrasDistribuicao({ itens }: { itens: Array<{ nome: string; total: number }> }) {
  const max = Math.max(1, ...itens.map((i) => i.total));
  return (
    <div className="es-barras">
      {itens.map((i) => (
        <div key={i.nome} className="es-barra">
          <span>{i.nome}</span>
          <div className="es-barra-trilho" aria-hidden="true">
            <div className="es-barra-valor" style={{ width: `${(i.total / max) * 100}%` }} />
          </div>
          <small>{i.total}</small>
        </div>
      ))}
      {itens.length === 0 && <p className="es-dica">Sem dados no período.</p>}
    </div>
  );
}

/** Relatórios do período: horas, folgas, domingos, cobertura, substitutos, trocas, alterações. Exporta em PDF e Excel. */
export function EscalaRelatorios() {
  const hoje = hojeISO();
  const [inicio, setInicio] = useState(somarDias(hoje, -30));
  const [fim, setFim] = useState(somarDias(hoje, 30));
  const [setor, setSetor] = useState<Setor | ''>('');
  const [usuarioId, setUsuarioId] = useState('');
  const [pessoas, setPessoas] = useState<ColaboradorEscala[]>([]);
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    escalaService.colaboradores().then(setPessoas).catch(() => undefined);
  }, []);

  const filtros = { inicio, fim, setor: setor || undefined, usuarioId: usuarioId || undefined };

  async function gerar() {
    setErro('');
    setCarregando(true);
    try {
      setRel(await escalaService.relatorio(filtros));
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
      setRel(null);
    } finally {
      setCarregando(false);
    }
  }
  useEffect(() => {
    void gerar();
    // primeira carga com o período padrão
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function exportar(formato: 'pdf' | 'xlsx') {
    setErro('');
    try {
      await escalaService.exportarRelatorio(filtros, formato);
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }

  return (
    <div className="es-painel">
      <div className="es-filtros">
        <div className="field">
          <label htmlFor="rl-ini">De</label>
          <input id="rl-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="rl-fim">Até</label>
          <input id="rl-fim" type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="rl-setor">Setor</label>
          <select id="rl-setor" value={setor} onChange={(e) => setSetor(e.target.value as Setor | '')}>
            <option value="">Todos</option>
            {SETORES.map((s) => (
              <option key={s} value={s}>
                {ROTULO_SETOR_CURTO[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="rl-pessoa">Colaborador</label>
          <select id="rl-pessoa" value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            <option value="">Todos</option>
            {pessoas
              .filter((p) => p.escala)
              .map((p) => (
                <option key={p.usuarioId} value={p.usuarioId}>
                  {p.nome}
                </option>
              ))}
          </select>
        </div>
        <button type="button" className="btn-primary" disabled={carregando} onClick={gerar}>
          {carregando ? 'Gerando…' : 'Gerar relatório'}
        </button>
        <button type="button" className="btn-ghost" disabled={!rel} onClick={() => exportar('pdf')}>
          PDF
        </button>
        <button type="button" className="btn-ghost" disabled={!rel} onClick={() => exportar('xlsx')}>
          Excel
        </button>
      </div>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}

      {rel && (
        <>
          <p className="es-dica">
            {fmtDataCompleta(rel.periodo.inicio)} a {fmtDataCompleta(rel.periodo.fim)} · {rel.periodo.dias} dia(s) · {rel.escalas.length} escala(s) oficial(is) no período (só as publicadas contam).
          </p>
          {rel.escalas.length === 0 && <p className="es-dica">Não há escala publicada nesse período.</p>}
          <div className="es-cartoes">
            <Cartao valor={rel.totais.colaboradores} rotulo="colaboradores" />
            <Cartao valor={`${rel.totais.horasTrabalhadas}h`} rotulo="horas trabalhadas" />
            <Cartao valor={rel.totais.folgas} rotulo="folgas" />
            <Cartao valor={rel.totais.diasComFalta} rotulo="dias com falta de cobertura" classe={rel.totais.diasComFalta > 0 ? 'alerta' : ''} />
            <Cartao valor={`${rel.totais.horasDeReforcoAtendido}h`} rotulo="de reforço atendido" />
            <Cartao valor={rel.totais.trocas} rotulo="trocas e pedidos" />
            <Cartao valor={rel.totais.alteracoes} rotulo="alterações manuais" />
          </div>

          <h3>Por colaborador</h3>
          <div className="es-rolagem">
            <table className="es-tabela">
              <thead>
                <tr>
                  <th>Colaborador</th>
                  <th className="num">Horas</th>
                  <th className="num">Acima da carga</th>
                  <th className="num">Dias</th>
                  <th className="num">Folgas</th>
                  <th className="num">Ausências</th>
                  <th className="num">Domingos (trab./folga)</th>
                  <th className="num" title="Domingos e feriados trabalhados no período e nos dias anteriores que o rodízio considera">Dom. + feriados (período / histórico)</th>
                  <th className="num">Substituto</th>
                  <th className="num">Reforço</th>
                </tr>
              </thead>
              <tbody>
                {rel.colaboradores.map((c) => (
                  <tr key={c.usuarioId}>
                    <td>
                      <strong>{c.nome}</strong>
                      <small style={{ display: 'block', color: 'var(--ink-soft)' }}>{c.cargo}</small>
                    </td>
                    <td className="num">{c.horasTrabalhadas}h</td>
                    <td className="num">{c.horasAcimaDaCarga > 0 ? `${c.horasAcimaDaCarga}h` : '—'}</td>
                    <td className="num">{c.diasTrabalhados}</td>
                    <td className="num">{c.folgas}</td>
                    <td className="num">{c.ausencias}</td>
                    <td className="num">
                      {c.domingosTrabalhados} / {c.domingosDeFolga}
                    </td>
                    <td className="num">
                      {c.domingosTrabalhados + (c.feriadosTrabalhados ?? 0)} / {c.especiaisNoHistorico ?? 0}
                    </td>
                    <td className="num">{c.comoSubstituto}</td>
                    <td className="num">{c.comoReforco}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Cobertura por setor</h3>
          <div className="es-rolagem">
            <table className="es-tabela">
              <thead>
                <tr>
                  <th>Setor</th>
                  <th className="num">Horas faltando</th>
                  <th className="num">Sem ninguém</th>
                  <th className="num">Pessoa-horas que faltam</th>
                  <th className="num">No mínimo</th>
                  <th className="num">Reforço</th>
                  <th className="num">Sobrando</th>
                </tr>
              </thead>
              <tbody>
                {rel.cobertura.porSetor.map((s) => (
                  <tr key={s.setor}>
                    <td>{s.setorNome}</td>
                    <td className="num">{s.horasEmFalta}</td>
                    <td className="num">{s.horasSemNinguem}</td>
                    <td className="num">{s.pessoaHorasFaltando}</td>
                    <td className="num">{s.horasNoMinimo}</td>
                    <td className="num">{s.horasDeReforco}</td>
                    <td className="num">{s.horasComExcesso}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {rel.cobertura.diasComFalta.length > 0 && (
            <>
              <h3>Dias com falta de cobertura</h3>
              <ul className="es-conflitos">
                {rel.cobertura.diasComFalta.slice(0, 40).map((d) => (
                  <li key={`${d.data}-${d.setor}`} className="es-conflito erro">
                    <span>
                      <strong>{fmtDataCompleta(d.data)}</strong> · {d.setorNome}: {d.faixas.join(', ')} ({d.horasEmFalta}h)
                    </span>
                  </li>
                ))}
              </ul>
              {rel.cobertura.diasComFalta.length > 40 && <p className="es-dica">Mostrando 40 de {rel.cobertura.diasComFalta.length}. O PDF e o Excel trazem a lista completa.</p>}
            </>
          )}

          <h3>Distribuição de turnos</h3>
          <div className="es-campos">
            <div>
              <strong style={{ fontSize: 13 }}>Por modelo</strong>
              <BarrasDistribuicao itens={rel.distribuicao.porModelo} />
            </div>
            <div>
              <strong style={{ fontSize: 13 }}>Por período do dia</strong>
              <BarrasDistribuicao itens={rel.distribuicao.porPeriodoDoDia} />
            </div>
            <div>
              <strong style={{ fontSize: 13 }}>Por setor</strong>
              <BarrasDistribuicao itens={rel.distribuicao.porSetor} />
            </div>
          </div>

          <h3>Substitutos de entrega e reforços</h3>
          {rel.substitutos.length === 0 ? (
            <p className="es-dica">Nenhum no período.</p>
          ) : (
            <div className="es-rolagem">
              <table className="es-tabela">
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th>Quem</th>
                    <th>Função</th>
                    <th>Horário</th>
                    <th>Cobrindo</th>
                  </tr>
                </thead>
                <tbody>
                  {rel.substitutos.slice(0, 60).map((s, i) => (
                    <tr key={`${s.data}-${s.usuarioId}-${i}`}>
                      <td>{fmtDataCompleta(s.data)}</td>
                      <td>{s.nome}</td>
                      <td>{s.funcao === 'REFORCO' ? 'Reforço' : 'Substituto'}</td>
                      <td>
                        {s.inicio}–{s.fim}
                      </td>
                      <td>{s.cobrindoNome ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3>Trocas e pedidos</h3>
          <div className="es-campos">
            <div>
              <strong style={{ fontSize: 13 }}>Por situação</strong>
              <BarrasDistribuicao itens={rel.trocas.porStatus.map((x) => ({ ...x, nome: ROTULO_STATUS_TROCA[x.nome as keyof typeof ROTULO_STATUS_TROCA] ?? x.nome }))} />
            </div>
            <div>
              <strong style={{ fontSize: 13 }}>Por tipo</strong>
              <BarrasDistribuicao itens={rel.trocas.porTipo.map((x) => ({ ...x, nome: ROTULO_TROCA[x.nome as keyof typeof ROTULO_TROCA] ?? x.nome }))} />
            </div>
          </div>

          <h3>Alterações feitas à mão</h3>
          {rel.alteracoes.length === 0 ? (
            <p className="es-dica">Nenhuma no período.</p>
          ) : (
            <div className="es-rolagem">
              <table className="es-tabela">
                <thead>
                  <tr>
                    <th>Quando</th>
                    <th>Colaborador</th>
                    <th>Dia</th>
                    <th>Quem alterou</th>
                    <th>Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {rel.alteracoes.slice(0, 60).map((a, i) => (
                    <tr key={i}>
                      <td>{new Date(a.criadoEm).toLocaleString('pt-BR')}</td>
                      <td>{a.usuarioAlvoNome ?? '—'}</td>
                      <td>{a.data ? fmtDataCompleta(a.data) : '—'}</td>
                      <td>{a.autorNome}</td>
                      <td>{a.motivo ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
