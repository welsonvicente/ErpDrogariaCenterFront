import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alerta } from '../../components/fiscal/Elementos';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { ListaNotasFiscais } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtDataRecife, ROTULO_MANIFESTACAO } from '../../utils/fiscalFormat';

/**
 * Manifestação do destinatário. Nesta entrega a tela só MOSTRA a situação de cada nota (o que a SEFAZ já registrou);
 * enviar a ciência/confirmação (evento assinado com o certificado) entra na próxima entrega. Nada é enviado
 * automaticamente — confirmação, desconhecimento e "não realizada" serão sempre ações manuais de quem decide.
 */
export function FiscalManifestacaoPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
  const [lista, setLista] = useState<ListaNotasFiscais | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    fiscalService
      .notas({ tipoDocumento: 'RESUMO', situacao: 'AUTORIZADA', manifestacao: 'SEM_MANIFESTACAO', porPagina: 50 })
      .then(setLista)
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar as notas.')));
  }, []);

  return (
    <>
      <div className="fis-topo">
        <h1>Manifestação do destinatário</h1>
      </div>
      <Alerta nivel="amarelo">
        <b>Em preparação.</b> O envio da ciência da operação pelo sistema chega na próxima entrega. Por enquanto, esta tela mostra as notas que ainda estão
        só em resumo e sem manifestação. A ciência <b>não é</b> confirmação da operação; confirmação, desconhecimento e “operação não realizada” nunca serão enviados automaticamente.
      </Alerta>
      {erro ? <p className="error-text" role="alert">{erro}</p> : null}

      <div className="card fis-painel">
        <h2>Aguardando ciência ({lista?.total ?? '…'})</h2>
        <p className="fis-dica">Enquanto não houver ciência, a SEFAZ só entrega o resumo da nota — o XML completo (e o DANFE) ficam indisponíveis.</p>
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Emissão</th>
                <th>Fornecedor</th>
                <th className="fis-direita">Valor</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {lista?.notas.map((n) => (
                <tr key={n.id} className="fis-clicavel" onClick={() => navigate(`/${orgSlug}/gerente/fiscal/notas?nota=${n.id}`)}>
                  <td>{fmtDataRecife(n.dataEmissao)}</td>
                  <td>{n.emitenteNome ?? '—'}</td>
                  <td className="fis-direita">{fmtMoeda(n.valorTotal)}</td>
                  <td>{ROTULO_MANIFESTACAO[n.manifestacao]}</td>
                </tr>
              ))}
              {lista && lista.notas.length === 0 ? (
                <tr>
                  <td colSpan={4} className="fis-vazio">
                    Nenhuma nota aguardando ciência.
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
