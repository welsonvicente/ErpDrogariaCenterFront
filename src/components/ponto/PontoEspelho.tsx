import { useCallback, useEffect, useState } from 'react';
import { baixarBlob } from '../../utils/critica/baixar';
import { agoraParaCampo, campoParaIso, celulaCsv, formatarDia, formatarMes, mesAtual } from '../../utils/ponto/formatar';
import { formatarMinutos, mensagemDeErroPonto, pontoService, ROTULO_TIPO, type BatidaDoDia, type ColaboradorPonto, type Espelho, type TipoBatida } from '../../services/pontoService';
import { textoDoPrevisto, marcasDoDia } from '../../utils/ponto/escala';
import { FotoDaBatida } from './FotoDaBatida';

const TIPOS_LANCAMENTO: Array<Exclude<TipoBatida, 'CANCELAMENTO'>> = ['ENTRADA', 'SAIDA_INTERVALO', 'RETORNO_INTERVALO', 'SAIDA'];
const ROTULO_METODO = { FACIAL: 'rosto', DIGITAL: 'digital', MANUAL: 'ajuste do gestor' } as const;

/** Pede a justificativa que todo ajuste exige (e a guarda junto do registro). */
function JustificativaModal({ titulo, confirmar, children, onFechar, onConfirmar }: { titulo: string; confirmar: string; children?: React.ReactNode; onFechar: () => void; onConfirmar: (justificativa: string) => Promise<void> }) {
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    setEnviando(true);
    setErro('');
    try {
      await onConfirmar(texto.trim());
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
      setEnviando(false);
    }
  }

  return (
    <div className="pt-modal-fundo" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="pt-modal">
        <h2>{titulo}</h2>
        {children}
        <label className="field">
          <span>Motivo (fica registrado junto do ajuste)</span>
          <textarea rows={3} value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: esqueceu de bater a saída; conferido com o gerente." />
        </label>
        {erro && (
          <p className="error-text" role="alert">
            {erro}
          </p>
        )}
        <div className="pt-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" onClick={() => void enviar()} disabled={enviando || texto.trim().length < 10}>
            {enviando ? 'Salvando…' : confirmar}
          </button>
        </div>
      </div>
    </div>
  );
}

