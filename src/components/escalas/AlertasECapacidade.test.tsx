import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CapacidadeEquipe, Conflito, ResumoColaborador } from '../../services/escalaService';
import { escalaService } from '../../services/escalaService';
import { AlertasSimples } from './AlertasSimples';
import { EscalaCapacidade } from './EscalaCapacidade';
import { GarantiaCobertura } from './GarantiaCobertura';

const maria: ResumoColaborador = { usuarioId: 'maria', nome: 'Maria', icone: '🙂', cargo: 'Balconista', setorPrincipal: 'BALCAO', ativo: true };

const faltaBalcao = (data: string): Conflito => ({ tipo: 'COBERTURA_INSUFICIENTE', gravidade: 'ERRO', data, setor: 'BALCAO', deHora: 7, ateHora: 9, falta: 1, exigido: 2, mensagem: 'x' });

describe('AlertasSimples', () => {
  it('mostra o aviso em linguagem simples e abre os detalhes e a dica', async () => {
    render(<AlertasSimples conflitos={[faltaBalcao('2026-12-07'), faltaBalcao('2026-12-08')]} colaboradores={[maria]} />);
    expect(screen.getByText('1 ponto(s) para você olhar')).toBeInTheDocument();
    expect(screen.getByText('Balcão com menos de 2 pessoas a partir das 07h, em 2 dias')).toBeInTheDocument();
    expect(screen.getByText(/Das 07h às 09h: falta 1/)).toBeInTheDocument();
    expect(screen.getByText(/Dê a função Balcão a mais alguém/)).toBeInTheDocument();
  });

  it('esconde os avisos menores até pedir, e leva para a lista completa', async () => {
    const aoVerTodos = vi.fn();
    const abaixo: Conflito = { tipo: 'ABAIXO_CARGA', gravidade: 'INFO', usuarioId: 'maria', data: '2026-12-07', minutos: 38 * 60, referenciaMin: 42 * 60, mensagem: 'y' };
    render(<AlertasSimples conflitos={[faltaBalcao('2026-12-07'), abaixo]} colaboradores={[maria]} onVerTodos={aoVerTodos} />);
    expect(screen.queryByText(/com menos horas que a carga/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Mostrar 1 aviso/ }));
    expect(screen.getByText('1 pessoa com menos horas que a carga na semana')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ver a lista completa' }));
    expect(aoVerTodos).toHaveBeenCalled();
  });

  it('não mostra nada quando não há o que corrigir (a faixa verde da cobertura já fala)', () => {
    const { container } = render(<AlertasSimples conflitos={[]} colaboradores={[maria]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('GarantiaCobertura pode esconder a faixa de falta quando os alertas já explicam', () => {
    const cobertura = [{ data: '2026-12-07', porSetor: { BALCAO: [{ hora: 7, presentes: 0, minimo: 1, desejado: 1, status: 'FALTA' as const }], WHATSAPP: [], ENTREGAS: [] } }];
    const { container } = render(<GarantiaCobertura cobertura={cobertura} ocultarFalta />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('EscalaCapacidade', () => {
  const resposta = (extra: Partial<CapacidadeEquipe> = {}): CapacidadeEquipe => ({
    inicio: '2026-12-07',
    fim: '2026-12-13',
    dias: 7,
    pessoas: 3,
    demandaMin: 372 * 60,
    capacidadeMin: 132 * 60,
    faltaMin: 240 * 60,
    pessoasQueFaltam: 6,
    veredicto: 'INSUFICIENTE',
    resumo: 'A equipe não dá conta: a loja exige 372h.',
    setores: [{ setor: 'BALCAO', demandaMin: 186 * 60, capacidadeMin: 88 * 60, pessoas: 2, picoSimultaneo: 2, diasNecessarios: 20, diasDisponiveis: 12, veredicto: 'INSUFICIENTE', mensagem: 'Balcão: faltam 98h.' }],
    observacoes: ['Maria (7 dia(s) fora) tem férias.'],
    ...extra,
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('pergunta ao servidor e mostra o veredito, o resumo e os detalhes por setor', async () => {
    const espiao = vi.spyOn(escalaService, 'capacidade').mockResolvedValue(resposta());
    render(<EscalaCapacidade inicio="2026-12-07" fim="2026-12-13" modelo="CINCO_DOIS" />);
    expect(await screen.findByText(/Não dá conta\./)).toBeInTheDocument();
    expect(espiao).toHaveBeenCalledWith('2026-12-07', '2026-12-13', 'CINCO_DOIS');
    expect(screen.getByText('A equipe não dá conta: a loja exige 372h.')).toBeInTheDocument();
    expect(screen.getByText(/Maria \(7 dia\(s\) fora\)/)).toBeInTheDocument();
    expect(screen.queryByText('Balcão: faltam 98h.')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ver por setor' }));
    expect(screen.getByText('Balcão: faltam 98h.')).toBeInTheDocument();
  });

  it('mostra "Dá conta" quando sobra gente e avisa se a consulta falhar', async () => {
    vi.spyOn(escalaService, 'capacidade').mockResolvedValueOnce(resposta({ veredicto: 'FOLGADA', faltaMin: 0, pessoasQueFaltam: 0, resumo: 'A equipe dá conta com folga.', observacoes: [] }));
    const { unmount } = render(<EscalaCapacidade inicio="2026-12-07" fim="2026-12-13" />);
    expect(await screen.findByText(/Dá conta\./)).toBeInTheDocument();
    unmount();
    vi.spyOn(escalaService, 'capacidade').mockRejectedValueOnce(new Error('falhou'));
    render(<EscalaCapacidade inicio="2026-12-07" fim="2026-12-13" />);
    await waitFor(() => expect(screen.getByText(/Não consegui conferir a equipe agora/)).toBeInTheDocument());
  });
});
