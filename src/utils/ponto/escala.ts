import { formatarMinutos, type ComparacaoDoDia, type HorarioPrevisto } from '../../services/pontoService';

export type TomDaMarca = 'ok' | 'aviso' | 'erro' | 'neutro';

export function textoDoPrevisto(previsto: HorarioPrevisto | null | undefined): string {
  if (!previsto) return '';
  if (previsto.tipo === 'FOLGA') return 'Folga';
  if (previsto.tipo === 'AUSENCIA') return 'Férias/ausência';
  return `Escala ${previsto.inicio}–${previsto.fim}`;
}

/** As etiquetas que resumem o dia em relação à escala. */
export function marcasDoDia(c: ComparacaoDoDia | undefined): { texto: string; tom: TomDaMarca }[] {
  if (!c) return [];
  if (c.situacao === 'FALTA') return [{ texto: 'Falta', tom: 'erro' }];
  if (c.situacao === 'TRABALHOU_NA_FOLGA') return [{ texto: 'Trabalhou na folga', tom: 'aviso' }];
  if (c.situacao === 'NO_HORARIO') return [{ texto: 'No horário', tom: 'ok' }];
  const marcas: { texto: string; tom: TomDaMarca }[] = [];
  if (c.atrasoMin) marcas.push({ texto: `Atraso ${formatarMinutos(c.atrasoMin)}`, tom: 'erro' });
  if (c.saidaAntecipadaMin) marcas.push({ texto: `Saiu ${formatarMinutos(c.saidaAntecipadaMin)} antes`, tom: 'erro' });
  if (c.extraMin) marcas.push({ texto: `Extra ${formatarMinutos(c.extraMin)}`, tom: 'aviso' });
  if (c.devendoMin) marcas.push({ texto: `Devendo ${formatarMinutos(c.devendoMin)}`, tom: 'erro' });
  if (c.situacao === 'INCOMPLETO') marcas.push({ texto: 'Falta batida', tom: 'aviso' });
  if (c.situacao === 'EM_ANDAMENTO') marcas.push({ texto: 'Dia em andamento', tom: 'neutro' });
  return marcas;
}
