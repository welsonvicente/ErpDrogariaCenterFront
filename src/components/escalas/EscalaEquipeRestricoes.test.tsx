import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ColaboradorEscala } from '../../services/escalaService';

const { salvarColaborador, colaboradores } = vi.hoisted(() => ({ salvarColaborador: vi.fn(), colaboradores: vi.fn() }));

vi.mock('../../services/escalaService', async (original) => {
  const real = await original<typeof import('../../services/escalaService')>();
  return {
    ...real,
    escalaService: {
      ...real.escalaService,
      colaboradores,
      salvarColaborador,
      listarAusencias: vi.fn().mockResolvedValue([]),
      obterConfig: vi.fn().mockResolvedValue(null),
    },
  };
});

import { EscalaEquipe, PERFIL_INICIAL } from './EscalaEquipe';

const maria: ColaboradorEscala = { usuarioId: 'maria', nome: 'Maria', icone: '🧑‍⚕️', perfilAcesso: 'FUNCIONARIO', codigo: '7', escala: { ...PERFIL_INICIAL } };

describe('cadastro da escala: restrições individuais', () => {
  beforeEach(() => {
    salvarColaborador.mockReset().mockResolvedValue(undefined);
    colaboradores.mockReset().mockResolvedValue([maria]);
  });

  it('envia admissão, vínculo, domingo/feriado, almoço fixo e a indisponibilidade preenchida', async () => {
    const user = userEvent.setup();
    render(<EscalaEquipe onMudou={() => undefined} />);
    await user.click(await screen.findByRole('button', { name: 'Editar' }));

    await user.selectOptions(screen.getByLabelText('Vínculo'), 'APRENDIZ');
    expect(screen.getByText(/Lei 10.097/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Data de admissão'), '2026-12-10');
    await user.type(screen.getByLabelText('Almoço começa às (opcional)'), '12:00');
    await user.click(screen.getByLabelText(/Pode trabalhar aos domingos/));
    await user.click(screen.getByLabelText(/Pode trabalhar em feriados/));

    await user.click(screen.getByRole('button', { name: '+ Adicionar horário indisponível' }));
    const caixa = screen.getByLabelText('Das').closest('div')!.parentElement!.parentElement!;
    await user.click(within(caixa).getByLabelText('Seg'));
    await user.type(screen.getByLabelText('Motivo (opcional)'), 'Faculdade');

    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvarColaborador).toHaveBeenCalledTimes(1));
    const [id, perfil] = salvarColaborador.mock.calls[0];
    expect(id).toBe('maria');
    expect(perfil).toMatchObject({
      vinculo: 'APRENDIZ',
      dataAdmissao: '2026-12-10',
      intervaloInicioFixo: '12:00',
      trabalhaDomingo: false,
      trabalhaFeriado: false,
      indisponibilidades: [{ dias: [1], inicio: '07:00', fim: '09:00', motivo: 'Faculdade' }],
    });
  });

  it('avisa quando o vínculo é estágio e o modelo não é Estágio, e remove uma indisponibilidade', async () => {
    const user = userEvent.setup();
    render(<EscalaEquipe onMudou={() => undefined} />);
    await user.click(await screen.findByRole('button', { name: 'Editar' }));
    await user.selectOptions(screen.getByLabelText('Vínculo'), 'ESTAGIO');
    expect(screen.getByText(/troque o modelo de escala para “Estágio”/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '+ Adicionar horário indisponível' }));
    expect(screen.getByLabelText('Das')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remover' }));
    expect(screen.queryByLabelText('Das')).not.toBeInTheDocument();
  });
});
