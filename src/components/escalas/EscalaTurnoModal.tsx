import { useState, type FormEvent } from 'react';
import type { Conflito, ModeloTurno, ResumoColaborador, Setor, Turno, TipoDia } from '../../services/escalaService';
import { ROTULO_SETOR, ROTULO_SETOR_CURTO, SETORES, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, fmtMinutos, minutosDoTurno, rotuloDia } from '../../utils/escalas';
import { ListaDeConflitos } from './EscalaConflitos';
import { Modal } from './Modal';

interface Props {
  colaborador: ResumoColaborador;
  colaboradores: ResumoColaborador[];
  data: string;
  turno: Turno | undefined;
  conflitos: Conflito[];
  modelos: ModeloTurno[];
  somenteLeitura: boolean;
  /** Tira uma função da pessoa só neste dia ou também do cadastro (sempre). A escala aberta se reorganiza. */
  onRemoverFuncao?: (setor: Setor, escopo: 'DIA' | 'SEMPRE', motivo: string) => Promise<void>;
  onSalvar: (t: { tipo: TipoDia; inicio: string | null; fim: string | null; intervaloInicio: string | null; intervaloFim: string | null; setor: Setor | null; funcao: string | null; cobrindoUsuarioId: string | null; observacao: string | null; motivo: string }) => Promise<void>;
  onFechar: () => void;
}

const ORIGEM: Record<Turno['origem'], string> = { AUTO: 'Gerado automaticamente', MANUAL: 'Editado à mão', TROCA: 'Veio de uma troca aprovada' };

