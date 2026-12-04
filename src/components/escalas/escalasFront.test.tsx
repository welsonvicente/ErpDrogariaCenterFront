import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CoberturaDia, Conflito, ResumoColaborador, Turno } from '../../services/escalaService';
import { janelaDaVisao } from '../../pages/MinhaEscalaPage';
import { EscalaCobertura } from './EscalaCobertura';
import { EscalaConflitos } from './EscalaConflitos';
import { EscalaGrade } from './EscalaGrade';
import { escalaEmDestaque } from './EscalaPainel';
import { fimDoPeriodo } from './EscalaLista';
import { horasDeFaixas } from './EscalaRegras';
import { janelaDoDesenho } from './AgendaColaborador';
import { resumoDaReorganizacao } from './AusenciasModal';
import { GarantiaCobertura, horasSemNinguem } from './GarantiaCobertura';
import { AvisosTrabalhistas, SeletorModelo } from './ModeloEscolha';

const ana: ResumoColaborador = { usuarioId: 'ana', nome: 'Ana', icone: '🧑‍⚕️', cargo: 'Balconista', setorPrincipal: 'BALCAO', ativo: true };
const beto: ResumoColaborador = { usuarioId: 'beto', nome: 'Beto', icone: '🛵', cargo: 'Entregador', setorPrincipal: 'ENTREGAS', ativo: true };

const turno = (u: string, data: string, parcial: Partial<Turno> = {}): Turno => ({
  usuarioId: u,
  data,
  tipo: 'TRABALHO',
  inicio: '07:00',
  fim: '15:20',
  intervaloInicio: '11:00',
  intervaloFim: '12:00',
  setor: u === 'beto' ? 'ENTREGAS' : 'BALCAO',
  funcao: null,
  cobrindoUsuarioId: null,
  reforco: false,
  modeloNome: null,
  origem: 'AUTO',
  observacao: null,
  ...parcial,
});

describe('EscalaGrade (mapa de presença e folgas)', () => {
  const turnos = [turno('ana', '2026-12-07'), turno('ana', '2026-12-08', { tipo: 'FOLGA', inicio: null, fim: null, intervaloInicio: null, intervaloFim: null }), turno('beto', '2026-12-07')];

  it('mostra uma linha por pessoa com horário, folga e total de horas', () => {
    render(<EscalaGrade inicio="2026-12-07" fim="2026-12-13" colaboradores={[ana, beto]} turnos={turnos} conflitos={[]} onClicar={() => undefined} />);
    const tabela = within(screen.getByRole('table'));
    expect(tabela.getByText(/Ana/)).toBeInTheDocument();
    expect(tabela.getByText(/Beto/)).toBeInTheDocument();
    expect(tabela.getAllByText('07:00–15:20')).toHaveLength(2);
    expect(tabela.getByText('Folga')).toBeInTheDocument();
    expect(tabela.getAllByText('7h20').length).toBeGreaterThan(0);
  });

  it('avisa quando o dia tem conflito e informa o dia e a pessoa ao clicar', async () => {
    const aoClicar = vi.fn();
    const conflito: Conflito = { tipo: 'EXCESSO_HORAS_DIA', gravidade: 'ERRO', mensagem: 'x', data: '2026-12-07', usuarioId: 'ana' };
    render(<EscalaGrade inicio="2026-12-07" fim="2026-12-13" colaboradores={[ana, beto]} turnos={turnos} conflitos={[conflito]} onClicar={aoClicar} />);
    expect(screen.getAllByTitle('Conflito grave neste dia')).toHaveLength(1);
    await userEvent.click(within(screen.getByRole('table')).getByText('Folga'));
    expect(aoClicar).toHaveBeenCalledWith('ana', '2026-12-08');
  });

  it('filtra por setor', async () => {
    render(<EscalaGrade inicio="2026-12-07" fim="2026-12-13" colaboradores={[ana, beto]} turnos={turnos} conflitos={[]} onClicar={() => undefined} />);
    await userEvent.selectOptions(screen.getByLabelText('Setor'), 'ENTREGAS');
    const tabela = within(screen.getByRole('table'));
    expect(tabela.queryByText(/Ana/)).not.toBeInTheDocument();
    expect(tabela.getByText(/Beto/)).toBeInTheDocument();
  });
});

