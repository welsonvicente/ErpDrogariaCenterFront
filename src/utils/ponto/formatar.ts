const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** "2026-11-10" → "10/11 (ter)". */
export function formatarDia(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number);
  const semana = DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')} (${semana})`;
}

/** "2026-11" → "novembro de 2026". */
export function formatarMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, 1)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** O mês atual no formato do campo <input type="month">. */
export function mesAtual(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
}

/** Valor para <input type="datetime-local"> (hora local do navegador). */
export function agoraParaCampo(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** "2026-11-10T08:00" (hora local do navegador) → ISO com o fuso, para o servidor. */
export function campoParaIso(valor: string): string {
  return new Date(valor).toISOString();
}

/** Escapa uma célula de CSV (separador ;). */
export function celulaCsv(valor: string | number): string {
  const texto = String(valor);
  return /[;"\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}
