import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { estoqueService, mensagemDeErro } from '../../services/estoqueService';
import type { ConexaoTrier, TesteConexaoTrier } from '../../types/estoque';
import { fmtDataHora, fmtInteiro } from '../../utils/estoqueFormat';
import { Painel } from './Elementos';

/**
 * Sincronização direta com a API do Trier: no lugar de exportar a planilha, o servidor lê produtos, estoque e vendas
 * e monta a lista de "parados" (com saldo e sem venda nos últimos N dias). Roda em segundo plano — pode levar alguns
 * minutos —, então a tela só acompanha o andamento.
 */
export function SincronizarTrier({ aoConcluir, intervaloMs = 2500 }: { aoConcluir?: () => void | Promise<void>; intervaloMs?: number }) {
  const [info, setInfo] = useState<ConexaoTrier | null>(null);
  const [erroCarga, setErroCarga] = useState('');
  const [editando, setEditando] = useState(false);
  const [urlBase, setUrlBase] = useState('');
  const [token, setToken] = useState('');
  const [dias, setDias] = useState(90);
  const [diasRecente, setDiasRecente] = useState(30);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [teste, setTeste] = useState<TesteConexaoTrier | null>(null);
  const [erro, setErro] = useState('');
  const [iniciando, setIniciando] = useState(false);
  const avisouConclusao = useRef<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const dados = await estoqueService.obterConexaoTrier();
      setInfo(dados);
      setErroCarga('');
      return dados;
    } catch (e) {
      setErroCarga(mensagemDeErro(e, 'Não foi possível consultar a conexão com o Trier.'));
      return null;
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const rodando = info?.estado.situacao === 'RODANDO';

  // enquanto roda, pergunta o andamento; quando termina, atualiza os produtos da tela
  useEffect(() => {
    if (!rodando) return;
    const relogio = setInterval(() => void carregar(), intervaloMs);
    return () => clearInterval(relogio);
  }, [rodando, carregar, intervaloMs]);

  useEffect(() => {
    const estado = info?.estado;
    if (estado?.situacao === 'CONCLUIDA' && estado.terminouEm && avisouConclusao.current !== estado.terminouEm) {
      // não avisa de sincronização que já estava concluída antes de abrir a tela
      if (avisouConclusao.current !== null) void aoConcluir?.();
      avisouConclusao.current = estado.terminouEm;
    }
  }, [info, aoConcluir]);

  function abrirEdicao() {
    setUrlBase(info?.urlBase ?? '');
    setToken('');
    setDias(info?.diasSemVenda ?? 90);
    setDiasRecente(info?.diasEntradaRecente ?? 0);
    setTeste(null);
    setErro('');
    setEditando(true);
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    setErro('');
    try {
      const salvo = await estoqueService.salvarConexaoTrier({ urlBase, token: token.trim() || undefined, diasSemVenda: dias, diasEntradaRecente: diasRecente });
      setInfo(salvo);
      setEditando(false);
      setToken('');
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível salvar a conexão.'));
    } finally {
      setSalvando(false);
    }
  }

  async function testar() {
    setTestando(true);
    setTeste(null);
    setErro('');
    try {
      setTeste(await estoqueService.testarConexaoTrier({ urlBase: urlBase.trim() || undefined, token: token.trim() || undefined }));
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível testar a conexão.'));
    } finally {
      setTestando(false);
    }
  }

  async function sincronizar() {
    setIniciando(true);
    setErro('');
    try {
      avisouConclusao.current = avisouConclusao.current ?? '';
      const estado = await estoqueService.sincronizarTrier();
      setInfo((atual) => (atual ? { ...atual, estado } : atual));
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível iniciar a sincronização.'));
    } finally {
      setIniciando(false);
    }
  }

  if (!info) {
    return (
      <Painel titulo="Sincronizar direto do Trier">
        {erroCarga ? <p className="error-text" role="alert">{erroCarga}</p> : <p className="est-dica">Consultando a conexão…</p>}
      </Painel>
    );
  }

  const ultimo = info.ultimoResultado;
  const estado = info.estado;

  return (
    <Painel
      titulo="Sincronizar direto do Trier"
      acoes={
        info.configurado && !editando && !rodando ? (
          <button type="button" className="btn-ghost" onClick={abrirEdicao}>
            Alterar conexão
          </button>
        ) : undefined
      }
    >
      {!info.configurado && !editando && (
        <>
          <p className="est-dica">
            Em vez de exportar a planilha, o PharmaMind pode ler o Trier sozinho: produtos, estoque e vendas. Parado = produto <strong>com estoque e sem nenhuma venda</strong> no período
            que você escolher. Você precisa do <strong>token</strong> (fornecido pela Trier) e do endereço do servidor da farmácia.
          </p>
          <button type="button" className="btn-primary" onClick={abrirEdicao}>
            Configurar conexão
          </button>
        </>
      )}

      {editando && (
        <form onSubmit={(e) => void salvar(e)} className="est-form-grid">
          <label className="field">
            <span>Endereço do servidor Trier</span>
            <input value={urlBase} onChange={(e) => setUrlBase(e.target.value)} placeholder="http://200.100.50.25:4647/sgfpod1" required />
            <small className="est-dica">IP fixo ou DDNS da farmácia, porta 4647. Termina em /sgfpod1 (sem /rest).</small>
          </label>
          <label className="field">
            <span>Token de acesso</span>
            <input
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={info.tokenSalvo ? 'Já salvo — deixe em branco para manter' : 'Cole o token da Trier'}
              required={!info.tokenSalvo}
            />
          </label>
          <label className="field">
            <span>Parado = sem venda há quantos dias?</span>
            <input type="number" min={15} max={730} value={dias} onChange={(e) => setDias(Number(e.target.value))} required />
          </label>
          <label className="field">
            <span>Ignorar o que chegou há menos de (dias)</span>
            <input type="number" min={0} max={365} value={diasRecente} onChange={(e) => setDiasRecente(Number(e.target.value))} required />
            <small className="est-dica">Produto recém-comprado ainda não teve tempo de vender, então não entra como parado.</small>
          </label>

          <div className="est-linha-acoes">
            <button type="button" className="btn-ghost" onClick={() => void testar()} disabled={testando || salvando || !urlBase.trim() || (!token.trim() && !info.tokenSalvo)}>
              {testando ? 'Testando…' : 'Testar conexão'}
            </button>
            <button type="submit" className="btn-primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar'}
            </button>
            <button type="button" className="btn-ghost" onClick={() => setEditando(false)} disabled={salvando}>
              Cancelar
            </button>
          </div>
          {teste && (
            <div className={`est-alerta ${teste.ok ? 'est-alerta-ok' : 'est-alerta-erro'}`} role="status">
              {teste.ok ? '✅' : '⚠️'} {teste.mensagem}
              {teste.ok && teste.produtoExemplo ? ` Exemplo: ${teste.produtoExemplo}.` : ''}
            </div>
          )}
        </form>
      )}

      {info.configurado && !editando && (
        <>
          <p className="est-dica">
            Servidor <strong>{info.urlBase}</strong> · parado = com estoque e sem venda há <strong>{info.diasSemVenda} dias</strong>
            {info.diasEntradaRecente > 0 ? ` (ignorando o que chegou há menos de ${info.diasEntradaRecente} dias)` : ''}. A lista é atualizada pelo código do produto no Trier; o plano de ação e as
            observações que você já escreveu são mantidos, e o que voltou a vender sai da lista.
          </p>

          {rodando ? (
            <div className="est-alerta est-alerta-aviso" role="status">
              ⏳ <strong>Sincronizando…</strong> {estado.etapa ?? ''} ({estado.progresso}%). Pode levar alguns minutos; o servidor da farmácia é consultado devagar para não atrapalhar o balcão.
            </div>
          ) : (
            <div className="est-linha-acoes">
              <button type="button" className="btn-primary" onClick={() => void sincronizar()} disabled={iniciando}>
                {iniciando ? 'Iniciando…' : 'Sincronizar agora'}
              </button>
            </div>
          )}

          {!rodando && ultimo && (
            <div className={`est-alerta ${ultimo.ok ? 'est-alerta-ok' : 'est-alerta-erro'}`} role={ultimo.ok ? 'status' : 'alert'}>
              {ultimo.ok ? '✅' : '⚠️'} <strong>Última sincronização: {fmtDataHora(ultimo.em)}</strong> — {ultimo.mensagem}
              {ultimo.ok && (
                <>
                  {' '}
                  {fmtInteiro(ultimo.novos ?? 0)} novos, {fmtInteiro(ultimo.atualizados ?? 0)} atualizados, {fmtInteiro(ultimo.saiuDoRelatorio ?? 0)} saíram da lista{ultimo.ignoradosRecentes ? `, ${fmtInteiro(ultimo.ignoradosRecentes)} ignorados por serem recém-chegados` : ''} ({fmtInteiro(ultimo.vendasLidas ?? 0)} vendas
                  conferidas
                  {ultimo.duracaoSegundos !== undefined ? ` em ${ultimo.duracaoSegundos} s` : ''}).
                </>
              )}
              {!ultimo.ok && ' Nada foi alterado.'}
            </div>
          )}
        </>
      )}

      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}
    </Painel>
  );
}
