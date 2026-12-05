import { describe, expect, it } from 'vitest';
import type { Conflito, ResumoColaborador } from '../services/escalaService';
import { construirAlertas, listaDeDias } from './escalasAlertas';

const gente: ResumoColaborador[] = [
  { usuarioId: 'u1', nome: 'Maria', icone: '🙂', cargo: 'Balconista', setorPrincipal: 'BALCAO', ativo: true },
  { usuarioId: 'u2', nome: 'João', icone: '🙂', cargo: 'Entregador', setorPrincipal: 'ENTREGAS', ativo: true },
];

const falta = (data: string, de: number, ate: number, extra: Partial<Conflito> = {}): Conflito => ({ tipo: 'COBERTURA_INSUFICIENTE', gravidade: 'ERRO', data, setor: 'BALCAO', deHora: de, ateHora: ate, falta: 1, exigido: 2, mensagem: 'x', ...extra });

describe('construirAlertas', () => {
  it('resume a falta de gente num só aviso por setor, no estilo "Balcão com menos de 2 pessoas a partir das 07h"', () => {
    const alertas = construirAlertas([falta('2026-12-07', 7, 9), falta('2026-12-08', 7, 9), falta('2026-12-09', 7, 9)], gente);
    expect(alertas).toHaveLength(1);
    expect(alertas[0].titulo).toBe('Balcão com menos de 2 pessoas a partir das 07h, em 3 dias');
    expect(alertas[0].nivel).toBe('grave');
    expect(alertas[0].quantidade).toBe(3);
    expect(alertas[0].linhas[0]).toMatch(/Das 07h às 09h: falta 1 — Seg 07\/12, Ter 08\/12, Qua 09\/12/);
  });

  it('separa faixas diferentes e destaca os dias em que o setor fica sem ninguém', () => {
    const alertas = construirAlertas(
      [falta('2026-12-07', 7, 9), falta('2026-12-08', 7, 9), falta('2026-12-08', 19, 21, { tipo: 'SEM_COBERTURA', falta: 2 })],
      gente,
    );
    expect(alertas[0].linhas[0]).toMatch(/^Sem ninguém em 1 dia: Ter 08\/12/);
    expect(alertas[0].linhas.join(' ')).toMatch(/Das 19h às 21h: sem ninguém/);
    expect(alertas[0].dias).toEqual(['2026-12-07', '2026-12-08']);
  });

  it('um aviso por setor, com o nome do setor certo', () => {
    const alertas = construirAlertas([falta('2026-12-07', 7, 9), falta('2026-12-07', 7, 9, { setor: 'ENTREGAS', exigido: 1 })], gente);
    expect(alertas.map((a) => a.id).sort()).toEqual(['cobertura-BALCAO', 'cobertura-ENTREGAS']);
    expect(alertas.find((a) => a.id === 'cobertura-ENTREGAS')!.titulo).toMatch(/^Entregas com menos de 1 pessoa a partir das 07h, em 1 dia$/);
  });

  it('agrupa as horas da semana por pessoa, com os números por trás (horas a mais e a menos)', () => {
    const alertas = construirAlertas(
      [
        { tipo: 'EXCESSO_HORAS_SEMANA', gravidade: 'AVISO', usuarioId: 'u1', data: '2026-12-07', minutos: 44 * 60, referenciaMin: 42 * 60, mensagem: 'x' },
        { tipo: 'ABAIXO_CARGA', gravidade: 'INFO', usuarioId: 'u2', data: '2026-12-07', minutos: 38 * 60, referenciaMin: 42 * 60, mensagem: 'y' },
      ],
      gente,
    );
    const acima = alertas.find((a) => a.id === 'horas-acima')!;
    expect(acima.nivel).toBe('atencao');
    expect(acima.titulo).toBe('1 pessoa com mais horas que a carga na semana');
    expect(acima.linhas[0]).toBe('Maria: 44h na semana de 07/12 (carga 42h, 2h a mais)');
    const abaixo = alertas.find((a) => a.id === 'horas-abaixo')!;
    expect(abaixo.nivel).toBe('info');
    expect(abaixo.linhas[0]).toBe('João: 38h na semana de 07/12 (carga 42h, faltam 4h)');
  });

  it('passar do limite da semana é grave; ordena graves, depois atenção, depois informação', () => {
    const alertas = construirAlertas(
      [
        { tipo: 'ABAIXO_CARGA', gravidade: 'INFO', usuarioId: 'u1', data: '2026-12-07', minutos: 30 * 60, referenciaMin: 42 * 60, mensagem: 'a' },
        { tipo: 'EXCESSO_HORAS_SEMANA', gravidade: 'ERRO', usuarioId: 'u2', data: '2026-12-07', minutos: 46 * 60, referenciaMin: 44 * 60, mensagem: 'b' },
        { tipo: 'FORA_DO_FUNCIONAMENTO', gravidade: 'AVISO', usuarioId: 'u1', data: '2026-12-08', mensagem: 'c' },
      ],
      gente,
    );
    expect(alertas.map((a) => a.nivel)).toEqual(['grave', 'atencao', 'info']);
  });

  it('avisos do mesmo tipo viram um só, limitando a lista e dizendo quantos faltam', () => {
    const muitos: Conflito[] = Array.from({ length: 9 }, (_, i) => ({ tipo: 'DESCANSO_INSUFICIENTE', gravidade: 'ERRO' as const, usuarioId: 'u1', data: `2026-12-${String(i + 1).padStart(2, '0')}`, mensagem: `caso ${i}` }));
    const [alerta] = construirAlertas(muitos, gente);
    expect(alerta.titulo).toBe('9 casos de descanso curto entre um dia e o outro');
    expect(alerta.linhas).toHaveLength(7);
    expect(alerta.linhas.at(-1)).toBe('…e mais 3.');
  });

  it('ignora edições manuais e devolve vazio sem conflitos', () => {
    expect(construirAlertas([], gente)).toEqual([]);
    expect(construirAlertas([{ tipo: 'EDICAO_MANUAL', gravidade: 'INFO', mensagem: 'z' }], gente)).toEqual([]);
  });

  it('avisa em linguagem simples quando dois colaboradores almoçam ao mesmo tempo', () => {
    const alertas = construirAlertas(
      [
        { tipo: 'ALMOCO_SIMULTANEO', gravidade: 'AVISO', data: '2026-12-07', mensagem: '07/12: intervalos ao mesmo tempo: Maria e João (11:30 às 12:00).' },
        { tipo: 'ALMOCO_SIMULTANEO', gravidade: 'AVISO', data: '2026-12-08', mensagem: '08/12: intervalos ao mesmo tempo: Maria e João (12:00 às 12:30).' },
      ],
      gente,
    );
    expect(alertas).toHaveLength(1);
    expect(alertas[0].titulo).toBe('Colaboradores no intervalo ao mesmo tempo em 2 dias');
    expect(alertas[0].nivel).toBe('atencao');
    expect(alertas[0].dica).toMatch(/horário diferente/);
    expect(alertas[0].dias).toEqual(['2026-12-07', '2026-12-08']);
  });

  it('listaDeDias abrevia a lista e remove repetidos', () => {
    expect(listaDeDias(['2026-12-07', '2026-12-07', '2026-12-08'])).toBe('Seg 07/12, Ter 08/12');
    expect(listaDeDias(['2026-12-07', '2026-12-08', '2026-12-09'], 2)).toBe('Seg 07/12, Ter 08/12 e mais 1');
  });
});
