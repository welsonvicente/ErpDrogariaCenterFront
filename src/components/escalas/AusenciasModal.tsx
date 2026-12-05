import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Ausencia, ResultadoAusencia, TipoAusencia } from '../../services/escalaService';
import { ROTULO_AUSENCIA, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, hojeISO } from '../../utils/escalas';
import { Modal } from './Modal';

interface Props {
  usuarioId: string;
  nome: string;
  onFechar: () => void;
  /** Avisa a tela de trás que algo mudou (para recarregar a equipe e as escalas). */
  onMudou: () => void;
}

/** Texto do que aconteceu com as escalas depois de registrar/remover um período. */
export function resumoDaReorganizacao(r: ResultadoAusencia): string {
  const partes: string[] = [];
  if (r.publicadasAjustadas && r.publicadasAjustadas.length > 0) partes.push(`Já publicada e ajustada só nesse dia (quem trabalhava passou para folga e foi avisado): ${r.publicadasAjustadas.map((e) => `${e.nome} (${e.pessoas} pessoa(s))`).join(', ')}.`);
  if (r.reorganizadas.length > 0) partes.push(`Escala reorganizada automaticamente: ${r.reorganizadas.map((e) => e.nome).join(', ')}.`);
  if (r.publicadasAfetadas.length > 0) partes.push(`Já publicada e não alterada: ${r.publicadasAfetadas.map((e) => e.nome).join(', ')}. Duplique e gere de novo para reorganizar.`);
  if (partes.length === 0) partes.push('Nenhuma escala existente cobre esse período; as próximas já nascem respeitando-o.');
  return partes.join(' ');
}

/** Registra férias/atestado/afastamento de uma pessoa por período; as escalas em aberto se refazem sozinhas. */
export function AusenciasModal({ usuarioId, nome, onFechar, onMudou }: Props) {
  const [lista, setLista] = useState<Ausencia[] | null>(null);
  const [tipo, setTipo] = useState<TipoAusencia>('FERIAS');
  const [inicio, setInicio] = useState(hojeISO());
  const [fim, setFim] = useState(hojeISO());
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setLista(await escalaService.listarAusencias(usuarioId));
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }, [usuarioId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function registrar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setOk('');
    setSalvando(true);
    try {
      const r = await escalaService.registrarAusencia({ usuarioId, tipo, dataInicio: inicio, dataFim: fim, observacao: obs.trim() || null });
      setOk(`${ROTULO_AUSENCIA[tipo]} registrada. ${resumoDaReorganizacao(r)}`);
      setObs('');
      await carregar();
      onMudou();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
    } finally {
      setSalvando(false);
    }
  }

  async function remover(a: Ausencia) {
    setErro('');
    setOk('');
    setSalvando(true);
    try {
      const r = await escalaService.removerAusencia(a.id);
      setOk(`Período removido. ${resumoDaReorganizacao(r)}`);
      await carregar();
      onMudou();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={`🏖️ Férias e ausências — ${nome}`} onFechar={onFechar} largo>
      <form onSubmit={registrar} className="es-painel">
        <p className="es-dica">Informe o período. Nesses dias {nome} não é escalado e a escala se reorganiza sozinha entre os outros, conforme a função de cada um. O que você editou à mão é mantido.</p>
        <div className="es-campos es-campos-alinhados">
          <div className="field">
            <label htmlFor="au-tipo">Motivo</label>
            <select id="au-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoAusencia)}>
              {(Object.keys(ROTULO_AUSENCIA) as TipoAusencia[]).map((t) => (
                <option key={t} value={t}>
                  {ROTULO_AUSENCIA[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="au-ini">Primeiro dia</label>
            <input
              id="au-ini"
              type="date"
              value={inicio}
              onChange={(e) => {
                setInicio(e.target.value);
                if (fim < e.target.value) setFim(e.target.value);
              }}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="au-fim">Último dia</label>
            <input id="au-fim" type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="au-obs">Observação (opcional)</label>
          <input id="au-obs" value={obs} onChange={(e) => setObs(e.target.value)} maxLength={300} placeholder="Ex.: férias de dezembro" />
        </div>
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        {ok && (
          <p className="es-ok" role="status">
            {ok}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Fechar
          </button>
          <button type="submit" className="btn-primary" disabled={salvando}>
            {salvando ? 'Reorganizando…' : 'Registrar e reorganizar a escala'}
          </button>
        </div>
      </form>

      <div>
        <strong>Períodos de {nome}</strong>
        {!lista && <p className="es-dica">Carregando…</p>}
        {lista && lista.length === 0 && <p className="es-dica">Nenhum período registrado.</p>}
        {lista && lista.length > 0 && (
          <ul className="es-lista">
            {lista.map((a) => (
              <li key={a.id} className="es-item" style={{ padding: '6px 12px' }}>
                <span>
                  <strong>{ROTULO_AUSENCIA[a.tipo]}</strong>
                  <small>
                    {fmtDataCompleta(a.dataInicio)} a {fmtDataCompleta(a.dataFim)}
                    {a.observacao ? ` · ${a.observacao}` : ''}
                  </small>
                </span>
                <button type="button" className="es-mini es-mini-perigo" disabled={salvando} onClick={() => remover(a)}>
                  Remover
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
