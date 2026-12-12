import { useEffect, useState } from 'react';
import type { ConfigEscala, Faixa, MinimosPorSetor, Reforco, RegrasTrabalhistas, Setor } from '../../services/escalaService';
import { DIAS_SEMANA, ROTULO_SETOR, ROTULO_SETOR_CURTO, SETORES, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { SeletorModelo } from './ModeloEscolha';

/** Horas inteiras cobertas por uma lista de faixas ("07:00–21:00" → 7..20). */
export function horasDeFaixas(faixas: Faixa[]): number[] {
  const horas = new Set<number>();
  for (const f of faixas) {
    const ini = Number(f.inicio.slice(0, 2));
    const fimMin = Number(f.fim.slice(0, 2)) * 60 + Number(f.fim.slice(3));
    for (let h = ini; h * 60 < fimMin; h++) horas.add(h);
  }
  return [...horas].sort((a, b) => a - b);
}

const minutosEmHoras = (m: number) => String(Math.round((m / 60) * 100) / 100).replace('.', ',');
const horasEmMinutos = (s: string) => Math.round(Number(s.replace(',', '.')) * 60);

function EditorFaixas({ rotulo, faixas, onChange }: { rotulo: string; faixas: Faixa[]; onChange: (f: Faixa[]) => void }) {
  return (
    <div className="field">
      <label>{rotulo}</label>
      {faixas.map((f, i) => (
        <div key={i} className="es-linha" style={{ marginBottom: 4 }}>
          <input aria-label={`${rotulo} abre ${i + 1}`} type="time" value={f.inicio} onChange={(e) => onChange(faixas.map((x, j) => (j === i ? { ...x, inicio: e.target.value } : x)))} />
          <span>até</span>
          <input aria-label={`${rotulo} fecha ${i + 1}`} type="time" value={f.fim} onChange={(e) => onChange(faixas.map((x, j) => (j === i ? { ...x, fim: e.target.value } : x)))} />
          <button type="button" className="es-mini es-mini-perigo" onClick={() => onChange(faixas.filter((_, j) => j !== i))}>
            Tirar
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="es-mini" onClick={() => onChange([...faixas, { inicio: '08:00', fim: '12:00' }])}>
          + Faixa de horário
        </button>
      </div>
    </div>
  );
}

function GradeMinimos({ titulo, faixas, minimos, onChange }: { titulo: string; faixas: Faixa[]; minimos: MinimosPorSetor; onChange: (m: MinimosPorSetor) => void }) {
  const horas = horasDeFaixas(faixas);
  const aplicarLinha = (s: Setor) => {
    const base = minimos[s][String(horas[0])] ?? 0;
    const novo: Record<string, number> = { ...minimos[s] };
    for (const h of horas) novo[String(h)] = base;
    onChange({ ...minimos, [s]: novo });
  };
  return (
    <div className="es-painel">
      <h3>{titulo}</h3>
      {horas.length === 0 ? (
        <p className="es-dica">Loja fechada neste tipo de dia.</p>
      ) : (
        <div className="es-rolagem">
          <table className="es-minimos">
            <thead>
              <tr>
                <th className="es-cob-setor">Pessoas mínimas</th>
                {horas.map((h) => (
                  <th key={h}>{String(h).padStart(2, '0')}h</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {SETORES.map((s) => (
                <tr key={s}>
                  <th className="es-cob-setor">{ROTULO_SETOR[s]}</th>
                  {horas.map((h) => {
                    const v = minimos[s][String(h)] ?? 0;
                    return (
                      <td key={h}>
                        <input
                          aria-label={`${ROTULO_SETOR_CURTO[s]} às ${h}h`}
                          className={v === 0 ? 'zero' : ''}
                          inputMode="numeric"
                          value={v}
                          onChange={(e) => {
                            const n = Math.max(0, Math.min(30, Number(e.target.value.replace(/\D/g, '')) || 0));
                            onChange({ ...minimos, [s]: { ...minimos[s], [String(h)]: n } });
                          }}
                        />
                      </td>
                    );
                  })}
                  <td>
                    <button type="button" className="es-mini" title="Repete o valor da primeira hora para o dia todo" onClick={() => aplicarLinha(s)}>
                      repetir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Regras do funcionamento da loja, mínimos por setor/hora, reforços de pico e regras de jornada. */
export function EscalaRegras({ onMudou }: { onMudou: () => void }) {
  const [cfg, setCfg] = useState<ConfigEscala | null>(null);
  const [erro, setErro] = useState('');
  const [ok, setOk] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    escalaService
      .obterConfig()
      .then(setCfg)
      .catch((e) => setErro(mensagemDeErroEscala(e)));
  }, []);

  if (!cfg) return erro ? <p className="es-erro">{erro}</p> : <p className="es-dica">Carregando…</p>;

  const regras = cfg.regras;
  const mudarRegra = (k: keyof RegrasTrabalhistas, v: number) => setCfg({ ...cfg, regras: { ...regras, [k]: v } });
  const mudarReforco = (i: number, parte: Partial<Reforco>) => setCfg({ ...cfg, reforcos: cfg.reforcos.map((r, j) => (j === i ? { ...r, ...parte } : r)) });

  async function salvar() {
    if (!cfg) return;
    setErro('');
    setOk('');
    setSalvando(true);
    try {
      setCfg(await escalaService.salvarConfig(cfg));
      setOk('Regras salvas. Elas valem para as próximas gerações e para a conferência das escalas abertas.');
      onMudou();
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="es-painel">
      <p className="es-dica">Tudo aqui é configurável. Mudar as regras não altera escalas já publicadas, mas a aba “Conflitos” de cada escala passa a usar as regras novas.</p>

      <h3>Funcionamento da loja</h3>
      <div className="es-campos">
        <EditorFaixas rotulo="Segunda a sábado" faixas={cfg.funcionamento.semana} onChange={(f) => setCfg({ ...cfg, funcionamento: { ...cfg.funcionamento, semana: f } })} />
        <EditorFaixas rotulo="Domingo" faixas={cfg.funcionamento.domingo} onChange={(f) => setCfg({ ...cfg, funcionamento: { ...cfg.funcionamento, domingo: f } })} />
      </div>

      <label className="es-check">
        <input type="checkbox" checked={cfg.garantirCobertura !== false} onChange={(e) => setCfg({ ...cfg, garantirCobertura: e.target.checked })} />
        <span>
          Garantir ao menos 1 pessoa em Balcão, Entregas e WhatsApp em todo o horário de funcionamento
          <small>Ligado, o gerador nunca aceita um setor vazio com a loja aberta (mesmo que o mínimo abaixo seja 0) e a escala mostra em vermelho onde falta gente.</small>
        </span>
      </label>

      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="rg-rodizio">Rodízio de domingos e feriados: olhar quantos dias para trás?</label>
        <input id="rg-rodizio" type="number" min={14} max={365} step={1} value={cfg.rodizioJanelaDias ?? 90} onChange={(e) => setCfg({ ...cfg, rodizioJanelaDias: Math.max(14, Math.min(365, Number(e.target.value) || 90)) })} />
        <small className="es-dica">Ao gerar, quem trabalhou mais domingos e feriados nesse período recebe a folga dos próximos. Domingo e feriado contam juntos. Padrão: 90 dias.</small>
      </div>

      <GradeMinimos titulo="Mínimo de pessoas por setor — segunda a sábado" faixas={cfg.funcionamento.semana} minimos={cfg.minimos.semana} onChange={(m) => setCfg({ ...cfg, minimos: { ...cfg.minimos, semana: m } })} />
      <GradeMinimos titulo="Mínimo de pessoas por setor — domingo" faixas={cfg.funcionamento.domingo} minimos={cfg.minimos.domingo} onChange={(m) => setCfg({ ...cfg, minimos: { ...cfg.minimos, domingo: m } })} />

      <h3>Reforços de horário de pico</h3>
      <p className="es-dica">Somam gente ao mínimo em certas horas (ex.: entregas entre 18h e 20h, quando o movimento aumenta). Vazio em “dias” = todos os dias.</p>
      {cfg.reforcos.length === 0 && <p className="es-dica">Nenhum reforço configurado.</p>}
      {cfg.reforcos.map((r, i) => (
        <div key={i} className="es-linha" style={{ alignItems: 'flex-end' }}>
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor={`rf-s-${i}`}>Setor</label>
            <select id={`rf-s-${i}`} value={r.setor} onChange={(e) => mudarReforco(i, { setor: e.target.value as Setor })}>
              {SETORES.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_SETOR_CURTO[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field" style={{ margin: 0, width: 80 }}>
            <label htmlFor={`rf-d-${i}`}>De (h)</label>
            <input id={`rf-d-${i}`} type="number" min={0} max={23} value={r.deHora} onChange={(e) => mudarReforco(i, { deHora: Number(e.target.value) })} />
          </div>
          <div className="field" style={{ margin: 0, width: 80 }}>
            <label htmlFor={`rf-a-${i}`}>Até (h)</label>
            <input id={`rf-a-${i}`} type="number" min={1} max={24} value={r.ateHora} onChange={(e) => mudarReforco(i, { ateHora: Number(e.target.value) })} />
          </div>
          <div className="field" style={{ margin: 0, width: 80 }}>
            <label htmlFor={`rf-e-${i}`}>+ pessoas</label>
            <input id={`rf-e-${i}`} type="number" min={1} max={10} value={r.extra} onChange={(e) => mudarReforco(i, { extra: Number(e.target.value) })} />
          </div>
          <div className="es-dias-sel">
            {DIAS_SEMANA.map((d, k) => (
              <label key={d} className={r.dias.includes(k) ? 'ativo' : ''}>
                <input type="checkbox" checked={r.dias.includes(k)} onChange={() => mudarReforco(i, { dias: r.dias.includes(k) ? r.dias.filter((x) => x !== k) : [...r.dias, k].sort() })} />
                {d}
              </label>
            ))}
          </div>
          <button type="button" className="es-mini es-mini-perigo" onClick={() => setCfg({ ...cfg, reforcos: cfg.reforcos.filter((_, j) => j !== i) })}>
            Tirar
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="es-mini" onClick={() => setCfg({ ...cfg, reforcos: [...cfg.reforcos, { setor: 'ENTREGAS', deHora: 18, ateHora: 20, extra: 1, dias: [] }] })}>
          + Reforço
        </button>
      </div>

      <h3>Modelo de escala</h3>
      <p className="es-dica">Modelo usado por padrão ao cadastrar colaboradores e ao gerar uma escala. Se não cumprir as regras de jornada abaixo, o sistema mostra um aviso (não bloqueia).</p>
      <div className="es-campos es-campos-alinhados es-campos-topo">
        <SeletorModelo id="rg-modelo" rotulo="Modelo de escala padrão da loja" valor={cfg.modeloPadrao ?? 'SEIS_UM'} onChange={(m) => m && setCfg({ ...cfg, modeloPadrao: m })} />
        <div className="field">
          <label htmlFor="rg-c52">Carga semanal da escala 5x2 (h)</label>
          <input id="rg-c52" inputMode="decimal" value={minutosEmHoras(cfg.cargaCincoDoisMin ?? 2520)} onChange={(e) => setCfg({ ...cfg, cargaCincoDoisMin: Math.max(20 * 60, Math.min(44 * 60, horasEmMinutos(e.target.value) || 0)) })} />
          <small className="es-dica">Hoje 42h; a meta é chegar a 40h. Vale para todo mundo que estiver no 5x2.</small>
        </div>
      </div>

      <h3>Regras de jornada</h3>
      <div className="es-campos es-campos-alinhados">
        <div className="field">
          <label htmlFor="rg-descanso">Descanso mínimo entre jornadas (h)</label>
          <input id="rg-descanso" inputMode="decimal" value={String(regras.descansoMinimoHoras).replace('.', ',')} onChange={(e) => mudarRegra('descansoMinimoHoras', Number(e.target.value.replace(',', '.')) || 0)} />
        </div>
        <div className="field">
          <label htmlFor="rg-dia">Jornada máxima por dia (h)</label>
          <input id="rg-dia" inputMode="decimal" value={minutosEmHoras(regras.jornadaMaximaDiariaMin)} onChange={(e) => mudarRegra('jornadaMaximaDiariaMin', horasEmMinutos(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label htmlFor="rg-sem">Jornada máxima por semana (h)</label>
          <input id="rg-sem" inputMode="decimal" value={minutosEmHoras(regras.jornadaMaximaSemanalMin)} onChange={(e) => mudarRegra('jornadaMaximaSemanalMin', horasEmMinutos(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label htmlFor="rg-tol">Tolerância sobre a carga contratada (h)</label>
          <input id="rg-tol" inputMode="decimal" value={minutosEmHoras(regras.toleranciaCargaMin)} onChange={(e) => mudarRegra('toleranciaCargaMin', horasEmMinutos(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label htmlFor="rg-long">Jornada que exige intervalo longo (h)</label>
          <input id="rg-long" inputMode="decimal" value={minutosEmHoras(regras.jornadaParaIntervaloLongoMin)} onChange={(e) => mudarRegra('jornadaParaIntervaloLongoMin', horasEmMinutos(e.target.value) || 0)} />
        </div>
        <div className="field">
          <label htmlFor="rg-il">Intervalo longo (min)</label>
          <input id="rg-il" type="number" min={0} max={240} value={regras.intervaloLongoMin} onChange={(e) => mudarRegra('intervaloLongoMin', Number(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="rg-ic">Intervalo curto, acima de 4h (min)</label>
          <input id="rg-ic" type="number" min={0} max={120} value={regras.intervaloCurtoMin} onChange={(e) => mudarRegra('intervaloCurtoMin', Number(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="rg-cons">Máximo de dias seguidos</label>
          <input id="rg-cons" type="number" min={1} max={14} value={regras.maxDiasConsecutivos} onChange={(e) => mudarRegra('maxDiasConsecutivos', Number(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="rg-exc">“Gente sobrando” a partir de + pessoas</label>
          <input id="rg-exc" type="number" min={1} max={10} value={cfg.excessoAcima} onChange={(e) => setCfg({ ...cfg, excessoAcima: Number(e.target.value) })} />
        </div>
      </div>

      <h3>Trocas</h3>
      <label className="es-check">
        <input type="checkbox" checked={cfg.trocas?.exigirAceiteColega ?? true} onChange={(e) => setCfg({ ...cfg, trocas: { exigirAceiteColega: e.target.checked } })} />
        <span>
          Exigir que o colega aceite antes de a troca ir para o gerente
          <small>Desmarcado, o pedido vai direto para aprovação do gerente.</small>
        </span>
      </label>

      {erro && (
        <p className="es-erro" role="alert">
          {erro}
        </p>
      )}
      {ok && <p className="es-ok">{ok}</p>}
      <div>
        <button type="button" className="btn-primary" disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando…' : 'Salvar regras'}
        </button>
      </div>
    </div>
  );
}
