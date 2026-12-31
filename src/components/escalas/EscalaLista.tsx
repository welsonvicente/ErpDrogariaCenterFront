import { useEffect, useState, type FormEvent } from 'react';
import type { ColaboradorEscala, ConfigEscala, Escala, ModeloEscala, StatusEscala, TipoPeriodo } from '../../services/escalaService';
import { ROTULO_MODELO, ROTULO_STATUS, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { avisosDoModelo, cargaDoModelo, fmtDataCompleta, hojeISO, segundaDaSemana, somarDias } from '../../utils/escalas';

const diferencaEmDias = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1;
import { EscalaCapacidade } from './EscalaCapacidade';
import { EscalaImportar } from './EscalaImportar';
import { Modal } from './Modal';
import { AvisosTrabalhistas, SeletorModelo } from './ModeloEscolha';

const ROTULO_PERIODO: Record<TipoPeriodo, string> = { SEMANAL: 'Semanal', QUINZENAL: 'Quinzenal', MENSAL: 'Mês inteiro', PERSONALIZADO: 'Período personalizado' };
const ROTULO_OPCAO: Record<TipoPeriodo, string> = { SEMANAL: 'Uma semana', QUINZENAL: 'Quinzena', MENSAL: 'Mês inteiro', PERSONALIZADO: 'Datas à escolha' };
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Primeiro dia do mês de uma data (AAAA-MM-DD). */
export const primeiroDiaDoMes = (d: string) => `${d.slice(0, 7)}-01`;
/** Primeiro dia do mês seguinte. */
export const primeiroDiaDoMesSeguinte = (d: string) => somarDias(ultimoDiaDoMes(d), 1);
export function ultimoDiaDoMes(d: string): string {
  const [a, m] = d.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}
export const nomeDoMes = (d: string) => `${MESES[Number(d.slice(5, 7)) - 1]} de ${d.slice(0, 4)}`;

/** Fim do período a partir do início e do tipo (semana = 7 dias, quinzena = 14, mês inteiro = até o último dia do mês do início). */
export function fimDoPeriodo(tipo: TipoPeriodo, inicio: string): string {
  if (tipo === 'SEMANAL') return somarDias(inicio, 6);
  if (tipo === 'QUINZENAL') return somarDias(inicio, 13);
  if (tipo === 'MENSAL') return ultimoDiaDoMes(inicio);
  return inicio;
}

interface Props {
  simulacao?: boolean;
  onAbrir: (id: string) => void;
  /** muda quando algo foi alterado fora desta lista (para recarregar). */
  versao: number;
}

export function EscalaLista({ simulacao = false, onAbrir, versao }: Props) {
  const [lista, setLista] = useState<Escala[] | null>(null);
  const [status, setStatus] = useState<StatusEscala | ''>('');
  const [erro, setErro] = useState('');
  const [nova, setNova] = useState<false | 'manual' | 'auto'>(false);
  const [renomeando, setRenomeando] = useState<Escala | null>(null);
  const [excluindo, setExcluindo] = useState<Escala | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [importando, setImportando] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let vivo = true;
    escalaService
      .listar({ simulacao, status: status || undefined })
      .then((l) => vivo && (setLista(l), setErro('')))
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, [simulacao, status, versao, recarga]);

  return (
    <div className="es-painel">
      <div className="es-titulo">
        <div className="es-filtros">
          {!simulacao && (
            <div className="field">
              <label htmlFor="es-filtro-status">Situação</label>
              <select id="es-filtro-status" value={status} onChange={(e) => setStatus(e.target.value as StatusEscala | '')}>
                <option value="">Todas</option>
                {(Object.keys(ROTULO_STATUS) as StatusEscala[]).map((s) => (
                  <option key={s} value={s}>
                    {ROTULO_STATUS[s]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="es-linha">
          {!simulacao && (
            <button type="button" className="btn-primary" onClick={() => setNova('auto')} title="O sistema escolhe o próximo período e monta a escala sozinho, com o regime e os critérios do cadastro">
              ⚡ Gerar automaticamente
            </button>
          )}
          {!simulacao && (
            <button type="button" className="btn-ghost" onClick={() => { setAviso(''); setImportando(true); }} title="Subir uma escala pronta em Excel">
              📤 Importar planilha
            </button>
          )}
          <button type="button" className={simulacao ? 'btn-primary' : 'btn-ghost'} onClick={() => setNova('manual')}>
            {simulacao ? 'Nova simulação' : 'Nova escala'}
          </button>
        </div>
      </div>

      {!simulacao && lista && <EscalaCapacidade inicio={inicioSugerido(lista)} fim={somarDias(inicioSugerido(lista), 6)} />}

      {erro && <p className="es-erro">{erro}</p>}
      {aviso && <p className="es-dica" role="status">{aviso}</p>}
      {!lista && !erro && <p className="es-dica">Carregando…</p>}
      {lista && lista.length === 0 && <p className="es-dica">{simulacao ? 'Nenhuma simulação ainda. Crie uma para testar cenários sem mexer na escala oficial.' : 'Nenhuma escala ainda. Clique em “Nova escala” para o sistema gerar a primeira.'}</p>}
      {lista && lista.length > 0 && (
        <ul className="es-lista">
          {lista.map((e) => (
            <li key={e.id} className="es-item">
              <div>
                <strong>{e.nome}</strong>
                <small>
                  {fmtDataCompleta(e.dataInicio)} a {fmtDataCompleta(e.dataFim)} · {ROTULO_PERIODO[e.tipo]} · versão {e.versao} · criada por {e.criadoPorNome ?? '—'}
                </small>
              </div>
              <div className="es-linha">
                {e.simulacao ? <span className="es-selo simulacao">Simulação</span> : <span className={`es-selo ${e.status.toLowerCase()}`}>{ROTULO_STATUS[e.status]}</span>}
                {e.publicadaComConflitos && <span className="es-selo grave">com conflitos</span>}
                <button type="button" className="es-mini es-mini-principal" onClick={() => onAbrir(e.id)} title={e.status === 'ARQUIVADA' ? 'Ver a escala' : 'Abrir a escala para ajustar turnos, folgas e dias'}>
                  {e.status === 'ARQUIVADA' ? 'Abrir' : '✏️ Editar'}
                </button>
                <button type="button" className="es-mini" onClick={() => setRenomeando(e)} aria-label={`Renomear ${e.nome}`}>
                  Renomear
                </button>
                <button type="button" className="es-mini es-mini-perigo" onClick={() => setExcluindo(e)} aria-label={`Excluir ${e.nome}`}>
                  🗑️ Excluir
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {renomeando && (
        <ModalRenomear
          escala={renomeando}
          onFechar={() => setRenomeando(null)}
          onSalvo={() => {
            setRenomeando(null);
            setRecarga((n) => n + 1);
          }}
        />
      )}
      {excluindo && (
        <ModalExcluir
          escala={excluindo}
          onFechar={() => setExcluindo(null)}
          onExcluida={() => {
            setExcluindo(null);
            setRecarga((n) => n + 1);
          }}
        />
      )}

      {importando && (
        <EscalaImportar
          onFechar={() => {
            setImportando(false);
            setRecarga((n) => n + 1);
          }}
          onImportada={(ids) => {
            setImportando(false);
            // uma escala: abre direto para conferir; várias: ficam na lista
            if (ids.length === 1) return onAbrir(ids[0]);
            setAviso(`${ids.length} escalas importadas como rascunho. Abra cada uma, confira e publique.`);
            setRecarga((n) => n + 1);
          }}
        />
      )}

      {nova && (
        <ModalNova
          simulacao={simulacao}
          automatico={nova === 'auto'}
          inicioSugerido={inicioSugerido(lista)}
          onFechar={() => setNova(false)}
          onCriada={(id) => {
            setNova(false);
            onAbrir(id);
          }}
        />
      )}
    </div>
  );
}

/** Próximo período: o dia seguinte ao fim da última escala oficial aberta (nunca no passado); sem escala, a próxima segunda. */
export function inicioSugerido(lista: Escala[] | null): string {
  const proximaSegunda = somarDias(segundaDaSemana(hojeISO()), 7);
  const fins = (lista ?? []).filter((e) => !e.simulacao && e.status !== 'ARQUIVADA').map((e) => e.dataFim);
  if (fins.length === 0) return proximaSegunda;
  const depois = somarDias(fins.sort().at(-1)!, 1);
  return depois > hojeISO() ? depois : proximaSegunda;
}

function ModalRenomear({ escala, onFechar, onSalvo }: { escala: Escala; onFechar: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(escala.nome);
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setSalvando(true);
    try {
      await escalaService.renomear(escala.id, nome.trim());
      onSalvo();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Renomear a escala" onFechar={onFechar}>
      <form onSubmit={salvar} className="es-painel">
        <div className="field">
          <label htmlFor="re-nome">Nome da escala</label>
          <input id="re-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required autoFocus />
        </div>
        <p className="es-dica">Só o nome muda: os turnos, folgas e o período ficam como estão. Para mudar horários ou dias, use “Editar”.</p>
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={salvando || nome.trim().length < 2}>
            {salvando ? 'Salvando…' : 'Salvar nome'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ModalExcluir({ escala, onFechar, onExcluida }: { escala: Escala; onFechar: () => void; onExcluida: () => void }) {
  const [erro, setErro] = useState('');
  const [excluindo, setExcluindo] = useState(false);
  const publicada = escala.status === 'PUBLICADA';

  async function excluir() {
    setErro('');
    setExcluindo(true);
    try {
      // uma escala publicada precisa ser arquivada antes: os colaboradores deixam de vê-la
      if (publicada) await escalaService.arquivar(escala.id);
      await escalaService.excluir(escala.id);
      onExcluida();
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
      setExcluindo(false);
    }
  }

  return (
    <Modal titulo="Excluir esta escala?" onFechar={onFechar}>
      <p style={{ margin: 0 }}>
        “{escala.nome}” ({fmtDataCompleta(escala.dataInicio)} a {fmtDataCompleta(escala.dataFim)}) será apagada junto com o histórico dela. Isso não pode ser desfeito.
      </p>
      {publicada && (
        <p className="es-garantia falta" role="alert">
          <strong>Esta escala está publicada.</strong> Os colaboradores já a veem. Para excluir, ela é arquivada primeiro e deixa de aparecer para eles.
        </p>
      )}
      {escala.status === 'APROVADA' && <p className="es-dica">Ela estava aprovada.</p>}
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="es-modal-acoes">
        <button type="button" className="btn-ghost" onClick={onFechar}>
          Cancelar
        </button>
        <button type="button" className="btn-primary" disabled={excluindo} onClick={excluir}>
          {excluindo ? 'Excluindo…' : publicada ? 'Arquivar e excluir' : 'Excluir de vez'}
        </button>
      </div>
    </Modal>
  );
}

function ModalNova({ simulacao, automatico, inicioSugerido: sugerido, onFechar, onCriada }: { simulacao: boolean; automatico: boolean; inicioSugerido: string; onFechar: () => void; onCriada: (id: string) => void }) {
  const [tipo, setTipo] = useState<TipoPeriodo>('SEMANAL');
  const [inicio, setInicio] = useState(automatico ? sugerido : somarDias(segundaDaSemana(hojeISO()), 7));
  const [fimManual, setFimManual] = useState('');
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState(false);
  const [pessoas, setPessoas] = useState<ColaboradorEscala[]>([]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());

  const [modelo, setModelo] = useState<ModeloEscala | ''>('');
  const [config, setConfig] = useState<ConfigEscala | null>(null);

  useEffect(() => {
    escalaService
      .colaboradores()
      .then((l) => {
        const com = l.filter((c) => c.escala);
        setPessoas(com);
        setMarcados(new Set(com.filter((c) => c.escala?.ativo).map((c) => c.usuarioId)));
      })
      .catch(() => undefined);
    escalaService
      .obterConfig()
      .then((c) => {
        setConfig(c);
        // geração automática: já vem no regime escolhido nas configurações
        if (automatico) setModelo(c.modeloPadrao ?? 'SEIS_UM');
      })
      .catch(() => undefined);
  }, [automatico]);

  const fim = tipo === 'PERSONALIZADO' ? fimManual || inicio : fimDoPeriodo(tipo, inicio);

  // quem entra na geração (ativo, status ATIVO e, em simulação, marcado) e o aviso do modelo para cada um
  const avisos = config
    ? pessoas
        .filter((p) => p.escala && p.escala.ativo && p.escala.status === 'ATIVO' && (!simulacao || marcados.has(p.usuarioId)))
        .flatMap((p) => avisosDoModelo({ nome: p.nome, modelo: modelo || p.escala!.modelo, cargaSemanalMin: cargaDoModelo(modelo || p.escala!.modelo, p.escala!.cargaSemanalMin, config.cargaCincoDoisMin), diasTrabalhoSemana: modelo ? null : p.escala!.diasTrabalhoSemana }, config.regras))
    : [];

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    if (simulacao && pessoas.length > 0 && marcados.size === 0) {
      setErro('Marque pelo menos uma pessoa para a simulação.');
      return;
    }
    setGerando(true);
    try {
      const d = await escalaService.gerar({ tipo, dataInicio: inicio, dataFim: fim, nome: nome.trim() || undefined, simulacao, modelo: modelo || undefined, usuarioIds: simulacao && pessoas.length > 0 ? [...marcados] : undefined });
      onCriada(d.escala.id);
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setGerando(false);
    }
  }

  return (
    <Modal titulo={simulacao ? 'Nova simulação' : automatico ? 'Gerar escala automaticamente' : 'Gerar nova escala'} onFechar={onFechar}>
      <form onSubmit={criar} className="es-painel">
        <p className="es-dica">{automatico ? 'Você só decide o período e o regime. As funções, setores, folgas e horários de cada colaborador vêm do cadastro da equipe; quem está de férias, afastado ou com atestado fica de fora. ' : ''}O sistema monta a escala sozinho com a equipe cadastrada, os mínimos por setor e as regras de jornada. Depois você confere, ajusta o que quiser e só então publica.</p>
        <div className="es-campos">
          <div className="field" role="radiogroup" aria-label="Período da escala">
            <label>Período</label>
            <div className="es-dias-sel">
              {(Object.keys(ROTULO_OPCAO) as TipoPeriodo[]).map((t) => (
                <label key={t} className={tipo === t ? 'ativo' : ''}>
                  <input type="radio" name="ne-tipo" checked={tipo === t} onChange={() => setTipo(t)} />
                  {ROTULO_OPCAO[t]}
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="ne-ini">Começa em</label>
            <input id="ne-ini" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} required />
          </div>
          {tipo === 'PERSONALIZADO' && (
            <div className="field">
              <label htmlFor="ne-fim">Termina em</label>
              <input id="ne-fim" type="date" value={fimManual} min={inicio} onChange={(e) => setFimManual(e.target.value)} required />
            </div>
          )}
        </div>
        <p className="es-dica">
          {tipo === 'MENSAL' ? `${nomeDoMes(inicio)}: ` : ''}vai de {fmtDataCompleta(inicio)} a {fmtDataCompleta(fim)} ({diferencaEmDias(inicio, fim)} dias). Máximo de 62 dias.
        </p>
        {tipo === 'MENSAL' && (
          <div className="es-linha">
            {inicio !== primeiroDiaDoMes(inicio) && (
              <button type="button" className="es-mini" onClick={() => setInicio(primeiroDiaDoMes(inicio))}>
                Começar no dia 1º de {nomeDoMes(inicio)}
              </button>
            )}
            <button type="button" className="es-mini" onClick={() => setInicio(primeiroDiaDoMesSeguinte(inicio))}>
              Pular para {nomeDoMes(primeiroDiaDoMesSeguinte(inicio))}
            </button>
          </div>
        )}
        <div className="field">
          <label htmlFor="ne-nome">Nome (opcional)</label>
          <input id="ne-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} placeholder={simulacao ? 'Ex.: Teste com mais um entregador' : 'Ex.: Escala de dezembro'} />
        </div>
        <SeletorModelo id="ne-modelo" rotulo="Modelo de escala" valor={modelo} onChange={setModelo} opcaoVazia={`Como está no cadastro de cada colaborador${config?.modeloPadrao ? ` (padrão da loja: ${ROTULO_MODELO[config.modeloPadrao]})` : ''}`} />
        <AvisosTrabalhistas avisos={avisos} />
        {!simulacao && <EscalaCapacidade inicio={inicio} fim={fim} modelo={modelo} />}
        {simulacao && pessoas.length > 0 && (
          <div className="field">
            <label>Quem entra na simulação</label>
            <div className="es-dias-sel">
              {pessoas.map((p) => (
                <label key={p.usuarioId} className={marcados.has(p.usuarioId) ? 'ativo' : ''}>
                  <input
                    type="checkbox"
                    checked={marcados.has(p.usuarioId)}
                    onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(p.usuarioId)) n.delete(p.usuarioId); else n.add(p.usuarioId); return n; })}
                  />
                  {p.nome}
                </label>
              ))}
            </div>
            <p className="es-dica">Desmarque alguém para ver como a escala fica sem essa pessoa (ex.: férias, desligamento).</p>
          </div>
        )}
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={gerando}>
            {gerando ? 'Gerando…' : automatico ? 'Gerar agora' : 'Gerar escala'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
