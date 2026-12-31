import { describe, expect, it } from 'vitest';
import type { ComparacaoDoDia } from '../../services/pontoService';
import { marcasDoDia, textoDoPrevisto } from './escala';

const dia = (parte: Partial<ComparacaoDoDia>): ComparacaoDoDia => ({ situacao: 'DIVERGENTE', previstoMinutos: 480, atrasoMin: 0, saidaAntecipadaMin: 0, extraMin: 0, devendoMin: 0, ...parte });

describe('ponto × escala na tela', () => {
  it('monta as etiquetas do dia', () => {
    expect(marcasDoDia(dia({ atrasoMin: 20, extraMin: 40 })).map((m) => m.texto)).toEqual(['Atraso 0h20', 'Extra 0h40']);
    expect(marcasDoDia(dia({ situacao: 'FALTA' }))).toEqual([{ texto: 'Falta', tom: 'erro' }]);
    expect(marcasDoDia(dia({ situacao: 'NO_HORARIO' }))[0].texto).toBe('No horário');
    expect(marcasDoDia(dia({ situacao: 'FOLGA' }))).toEqual([]);
    expect(marcasDoDia(undefined)).toEqual([]);
  });

  it('escreve o combinado', () => {
    expect(textoDoPrevisto({ tipo: 'TRABALHO', inicio: '07:00', fim: '16:24', intervaloInicio: null, intervaloFim: null })).toBe('Escala 07:00–16:24');
    expect(textoDoPrevisto({ tipo: 'FOLGA', inicio: null, fim: null, intervaloInicio: null, intervaloFim: null })).toBe('Folga');
    expect(textoDoPrevisto(null)).toBe('');
  });
});
