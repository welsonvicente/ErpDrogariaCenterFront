import { describe, expect, it } from 'vitest';
import { htmlParaImpressao, layoutFolhaOferta } from './cartazOfertaEngine';

describe('htmlParaImpressao', () => {
  it('fixa A4 em paisagem e uma seção por folha, sem página em branco no fim', () => {
    const html = htmlParaImpressao(['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'], 'paisagem');
    expect(html).toContain('size: A4 landscape');
    expect(html).toContain('margin: 0');
    expect(html.match(/<section>/g)).toHaveLength(2);
    expect(html).toContain('section:last-child { break-after: auto');
    expect(html).toContain('width: 297mm; height: 209mm');
  });

  it('fixa A4 em retrato quando o layout é retrato', () => {
    const html = htmlParaImpressao(['data:image/jpeg;base64,AAA'], 'retrato');
    expect(html).toContain('size: A4 portrait');
    expect(html).toContain('width: 210mm; height: 296mm');
  });

  it('o layout de 8 cartazes por folha (4×2) é paisagem', () => {
    expect(layoutFolhaOferta(8)).toEqual({ colunas: 4, linhas: 2, orientacao: 'paisagem' });
  });
});
