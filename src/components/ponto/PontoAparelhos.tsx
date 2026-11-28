import { useCallback, useEffect, useState } from 'react';
import { esquecerAparelho, guardarTokenDoAparelho, lerTokenDoAparelho, mensagemDeErroPonto, pontoService, type Aparelho } from '../../services/pontoService';

/**
 * Aparelhos autorizados a registrar ponto. O token do aparelho fica guardado só no navegador dele (e no banco só
 * como hash): quem não tem o token não bate ponto, mesmo conhecendo o endereço da tela.
 */
export function PontoAparelhos({ orgSlug }: { orgSlug: string }) {
  const [lista, setLista] = useState<Aparelho[] | null>(null);
  const [nome, setNome] = useState('Balcão');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [esteAutorizado, setEsteAutorizado] = useState(() => !!lerTokenDoAparelho(orgSlug));

  const carregar = useCallback(async () => {
    try {
      setLista(await pontoService.listarAparelhos());
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }, []);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function autorizar() {
    setErro('');
    setAviso('');
    try {
      const { token, terminal } = await pontoService.criarAparelho(nome.trim());
      guardarTokenDoAparelho(orgSlug, token);
      setEsteAutorizado(true);
      setAviso(`Este computador foi autorizado como “${terminal.nome}”. Abra a tela do ponto nele.`);
      await carregar();
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }

  async function alternar(a: Aparelho) {
    try {
      await pontoService.alterarAparelho(a.id, !a.ativo);
      await carregar();
    } catch (e) {
      setErro(mensagemDeErroPonto(e));
    }
  }

  return (
    <section className="card pt-painel">
      <h2>Aparelhos da loja</h2>
      <p className="pt-dica">
        Só os aparelhos autorizados aqui registram ponto. Abra esta tela <strong>no computador (ou tablet) da loja</strong> e clique em “Autorizar este aparelho”.
      </p>

      <div className="pt-filtros">
        <label className="field">
          <span>Nome do aparelho</span>
          <input value={nome} maxLength={80} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Balcão, Caixa 2" />
        </label>
        <div className="pt-filtros-acoes">
          <button type="button" className="btn-primary" onClick={() => void autorizar()} disabled={nome.trim().length < 2}>
            ✅ Autorizar este aparelho
          </button>
          <a className="btn-ghost pt-link-botao" href={`/${orgSlug}/ponto`} target="_blank" rel="noreferrer">
            ⏱️ Abrir a tela do ponto
          </a>
        </div>
      </div>
      {esteAutorizado && (
        <p className="pt-ok">
          ✅ Este navegador já está autorizado.{' '}
          <button
            type="button"
            className="pt-link"
            onClick={() => {
              esquecerAparelho(orgSlug);
              setEsteAutorizado(false);
            }}
          >
            Esquecer neste navegador
          </button>
        </p>
      )}
      {aviso && <p className="pt-ok">{aviso}</p>}
      {erro && (
        <p className="error-text" role="alert">
          {erro}
        </p>
      )}

      {lista && lista.length > 0 && (
        <div className="pt-tabela-rolagem">
          <table className="data-table pt-tabela">
            <thead>
              <tr>
                <th>Aparelho</th>
                <th>Autorizado por</th>
                <th>Último uso</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id} className={a.ativo ? '' : 'pt-inativo'}>
                  <td>
                    <strong>{a.nome}</strong> {!a.ativo && <small className="pt-alerta">desativado</small>}
                  </td>
                  <td>
                    {a.criadoPorNome ?? '—'} <small className="pt-sub">{new Date(a.criadoEm).toLocaleDateString('pt-BR')}</small>
                  </td>
                  <td>{a.ultimoUsoEm ? new Date(a.ultimoUsoEm).toLocaleString('pt-BR') : 'nunca'}</td>
                  <td>
                    <button type="button" className={`pt-mini ${a.ativo ? 'pt-mini-perigo' : ''}`} onClick={() => void alternar(a)}>
                      {a.ativo ? '⛔ Desativar' : '↺ Reativar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
