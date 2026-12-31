import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Conflito, DetalheEscala, Historico, ModeloTurno, ResultadoAusencia, Setor, TurnoEntrada, Versao } from '../../services/escalaService';
import { ROTULO_MODELO, ROTULO_STATUS, conflitosDoErro, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta, fmtDiaMes, somarDias, datasDoPeriodo } from '../../utils/escalas';
import { EscalaCalendario } from './EscalaCalendario';
import { AlertasSimples } from './AlertasSimples';
import { resumoDaReorganizacao } from './AusenciasModal';
import { GarantiaCobertura } from './GarantiaCobertura';
import { EscalaConflitos, ListaDeConflitos } from './EscalaConflitos';
import { EscalaCobertura } from './EscalaCobertura';
import { EscalaGrade } from './EscalaGrade';
import { EscalaTurnoModal } from './EscalaTurnoModal';
import { Modal } from './Modal';

type SubAba = 'calendario' | 'mapa' | 'cobertura' | 'conflitos' | 'historico';

const ACAO: Record<string, string> = {
  'escala.gerada': 'Escala gerada',
  'escala.importada': 'Escala importada de planilha',
  'escala.regerada': 'Escala gerada de novo',
  'turno.editado': 'Dia alterado',
  'escala.aprovada': 'Aprovada',
  'escala.publicada': 'Publicada',
  'escala.arquivada': 'Arquivada',
  'escala.substituida': 'Substituída por outra escala',
  'escala.duplicada': 'Criada a partir de outra escala',
  'troca.aprovada': 'Troca aprovada',
};

interface Props {
  id: string;
  modelos: ModeloTurno[];
  onVoltar: () => void;
  /** Avisa a lista/painel que algo mudou (status, conflitos…). */
  onMudou: () => void;
  onAbrir: (id: string) => void;
}

