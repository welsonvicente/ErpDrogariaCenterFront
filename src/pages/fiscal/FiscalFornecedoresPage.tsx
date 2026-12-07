import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { FornecedorFiscal } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtCnpj, fmtDataRecife } from '../../utils/fiscalFormat';

export function FiscalFornecedoresPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
  const [lista, setLista] = useState<FornecedorFiscal[] | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');

  useEffect(() => {
    fiscalService
      .fornecedores()
      .then(setLista)
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar os fornecedores.')));
  }, []);

  const termo = busca.trim().toLowerCase();
  const filtrada = (lista ?? []).filter((f) => !termo || f.nome.toLowerCase().includes(termo) || f.cnpj.includes(termo.replace(/\D/g, '') || '§'));

  return (
    <>
      <div className="fis-topo">
        <div>
          <h1>Fornecedores</h1>
          <small>Quem mais emite nota para a farmácia (notas canceladas não somam valor)</small>
        </div>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome ou CNPJ" aria-label="Buscar fornecedor" />
      </div>
      {erro ? <p className="error-text" role="alert">{erro}</p> : null}
      <div className="card fis-tabela-card">
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Fornecedor</th>
                <th>CNPJ</th>
                <th className="fis-direita">Notas</th>
                <th className="fis-direita">Valor total</th>
                <th>Última emissão</th>
              </tr>
            </thead>
            <tbody>
              {filtrada.map((f) => (
                <tr key={f.cnpj} className="fis-clicavel" onClick={() => navigate(`/${orgSlug}/gerente/fiscal/notas?emitente=${f.cnpj}`)}>
                  <td>{f.nome}</td>
                  <td>{fmtCnpj(f.cnpj)}</td>
                  <td className="fis-direita">{f.quantidade}</td>
                  <td className="fis-direita">{fmtMoeda(f.valorTotal)}</td>
                  <td>{fmtDataRecife(f.ultimaEmissao)}</td>
                </tr>
              ))}
              {lista && filtrada.length === 0 ? (
                <tr>
                  <td colSpan={5} className="fis-vazio">
                    Nenhum fornecedor ainda.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
