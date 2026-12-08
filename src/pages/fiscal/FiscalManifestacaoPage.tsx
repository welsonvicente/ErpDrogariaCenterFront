import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alerta } from '../../components/fiscal/Elementos';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { ConfiguracaoFiscal, ListaNotasFiscais, SituacaoManifestacao } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtDataRecife, ROTULO_MANIFESTACAO } from '../../utils/fiscalFormat';

type Aba = 'SEM_MANIFESTACAO' | 'CIENCIA';

const TITULO: Record<Aba, string> = { SEM_MANIFESTACAO: 'Aguardando ciência', CIENCIA: 'Ciência dada — aguardando decisão' };

/**
 * Manifestação do destinatário. Aqui ficam as notas que ainda precisam de uma ação: dar ciência (libera o XML completo)
 * ou decidir (confirmar etc., no detalhe da nota). A ciência pode ser dada nota a nota ou em lote; confirmação,
 * desconhecimento e "operação não realizada" são sempre decididos por uma pessoa, uma nota por vez.
 */
export function FiscalManifestacaoPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
  const [aba, setAba] = useState<Aba>('SEM_MANIFESTACAO');
  const [lista, setLista] = useState<ListaNotasFiscais | null>(null);
  const [config, setConfig] = useState<ConfiguracaoFiscal | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState<string | 'lote' | ''>('');

  const carregar = useCallback(async (qual: Aba) => {
    try {
      setLista(await fiscalService.notas({ situacao: 'AUTORIZADA', manifestacao: qual as SituacaoManifestacao, ...(qual === 'SEM_MANIFESTACAO' ? { tipoDocumento: 'RESUMO' as const } : {}), porPagina: 50 }));
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível carregar as notas.'));
    }
  }, []);

  useEffect(() => {
    setLista(null);
    void carregar(aba);
  }, [aba, carregar]);
  useEffect(() => {
    fiscalService.configuracao().then(setConfig).catch(() => undefined);
  }, []);

  async function darCiencia(ids: string[]) {
    setErro('');
    setAviso('');
    let feitas = 0;
    try {
      for (const id of ids) {
        setEnviando(ids.length > 1 ? 'lote' : id);
        await fiscalService.manifestar(id, 'CIENCIA');
        feitas += 1;
      }
      setAviso(`${feitas} nota(s) com ciência registrada na SEFAZ. O XML completo chega na próxima consulta.`);
    } catch (e) {
      setErro(`${feitas > 0 ? `${feitas} nota(s) registrada(s) antes do erro. ` : ''}${mensagemDeErro(e, 'Não foi possível enviar a ciência.')}`);
    } finally {
      setEnviando('');
      await carregar(aba);
    }
  }

  const ehHomologacao = config?.ambiente === 2;

  return (
    <>
      <div className="fis-topo">
        <h1>Manifestação do destinatário</h1>
      </div>
      <Alerta nivel="verde">
        <b>Ciência da operação</b> avisa a SEFAZ que você tem conhecimento da nota e libera o XML completo (e o DANFE). Ela <b>não</b> confirma a compra. Confirmação,
        desconhecimento e “operação não realizada” são decididos por uma pessoa, na nota, e nunca são enviados automaticamente.
        {config?.cienciaAutomatica ? ' A ciência automática está LIGADA: o sistema a envia depois de cada consulta.' : ' A ciência automática está desligada (dá para ligar em Configurações).'}
      </Alerta>
      {ehHomologacao ? <Alerta nivel="amarelo">Ambiente de HOMOLOGAÇÃO: os eventos vão para a SEFAZ de testes e não valem como manifestação real.</Alerta> : null}
      {erro ? <p className="error-text" role="alert">{erro}</p> : null}
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}

      <div className="fis-linha-acoes" role="tablist" aria-label="Situação da manifestação">
        {(Object.keys(TITULO) as Aba[]).map((qual) => (
          <button key={qual} type="button" role="tab" aria-selected={aba === qual} className={aba === qual ? 'btn-primary' : 'btn-ghost'} onClick={() => setAba(qual)}>
            {TITULO[qual]}
          </button>
        ))}
      </div>

      <div className="card fis-painel">
        <h2>
          {TITULO[aba]} ({lista?.total ?? '…'})
        </h2>
        {aba === 'SEM_MANIFESTACAO' ? (
          <>
            <p className="fis-dica">Enquanto não houver ciência, a SEFAZ só entrega o resumo da nota — o XML completo (e o DANFE) ficam indisponíveis.</p>
            {lista && lista.notas.length > 1 ? (
              <div className="fis-linha-acoes">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!!enviando}
                  onClick={() => window.confirm(`Dar ciência da operação em ${lista.notas.length} nota(s) agora?${ehHomologacao ? ' (ambiente de homologação)' : ''}`) && void darCiencia(lista.notas.map((n) => n.id))}
                >
                  {enviando === 'lote' ? 'Enviando…' : `Dar ciência nas ${lista.notas.length} notas desta lista`}
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <p className="fis-dica">A ciência já foi registrada. Abra a nota para conferir a mercadoria e confirmar a operação (ou, se for o caso, desconhecer / informar que não foi realizada).</p>
        )}
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Emissão</th>
                <th>Fornecedor</th>
                <th className="fis-direita">Valor</th>
                <th>Situação</th>
                <th aria-label="Ação" />
              </tr>
            </thead>
            <tbody>
              {lista?.notas.map((n) => (
                <tr key={n.id}>
                  <td>{fmtDataRecife(n.dataEmissao)}</td>
                  <td>{n.emitenteNome ?? '—'}</td>
                  <td className="fis-direita">{fmtMoeda(n.valorTotal)}</td>
                  <td>{ROTULO_MANIFESTACAO[n.manifestacao]}</td>
                  <td className="fis-direita">
                    {aba === 'SEM_MANIFESTACAO' ? (
                      <button type="button" className="btn-ghost" disabled={!!enviando} onClick={() => void darCiencia([n.id])}>
                        {enviando === n.id ? 'Enviando…' : 'Dar ciência'}
                      </button>
                    ) : null}{' '}
                    <button type="button" className="btn-ghost" onClick={() => navigate(`/${orgSlug}/gerente/fiscal/notas?nota=${n.id}`)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
              {lista && lista.notas.length === 0 ? (
                <tr>
                  <td colSpan={5} className="fis-vazio">
                    Nenhuma nota nesta situação.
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