/** Uma escala aberta: mapa de presença, cobertura por hora, conflitos, histórico, e as ações (aprovar, publicar, duplicar, exportar…). */
export function EscalaEditor({ id, modelos, onVoltar, onMudou, onAbrir }: Props) {
  const [det, setDet] = useState<DetalheEscala | null>(null);
  const [erro, setErro] = useState('');
  const [aba, setAba] = useState<SubAba>('calendario');
  const [celula, setCelula] = useState<{ usuarioId: string; data: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');
  const [publicar, setPublicar] = useState<{ conflitos: Conflito[] } | null>(null);
  const [justificativa, setJustificativa] = useState('');
  const [duplicar, setDuplicar] = useState(false);
  const [regerar, setRegerar] = useState(false);
  const [excluir, setExcluir] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setDet(await escalaService.detalhe(id));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroEscala(e, 'Não foi possível abrir a escala.'));
    }
  }, [id]);

  useEffect(() => {
    setDet(null);
    setAba('calendario');
    void carregar();
  }, [carregar]);

  // impressão: só a grade, em paisagem
  useEffect(() => {
    const depois = () => document.body.classList.remove('imprimindo-escala');
    window.addEventListener('afterprint', depois);
    return () => window.removeEventListener('afterprint', depois);
  }, []);

  const mapaTurnos = useMemo(() => new Map((det?.turnos ?? []).map((t) => [`${t.usuarioId}|${t.data}`, t])), [det]);

  if (erro) {
    return (
      <div className="es-painel">
        <p className="es-erro" role="alert">
          {erro}
        </p>
        <div className="es-linha">
          <button type="button" className="btn-ghost" onClick={onVoltar}>
            ← Voltar
          </button>
        </div>
      </div>
    );
  }
  if (!det) return <p className="es-dica">Carregando a escala…</p>;

  const { escala, resumoConflitos } = det;
  const arquivada = escala.status === 'ARQUIVADA';
  const diasFechados = new Map((det.config.diasFechados ?? []).map((d) => [d.data, d.motivo]));
  const oficial = !escala.simulacao;

  async function executar(fn: () => Promise<DetalheEscala | void>, mensagemOk?: string) {
    setOcupado(true);
    setAviso('');
    try {
      const novo = await fn();
      if (novo) setDet(novo);
      else await carregar();
      onMudou();
      if (mensagemOk) setAviso(mensagemOk);
    } catch (e) {
      setAviso(mensagemDeErroEscala(e));
    } finally {
      setOcupado(false);
    }
  }

  /** Fecha ou reabre a loja num dia: o servidor reorganiza as escalas em aberto e a tela recarrega esta. */
  async function alterarLoja(fn: () => Promise<ResultadoAusencia>, data: string, fechando: boolean) {
    const r = await fn();
    await carregar();
    onMudou();
    setAviso(`Loja ${fechando ? 'fechada' : 'reaberta'} em ${fmtDataCompleta(data)}. ${resumoDaReorganizacao(r)}`);
  }

  async function tentarPublicar(confirmar: boolean, motivo?: string) {
    setOcupado(true);
    setAviso('');
    try {
      const novo = await escalaService.publicar(id, confirmar, motivo);
      setDet(novo);
      setPublicar(null);
      setJustificativa('');
      onMudou();
      setAviso('Escala publicada. Os colaboradores já podem ver a escala deles.');
    } catch (e) {
      const c = conflitosDoErro(e);
      if (c) setPublicar({ conflitos: c.conflitos });
      else {
        setPublicar(null);
        setAviso(mensagemDeErroEscala(e));
      }
    } finally {
      setOcupado(false);
    }
  }

  async function salvarTurno(t: Omit<TurnoEntrada, 'usuarioId' | 'data'>) {
    if (!celula) return;
    const novo = await escalaService.salvarTurno(id, { ...t, usuarioId: celula.usuarioId, data: celula.data });
    setDet(novo);
    setCelula(null);
    onMudou();
  }

  /** Ajuste feito arrastando as barras da cobertura por hora: grava e atualiza a escala toda (calendário, mapa, conflitos, painel). */
  async function ajustarHorario(t: TurnoEntrada) {
    const novo = await escalaService.salvarTurno(id, t);
    setDet(novo);
    onMudou();
  }

  async function removerFuncao(setor: Setor, escopo: 'DIA' | 'SEMPRE', motivo: string) {
    if (!celula) return;
    const r = await escalaService.removerFuncao(id, { usuarioId: celula.usuarioId, data: celula.data, setor, escopo, motivo: motivo || undefined });
    setDet(r.detalhe);
    setCelula(null);
    setAviso(r.avisos.join(' '));
    onMudou();
  }

  function imprimir() {
    setAba('mapa');
    document.body.classList.add('imprimindo-escala');
    setTimeout(() => window.print(), 100);
  }

  const colabSel = celula ? det.colaboradores.find((c) => c.usuarioId === celula.usuarioId) : undefined;
  const statusClasse = escala.status.toLowerCase();

  return (
    <div className="es-painel">
      <div className="es-editor-topo">
        <div className="es-painel">
          <button type="button" className="es-mini" onClick={onVoltar} style={{ alignSelf: 'flex-start' }}>
            ← Todas as escalas
          </button>
          <h2>{escala.nome}</h2>
          <div className="es-resumo">
            {escala.simulacao ? <span className="es-selo simulacao">Simulação</span> : <span className={`es-selo ${statusClasse}`}>{ROTULO_STATUS[escala.status]}</span>}
            {escala.modeloForcado && <span className="es-selo">Modelo {ROTULO_MODELO[escala.modeloForcado]}</span>}
            <span className="es-selo">
              {fmtDataCompleta(escala.dataInicio)} a {fmtDataCompleta(escala.dataFim)}
            </span>
            <span className="es-selo">versão {escala.versao}</span>
            {!escala.simulacao && det.veredito && (
              <span className={`es-selo ${det.veredito.status === 'NAO_APROVADA' ? 'grave' : det.veredito.status === 'APROVADA_COM_ALERTAS' ? 'rascunho' : 'publicada'}`} title={det.veredito.explicacao}>
                {det.veredito.rotulo}
              </span>
            )}
            {escala.publicadaComConflitos && <span className="es-selo grave">publicada com conflitos</span>}
            {resumoConflitos.erros > 0 && <span className="es-selo grave">{resumoConflitos.erros} grave(s)</span>}
            {resumoConflitos.avisos > 0 && <span className="es-selo rascunho">{resumoConflitos.avisos} atenção</span>}
          </div>
          <p className="es-dica">
            Criada por {escala.criadoPorNome ?? '—'}
            {escala.aprovadaPorNome && ` · aprovada por ${escala.aprovadaPorNome}`}
            {escala.publicadaEm && ` · publicada por ${escala.publicadaPorNome ?? '—'} em ${new Date(escala.publicadaEm).toLocaleString('pt-BR')}`}
          </p>
        </div>
        <div className="es-linha">
          {!arquivada && (
            <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => setRegerar(true)}>
              Gerar de novo
            </button>
          )}
          {oficial && escala.status === 'RASCUNHO' && (
            <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => executar(() => escalaService.aprovar(id), 'Escala aprovada. Falta publicar para os colaboradores verem.')}>
              Aprovar
            </button>
          )}
          {oficial && (escala.status === 'RASCUNHO' || escala.status === 'APROVADA') && (
            <button type="button" className="btn-primary" disabled={ocupado} onClick={() => tentarPublicar(false)}>
              Publicar
            </button>
          )}
          {oficial && escala.status === 'PUBLICADA' && (
            <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => executar(() => escalaService.arquivar(id), 'Escala arquivada.')}>
              Arquivar
            </button>
          )}
          <button type="button" className="btn-ghost" onClick={() => setDuplicar(true)}>
            {escala.simulacao ? 'Usar como escala oficial' : 'Duplicar'}
          </button>
          <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => executar(async () => void (await escalaService.exportar(id, 'pdf')))}>
            PDF
          </button>
          <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => executar(async () => void (await escalaService.exportar(id, 'xlsx')))}>
            Excel
          </button>
          <button type="button" className="btn-ghost" onClick={imprimir}>
            Imprimir
          </button>
          {escala.status !== 'PUBLICADA' && (
            <button type="button" className="es-mini es-mini-perigo" onClick={() => setExcluir(true)}>
              Excluir
            </button>
          )}
        </div>
      </div>

      {aviso && (
        <p className={/^(Escala|Loja)/.test(aviso) ? 'es-ok' : 'es-erro'} role="status">
          {aviso}
        </p>
      )}
      {escala.simulacao && <p className="es-dica">Isto é uma simulação: serve só para testar cenários. Não aparece para os colaboradores e não altera a escala oficial.</p>}

      <div className="es-abas" role="tablist">
        {(
          [
            ['calendario', '📅 Calendário'],
            ['mapa', 'Mapa de presença e folgas'],
            ['cobertura', 'Cobertura por hora'],
            ['conflitos', `Conflitos (${det.conflitos.length})`],
            ['historico', 'Histórico e versões'],
          ] as Array<[SubAba, string]>
        ).map(([k, rotulo]) => (
          <button key={k} type="button" role="tab" aria-selected={aba === k} className={`es-aba ${aba === k ? 'ativa' : ''}`} onClick={() => setAba(k)}>
            {rotulo}
          </button>
        ))}
      </div>

      <GarantiaCobertura cobertura={det.cobertura} ocultarFalta />
      <AlertasSimples conflitos={det.conflitos} colaboradores={det.colaboradores} onVerTodos={() => setAba('conflitos')} />

      {aba === 'calendario' && <EscalaCalendario
          inicio={escala.dataInicio}
          fim={escala.dataFim}
          colaboradores={det.colaboradores}
          turnos={det.turnos}
          onEditar={arquivada ? undefined : (usuarioId, data) => setCelula({ usuarioId, data })}
          diasFechados={diasFechados}
          onFecharDia={arquivada ? undefined : async (data, motivo) => alterarLoja(() => escalaService.fecharDia(data, motivo), data, true)}
          onReabrirDia={arquivada ? undefined : async (data) => alterarLoja(() => escalaService.reabrirDia(data), data, false)}
        />}
      {aba === 'mapa' && <EscalaGrade inicio={escala.dataInicio} fim={escala.dataFim} colaboradores={det.colaboradores} turnos={det.turnos} conflitos={det.conflitos} diasFechados={diasFechados} onClicar={(usuarioId, data) => setCelula({ usuarioId, data })} />}
      {aba === 'cobertura' && (
        <EscalaCobertura
          cobertura={det.cobertura}
          inicio={escala.dataInicio}
          fim={escala.dataFim}
          colaboradores={det.colaboradores}
          turnos={det.turnos}
          config={det.config}
          diasFechados={diasFechados}
          somenteLeitura={arquivada}
          onSalvarTurno={ajustarHorario}
          onAbrirDia={(usuarioId, data) => setCelula({ usuarioId, data })}
        />
      )}
      {aba === 'conflitos' && <EscalaConflitos conflitos={det.conflitos} />}
      {aba === 'historico' && <HistoricoEVersoes id={id} versao={escala.versao} />}

      {celula && colabSel && (
        <EscalaTurnoModal
          key={`${celula.usuarioId}|${celula.data}`}
          colaborador={colabSel}
          colaboradores={det.colaboradores}
          data={celula.data}
          turno={mapaTurnos.get(`${celula.usuarioId}|${celula.data}`)}
          conflitos={det.conflitos}
          modelos={modelos}
          somenteLeitura={arquivada}
          onSalvar={salvarTurno}
          onRemoverFuncao={removerFuncao}
          onFechar={() => setCelula(null)}
        />
      )}

      {publicar && (
        <Modal titulo="Publicar com conflitos?" onFechar={() => setPublicar(null)} largo>
          <div className="es-aviso-publicar">
            <p style={{ margin: 0 }}>
              <strong>Esta escala tem {publicar.conflitos.filter((c) => c.gravidade === 'ERRO').length} conflito(s) grave(s).</strong> Publicar mesmo assim mostra a escala para todos e fica registrado que foi publicada com conflitos.
            </p>
          </div>
          {det.veredito && (
            <p className="es-dica" style={{ marginTop: 8 }}>
              <strong>{det.veredito.rotulo}.</strong> {det.veredito.explicacao}
            </p>
          )}
          <ListaDeConflitos conflitos={publicar.conflitos.filter((c) => c.gravidade === 'ERRO')} limite={25} />
          {publicar.conflitos.filter((c) => c.gravidade === 'ERRO').length > 25 && <p className="es-dica">Mostrando os 25 primeiros. Veja todos na aba “Conflitos”.</p>}
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="pub-motivo">Justificativa (obrigatória para publicar com conflito grave)</label>
            <textarea id="pub-motivo" rows={3} maxLength={300} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Ex.: férias coletivas, equipe reduzida; cobertura será reforçada pelo gerente." />
            <small className="es-dica">{justificativa.trim().length < 10 ? 'Escreva ao menos 10 caracteres. A justificativa fica registrada no histórico da escala.' : 'Fica registrada no histórico da escala.'}</small>
          </div>
          <div className="es-modal-acoes">
            <button type="button" className="btn-ghost" onClick={() => setPublicar(null)}>
              Voltar e corrigir
            </button>
            <button type="button" className="btn-primary" disabled={ocupado || justificativa.trim().length < 10} onClick={() => tentarPublicar(true, justificativa.trim())}>
              Publicar mesmo assim
            </button>
          </div>
        </Modal>
      )}

      {regerar && (
        <ModalRegerar
          ocupado={ocupado}
          onFechar={() => setRegerar(false)}
          onConfirmar={async (preservar) => {
            setRegerar(false);
            await executar(() => escalaService.regerar(id, preservar), 'Escala gerada de novo.');
          }}
        />
      )}

      {duplicar && (
        <ModalDuplicar
          base={det.escala.dataInicio}
          fim={det.escala.dataFim}
          simulacaoOrigem={escala.simulacao}
          onFechar={() => setDuplicar(false)}
          onConfirmar={async (entrada) => {
            const nova = await escalaService.duplicar(id, entrada);
            setDuplicar(false);
            onMudou();
            onAbrir(nova.escala.id);
          }}
        />
      )}

      {excluir && (
        <Modal titulo="Excluir esta escala?" onFechar={() => setExcluir(false)}>
          <p style={{ margin: 0 }}>
            “{escala.nome}” será apagada junto com o histórico dela. Isso não pode ser desfeito. {escala.status === 'APROVADA' && 'Ela estava aprovada.'}
          </p>
          <div className="es-modal-acoes">
            <button type="button" className="btn-ghost" onClick={() => setExcluir(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                try {
                  await escalaService.excluir(id);
                  onMudou();
                  onVoltar();
                } catch (e) {
                  setExcluir(false);
                  setAviso(mensagemDeErroEscala(e));
                  setOcupado(false);
                }
              }}
            >
              Excluir de vez
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ModalRegerar({ ocupado, onFechar, onConfirmar }: { ocupado: boolean; onFechar: () => void; onConfirmar: (preservar: boolean) => void }) {
  const [preservar, setPreservar] = useState(true);
  return (
    <Modal titulo="Gerar a escala de novo" onFechar={onFechar}>
      <p className="es-dica">O gerador refaz os dias que não foram fixados, usando as regras e a equipe de agora. Ausências aprovadas e trocas aprovadas sempre são mantidas.</p>
      <label className="es-check">
        <input type="checkbox" checked={preservar} onChange={(e) => setPreservar(e.target.checked)} />
        <span>
          Manter os dias que eu editei à mão
          <small>Desmarque para recomeçar do zero (as edições manuais serão descartadas).</small>
        </span>
      </label>
      <div className="es-modal-acoes">
        <button type="button" className="btn-ghost" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="btn-primary" disabled={ocupado} onClick={() => onConfirmar(preservar)}>
          Gerar de novo
        </button>
      </div>
    </Modal>
  );
}

function ModalDuplicar({ base, fim, simulacaoOrigem, onFechar, onConfirmar }: { base: string; fim: string; simulacaoOrigem: boolean; onFechar: () => void; onConfirmar: (e: { nome?: string; dataInicio: string; dataFim?: string; simulacao?: boolean }) => Promise<void> }) {
  const dias = datasDoPeriodo(base, fim).length;
  const [inicio, setInicio] = useState(somarDias(base, dias));
  const [nome, setNome] = useState('');
  const [simulacao, setSimulacao] = useState(simulacaoOrigem ? false : false);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const fimNovo = somarDias(inicio, dias - 1);

  return (
    <Modal titulo={simulacaoOrigem ? 'Usar esta simulação como escala oficial' : 'Duplicar escala'} onFechar={onFechar}>
      <p className="es-dica">
        A cópia tem o mesmo desenho de dias, deslocado para a nova data ({dias} dia(s): {fmtDiaMes(inicio)} a {fmtDiaMes(fimNovo)}). Nasce como rascunho para você revisar.
      </p>
      <div className="es-campos">
        <div className="field">
          <label htmlFor="dup-ini">Começa em</label>
          <input id="dup-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="dup-nome">Nome (opcional)</label>
          <input id="dup-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} />
        </div>
      </div>
      {!simulacaoOrigem && (
        <label className="es-check">
          <input type="checkbox" checked={simulacao} onChange={(e) => setSimulacao(e.target.checked)} />
          <span>
            Criar como simulação
            <small>Fica separada da escala oficial: serve só para testar cenários.</small>
          </span>
        </label>
      )}
      {erro && <p className="es-erro">{erro}</p>}
      <div className="es-modal-acoes">
        <button type="button" className="btn-ghost" onClick={onFechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={salvando || !inicio}
          onClick={async () => {
            setSalvando(true);
            setErro('');
            try {
              await onConfirmar({ nome: nome.trim() || undefined, dataInicio: inicio, dataFim: fimNovo, simulacao });
            } catch (e) {
              setErro(mensagemDeErroEscala(e));
              setSalvando(false);
            }
          }}
        >
          {salvando ? 'Criando…' : 'Criar cópia'}
        </button>
      </div>
    </Modal>
  );
}

function HistoricoEVersoes({ id, versao }: { id: string; versao: number }) {
  const [hist, setHist] = useState<Historico[] | null>(null);
  const [vers, setVers] = useState<Versao[] | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    Promise.all([escalaService.historico(id), escalaService.versoes(id)])
      .then(([h, v]) => {
        if (!vivo) return;
        setHist(h);
        setVers(v);
      })
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, [id, versao]);

  if (erro) return <p className="es-erro">{erro}</p>;
  if (!hist || !vers) return <p className="es-dica">Carregando…</p>;

  return (
    <div className="es-painel">
      <h3>Versões</h3>
      {vers.length === 0 ? (
        <p className="es-dica">Ainda não há versões salvas. Cada publicação guarda uma cópia da escala.</p>
      ) : (
        <div className="es-rolagem">
          <table className="es-tabela">
            <thead>
              <tr>
                <th>Versão</th>
                <th>Quando</th>
                <th>Quem</th>
                <th className="num">Dias</th>
                <th className="num">Conflitos</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {vers.map((v) => (
                <tr key={v.id}>
                  <td>v{v.versao}</td>
                  <td>{new Date(v.criadoEm).toLocaleString('pt-BR')}</td>
                  <td>{v.autorNome}</td>
                  <td className="num">{v.turnos}</td>
                  <td className="num">{v.conflitos}</td>
                  <td>{v.motivo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3>Tudo o que foi feito</h3>
      {hist.length === 0 ? (
        <p className="es-dica">Nada registrado ainda.</p>
      ) : (
        <div className="es-rolagem">
          <table className="es-tabela">
            <thead>
              <tr>
                <th>Quando</th>
                <th>O quê</th>
                <th>Quem</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {hist.map((h) => (
                <tr key={h.id}>
                  <td>{new Date(h.criadoEm).toLocaleString('pt-BR')}</td>
                  <td>
                    {ACAO[h.acao] ?? h.acao}
                    {h.usuarioAlvoNome && ` — ${h.usuarioAlvoNome}`}
                    {h.data && ` (${fmtDataCompleta(h.data)})`}
                  </td>
                  <td>{h.autorNome}</td>
                  <td>{h.motivo ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
