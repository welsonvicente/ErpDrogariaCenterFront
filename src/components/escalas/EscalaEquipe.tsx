import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Ausencia, ColaboradorEscala, ConfigEscala, ModeloEscala, PerfilEscala, Setor, StatusColaborador } from '../../services/escalaService';
import { DIAS_SEMANA, ROTULO_AUSENCIA, ROTULO_MODELO, ROTULO_SETOR_CURTO, ROTULO_STATUS_COLABORADOR, SETORES, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { avisosDoModelo, cargaDoModelo, fmtMinutos, hojeISO } from '../../utils/escalas';
import { AgendaColaborador } from './AgendaColaborador';
import { AusenciasModal } from './AusenciasModal';
import { AvisosTrabalhistas } from './ModeloEscolha';
import { Modal } from './Modal';

export const PERFIL_INICIAL: PerfilEscala = {
  cargo: 'Balconista',
  setorPrincipal: 'BALCAO',
  setoresExtras: [],
  modelo: 'SEIS_UM',
  cargaSemanalMin: 44 * 60,
  diasTrabalhoSemana: null,
  horarioHabitual: null,
  horarioFixo: false,
  intervaloMin: null,
  diasFolga: [],
  podeSubstituirEntrega: false,
  substitutoAtivo: false,
  substitutoImediato: false,
  horarioLivreDomingo: false,
  ativo: true,
  observacoes: null,
  status: 'ATIVO',
  recado: null,
};

/** Equipe da escala: quem entra, em qual cargo/setor/modelo, quantas horas, folgas fixas e se pode cobrir entregas. */
export function EscalaEquipe({ onMudou }: { onMudou: () => void }) {
  const [lista, setLista] = useState<ColaboradorEscala[] | null>(null);
  const [erro, setErro] = useState('');
  const [editando, setEditando] = useState<ColaboradorEscala | null>(null);
  const [config, setConfig] = useState<ConfigEscala | null>(null);
  const [ausencias, setAusencias] = useState<Ausencia[]>([]);
  const [comAusencia, setComAusencia] = useState<ColaboradorEscala | null>(null);

  const carregar = useCallback(async () => {
    try {
      setLista(await escalaService.colaboradores());
      setAusencias(await escalaService.listarAusencias().catch(() => []));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErroEscala(e));
    }
  }, []);
  useEffect(() => {
    void carregar();
    escalaService
      .obterConfig()
      .then(setConfig)
      .catch(() => undefined);
  }, [carregar]);

  if (erro) return <p className="es-erro">{erro}</p>;
  if (!lista) return <p className="es-dica">Carregando a equipe…</p>;

  const naEscala = lista.filter((c) => c.escala?.ativo);
  const fora = lista.filter((c) => !c.escala?.ativo);

  return (
    <div className="es-painel">
      <p className="es-dica">
        A equipe vem do cadastro de funcionários do sistema. Aqui você só diz como cada um entra na escala. Quem estiver “fora da escala” não é escalado. Esta tela não mexe no módulo de Folgas.
      </p>
      <div className="es-rolagem">
        <table className="es-tabela">
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Status</th>
              <th>Cargo / setor</th>
              <th>Funções que desempenha</th>
              <th>Modelo</th>
              <th className="num">Carga</th>
              <th>Folga fixa</th>
              <th>Entregas</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {[...naEscala, ...fora].map((c) => {
              const e = c.escala;
              return (
                <tr key={c.usuarioId} className={e?.ativo ? '' : 'es-inativo'}>
                  <td>
                    <strong>
                      {c.icone} {c.nome}
                    </strong>
                    <small style={{ display: 'block', color: 'var(--ink-soft)' }}>
                      {c.codigo ? `código ${c.codigo} · ` : ''}
                      {c.perfilAcesso}
                    </small>
                  </td>
                  <td>
                    {e ? <span className={`es-status ${e.status}`}>{ROTULO_STATUS_COLABORADOR[e.status]}</span> : '—'}
                    {ausencias
                      .filter((a) => a.usuarioId === c.usuarioId && a.dataFim >= hojeISO())
                      .sort((a, b) => a.dataInicio.localeCompare(b.dataInicio))
                      .slice(0, 2)
                      .map((a) => (
                        <small key={a.id} style={{ display: 'block' }}>
                          🏖️ {ROTULO_AUSENCIA[a.tipo]} {a.dataInicio.slice(8)}/{a.dataInicio.slice(5, 7)}–{a.dataFim.slice(8)}/{a.dataFim.slice(5, 7)}
                        </small>
                      ))}
                  </td>
                  <td>{e ? `${e.cargo} · ${ROTULO_SETOR_CURTO[e.setorPrincipal]}${e.setoresExtras.length ? ` (+${e.setoresExtras.map((s) => ROTULO_SETOR_CURTO[s]).join(', ')})` : ''}` : <span className="es-selo">fora da escala</span>}</td>
                  <td>{e?.observacoes ? <small>{e.observacoes}</small> : '—'}</td>
                  <td>{e ? ROTULO_MODELO[e.modelo] : '—'}</td>
                  <td className="num">{e ? fmtMinutos(e.cargaSemanalMin) : '—'}</td>
                  <td>{e && e.diasFolga.length > 0 ? e.diasFolga.map((d) => DIAS_SEMANA[d]).join(', ') : '—'}</td>
                  <td>{e?.substitutoImediato ? <span className="es-selo aprovada">⭐ substituto imediato</span> : e?.substitutoAtivo ? <span className="es-selo aprovada">substituto ativo</span> : e?.podeSubstituirEntrega ? <span className="es-selo">pode substituir</span> : '—'}</td>
                  <td className="num">
                    {e && (
                      <button type="button" className="es-mini" onClick={() => setComAusencia(c)} title="Registrar férias, atestado ou afastamento por período">
                        🏖️ Férias
                      </button>
                    )}{' '}
                    <button type="button" className="es-mini es-mini-principal" onClick={() => setEditando(c)}>
                      {e ? 'Editar' : 'Incluir na escala'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {lista.length === 0 && <p className="es-dica">Nenhum funcionário cadastrado ainda. Cadastre em “Funcionários” e volte aqui.</p>}

      {comAusencia && (
        <AusenciasModal
          usuarioId={comAusencia.usuarioId}
          nome={comAusencia.nome}
          onFechar={() => setComAusencia(null)}
          onMudou={() => {
            void carregar();
            onMudou();
          }}
        />
      )}

      {editando && (
        <ModalPerfil
          colab={editando}
          config={config}
          onFechar={() => setEditando(null)}
          onSalvo={async () => {
            setEditando(null);
            await carregar();
            onMudou();
          }}
        />
      )}
    </div>
  );
}

function ModalPerfil({ colab, config, onFechar, onSalvo }: { colab: ColaboradorEscala; config: ConfigEscala | null; onFechar: () => void; onSalvo: () => Promise<void> }) {
  const inicial = colab.escala ?? { ...PERFIL_INICIAL, modelo: config?.modeloPadrao ?? PERFIL_INICIAL.modelo };
  const [p, setP] = useState<PerfilEscala>(inicial);
  const [carga, setCarga] = useState(String(inicial.cargaSemanalMin / 60));
  const [hIni, setHIni] = useState(inicial.horarioHabitual?.inicio ?? '');
  const [hFim, setHFim] = useState(inicial.horarioHabitual?.fim ?? '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  const mudar = <K extends keyof PerfilEscala>(k: K, v: PerfilEscala[K]) => setP((x) => ({ ...x, [k]: v }));
  const horasCarga = Number(carga.replace(',', '.'));
  const avisos = config && Number.isFinite(horasCarga) && horasCarga > 0 ? avisosDoModelo({ nome: colab.nome, modelo: p.modelo, cargaSemanalMin: cargaDoModelo(p.modelo, Math.round(horasCarga * 60), config.cargaCincoDoisMin), diasTrabalhoSemana: p.diasTrabalhoSemana }, config.regras) : [];
  const alternar = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    const horas = Number(carga.replace(',', '.'));
    if (!Number.isFinite(horas) || horas < 1) {
      setErro('Informe a carga semanal em horas (ex.: 44).');
      return;
    }
    if (!!hIni !== !!hFim) {
      setErro('Preencha a entrada e a saída do horário habitual (ou deixe as duas vazias).');
      return;
    }
    const perfil: PerfilEscala = { ...p, horarioHabitual: hIni && hFim ? { inicio: hIni, fim: hFim } : null, horarioFixo: p.horarioFixo && !!hIni && !!hFim, cargaSemanalMin: Math.round(horas * 60), setoresExtras: p.setoresExtras.filter((s) => s !== p.setorPrincipal) };
    if (!perfil.podeSubstituirEntrega) perfil.substitutoAtivo = false;
    if (!perfil.substitutoAtivo) perfil.substitutoImediato = false;
    setSalvando(true);
    try {
      await escalaService.salvarColaborador(colab.usuarioId, perfil);
      await onSalvo();
    } catch (e2) {
      setErro(mensagemDeErroEscala(e2));
      setSalvando(false);
    }
  }

  return (
    <Modal titulo={`${colab.icone} ${colab.nome}`} onFechar={onFechar} largo>
      <form onSubmit={salvar} className="es-painel">
        <label className="es-check">
          <input type="checkbox" checked={p.ativo} onChange={(e) => mudar('ativo', e.target.checked)} />
          <span>
            Entra nas escalas
            <small>Desmarque para quem não é escalado (ex.: não trabalha mais na loja).</small>
          </span>
        </label>

        <div className="es-campos">
          <div className="field">
            <label htmlFor="eq-status">Status do colaborador</label>
            <select id="eq-status" value={p.status} onChange={(e) => mudar('status', e.target.value as StatusColaborador)}>
              {(Object.keys(ROTULO_STATUS_COLABORADOR) as StatusColaborador[]).map((s) => (
                <option key={s} value={s}>
                  {ROTULO_STATUS_COLABORADOR[s]}
                </option>
              ))}
            </select>
            {p.status !== 'ATIVO' && <small className="es-dica">Com este status a pessoa não é escalada nas próximas gerações de escala.</small>}
          </div>
        </div>

        <div className="field">
          <label htmlFor="eq-recado">Recado para o colaborador</label>
          <textarea id="eq-recado" className="es-area" value={p.recado ?? ''} onChange={(e) => mudar('recado', e.target.value || null)} maxLength={500} placeholder="Ex.: Sua folga de sábado foi aprovada. / Preciso que você cubra as entregas na quinta." />
          <small className="es-dica">Ao salvar um recado novo, ele chega como notificação e aparece em “Minha escala”.{colab.escala?.recadoEm ? ` Último recado enviado em ${new Date(colab.escala.recadoEm).toLocaleDateString('pt-BR')}.` : ''}</small>
        </div>

        <div className="es-campos">
          <div className="field">
            <label htmlFor="eq-cargo">Cargo</label>
            <input id="eq-cargo" value={p.cargo} onChange={(e) => mudar('cargo', e.target.value)} maxLength={60} required />
          </div>
          <div className="field">
            <label htmlFor="eq-setor">Setor principal</label>
            <select id="eq-setor" value={p.setorPrincipal} onChange={(e) => mudar('setorPrincipal', e.target.value as Setor)}>
              {SETORES.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_SETOR_CURTO[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="eq-modelo">Modelo de escala</label>
            <select
              id="eq-modelo"
              value={p.modelo}
              onChange={(e) => {
                const m = e.target.value as ModeloEscala;
                mudar('modelo', m);
                if (m === 'CINCO_DOIS') setCarga(String((config?.cargaCincoDoisMin ?? 42 * 60) / 60).replace('.', ','));
                if (m === 'ESTAGIO') {
                  // padrão do estágio de nível superior/médio: 6h por dia, 5 dias, 30h por semana
                  setCarga('30');
                  if (p.diasTrabalhoSemana === null) mudar('diasTrabalhoSemana', 5);
                }
              }}
            >
              {(Object.keys(ROTULO_MODELO) as ModeloEscala[]).map((m) => (
                <option key={m} value={m}>
                  {ROTULO_MODELO[m]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="eq-carga">Carga semanal (horas)</label>
            <input id="eq-carga" inputMode="decimal" value={carga} onChange={(e) => setCarga(e.target.value)} required readOnly={p.modelo === 'CINCO_DOIS'} />
            {p.modelo === 'CINCO_DOIS' && <small className="es-dica">No 5x2 a carga vem das Regras da loja.</small>}
          </div>
          {(p.modelo === 'PERSONALIZADO' || p.modelo === 'ESTAGIO') && (
            <div className="field">
              <label htmlFor="eq-dias">Dias de trabalho por semana</label>
              <input id="eq-dias" type="number" min={1} max={7} value={p.diasTrabalhoSemana ?? ''} onChange={(e) => mudar('diasTrabalhoSemana', e.target.value ? Number(e.target.value) : null)} required />
            </div>
          )}
        </div>

        <AvisosTrabalhistas avisos={avisos} />

        <div className="field">
          <label>Também pode atuar em</label>
          <div className="es-dias-sel">
            {SETORES.filter((s) => s !== p.setorPrincipal).map((s) => (
              <label key={s} className={p.setoresExtras.includes(s) ? 'ativo' : ''}>
                <input type="checkbox" checked={p.setoresExtras.includes(s)} onChange={() => mudar('setoresExtras', alternar(p.setoresExtras, s))} />
                {ROTULO_SETOR_CURTO[s]}
              </label>
            ))}
          </div>
        </div>

        <div className="field">
          <label>Dias de folga fixos (opcional)</label>
          <div className="es-dias-sel">
            {DIAS_SEMANA.map((d, i) => (
              <label key={d} className={p.diasFolga.includes(i) ? 'ativo' : ''}>
                <input type="checkbox" checked={p.diasFolga.includes(i)} onChange={() => mudar('diasFolga', alternar(p.diasFolga, i).sort())} />
                {d}
              </label>
            ))}
          </div>
          <p className="es-dica">O gerador respeita esses dias primeiro. Deixe vazio para ele escolher e fazer rodízio.</p>
        </div>

        <div className="es-campos">
          <div className="field">
            <label htmlFor="eq-hi">Horário habitual: entrada</label>
            <input id="eq-hi" type="time" value={hIni} onChange={(e) => setHIni(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="eq-hf">Horário habitual: saída</label>
            <input id="eq-hf" type="time" value={hFim} onChange={(e) => setHFim(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="eq-int">Intervalo (minutos)</label>
            <input id="eq-int" type="number" min={0} max={240} step={5} value={p.intervaloMin ?? ''} onChange={(e) => mudar('intervaloMin', e.target.value === '' ? null : Number(e.target.value))} placeholder="automático" />
          </div>
        </div>
        <label className="es-check">
          <input type="checkbox" checked={p.horarioFixo} onChange={(e) => mudar('horarioFixo', e.target.checked)} />
          <span>
            Horário fixo
            <small>Se marcado, o gerador usa sempre o horário habitual (só ajusta a folga). Se não, ele usa o habitual como preferência.</small>
          </span>
        </label>

        <label className="es-check">
          <input type="checkbox" checked={!!p.horarioLivreDomingo} onChange={(e) => mudar('horarioLivreDomingo', e.target.checked)} />
          <span>
            No domingo ou feriado pode fazer qualquer horário
            <small>Se marcado, o gerador não aplica o horário fixo de domingo/feriado a esta pessoa: ela pode entrar e sair em qualquer horário dentro do funcionamento da loja.</small>
          </span>
        </label>

        {p.setorPrincipal === 'BALCAO' && (
          <>
            <label className="es-check">
              <input type="checkbox" checked={p.podeSubstituirEntrega} onChange={(e) => mudar('podeSubstituirEntrega', e.target.checked)} />
              <span>
                Pode substituir entregador
                <small>Ao fazer entregas, a pessoa sai da contagem do balcão no mesmo horário e nunca faz duas funções ao mesmo tempo.</small>
              </span>
            </label>
            {p.podeSubstituirEntrega && (
              <label className="es-check">
                <input type="checkbox" checked={p.substitutoAtivo} onChange={(e) => mudar('substitutoAtivo', e.target.checked)} />
                <span>
                  Substituto de entrega ativo
                  <small>Ligado = o gerador pode usar essa pessoa nas entregas. Desligue quando não quiser.</small>
                </span>
              </label>
            )}
            {p.podeSubstituirEntrega && p.substitutoAtivo && (
              <label className="es-check">
                <input type="checkbox" checked={!!p.substitutoImediato} onChange={(e) => mudar('substitutoImediato', e.target.checked)} />
                <span>
                  ⭐ Substituto imediato de entregas
                  <small>Assume quando um entregador folga, por isso nunca folga no mesmo dia que os entregadores. Só pode haver um; marcar aqui tira a marca de quem já era.</small>
                </span>
              </label>
            )}
          </>
        )}

        <div className="field">
          <label htmlFor="eq-obs">Funções que consegue desempenhar / observações</label>
          <textarea id="eq-obs" className="es-area" value={p.observacoes ?? ''} onChange={(e) => mudar('observacoes', e.target.value || null)} maxLength={500} placeholder="Ex.: atende balcão e WhatsApp, faz caixa, não dirige moto, só abre a loja." />
        </div>

        {colab.escala && (
          <div className="field">
            <label>O que {colab.nome} faz em cada dia</label>
            <AgendaColaborador usuarioId={colab.usuarioId} nome={colab.nome} config={config} />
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
          <button type="submit" className="btn-primary" disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
