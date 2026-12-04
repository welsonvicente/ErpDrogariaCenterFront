import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BrandLogo } from '../components/BrandLogo';
import { Modal } from '../components/escalas/Modal';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { MinhaEscala, Notificacao, TipoTroca, Troca, Turno } from '../services/escalaService';
import { DIAS_SEMANA, ROTULO_SETOR_CURTO, ROTULO_STATUS_COLABORADOR, ROTULO_STATUS_TROCA, ROTULO_TROCA, escalaService, mensagemDeErroEscala } from '../services/escalaService';
import { categoriaDoTurno, datasDoPeriodo, diaDaSemana, fmtDataCompleta, fmtDiaMes, fmtMinutos, hojeISO, minutosDoTurno, rotuloDia, segundaDaSemana, somarDias } from '../utils/escalas';
import '../escalas.css';

type Visao = 'semana' | 'mes';

/** Janela exibida: a semana (seg–dom) ou as semanas inteiras que cobrem o mês. */
export function janelaDaVisao(visao: Visao, ancora: string): { inicio: string; fim: string } {
  if (visao === 'semana') {
    const ini = segundaDaSemana(ancora);
    return { inicio: ini, fim: somarDias(ini, 6) };
  }
  const primeiro = `${ancora.slice(0, 7)}-01`;
  const [a, m] = ancora.split('-').map(Number);
  const ultimo = `${ancora.slice(0, 7)}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
  return { inicio: segundaDaSemana(primeiro), fim: somarDias(segundaDaSemana(ultimo), 6) };
}

const textoDoTurno = (t: Turno | undefined) => {
  if (!t) return 'Sem escala';
  if (t.tipo === 'FOLGA') return 'Folga';
  if (t.tipo === 'AUSENCIA') return 'Ausência';
  return `${t.inicio} às ${t.fim}`;
};

/** Área do colaborador: próxima escala, calendário, colegas, pedidos de troca/folga/ausência e avisos. */
export function MinhaEscalaPage() {
  useDocumentTitle('Minha escala');
  const { usuario } = useAuth();
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();

  const [visao, setVisao] = useState<Visao>('semana');
  const [ancora, setAncora] = useState(hojeISO());
  const [dados, setDados] = useState<MinhaEscala | null>(null);
  const [pedidos, setPedidos] = useState<Troca[]>([]);
  const [avisos, setAvisos] = useState<{ naoLidas: number; itens: Notificacao[] }>({ naoLidas: 0, itens: [] });
  const [erro, setErro] = useState('');
  const [dia, setDia] = useState<string | null>(null);
  const [pedindo, setPedindo] = useState<{ tipo?: TipoTroca; data?: string } | null>(null);
  const [mostrarAvisos, setMostrarAvisos] = useState(false);
  const [mensagem, setMensagem] = useState('');

  const janela = useMemo(() => janelaDaVisao(visao, ancora), [visao, ancora]);

  useEffect(() => {
    if (!usuario) navigate(`/${orgSlug}/funcionario`);
  }, [usuario, orgSlug, navigate]);

  const carregarEscala = useCallback(async () => {
    try {
      setDados(await escalaService.minha(janela.inicio, janela.fim));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroEscala(e, 'Não foi possível carregar a sua escala.'));
    }
  }, [janela]);
  const carregarResto = useCallback(async () => {
    try {
      const [p, n] = await Promise.all([escalaService.minhasTrocas(), escalaService.notificacoes()]);
      setPedidos(p);
      setAvisos(n);
    } catch {
      /* a escala já mostra o erro principal */
    }
  }, []);

  useEffect(() => {
    void carregarEscala();
  }, [carregarEscala]);
  useEffect(() => {
    void carregarResto();
  }, [carregarResto]);

  if (!usuario) return null;

  const porData = new Map((dados?.turnos ?? []).map((t) => [t.data, t]));
  const hoje = hojeISO();
  const nomeDe = (id: string) => dados?.colegas.pessoas.find((p) => p.usuarioId === id)?.nome ?? 'colega';
  const mudarJanela = (n: number) => setAncora(visao === 'semana' ? somarDias(ancora, 7 * n) : somarDias(`${ancora.slice(0, 7)}-15`, 30 * n));

  async function responder(t: Troca, aceitar: boolean) {
    try {
      await escalaService.responderTroca(t.id, aceitar);
      setMensagem(aceitar ? 'Você aceitou. O pedido seguiu para o gerente.' : 'Você recusou o pedido.');
      await carregarResto();
    } catch (e) {
      setMensagem(mensagemDeErroEscala(e));
    }
  }
  async function cancelar(t: Troca) {
    try {
      await escalaService.cancelarTroca(t.id);
      setMensagem('Pedido cancelado.');
      await carregarResto();
    } catch (e) {
      setMensagem(mensagemDeErroEscala(e));
    }
  }
  async function abrirAvisos() {
    setMostrarAvisos((v) => !v);
    if (avisos.naoLidas > 0) {
      await escalaService.marcarLidas().catch(() => undefined);
      setAvisos((a) => ({ ...a, naoLidas: 0 }));
    }
  }

  const diaSel = dia ? porData.get(dia) : undefined;
  const colegasDoDia = dia ? (dados?.colegas.turnos ?? []).filter((t) => t.data === dia && t.tipo === 'TRABALHO').sort((a, b) => (a.inicio ?? '').localeCompare(b.inicio ?? '')) : [];
  const colegasFolgando = dia ? (dados?.colegas.turnos ?? []).filter((t) => t.data === dia && t.tipo === 'FOLGA') : [];

  return (
    <div className="page">
      <div className="brand-header">
        <BrandLogo />
      </div>
      <div className="me-pagina">
        <div className="me-topo">
          <h1>
            Minha escala · {usuario.nome.split(' ')[0]} {usuario.icone}
          </h1>
          <div className="es-linha">
            <button type="button" className="btn-ghost" onClick={abrirAvisos} aria-expanded={mostrarAvisos}>
              🔔 Avisos{avisos.naoLidas > 0 ? ` (${avisos.naoLidas})` : ''}
            </button>
            <button type="button" className="btn-primary" onClick={() => setPedindo({})}>
              Pedir troca, folga ou ausência
            </button>
            <Link className="btn-ghost" to={`/${orgSlug}/funcionario/lancar`}>
              ← Voltar
            </Link>
          </div>
        </div>

        {mensagem && (
          <p className="es-ok" role="status">
            {mensagem}
          </p>
        )}
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}

        {mostrarAvisos && (
          <div className="me-cards">
            {avisos.itens.length === 0 && <p className="es-dica">Nenhum aviso por enquanto.</p>}
            {avisos.itens.slice(0, 15).map((n) => (
              <div key={n.id} className={`me-notificacao ${n.lida ? '' : 'nova'}`}>
                {n.titulo}
                <small>
                  {n.mensagem ? `${n.mensagem} · ` : ''}
                  {new Date(n.criadoEm).toLocaleString('pt-BR')}
                </small>
              </div>
            ))}
          </div>
        )}

        {dados?.status && dados.status !== 'ATIVO' && (
          <p className="es-aviso-modelo" role="status">
            Seu status na escala: <strong>{ROTULO_STATUS_COLABORADOR[dados.status]}</strong>. Enquanto for assim, você não é escalado.
          </p>
        )}
        {dados?.recado && (
          <div className="es-recado" role="status">
            <strong>📩 Recado do gerente</strong>
            <p style={{ margin: '4px 0 0', whiteSpace: 'pre-wrap' }}>{dados.recado.texto}</p>
            {dados.recado.em && <small>{new Date(dados.recado.em).toLocaleString('pt-BR')}</small>}
          </div>
        )}

        <div className="me-destaques">
          <div className="me-destaque trabalho">
            <small>Próximo trabalho</small>
            {dados?.proximoTrabalho ? (
              <>
                <strong>{dados.proximoTrabalho.data === hoje ? 'Hoje' : rotuloDia(dados.proximoTrabalho.data)}</strong>
                <span>
                  {dados.proximoTrabalho.inicio} às {dados.proximoTrabalho.fim}
                  {dados.proximoTrabalho.setor ? ` · ${ROTULO_SETOR_CURTO[dados.proximoTrabalho.setor]}` : ''}
                </span>
              </>
            ) : (
              <strong>—</strong>
            )}
          </div>
          <div className="me-destaque folga">
            <small>Próxima folga</small>
            {dados?.proximaFolga ? <strong>{dados.proximaFolga.data === hoje ? 'Hoje' : rotuloDia(dados.proximaFolga.data)}</strong> : <strong>—</strong>}
          </div>
        </div>

        <div className="me-nav">
          <button type="button" className={`es-mini ${visao === 'semana' ? 'es-mini-principal' : ''}`} onClick={() => setVisao('semana')}>
            Semana
          </button>
          <button type="button" className={`es-mini ${visao === 'mes' ? 'es-mini-principal' : ''}`} onClick={() => setVisao('mes')}>
            Mês
          </button>
          <button type="button" className="es-mini" onClick={() => mudarJanela(-1)} aria-label="Anterior">
            ←
          </button>
          <button type="button" className="es-mini" onClick={() => setAncora(hojeISO())}>
            Hoje
          </button>
          <button type="button" className="es-mini" onClick={() => mudarJanela(1)} aria-label="Próximo">
            →
          </button>
          <strong style={{ fontSize: 14 }}>{visao === 'semana' ? `${fmtDiaMes(janela.inicio)} a ${fmtDiaMes(janela.fim)}` : new Date(`${ancora.slice(0, 7)}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</strong>
        </div>

        {visao === 'semana' ? (
          <div className="me-semana">
            {datasDoPeriodo(janela.inicio, janela.fim).map((d) => {
              const t = porData.get(d);
              const cat = categoriaDoTurno(t) ?? 'vazio';
              return (
                <button key={d} type="button" className={`me-dia ${cat} ${d === hoje ? 'hoje' : ''}`} onClick={() => setDia(d)}>
                  <span className="me-dia-data">
                    {DIAS_SEMANA[diaDaSemana(d)]}
                    <small>{fmtDiaMes(d)}</small>
                  </span>
                  <span className="me-dia-corpo">
                    <strong>{textoDoTurno(t)}</strong>
                    {t?.tipo === 'TRABALHO' && (
                      <small style={{ color: 'var(--ink-soft)' }}>
                        {t.setor ? ROTULO_SETOR_CURTO[t.setor] : ''}
                        {t.intervaloInicio && t.intervaloFim ? ` · intervalo ${t.intervaloInicio}–${t.intervaloFim}` : ''}
                        {t.funcao === 'SUBSTITUTO' ? ' · substituindo' : t.funcao === 'REFORCO' ? ' · reforço' : ''}
                        {` · ${fmtMinutos(minutosDoTurno(t))}`}
                      </small>
                    )}
                    {t?.observacao && <small style={{ color: 'var(--ink-soft)' }}>{t.observacao}</small>}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="me-mes">
            {DIAS_SEMANA.slice(1)
              .concat(DIAS_SEMANA[0])
              .map((d) => (
                <div key={d} className="me-mes-cab">
                  {d}
                </div>
              ))}
            {datasDoPeriodo(janela.inicio, janela.fim).map((d) => {
              const t = porData.get(d);
              const cat = categoriaDoTurno(t) ?? '';
              return (
                <button key={d} type="button" className={`me-mes-dia ${cat} ${d === hoje ? 'hoje' : ''} ${d.slice(0, 7) !== ancora.slice(0, 7) ? 'fora' : ''}`} onClick={() => setDia(d)}>
                  <b>{d.slice(8)}</b>
                  <span>{t?.tipo === 'TRABALHO' ? `${t.inicio}–${t.fim}` : t?.tipo === 'FOLGA' ? 'Folga' : t?.tipo === 'AUSENCIA' ? 'Ausente' : ''}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="es-legenda">
          <span>
            <i style={{ background: '#dff0cf' }} /> Trabalho
          </span>
          <span>
            <i style={{ background: '#fbc9cc' }} /> Folga
          </span>
          <span>
            <i style={{ background: '#cfe3ff' }} /> Cobrindo / reforço
          </span>
          <span>
            <i style={{ background: '#e6dbff' }} /> Alterado
          </span>
          <span>
            <i style={{ background: '#dcdfe4' }} /> Ausência
          </span>
        </div>

        <h2 style={{ margin: 0, fontSize: 18 }}>Meus pedidos</h2>
        <div className="me-cards">
          {pedidos.length === 0 && <p className="es-dica">Você ainda não fez nenhum pedido.</p>}
          {pedidos.map((t) => {
            const souDestinatario = t.destinatarioId === usuario.id && t.solicitanteId !== usuario.id;
            const pendente = t.status === 'AGUARDANDO_COLEGA' || t.status === 'AGUARDANDO_APROVACAO';
            return (
              <div key={t.id} className={`me-pedido ${souDestinatario && t.status === 'AGUARDANDO_COLEGA' ? 'pendente' : ''}`}>
                <div className="es-linha">
                  <strong>
                    {ROTULO_TROCA[t.tipo]}
                    {souDestinatario ? ` — pedido de ${t.solicitanteNome}` : ''}
                  </strong>
                  <span className="es-selo">{ROTULO_STATUS_TROCA[t.status]}</span>
                </div>
                <span>
                  {t.dataDestino ? `${fmtDataCompleta(t.dataOrigem)} ⇄ ${fmtDataCompleta(t.dataDestino)}` : fmtDataCompleta(t.dataOrigem)}
                  {!souDestinatario && t.destinatarioNome ? ` · com ${t.destinatarioNome}` : ''}
                  {t.inicioDesejado && t.fimDesejado ? ` · ${t.inicioDesejado}–${t.fimDesejado}` : ''}
                </span>
                {t.motivo && <small style={{ color: 'var(--ink-soft)' }}>Motivo: {t.motivo}</small>}
                {t.decisaoMotivo && <small style={{ color: 'var(--ink-soft)' }}>Resposta do gerente: {t.decisaoMotivo}</small>}
                <div className="es-linha">
                  {souDestinatario && t.status === 'AGUARDANDO_COLEGA' && (
                    <>
                      <button type="button" className="es-mini es-mini-principal" onClick={() => responder(t, true)}>
                        Aceitar
                      </button>
                      <button type="button" className="es-mini es-mini-perigo" onClick={() => responder(t, false)}>
                        Recusar
                      </button>
                    </>
                  )}
                  {!souDestinatario && pendente && (
                    <button type="button" className="es-mini es-mini-perigo" onClick={() => cancelar(t)}>
                      Cancelar pedido
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {dia && (
        <Modal titulo={`${rotuloDia(dia)} — ${textoDoTurno(diaSel)}`} onFechar={() => setDia(null)}>
          {diaSel?.tipo === 'TRABALHO' && (
            <p className="es-dica">
              {diaSel.setor ? ROTULO_SETOR_CURTO[diaSel.setor] : ''}
              {diaSel.intervaloInicio && diaSel.intervaloFim ? ` · intervalo ${diaSel.intervaloInicio} às ${diaSel.intervaloFim}` : ''} · {fmtMinutos(minutosDoTurno(diaSel))} de trabalho
              {diaSel.observacao ? ` · ${diaSel.observacao}` : ''}
            </p>
          )}
          <div>
            <strong style={{ fontSize: 13 }}>Quem trabalha nesse dia</strong>
            {colegasDoDia.length === 0 ? (
              <p className="es-dica">Nenhum colega escalado (ou a escala ainda não foi publicada).</p>
            ) : (
              <ul className="es-lista">
                {colegasDoDia.map((c) => (
                  <li key={c.usuarioId} className="es-item" style={{ padding: '6px 10px' }}>
                    <span>{nomeDe(c.usuarioId)}</span>
                    <span>
                      {c.inicio}–{c.fim}
                      {c.setor ? ` · ${ROTULO_SETOR_CURTO[c.setor]}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {colegasFolgando.length > 0 && <p className="es-dica">De folga: {colegasFolgando.map((c) => nomeDe(c.usuarioId)).join(', ')}.</p>}
          </div>
          {dia >= hoje && (
            <div className="es-modal-acoes">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setPedindo({ data: dia, tipo: diaSel?.tipo === 'TRABALHO' ? 'FOLGA' : 'TURNO' });
                  setDia(null);
                }}
              >
                Pedir algo para esse dia
              </button>
              <button type="button" className="btn-primary" onClick={() => setDia(null)}>
                Fechar
              </button>
            </div>
          )}
        </Modal>
      )}

      {pedindo && (
        <ModalPedido
          inicial={pedindo}
          colegas={(dados?.colegas.pessoas ?? []).filter((p) => p.usuarioId !== usuario.id)}
          onFechar={() => setPedindo(null)}
          onEnviado={async () => {
            setPedindo(null);
            setMensagem('Pedido enviado.');
            await carregarResto();
          }}
        />
      )}
    </div>
  );
}

const DICA_TIPO: Record<TipoTroca, string> = {
  HORARIO: 'Quero entrar/sair em outro horário no mesmo dia.',
  TURNO: 'Troco o meu turno do dia com o de um colega (os dois trabalham nesse dia).',
  DIA: 'Troco de dia com um colega: eu trabalho no dia dele e ele no meu.',
  FOLGA: 'Peço folga nesse dia.',
  SUBSTITUICAO: 'Um colega que está de folga cobre o meu dia.',
  AUSENCIA: 'Aviso uma ausência (atestado, falta justificada, férias…) por um ou mais dias.',
};

function ModalPedido({ inicial, colegas, onFechar, onEnviado }: { inicial: { tipo?: TipoTroca; data?: string }; colegas: Array<{ usuarioId: string; nome: string; icone: string }>; onFechar: () => void; onEnviado: () => Promise<void> }) {
  const [tipo, setTipo] = useState<TipoTroca>(inicial.tipo ?? 'FOLGA');
  const [dataOrigem, setDataOrigem] = useState(inicial.data ?? somarDias(hojeISO(), 1));
  const [dataDestino, setDataDestino] = useState('');
  const [destinatarioId, setDestinatarioId] = useState('');
  const [inicioDesejado, setInicioDesejado] = useState('');
  const [fimDesejado, setFimDesejado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const precisaColega = tipo === 'TURNO' || tipo === 'DIA' || tipo === 'SUBSTITUICAO';
  const aceitaColega = precisaColega;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      await escalaService.solicitar({
        tipo,
        dataOrigem,
        destinatarioId: aceitaColega && destinatarioId ? destinatarioId : null,
        dataDestino: tipo === 'DIA' || tipo === 'AUSENCIA' ? dataDestino || null : null,
        inicioDesejado: tipo === 'HORARIO' ? inicioDesejado || null : null,
        fimDesejado: tipo === 'HORARIO' ? fimDesejado || null : null,
        motivo: motivo.trim(),
      });
      await onEnviado();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setEnviando(false);
    }
  }

  return (
    <Modal titulo="Novo pedido" onFechar={onFechar}>
      <form onSubmit={enviar} className="es-painel">
        <div className="field">
          <label htmlFor="pd-tipo">O que você quer pedir?</label>
          <select id="pd-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoTroca)}>
            {(Object.keys(ROTULO_TROCA) as TipoTroca[]).map((t) => (
              <option key={t} value={t}>
                {ROTULO_TROCA[t]}
              </option>
            ))}
          </select>
          <p className="es-dica">{DICA_TIPO[tipo]}</p>
        </div>
        <div className="es-campos">
          <div className="field">
            <label htmlFor="pd-data">{tipo === 'AUSENCIA' ? 'Primeiro dia' : 'Dia'}</label>
            <input id="pd-data" type="date" value={dataOrigem} onChange={(e) => setDataOrigem(e.target.value)} required />
          </div>
          {tipo === 'DIA' && (
            <div className="field">
              <label htmlFor="pd-destino">Dia que você quer trabalhar no lugar</label>
              <input id="pd-destino" type="date" value={dataDestino} onChange={(e) => setDataDestino(e.target.value)} required />
            </div>
          )}
          {tipo === 'AUSENCIA' && (
            <div className="field">
              <label htmlFor="pd-fim">Último dia (se for mais de um)</label>
              <input id="pd-fim" type="date" value={dataDestino} min={dataOrigem} onChange={(e) => setDataDestino(e.target.value)} />
            </div>
          )}
        </div>
        {aceitaColega && (
          <div className="field">
            <label htmlFor="pd-colega">Com qual colega?</label>
            <select id="pd-colega" value={destinatarioId} onChange={(e) => setDestinatarioId(e.target.value)} required>
              <option value="">Escolha…</option>
              {colegas.map((c) => (
                <option key={c.usuarioId} value={c.usuarioId}>
                  {c.icone} {c.nome}
                </option>
              ))}
            </select>
          </div>
        )}
        {tipo === 'HORARIO' && (
          <div className="es-campos">
            <div className="field">
              <label htmlFor="pd-hi">Entrada desejada</label>
              <input id="pd-hi" type="time" value={inicioDesejado} onChange={(e) => setInicioDesejado(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="pd-hf">Saída desejada</label>
              <input id="pd-hf" type="time" value={fimDesejado} onChange={(e) => setFimDesejado(e.target.value)} required />
            </div>
          </div>
        )}
        <div className="field">
          <label htmlFor="pd-motivo">Motivo</label>
          <input id="pd-motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} required minLength={3} />
        </div>
        <p className="es-dica">O sistema confere se o pedido deixa a loja descoberta ou quebra alguma regra. Quem decide é o gerente.</p>
        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="btn-primary" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar pedido'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
