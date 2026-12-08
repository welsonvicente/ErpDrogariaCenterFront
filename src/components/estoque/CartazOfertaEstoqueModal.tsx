import { useEffect, useMemo, useRef, useState } from 'react';
import { baixarArquivoDireto } from '../../utils/compartilharArquivo';
import { descricaoDoProduto } from '../../utils/cartazPersistencia';
import { CARTAZES_POR_FOLHA_OPCOES, desenharFolhaOfertas, htmlParaImpressao, layoutFolhaOferta, pdfDasFolhas, type OfertaCartaz } from '../../utils/cartazOfertaEngine';
import type { ProdutoAnalisado } from '../../utils/estoqueAnalise';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { parseValorBr } from '../../utils/money';
import { Modal } from './Elementos';

const FUNDO_OFICIAL = '/oferta-background.png';

interface Linha {
  id: string;
  nome: string;
  /** Preço de antes ("De") e de agora ("Por"), como digitados (formato brasileiro). */
  de: string;
  por: string;
  custo: number | null;
}

const ROTULO_TAMANHO: Record<number, string> = { 1: '1 por folha', 2: '2 por folha', 4: '4 por folha', 6: '6 por folha', 8: '8 por folha', 9: '9 por folha', 10: '10 por folha', 12: '12 por folha' };

/** Quantos por folha cabem bem para essa quantidade de produtos (o gerente pode mudar). */
function porFolhaSugerido(n: number): number {
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n <= 4) return 4;
  if (n <= 6) return 6;
  return 8;
}

/** Desconto sugerido de largada, quando a gestão não escolhe outro. */
export const DESCONTO_PADRAO_PCT = 20;

const arredondar = (n: number) => Math.round(n * 100) / 100;

/**
 * Preço de agora sugerido: o desconto padrão sobre o preço de antes, sem deixar a margem cair abaixo da mínima.
 * Sem custo cadastrado vale o desconto cheio. Sem folga de margem (preço mínimo ≥ preço de antes), não sugere nada.
 */
export function precoDeAgoraSugerido(de: number | null, custo: number | null, margemMinimaPct: number, descontoPct = DESCONTO_PADRAO_PCT): number | null {
  if (de === null || de <= 0) return null;
  const comDesconto = arredondar(de * (1 - descontoPct / 100));
  if (custo === null || custo <= 0 || margemMinimaPct >= 100) return comDesconto;
  const piso = Math.ceil((custo / (1 - margemMinimaPct / 100)) * 100) / 100;
  const sugerido = Math.max(comDesconto, piso);
  return sugerido < de ? sugerido : null;
}

const numero = (texto: string): number | null => {
  if (!texto.trim()) return null;
  const n = parseValorBr(texto);
  return Number.isFinite(n) ? n : null;
};
const emTexto = (n: number | null | undefined): string => (n === null || n === undefined ? '' : n.toFixed(2).replace('.', ','));

/**
 * Cartaz de oferta direto do Estoque parado: com os produtos selecionados, já vem tudo preenchido — descrição, preço de antes
 * (o preço de venda que a planilha/Trier trouxe) e um preço de agora sugerido. Nada precisa ser digitado; a gestão só mexe se quiser.
 */
