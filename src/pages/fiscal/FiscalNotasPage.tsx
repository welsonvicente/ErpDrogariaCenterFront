import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Selo } from '../../components/fiscal/Elementos';
import { NotaDetalheModal } from '../../components/fiscal/NotaDetalheModal';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { FiltrosNotas, ListaNotasFiscais, SituacaoManifestacao, SituacaoNota, TipoDocumentoNota } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtCnpj, fmtDataRecife, NIVEL_NOTA, ROTULO_MANIFESTACAO, ROTULO_SITUACAO } from '../../utils/fiscalFormat';

const POR_PAGINA = 25;

/** Filtros que podem vir da URL (os cartões do painel e o link do e-mail abrem a lista já filtrada). */
function filtrosDaUrl(params: URLSearchParams): FiltrosNotas {
  return {
    busca: params.get('busca') ?? '',
    situacao: (params.get('situacao') as SituacaoNota | null) ?? '',
    tipoDocumento: (params.get('tipoDocumento') as TipoDocumentoNota | null) ?? '',
    manifestacao: (params.get('manifestacao') as SituacaoManifestacao | null) ?? '',
    emitente: params.get('emitente') ?? '',
    de: params.get('de') ?? '',
    ate: params.get('ate') ?? '',
    lida: (params.get('lida') as 'true' | 'false' | null) ?? '',
    pagina: 1,
  };
}

