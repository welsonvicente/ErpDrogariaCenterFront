import { useMemo } from 'react';
import type { ConfigEscala, CoberturaDia, ResumoColaborador, Setor, Turno } from '../../services/escalaService';
import { DIAS_SEMANA, ROTULO_SETOR_CURTO, SETORES } from '../../services/escalaService';
import { analisarFalta, horasDasPessoas, sugerirReforco } from '../../utils/analiseCobertura';
import { datasDoPeriodo, diaDaSemana, fmtMinutos, minutos, minutosDoTurno, segundaDaSemana } from '../../utils/escalas';
import { feriadoDe } from '../../utils/feriados';

const hm = (min: number) => `${Math.floor(Math.abs(min) / 60)}:${String(Math.round(Math.abs(min) % 60)).padStart(2, '0')}`;
const horaCurta = (hhmm: string) => {
  const m = minutos(hhmm);
  return m % 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : String(Math.floor(m / 60));
};

/** Horas em falta de um dia (setor × hora), para marcar o dia na faixa. */
export function faltaDoDia(dia: CoberturaDia | undefined): number {
  if (!dia) return 0;
  return SETORES.reduce((acc, s) => acc + dia.porSetor[s].filter((h) => h.status === 'FALTA').length, 0);
}

interface FaixaProps {
  inicio: string;
  fim: string;
  selecionado: string;
  cobertura: CoberturaDia[];
  diasFechados?: Map<string, string | null>;
  onEscolher: (data: string) => void;
}

