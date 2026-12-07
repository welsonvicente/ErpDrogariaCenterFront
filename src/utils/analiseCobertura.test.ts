import { describe, expect, it } from 'vitest';
import type { CoberturaDia, CoberturaHora, RegrasTrabalhistas, ResumoColaborador, StatusCobertura, Turno } from '../services/escalaService';
import { analisarFalta, horasDasPessoas, sugerirReforco } from './analiseCobertura';
import { ajustarJanela, janelaDoTurno } from '../components/escalas/EscalaLinhaDoTempo';

const regras: RegrasTrabalhistas = { descansoMinimoHoras: 11, jornadaMaximaDiariaMin: 600, jornadaMaximaSemanalMin: 2640, jornadaParaIntervaloLongoMin: 360, intervaloLongoMin: 60, intervaloCurtoMin: 15, maxDiasConsecutivos: 6, toleranciaCargaMin: 30 };

const hora = (h: number, status: StatusCobertura, presentes = 0, minimo = 0, desejado = minimo): CoberturaHora => ({ hora: h, presentes, minimo, desejado, status });
/** Dia aberto 8h–20h; `falta` = horas do Balcão com 1 pessoa a menos. */
function dia(data: string, faltaDe: number[] = []): CoberturaDia {
  const horas = (setor: 'BALCAO' | 'WHATSAPP' | 'ENTREGAS') =>
    Array.from({ length: 24 }, (_, h) => (h < 8 || h >= 20 ? hora(h, 'FECHADO') : setor === 'BALCAO' && faltaDe.includes(h) ? hora(h, 'FALTA', 1, 2) : hora(h, 'ADEQUADA', 2, 2)));
  return { data, porSetor: { BALCAO: horas('BALCAO'), WHATSAPP: horas('WHATSAPP'), ENTREGAS: horas('ENTREGAS') } };
}
const pessoa = (id: string, extra: Partial<ResumoColaborador> = {}): ResumoColaborador => ({ usuarioId: id, nome: id, icone: '🙂', cargo: 'B', setorPrincipal: 'BALCAO', ativo: true, modelo: 'CINCO_DOIS', cargaSemanalMin: 2520, ...extra });
const trabalho = (id: string, data: string, ini: string, fim: string, pausa: [string, string] | null = ['12:00', '13:00']): Turno => ({ usuarioId: id, data, tipo: 'TRABALHO', inicio: ini, fim, intervaloInicio: pausa?.[0] ?? null, intervaloFim: pausa?.[1] ?? null, setor: 'BALCAO', funcao: null, cobrindoUsuarioId: null, reforco: false, modeloNome: null, origem: 'AUTO', observacao: null });

describe('ajustarJanela (arrastar as barras)', () => {
  const base = { ini: 8 * 60, fim: 17 * 60 + 20, pi: 12 * 60, pf: 13 * 60 };
  it('mover desloca o turno todo, de 5 em 5 minutos, sem sair do dia', () => {
    expect(ajustarJanela(base, 'mover', 62)).toEqual({ ini: 8 * 60 + 60, fim: 18 * 60 + 20, pi: 13 * 60, pf: 14 * 60 });
    expect(ajustarJanela(base, 'mover', -9999).ini).toBe(0);
    expect(ajustarJanela(base, 'mover', 9999).fim).toBe(1440);
  });
  it('as pontas não cruzam o intervalo nem uma à outra', () => {
    expect(ajustarJanela(base, 'inicio', 9999).ini).toBe(12 * 60 - 15);
    expect(ajustarJanela(base, 'fim', -9999).fim).toBe(13 * 60 + 15);
    expect(ajustarJanela(base, 'pausaIni', -9999).pi).toBe(8 * 60 + 15);
    expect(ajustarJanela(base, 'pausaFim', 9999).pf).toBe(17 * 60 + 20 - 15);
  });
  it('o intervalo anda inteiro, com a mesma duração, para qualquer ponto do turno', () => {
    expect(ajustarJanela(base, 'pausa', 90)).toEqual({ ...base, pi: 12 * 60 + 90, pf: 13 * 60 + 90 });
    expect(ajustarJanela(base, 'pausa', -9999)).toEqual({ ...base, pi: 8 * 60 + 15, pf: 9 * 60 + 15 });
    const fim = ajustarJanela(base, 'pausa', 9999);
    expect(fim.pf! - fim.pi!).toBe(60);
    expect(fim.pf).toBe(17 * 60 + 20 - 15);
  });

  it('mexer numa ponta só muda aquela ponta', () => {
    expect(ajustarJanela(base, 'fim', 30)).toEqual({ ...base, fim: 17 * 60 + 50 });
  });
  it('lê o turno da escala (com e sem intervalo)', () => {
    expect(janelaDoTurno(trabalho('A', '2026-12-07', '08:00', '12:00', null))).toEqual({ ini: 480, fim: 720, pi: null, pf: null });
    expect(janelaDoTurno({ ...trabalho('A', '2026-12-07', '08:00', '12:00'), tipo: 'FOLGA' })).toBeNull();
  });
});

