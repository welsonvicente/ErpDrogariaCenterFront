import type { CoberturaDia, RegrasTrabalhistas, ResumoColaborador, Setor, Turno } from '../services/escalaService';
import { SETORES } from '../services/escalaService';
import { datasDoPeriodo, minutosDoTurno } from './escalas';

/** Horas de cada pessoa no período: o que a escala lhe dá × o que o contrato prevê para o mesmo número de dias. */
export interface HorasPessoa {
  usuarioId: string;
  escaladoMin: number;
  /** Carga semanal × dias do período ÷ 7 (0 quando a carga não é conhecida). */
  disponivelMin: number;
  /** escalado − disponível: positivo = hora extra, negativo = horas a menos que o contrato. */
  saldoMin: number;
  diasTrabalhados: number;
  folgas: number;
}

export function horasDasPessoas(colaboradores: ResumoColaborador[], turnos: Turno[], inicio: string, fim: string): HorasPessoa[] {
  const dias = datasDoPeriodo(inicio, fim).length;
  return colaboradores.map((c) => {
    const meus = turnos.filter((t) => t.usuarioId === c.usuarioId);
    const escaladoMin = meus.reduce((acc, t) => acc + minutosDoTurno(t), 0);
    const disponivelMin = c.cargaSemanalMin ? Math.round((c.cargaSemanalMin * dias) / 7) : 0;
    return {
      usuarioId: c.usuarioId,
      escaladoMin,
      disponivelMin,
      saldoMin: disponivelMin ? escaladoMin - disponivelMin : 0,
      diasTrabalhados: meus.filter((t) => t.tipo === 'TRABALHO').length,
      folgas: meus.filter((t) => t.tipo === 'FOLGA').length,
    };
  });
}

export interface JanelaDeFalta {
  deHora: number;
  ateHora: number;
  pessoaHoras: number;
}

/** O que falta e o que sobra de gente no período todo, somando setor e hora (pessoa-hora = 1 pessoa a menos durante 1 hora). */
export interface AnaliseDeFalta {
  faltaPessoaHoras: number;
  horasSemNinguem: number;
  sobraPessoaHoras: number;
  diasAbertos: number;
  diasComFalta: number;
  porSetor: Record<Setor, number>;
  /** Pessoa-horas que faltam em cada hora do dia, somadas em todos os dias (índice = hora). */
  porHora: number[];
  /** As faixas de horário que mais sofrem, da pior para a melhor. */
  piores: JanelaDeFalta[];
}

export function analisarFalta(cobertura: CoberturaDia[]): AnaliseDeFalta {
  const porSetor: Record<Setor, number> = { BALCAO: 0, WHATSAPP: 0, ENTREGAS: 0 };
  const porHora = new Array<number>(24).fill(0);
  let falta = 0;
  let semNinguem = 0;
  let sobra = 0;
  let diasAbertos = 0;
  let diasComFalta = 0;
  for (const dia of cobertura) {
    let aberto = false;
    let faltouNoDia = false;
    for (const s of SETORES) {
      for (const h of dia.porSetor[s]) {
        if (h.status !== 'FECHADO') aberto = true;
        if (h.status === 'FALTA') {
          const d = Math.max(0, h.minimo - h.presentes);
          falta += d;
          porSetor[s] += d;
          porHora[h.hora] += d;
          if (h.presentes === 0) semNinguem++;
          faltouNoDia = true;
        } else if (h.status === 'EXCESSO' && h.minimo > 0) {
          sobra += Math.max(0, h.presentes - Math.max(h.minimo, h.desejado));
        }
      }
    }
    if (aberto) diasAbertos++;
    if (faltouNoDia) diasComFalta++;
  }
  const piores: JanelaDeFalta[] = [];
  for (let h = 0; h < 24; h++) {
    if (porHora[h] <= 0) continue;
    let fim = h;
    let soma = 0;
    while (fim < 24 && porHora[fim] > 0) soma += porHora[fim++];
    piores.push({ deHora: h, ateHora: fim, pessoaHoras: soma });
    h = fim - 1;
  }
  piores.sort((a, b) => b.pessoaHoras - a.pessoaHoras);
  return { faltaPessoaHoras: falta, horasSemNinguem: semNinguem, sobraPessoaHoras: sobra, diasAbertos, diasComFalta, porSetor, porHora, piores: piores.slice(0, 3) };
}

