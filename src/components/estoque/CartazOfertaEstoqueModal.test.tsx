import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ProdutoAnalisado } from '../../utils/estoqueAnalise';
import { CartazOfertaEstoqueModal, precoDeAgoraSugerido } from './CartazOfertaEstoqueModal';

const produto = (id: string, nome: string, precoVenda: number | null, custo: number | null): ProdutoAnalisado => ({ id, produto: nome, codigoBarras: null, precoVenda, custoUnitario: custo }) as unknown as ProdutoAnalisado;

describe('CartazOfertaEstoqueModal', () => {
  const produtos = [produto('1', 'DIPIRONA 500MG 10CP', 10, 4), produto('2', 'SHAMPOO X 200ML', null, 8)];

  it('já vem tudo preenchido: descrição, preço de antes e preço de agora sugerido (sem pedir nada)', () => {
    render(<CartazOfertaEstoqueModal produtos={produtos} onFechar={() => {}} />);
    expect(screen.getAllByLabelText('Descrição')[0]).toHaveValue('DIPIRONA 500MG 10CP');
    expect(screen.getAllByLabelText('Preço de antes')[0]).toHaveValue('10,00');
    expect(screen.getAllByLabelText('Preço de antes')[1]).toHaveValue('');
    // 20% de desconto sobre 10,00 = 8,00; custo 4 → piso 5 (margem 20%) não atrapalha
    expect(screen.getAllByLabelText('Preço de agora')[0]).toHaveValue('8,00');
    expect(screen.getAllByLabelText('Preço de agora')[1]).toHaveValue('');
    expect(screen.getByText('Falta o preço de antes.')).toBeInTheDocument();
    expect(screen.getByLabelText('Prévia da folha de cartazes')).toBeInTheDocument();
  });

  it('o desconto em % calcula o preço de agora dos produtos que têm preço de antes', () => {
    render(<CartazOfertaEstoqueModal produtos={produtos} onFechar={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('Ex.: 30'), { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calcular preço de agora' }));
    expect(screen.getAllByLabelText('Preço de agora')[0]).toHaveValue('7,00');
    expect(screen.getAllByLabelText('Preço de agora')[1]).toHaveValue('');
  });

  it('a sugestão automática respeita a margem mínima e não sugere quando não há folga', () => {
    expect(precoDeAgoraSugerido(10, 4, 20)).toBe(8);
    expect(precoDeAgoraSugerido(10, 9, 20)).toBeNull(); // piso 11,25 ≥ preço de antes
    expect(precoDeAgoraSugerido(10, 7, 20)).toBe(8.75); // piso 8,75 > 8,00
    expect(precoDeAgoraSugerido(10, null, 20)).toBe(8);
    expect(precoDeAgoraSugerido(null, 4, 20)).toBeNull();
  });

  it('avisa quando o preço de agora não é menor que o de antes e quando fica abaixo do custo', () => {
    render(<CartazOfertaEstoqueModal produtos={produtos} onFechar={() => {}} />);
    const agora = screen.getAllByLabelText('Preço de agora')[0];
    fireEvent.change(agora, { target: { value: '12,00' } });
    expect(screen.getByText('O preço de agora precisa ser menor que o de antes.')).toBeInTheDocument();
    fireEvent.change(agora, { target: { value: '3,50' } });
    expect(screen.getByText(/abaixo do custo/)).toBeInTheDocument();
  });

  it('dá para tirar um produto da lista', () => {
    render(<CartazOfertaEstoqueModal produtos={produtos} onFechar={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tirar SHAMPOO X 200ML' }));
    expect(screen.getAllByLabelText('Descrição')).toHaveLength(1);
  });
});
