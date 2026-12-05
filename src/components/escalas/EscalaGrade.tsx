import { Fragment, useMemo, useState } from 'react';
import type { Conflito, ResumoColaborador, Setor, Turno } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, SETORES } from '../../services/escalaService';
import { categoriaDoTurno, datasDoPeriodo, diaDaSemana, fmtMinutos, minutos, minutosDoTurno, rotuloDia } from '../../utils/escalas';

type Janela = 'dia' | 'semana' | 'periodo';
type Ordem = 'funcao' | 'entrada' | 'nome';

/** Horário médio de entrada na janela mostrada (minutos); quem não trabalha nela vai para o fim. */
export function entradaMedia(usuarioId: string, datas: string[], porChave: Map<string, Turno>): number {
  const inicios = datas.map((d) => porChave.get(`${usuarioId}|${d}`)).filter((t): t is Turno => !!t && t.tipo === 'TRABALHO' && !!t.inicio).map((t) => minutos(t.inicio!));
  return inicios.length === 0 ? 24 * 60 : inicios.reduce((a, b) => a + b, 0) / inicios.length;
}

interface Props {
  inicio: string;
  fim: string;
  colaboradores: ResumoColaborador[];
  turnos: Turno[];
  conflitos: Conflito[];
  /** Dias em que a loja não abre (data → motivo): a coluna ganha um cadeado. */
  diasFechados?: Map<string, string | null>;
  onClicar: (usuarioId: string, data: string) => void;
}

/**
 * Mapa de presença e folgas: uma linha por pessoa, uma coluna por dia. Verde = trabalhando, vermelho = folga,
 * azul = cobrindo outra função/reforço, roxo = editado à mão ou vindo de troca, cinza = ausência, amarelo = intervalo.
 */