export type TipoSugestao = 'NENHUMA' | 'HORA_EXTRA' | 'MISTO' | 'CONTRATAR';

export interface Sugestao {
  tipo: TipoSugestao;
  titulo: string;
  detalhes: string[];
  /** Quem tem mais folga legal para fazer hora extra (só quando a sugestão envolve hora extra). */
  paraHoraExtra: Array<{ usuarioId: string; nome: string; minutos: number }>;
  pessoasParaContratar: number;
  /** A falta em pessoas inteiras (falta ÷ carga mensal média). */
  pessoasEquivalentes: number;
}

const horasTxt = (min: number) => {
  const t = Math.round(min);
  return `${Math.floor(t / 60)}h${t % 60 ? String(t % 60).padStart(2, '0') : ''}`;
};
const faixaTxt = (j: JanelaDeFalta) => `${String(j.deHora).padStart(2, '0')}h–${String(j.ateHora).padStart(2, '0')}h`;

/**
 * Hora extra ou contratação? Compara o que falta com o que a equipe ainda pode dar de hora extra dentro do limite
 * semanal e com o tamanho de uma pessoa. Falta pequena e pontual: hora extra. Falta que equivale a meia pessoa ou mais
 * (ou que passa do que a equipe pode dar): contratar. No meio: um pouco de cada. É um apoio à decisão, não uma ordem.
 */
