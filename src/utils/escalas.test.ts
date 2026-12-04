import { describe, expect, it } from 'vitest';
import type { Turno } from '../services/escalaService';
import { conflitosDoErro, mensagemDeErroEscala } from '../services/escalaService';
import { avisosDoModelo, categoriaDoTurno, datasDoPeriodo, diaDaSemana, fmtMinutos, minutosDoTurno, rotuloDia, segundaDaSemana, somarDias } from './escalas';

const turno = (parcial: Partial<Turno>): Turno => ({
  usuarioId: 'u1',
  data: '2026-12-07',
  tipo: 'TRABALHO',
  inicio: '07:00',
  fim: '15:20',
  intervaloInicio: '11:00',
  intervaloFim: '12:00',
  setor: 'BALCAO',
  funcao: null,
  cobrindoUsuarioId: null,
  reforco: false,
  modeloNome: null,
  origem: 'AUTO',
  observacao: null,
  ...parcial,
});

describe('datas da escala', () => {
  it('calcula o dia da semana sem depender do fuso', () => {
    expect(diaDaSemana('2026-12-06')).toBe(0); // domingo
    expect(diaDaSemana('2026-12-07')).toBe(1); // segunda
    expect(rotuloDia('2026-12-12')).toBe('Sáb 12/12');
  });

  it('soma dias atravessando mês e ano', () => {
    expect(somarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(somarDias('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('acha a segunda-feira da semana (domingo pertence à semana que termina nele)', () => {
    expect(segundaDaSemana('2026-12-09')).toBe('2026-12-07');
    expect(segundaDaSemana('2026-12-13')).toBe('2026-12-07');
    expect(segundaDaSemana('2026-12-07')).toBe('2026-12-07');
  });

  it('lista os dias do período, inclusive o último', () => {
    expect(datasDoPeriodo('2026-12-07', '2026-12-09')).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    expect(datasDoPeriodo('2026-12-09', '2026-12-07')).toEqual([]);
  });
});

describe('horas do turno', () => {
  it('desconta o intervalo', () => {
    expect(minutosDoTurno(turno({}))).toBe(7 * 60 + 20);
  });
  it('folga e ausência não somam horas', () => {
    expect(minutosDoTurno(turno({ tipo: 'FOLGA', inicio: null, fim: null }))).toBe(0);
    expect(minutosDoTurno(turno({ tipo: 'AUSENCIA', inicio: null, fim: null }))).toBe(0);
  });
  it('formata como horas e minutos', () => {
    expect(fmtMinutos(440)).toBe('7h20');
    expect(fmtMinutos(480)).toBe('8h');
  });
});

describe('cor do dia no mapa de presença', () => {
  it('distingue trabalho, folga, ausência, cobertura e edição manual', () => {
    expect(categoriaDoTurno(turno({}))).toBe('trabalho');
    expect(categoriaDoTurno(turno({ tipo: 'FOLGA' }))).toBe('folga');
    expect(categoriaDoTurno(turno({ tipo: 'AUSENCIA' }))).toBe('ausencia');
    expect(categoriaDoTurno(turno({ funcao: 'SUBSTITUTO' }))).toBe('cobrindo');
    expect(categoriaDoTurno(turno({ funcao: 'REFORCO' }))).toBe('cobrindo');
    expect(categoriaDoTurno(turno({ origem: 'MANUAL' }))).toBe('troca');
    expect(categoriaDoTurno(turno({ origem: 'TROCA' }))).toBe('troca');
    expect(categoriaDoTurno(undefined)).toBeNull();
  });
});

describe('erros da API de escalas', () => {
  it('usa a primeira mensagem de validação, depois a mensagem geral, depois o padrão', () => {
    expect(mensagemDeErroEscala({ response: { data: { issues: [{ message: 'Escolha o colega.' }], message: 'Dados inválidos' } } })).toBe('Escolha o colega.');
    expect(mensagemDeErroEscala({ response: { data: { message: 'Escala não encontrada.' } } })).toBe('Escala não encontrada.');
    expect(mensagemDeErroEscala({ response: { data: {} } }, 'Padrão')).toBe('Padrão');
  });

  it('reconhece o 409 de conflitos na publicação e na troca, e ignora outros 409', () => {
    const conflito = { tipo: 'SEM_COBERTURA', gravidade: 'ERRO', mensagem: 'x' };
    const erro = { response: { status: 409, data: { details: { codigo: 'CONFLITOS_NA_PUBLICACAO', conflitos: [conflito], resumo: { erros: 1 } } } } };
    expect(conflitosDoErro(erro)).toEqual({ codigo: 'CONFLITOS_NA_PUBLICACAO', conflitos: [conflito], resumo: { erros: 1 } });
    expect(conflitosDoErro({ response: { status: 409, data: { message: 'Já existe' } } })).toBeNull();
    expect(conflitosDoErro({ response: { status: 400, data: { details: { codigo: 'X', conflitos: [] } } } })).toBeNull();
  });
});

describe('avisos do modelo de escala (regras trabalhistas)', () => {
  const regras = { descansoMinimoHoras: 11, jornadaMaximaDiariaMin: 600, jornadaMaximaSemanalMin: 44 * 60, jornadaParaIntervaloLongoMin: 360, intervaloLongoMin: 60, intervaloCurtoMin: 15, maxDiasConsecutivos: 6, toleranciaCargaMin: 60 };
  const pessoa = (modelo: 'CINCO_DOIS' | 'SEIS_UM' | 'DOZE_TRINTA_SEIS', horas: number) => ({ nome: 'Ana', modelo, cargaSemanalMin: horas * 60, diasTrabalhoSemana: null });

  it('6x1 com 44h cabe na jornada normal (7h20 por dia): sem aviso', () => {
    expect(avisosDoModelo(pessoa('SEIS_UM', 44), regras)).toEqual([]);
  });
  it('5x2 com 44h dá 8h48 por dia: pede acordo de compensação', () => {
    const avisos = avisosDoModelo(pessoa('CINCO_DOIS', 44), regras);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/8h48/);
    expect(avisos[0]).toMatch(/compensação/);
  });
  it('12x36 sempre avisa sobre acordo individual escrito ou convenção coletiva', () => {
    const avisos = avisosDoModelo(pessoa('DOZE_TRINTA_SEIS', 36), regras);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/12x36/);
    expect(avisos[0]).toMatch(/59-A/);
  });
  it('carga acima do limite semanal avisa, e quando não cabe no dia diz que não cabe', () => {
    const avisos = avisosDoModelo(pessoa('CINCO_DOIS', 60), regras);
    expect(avisos.some((a) => /passa do limite/.test(a))).toBe(true);
    expect(avisos.some((a) => /Não cabe/.test(a))).toBe(true);
  });
});
