import { useMemo, useRef, useState } from 'react';
import type { CoberturaDia, ResumoColaborador, Setor, Turno, TurnoEntrada } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, SETORES, mensagemDeErroEscala } from '../../services/escalaService';
import { classeDaHora, fmtMinutos, minutos, rotuloDia } from '../../utils/escalas';
import { ROTULO_STATUS_COBERTURA } from '../../utils/escalas';

/** Um turno em minutos desde 00:00: entrada, saída e (se houver) a pausa. */
export interface JanelaTurno {
  ini: number;
  fim: number;
  pi: number | null;
  pf: number | null;
}
export type Alca = 'inicio' | 'pausaIni' | 'pausaFim' | 'fim' | 'mover' | 'pausa';

const PASSO = 5; // o gerente ajusta de 5 em 5 minutos
const MINIMO_BLOCO = 15;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const snap = (v: number) => Math.round(v / PASSO) * PASSO;
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function janelaDoTurno(t: Turno): JanelaTurno | null {
  if (t.tipo !== 'TRABALHO' || !t.inicio || !t.fim) return null;
  const temPausa = !!t.intervaloInicio && !!t.intervaloFim;
  return { ini: minutos(t.inicio), fim: minutos(t.fim), pi: temPausa ? minutos(t.intervaloInicio!) : null, pf: temPausa ? minutos(t.intervaloFim!) : null };
}

export const liquidoDaJanela = (j: JanelaTurno) => j.fim - j.ini - (j.pi !== null && j.pf !== null ? j.pf - j.pi : 0);

/** Aplica o arrasto `delta` (em minutos) à alça escolhida, sem deixar os blocos se cruzarem nem sair do dia. */
export function ajustarJanela(base: JanelaTurno, alca: Alca, delta: number): JanelaTurno {
  let { ini, fim, pi, pf } = base;
  const comPausa = pi !== null && pf !== null;
  if (alca === 'mover') {
    const d = clamp(snap(delta), -ini, 1440 - fim);
    return { ini: ini + d, fim: fim + d, pi: pi === null ? null : pi + d, pf: pf === null ? null : pf + d };
  }
  if (alca === 'pausa' && comPausa) {
    // o intervalo inteiro anda e mantém a duração: pode ficar em qualquer ponto entre a entrada e a saída
    const dur = pf! - pi!;
    const novoIni = clamp(snap(pi! + delta), ini + MINIMO_BLOCO, fim - MINIMO_BLOCO - dur);
    return { ini, fim, pi: novoIni, pf: novoIni + dur };
  }
  if (alca === 'inicio') ini = clamp(snap(base.ini + delta), 0, (comPausa ? pi! : fim) - MINIMO_BLOCO);
  else if (alca === 'fim') fim = clamp(snap(base.fim + delta), (comPausa ? pf! : ini) + MINIMO_BLOCO, 1440);
  else if (alca === 'pausaIni' && comPausa) pi = clamp(snap(base.pi! + delta), ini + MINIMO_BLOCO, pf! - MINIMO_BLOCO);
  else if (alca === 'pausaFim' && comPausa) pf = clamp(snap(base.pf! + delta), pi! + MINIMO_BLOCO, fim - MINIMO_BLOCO);
  return { ini, fim, pi, pf };
}

const igual = (a: JanelaTurno, b: JanelaTurno) => a.ini === b.ini && a.fim === b.fim && a.pi === b.pi && a.pf === b.pf;

interface Props {
  dia: CoberturaDia;
  colaboradores: ResumoColaborador[];
  turnos: Turno[];
  /** Loja fechada neste dia (motivo opcional). */
  fechado?: { motivo: string | null } | null;
  somenteLeitura: boolean;
  /** Grava o novo horário (o servidor confere as regras e devolve a escala toda atualizada). */
  onSalvar: (t: TurnoEntrada) => Promise<void>;
  /** Clique simples: abre o dia da pessoa para mudar setor, folga, observação… */
  onAbrir: (usuarioId: string, data: string) => void;
}

