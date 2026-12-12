import type { Conflito, ResumoColaborador, Setor } from '../services/escalaService';
import { DIAS_SEMANA, ROTULO_SETOR_CURTO, SETORES } from '../services/escalaService';
import { diaDaSemana, fmtDiaMes, fmtMinutos } from './escalas';

export type NivelAlerta = 'grave' | 'atencao' | 'info';

/** Um aviso em linguagem de loja: agrupa vários conflitos parecidos e diz o que fazer. */
export interface AlertaSimples {
  id: string;
  nivel: NivelAlerta;
  titulo: string;
  /** Linhas de detalhe (uma por faixa de horário, pessoa ou dia). */
  linhas: string[];
  /** O que o gerente pode fazer a respeito. */
  dica?: string;
  /** Datas afetadas (AAAA-MM-DD), em ordem. */
  dias: string[];
  /** Quantos conflitos individuais este aviso resume. */
  quantidade: number;
}

const fmtHora = (h: number) => `${String(h).padStart(2, '0')}h`;
const diaCurto = (d: string) => `${DIAS_SEMANA[diaDaSemana(d)]} ${fmtDiaMes(d)}`;
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const unicos = <T,>(l: T[]) => [...new Set(l)];

/** "Seg 07/12, Ter 08/12 e mais 3". */
export function listaDeDias(dias: string[], max = 4): string {
  const ordenados = unicos(dias).sort();
  const mostrados = ordenados.slice(0, max).map(diaCurto).join(', ');
  return ordenados.length > max ? `${mostrados} e mais ${ordenados.length - max}` : mostrados;
}

const porChave = <T,>(itens: T[], chave: (i: T) => string) => {
  const mapa = new Map<string, T[]>();
  for (const i of itens) mapa.set(chave(i), [...(mapa.get(chave(i)) ?? []), i]);
  return mapa;
};

const MAX_LINHAS = 6;
const limitar = (linhas: string[]) => (linhas.length > MAX_LINHAS ? [...linhas.slice(0, MAX_LINHAS), `…e mais ${linhas.length - MAX_LINHAS}.`] : linhas);

/** Quanto a faixa de horário pesa para escolher a mais comum: ela aparece em mais dias, ou é mais grave. */
interface Faixa {
  de: number;
  ate: number;
  exigido: number;
  falta: number;
  ninguem: boolean;
  dias: string[];
}

function alertasDeCobertura(conflitos: Conflito[]): AlertaSimples[] {
  const resultado: AlertaSimples[] = [];
  for (const setor of SETORES) {
    const doSetor = conflitos.filter((c) => c.setor === setor && (c.tipo === 'SEM_COBERTURA' || c.tipo === 'COBERTURA_INSUFICIENTE') && c.data && c.deHora !== undefined && c.ateHora !== undefined);
    if (doSetor.length === 0) continue;
    const faixas = new Map<string, Faixa>();
    for (const c of doSetor) {
      const sem = c.tipo === 'SEM_COBERTURA';
      const chave = `${c.deHora}-${c.ateHora}`;
      const f = faixas.get(chave) ?? { de: c.deHora!, ate: c.ateHora!, exigido: 0, falta: 0, ninguem: false, dias: [] };
      f.exigido = Math.max(f.exigido, c.exigido ?? 0);
      f.falta = Math.max(f.falta, c.falta ?? 0);
      f.ninguem = f.ninguem || sem;
      f.dias.push(c.data!);
      faixas.set(chave, f);
    }
    const lista = [...faixas.values()].sort((a, b) => b.dias.length - a.dias.length || a.de - b.de);
    const dias = unicos(doSetor.map((c) => c.data!)).sort();
    const diasSemNinguem = unicos(doSetor.filter((c) => c.tipo === 'SEM_COBERTURA').map((c) => c.data!));
    const nome = ROTULO_SETOR_CURTO[setor];
    // "Balcão com menos de 2 pessoas a partir das 07h": usa o mínimo e a hora de início da faixa mais comum
    const principal = lista[0];
    const exigido = principal.exigido > 0 ? principal.exigido : Math.max(...lista.map((f) => f.exigido), 1);
    const titulo = `${nome} com menos de ${plural(exigido, 'pessoa', 'pessoas')} a partir das ${fmtHora(principal.de)}, em ${plural(dias.length, 'dia', 'dias')}`;
    const linhas = limitar(
      lista.map((f) => {
        const quem = f.ninguem ? 'sem ninguém' : `falta${f.falta > 1 ? 'm' : ''} ${f.falta}`;
        return `Das ${fmtHora(f.de)} às ${fmtHora(f.ate)}: ${quem} — ${listaDeDias(f.dias, 5)}`;
      }),
    );
    if (diasSemNinguem.length > 0) linhas.unshift(`Sem ninguém em ${plural(diasSemNinguem.length, 'dia', 'dias')}: ${listaDeDias(diasSemNinguem, 5)}.`);
    resultado.push({
      id: `cobertura-${setor}`,
      nivel: 'grave',
      titulo,
      linhas,
      dica: `Dê a função ${nome} a mais alguém na aba Equipe, ajuste folgas e férias desses dias, ou use “Gerar de novo”.`,
      dias,
      quantidade: doSetor.length,
    });
  }
  return resultado;
}