describe('horas por pessoa', () => {
  it('soma o líquido e compara com o contrato do período', () => {
    const turnos = ['2026-12-07', '2026-12-08'].map((d) => trabalho('A', d, '08:00', '17:24'));
    const [h] = horasDasPessoas([pessoa('A')], turnos, '2026-12-07', '2026-12-13');
    expect(h.escaladoMin).toBe(2 * 504);
    expect(h.disponivelMin).toBe(2520);
    expect(h.diasTrabalhados).toBe(2);
    expect(h.saldoMin).toBe(2 * 504 - 2520);
  });
});

describe('falta e sugestão', () => {
  const periodo = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
  it('soma as pessoa-horas em falta e acha a faixa mais crítica', () => {
    const a = analisarFalta([dia(periodo[0], [18, 19]), dia(periodo[1], [18, 19]), dia(periodo[2])]);
    expect(a.faltaPessoaHoras).toBe(4);
    expect(a.diasComFalta).toBe(2);
    expect(a.diasAbertos).toBe(3);
    expect(a.piores[0]).toEqual({ deHora: 18, ateHora: 20, pessoaHoras: 4 });
    expect(a.porSetor.BALCAO).toBe(4);
  });

  it('sem falta: não precisa de hora extra nem contratar', () => {
    const a = analisarFalta([dia(periodo[0])]);
    const s = sugerirReforco(a, [], [pessoa('A')], regras, periodo[0], periodo[0]);
    expect(s.tipo).toBe('NENHUMA');
  });

  it('falta pequena: hora extra', () => {
    const equipe = ['A', 'B', 'C', 'D', 'E'].map((id) => pessoa(id));
    const cobertura = [dia('2026-12-07', [19]), dia('2026-12-08')];
    const turnos = equipe.flatMap((p) => cobertura.map((d) => trabalho(p.usuarioId, d.data, '08:00', '17:24')));
    const horas = horasDasPessoas(equipe, turnos, '2026-12-07', '2026-12-13');
    const s = sugerirReforco(analisarFalta(cobertura), horas, equipe, regras, '2026-12-07', '2026-12-13');
    expect(s.tipo).toBe('HORA_EXTRA');
    expect(s.paraHoraExtra.length).toBeGreaterThan(0);
  });

  it('falta que equivale a mais de meia pessoa: contratar', () => {
    const equipe = ['A', 'B'].map((id) => pessoa(id, { cargaSemanalMin: 2640 }));
    const cobertura = [0, 1, 2, 3, 4, 5, 6].map((i) => dia(`2026-12-0${i + 1}`, [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]));
    const horas = horasDasPessoas(equipe, [], '2026-12-01', '2026-12-07');
    const s = sugerirReforco(analisarFalta(cobertura), horas, equipe, regras, '2026-12-01', '2026-12-07');
    expect(s.tipo).toBe('CONTRATAR');
    expect(s.pessoasParaContratar).toBeGreaterThanOrEqual(1);
  });
});