interface Arrasto {
  usuarioId: string;
  alca: Alca;
  base: JanelaTurno;
  atual: JanelaTurno;
  x0: number;
  minPorPx: number;
  mexeu: boolean;
}

/**
 * Linha do tempo do dia: uma barra por pessoa no horário em que trabalha, com o almoço como vão, e embaixo a cobertura
 * de cada hora no mesmo eixo. Arraste as pontas para mudar entrada, saída e intervalo, ou o meio para deslocar o turno todo.
 */
export function EscalaLinhaDoTempo({ dia, colaboradores, turnos, fechado, somenteLeitura, onSalvar, onAbrir }: Props) {
  const eixoRef = useRef<HTMLDivElement>(null);
  const [arrasto, setArrasto] = useState<Arrasto | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const arrastoRef = useRef<Arrasto | null>(null);

  const doDia = useMemo(() => new Map(turnos.filter((t) => t.data === dia.data).map((t) => [t.usuarioId, t])), [turnos, dia.data]);

  // eixo: do primeiro ao último horário aberto (e o que os turnos precisarem)
  const { inicioEixo, fimEixo, horasFechadas } = useMemo(() => {
    const abertas = new Set<number>();
    for (const s of SETORES) for (const h of dia.porSetor[s]) if (h.status !== 'FECHADO') abertas.add(h.hora);
    let menor = abertas.size ? Math.min(...abertas) * 60 : 8 * 60;
    let maior = abertas.size ? (Math.max(...abertas) + 1) * 60 : 20 * 60;
    for (const t of doDia.values()) {
      const j = janelaDoTurno(t);
      if (j) {
        menor = Math.min(menor, j.ini);
        maior = Math.max(maior, j.fim);
      }
    }
    const ini = Math.floor(menor / 60) * 60;
    const fim = Math.ceil(maior / 60) * 60;
    const fechadas: number[] = [];
    for (let h = ini / 60; h < fim / 60; h++) if (!abertas.has(h)) fechadas.push(h);
    return { inicioEixo: ini, fimEixo: fim, horasFechadas: fechadas };
  }, [dia, doDia]);
  const span = fimEixo - inicioEixo;
  const nHoras = span / 60;
  const pct = (m: number) => `${((m - inicioEixo) / span) * 100}%`;
  const larg = (de: number, ate: number) => `${((ate - de) / span) * 100}%`;
  const horasDoEixo = Array.from({ length: nHoras }, (_, i) => inicioEixo / 60 + i);

  // grupos por setor em que a pessoa está no dia (quem folga fica no setor principal)
  const grupos = useMemo(() => {
    const por = new Map<Setor, Array<{ pessoa: ResumoColaborador; turno: Turno }>>();
    for (const pessoa of colaboradores) {
      const turno = doDia.get(pessoa.usuarioId);
      if (!turno) continue;
      const setor: Setor = turno.tipo === 'TRABALHO' && turno.setor ? turno.setor : pessoa.setorPrincipal;
      por.set(setor, [...(por.get(setor) ?? []), { pessoa, turno }]);
    }
    for (const lista of por.values()) {
      lista.sort((a, b) => {
        const ja = janelaDoTurno(a.turno);
        const jb = janelaDoTurno(b.turno);
        if (!!ja !== !!jb) return ja ? -1 : 1;
        return (ja?.ini ?? 0) - (jb?.ini ?? 0) || a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR');
      });
    }
    return SETORES.filter((s) => por.has(s)).map((s) => ({ setor: s, itens: por.get(s)! }));
  }, [colaboradores, doDia]);

  function comecar(e: React.PointerEvent, usuarioId: string, alca: Alca, turno: Turno) {
    const base = janelaDoTurno(turno);
    const largura = eixoRef.current?.getBoundingClientRect().width ?? 0;
    if (!base || !largura) return;
    e.preventDefault();
    e.stopPropagation();
    setErro('');
    const inicial: Arrasto = { usuarioId, alca, base, atual: base, x0: e.clientX, minPorPx: span / largura, mexeu: false };
    arrastoRef.current = inicial;
    setArrasto(inicial);

    const mover = (ev: PointerEvent) => {
      const a = arrastoRef.current;
      if (!a) return;
      const dx = ev.clientX - a.x0;
      const novo: Arrasto = { ...a, atual: ajustarJanela(a.base, a.alca, dx * a.minPorPx), mexeu: a.mexeu || Math.abs(dx) > 3 };
      arrastoRef.current = novo;
      setArrasto(novo);
    };
    const soltar = async () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      window.removeEventListener('pointercancel', soltar);
      const a = arrastoRef.current;
      arrastoRef.current = null;
      if (!a) return;
      if (!a.mexeu) {
        setArrasto(null);
        onAbrir(a.usuarioId, dia.data);
        return;
      }
      // depois de arrastar, o navegador ainda dispara um "clique" ao soltar: ele não pode abrir os dados da pessoa
      const engolirClique = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener('click', engolirClique, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', engolirClique, { capture: true }), 400);
      if (igual(a.base, a.atual)) {
        setArrasto(null);
        return;
      }
      setSalvando(true);
      try {
        await onSalvar({
          usuarioId: a.usuarioId,
          data: dia.data,
          tipo: 'TRABALHO',
          inicio: hhmm(a.atual.ini),
          fim: hhmm(a.atual.fim),
          intervaloInicio: a.atual.pi === null ? null : hhmm(a.atual.pi),
          intervaloFim: a.atual.pf === null ? null : hhmm(a.atual.pf),
          setor: turno.setor,
          funcao: turno.funcao,
          cobrindoUsuarioId: turno.cobrindoUsuarioId,
          observacao: turno.observacao,
          motivo: 'Ajuste na linha do tempo da cobertura por hora',
        });
      } catch (err) {
        setErro(mensagemDeErroEscala(err, 'Não foi possível salvar o novo horário.'));
      } finally {
        setArrasto(null);
        setSalvando(false);
      }
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    window.addEventListener('pointercancel', soltar);
  }

  if (fechado) return <p className="es-dica">🔒 Loja fechada em {rotuloDia(dia.data)}{fechado.motivo ? `: ${fechado.motivo}` : ''}.</p>;
  if (grupos.length === 0) return <p className="es-dica">Ninguém escalado em {rotuloDia(dia.data)}.</p>;

  const podeArrastar = !somenteLeitura && !salvando;
  const fundo = { ['--horas' as string]: nHoras } as React.CSSProperties;

  return (
    <div className="es-gt" aria-busy={salvando}>
      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      <div className="es-gt-dica">
        {somenteLeitura ? 'Escala arquivada: só leitura.' : 'Arraste as pontas das barras para mudar entrada, saída e intervalo; arraste o meio para deslocar o turno. Clique para abrir o dia da pessoa.'}
        {salvando && <strong> Salvando…</strong>}
      </div>

      <div className="es-rolagem">
        <div className="es-gt-quadro">
          {/* eixo das horas */}
          <div className="es-gt-linha es-gt-cab">
            <div className="es-gt-nome">{rotuloDia(dia.data)}</div>
            <div className="es-gt-eixo" ref={eixoRef} style={fundo}>
              {horasDoEixo.map((h) => (
                <span key={h} style={{ left: pct(h * 60) }}>
                  {String(h).padStart(2, '0')}h
                </span>
              ))}
            </div>
            <div className="es-gt-horas">Horas</div>
          </div>

          {grupos.map(({ setor, itens }) => (
            <div key={setor} className="es-gt-grupo">
              <div className="es-gt-titulo">
                <i className={`es-gt-cor ${setor.toLowerCase()}`} /> {ROTULO_SETOR_CURTO[setor]} <small>{itens.filter((i) => i.turno.tipo === 'TRABALHO').length} de {itens.length} trabalham</small>
              </div>
              {itens.map(({ pessoa, turno }) => {
                const base = janelaDoTurno(turno);
                const emArrasto = arrasto?.usuarioId === pessoa.usuarioId ? arrasto : null;
                const j = emArrasto?.atual ?? base;
                return (
                  <div key={pessoa.usuarioId} className={`es-gt-linha ${emArrasto ? 'arrastando' : ''}`}>
                    <button type="button" className="es-gt-nome es-gt-nome-btn" onClick={() => onAbrir(pessoa.usuarioId, dia.data)} title="Abrir o dia desta pessoa">
                      <span className="es-gt-pessoa">{pessoa.nome}</span>
                      {pessoa.modelo && <span className="es-gt-modelo">{pessoa.modelo === 'CINCO_DOIS' ? '5x2' : pessoa.modelo === 'SEIS_UM' ? '6x1' : pessoa.modelo === 'DOZE_TRINTA_SEIS' ? '12x36' : 'pers.'}</span>}
                    </button>
                    <div className="es-gt-trilha" style={fundo}>
                      {horasFechadas.map((h) => (
                        <span key={h} className="es-gt-fechado" style={{ left: pct(h * 60), width: larg(h * 60, h * 60 + 60) }} />
                      ))}
                      {j ? (
                        <Barra janela={j} setor={turno.setor ?? setor} pct={pct} larg={larg} podeArrastar={podeArrastar} leitura={somenteLeitura} onAlca={(e, alca) => comecar(e, pessoa.usuarioId, alca, turno)} onAbrir={() => onAbrir(pessoa.usuarioId, dia.data)} reforco={turno.reforco} cobrindo={!!turno.cobrindoUsuarioId} />
                      ) : (
                        <button type="button" className={`es-gt-folga ${turno.tipo === 'AUSENCIA' ? 'ausencia' : ''}`} onClick={() => onAbrir(pessoa.usuarioId, dia.data)}>
                          {turno.tipo === 'AUSENCIA' ? 'Ausente' : 'Folga'}
                        </button>
                      )}
                    </div>
                    <div className="es-gt-horas">{j ? fmtMinutos(liquidoDaJanela(j)) : '—'}</div>
                  </div>
                );
              })}
            </div>
          ))}

          {/* cobertura de cada hora, no mesmo eixo das barras */}
          <div className="es-gt-grupo es-gt-cobertura">
            <div className="es-gt-titulo">Cobertura por hora <small>presentes / mínimo — atualiza ao soltar a barra</small></div>
            {SETORES.map((s) => (
              <div key={s} className="es-gt-linha">
                <div className="es-gt-nome">{ROTULO_SETOR_CURTO[s]}</div>
                <div className="es-gt-trilha es-gt-trilha-cob" style={fundo}>
                  {horasDoEixo.map((h) => {
                    const c = dia.porSetor[s][h];
                    if (!c) return null;
                    return (
                      <span key={h} className={`es-gt-cel ${classeDaHora(c)}`} style={{ left: pct(h * 60), width: larg(h * 60, h * 60 + 60) }} title={`${ROTULO_SETOR_CURTO[s]} às ${String(h).padStart(2, '0')}h: ${c.presentes} presente(s), mínimo ${c.minimo} — ${ROTULO_STATUS_COBERTURA[c.status]}`}>
                        {c.status === 'FECHADO' ? '' : `${c.presentes}/${c.minimo}`}
                      </span>
                    );
                  })}
                </div>
                <div className="es-gt-horas" />
              </div>
            ))}
            <div className="es-gt-linha">
              <div className="es-gt-nome">
                <strong>Total de gente</strong>
              </div>
              <div className="es-gt-trilha es-gt-trilha-cob" style={fundo}>
                {horasDoEixo.map((h) => {
                  const abertas = SETORES.map((s) => dia.porSetor[s][h]).filter((c) => c && c.status !== 'FECHADO');
                  if (abertas.length === 0) return null;
                  const total = abertas.reduce((acc, c) => acc + c.presentes, 0);
                  const minimo = abertas.reduce((acc, c) => acc + c.minimo, 0);
                  return (
                    <span key={h} className={`es-gt-cel es-gt-total ${total < minimo ? 'es-cob-falta' : total > minimo + 1 ? 'es-cob-excesso' : 'es-cob-adequada'}`} style={{ left: pct(h * 60), width: larg(h * 60, h * 60 + 60) }} title={`${total} pessoa(s) presentes; mínimo somado ${minimo}`}>
                      {total}
                    </span>
                  );
                })}
              </div>
              <div className="es-gt-horas" />
            </div>
          </div>
        </div>
      </div>

      <div className="es-legenda">
        {(['FALTA', 'MINIMO', 'ADEQUADA', 'REFORCO', 'EXCESSO'] as const).map((s) => (
          <span key={s}>
            <i className={`es-cob-${s.toLowerCase()}`} /> {ROTULO_STATUS_COBERTURA[s]}
          </span>
        ))}
        <span>
          <i className="es-gt-cor balcao" /> Balcão <i className="es-gt-cor whatsapp" /> WhatsApp <i className="es-gt-cor entregas" /> Entregas
        </span>
      </div>
    </div>
  );
}

function Barra({ janela: j, setor, pct, larg, podeArrastar, leitura, onAlca, onAbrir, reforco, cobrindo }: { leitura: boolean; onAbrir: () => void; janela: JanelaTurno; setor: Setor; pct: (m: number) => string; larg: (a: number, b: number) => string; podeArrastar: boolean; onAlca: (e: React.PointerEvent, alca: Alca) => void; reforco: boolean; cobrindo: boolean }) {
  const blocos: Array<{ de: number; ate: number; esq: Alca; dir: Alca }> =
    j.pi !== null && j.pf !== null
      ? [
          { de: j.ini, ate: j.pi, esq: 'inicio', dir: 'pausaIni' },
          { de: j.pf, ate: j.fim, esq: 'pausaFim', dir: 'fim' },
        ]
      : [{ de: j.ini, ate: j.fim, esq: 'inicio', dir: 'fim' }];
  return (
    <>
      {j.pi !== null && j.pf !== null && (
        <span className={`es-gt-vao ${podeArrastar ? 'movel' : ''}`} style={{ left: pct(j.pi), width: larg(j.pi, j.pf) }} title={`Intervalo ${hhmm(j.pi)}–${hhmm(j.pf)}${podeArrastar ? ' — arraste para mudar o horário do intervalo' : ''}`} onPointerDown={podeArrastar ? (e) => onAlca(e, 'pausa') : undefined} onClick={leitura ? onAbrir : undefined}>
          <span className="es-gt-vao-rot">{fmtMinutos(j.pf - j.pi)}</span>
        </span>
      )}
      {blocos.map((b, i) => (
        <span key={i} className={`es-gt-bloco ${setor.toLowerCase()} ${podeArrastar ? 'movel' : ''} ${reforco ? 'reforco' : ''} ${cobrindo ? 'cobrindo' : ''}`} style={{ left: pct(b.de), width: larg(b.de, b.ate) }} onPointerDown={podeArrastar ? (e) => onAlca(e, 'mover') : undefined} onClick={leitura ? onAbrir : undefined} title={`${hhmm(b.de)}–${hhmm(b.ate)}`}>
          <span className="es-gt-rotulo">
            {hhmm(b.de)}-{hhmm(b.ate)}
          </span>
          {podeArrastar && (
            <>
              <span className="es-gt-alca esq" onPointerDown={(e) => onAlca(e, b.esq)} aria-label="Ajustar o início deste bloco" />
              <span className="es-gt-alca dir" onPointerDown={(e) => onAlca(e, b.dir)} aria-label="Ajustar o fim deste bloco" />
            </>
          )}
        </span>
      ))}
    </>
  );
}
