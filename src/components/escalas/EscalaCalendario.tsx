import { useMemo, useState } from 'react';
import type { ResumoColaborador, Turno } from '../../services/escalaService';
import { DIAS_SEMANA, ROTULO_SETOR_CURTO } from '../../services/escalaService';
import { datasDoPeriodo, fmtDataCompleta, fmtMinutos, hojeISO, minutosDoTurno, rotuloDia, segundaDaSemana, somarDias } from '../../utils/escalas';
import { Modal } from './Modal';

interface Props {
  inicio: string;
  fim: string;
  colaboradores: ResumoColaborador[];
  turnos: Turno[];
  /** Quando informado, clicar no nome de alguém, no detalhe do dia, abre a edição daquela pessoa naquele dia. */
  onEditar?: (usuarioId: string, data: string) => void;
}

/** Quem trabalha e quem folga em um dia, já ordenado (trabalho por horário de entrada, depois nome). */
export function pessoasDoDia(data: string, colaboradores: ResumoColaborador[], turnos: Turno[]) {
  const doDia = new Map(turnos.filter((t) => t.data === data).map((t) => [t.usuarioId, t]));
  const trabalham: Array<{ pessoa: ResumoColaborador; turno: Turno }> = [];
  const folgam: ResumoColaborador[] = [];
  const ausentes: ResumoColaborador[] = [];
  for (const pessoa of colaboradores) {
    const turno = doDia.get(pessoa.usuarioId);
    if (!turno) continue;
    if (turno.tipo === 'TRABALHO') trabalham.push({ pessoa, turno });
    else if (turno.tipo === 'FOLGA') folgam.push(pessoa);
    else ausentes.push(pessoa);
  }
  trabalham.sort((a, b) => (a.turno.inicio ?? '').localeCompare(b.turno.inicio ?? '') || a.pessoa.nome.localeCompare(b.pessoa.nome));
  folgam.sort((a, b) => a.nome.localeCompare(b.nome));
  ausentes.sort((a, b) => a.nome.localeCompare(b.nome));
  return { trabalham, folgam, ausentes };
}

