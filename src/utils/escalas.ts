import type { Conflito, CoberturaHora, ModeloEscala, RegrasTrabalhistas, StatusCobertura, Turno } from '../services/escalaService';
import { DIAS_SEMANA } from '../services/escalaService';

/** "2026-12-07" → "07/12". */
export const fmtDiaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const fmtDataCompleta = (d: string) => d.split('-').reverse().join('/');

/** Dia da semana (0 = domingo) de uma data AAAA-MM-DD, sem depender do fuso do navegador. */
export function diaDaSemana(d: string): number {
  return new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();
}

export const rotuloDia = (d: string) => `${DIAS_SEMANA[diaDaSemana(d)]} ${fmtDiaMes(d)}`;

export function somarDias(d: string, n: number): string {
  const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + n));
  return x.toISOString().slice(0, 10);
}

export function datasDoPeriodo(inicio: string, fim: string): string[] {
  const lista: string[] = [];
  for (let d = inicio; d <= fim && lista.length < 400; d = somarDias(d, 1)) lista.push(d);
  return lista;
}

export function hojeISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function segundaDaSemana(d: string): string {
  const dow = diaDaSemana(d);
  return somarDias(d, dow === 0 ? -6 : 1 - dow);
}

export const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const fmtMinutos = (m: number) => {
  const total = Math.round(m);
  return `${Math.floor(total / 60)}h${total % 60 ? String(total % 60).padStart(2, '0') : ''}`;
};

/** Mesma conferência do servidor (utils/escalas/modelos.ts): avisa antes de salvar ou gerar. */
/** Lei do Estágio (11.788/2008, art. 10, II): no máximo 6h por dia e 30h por semana. Igual ao servidor. */
export const ESTAGIO_MAX_DIA_MIN = 6 * 60;
export const ESTAGIO_MAX_SEMANA_MIN = 30 * 60;

export function avisosDoModelo(p: { nome: string; modelo: ModeloEscala; cargaSemanalMin: number; diasTrabalhoSemana: number | null }, regras: RegrasTrabalhistas): string[] {
  const avisos: string[] = [];
  if (p.modelo === 'ESTAGIO') {
    const diasEst = p.diasTrabalhoSemana ?? 5;
    if (p.cargaSemanalMin > ESTAGIO_MAX_SEMANA_MIN) {
      avisos.push(`${p.nome}: estagiário não pode passar de ${fmtMinutos(ESTAGIO_MAX_SEMANA_MIN)} por semana (Lei do Estágio, art. 10); a carga cadastrada é ${fmtMinutos(p.cargaSemanalMin)}.`);
    }
    if (p.cargaSemanalMin / diasEst > ESTAGIO_MAX_DIA_MIN) {
      avisos.push(`${p.nome}: estagiário não pode passar de ${fmtMinutos(ESTAGIO_MAX_DIA_MIN)} por dia (Lei do Estágio, art. 10); ${fmtMinutos(p.cargaSemanalMin)} em ${diasEst} dias dá ${fmtMinutos(p.cargaSemanalMin / diasEst)} por dia.`);
    }
    return avisos;
  }
  if (p.cargaSemanalMin > regras.jornadaMaximaSemanalMin) {
    avisos.push(`${p.nome}: carga de ${fmtMinutos(p.cargaSemanalMin)} por semana passa do limite de ${fmtMinutos(regras.jornadaMaximaSemanalMin)}.`);
  }
  if (p.modelo === 'DOZE_TRINTA_SEIS') {
    avisos.push(`${p.nome}: a escala 12x36 só é permitida com acordo individual escrito ou convenção/acordo coletivo (CLT, art. 59-A). A jornada de 12h passa do limite diário de ${fmtMinutos(regras.jornadaMaximaDiariaMin)}.`);
    return avisos;
  }
  const dias = p.modelo === 'CINCO_DOIS' ? 5 : p.modelo === 'SEIS_UM' ? 6 : (p.diasTrabalhoSemana ?? 6);
  const porDia = p.cargaSemanalMin / dias;
  const rotulo = p.modelo === 'CINCO_DOIS' ? '5x2' : p.modelo === 'SEIS_UM' ? '6x1' : `${dias} dias por semana`;
  if (porDia > regras.jornadaMaximaDiariaMin) {
    avisos.push(`${p.nome}: na escala ${rotulo}, ${fmtMinutos(p.cargaSemanalMin)} por semana dá ${fmtMinutos(porDia)} por dia, acima do limite diário de ${fmtMinutos(regras.jornadaMaximaDiariaMin)}. Não cabe.`);
  } else if (porDia > 480) {
    avisos.push(`${p.nome}: na escala ${rotulo}, ${fmtMinutos(p.cargaSemanalMin)} por semana dá ${fmtMinutos(porDia)} por dia, acima de 8h. Precisa de acordo de compensação de horas.`);
  }
  return avisos;
}

/** Horas líquidas de um turno (sem o intervalo). */
export function minutosDoTurno(t: Pick<Turno, 'tipo' | 'inicio' | 'fim' | 'intervaloInicio' | 'intervaloFim'>): number {
  if (t.tipo !== 'TRABALHO' || !t.inicio || !t.fim) return 0;
  let total = minutos(t.fim) - minutos(t.inicio);
  if (t.intervaloInicio && t.intervaloFim) total -= minutos(t.intervaloFim) - minutos(t.intervaloInicio);
  return Math.max(0, total);
}

export type CategoriaDia = 'trabalho' | 'folga' | 'intervalo' | 'cobrindo' | 'troca' | 'ausencia';

/** Cor do dia no mapa de presença: verde trabalhando, vermelho folga, azul cobrindo, roxo troca/edição, cinza ausência. */
export function categoriaDoTurno(t: Turno | undefined): CategoriaDia | null {
  if (!t) return null;
  if (t.tipo === 'FOLGA') return 'folga';
  if (t.tipo === 'AUSENCIA') return 'ausencia';
  if (t.funcao === 'SUBSTITUTO' || t.funcao === 'REFORCO') return 'cobrindo';
  if (t.origem === 'TROCA' || t.origem === 'MANUAL') return 'troca';
  return 'trabalho';
}

export const ROTULO_STATUS_COBERTURA: Record<StatusCobertura, string> = {
  FECHADO: 'Loja fechada',
  FALTA: 'Faltando gente',
  MINIMO: 'No mínimo (risco)',
  ADEQUADA: 'Adequada',
  REFORCO: 'Com reforço',
  EXCESSO: 'Gente sobrando',
};

export const classeDaHora = (h: CoberturaHora) => `es-cob-${h.status.toLowerCase()}`;

export function conflitosDoDia(conflitos: Conflito[], data: string, usuarioId?: string) {
  return conflitos.filter((c) => c.data === data && (!usuarioId || c.usuarioId === usuarioId));
}

export const GRAVIDADE_ROTULO = { ERRO: 'Grave', AVISO: 'Atenção', INFO: 'Informação' } as const;

/** Carga semanal que vale para o modelo: no 5x2 é a definida nas Regras (hoje 42h); nos demais, a do cadastro. */
export const cargaDoModelo = (modelo: ModeloEscala, cargaCadastro: number, cargaCincoDoisMin?: number) => (modelo === 'CINCO_DOIS' ? (cargaCincoDoisMin ?? 42 * 60) : cargaCadastro);