function alertasDeHoras(conflitos: Conflito[], nomeDe: (id?: string) => string): AlertaSimples[] {
  const resultado: AlertaSimples[] = [];
  const excesso = conflitos.filter((c) => c.tipo === 'EXCESSO_HORAS_SEMANA' && c.minutos !== undefined && c.referenciaMin !== undefined);
  if (excesso.length > 0) {
    const grave = excesso.some((c) => c.gravidade === 'ERRO');
    const pessoas = unicos(excesso.map((c) => c.usuarioId));
    const linhas = limitar(excesso.sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '')).map((c) => `${nomeDe(c.usuarioId)}: ${fmtMinutos(c.minutos!)} na semana de ${fmtDiaMes(c.data!)} (${c.gravidade === 'ERRO' ? 'limite' : 'carga'} ${fmtMinutos(c.referenciaMin!)}, ${fmtMinutos(c.minutos! - c.referenciaMin!)} a mais)`));
    resultado.push({
      id: 'horas-acima',
      nivel: grave ? 'grave' : 'atencao',
      titulo: `${plural(pessoas.length, 'pessoa', 'pessoas')} com mais horas que a carga na semana`,
      linhas,
      dica: 'Tire um turno ou encurte o horário dessa pessoa; hora a mais vira hora extra.',
      dias: unicos(excesso.map((c) => c.data!)).sort(),
      quantidade: excesso.length,
    });
  }
  const abaixo = conflitos.filter((c) => c.tipo === 'ABAIXO_CARGA' && c.minutos !== undefined && c.referenciaMin !== undefined);
  if (abaixo.length > 0) {
    const pessoas = unicos(abaixo.map((c) => c.usuarioId));
    resultado.push({
      id: 'horas-abaixo',
      nivel: 'info',
      titulo: `${plural(pessoas.length, 'pessoa', 'pessoas')} com menos horas que a carga na semana`,
      linhas: limitar(abaixo.sort((a, b) => (a.data ?? '').localeCompare(b.data ?? '')).map((c) => `${nomeDe(c.usuarioId)}: ${fmtMinutos(c.minutos!)} na semana de ${fmtDiaMes(c.data!)} (carga ${fmtMinutos(c.referenciaMin!)}, faltam ${fmtMinutos(c.referenciaMin! - c.minutos!)})`)),
      dica: 'Normal em semanas cortadas por férias ou feriado. Se for frequente, aumente o turno dessa pessoa.',
      dias: unicos(abaixo.map((c) => c.data!)).sort(),
      quantidade: abaixo.length,
    });
  }
  return resultado;
}

