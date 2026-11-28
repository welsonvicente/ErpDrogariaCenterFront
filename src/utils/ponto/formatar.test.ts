import { describe, expect, it } from 'vitest';
import { campoParaIso, celulaCsv, formatarDia, formatarMes } from './formatar';

describe('formatações do ponto', () => {
  it('dia e mês em português', () => {
    expect(formatarDia('2026-11-10')).toBe('10/11 (ter)');
    expect(formatarDia('2026-11-01')).toBe('01/11 (dom)');
    expect(formatarMes('2026-11')).toBe('novembro de 2026');
  });

  it('CSV: escapa separador, aspas e quebra de linha', () => {
    expect(celulaCsv('Entrada')).toBe('Entrada');
    expect(celulaCsv('a;b')).toBe('"a;b"');
    expect(celulaCsv('disse "oi"')).toBe('"disse ""oi"""');
    expect(celulaCsv(12)).toBe('12');
  });

  it('o campo de data/hora vira um instante ISO válido', () => {
    expect(campoParaIso('2026-11-10T08:00')).toMatch(/^2026-11-10T\d{2}:00:00\.000Z$/);
  });
});
