import { useEffect, useState, type FormEvent } from 'react';
import type { ColaboradorEscala, ConfigEscala, Escala, ModeloEscala, StatusEscala, TipoPeriodo } from '../../services/escalaService';
import { ROTULO_MODELO, ROTULO_STATUS, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { avisosDoModelo, cargaDoModelo, fmtDataCompleta, hojeISO, segundaDaSemana, somarDias } from '../../utils/escalas';
import { Modal } from './Modal';
import { AvisosTrabalhistas, SeletorModelo } from './ModeloEscolha';

const ROTULO_PERIODO: Record<TipoPeriodo, string> = { SEMANAL: 'Semanal', QUINZENAL: 'Quinzenal', MENSAL: 'Mensal', PERSONALIZADO: 'Período personalizado' };

/** Fim do período a partir do início e do tipo (semana = 7 dias, quinzena = 14, mês = até o último dia do mês do início + 1 mês). */
export function fimDoPeriodo(tipo: TipoPeriodo, inicio: string): string {
  if (tipo === 'SEMANAL') return somarDias(inicio, 6);
  if (tipo === 'QUINZENAL') return somarDias(inicio, 13);
  if (tipo === 'MENSAL') {
    const [a, m, d] = inicio.split('-').map(Number);
    // mesmo dia do mês seguinte menos 1 dia; se não existir (31/jan), o último dia do mês seguinte
    const prox = new Date(Date.UTC(a, m, 1));
    const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
    prox.setUTCDate(Math.min(d, ultimo));
    return somarDias(prox.toISOString().slice(0, 10), -1);
  }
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

  useEffect(() => {
    let vivo = true;
    escalaService
      .listar({ simulacao, status: status || undefined })
      .then((l) => vivo && (setLista(l), setErro('')))
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, [simulacao, status, versao]);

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
          <button type="button" className={simulacao ? 'btn-primary' : 'btn-ghost'} onClick={() => setNova('manual')}>
            {simulacao ? 'Nova simulação' : 'Nova escala'}
          </button>
        </div>
      </div>

      {erro && <p className="es-erro">{erro}</p>}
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
                <button type="button" className="es-mini es-mini-principal" onClick={() => onAbrir(e.id)}>
                  Abrir
                </button>
              </div>
            </li>
          ))}
        </ul>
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
          <div className="field">
            <label htmlFor="ne-tipo">Período</label>
            <select id="ne-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoPeriodo)}>
              {(Object.keys(ROTULO_PERIODO) as TipoPeriodo[]).map((t) => (
                <option key={t} value={t}>
                  {ROTULO_PERIODO[t]}
                </option>
              ))}
            </select>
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
          Vai de {fmtDataCompleta(inicio)} a {fmtDataCompleta(fim)}. Máximo de 62 dias.
        </p>
        <div className="field">
          <label htmlFor="ne-nome">Nome (opcional)</label>
          <input id="ne-nome" value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} placeholder={simulacao ? 'Ex.: Teste com mais um entregador' : 'Ex.: Escala de dezembro'} />
        </div>
        <SeletorModelo id="ne-modelo" rotulo="Modelo de escala" valor={modelo} onChange={setModelo} opcaoVazia={`Como está no cadastro de cada colaborador${config?.modeloPadrao ? ` (padrão da loja: ${ROTULO_MODELO[config.modeloPadrao]})` : ''}`} />
        <AvisosTrabalhistas avisos={avisos} />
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