/** O espelho do mês: dia a dia, com as batidas, o tempo trabalhado e os ajustes (sempre com justificativa). */
export function PontoEspelho() {
  const [pessoas, setPessoas] = useState<ColaboradorPonto[]>([]);
  const [usuarioId, setUsuarioId] = useState('');
  const [mes, setMes] = useState(mesAtual());
  const [espelho, setEspelho] = useState<Espelho | null>(null);
  const [erro, setErro] = useState('');
  const [lancando, setLancando] = useState(false);
  const [cancelando, setCancelando] = useState<BatidaDoDia | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [novo, setNovo] = useState({ quando: agoraParaCampo(), tipo: 'ENTRADA' as Exclude<TipoBatida, 'CANCELAMENTO'> });

  useEffect(() => {
    pontoService
      .listarColaboradores()
      .then((l) => {
        const habilitados = l.filter((p) => p.config);
        setPessoas(habilitados);
        setUsuarioId((atual) => atual || habilitados[0]?.usuarioId || '');
      })
      .catch((e) => setErro(mensagemDeErroPonto(e)));
  }, []);

  const carregar = useCallback(async () => {
    if (!usuarioId) return;
    try {
      setEspelho(await pontoService.espelho(usuarioId, mes));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }, [usuarioId, mes]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  function baixarCsv() {
    if (!espelho) return;
    const linhas = [['Data', 'Hora', 'Tipo', 'Método', 'Situação', 'NSR', 'Justificativa'].join(';')];
    for (const d of espelho.dias) {
      for (const b of d.batidas) {
        linhas.push([d.dia.split('-').reverse().join('/'), b.hora, ROTULO_TIPO[b.tipo], ROTULO_METODO[b.metodo], b.cancelada ? `cancelada (NSR ${b.canceladaPorNsr})` : 'válida', b.nsr, b.justificativa ?? ''].map(celulaCsv).join(';'));
      }
    }
    linhas.push('', ['Total trabalhado', formatarMinutos(espelho.totalMinutos)].join(';'));
    const resumo = espelho.resumoEscala;
    if (resumo?.temEscala) {
      linhas.push('', ['Data', 'Escala', 'Trabalhado', 'Situação'].join(';'));
      for (const d of espelho.dias) {
        linhas.push([d.dia.split('-').reverse().join('/'), textoDoPrevisto(d.previsto), formatarMinutos(d.minutos), marcasDoDia(d.comparacao).map((m) => m.texto).join(', ')].map(celulaCsv).join(';'));
      }
      linhas.push('', ['Atrasos', formatarMinutos(resumo.atrasoMin)].join(';'), ['Saídas antecipadas', formatarMinutos(resumo.saidaAntecipadaMin)].join(';'), ['Horas extras', formatarMinutos(resumo.extraMin)].join(';'), ['Horas devendo', formatarMinutos(resumo.devendoMin)].join(';'), ['Faltas', resumo.faltas].join(';'), ['Trabalho em folga', formatarMinutos(resumo.minutosNaFolga)].join(';'));
    }
    // BOM no começo para o Excel abrir os acentos certos.
    baixarBlob(new Blob([`﻿${linhas.join('\r\n')}`], { type: 'text/csv;charset=utf-8' }), `espelho-ponto-${espelho.usuario.nome.replace(/\s+/g, '-')}-${espelho.mes}.csv`);
  }

  return (
    <section className="card pt-painel">
      <div className="pt-titulo">
        <h2>Espelho de ponto</h2>
      </div>
      <div className="pt-filtros">
        <label className="field">
          <span>Pessoa</span>
          <select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}>
            {pessoas.map((p) => (
              <option key={p.usuarioId} value={p.usuarioId}>
                {p.icone} {p.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Mês</span>
          <input type="month" value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} />
        </label>
        <div className="pt-filtros-acoes">
          <button type="button" className="btn-ghost" onClick={() => setLancando(true)} disabled={!usuarioId}>
            ＋ Lançar batida esquecida
          </button>
          <button type="button" className="btn-ghost" onClick={baixarCsv} disabled={!espelho?.dias.length}>
            ⬇️ Baixar CSV
          </button>
        </div>
      </div>

      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}
      {!espelho ? (
        <p className="pt-dica">{pessoas.length === 0 ? 'Configure alguém na aba “Equipe” para ver o espelho.' : 'Carregando…'}</p>
      ) : espelho.dias.length === 0 ? (
        <p className="pt-dica">Nenhuma batida de {espelho.usuario.nome} em {formatarMes(espelho.mes)}.</p>
      ) : (
        <>
          {espelho.resumoEscala?.temEscala ? (
            <div className="pt-resumo" aria-label="Comparação com a escala">
              <span>Atrasos <strong>{formatarMinutos(espelho.resumoEscala.atrasoMin)}</strong></span>
              <span>Saiu antes <strong>{formatarMinutos(espelho.resumoEscala.saidaAntecipadaMin)}</strong></span>
              <span>Hora extra <strong>{formatarMinutos(espelho.resumoEscala.extraMin)}</strong></span>
              <span>Devendo <strong>{formatarMinutos(espelho.resumoEscala.devendoMin)}</strong></span>
              <span>Faltas <strong>{espelho.resumoEscala.faltas}</strong></span>
              <span>Trabalho em folga <strong>{formatarMinutos(espelho.resumoEscala.minutosNaFolga)}</strong></span>
            </div>
          ) : (
            <p className="pt-dica">Sem escala publicada neste mês: não há com o que comparar.</p>
          )}
          <div className="pt-tabela-rolagem">
            <table className="data-table pt-tabela">
              <thead>
                <tr>
                  <th>Dia</th>
                  <th>Batidas</th>
                  <th className="pt-dir">Trabalhado</th>
                </tr>
              </thead>
              <tbody>
                {espelho.dias.map((d) => (
                  <tr key={d.dia} className={d.incompleto ? 'pt-incompleto' : ''}>
                    <td>
                      {formatarDia(d.dia)}
                      {d.previsto && <small className="pt-previsto">{textoDoPrevisto(d.previsto)}</small>}
                    </td>
                    <td>
                      <div className="pt-hoje-batidas">
                        {d.batidas.map((b) => (
                          <span key={b.id} className={`pt-batida ${b.cancelada ? 'cancelada' : ''} ${b.origem === 'AJUSTE' ? 'ajuste' : ''}`}>
                            <button type="button" className="pt-chip" disabled={!b.temFoto} onClick={() => setFoto(b.id)} title={`${ROTULO_TIPO[b.tipo]} · NSR ${b.nsr} · ${ROTULO_METODO[b.metodo]}${b.justificativa ? ` · ${b.justificativa}` : ''}`}>
                              {b.hora} <small>{ROTULO_TIPO[b.tipo]}</small> {b.temFoto && '📷'} {b.origem === 'AJUSTE' && '✎'}
                            </button>
                            {!b.cancelada && (
                              <button type="button" className="pt-x" aria-label={`Cancelar a batida das ${b.hora}`} title="Cancelar esta batida" onClick={() => setCancelando(b)}>
                                ✕
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="pt-dir">
                      <strong>{formatarMinutos(d.minutos)}</strong>
                      {d.incompleto && !d.previsto && <small className="pt-alerta"> incompleto</small>}
                      {marcasDoDia(d.comparacao).map((m) => (
                        <small key={m.texto} className={`pt-marca pt-marca--${m.tom}`}>{m.texto}</small>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="crit-total">
                  <td colSpan={2}>
                    Total de {formatarMes(espelho.mes)} {espelho.diasIncompletos > 0 && <small className="pt-alerta">· {espelho.diasIncompletos} dia(s) incompleto(s)</small>}
                  </td>
                  <td className="pt-dir">{formatarMinutos(espelho.totalMinutos)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="pt-dica">Batidas riscadas foram canceladas (continuam no histórico). ✎ marca o que foi lançado pelo gestor. Cada ajuste guarda quem fez e por quê. A comparação ignora variações de até 5 min por batida (10 no dia) e serve de apoio: a folha é com o contador.</p>
        </>
      )}

      {lancando && (
        <JustificativaModal
          titulo="Lançar batida esquecida"
          confirmar="Lançar"
          onFechar={() => setLancando(false)}
          onConfirmar={async (justificativa) => {
            await pontoService.ajustar({ acao: 'INCLUIR', usuarioId, registradoEm: campoParaIso(novo.quando), tipo: novo.tipo, justificativa });
            setLancando(false);
            await carregar();
          }}
        >
          <div className="pt-filtros">
            <label className="field">
              <span>Data e hora</span>
              <input type="datetime-local" value={novo.quando} max={agoraParaCampo()} onChange={(e) => setNovo((n) => ({ ...n, quando: e.target.value }))} />
            </label>
            <label className="field">
              <span>Tipo</span>
              <select value={novo.tipo} onChange={(e) => setNovo((n) => ({ ...n, tipo: e.target.value as typeof n.tipo }))}>
                {TIPOS_LANCAMENTO.map((t) => (
                  <option key={t} value={t}>
                    {ROTULO_TIPO[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </JustificativaModal>
      )}
      {cancelando && (
        <JustificativaModal
          titulo="Cancelar batida"
          confirmar="Cancelar batida"
          onFechar={() => setCancelando(null)}
          onConfirmar={async (justificativa) => {
            await pontoService.ajustar({ acao: 'CANCELAR', registroId: cancelando.id, justificativa });
            setCancelando(null);
            await carregar();
          }}
        >
          <p>
            Cancelar a batida das <strong>{cancelando.hora}</strong> ({ROTULO_TIPO[cancelando.tipo]}, NSR {cancelando.nsr}). Ela continua no histórico, riscada.
          </p>
        </JustificativaModal>
      )}
      {foto && <FotoDaBatida id={foto} onFechar={() => setFoto(null)} />}
    </section>
  );
}
