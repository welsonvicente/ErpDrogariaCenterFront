import { useEffect, useMemo, useState } from 'react';
import type { ConfigEscala, DetalheEscala, Escala, Faixa, Turno } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtMinutos, hojeISO, minutosDoTurno, rotuloDia } from '../../utils/escalas';
import { escalaEmDestaque } from './EscalaPainel';

const paraMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));

/** Faixa de horas que o desenho cobre: do início ao fim do funcionamento da loja e de qualquer turno do dia. */
export function janelaDoDesenho(faixas: Faixa[], turnos: Turno[]): { ini: number; fim: number } {
  const marcas: number[] = [];
  for (const f of faixas) marcas.push(paraMin(f.inicio), paraMin(f.fim));
  for (const t of turnos) if (t.tipo === 'TRABALHO' && t.inicio && t.fim) marcas.push(paraMin(t.inicio), paraMin(t.fim));
  if (marcas.length === 0) return { ini: 7 * 60, fim: 21 * 60 };
  return { ini: Math.floor(Math.min(...marcas) / 60) * 60, fim: Math.ceil(Math.max(...marcas) / 60) * 60 };
}

interface Props {
  usuarioId: string;
  nome: string;
  config: ConfigEscala | null;
}

/**
 * Desenho do que a pessoa faz em cada dia da escala: uma barra por dia na linha do tempo da loja,
 * com o bloco de trabalho (setor), o intervalo e, nos dias sem trabalho, folga ou ausência.
 */
export function AgendaColaborador({ usuarioId, nome, config }: Props) {
  const [escalas, setEscalas] = useState<Escala[] | null>(null);
  const [escolhida, setEscolhida] = useState('');
  const [detalhe, setDetalhe] = useState<DetalheEscala | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    escalaService
      .listar({ simulacao: false })
      .then((l) => {
        if (!vivo) return;
        const abertas = l.filter((e) => e.status !== 'ARQUIVADA');
        setEscalas(abertas);
        setEscolhida(escalaEmDestaque(abertas, hojeISO())?.id ?? abertas[0]?.id ?? '');
      })
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (!escolhida) {
      setDetalhe(null);
      return;
    }
    let vivo = true;
    setDetalhe(null);
    escalaService
      .detalhe(escolhida)
      .then((d) => vivo && (setDetalhe(d), setErro('')))
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, [escolhida]);

  const meus = useMemo(() => (detalhe ? detalhe.turnos.filter((t) => t.usuarioId === usuarioId).sort((a, b) => a.data.localeCompare(b.data)) : []), [detalhe, usuarioId]);
  const faixasLoja = config?.funcionamento.semana ?? detalhe?.config.funcionamento.semana ?? [];
  const { ini, fim } = janelaDoDesenho(faixasLoja, meus);
  const total = Math.max(fim - ini, 60);
  const pct = (min: number) => `${((min - ini) / total) * 100}%`;
  const largura = (a: number, b: number) => `${((b - a) / total) * 100}%`;
  const horas: number[] = [];
  for (let m = ini; m <= fim; m += 120) horas.push(m);

  if (erro) return <p className="es-erro">{erro}</p>;
  if (!escalas) return <p className="es-dica">Carregando a agenda…</p>;
  if (escalas.length === 0) return <p className="es-dica">Ainda não há escala gerada. Quando houver, o que {nome} faz em cada dia aparece aqui.</p>;

  return (
    <div className="es-agenda">
      <div className="field">
        <label htmlFor="ag-escala">Escala</label>
        <select id="ag-escala" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
          {escalas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nome} ({e.dataInicio.split('-').reverse().slice(0, 2).join('/')}–{e.dataFim.split('-').reverse().slice(0, 2).join('/')}){e.status === 'PUBLICADA' ? ' · publicada' : ' · rascunho'}
            </option>
          ))}
        </select>
      </div>
      {!detalhe && <p className="es-dica">Carregando…</p>}
      {detalhe && meus.length === 0 && <p className="es-dica">{nome} não está nesta escala (não foi escalado nesse período).</p>}
      {detalhe && meus.length > 0 && (
        <>
          <div className="es-agenda-eixo" aria-hidden="true">
            {horas.map((m) => (
              <span key={m} style={{ left: pct(m) }}>
                {String(Math.floor(m / 60)).padStart(2, '0')}h
              </span>
            ))}
          </div>
          <ul className="es-agenda-lista" aria-label={`Agenda de ${nome}`}>
            {meus.map((t) => (
              <li key={t.data} className="es-agenda-dia">
                <span className="es-agenda-rotulo">{rotuloDia(t.data)}</span>
                <span className="es-agenda-barra">
                  {horas.map((m) => (
                    <i key={m} className="es-agenda-grade" style={{ left: pct(m) }} />
                  ))}
                  {t.tipo === 'TRABALHO' && t.inicio && t.fim ? (
                    <>
                      <b className={`es-agenda-trab setor-${(t.setor ?? 'BALCAO').toLowerCase()}`} style={{ left: pct(paraMin(t.inicio)), width: largura(paraMin(t.inicio), paraMin(t.fim)) }} title={`${t.inicio} às ${t.fim}`}>
                        {t.setor ? ROTULO_SETOR_CURTO[t.setor] : 'Trabalho'}
                        {t.funcao === 'SUBSTITUTO' ? ' · cobrindo entregas' : t.funcao === 'REFORCO' ? ' · reforço' : ''}
                      </b>
                      {t.intervaloInicio && t.intervaloFim && (
                        <em className="es-agenda-pausa" style={{ left: pct(paraMin(t.intervaloInicio)), width: largura(paraMin(t.intervaloInicio), paraMin(t.intervaloFim)) }} title={`Intervalo ${t.intervaloInicio}–${t.intervaloFim}`}>
                          ☕
                        </em>
                      )}
                    </>
                  ) : (
                    <b className={`es-agenda-folga ${t.tipo === 'AUSENCIA' ? 'aus' : ''}`}>{t.tipo === 'AUSENCIA' ? 'Ausente' : 'Folga'}</b>
                  )}
                </span>
                <span className="es-agenda-texto">
                  {t.tipo === 'TRABALHO' && t.inicio && t.fim ? (
                    <>
                      {t.inicio}–{t.fim}
                      <small>
                        {t.intervaloInicio && t.intervaloFim ? `intervalo ${t.intervaloInicio}–${t.intervaloFim} · ` : 'sem intervalo · '}
                        {fmtMinutos(minutosDoTurno(t))}
                      </small>
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </li>
            ))}
          </ul>
          <div className="es-legenda">
            <span>
              <i style={{ background: '#628b00' }} /> Trabalho (setor escrito na barra)
            </span>
            <span>
              <i style={{ background: '#fff3c4', border: '1px solid #e0c35a' }} /> ☕ Intervalo
            </span>
            <span>
              <i style={{ background: '#fbc9cc' }} /> Folga
            </span>
          </div>
        </>
      )}
    </div>
  );
}