/** Detalhes de um dia de uma pessoa, com o formulário para alterar (marca o dia como edição manual e grava no histórico). */
export function EscalaTurnoModal({ colaborador, colaboradores, data, turno, conflitos, modelos, somenteLeitura, onSalvar, onRemoverFuncao, onFechar }: Props) {
  const [tipo, setTipo] = useState<TipoDia>(turno?.tipo ?? 'TRABALHO');
  const [inicio, setInicio] = useState(turno?.inicio ?? '07:00');
  const [fim, setFim] = useState(turno?.fim ?? '15:20');
  const [comPausa, setComPausa] = useState(!turno || turno.tipo !== 'TRABALHO' || !!turno.intervaloInicio);
  const [pausaIni, setPausaIni] = useState(turno?.intervaloInicio ?? '11:00');
  const [pausaFim, setPausaFim] = useState(turno?.intervaloFim ?? '12:00');
  const [setor, setSetor] = useState<Setor>(turno?.setor ?? colaborador.setorPrincipal);
  const [funcao, setFuncao] = useState(turno?.funcao ?? '');
  const [cobrindo, setCobrindo] = useState(turno?.cobrindoUsuarioId ?? '');
  const [observacao, setObservacao] = useState(turno?.observacao ?? '');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [tirando, setTirando] = useState<{ setor: Setor; escopo: 'DIA' | 'SEMPRE' } | null>(null);

  const funcoes = colaborador.funcoes && colaborador.funcoes.length > 0 ? colaborador.funcoes : [colaborador.setorPrincipal];
  const setorNoDia = turno?.tipo === 'TRABALHO' ? turno.setor : null;

  async function confirmarRemocao() {
    if (!tirando || !onRemoverFuncao) return;
    setErro('');
    setSalvando(true);
    try {
      await onRemoverFuncao(tirando.setor, tirando.escopo, motivo.trim());
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setSalvando(false);
      setTirando(null);
    }
  }

  const doDia = conflitos.filter((c) => c.data === data && (!c.usuarioId || c.usuarioId === colaborador.usuarioId));
  const modelosDoDia = modelos.filter((m) => m.ativo && (m.dias.length === 0 || m.dias.includes(new Date(`${data}T12:00:00`).getDay())));

  function aplicarModelo(id: string) {
    const m = modelos.find((x) => x.id === id);
    if (!m) return;
    setInicio(m.inicio);
    setFim(m.fim);
    if (m.intervaloMin > 0) {
      const ini = Number(m.inicio.slice(0, 2)) * 60 + Number(m.inicio.slice(3)) ;
      const fimMin = Number(m.fim.slice(0, 2)) * 60 + Number(m.fim.slice(3));
      const inicioPausa = Math.round((ini + (fimMin - ini - m.intervaloMin) / 2) / 30) * 30;
      const hhmm = (x: number) => `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
      setComPausa(true);
      setPausaIni(hhmm(inicioPausa));
      setPausaFim(hhmm(inicioPausa + m.intervaloMin));
    } else {
      setComPausa(false);
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      await onSalvar({
        tipo,
        inicio: tipo === 'TRABALHO' ? inicio : null,
        fim: tipo === 'TRABALHO' ? fim : null,
        intervaloInicio: tipo === 'TRABALHO' && comPausa ? pausaIni : null,
        intervaloFim: tipo === 'TRABALHO' && comPausa ? pausaFim : null,
        setor: tipo === 'TRABALHO' ? setor : null,
        funcao: tipo === 'TRABALHO' && funcao ? funcao : null,
        cobrindoUsuarioId: tipo === 'TRABALHO' && cobrindo ? cobrindo : null,
        observacao: observacao.trim() || null,
        motivo: motivo.trim(),
      });
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={`${colaborador.icone} ${colaborador.nome} — ${rotuloDia(data)}`} onFechar={onFechar} largo>
      <p className="es-dica">
        {fmtDataCompleta(data)} · {colaborador.cargo} · {ROTULO_SETOR[colaborador.setorPrincipal]}
        {turno && (
          <>
            {' '}
            · <strong>{ORIGEM[turno.origem]}</strong>
            {turno.tipo === 'TRABALHO' && ` · ${fmtMinutos(minutosDoTurno(turno))} de trabalho`}
            {turno.modeloNome && ` · modelo ${turno.modeloNome}`}
          </>
        )}
      </p>
      {turno?.observacao && <p className="es-dica">Observação: {turno.observacao}</p>}
      {doDia.length > 0 && (
        <div>
          <strong style={{ fontSize: 13 }}>Conflitos neste dia</strong>
          <ListaDeConflitos conflitos={doDia} />
        </div>
      )}

      {!somenteLeitura && onRemoverFuncao && (
        <div className="es-funcoes">
          <strong style={{ fontSize: 13 }}>Funções de {colaborador.nome}</strong>
          {funcoes.map((s) => (
            <div key={s} className="es-funcao-linha">
              <span className={`es-selo ${s === setorNoDia ? 'aprovada' : ''}`}>
                {ROTULO_SETOR_CURTO[s]}
                {s === setorNoDia ? ' · neste dia' : ''}
              </span>
              {s === setorNoDia && (
                <button type="button" className="es-mini" disabled={salvando} onClick={() => setTirando({ setor: s, escopo: 'DIA' })}>
                  Tirar só neste dia
                </button>
              )}
              {funcoes.length > 1 && (
                <button type="button" className="es-mini es-mini-perigo" disabled={salvando} onClick={() => setTirando({ setor: s, escopo: 'SEMPRE' })}>
                  Tirar sempre
                </button>
              )}
            </div>
          ))}
          {funcoes.length === 1 && <p className="es-dica">Essa é a única função cadastrada. Só dá para tirá-la neste dia (a pessoa fica de folga).</p>}
          {tirando && (
            <div className="es-funcao-confirma" role="alertdialog" aria-label="Confirmar retirada da função">
              <p style={{ margin: 0 }}>
                {tirando.escopo === 'DIA'
                  ? funcoes.length > 1
                    ? `${colaborador.nome} deixa de atuar em ${ROTULO_SETOR_CURTO[tirando.setor]} em ${fmtDataCompleta(data)} e passa para ${ROTULO_SETOR_CURTO[funcoes.find((x) => x !== tirando.setor)!]}.`
                    : `${colaborador.nome} só tem a função ${ROTULO_SETOR_CURTO[tirando.setor]}; sem ela, fica de folga em ${fmtDataCompleta(data)}.`
                  : `${ROTULO_SETOR_CURTO[tirando.setor]} sai do cadastro de ${colaborador.nome}: ele(a) não será mais escalado(a) nessa função em nenhuma escala.`}{' '}
                O restante da escala se reorganiza sozinho, mantendo o que você editou à mão (escalas já publicadas só mudam este dia).
              </p>
              <div className="es-modal-acoes">
                <button type="button" className="btn-ghost" disabled={salvando} onClick={() => setTirando(null)}>
                  Voltar
                </button>
                <button type="button" className="btn-primary" disabled={salvando} onClick={confirmarRemocao}>
                  {salvando ? 'Reorganizando…' : 'Confirmar e reorganizar'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {somenteLeitura ? (
        <p className="es-dica">Esta escala está arquivada e não pode ser alterada.</p>
      ) : (
        <form onSubmit={enviar} className="es-painel">
          <div className="es-campos">
            <div className="field">
              <label htmlFor="es-tipo">O que a pessoa faz nesse dia</label>
              <select id="es-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoDia)}>
                <option value="TRABALHO">Trabalha</option>
                <option value="FOLGA">Folga</option>
                <option value="AUSENCIA">Ausência (atestado, férias…)</option>
              </select>
            </div>
            {tipo === 'TRABALHO' && modelosDoDia.length > 0 && (
              <div className="field">
                <label htmlFor="es-modelo">Usar um modelo de turno</label>
                <select id="es-modelo" defaultValue="" onChange={(e) => aplicarModelo(e.target.value)}>
                  <option value="">— escolher —</option>
                  {modelosDoDia.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome} ({m.inicio}–{m.fim})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {tipo === 'TRABALHO' && (
            <>
              <div className="es-campos">
                <div className="field">
                  <label htmlFor="es-ini">Entrada</label>
                  <input id="es-ini" type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="es-fim">Saída</label>
                  <input id="es-fim" type="time" value={fim} onChange={(e) => setFim(e.target.value)} required />
                </div>
                <div className="field">
                  <label htmlFor="es-setor">Setor</label>
                  <select id="es-setor" value={setor} onChange={(e) => setSetor(e.target.value as Setor)}>
                    {SETORES.map((s) => (
                      <option key={s} value={s}>
                        {ROTULO_SETOR_CURTO[s]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="es-check">
                <input type="checkbox" checked={comPausa} onChange={(e) => setComPausa(e.target.checked)} />
                <span>Tem intervalo</span>
              </label>
              {comPausa && (
                <div className="es-campos">
                  <div className="field">
                    <label htmlFor="es-pi">Início do intervalo</label>
                    <input id="es-pi" type="time" value={pausaIni} onChange={(e) => setPausaIni(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label htmlFor="es-pf">Fim do intervalo</label>
                    <input id="es-pf" type="time" value={pausaFim} onChange={(e) => setPausaFim(e.target.value)} required />
                  </div>
                </div>
              )}
              <div className="es-campos">
                <div className="field">
                  <label htmlFor="es-funcao">Função no dia</label>
                  <select id="es-funcao" value={funcao} onChange={(e) => setFuncao(e.target.value)}>
                    <option value="">Normal</option>
                    <option value="SUBSTITUTO">Substituindo alguém</option>
                    <option value="REFORCO">Reforço</option>
                  </select>
                </div>
                {funcao === 'SUBSTITUTO' && (
                  <div className="field">
                    <label htmlFor="es-cobrindo">Quem está sendo coberto</label>
                    <select id="es-cobrindo" value={cobrindo} onChange={(e) => setCobrindo(e.target.value)}>
                      <option value="">— ninguém específico —</option>
                      {colaboradores
                        .filter((c) => c.usuarioId !== colaborador.usuarioId)
                        .map((c) => (
                          <option key={c.usuarioId} value={c.usuarioId}>
                            {c.nome}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="field">
            <label htmlFor="es-obs">Observação (aparece na escala)</label>
            <input id="es-obs" value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={300} />
          </div>
          <div className="field">
            <label htmlFor="es-motivo">Motivo da alteração (fica no histórico)</label>
            <input id="es-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ex.: pedido da pessoa, atestado, cobertura de feriado" />
          </div>
          {erro && (
            <p className="es-erro" role="alert">
              {erro}
            </p>
          )}
          <div className="es-modal-acoes">
            <button type="button" className="btn-ghost" onClick={onFechar}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar alteração'}
            </button>
          </div>
        </form>
      )}
      {somenteLeitura && (
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Fechar
          </button>
        </div>
      )}
    </Modal>
  );
}