export function EscalaGrade({ inicio, fim, colaboradores, turnos, conflitos, diasFechados, onClicar }: Props) {
  const [janela, setJanela] = useState<Janela>('semana');
  const [deslocamento, setDeslocamento] = useState(0);
  const [setor, setSetor] = useState<Setor | ''>('');
  const [cargo, setCargo] = useState('');
  const [pessoa, setPessoa] = useState('');
  const [periodoDoDia, setPeriodoDoDia] = useState<'' | 'manha' | 'tarde'>('');
  const [ordem, setOrdem] = useState<Ordem>('funcao');

  const todasDatas = useMemo(() => datasDoPeriodo(inicio, fim), [inicio, fim]);
  const tamanho = janela === 'dia' ? 1 : janela === 'semana' ? 7 : todasDatas.length;
  const maxDeslocamento = Math.max(0, todasDatas.length - tamanho);
  const inicioJanela = Math.min(deslocamento, maxDeslocamento);
  const datas = todasDatas.slice(inicioJanela, inicioJanela + tamanho);

  const porChave = useMemo(() => new Map(turnos.map((t) => [`${t.usuarioId}|${t.data}`, t])), [turnos]);
  const problemas = useMemo(() => {
    const mapa = new Map<string, 'ERRO' | 'AVISO'>();
    for (const c of conflitos) {
      if (!c.usuarioId || !c.data || c.gravidade === 'INFO') continue;
      const chave = `${c.usuarioId}|${c.data}`;
      if (mapa.get(chave) !== 'ERRO') mapa.set(chave, c.gravidade);
    }
    return mapa;
  }, [conflitos]);

  const cargos = useMemo(() => [...new Set(colaboradores.map((c) => c.cargo))].sort(), [colaboradores]);
  const filtradas = colaboradores.filter((c) => {
    if (cargo && c.cargo !== cargo) return false;
    if (pessoa && c.usuarioId !== pessoa) return false;
    const dele = datas.map((d) => porChave.get(`${c.usuarioId}|${d}`)).filter((t): t is Turno => !!t);
    if (setor && c.setorPrincipal !== setor && !dele.some((t) => t.setor === setor)) return false;
    if (periodoDoDia && !dele.some((t) => t.tipo === 'TRABALHO' && t.inicio && (periodoDoDia === 'manha' ? minutos(t.inicio) < 11 * 60 : minutos(t.inicio) >= 12 * 60))) return false;
    return true;
  });

  // por padrão: agrupado pela função principal (Balcão, WhatsApp, Entregas) e, dentro de cada grupo, por horário de entrada
  const linhas = [...filtradas].sort((a, b) => {
    const porEntrada = entradaMedia(a.usuarioId, datas, porChave) - entradaMedia(b.usuarioId, datas, porChave);
    const porNome = a.nome.localeCompare(b.nome, 'pt-BR');
    if (ordem === 'nome') return porNome;
    if (ordem === 'entrada') return porEntrada || porNome;
    return SETORES.indexOf(a.setorPrincipal) - SETORES.indexOf(b.setorPrincipal) || porEntrada || porNome;
  });

  const rotuloJanela = datas.length > 0 ? `${rotuloDia(datas[0])}${datas.length > 1 ? ` a ${rotuloDia(datas[datas.length - 1])}` : ''}` : '';

  return (
    <div className="es-painel">
      <div className="es-filtros">
        <div className="field">
          <label htmlFor="es-g-ver">Ver</label>
          <select id="es-g-ver" value={janela} onChange={(e) => (setJanela(e.target.value as Janela), setDeslocamento(0))}>
            <option value="dia">Um dia</option>
            <option value="semana">Semana</option>
            <option value="periodo">Período todo</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="es-g-setor">Setor</label>
          <select id="es-g-setor" value={setor} onChange={(e) => setSetor(e.target.value as Setor | '')}>
            <option value="">Todos</option>
            {SETORES.map((s) => (
              <option key={s} value={s}>
                {ROTULO_SETOR_CURTO[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="es-g-cargo">Cargo</label>
          <select id="es-g-cargo" value={cargo} onChange={(e) => setCargo(e.target.value)}>
            <option value="">Todos</option>
            {cargos.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="es-g-pessoa">Colaborador</label>
          <select id="es-g-pessoa" value={pessoa} onChange={(e) => setPessoa(e.target.value)}>
            <option value="">Todos</option>
            {colaboradores.map((c) => (
              <option key={c.usuarioId} value={c.usuarioId}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="es-g-turno">Turno</label>
          <select id="es-g-turno" value={periodoDoDia} onChange={(e) => setPeriodoDoDia(e.target.value as '' | 'manha' | 'tarde')}>
            <option value="">Todos</option>
            <option value="manha">Manhã</option>
            <option value="tarde">Tarde</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="es-g-ordem">Ordenar por</label>
          <select id="es-g-ordem" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
            <option value="funcao">Função e horário de entrada</option>
            <option value="entrada">Horário de entrada</option>
            <option value="nome">Nome</option>
          </select>
        </div>
        {janela !== 'periodo' && (
          <div className="es-linha es-direita">
            <button type="button" className="es-mini" disabled={inicioJanela === 0} onClick={() => setDeslocamento(Math.max(0, inicioJanela - tamanho))}>
              ← Anterior
            </button>
            <strong style={{ fontSize: 13 }}>{rotuloJanela}</strong>
            <button type="button" className="es-mini" disabled={inicioJanela >= maxDeslocamento} onClick={() => setDeslocamento(Math.min(maxDeslocamento, inicioJanela + tamanho))}>
              Próximo →
            </button>
          </div>
        )}
      </div>

      <div className="es-rolagem es-imprimir">
        <table className="es-grade">
          <thead>
            <tr>
              <th className="es-col-nome">Colaborador</th>
              {datas.map((d) => (
                <th key={d} className={`${diaDaSemana(d) === 0 ? 'dom' : ''} ${diasFechados?.has(d) ? 'fechado' : ''}`} title={diasFechados?.has(d) ? `Loja fechada${diasFechados.get(d) ? `: ${diasFechados.get(d)}` : ''}` : undefined}>
                  {diasFechados?.has(d) ? '🔒 ' : ''}
                  {rotuloDia(d)}
                </th>
              ))}
              <th>Horas</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr>
                <td className="es-col-nome" colSpan={datas.length + 2}>
                  Ninguém com esses filtros.
                </td>
              </tr>
            )}
            {linhas.map((c, i) => {
              const novoGrupo = ordem === 'funcao' && (i === 0 || linhas[i - 1].setorPrincipal !== c.setorPrincipal);
              const funcoes = c.funcoes && c.funcoes.length > 0 ? c.funcoes : [c.setorPrincipal];
              const total = datas.reduce((acc, d) => acc + minutosDoTurno(porChave.get(`${c.usuarioId}|${d}`) ?? { tipo: 'FOLGA', inicio: null, fim: null, intervaloInicio: null, intervaloFim: null }), 0);
              return (
                <Fragment key={c.usuarioId}>
                  {novoGrupo && (
                    <tr className="es-grupo">
                      <th colSpan={datas.length + 2} scope="colgroup" className={`setor-${c.setorPrincipal.toLowerCase()}`}>
                        {ROTULO_SETOR_CURTO[c.setorPrincipal]}
                      </th>
                    </tr>
                  )}
                <tr className={c.ativo ? '' : 'es-inativo'}>
                  <td className="es-col-nome">
                    <strong>
                      {c.icone} {c.nome}
                    </strong>
                    <small>{c.cargo}</small>
                    <span className="es-funcoes-chips" title="Funções que a pessoa pode exercer">
                      {funcoes.map((s) => (
                        <i key={s} className={`es-chip setor-${s.toLowerCase()}`}>
                          {ROTULO_SETOR_CURTO[s]}
                        </i>
                      ))}
                    </span>
                    {c.substitutoImediato && <small className="es-imediato">⭐ Substituto imediato de entregas</small>}
                  </td>
                  {datas.map((d) => (
                    <td key={d}>
                      <Celula turno={porChave.get(`${c.usuarioId}|${d}`)} problema={problemas.get(`${c.usuarioId}|${d}`)} onClick={() => onClicar(c.usuarioId, d)} />
                    </td>
                  ))}
                  <td className="es-col-total">{fmtMinutos(total)}</td>
                </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="es-legenda-grupos">
        <div className="es-legenda" aria-label="Cores do mapa">
          <b>Cores</b>
          <span>
            <i style={{ background: '#dff0cf' }} /> Trabalhando
          </span>
          <span>
            <i style={{ background: '#fbc9cc' }} /> Folga
          </span>
          <span>
            <i style={{ background: '#ffe58a' }} /> Intervalo
          </span>
          <span>
            <i style={{ background: '#cfe3ff' }} /> Cobrindo outra função
          </span>
          <span>
            <i style={{ background: '#e6dbff' }} /> Troca ou edição manual
          </span>
          <span>
            <i style={{ background: '#dcdfe4' }} /> Ausência
          </span>
        </div>
        <div className="es-legenda" aria-label="Setor do dia">
          <b>Setor do dia</b>
          <span className="es-chip setor-balcao">Balcão</span>
          <span className="es-chip setor-whatsapp">WhatsApp</span>
          <span className="es-chip setor-entregas">Entregas</span>
        </div>
        <div className="es-legenda" aria-label="Marcas">
          <b>Marcas</b>
          <span>⚠ conflito neste dia</span>
          <span>🔒 loja fechada</span>
        </div>
        <p className="es-dica">Clique em um dia para ver os detalhes e alterar.</p>
      </div>
    </div>
  );
}

function Celula({ turno, problema, onClick }: { turno: Turno | undefined; problema: 'ERRO' | 'AVISO' | undefined; onClick: () => void }) {
  const cat = categoriaDoTurno(turno);
  const classe = cat ? `es-dia-${cat}` : 'es-dia-vazio';
  const aviso = problema ? (
    <span className="es-aviso-celula" title={problema === 'ERRO' ? 'Conflito grave neste dia' : 'Atenção neste dia'}>
      {' '}
      ⚠
    </span>
  ) : null;
  return (
    <button type="button" className={`es-celula ${classe}`} onClick={onClick}>
      {!turno && '—'}
      {turno?.tipo === 'FOLGA' && (
        <b>
          Folga{aviso}
        </b>
      )}
      {turno?.tipo === 'AUSENCIA' && (
        <b>
          Ausente{aviso}
        </b>
      )}
      {turno?.tipo === 'TRABALHO' && (
        <>
          <b>
            {turno.inicio}–{turno.fim}
            {aviso}
          </b>
          <small className={`es-cel-setor ${turno.setor ? `setor-${turno.setor.toLowerCase()}` : ''}`}>
            {turno.setor ? ROTULO_SETOR_CURTO[turno.setor] : ''}
            {turno.funcao === 'SUBSTITUTO' ? ' · subst.' : turno.funcao === 'REFORCO' ? ' · reforço' : ''}
          </small>
          {turno.intervaloInicio && turno.intervaloFim && (
            <span className="es-pausa">
              ☕ {turno.intervaloInicio}–{turno.intervaloFim}
            </span>
          )}
        </>
      )}
    </button>
  );
}
