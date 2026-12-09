import { useEffect, useState } from 'react';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { EnvioXmlDetalhe } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtBytes, fmtChave, fmtDataHoraRecife, NIVEL_EMAIL, ROTULO_EMAIL, ROTULO_MODO_ENVIO, ROTULO_ORIGEM_ENVIO } from '../../utils/fiscalFormat';
import { Alerta, Selo } from './Elementos';

const ROTULO_RESULTADO = { ANEXADO: 'XML anexado', LINK: 'Link (arquivo grande)', RESUMO: 'Aviso de resumo' } as const;

/** Um e-mail do histórico: quando, como, para quem e, documento a documento, o que foi e como está agora. */
export function EnvioXmlDetalheModal({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const [envio, setEnvio] = useState<EnvioXmlDetalhe | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    fiscalService
      .envio(id)
      .then((e) => vivo && setEnvio(e))
      .catch((e) => vivo && setErro(mensagemDeErro(e, 'Não foi possível abrir o envio.')));
    return () => {
      vivo = false;
    };
  }, [id]);

  return (
    <div className="fis-detalhe" role="dialog" aria-modal="true" aria-label="Detalhe do envio de XML" onClick={aoFechar}>
      <div className="fis-detalhe-painel" onClick={(e) => e.stopPropagation()}>
        <div className="fis-detalhe-topo">
          <div>
            <h2>Envio de XML</h2>
            {envio ? <Selo nivel={envio.situacao === 'ENVIADO' ? 'verde' : 'vermelho'} texto={envio.situacao === 'ENVIADO' ? 'Enviado' : 'Falhou'} /> : null}
          </div>
          <button type="button" className="btn-ghost" onClick={aoFechar} aria-label="Fechar">
            ✕
          </button>
        </div>
        {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
        {!envio && !erro ? <p className="fis-carregando">Carregando…</p> : null}
        {envio ? (
          <>
            <dl className="fis-dl">
              <dt>Assunto</dt>
              <dd>{envio.assunto}</dd>
              <dt>Data e hora</dt>
              <dd>{fmtDataHoraRecife(envio.iniciadoEm)}</dd>
              <dt>Tipo</dt>
              <dd>
                {ROTULO_ORIGEM_ENVIO[envio.origem]} · modo {ROTULO_MODO_ENVIO[envio.modo]}
                {envio.partes > 1 ? ` · parte ${envio.parte} de ${envio.partes}` : ''}
              </dd>
              <dt>Destino</dt>
              <dd>{envio.destinatarios.join(', ') || '—'}</dd>
              <dt>XML anexados</dt>
              <dd>
                {envio.quantidade} ({fmtBytes(envio.tamanhoBytes)})
              </dd>
              {envio.erro ? (
                <>
                  <dt>Erro</dt>
                  <dd>{envio.erro}</dd>
                </>
              ) : null}
            </dl>
            <div className="fis-rolagem">
              <table className="data-table fis-tabela">
                <thead>
                  <tr>
                    <th>Nota</th>
                    <th>Chave de acesso</th>
                    <th>No e-mail</th>
                    <th>Situação agora</th>
                  </tr>
                </thead>
                <tbody>
                  {envio.itens.map((i) => (
                    <tr key={i.emailId}>
                      <td>
                        NF {i.numero ?? '—'}
                        <br />
                        <small className="fis-dica">
                          {i.emitenteNome ?? '—'} · {fmtMoeda(i.valorTotal)}
                        </small>
                      </td>
                      <td className="fis-mono">{fmtChave(i.chave)}</td>
                      <td>{ROTULO_RESULTADO[i.resultado]}</td>
                      <td>
                        {i.situacaoAtual ? <Selo nivel={NIVEL_EMAIL[i.situacaoAtual]} texto={ROTULO_EMAIL[i.situacaoAtual]} /> : '—'}
                        {i.erroAtual ? <small className="fis-dica"> {i.erroAtual}</small> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