/** Calendário da escala: uma caixa por dia, com os nomes de quem trabalha (e o horário) e de quem folga. */
export function EscalaCalendario({ inicio, fim, colaboradores, turnos, onEditar }: Props) {
  const [diaAberto, setDiaAberto] = useState<string | null>(null);
  const hoje = hojeISO();

  const semanas = useMemo(() => {
    const dias = datasDoPeriodo(segundaDaSemana(inicio), somarDias(segundaDaSemana(fim), 6));
    const lista: string[][] = [];
    for (let i = 0; i < dias.length; i += 7) lista.push(dias.slice(i, i + 7));
    return lista;
  }, [inicio, fim]);

  const detalhe = diaAberto ? pessoasDoDia(diaAberto, colaboradores, turnos) : null;
  const editar = (usuarioId: string) => {
    if (!diaAberto || !onEditar) return;
    const dia = diaAberto;
    setDiaAberto(null);
    onEditar(usuarioId, dia);
  };

  return (
    <div className="es-painel">
      <div className="es-rolagem es-imprimir">
        <div className="es-cal">
          <div className="es-cal-cab">
            {[...DIAS_SEMANA.slice(1), DIAS_SEMANA[0]].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          {semanas.map((semana) => (
            <div key={semana[0]} className="es-cal-semana">
              {semana.map((d) => {
                const dentro = d >= inicio && d <= fim;
                const { trabalham, folgam, ausentes } = pessoasDoDia(d, colaboradores, turnos);
                return (
                  <button key={d} type="button" disabled={!dentro} className={`es-cal-dia ${dentro ? '' : 'fora'} ${d === hoje ? 'hoje' : ''}`} onClick={() => setDiaAberto(d)} aria-label={`${rotuloDia(d)}: ${trabalham.length} trabalham, ${folgam.length} folgam`}>
                    <span className="es-cal-num">
                      {d.slice(8)}
                      {d.slice(8) === '01' || d === inicio ? `/${d.slice(5, 7)}` : ''}
                    </span>
                    {dentro && (
                      <>
                        <span className="es-cal-resumo">
                          <b className="trab">{trabalham.length} trabalham</b>
                          <b className="folga">{folgam.length + ausentes.length} folgam</b>
                        </span>
                        <span className="es-cal-lista">
                          {trabalham.map(({ pessoa, turno }) => (
                            <span key={pessoa.usuarioId} className="trab" title={`${pessoa.nome} — ${turno.inicio} às ${turno.fim}${turno.setor ? ` · ${ROTULO_SETOR_CURTO[turno.setor]}` : ''}`}>
                              <b>{pessoa.nome}</b>
                              <i>
                                Entrada {turno.inicio} · Saída {turno.fim}
                              </i>
                              <i>{turno.intervaloInicio && turno.intervaloFim ? `☕ Intervalo ${turno.intervaloInicio}–${turno.intervaloFim}` : 'sem intervalo'}</i>
                            </span>
                          ))}
                          {folgam.map((p) => (
                            <span key={p.usuarioId} className="folga" title={`${p.nome} — folga`}>
                              <b>{p.nome}</b> <i>folga</i>
                            </span>
                          ))}
                          {ausentes.map((p) => (
                            <span key={p.usuarioId} className="aus" title={`${p.nome} — ausente`}>
                              <b>{p.nome}</b> <i>ausente</i>
                            </span>
                          ))}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="es-legenda">
        <span>
          <i style={{ background: '#dff0cf' }} /> Trabalha (entrada, intervalo e saída)
        </span>
        <span>
          <i style={{ background: '#fbc9cc' }} /> Folga
        </span>
        <span>
          <i style={{ background: '#dcdfe4' }} /> Ausente
        </span>
        <span>Clique em um dia para ver o detalhe completo{onEditar ? ' e, no nome da pessoa, para editar o dia dela' : ''}.</span>
      </div>

      {diaAberto && detalhe && (
        <Modal titulo={`${rotuloDia(diaAberto)} — ${fmtDataCompleta(diaAberto)}`} onFechar={() => setDiaAberto(null)} largo>
          <div>
            <strong>Trabalham ({detalhe.trabalham.length})</strong>
            {detalhe.trabalham.length === 0 ? (
              <p className="es-dica">Ninguém escalado.</p>
            ) : (
              <ul className="es-lista">
                {detalhe.trabalham.map(({ pessoa, turno }) => (
                  <li key={pessoa.usuarioId} className="es-item" style={{ padding: '6px 12px' }}>
                    <span>
                      {pessoa.icone} {onEditar ? <button type="button" className="es-link" onClick={() => editar(pessoa.usuarioId)}><strong>{pessoa.nome}</strong></button> : <strong>{pessoa.nome}</strong>}
                      <small>
                        {pessoa.cargo}
                        {turno.setor ? ` · ${ROTULO_SETOR_CURTO[turno.setor]}` : ''}
                        {turno.funcao === 'SUBSTITUTO' ? ' · substituindo' : turno.funcao === 'REFORCO' ? ' · reforço' : ''}
                      </small>
                    </span>
                    <span>
                      {turno.inicio} às {turno.fim}
                      <small>
                        {turno.intervaloInicio && turno.intervaloFim ? `intervalo ${turno.intervaloInicio}–${turno.intervaloFim} · ` : ''}
                        {fmtMinutos(minutosDoTurno(turno))}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <strong>Folgam ({detalhe.folgam.length})</strong>
            {detalhe.folgam.length === 0 ? <p className="es-dica">Ninguém de folga.</p> : <p className="es-dica">{detalhe.folgam.map((p) => <span key={p.usuarioId} style={{ marginRight: 10 }}>{p.icone} {onEditar ? <button type="button" className="es-link" onClick={() => editar(p.usuarioId)}>{p.nome}</button> : p.nome}</span>)}</p>}
          </div>
          {detalhe.ausentes.length > 0 && (
            <div>
              <strong>Ausentes ({detalhe.ausentes.length})</strong>
              <p className="es-dica">{detalhe.ausentes.map((p) => `${p.icone} ${p.nome}`).join(' · ')}</p>
            </div>
          )}
          <div className="es-modal-acoes">
            <button type="button" className="btn-primary" onClick={() => setDiaAberto(null)}>
              Fechar
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