describe('EscalaCobertura', () => {
  // a API devolve 24 posições (índice = hora); fora do funcionamento é FECHADO
  const horas = (statuses: Array<'FALTA' | 'MINIMO' | 'ADEQUADA'>) =>
    Array.from({ length: 24 }, (_, hora) => {
      const status = statuses[hora - 7];
      return status ? { hora, presentes: status === 'FALTA' ? 0 : 2, minimo: 2, desejado: 2, status } : { hora, presentes: 0, minimo: 0, desejado: 0, status: 'FECHADO' as const };
    });
  const cobertura: CoberturaDia[] = [
    {
      data: '2026-12-07',
      porSetor: {
        BALCAO: horas(['FALTA', 'ADEQUADA']),
        WHATSAPP: horas(['MINIMO', 'MINIMO']),
        ENTREGAS: horas(['ADEQUADA', 'ADEQUADA']),
      },
    },
  ];

  it('resume as horas em falta e aponta onde ninguém está', () => {
    render(<EscalaCobertura cobertura={cobertura} />);
    expect(screen.getByText('1h em falta')).toBeInTheDocument();
    expect(screen.getByText(/Sem ninguém —/)).toBeInTheDocument();
    // aparece em "Sem ninguém" e em "Abaixo do mínimo"
    expect(screen.getAllByText(/Balcão: 07h–08h/)).toHaveLength(2);
  });
});

describe('EscalaConflitos', () => {
  const lista: Conflito[] = [
    { tipo: 'SEM_COBERTURA', gravidade: 'ERRO', mensagem: 'Sem ninguém no WhatsApp.' },
    { tipo: 'DIAS_CONSECUTIVOS', gravidade: 'AVISO', mensagem: 'Sete dias seguidos.' },
    { tipo: 'ABAIXO_CARGA', gravidade: 'INFO', mensagem: 'Abaixo da carga.' },
  ];

  it('filtra por gravidade', async () => {
    render(<EscalaConflitos conflitos={lista} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: /Grave \(1\)/ }));
    const itens = screen.getAllByRole('listitem');
    expect(itens).toHaveLength(1);
    expect(within(itens[0]).getByText(/Sem ninguém no WhatsApp/)).toBeInTheDocument();
  });

  it('comemora quando não há nada', () => {
    render(<EscalaConflitos conflitos={[]} />);
    expect(screen.getByText(/Nada por aqui/)).toBeInTheDocument();
  });
});

describe('regras de apoio das telas', () => {
  it('fimDoPeriodo: semana, quinzena e mês', () => {
    expect(fimDoPeriodo('SEMANAL', '2026-12-07')).toBe('2026-12-13');
    expect(fimDoPeriodo('QUINZENAL', '2026-12-07')).toBe('2026-12-20');
    expect(fimDoPeriodo('MENSAL', '2026-12-01')).toBe('2026-12-31');
    expect(fimDoPeriodo('MENSAL', '2026-01-31')).toBe('2026-02-27');
    expect(fimDoPeriodo('MENSAL', '2026-12-15')).toBe('2027-01-14');
  });

  it('horasDeFaixas lista as horas cheias de funcionamento (domingo em duas faixas)', () => {
    expect(horasDeFaixas([{ inicio: '08:00', fim: '12:00' }, { inicio: '15:00', fim: '20:00' }])).toEqual([8, 9, 10, 11, 15, 16, 17, 18, 19]);
  });

  it('janelaDaVisao: semana de segunda a domingo e mês fechando as semanas', () => {
    expect(janelaDaVisao('semana', '2026-12-09')).toEqual({ inicio: '2026-12-07', fim: '2026-12-13' });
    expect(janelaDaVisao('mes', '2026-12-15')).toEqual({ inicio: '2026-11-30', fim: '2027-01-03' });
  });

  it('escalaEmDestaque prefere a publicada que cobre hoje e ignora simulação e arquivada', () => {
    const base = { tipo: 'SEMANAL', versao: 1, criadoPorNome: null, aprovadaPorNome: null, publicadaEm: null, publicadaPorNome: null, publicadaComConflitos: false, criadoEm: '', atualizadoEm: '' } as const;
    const a = { ...base, id: 'a', nome: 'A', dataInicio: '2026-12-07', dataFim: '2026-12-13', status: 'PUBLICADA', simulacao: false } as const;
    const b = { ...base, id: 'b', nome: 'B', dataInicio: '2026-12-14', dataFim: '2026-12-20', status: 'RASCUNHO', simulacao: false } as const;
    const sim = { ...base, id: 's', nome: 'S', dataInicio: '2026-12-08', dataFim: '2026-12-14', status: 'RASCUNHO', simulacao: true } as const;
    const velha = { ...base, id: 'v', nome: 'V', dataInicio: '2026-11-30', dataFim: '2026-12-06', status: 'ARQUIVADA', simulacao: false } as const;
    expect(escalaEmDestaque([a, b, sim, velha], '2026-12-09')?.id).toBe('a');
    expect(escalaEmDestaque([a, b, sim, velha], '2026-12-14')?.id).toBe('b');
    expect(escalaEmDestaque([sim, velha], '2026-12-09')).toBeUndefined();
  });
});

