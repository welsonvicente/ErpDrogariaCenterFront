import { useEffect, useState } from 'react';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { NotaFiscalDetalhe } from '../../types/fiscal';
import { fmtMoeda, fmtQuantidade } from '../../utils/estoqueFormat';
import { fmtChave, fmtCnpj, fmtDataHoraRecife, NIVEL_EMAIL, NIVEL_NOTA, ROTULO_EMAIL, ROTULO_TIPO_EMAIL, ROTULO_MANIFESTACAO, ROTULO_SITUACAO } from '../../utils/fiscalFormat';
import { Alerta, Selo } from './Elementos';
import { PainelManifestacao } from './PainelManifestacao';

/** Detalhe de uma nota: dados, itens, eventos, e-mails; baixar XML/DANFE, reenviar e-mail, anotar e marcar como lida. */
export function NotaDetalheModal({ id, aoFechar }: { id: string; aoFechar: () => void }) {
  const [ambiente, setAmbiente] = useState<1 | 2 | undefined>(undefined);
  const [config, setConfig] = useState<{ emailTrier: string | null } | null>(null);
  const [nota, setNota] = useState<NotaFiscalDetalhe | null>(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [observacao, setObservacao] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    fiscalService
      .nota(id)
      .then((n) => {
        if (!vivo) return;
        setNota(n);
        setObservacao(n.observacao ?? '');
        // abrir a nota é vê-la
        if (!n.lida) void fiscalService.atualizarNota(id, { lida: true }).then((atual) => vivo && setNota(atual));
      })
      .catch((e) => vivo && setErro(mensagemDeErro(e, 'Não foi possível abrir a nota.')));
    return () => {
      vivo = false;
    };
  }, [id]);

  useEffect(() => {
    fiscalService.configuracao().then((c) => { setAmbiente(c.ambiente); setConfig(c); }).catch(() => undefined);
  }, []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);

  async function executar(acao: () => Promise<unknown>, sucesso?: string) {
    setOcupado(true);
    setErro('');
    setAviso('');
    try {
      await acao();
      if (sucesso) setAviso(sucesso);
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível concluir a ação.'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="fis-detalhe" role="dialog" aria-modal="true" aria-label="Detalhe da nota fiscal" onClick={aoFechar}>
      <div className="fis-detalhe-painel" onClick={(e) => e.stopPropagation()}>
        <div className="fis-detalhe-topo">
          <div>
            <h2>NF-e {nota?.numero ?? ''}</h2>
            {nota ? <Selo nivel={NIVEL_NOTA[nota.situacao]} texto={ROTULO_SITUACAO[nota.situacao]} /> : null}
          </div>
          <button type="button" className="btn-ghost" onClick={aoFechar} aria-label="Fechar">
            ✕
          </button>
        </div>

        {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
        {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}
        {!nota && !erro ? <p className="fis-carregando">Carregando…</p> : null}

        {nota ? (
          <>
            <dl className="fis-dl">
              <dt>Fornecedor</dt>
              <dd>
                {nota.emitenteNome ?? '—'} <small>({fmtCnpj(nota.emitenteCnpj)})</small>
              </dd>
              <dt>Número / série</dt>
              <dd>
                {nota.numero ?? '—'} / {nota.serie ?? '—'}
              </dd>
              <dt>Emissão</dt>
              <dd>{fmtDataHoraRecife(nota.dataEmissao)}</dd>
              <dt>Autorização</dt>
              <dd>
                {nota.protocolo ?? '—'} · {fmtDataHoraRecife(nota.dataAutorizacao)}
              </dd>
              <dt>Valor total</dt>
              <dd>{fmtMoeda(nota.valorTotal)}</dd>
              <dt>Chave de acesso</dt>
              <dd className="fis-mono">{fmtChave(nota.chave)}</dd>
              <dt>Documento</dt>
              <dd>{nota.temXml ? 'XML completo' : 'Só o resumo (o XML completo depende da ciência da operação)'}</dd>
              <dt>Manifestação</dt>
              <dd>{ROTULO_MANIFESTACAO[nota.manifestacao]}</dd>
              {nota.canceladaEm ? (
                <>
                  <dt>Cancelada em</dt>
                  <dd>{fmtDataHoraRecife(nota.canceladaEm)}</dd>
                </>
              ) : null}
            </dl>

            <div className="fis-linha-acoes">
              {config?.emailTrier ? (
                <button type="button" className="btn-ghost" disabled={ocupado || !nota.temXml || nota.situacao !== 'AUTORIZADA'} onClick={() => void executar(async () => { await fiscalService.enviarAoTrier(nota.id); setNota(await fiscalService.nota(nota.id)); }, 'XML enviado para a caixa do Trier. Veja o resultado em "Envios por e-mail".')}>
                  Enviar XML ao Trier
                </button>
              ) : null}
              <button type="button" className="btn-primary" disabled={ocupado || !nota.temXml} onClick={() => void executar(() => fiscalService.baixarXml(nota.id, nota.chave))}>
                Baixar XML
              </button>
              <button type="button" className="btn-ghost" disabled={ocupado || !nota.temXml} onClick={() => void executar(() => fiscalService.baixarDanfe(nota.id, nota.chave))}>
                Baixar DANFE (simplificado)
              </button>
              <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => void executar(async () => { await fiscalService.reenviarEmailDaNota(nota.id); setNota(await fiscalService.nota(nota.id)); }, 'Reenvio pedido. Veja o resultado em "Envios por e-mail".')}>
                Reenviar por e-mail
              </button>
              <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => void executar(async () => setNota(await fiscalService.atualizarNota(nota.id, { lida: !nota.lida })))}>
                {nota.lida ? 'Marcar como não lida' : 'Marcar como lida'}
              </button>
            </div>

            <label className="field">
              <span>Observação interna</span>
              <textarea rows={2} value={observacao} maxLength={1000} onChange={(e) => setObservacao(e.target.value)} onBlur={() => observacao !== (nota.observacao ?? '') && void executar(async () => setNota(await fiscalService.atualizarNota(nota.id, { observacao })), 'Observação salva.')} />
            </label>

            <PainelManifestacao nota={nota} ambiente={ambiente} aoAtualizar={setNota} />

            <h3>Itens ({nota.itens.length})</h3>
            {nota.itens.length === 0 ? (
              <p className="fis-dica">Sem itens: a nota só chegou em resumo.</p>
            ) : (
              <div className="fis-rolagem">
                <table className="data-table fis-tabela">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Descrição</th>
                      <th>NCM</th>
                      <th>CFOP</th>
                      <th className="fis-direita">Qtd.</th>
                      <th className="fis-direita">Vl. unit.</th>
                      <th className="fis-direita">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nota.itens.map((item, i) => (
                      <tr key={`${item.codigo}-${i}`}>
                        <td>{item.codigo}</td>
                        <td>{item.descricao}</td>
                        <td>{item.ncm ?? '—'}</td>
                        <td>{item.cfop ?? '—'}</td>
                        <td className="fis-direita">
                          {fmtQuantidade(item.quantidade)} {item.unidade ?? ''}
                        </td>
                        <td className="fis-direita">{fmtMoeda(item.valorUnitario)}</td>
                        <td className="fis-direita">{fmtMoeda(item.valorTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <h3>Eventos ({nota.eventos.length})</h3>
            {nota.eventos.length === 0 ? (
              <p className="fis-dica">Nenhum evento (cancelamento, manifestação…) registrado.</p>
            ) : (
              <ul>
                {nota.eventos.map((ev) => (
                  <li key={ev.id}>
                    {ev.descricao} <small>({ev.tipoEvento}) · {fmtDataHoraRecife(ev.dataEvento)} · protocolo {ev.protocolo ?? '—'}</small>
                  </li>
                ))}
              </ul>
            )}

            <h3>E-mails</h3>
            {nota.emails.length === 0 ? (
              <p className="fis-dica">Nenhum e-mail foi enfileirado para esta nota.</p>
            ) : (
              <ul>
                {nota.emails.map((em) => (
                  <li key={em.id}>
                    <Selo nivel={NIVEL_EMAIL[em.situacao]} texto={ROTULO_EMAIL[em.situacao]} /> {ROTULO_TIPO_EMAIL[em.tipo]}
                    {em.porLink ? ' · por link' : ''} · {em.enviadoEm ? fmtDataHoraRecife(em.enviadoEm) : `${em.tentativas} tentativa(s)`}
                    {em.erro ? <small className="fis-dica"> — {em.erro}</small> : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
