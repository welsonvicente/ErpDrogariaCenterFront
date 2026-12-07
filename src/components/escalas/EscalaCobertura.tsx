import { useMemo, useState } from 'react';
import type { ConfigEscala, CoberturaDia, ResumoColaborador, Setor, StatusCobertura, Turno, TurnoEntrada } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, SETORES } from '../../services/escalaService';
import { EscalaLinhaDoTempo } from './EscalaLinhaDoTempo';
import { FaixaDeDias, PainelHorasESugestao, ResumoDoMes } from './EscalaResumoMes';
import { classeDaHora, ROTULO_STATUS_COBERTURA, rotuloDia } from '../../utils/escalas';

const ORDEM_GRAVIDADE: Record<StatusCobertura, number> = { FALTA: 0, MINIMO: 1, ADEQUADA: 2, REFORCO: 3, EXCESSO: 4, FECHADO: 5 };

/** Resumo de um dia: quantas horas faltam gente (soma dos setores). */
function horasEmFalta(dia: CoberturaDia) {
  return SETORES.reduce((acc, s) => acc + dia.porSetor[s].filter((h) => h.status === 'FALTA').length, 0);
}

/**
 * Mapa de cobertura por hora: para cada setor e hora, quantos estão presentes contra o mínimo. Vermelho = falta,
 * amarelo = no mínimo (qualquer ausência deixa descoberto), verde = adequado, azul = reforço atendido.
 */
export interface CoberturaProps {
  cobertura: CoberturaDia[];
  /** Com tudo isto a aba vira a linha do tempo editável (barras por pessoa, horas, sugestão e resumo do período). */
  inicio?: string;
  fim?: string;
  colaboradores?: ResumoColaborador[];
  turnos?: Turno[];
  config?: ConfigEscala;
  diasFechados?: Map<string, string | null>;
  somenteLeitura?: boolean;
  /** Grava o novo horário arrastado. A escala inteira se atualiza (calendário, mapa, conflitos…). */
  onSalvarTurno?: (t: TurnoEntrada) => Promise<void>;
  onAbrirDia?: (usuarioId: string, data: string) => void;
}