/** A faixa de dias do período, agrupada por semana (seg–dom): escolhe o dia mostrado na linha do tempo. */
export function FaixaDeDias({ inicio, fim, selecionado, cobertura, diasFechados, onEscolher }: FaixaProps) {
  const porData = useMemo(() => new Map(cobertura.map((d) => [d.data, d])), [cobertura]);
  const semanas = useMemo(() => {
    const dias = datasDoPeriodo(inicio, fim);
    const grupos: string[][] = [];
    for (const d of dias) {
      const seg = segundaDaSemana(d);
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && segundaDaSemana(ultimo[0]) === seg) ultimo.push(d);
      else grupos.push([d]);
    }
    return grupos;
  }, [inicio, fim]);

  return (
    <div className="es-rolagem">
      <div className="es-fd" role="tablist" aria-label="Dia da cobertura">
        {semanas.map((semana) => (
          <div key={semana[0]} className="es-fd-semana">
            <div className="es-fd-rotulo">
              {semana[0].slice(8)}–{semana[semana.length - 1].slice(8)}
            </div>
            <div className="es-fd-dias">
              {semana.map((d) => {
                const falta = faltaDoDia(porData.get(d));
                const feriado = feriadoDe(d);
                const fechado = diasFechados?.has(d);
                return (
                  <button key={d} type="button" role="tab" aria-selected={d === selecionado} className={`es-fd-dia ${d === selecionado ? 'ativo' : ''} ${falta > 0 ? 'falta' : ''} ${fechado ? 'fechado' : ''}`} onClick={() => onEscolher(d)} title={`${d.split('-').reverse().join('/')}${feriado ? ` — ${feriado.nome}` : ''}${fechado ? ' — loja fechada' : ''}${falta > 0 ? ` — ${falta}h em falta` : ''}`}>
                    <small>{DIAS_SEMANA[diaDaSemana(d)].slice(0, 1)}</small>
                    <strong>{Number(d.slice(8))}</strong>
                    {feriado ? <em>FER</em> : fechado ? <em>🔒</em> : falta > 0 ? <em className="pt" aria-label={`${falta}h em falta`}>●</em> : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ResumoProps {
  inicio: string;
  fim: string;
  selecionado: string;
  colaboradores: ResumoColaborador[];
  turnos: Turno[];
  cobertura: CoberturaDia[];
  config: ConfigEscala;
  onEscolher: (data: string) => void;
}

/**
 * Horas de cada pessoa no período, as falhas de cobertura por horário e a sugestão (hora extra ou contratar).
 * Os números vêm sempre da escala que está na tela: mexeu num horário, recalcula.
 */
export function PainelHorasESugestao({ inicio, fim, colaboradores, turnos, cobertura, config }: Omit<ResumoProps, 'selecionado' | 'onEscolher'>) {
  const horas = useMemo(() => horasDasPessoas(colaboradores, turnos, inicio, fim), [colaboradores, turnos, inicio, fim]);
  const analise = useMemo(() => analisarFalta(cobertura), [cobertura]);
  const sugestao = useMemo(() => sugerirReforco(analise, horas, colaboradores, config.regras, inicio, fim), [analise, horas, colaboradores, config.regras, inicio, fim]);
  const porId = new Map(horas.map((h) => [h.usuarioId, h]));
  const totalEscalado = horas.reduce((acc, h) => acc + h.escaladoMin, 0);
  const totalExtra = horas.reduce((acc, h) => acc + Math.max(0, h.saldoMin), 0);
  const nomeDe = new Map(colaboradores.map((c) => [c.usuarioId, c.nome]));

  return (
    <div className="es-painel es-rs">
      <div className="es-rs-cartoes">
        <div className="es-cartao">
          <span>Horas escaladas</span>
          <strong>{hm(totalEscalado)}</strong>
          <small>{colaboradores.length} pessoa(s) no período</small>
        </div>
        <div className={`es-cartao ${analise.faltaPessoaHoras > 0 ? 'alerta' : ''}`}>
          <span>Falta de gente</span>
          <strong>{analise.faltaPessoaHoras > 0 ? `${fmtMinutos(analise.faltaPessoaHoras * 60)}` : 'nenhuma'}</strong>
          <small>
            {analise.diasComFalta} de {analise.diasAbertos} dia(s){analise.horasSemNinguem > 0 ? ` · ${analise.horasSemNinguem}h sem ninguém` : ''}
          </small>
        </div>
        <div className="es-cartao">
          <span>Hora extra prevista</span>
          <strong>{totalExtra > 0 ? hm(totalExtra) : '0:00'}</strong>
          <small>acima da carga contratada</small>
        </div>
        <div className="es-cartao">
          <span>Gente sobrando</span>
          <strong>{analise.sobraPessoaHoras > 0 ? fmtMinutos(analise.sobraPessoaHoras * 60) : 'nenhuma'}</strong>
          <small>horas acima do desejado</small>
        </div>
      </div>

      <div className={`es-sugestao ${sugestao.tipo.toLowerCase()}`}>
        <h3>{sugestao.titulo}</h3>
        <ul>
          {sugestao.detalhes.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
        {sugestao.paraHoraExtra.length > 0 && sugestao.tipo !== 'NENHUMA' && (
          <p className="es-dica">
            Quem ainda tem folga legal para hora extra: {sugestao.paraHoraExtra.map((p) => `${p.nome} (até ${fmtMinutos(p.minutos)})`).join(', ')}.
          </p>
        )}
        <p className="es-dica">É uma sugestão baseada nas horas da escala: a decisão (e o custo, que depende dos salários) é sua.</p>
      </div>

      {analise.piores.length > 0 && (
        <div>
          <h3>Falhas de cobertura por horário</h3>
          <div className="es-rolagem">
            <table className="es-tabela">
              <thead>
                <tr>
                  <th>Horário</th>
                  <th className="num">Pessoa-horas em falta</th>
                  <th>Onde</th>
                </tr>
              </thead>
              <tbody>
                {analise.piores.map((j) => (
                  <tr key={j.deHora}>
                    <td>
                      {String(j.deHora).padStart(2, '0')}h–{String(j.ateHora).padStart(2, '0')}h
                    </td>
                    <td className="num">{fmtMinutos(j.pessoaHoras * 60)}</td>
                    <td>{piorSetorDaFaixa(cobertura, j.deHora, j.ateHora)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div>
        <h3>Horas de cada colaborador no período</h3>
        <div className="es-rolagem">
          <table className="es-tabela">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th className="num">Dias</th>
                <th className="num">Folgas</th>
                <th className="num">Escaladas</th>
                <th className="num">Contrato</th>
                <th className="num">Saldo</th>
              </tr>
            </thead>
            <tbody>
              {colaboradores.map((c) => {
                const h = porId.get(c.usuarioId);
                if (!h) return null;
                return (
                  <tr key={c.usuarioId}>
                    <td>{nomeDe.get(c.usuarioId)}</td>
                    <td className="num">{h.diasTrabalhados}</td>
                    <td className="num">{h.folgas}</td>
                    <td className="num">{hm(h.escaladoMin)}</td>
                    <td className="num">{h.disponivelMin ? hm(h.disponivelMin) : '—'}</td>
                    <td className={`num ${h.saldoMin > 0 ? 'es-saldo-extra' : h.saldoMin < 0 ? 'es-saldo-menos' : ''}`}>{h.disponivelMin ? `${h.saldoMin > 0 ? '+' : h.saldoMin < 0 ? '−' : ''}${hm(h.saldoMin)}${h.saldoMin > 0 ? ' HE' : ''}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function piorSetorDaFaixa(cobertura: CoberturaDia[], de: number, ate: number): string {
  const por: Record<Setor, number> = { BALCAO: 0, WHATSAPP: 0, ENTREGAS: 0 };
  for (const dia of cobertura) for (const s of SETORES) for (let h = de; h < ate; h++) { const c = dia.porSetor[s][h]; if (c?.status === 'FALTA') por[s] += Math.max(0, c.minimo - c.presentes); }
  return SETORES.filter((s) => por[s] > 0).sort((a, b) => por[b] - por[a]).map((s) => ROTULO_SETOR_CURTO[s]).join(', ');
}

/** A escala geral do período, resumida: uma linha por pessoa, uma coluna por dia, entrada–saída na célula. */
export function ResumoDoMes({ inicio, fim, selecionado, colaboradores, turnos, onEscolher }: Omit<ResumoProps, 'cobertura' | 'config'>) {
  const dias = useMemo(() => datasDoPeriodo(inicio, fim), [inicio, fim]);
  const porChave = useMemo(() => new Map(turnos.map((t) => [`${t.usuarioId}|${t.data}`, t])), [turnos]);
  const horas = useMemo(() => new Map(horasDasPessoas(colaboradores, turnos, inicio, fim).map((h) => [h.usuarioId, h])), [colaboradores, turnos, inicio, fim]);
  const grupos = SETORES.map((s) => ({ setor: s, pessoas: colaboradores.filter((c) => c.setorPrincipal === s) })).filter((g) => g.pessoas.length > 0);
  const trabalhamPorDia = (d: string) => turnos.filter((t) => t.data === d && t.tipo === 'TRABALHO').length;

  return (
    <div className="es-painel">
      <h3>Escala geral do período, resumida</h3>
      <div className="es-rolagem">
        <table className="es-resumo-mes">
          <thead>
            <tr>
              <th className="es-rm-nome" />
              {dias.map((d) => (
                <th key={d} className={`${d === selecionado ? 'sel' : ''} ${diaDaSemana(d) === 0 || feriadoDe(d) ? 'dom' : ''}`}>
                  <button type="button" onClick={() => onEscolher(d)} title={d.split('-').reverse().join('/')}>
                    <small>{DIAS_SEMANA[diaDaSemana(d)].slice(0, 1)}</small>
                    {Number(d.slice(8))}
                  </button>
                </th>
              ))}
              <th className="es-rm-total">Escaladas / contrato</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <GrupoDoResumo key={g.setor} g={g} dias={dias} porChave={porChave} horas={horas} selecionado={selecionado} onEscolher={onEscolher} />
            ))}
            <tr className="es-rm-rodape">
              <th className="es-rm-nome">Trabalham</th>
              {dias.map((d) => (
                <td key={d} className={d === selecionado ? 'sel' : ''}>
                  {trabalhamPorDia(d)}
                </td>
              ))}
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <p className="es-dica">Cada célula mostra a hora de entrada e a de saída. F = folga, A = ausência. Clique no dia para ver a linha do tempo dele.</p>
    </div>
  );
}

function GrupoDoResumo({ g, dias, porChave, horas, selecionado, onEscolher }: { g: { setor: Setor; pessoas: ResumoColaborador[] }; dias: string[]; porChave: Map<string, Turno>; horas: Map<string, ReturnType<typeof horasDasPessoas>[number]>; selecionado: string; onEscolher: (d: string) => void }) {
  return (
    <>
      <tr className="es-rm-grupo">
        <th colSpan={dias.length + 2}>
          {ROTULO_SETOR_CURTO[g.setor]} <small>{g.pessoas.length}</small>
        </th>
      </tr>
      {g.pessoas.map((p) => {
        const h = horas.get(p.usuarioId);
        return (
          <tr key={p.usuarioId}>
            <th className="es-rm-nome">{p.nome}</th>
            {dias.map((d) => {
              const t = porChave.get(`${p.usuarioId}|${d}`);
              const sel = d === selecionado ? 'sel' : '';
              if (!t) return <td key={d} className={sel} />;
              if (t.tipo === 'FOLGA') return <td key={d} className={`folga ${sel}`}>F</td>;
              if (t.tipo === 'AUSENCIA') return <td key={d} className={`aus ${sel}`}>A</td>;
              return (
                <td key={d} className={`trab ${(t.setor ?? p.setorPrincipal).toLowerCase()} ${sel} ${t.origem === 'MANUAL' ? 'manual' : ''}`} title={`${d.split('-').reverse().join('/')}: ${t.inicio}–${t.fim}, ${fmtMinutos(minutosDoTurno(t))}${t.setor ? ` (${ROTULO_SETOR_CURTO[t.setor]})` : ''}`} onClick={() => onEscolher(d)}>
                  {t.inicio ? horaCurta(t.inicio) : ''}
                  <br />
                  {t.fim ? horaCurta(t.fim) : ''}
                </td>
              );
            })}
            <td className="es-rm-total">
              {h ? (
                <>
                  <b>{hm(h.escaladoMin)}</b>
                  {h.disponivelMin ? ` / ${hm(h.disponivelMin)}` : ''}
                  {h.saldoMin > 0 && <span className="es-he"> +{hm(h.saldoMin)} HE</span>}
                  {h.saldoMin < 0 && <span className="es-he menos"> −{hm(h.saldoMin)}</span>}
                </>
              ) : null}
            </td>
          </tr>
        );
      })}
    </>
  );
}