export function FiscalNotasPage() {
  const [params, setParams] = useSearchParams();
  const [filtros, setFiltros] = useState<FiltrosNotas>(() => filtrosDaUrl(params));
  const [rascunho, setRascunho] = useState<FiltrosNotas>(filtros);
  const [lista, setLista] = useState<ListaNotasFiscais | null>(null);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [aberta, setAberta] = useState<string | null>(params.get('nota'));

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      setLista(await fiscalService.notas({ ...filtros, porPagina: POR_PAGINA }));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível carregar as notas fiscais.'));
    } finally {
      setCarregando(false);
    }
  }, [filtros]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function aplicar(e: FormEvent) {
    e.preventDefault();
    setFiltros({ ...rascunho, pagina: 1 });
  }
  function limpar() {
    const vazio: FiltrosNotas = { busca: '', situacao: '', tipoDocumento: '', manifestacao: '', emitente: '', de: '', ate: '', lida: '', pagina: 1 };
    setRascunho(vazio);
    setFiltros(vazio);
    setParams({});
  }
  function abrir(id: string | null) {
    setAberta(id);
    const novo = new URLSearchParams(params);
    if (id) novo.set('nota', id);
    else novo.delete('nota');
    setParams(novo, { replace: true });
  }
  const campo = <K extends keyof FiltrosNotas>(chave: K, valor: FiltrosNotas[K]) => setRascunho((r) => ({ ...r, [chave]: valor }));

  async function marcarTodas() {
    try {
      await fiscalService.marcarTodasLidas();
      await carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível marcar como lidas.'));
    }
  }

  const totalPaginas = lista ? Math.max(1, Math.ceil(lista.total / lista.porPagina)) : 1;
  const pagina = filtros.pagina ?? 1;

  return (
    <>
      <div className="fis-topo">
        <h1>Notas fiscais</h1>
        <div className="fis-acoes">
          <button type="button" className="btn-ghost" onClick={() => void marcarTodas()}>
            Marcar todas como lidas
          </button>
        </div>
      </div>

      <form className="card fis-painel" onSubmit={aplicar}>
        <div className="fis-filtros">
          <label className="field field-busca">
            <span>Buscar</span>
            <input type="search" value={rascunho.busca ?? ''} onChange={(e) => campo('busca', e.target.value)} placeholder="Fornecedor, CNPJ, número ou chave de acesso" />
          </label>
          <label className="field">
            <span>Emissão de</span>
            <input type="date" value={rascunho.de ?? ''} onChange={(e) => campo('de', e.target.value)} />
          </label>
          <label className="field">
            <span>até</span>
            <input type="date" value={rascunho.ate ?? ''} onChange={(e) => campo('ate', e.target.value)} />
          </label>
          <label className="field">
            <span>Situação</span>
            <select value={rascunho.situacao ?? ''} onChange={(e) => campo('situacao', e.target.value as SituacaoNota | '')}>
              <option value="">Todas</option>
              <option value="AUTORIZADA">Autorizada</option>
              <option value="CANCELADA">Cancelada</option>
              <option value="DENEGADA">Denegada</option>
            </select>
          </label>
          <label className="field">
            <span>Documento</span>
            <select value={rascunho.tipoDocumento ?? ''} onChange={(e) => campo('tipoDocumento', e.target.value as TipoDocumentoNota | '')}>
              <option value="">Todos</option>
              <option value="COMPLETA">Com XML completo</option>
              <option value="RESUMO">Só resumo</option>
            </select>
          </label>
          <label className="field">
            <span>Manifestação</span>
            <select value={rascunho.manifestacao ?? ''} onChange={(e) => campo('manifestacao', e.target.value as SituacaoManifestacao | '')}>
              <option value="">Todas</option>
              {(Object.keys(ROTULO_MANIFESTACAO) as SituacaoManifestacao[]).map((m) => (
                <option key={m} value={m}>
                  {ROTULO_MANIFESTACAO[m]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Leitura</span>
            <select value={rascunho.lida ?? ''} onChange={(e) => campo('lida', e.target.value as 'true' | 'false' | '')}>
              <option value="">Todas</option>
              <option value="false">Não lidas</option>
              <option value="true">Lidas</option>
            </select>
          </label>
          <div className="fis-acoes">
            <button type="submit" className="btn-primary">
              Filtrar
            </button>
            <button type="button" className="btn-ghost" onClick={limpar}>
              Limpar
            </button>
          </div>
        </div>
      </form>

      {erro ? <p className="error-text" role="alert">{erro}</p> : null}

      <div className="card fis-tabela-card">
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Emissão</th>
                <th>Número</th>
                <th>Fornecedor</th>
                <th className="fis-direita">Valor</th>
                <th>Situação</th>
                <th>Documento</th>
                <th>Manifestação</th>
              </tr>
            </thead>
            <tbody>
              {lista?.notas.map((n) => (
                <tr key={n.id} className={`fis-clicavel ${n.lida ? '' : 'fis-nao-lida'}`} onClick={() => abrir(n.id)} tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' ? abrir(n.id) : undefined)}>
                  <td>{fmtDataRecife(n.dataEmissao)}</td>
                  <td>
                    {n.numero ?? '—'}
                    {n.serie ? <small> / {n.serie}</small> : null}
                  </td>
                  <td>
                    {n.emitenteNome ?? '—'}
                    <br />
                    <small className="fis-dica">{fmtCnpj(n.emitenteCnpj)}</small>
                  </td>
                  <td className="fis-direita">{fmtMoeda(n.valorTotal)}</td>
                  <td>
                    <Selo nivel={NIVEL_NOTA[n.situacao]} texto={ROTULO_SITUACAO[n.situacao]} />
                  </td>
                  <td>{n.temXml ? 'XML completo' : 'Só resumo'}</td>
                  <td>{ROTULO_MANIFESTACAO[n.manifestacao]}</td>
                </tr>
              ))}
              {lista && lista.notas.length === 0 ? (
                <tr>
                  <td colSpan={7} className="fis-vazio">
                    Nenhuma nota encontrada. {lista.total === 0 && !filtros.busca ? 'As notas aparecem aqui depois da primeira consulta à SEFAZ.' : 'Tente outros filtros.'}
                  </td>
                </tr>
              ) : null}
              {!lista && carregando ? (
                <tr>
                  <td colSpan={7} className="fis-vazio">
                    Carregando…
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {lista ? (
          <div className="fis-paginacao">
            <span>
              {lista.total} nota(s) · página {pagina} de {totalPaginas}
            </span>
            <span className="fis-acoes">
              <button type="button" className="btn-ghost fis-botao-mini" disabled={pagina <= 1} onClick={() => setFiltros({ ...filtros, pagina: pagina - 1 })}>
                ← Anterior
              </button>
              <button type="button" className="btn-ghost fis-botao-mini" disabled={pagina >= totalPaginas} onClick={() => setFiltros({ ...filtros, pagina: pagina + 1 })}>
                Próxima →
              </button>
            </span>
          </div>
        ) : null}
      </div>

      {aberta ? (
        <NotaDetalheModal
          id={aberta}
          aoFechar={() => {
            abrir(null);
            void carregar();
          }}
        />
      ) : null}
    </>
  );
}