export function EscalaCobertura(props: CoberturaProps) {
  const { cobertura, inicio, fim, colaboradores, turnos, config, diasFechados, somenteLeitura, onSalvarTurno, onAbrirDia } = props;
  const [dataSel, setDataSel] = useState(cobertura[0]?.data ?? '');
  const dia = cobertura.find((d) => d.data === dataSel) ?? cobertura[0];
  const completo = !!(inicio && fim && colaboradores && turnos && config && onSalvarTurno && onAbrirDia);

  const horasAbertas = useMemo(() => {
    if (!dia) return [];
    const abertas = new Set<number>();
    for (const s of SETORES) for (const h of dia.porSetor[s]) if (h.status !== 'FECHADO') abertas.add(h.hora);
    return [...abertas].sort((a, b) => a - b);
  }, [dia]);

  if (!dia) return <p className="es-dica">Sem dias nesta escala.</p>;

  const problemas = SETORES.flatMap((s) => dia.porSetor[s].filter((h) => h.status === 'FALTA').map((h) => ({ setor: s, ...h })));
  const semNinguem = problemas.filter((p) => p.presentes === 0);
  const sobrando = SETORES.flatMap((s) => dia.porSetor[s].filter((h) => h.status === 'EXCESSO' && h.minimo > 0).map((h) => ({ setor: s, ...h })));

  const faixas = (itens: Array<{ setor: Setor; hora: number }>) => {
    const por = new Map<Setor, number[]>();
    for (const i of itens) por.set(i.setor, [...(por.get(i.setor) ?? []), i.hora]);
    return [...por.entries()].map(([setor, horas]) => {
      const partes: string[] = [];
      let ini = horas[0];
      horas.forEach((h, i) => {
        if (horas[i + 1] !== h + 1) {
          partes.push(`${String(ini).padStart(2, '0')}h–${String(h + 1).padStart(2, '0')}h`);
          ini = horas[i + 1];
        }
      });
      return `${ROTULO_SETOR_CURTO[setor]}: ${partes.join(', ')}`;
    });
  };

  return (
    <div className="es-painel">
      {completo ? (
        <FaixaDeDias inicio={inicio!} fim={fim!} selecionado={dia.data} cobertura={cobertura} diasFechados={diasFechados} onEscolher={setDataSel} />
      ) : (
        <div className="es-cob-dias" role="tablist" aria-label="Dia da cobertura">
          {cobertura.map((d) => {
            const falta = horasEmFalta(d);
            return (
              <button key={d.data} type="button" role="tab" aria-selected={d.data === dia.data} className={`es-cob-dia ${d.data === dia.data ? 'ativo' : ''} ${falta > 0 ? 'falta' : 'ok'}`} onClick={() => setDataSel(d.data)}>
                <strong>{rotuloDia(d.data)}</strong>
                <small>{falta > 0 ? `${falta}h em falta` : 'coberto'}</small>
              </button>
            );
          })}
        </div>
      )}

      {completo ? (
        <EscalaLinhaDoTempo dia={dia} colaboradores={colaboradores!} turnos={turnos!} fechado={diasFechados?.has(dia.data) ? { motivo: diasFechados.get(dia.data) ?? null } : null} somenteLeitura={!!somenteLeitura} onSalvar={onSalvarTurno!} onAbrir={onAbrirDia!} />
      ) : (
        <>
        <div className="es-rolagem">
          <table className="es-cob">
            <thead>
              <tr>
                <th className="es-cob-setor">{rotuloDia(dia.data)}</th>
                {horasAbertas.map((h) => (
                  <th key={h}>{String(h).padStart(2, '0')}h</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SETORES.map((s) => (
                <tr key={s}>
                  <th className="es-cob-setor">{ROTULO_SETOR_CURTO[s]}</th>
                  {horasAbertas.map((h) => {
                    const celula = dia.porSetor[s][h];
                    return (
                      <td key={h} className={classeDaHora(celula)} title={`${ROTULO_SETOR_CURTO[s]} às ${String(h).padStart(2, '0')}h: ${celula.presentes} presente(s), mínimo ${celula.minimo}${celula.desejado > celula.minimo ? `, desejado ${celula.desejado}` : ''} — ${ROTULO_STATUS_COBERTURA[celula.status]}`}>
                        {celula.status === 'FECHADO' ? '' : `${celula.presentes}/${celula.minimo}`}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="es-legenda">
          {(Object.keys(ORDEM_GRAVIDADE) as StatusCobertura[])
            .sort((a, b) => ORDEM_GRAVIDADE[a] - ORDEM_GRAVIDADE[b])
            .map((s) => (
              <span key={s}>
                <i className={`es-cob-${s.toLowerCase()}`} /> {ROTULO_STATUS_COBERTURA[s]}
              </span>
            ))}
          <span>Cada célula mostra presentes/mínimo. O intervalo de cada pessoa não conta como presença.</span>
        </div>
        </>
      )}

      {problemas.length === 0 ? (
        <p className="es-ok">Todos os setores estão com o mínimo coberto em {rotuloDia(dia.data)}.</p>
      ) : (
        <ul className="es-conflitos">
          {semNinguem.length > 0 && (
            <li className="es-conflito erro">
              <span>
                <strong>Sem ninguém —</strong> {faixas(semNinguem).join(' · ')}
              </span>
            </li>
          )}
          <li className="es-conflito erro">
            <span>
              <strong>Abaixo do mínimo —</strong> {faixas(problemas).join(' · ')}
            </span>
          </li>
          {sobrando.length > 0 && (
            <li className="es-conflito info">
              <span>
                <strong>Com gente sobrando —</strong> {faixas(sobrando).join(' · ')}
              </span>
            </li>
          )}
        </ul>
      )}

      {completo && (
        <>
          <PainelHorasESugestao inicio={inicio!} fim={fim!} colaboradores={colaboradores!} turnos={turnos!} cobertura={cobertura} config={config!} />
          <ResumoDoMes inicio={inicio!} fim={fim!} selecionado={dia.data} colaboradores={colaboradores!} turnos={turnos!} onEscolher={setDataSel} />
        </>
      )}
    </div>
  );
}
