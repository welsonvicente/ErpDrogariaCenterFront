import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ResumoColaborador, Turno } from '../../services/escalaService';
import { resumoDaReorganizacao } from './AusenciasModal';
import { EscalaCalendario } from './EscalaCalendario';
import { EscalaGrade } from './EscalaGrade';

const ana: ResumoColaborador = { usuarioId: 'ana', nome: 'Ana', icone: '🧑‍⚕️', cargo: 'Balconista', setorPrincipal: 'BALCAO', ativo: true };
const turno = (data: string, tipo: Turno['tipo'] = 'TRABALHO'): Turno => ({ usuarioId: 'ana', data, tipo, inicio: tipo === 'TRABALHO' ? '07:00' : null, fim: tipo === 'TRABALHO' ? '15:20' : null, intervaloInicio: null, intervaloFim: null, setor: tipo === 'TRABALHO' ? 'BALCAO' : null, funcao: null, cobrindoUsuarioId: null, reforco: false, modeloNome: null, origem: 'AUTO', observacao: null });

const calendario = (extra: object = {}) => (
  <EscalaCalendario inicio="2026-12-07" fim="2026-12-13" colaboradores={[ana]} turnos={[turno('2026-12-08'), turno('2026-12-09', 'FOLGA')]} onFecharDia={vi.fn().mockResolvedValue(undefined)} onReabrirDia={vi.fn().mockResolvedValue(undefined)} {...extra} />
);

describe('loja fechada num dia (calendário)', () => {
  it('ao clicar no dia, oferece fechar a loja, pede o motivo e chama a reorganização', async () => {
    const fechar = vi.fn().mockResolvedValue(undefined);
    render(calendario({ onFecharDia: fechar }));
    await userEvent.click(screen.getByRole('button', { name: /Ter 08\/12|08\/12/ }));
    await userEvent.click(screen.getByRole('button', { name: /A loja estará fechada neste dia/ }));
    await userEvent.type(screen.getByLabelText('Motivo (opcional)'), 'Inventário');
    await userEvent.click(screen.getByRole('button', { name: 'Fechar a loja e reorganizar' }));
    await waitFor(() => expect(fechar).toHaveBeenCalledWith('2026-12-08', 'Inventário'));
  });

  it('dia fechado mostra o cadeado e o motivo, e oferece reabrir', async () => {
    const reabrir = vi.fn().mockResolvedValue(undefined);
    render(calendario({ diasFechados: new Map([['2026-12-09', 'Feriado']]), onReabrirDia: reabrir }));
    expect(screen.getByText('🔒 Loja fechada: Feriado')).toBeInTheDocument();
    await userEvent.click(screen.getByText('🔒 Loja fechada: Feriado'));
    expect(screen.getByText(/A loja está fechada neste dia/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Reabrir a loja neste dia/ }));
    await waitFor(() => expect(reabrir).toHaveBeenCalledWith('2026-12-09'));
  });

  it('sem os botões (escala arquivada), o detalhe do dia não oferece fechar a loja', async () => {
    render(calendario({ onFecharDia: undefined, onReabrirDia: undefined }));
    await userEvent.click(screen.getByRole('button', { name: /08\/12/ }));
    expect(screen.queryByRole('button', { name: /A loja estará fechada/ })).not.toBeInTheDocument();
  });

  it('mostra o erro do servidor se não conseguir fechar', async () => {
    render(calendario({ onFecharDia: vi.fn().mockRejectedValue(new Error('x')) }));
    await userEvent.click(screen.getByRole('button', { name: /08\/12/ }));
    await userEvent.click(screen.getByRole('button', { name: /A loja estará fechada neste dia/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Fechar a loja e reorganizar' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});

describe('mapa de presença', () => {
  it('marca o dia fechado com cadeado e a legenda fica em três grupos', () => {
    render(<EscalaGrade inicio="2026-12-07" fim="2026-12-13" colaboradores={[ana]} turnos={[turno('2026-12-08')]} conflitos={[]} diasFechados={new Map([['2026-12-09', null]])} onClicar={() => undefined} />);
    expect(screen.getByRole('columnheader', { name: /🔒/ })).toBeInTheDocument();
    for (const grupo of ['Cores do mapa', 'Setor do dia', 'Marcas']) expect(screen.getByLabelText(grupo)).toBeInTheDocument();
    const setores = screen.getByLabelText('Setor do dia');
    expect(setores).toHaveTextContent('BalcãoWhatsAppEntregas');
  });
});

describe('resumoDaReorganizacao', () => {
  it('conta as escalas publicadas ajustadas só no dia fechado', () => {
    const texto = resumoDaReorganizacao({ reorganizadas: [], publicadasAfetadas: [], publicadasAjustadas: [{ id: '1', nome: 'Escala 07/12 a 13/12', pessoas: 6 }] });
    expect(texto).toMatch(/ajustada só nesse dia.*Escala 07\/12 a 13\/12 \(6 pessoa\(s\)\)/);
  });
});
