import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { ColaboradorEscala, Escala } from '../../services/escalaService';
import { ROTULO_SETOR_CURTO, ROTULO_STATUS, escalaService, mensagemDeErroEscala } from '../../services/escalaService';
import { fmtDataCompleta } from '../../utils/escalas';
import { deduzirCadastro, lerPlanilhaDeEscala, paraLembrar, sugerirPessoas, type PeriodoImportado, type PlanilhaLida } from '../../utils/importarEscala';
import { Modal } from './Modal';

const LEMBRADOS = 'drogaria:escala:nomes-planilha';

function lerLembrados(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LEMBRADOS) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

const nomeDaEscala = (p: PeriodoImportado) => `Escala de ${new Date(`${p.inicio}T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`;

async function lerArquivo(arquivo: File): Promise<PlanilhaLida> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' });
  return lerPlanilhaDeEscala(wb.SheetNames.map((nome) => ({ nome, linhas: XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nome], { header: 1, raw: true, defval: '' }) })));
}

interface Props {
  onFechar: () => void;
  /** Ids das escalas criadas (rascunhos). */
  onImportada: (ids: string[]) => void;
}

export function EscalaImportar({ onFechar, onImportada }: Props) {
  const [pessoas, setPessoas] = useState<ColaboradorEscala[] | null>(null);
  const [existentes, setExistentes] = useState<Escala[]>([]);
  const [planilha, setPlanilha] = useState<PlanilhaLida | null>(null);
  const [escolha, setEscolha] = useState<Record<string, string>>({});
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState('');
  const [lendo, setLendo] = useState(false);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    let vivo = true;
    Promise.all([escalaService.colaboradores(), escalaService.listar({ simulacao: false })])
      .then(([p, l]) => vivo && (setPessoas(p), setExistentes(l)))
      .catch((e) => vivo && setErro(mensagemDeErroEscala(e)));
    return () => {
      vivo = false;
    };
  }, []);

  const periodos = useMemo(() => planilha?.periodos.filter((p) => marcados.has(p.aba)) ?? [], [planilha, marcados]);
  const nomes = useMemo(() => [...new Set(periodos.flatMap((p) => p.nomes))], [periodos]);
  const semPessoa = nomes.filter((n) => !escolha[n]);
  const repetidos = nomes.filter((n) => escolha[n] && nomes.some((o) => o !== n && escolha[o] === escolha[n]));
  const novos = nomes.flatMap((nome) => {
    const pessoa = pessoas?.find((p) => p.usuarioId === escolha[nome]);
    if (!pessoa || pessoa.escala) return [];
    return [{ nome, pessoa, cadastro: deduzirCadastro(periodos.flatMap((p) => p.turnos.filter((t) => t.nome === nome))) }];
  });
  const sobrepostas = existentes.filter((e) => e.status !== 'ARQUIVADA' && periodos.some((p) => e.dataInicio <= p.fim && e.dataFim >= p.inicio));

  async function escolherArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo || !pessoas) return;
    setErro('');
    setPlanilha(null);
    setLendo(true);
    try {
      const lida = await lerArquivo(arquivo);
      const todos = [...new Set(lida.periodos.flatMap((p) => p.nomes))];
      setEscolha(sugerirPessoas(todos, pessoas, lerLembrados()));
      setMarcados(new Set(lida.periodos.map((p) => p.aba)));
      setPlanilha(lida);
    } catch {
      setErro('Não consegui abrir esse arquivo. Envie a planilha em Excel (.xlsx).');
    } finally {
      setLendo(false);
    }
  }

  async function importar() {
    setErro('');
    setGravando(true);
    const feitas: string[] = [];
    try {
      const novosColaboradores = novos.map(({ pessoa, cadastro }) => ({
        usuarioId: pessoa.usuarioId,
        cadastro: { ...cadastro, diasTrabalhoSemana: null, horarioHabitual: null, horarioFixo: false, intervaloMin: null, diasFolga: [], podeSubstituirEntrega: false, substitutoAtivo: false, ativo: true, observacoes: null },
      }));
      for (const periodo of periodos) {
        const turnos = periodo.turnos
          .filter((t) => escolha[t.nome])
          .map(({ nome, cobre, ...t }) => ({ ...t, usuarioId: escolha[nome], cobrindoUsuarioId: (cobre && escolha[cobre]) || null }));
        const criada = await escalaService.importar({ nome: nomeDaEscala(periodo), dataInicio: periodo.inicio, dataFim: periodo.fim, turnos, novosColaboradores });
        feitas.push(criada.escala.id);
      }
      localStorage.setItem(LEMBRADOS, JSON.stringify({ ...lerLembrados(), ...paraLembrar(escolha) }));
      onImportada(feitas);
    } catch (e) {
      const jaFoi = feitas.length ? `${feitas.length} período(s) já foram importados e estão na lista como rascunho. ` : '';
      setErro(jaFoi + mensagemDeErroEscala(e));
      setGravando(false);
    }
  }

  const podeImportar = periodos.length > 0 && repetidos.length === 0 && semPessoa.length < nomes.length && !gravando;

  return (
    <Modal titulo="Importar escala de planilha" onFechar={onFechar} largo>
      <div className="es-painel">
        <p className="es-dica">Envie a planilha da escala (aba “Horários” com uma coluna por pessoa). Ela entra como <strong>rascunho</strong>: a equipe só vê depois que você publicar.</p>
        <div className="field">
          <label htmlFor="es-imp-arquivo">Planilha (.xlsx)</label>
          <input id="es-imp-arquivo" type="file" accept=".xlsx,.xls" onChange={escolherArquivo} disabled={!pessoas || gravando} />
        </div>
        {lendo && <p className="es-dica">Lendo a planilha…</p>}
        {planilha?.erros.map((m) => (
          <p key={m} className="es-erro">
            {m}
          </p>
        ))}

        {planilha && planilha.periodos.length > 0 && pessoas && (
          <>
            <div className="field">
              <label>O que importar</label>
              <div className="es-dias-sel">
                {planilha.periodos.map((p) => (
                  <label key={p.aba} className={marcados.has(p.aba) ? 'ativo' : ''}>
                    <input
                      type="checkbox"
                      checked={marcados.has(p.aba)}
                      onChange={() => setMarcados((m) => { const n = new Set(m); if (n.has(p.aba)) n.delete(p.aba); else n.add(p.aba); return n; })}
                    />
                    {fmtDataCompleta(p.inicio)} a {fmtDataCompleta(p.fim)}
                  </label>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Quem é cada nome da planilha</label>
              <div className="es-importar-nomes">
                {nomes.map((nome) => (
                  <label key={nome} className={repetidos.includes(nome) ? 'repetido' : !escolha[nome] ? 'sem-pessoa' : ''}>
                    <span>{nome}</span>
                    <select value={escolha[nome] ?? ''} onChange={(e) => setEscolha((atual) => ({ ...atual, [nome]: e.target.value }))} aria-label={`Quem é ${nome}`}>
                      <option value="">— não importar —</option>
                      {pessoas.map((p) => (
                        <option key={p.usuarioId} value={p.usuarioId}>
                          {p.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
            </div>

            {repetidos.length > 0 && <p className="es-erro" role="alert">A mesma pessoa foi escolhida para {repetidos.join(' e ')}. Corrija para continuar.</p>}
            {semPessoa.length > 0 && <p className="es-garantia falta" role="alert"><strong>Ficarão de fora:</strong> {semPessoa.join(', ')}. Se a pessoa não aparece na lista, cadastre-a antes na Equipe do sistema.</p>}
            {novos.length > 0 && (
              <p className="es-dica">
                <strong>Entram também na aba Equipe das escalas:</strong>{' '}
                {novos.map(({ nome, cadastro }) => `${nome} (${cadastro.cargo}, ${ROTULO_SETOR_CURTO[cadastro.setorPrincipal]}, ${Number((cadastro.cargaSemanalMin / 60).toFixed(1))}h por semana)`).join('; ')}. Você pode ajustar depois.
              </p>
            )}
            {periodos.flatMap((p) => p.avisos).map((m) => (
              <p key={m} className="es-dica">⚠ {m}</p>
            ))}
            {sobrepostas.length > 0 && (
              <p className="es-garantia falta" role="alert">
                <strong>Já existe escala nesse período:</strong> {sobrepostas.map((e) => `${e.nome} (${ROTULO_STATUS[e.status]})`).join(', ')}. A importação cria outra em rascunho e não mexe nelas.
              </p>
            )}
          </>
        )}

        {erro && (
          <p className="es-erro" role="alert">
            {erro}
          </p>
        )}
        <div className="es-modal-acoes">
          <button type="button" className="btn-ghost" onClick={onFechar} disabled={gravando}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" disabled={!podeImportar} onClick={importar}>
            {gravando ? 'Importando…' : periodos.length > 1 ? `Importar ${periodos.length} escalas como rascunho` : 'Importar como rascunho'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
