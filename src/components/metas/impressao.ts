/** PDF de fechamento (no modelo da folha usada na loja) e planilha Excel. */
import type { MesDeMetas, PessoaDoMes } from '../../services/metasService';
import { ROTULO_NIVEL } from '../../services/metasService';
import { nomeDoMes, numeroBr } from './comum';

const valor = (v: number | null) => (v === null ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

export type LinhaDaCaixa = [rotulo: string, meta: string, atingido: string, recebe: string];

/** O conteúdo de uma caixa: meta, comissão, campanhas, bônus/contribuição e o total. */
export function caixaDe(p: PessoaDoMes, mes: MesDeMetas): { titulo: string; linhas: LinhaDaCaixa[]; total: string } {
  const linhas: LinhaDaCaixa[] = [];
  if (p.funcao === 'VENDEDOR') {
    const chave = p.nivel?.toLowerCase() as 'verde' | 'ouro' | 'diamante' | undefined;
    linhas.push(chave && p.metas ? [`META ${p.nivel}`, valor(p.metas[chave]), valor(p.venda), valor(p.premioMeta)] : ['META', '', '', '']);
    linhas.push(['COMISSÃO', '', valor(p.comissaoBase), valor(p.comissao)]);
    for (const c of p.campanhas) if (c.premio > 0) linhas.push([c.nome.replace(/^campanha\s+(de\s+)?/i, '').toUpperCase(), '', mes.campanhas.find((x) => x.id === c.id)?.criterio === 'VALOR' ? valor(c.pontos) : numeroBr(c.pontos), valor(c.premio)]);
    if (p.bonus > 0) linhas.push(['BÔNUS DIAMANTE', '', valor(p.excedente), valor(p.bonus)]);
  }
  if (p.funcao === 'GESTOR') {
    const chave = mes.loja.nivel?.toLowerCase() as 'verde' | 'ouro' | 'diamante' | undefined;
    linhas.push([chave ? `META DA LOJA (${ROTULO_NIVEL[mes.loja.nivel!].toUpperCase()})` : 'META DA LOJA', chave && mes.loja.metas ? valor(mes.loja.metas[chave]) : '', valor(mes.loja.venda), valor(p.premioLoja)]);
  }
  if (p.contribuicao > 0) linhas.push(['CONTRIBUIÇÃO', '', '', valor(p.contribuicao)]);
  const primeiro = p.nome.toUpperCase();
  return { titulo: p.funcao === 'GESTOR' ? `${primeiro} (GESTOR)` : primeiro, linhas, total: valor(p.total) };
}

const LINHAS_FIXAS = 4; // todas as caixas com a mesma altura, para recortar

/** A4 deitado, duas colunas de caixas; uma caixa nunca é cortada entre páginas. */
export async function gerarPdf(mes: MesDeMetas, pessoaId?: string) {
  const [{ default: JsPdf }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new JsPdf({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  // o gestor vai por último, como na folha feita à mão
  const pessoas = mes.pessoas.filter((p) => p.noFechamento && (!pessoaId || p.id === pessoaId)).sort((a, b) => Number(a.funcao === 'GESTOR') - Number(b.funcao === 'GESTOR'));
  const caixas = pessoas.map((p) => caixaDe(p, mes));

  const margem = 10;
  const vao = 10;
  const largura = (297 - margem * 2 - vao) / 2;
  const alturaLinha = 6.4;
  const linhasPorCaixa = Math.max(LINHAS_FIXAS, ...caixas.map((c) => c.linhas.length));
  const alturaCaixa = alturaLinha * (linhasPorCaixa + 2);
  const titulo = `COMISSÃO E PRÊMIOS - ${nomeDoMes(mes.competencia).toUpperCase()}`;
  const cabecalho = () => {
    doc.setFont('helvetica', 'bold').setFontSize(14).text(titulo, 297 / 2, 12, { align: 'center' });
  };

  cabecalho();
  let y = 17;
  caixas.forEach((caixa, i) => {
    const coluna = i % 2;
    if (coluna === 0 && i > 0) {
      y += alturaCaixa + 6;
      if (y + alturaCaixa > 210 - margem) {
        doc.addPage();
        cabecalho();
        y = 17;
      }
    }
    const linhas = [...caixa.linhas];
    while (linhas.length < linhasPorCaixa) linhas.push(['', '', '', '']);
    autoTable(doc, {
      startY: y,
      margin: { left: margem + coluna * (largura + vao), top: 0, bottom: 0 },
      tableWidth: largura,
      theme: 'grid',
      pageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: 1.2, minCellHeight: alturaLinha, textColor: 0, lineColor: 0, lineWidth: 0.25, overflow: 'ellipsize', valign: 'middle' },
      headStyles: { fillColor: [214, 227, 188], textColor: 0, fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0: { cellWidth: largura * 0.37, fontStyle: 'bold' }, 1: { halign: 'right', cellWidth: largura * 0.21 }, 2: { halign: 'right', cellWidth: largura * 0.21 }, 3: { halign: 'right', cellWidth: largura * 0.21 } },
      head: [[caixa.titulo, 'META', 'ATINGIDO', 'RECEBE']],
      body: [...linhas, ['TOTAL:', '', '', caixa.total]],
      didParseCell: (d) => {
        if (d.section === 'body' && d.row.index === linhas.length) {
          d.cell.styles.fontStyle = 'bold';
          if (d.column.index === 3) d.cell.styles.fillColor = [255, 255, 0];
        }
      },
    });
  });

  const nome = pessoaId ? `-${pessoas[0]?.nome.split(' ')[0].toLowerCase()}` : '';
  doc.save(`comissao-e-premios-${mes.competencia}${nome}.pdf`);
}

export async function gerarExcel(mes: MesDeMetas) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const aba = (nome: string, cabecalho: string[], linhas: (string | number | null)[][], colunasDeDinheiro: number[]) => {
    const ws = wb.addWorksheet(nome);
    ws.addRow(cabecalho).font = { bold: true };
    linhas.forEach((l) => ws.addRow(l));
    ws.columns.forEach((c, i) => {
      c.width = i === 0 ? 34 : 18;
      if (colunasDeDinheiro.includes(i)) c.numFmt = '#,##0.00';
    });
    return ws;
  };
  const noFechamento = mes.pessoas.filter((p) => p.noFechamento);
  const t = mes.totais;

  aba(
    'Pagamento',
    ['Vendedor', 'Comissão', 'Prêmio da meta', 'Bônus acima da Diamante', 'Campanhas', 'Prêmio meta da loja', 'Contribuição', 'TOTAL A PAGAR', 'Já pago', 'Falta pagar'],
    [
      ...noFechamento.map((p) => [p.nome, p.comissao ?? 0, p.premioMeta, p.bonus, p.premioCampanhas, p.premioLoja, p.contribuicao, p.total, Math.round((p.total - p.aPagar) * 100) / 100, p.aPagar]),
      ['TOTAL', t.comissao, t.premioMeta, t.bonus, t.campanhas, t.premioLoja, t.contribuicao, t.total, t.pago, t.aPagar],
    ],
    [1, 2, 3, 4, 5, 6, 7, 8, 9],
  ).lastRow!.font = { bold: true };

  aba(
    'Metas',
    ['Vendedor', 'Vendeu', 'Meta Verde', 'Meta Ouro', 'Meta Diamante', 'Nível', 'Prêmio', 'Acima da Diamante', 'Bônus'],
    [
      ...mes.pessoas.filter((p) => p.funcao === 'VENDEDOR').map((p) => [p.nome, p.venda, p.metas?.verde ?? null, p.metas?.ouro ?? null, p.metas?.diamante ?? null, p.nivel ? ROTULO_NIVEL[p.nivel] : '', p.premioMeta, p.excedente, p.bonus]),
      ['LOJA', mes.loja.venda, mes.loja.metas?.verde ?? null, mes.loja.metas?.ouro ?? null, mes.loja.metas?.diamante ?? null, mes.loja.nivel ? ROTULO_NIVEL[mes.loja.nivel] : '', mes.loja.premio, null, null],
    ],
    [1, 2, 3, 4, 6, 7, 8],
  );

  aba(
    'Campanhas',
    ['Vendedor', 'Campanha', 'Unidades', 'Valor vendido', 'Colocação', 'Prêmio'],
    mes.campanhas.flatMap((c) => c.ranking.map((r) => [r.nome, c.nome, r.produtos.reduce((s, x) => s + x.quantidade, 0), Math.round(r.produtos.reduce((s, x) => s + x.valor, 0) * 100) / 100, r.posicao, r.premio])),
    [3, 5],
  );

  aba(
    'Comissão',
    ['Vendedor', 'Base de comissão', 'Comissão'],
    mes.pessoas.filter((p) => p.funcao === 'VENDEDOR').map((p) => [p.nome, p.comissaoBase, p.comissao]),
    [1, 2],
  );

  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `pagamento-comissao-e-premios-${mes.competencia}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