export function sugerirReforco(analise: AnaliseDeFalta, horas: HorasPessoa[], colaboradores: ResumoColaborador[], regras: RegrasTrabalhistas, inicio: string, fim: string): Sugestao {
  const dias = datasDoPeriodo(inicio, fim).length;
  const faltaMin = analise.faltaPessoaHoras * 60;
  const base: Sugestao = { tipo: 'NENHUMA', titulo: '', detalhes: [], paraHoraExtra: [], pessoasParaContratar: 0, pessoasEquivalentes: 0 };

  const jaExtra = horas.reduce((acc, h) => acc + Math.max(0, h.saldoMin), 0);
  if (faltaMin <= 0.5) {
    return {
      ...base,
      titulo: 'Não precisa de hora extra nem de contratação',
      detalhes: [
        'Todos os horários estão com o mínimo coberto neste período.',
        ...(jaExtra > 0 ? [`Mesmo assim a escala já prevê ${horasTxt(jaExtra)} acima da carga contratada (hora extra). Veja a coluna de saldo e, se der, ajuste os horários para zerar.`] : []),
        ...(analise.sobraPessoaHoras > 0 ? [`Há ${horasTxt(analise.sobraPessoaHoras * 60)} com gente sobrando: dá para remanejar se algum horário apertar.`] : []),
      ],
    };
  }

  const ativos = colaboradores.filter((c) => c.ativo && c.cargaSemanalMin);
  const semanas = dias / 7;
  const porId = new Map(horas.map((h) => [h.usuarioId, h]));
  const folgaLegal = ativos
    .map((c) => {
      const limite = Math.max(0, regras.jornadaMaximaSemanalMin - (c.cargaSemanalMin ?? 0)) * semanas;
      const gasto = Math.max(0, porId.get(c.usuarioId)?.saldoMin ?? 0);
      return { usuarioId: c.usuarioId, nome: c.nome, minutos: Math.max(0, Math.round(limite - gasto)) };
    })
    .filter((p) => p.minutos >= 30)
    .sort((a, b) => b.minutos - a.minutos);
  const capacidadeExtra = folgaLegal.reduce((acc, p) => acc + p.minutos, 0);
  const cargaMensalMedia = ativos.length ? (ativos.reduce((acc, c) => acc + (c.cargaSemanalMin ?? 0), 0) / ativos.length) * semanas : 0;
  const pessoasEq = cargaMensalMedia > 0 ? faltaMin / cargaMensalMedia : 0;
  const recorrencia = analise.diasAbertos > 0 ? analise.diasComFalta / analise.diasAbertos : 0;

  const piorSetor = SETORES.reduce((a, b) => (analise.porSetor[b] > analise.porSetor[a] ? b : a), SETORES[0]);
  const NOME_SETOR: Record<Setor, string> = { BALCAO: 'Balcão', WHATSAPP: 'WhatsApp', ENTREGAS: 'Entregas' };
  const onde = analise.piores.length > 0 ? `Mais falta em: ${analise.piores.map((j) => `${faixaTxt(j)} (${horasTxt(j.pessoaHoras * 60)})`).join(', ')}.` : '';
  const resumoFalta = `Faltam ${horasTxt(faltaMin)} de gente em ${analise.diasComFalta} de ${analise.diasAbertos} dia(s), principalmente em ${NOME_SETOR[piorSetor]}. Isso equivale a ${pessoasEq.toFixed(2).replace('.', ',')} de uma pessoa no período.`;
  const detalhesComuns = [resumoFalta, ...(onde ? [onde] : []), ...(analise.sobraPessoaHoras > 0 ? [`Antes de pagar ou contratar: há ${horasTxt(analise.sobraPessoaHoras * 60)} com gente sobrando em outros horários; remanejar pode resolver parte.`] : [])];

  const cabeNaHoraExtra = faltaMin <= capacidadeExtra;
  let tipo: TipoSugestao;
  if (pessoasEq < 0.15 || (cabeNaHoraExtra && pessoasEq < 0.5 && recorrencia < 0.5)) tipo = 'HORA_EXTRA';
  else if (pessoasEq >= 0.5 || !cabeNaHoraExtra) tipo = pessoasEq >= 1 || capacidadeExtra < faltaMin * 0.3 ? 'CONTRATAR' : 'MISTO';
  else tipo = 'MISTO';

  const pessoasParaContratar = tipo === 'HORA_EXTRA' ? 0 : Math.max(1, Math.round(tipo === 'MISTO' ? pessoasEq : pessoasEq - 0.15));
  const extraCobre = Math.min(faltaMin, capacidadeExtra);
  const quemFaz = folgaLegal.slice(0, 4);

  if (tipo === 'HORA_EXTRA') {
    return {
      ...base,
      tipo,
      pessoasEquivalentes: pessoasEq,
      paraHoraExtra: quemFaz,
      titulo: `Sugestão: pagar ${horasTxt(faltaMin)} de hora extra`,
      detalhes: [
        ...detalhesComuns,
        `É pouco para contratar: dá para cobrir com hora extra, que ${cabeNaHoraExtra ? `cabe no limite semanal de ${horasTxt(regras.jornadaMaximaSemanalMin)} da equipe (sobram ${horasTxt(capacidadeExtra)})` : 'precisa de atenção ao limite semanal'}.`,
        'Hora extra costuma ser paga com adicional (50% em dia comum; em domingo e feriado, geralmente 100%). Confira a sua convenção coletiva.',
      ],
    };
  }
  if (tipo === 'CONTRATAR') {
    return {
      ...base,
      tipo,
      pessoasEquivalentes: pessoasEq,
      pessoasParaContratar,
      paraHoraExtra: quemFaz,
      titulo: `Sugestão: contratar ${pessoasParaContratar} pessoa(s) para ${NOME_SETOR[piorSetor]}`,
      detalhes: [
        ...detalhesComuns,
        cabeNaHoraExtra
          ? 'Dá para tapar com hora extra, mas o buraco é grande e recorrente: pagar extra todo mês sai caro e cansa a equipe.'
          : `Nem com hora extra fecha: o limite semanal da equipe deixa só ${horasTxt(capacidadeExtra)} de folga legal para ${horasTxt(faltaMin)} que faltam.`,
        ...(analise.horasSemNinguem > 0 ? [`Há ${analise.horasSemNinguem} hora(s) em que ninguém cobre o setor: é a prioridade.`] : []),
      ],
    };
  }
  return {
    ...base,
    tipo,
    pessoasEquivalentes: pessoasEq,
    pessoasParaContratar,
    paraHoraExtra: quemFaz,
    titulo: `Sugestão: hora extra agora e avaliar ${pessoasParaContratar === 1 ? 'contratar 1 pessoa (ou meio período)' : `contratar ${pessoasParaContratar} pessoas`}`,
    detalhes: [
      ...detalhesComuns,
      `A hora extra cobre ${horasTxt(extraCobre)} dos ${horasTxt(faltaMin)}; ${faltaMin > extraCobre ? `os ${horasTxt(faltaMin - extraCobre)} restantes ficam sem cobertura.` : 'mas a falta aparece em boa parte dos dias.'}`,
      'Se a falta se repetir nos próximos períodos, a contratação (inclusive meio período nos horários de pico) tende a sair mais barata e menos cansativa.',
    ],
  };
}
