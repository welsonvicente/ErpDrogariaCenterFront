import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { estoqueService } from '../../services/estoqueService';
import type { ConexaoTrier } from '../../types/estoque';
import { SincronizarTrier } from './SincronizarTrier';

const ocioso = { situacao: 'OCIOSA', etapa: null, progresso: 0, iniciadaEm: null, terminouEm: null, erro: null } as const;
const conexao = (extra: Partial<ConexaoTrier> = {}): ConexaoTrier => ({
  configurado: true,
  urlBase: 'http://10.0.0.5:4647/sgfpod1',
  tokenSalvo: true,
  diasSemVenda: 90,
  diasEntradaRecente: 30,
  ultimaSincronizacaoEm: null,
  ultimoResultado: null,
  estado: { ...ocioso },
  ...extra,
});
const naoConfigurado = conexao({ configurado: false, urlBase: null, tokenSalvo: false });

describe('SincronizarTrier', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('sem conexão, oferece configurar; salva URL, token e dias e passa a mostrar "Sincronizar agora"', async () => {
    vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValue(naoConfigurado);
    const salvar = vi.spyOn(estoqueService, 'salvarConexaoTrier').mockResolvedValue(conexao());
    render(<SincronizarTrier />);

    await userEvent.click(await screen.findByRole('button', { name: 'Configurar conexão' }));
    await userEvent.type(screen.getByLabelText(/Endereço do servidor Trier/), 'http://10.0.0.5:4647/sgfpod1');
    await userEvent.type(screen.getByLabelText('Token de acesso'), 'segredo');
    await userEvent.clear(screen.getByLabelText(/Parado = sem venda/));
    await userEvent.type(screen.getByLabelText(/Parado = sem venda/), '60');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(salvar).toHaveBeenCalledWith({ urlBase: 'http://10.0.0.5:4647/sgfpod1', token: 'segredo', diasSemVenda: 60, diasEntradaRecente: 30 }));
    expect(await screen.findByRole('button', { name: 'Sincronizar agora' })).toBeInTheDocument();
    expect(screen.queryByDisplayValue('segredo')).not.toBeInTheDocument();
  });

  it('com token salvo, o campo pode ficar em branco (mantém) e o teste mostra o resultado', async () => {
    vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValue(conexao());
    const testar = vi.spyOn(estoqueService, 'testarConexaoTrier').mockResolvedValue({ ok: false, mensagem: 'O Trier recusou o token (acesso não autorizado).', produtoExemplo: null, tempoMs: 12 });
    const salvar = vi.spyOn(estoqueService, 'salvarConexaoTrier').mockResolvedValue(conexao({ diasSemVenda: 120 }));
    render(<SincronizarTrier />);

    await userEvent.click(await screen.findByRole('button', { name: 'Alterar conexão' }));
    expect(screen.getByLabelText('Token de acesso')).not.toBeRequired();
    await userEvent.click(screen.getByRole('button', { name: 'Testar conexão' }));
    expect(await screen.findByText(/recusou o token/)).toBeInTheDocument();
    expect(testar).toHaveBeenCalledWith({ urlBase: 'http://10.0.0.5:4647/sgfpod1', token: undefined });

    await userEvent.clear(screen.getByLabelText(/Parado = sem venda/));
    await userEvent.type(screen.getByLabelText(/Parado = sem venda/), '120');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith({ urlBase: 'http://10.0.0.5:4647/sgfpod1', token: undefined, diasSemVenda: 120, diasEntradaRecente: 30 }));
  });

  it('sincronizar: mostra o andamento, acompanha até concluir e recarrega os produtos', async () => {
    const rodando = { situacao: 'RODANDO', etapa: 'Lendo vendas (2 de 13 semanas)', progresso: 30, iniciadaEm: 'x', terminouEm: null, erro: null } as const;
    const concluida = conexao({
      estado: { situacao: 'CONCLUIDA', etapa: 'Concluída', progresso: 100, iniciadaEm: 'x', terminouEm: '2026-12-07T15:00:00.000Z', erro: null },
      ultimoResultado: { ok: true, mensagem: '42 produtos parados (sem venda há 90 dias).', em: '2026-12-07T15:00:00.000Z', novos: 40, atualizados: 2, saiuDoRelatorio: 1, vendasLidas: 1234, duracaoSegundos: 95 },
    });
    const obter = vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValueOnce(conexao()).mockResolvedValueOnce(conexao({ estado: { ...rodando } })).mockResolvedValue(concluida);
    const iniciar = vi.spyOn(estoqueService, 'sincronizarTrier').mockResolvedValue({ ...rodando });
    const aoConcluir = vi.fn();
    render(<SincronizarTrier aoConcluir={aoConcluir} intervaloMs={10} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Sincronizar agora' }));
    expect(iniciar).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Lendo vendas \(2 de 13 semanas\)/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sincronizar agora' })).not.toBeInTheDocument();

    expect(await screen.findByText(/40 novos, 2 atualizados, 1 saíram da lista/)).toBeInTheDocument();
    await waitFor(() => expect(aoConcluir).toHaveBeenCalledTimes(1));
    expect(obter.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('não recarrega nada por uma sincronização que já estava concluída ao abrir a tela', async () => {
    vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValue(
      conexao({ estado: { situacao: 'CONCLUIDA', etapa: 'Concluída', progresso: 100, iniciadaEm: 'x', terminouEm: '2026-12-07T10:00:00.000Z', erro: null } }),
    );
    const aoConcluir = vi.fn();
    render(<SincronizarTrier aoConcluir={aoConcluir} />);
    await screen.findByRole('button', { name: 'Sincronizar agora' });
    expect(aoConcluir).not.toHaveBeenCalled();
  });

  it('mostra o motivo quando a última sincronização falhou e avisa que nada mudou', async () => {
    vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValue(
      conexao({ ultimoResultado: { ok: false, mensagem: 'O Trier não devolveu nenhuma venda dos últimos 90 dias.', em: '2026-12-07T10:00:00.000Z' } }),
    );
    render(<SincronizarTrier />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/nenhuma venda.*Nada foi alterado/);
  });

  it('erro ao iniciar (ex.: já em andamento) aparece na tela', async () => {
    vi.spyOn(estoqueService, 'obterConexaoTrier').mockResolvedValue(conexao());
    vi.spyOn(estoqueService, 'sincronizarTrier').mockRejectedValue({ response: { data: { message: 'Já existe uma sincronização em andamento.' } } });
    render(<SincronizarTrier />);
    await userEvent.click(await screen.findByRole('button', { name: 'Sincronizar agora' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Já existe uma sincronização em andamento.');
  });
});