/** Tipos agrupados pelo texto que o servidor já escreve; cada um vira um aviso com nome claro e dica. */
const GENERICOS: Array<{ tipo: string; titulo: (n: number) => string; nivel: NivelAlerta; dica?: string }> = [
  { tipo: 'SUBSTITUTO_SEM_COBERTURA', titulo: (n) => `Entregas pode ficar sem entregador em ${plural(n, 'dia', 'dias')}`, nivel: 'atencao', dica: 'O substituto imediato está fora no mesmo dia de um entregador. Mude a folga de um dos dois.' },
  { tipo: 'ALMOCO_SIMULTANEO', titulo: (n) => `Colaboradores no intervalo ao mesmo tempo em ${plural(n, 'dia', 'dias')}`, nivel: 'atencao', dica: 'Cada um deve almoçar em horário diferente para a farmácia não ficar sem gente. Abra o dia e mude o intervalo de um deles.' },
  { tipo: 'DIAS_CONSECUTIVOS', titulo: (n) => `${plural(n, 'pessoa passa', 'pessoas passam')} do limite de dias seguidos sem folga`, nivel: 'grave', dica: 'Coloque uma folga antes do limite.' },
  { tipo: 'DESCANSO_INSUFICIENTE', titulo: (n) => `${plural(n, 'caso', 'casos')} de descanso curto entre um dia e o outro`, nivel: 'grave', dica: 'Atrase a entrada do dia seguinte ou antecipe a saída.' },
  { tipo: 'INTERVALO_INSUFICIENTE', titulo: (n) => `${plural(n, 'turno', 'turnos')} com intervalo menor que o mínimo`, nivel: 'grave', dica: 'Aumente o intervalo desse turno.' },
  { tipo: 'EXCESSO_HORAS_DIA', titulo: (n) => `${plural(n, 'turno passa', 'turnos passam')} do limite de horas no dia`, nivel: 'grave', dica: 'Encurte o turno ou divida entre duas pessoas.' },
  { tipo: 'COLABORADOR_INATIVO', titulo: (n) => `${plural(n, 'lançamento', 'lançamentos')} para quem está inativo`, nivel: 'grave', dica: 'Gere a escala de novo para tirar essa pessoa.' },
  { tipo: 'HORARIO_INVALIDO', titulo: (n) => `${plural(n, 'turno', 'turnos')} com horário inválido`, nivel: 'grave', dica: 'Abra o dia e corrija o horário.' },
  { tipo: 'SOBREPOSICAO', titulo: (n) => `${plural(n, 'pessoa aparece', 'pessoas aparecem')} duas vezes no mesmo dia`, nivel: 'grave' },
  { tipo: 'INDISPONIBILIDADE', titulo: (n) => `${plural(n, 'lançamento', 'lançamentos')} em dia ou horário em que a pessoa não pode trabalhar`, nivel: 'grave', dica: 'Mude a pessoa de dia/horário ou atualize as restrições dela na aba Equipe.' },
  { tipo: 'ANTES_DA_ADMISSAO', titulo: (n) => `${plural(n, 'lançamento', 'lançamentos')} antes da data de admissão`, nivel: 'grave', dica: 'Gere a escala de novo ou confira a data de admissão no cadastro.' },
  { tipo: 'VINCULO_INCONSISTENTE', titulo: (n) => `${plural(n, 'pessoa', 'pessoas')} com vínculo e modelo de escala que não combinam`, nivel: 'atencao', dica: 'Confira o vínculo e o modelo na aba Equipe (estagiário usa o modelo Estágio).' },
  { tipo: 'INTERVALO_FORA_DO_CADASTRO', titulo: (n) => `${plural(n, 'intervalo', 'intervalos')} fora do horário combinado no cadastro`, nivel: 'atencao', dica: 'Acerte o horário do intervalo ou mude o horário fixo no cadastro.' },
  { tipo: 'MODELO_TRABALHISTA', titulo: (n) => `${plural(n, 'pessoa', 'pessoas')} com modelo de escala que pede acordo`, nivel: 'atencao', dica: 'Confira o modelo escolhido (5x2, 6x1, 12x36) e a carga na aba Regras.' },
  { tipo: 'ESCALADO_NA_FOLGA', titulo: (n) => `${plural(n, 'pessoa escalada', 'pessoas escaladas')} em dia de folga cadastrado`, nivel: 'atencao', dica: 'Confirme se a folga fixa pode ser quebrada ou mude a pessoa de dia.' },
  { tipo: 'SETOR_NAO_HABILITADO', titulo: (n) => `${plural(n, 'pessoa', 'pessoas')} em função que não está no cadastro`, nivel: 'atencao', dica: 'Dê a função na aba Equipe ou troque a pessoa de lugar.' },
  { tipo: 'FORA_DO_FUNCIONAMENTO', titulo: (n) => `${plural(n, 'turno passa', 'turnos passam')} do horário da loja`, nivel: 'atencao', dica: 'Ajuste o início ou o fim do turno.' },
];

function alertasGenericos(conflitos: Conflito[]): AlertaSimples[] {
  const resultado: AlertaSimples[] = [];
  for (const g of GENERICOS) {
    const doTipo = conflitos.filter((c) => c.tipo === g.tipo);
    if (doTipo.length === 0) continue;
    const pessoas = g.tipo === 'MODELO_TRABALHISTA' || g.tipo === 'DIAS_CONSECUTIVOS' ? unicos(doTipo.map((c) => c.usuarioId)).length : doTipo.length;
    resultado.push({
      id: g.tipo.toLowerCase(),
      nivel: g.nivel,
      titulo: g.titulo(g.tipo === 'SUBSTITUTO_SEM_COBERTURA' ? unicos(doTipo.map((c) => c.data)).length : pessoas),
      linhas: limitar(doTipo.map((c) => c.mensagem)),
      dica: g.dica,
      dias: unicos(doTipo.map((c) => c.data).filter((d): d is string => !!d)).sort(),
      quantidade: doTipo.length,
    });
  }
  const excesso = conflitos.filter((c) => c.tipo === 'EXCESSO_COBERTURA');
  for (const [setor, itens] of porChave(excesso, (c) => c.setor ?? '')) {
    if (!setor) continue;
    const dias = unicos(itens.map((c) => c.data!)).sort();
    resultado.push({
      id: `sobra-${setor}`,
      nivel: 'info',
      titulo: `Sobra gente em ${ROTULO_SETOR_CURTO[setor as Setor]} em ${plural(dias.length, 'dia', 'dias')}`,
      linhas: limitar(itens.map((c) => c.mensagem)),
      dica: 'Dá para passar alguém para um setor que está curto.',
      dias,
      quantidade: itens.length,
    });
  }
  return resultado;
}

const ORDEM: Record<NivelAlerta, number> = { grave: 0, atencao: 1, info: 2 };

/** Transforma a lista técnica de conflitos em poucos avisos que o gerente entende de relance. */
export function construirAlertas(conflitos: Conflito[], colaboradores: ResumoColaborador[] = []): AlertaSimples[] {
  const nomes = new Map(colaboradores.map((c) => [c.usuarioId, c.nome]));
  const nomeDe = (id?: string) => (id ? (nomes.get(id) ?? 'Colaborador') : 'Colaborador');
  return [...alertasDeCobertura(conflitos), ...alertasDeHoras(conflitos, nomeDe), ...alertasGenericos(conflitos)].sort((a, b) => ORDEM[a.nivel] - ORDEM[b.nivel]);
}
