import { useEffect, useState } from 'react';
import type { Nivel } from '../../services/metasService';
import { ROTULO_NIVEL } from '../../services/metasService';

export const dinheiro = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const numeroBr = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const NOMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (competencia: string) => {
  const [ano, mes] = competencia.split('-').map(Number);
  return `${NOMES[mes - 1]}/${ano}`;
};
export const mensagemDeErro = (erro: unknown, padrao: string) => (erro as { response?: { data?: { message?: string } } })?.response?.data?.message ?? padrao;

/** "1.234,56" → 1234.56; vazio → null; texto inválido → undefined. */
export function lerValor(texto: string): number | null | undefined {
  const limpo = texto.replace(/R\$|\s/g, '');
  if (!limpo) return null;
  // com vírgula, o ponto é separador de milhar; sem vírgula, "1.234" também é milhar
  const normal = limpo.includes(',') ? limpo.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(limpo) ? limpo.replace(/\./g, '') : limpo;
  const v = Number(normal);
  return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : undefined;
}

const formatar = (v: number | null) => (v === null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Campo de valor que grava ao sair (ou Enter) e só se mudou. */
export function CampoValor({ rotulo, valor, aoGravar, disabled, placeholder }: { rotulo: string; valor: number | null; aoGravar: (v: number | null) => void; disabled?: boolean; placeholder?: string }) {
  const [texto, setTexto] = useState(formatar(valor));
  useEffect(() => setTexto(formatar(valor)), [valor]);
  const sair = () => {
    const novo = lerValor(texto);
    if (novo === undefined) setTexto(formatar(valor));
    else if (novo !== valor) aoGravar(novo);
  };
  return (
    <label className="mt-campo">
      <span>{rotulo}</span>
      <input inputMode="decimal" value={texto} disabled={disabled} placeholder={placeholder} onChange={(e) => setTexto(e.target.value)} onBlur={sair} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  );
}

export function SeloNivel({ nivel }: { nivel: Nivel | null }) {
  return <span className={`mt-selo ${nivel?.toLowerCase() ?? ''}`}>{nivel ? ROTULO_NIVEL[nivel] : 'Sem meta batida'}</span>;
}