export function CartazOfertaEstoqueModal({ produtos, margemMinimaPct = 20, onFechar }: { produtos: ProdutoAnalisado[]; margemMinimaPct?: number; onFechar: () => void }) {
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    produtos.map((p) => ({
      id: p.id,
      nome: descricaoDoProduto(p.produto, p.codigoBarras),
      de: emTexto(p.precoVenda),
      por: emTexto(precoDeAgoraSugerido(p.precoVenda, p.custoUnitario, margemMinimaPct)),
      custo: p.custoUnitario,
    })),
  );
  const [porFolha, setPorFolha] = useState(() => porFolhaSugerido(produtos.length));
  const [pagina, setPagina] = useState(0);
  const [desconto, setDesconto] = useState('');
  const [fundo, setFundo] = useState<HTMLImageElement | null>(null);
  const [erro, setErro] = useState('');
  const [gerando, setGerando] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setFundo(img);
    img.onerror = () => setErro('Não foi possível carregar o modelo do cartaz.');
    img.src = FUNDO_OFICIAL;
  }, []);

  /** Cada linha: o que falta para sair no cartaz (nome e os dois preços, com o de agora menor que o de antes). */
  const avisos = useMemo(
    () =>
      linhas.map((l) => {
        const de = numero(l.de);
        const por = numero(l.por);
        if (!l.nome.trim()) return { bloqueia: true, texto: 'Falta a descrição.' };
        if (de === null || de <= 0) return { bloqueia: true, texto: 'Falta o preço de antes.' };
        if (por === null || por <= 0) return { bloqueia: true, texto: 'Sem folga de margem para sugerir o preço de agora: informe um.' };
        if (por >= de) return { bloqueia: true, texto: 'O preço de agora precisa ser menor que o de antes.' };
        if (l.custo !== null && por < l.custo) return { bloqueia: false, texto: `Atenção: abaixo do custo (${fmtMoeda(l.custo)}).` };
        return null;
      }),
    [linhas],
  );

  const prontas: OfertaCartaz[] = useMemo(
    () => linhas.filter((_, i) => !avisos[i]?.bloqueia).map((l) => ({ produto: l.nome.trim(), precoAntigo: l.de, preco: l.por })),
    [linhas, avisos],
  );
  const totalPaginas = Math.max(1, Math.ceil(prontas.length / porFolha));
  const paginaValida = Math.min(pagina, totalPaginas - 1);

  useEffect(() => {
    if (fundo && canvasRef.current && prontas.length > 0) desenharFolhaOfertas(canvasRef.current, fundo, prontas.slice(paginaValida * porFolha, (paginaValida + 1) * porFolha), porFolha);
  }, [fundo, prontas, porFolha, paginaValida]);

  const mudar = (id: string, campo: 'nome' | 'de' | 'por', valor: string) => setLinhas((atual) => atual.map((l) => (l.id === id ? { ...l, [campo]: valor } : l)));

  function aplicarDesconto() {
    const pct = numero(desconto);
    if (pct === null || pct <= 0 || pct >= 100) return setErro('Informe um desconto entre 0 e 100%.');
    setErro('');
    setLinhas((atual) =>
      atual.map((l) => {
        const de = numero(l.de);
        return de && de > 0 ? { ...l, por: emTexto(arredondar(de * (1 - pct / 100))) } : l;
      }),
    );
  }

  function folhas(): HTMLCanvasElement[] {
    return Array.from({ length: totalPaginas }, (_, i) => {
      const canvas = document.createElement('canvas');
      desenharFolhaOfertas(canvas, fundo!, prontas.slice(i * porFolha, (i + 1) * porFolha), porFolha);
      return canvas;
    });
  }

  async function pdf() {
    if (!fundo || prontas.length === 0) return;
    setGerando('pdf');
    setErro('');
    try {
      await baixarArquivoDireto(await pdfDasFolhas(folhas()), `cartazes-oferta-estoque-${prontas.length}-itens.pdf`, 'application/pdf');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível gerar o PDF.');
    } finally {
      setGerando('');
    }
  }

  /** Imprime direto em A4 (a orientação vem do layout), como no gerador de cartazes. */
  async function imprimir() {
    if (!fundo || prontas.length === 0) return;
    setGerando('imprimir');
    setErro('');
    try {
      const imagens = folhas().map((c) => c.toDataURL('image/jpeg', 0.96));
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
      document.body.appendChild(iframe);
      const doc = iframe.contentDocument;
      const janela = iframe.contentWindow;
      if (!doc || !janela) throw new Error('Não foi possível preparar a impressão.');
      doc.open();
      doc.write(htmlParaImpressao(imagens, layoutFolhaOferta(porFolha).orientacao));
      doc.close();
      await Promise.all(Array.from(doc.images).map((img) => (img.complete ? Promise.resolve() : new Promise<void>((resolve) => { img.onload = img.onerror = () => resolve(); }))));
      janela.focus();
      janela.print();
      window.setTimeout(() => iframe.remove(), 120_000);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível imprimir.');
    } finally {
      setGerando('');
    }
  }

  const faltando = linhas.length - prontas.length;

  return (
    <Modal larga titulo={`🏷️ Cartaz de oferta — ${linhas.length} produto(s)`} onFechar={onFechar}>
      <div className="est-cartaz">
        <p className="est-dica">
          Já vem preenchido: o preço de antes é o preço de venda que veio da planilha/Trier, e o de agora sugere {DESCONTO_PADRAO_PCT}% de desconto sem passar da margem mínima ({margemMinimaPct}%). Só mexa se quiser — dá para trocar qualquer preço, editar a descrição ou aplicar outro desconto a todos.
        </p>

        <div className="est-cartaz-ferramentas">
          <label className="field">
            <span>Desconto para todos (%)</span>
            <input inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} placeholder="Ex.: 30" />
          </label>
          <button type="button" className="btn-ghost" onClick={aplicarDesconto}>
            Calcular preço de agora
          </button>
          <label className="field">
            <span>Cartazes por folha A4</span>
            <select
              value={porFolha}
              onChange={(e) => {
                setPorFolha(Number(e.target.value));
                setPagina(0);
              }}
            >
              {CARTAZES_POR_FOLHA_OPCOES.map((n) => (
                <option key={n} value={n}>
                  {ROTULO_TAMANHO[n]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="est-rolagem">
          <table className="est-cartaz-tabela">
            <thead>
              <tr>
                <th>Descrição no cartaz</th>
                <th>Preço de antes</th>
                <th>Preço de agora</th>
                <th aria-label="Tirar" />
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, i) => (
                <tr key={l.id} className={avisos[i]?.bloqueia ? 'pendente' : ''}>
                  <td>
                    <input value={l.nome} onChange={(e) => mudar(l.id, 'nome', e.target.value)} aria-label="Descrição" maxLength={120} />
                    {avisos[i] && <small className={avisos[i]!.bloqueia ? 'est-cartaz-erro' : 'est-cartaz-atencao'}>{avisos[i]!.texto}</small>}
                  </td>
                  <td>
                    <input inputMode="decimal" value={l.de} onChange={(e) => mudar(l.id, 'de', e.target.value)} placeholder="0,00" aria-label="Preço de antes" />
                  </td>
                  <td>
                    <input inputMode="decimal" value={l.por} onChange={(e) => mudar(l.id, 'por', e.target.value)} placeholder="0,00" aria-label="Preço de agora" />
                  </td>
                  <td>
                    <button type="button" className="btn-ghost" onClick={() => setLinhas((atual) => atual.filter((x) => x.id !== l.id))} title="Tirar este produto do cartaz" aria-label={`Tirar ${l.nome}`}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {erro && (
          <p className="est-alerta est-alerta-erro" role="alert">
            {erro}
          </p>
        )}

        {prontas.length === 0 ? (
          <p className="est-dica">Preencha a descrição e os dois preços de pelo menos um produto para ver o cartaz.</p>
        ) : (
          <>
            {faltando > 0 && <p className="est-dica">{faltando} produto(s) ainda sem os dados completos ficam de fora do cartaz.</p>}
            <div className="est-cartaz-previa">
              <canvas ref={canvasRef} aria-label="Prévia da folha de cartazes" />
            </div>
            <div className="est-cartaz-acoes">
              {totalPaginas > 1 && (
                <span className="est-cartaz-paginas">
                  <button type="button" className="btn-ghost" disabled={paginaValida === 0} onClick={() => setPagina(paginaValida - 1)}>
                    ←
                  </button>
                  Folha {paginaValida + 1} de {totalPaginas}
                  <button type="button" className="btn-ghost" disabled={paginaValida >= totalPaginas - 1} onClick={() => setPagina(paginaValida + 1)}>
                    →
                  </button>
                </span>
              )}
              <button type="button" className="btn-ghost" onClick={pdf} disabled={!!gerando}>
                {gerando === 'pdf' ? 'Gerando…' : '⬇️ Baixar PDF'}
              </button>
              <button type="button" className="btn-primary" onClick={imprimir} disabled={!!gerando}>
                {gerando === 'imprimir' ? 'Preparando…' : `🖨️ Imprimir (${prontas.length} cartaz${prontas.length > 1 ? 'es' : ''})`}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
