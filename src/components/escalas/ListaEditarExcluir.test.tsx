import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Escala } from '../../services/escalaService';
import { escalaService } from '../../services/escalaService';
import { EscalaLista } from './EscalaLista';

const base = { tipo: 'MENSAL', dataInicio: '2027-01-01', dataFim: '2027-01-31', versao: 1, simulacao: false, publicadaComConflitos: false, criadoPorNome: 'Ana' } as const;
const rascunho = { ...base, id: 'e1', nome: 'Escala de janeiro', status: 'RASCUNHO' } as unknown as Escala;
const publicada = { ...base, id: 'e2', nome: 'Escala publicada', status: 'PUBLICADA' } as unknown as Escala;

function montar(lista: Escala[]) {
  vi.spyOn(escalaService, 'listar').mockResolvedValue(lista);
  vi.spyOn(escalaService, 'capacidade').mockRejectedValue(new Error('sem'));
  return render(<EscalaLista onAbrir={vi.fn()} versao={0} />);
}

describe('lista de escalas: editar, renomear e excluir', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('cada escala tem Editar (abre), Renomear e Excluir', async () => {
    const abrir = vi.fn();
    vi.spyOn(escalaService, 'listar').mockResolvedValue([rascunho]);
    vi.spyOn(escalaService, 'capacidade').mockRejectedValue(new Error('sem'));
    render(<EscalaLista onAbrir={abrir} versao={0} />);
    await userEvent.click(await screen.findByRole('button', { name: /Editar/ }));
    expect(abrir).toHaveBeenCalledWith('e1');
    expect(screen.getByRole('button', { name: 'Renomear Escala de janeiro' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir Escala de janeiro' })).toBeInTheDocument();
  });

  it('renomear envia o novo nome e recarrega a lista', async () => {
    const renomear = vi.spyOn(escalaService, 'renomear').mockResolvedValue({ ...rascunho, nome: 'Janeiro 2027' });
    montar([rascunho]);
    await userEvent.click(await screen.findByRole('button', { name: 'Renomear Escala de janeiro' }));
    const campo = screen.getByLabelText('Nome da escala');
    await userEvent.clear(campo);
    await userEvent.type(campo, 'Janeiro 2027');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }));
    await waitFor(() => expect(renomear).toHaveBeenCalledWith('e1', 'Janeiro 2027'));
    await waitFor(() => expect(escalaService.listar).toHaveBeenCalledTimes(2));
  });

  it('excluir pede confirmação e só apaga depois do clique', async () => {
    const excluir = vi.spyOn(escalaService, 'excluir').mockResolvedValue(undefined);
    montar([rascunho]);
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir Escala de janeiro' }));
    expect(excluir).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText(/não pode ser desfeito/)).toBeInTheDocument();
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Excluir de vez' }));
    await waitFor(() => expect(excluir).toHaveBeenCalledWith('e1'));
  });

  it('escala publicada: avisa que será arquivada antes e executa arquivar e depois excluir', async () => {
    const ordem: string[] = [];
    vi.spyOn(escalaService, 'arquivar').mockImplementation(async () => {
      ordem.push('arquivar');
      return {} as never;
    });
    vi.spyOn(escalaService, 'excluir').mockImplementation(async () => {
      ordem.push('excluir');
    });
    montar([publicada]);
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir Escala publicada' }));
    expect(screen.getByText(/Esta escala está publicada/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Arquivar e excluir' }));
    await waitFor(() => expect(ordem).toEqual(['arquivar', 'excluir']));
  });

  it('mostra o erro do servidor se não conseguir excluir', async () => {
    vi.spyOn(escalaService, 'excluir').mockRejectedValue(new Error('x'));
    montar([rascunho]);
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir Escala de janeiro' }));
    await userEvent.click(screen.getByRole('button', { name: 'Excluir de vez' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