describe('agenda desenhada do colaborador', () => {
  it('a janela cobre o funcionamento da loja e qualquer turno fora dele, em horas cheias', () => {
    expect(janelaDoDesenho([{ inicio: '07:00', fim: '21:00' }], [])).toEqual({ ini: 420, fim: 1260 });
    expect(janelaDoDesenho([{ inicio: '08:00', fim: '12:00' }], [turno('ana', '2026-12-07', { inicio: '06:30', fim: '22:20' })])).toEqual({ ini: 360, fim: 1380 });
    expect(janelaDoDesenho([], [])).toEqual({ ini: 420, fim: 1260 });
  });
});

describe('modelo de escala na tela', () => {
  it('o seletor oferece 5x2, 6x1 e 12x36, explica o escolhido e devolve a mudança', async () => {
    const aoMudar = vi.fn();
    render(<SeletorModelo id="m" rotulo="Modelo" valor="DOZE_TRINTA_SEIS" onChange={aoMudar} opcaoVazia="Cadastro de cada um" />);
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Cadastro de cada um', '5x2 (5 dias, 2 folgas)', '6x1 (6 dias, 1 folga)', '12x36']);
    expect(screen.getByText(/art. 59-A/)).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Modelo'), 'CINCO_DOIS');
    expect(aoMudar).toHaveBeenCalledWith('CINCO_DOIS');
  });

  it('os avisos trabalhistas só aparecem quando há o que avisar', () => {
    const { rerender } = render(<AvisosTrabalhistas avisos={[]} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    rerender(<AvisosTrabalhistas avisos={['Ana: precisa de acordo.']} />);
    expect(within(screen.getByRole('alert')).getByText('Ana: precisa de acordo.')).toBeInTheDocument();
  });
});

describe('garantia de cobertura e férias', () => {
  const horas = (vazias: number[]) => Array.from({ length: 24 }, (_, hora) => (hora >= 7 && hora < 21 ? { hora, presentes: vazias.includes(hora) ? 0 : 1, minimo: 1, desejado: 1, status: vazias.includes(hora) ? ('FALTA' as const) : ('MINIMO' as const) } : { hora, presentes: 0, minimo: 0, desejado: 0, status: 'FECHADO' as const }));
  const dia = (data: string, entregas: number[]): CoberturaDia => ({ data, porSetor: { BALCAO: horas([]), WHATSAPP: horas([]), ENTREGAS: horas(entregas) } });

  it('confirma quando os três setores têm alguém em todo o horário', () => {
    render(<GarantiaCobertura cobertura={[dia('2026-12-07', [])]} />);
    expect(screen.getByRole('status')).toHaveTextContent(/Cobertura garantida/);
  });

  it('aponta o setor e as horas sem ninguém, ignorando horas fechadas', () => {
    const cob = [dia('2026-12-07', [19, 20]), dia('2026-12-08', [7])];
    expect(horasSemNinguem(cob).find((h) => h.setor === 'ENTREGAS')).toEqual({ setor: 'ENTREGAS', horas: 3, dias: ['2026-12-07', '2026-12-08'] });
    expect(horasSemNinguem(cob).find((h) => h.setor === 'BALCAO')?.horas).toBe(0);
    render(<GarantiaCobertura cobertura={cob} />);
    const alerta = screen.getByRole('alert');
    expect(alerta).toHaveTextContent(/Entregas: 3h sem ninguém em 2 dia/);
    expect(alerta).not.toHaveTextContent(/Balcão:/);
  });

  it('resume o que aconteceu com as escalas depois de registrar férias', () => {
    expect(resumoDaReorganizacao({ reorganizadas: [{ id: '1', nome: 'Rascunho' }], publicadasAfetadas: [{ id: '2', nome: 'Publicada' }] })).toMatch(/reorganizada automaticamente: Rascunho.*Já publicada e não alterada: Publicada/);
    expect(resumoDaReorganizacao({ reorganizadas: [], publicadasAfetadas: [] })).toMatch(/Nenhuma escala existente/);
  });
});
