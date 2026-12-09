import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alerta, Kpi, Selo } from '../../components/fiscal/Elementos';
import { EnvioXmlConfig } from '../../components/fiscal/EnvioXmlConfig';
import { EnvioXmlDetalheModal } from '../../components/fiscal/EnvioXmlDetalheModal';
import { useAuth } from '../../context/AuthContext';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { ConfiguracaoFiscal, EmailFiscalComNota, EnvioXml, PainelFiscal, SituacaoEmail } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtBytes, fmtDataHoraRecife, NIVEL_EMAIL, ROTULO_EMAIL, ROTULO_MODO_ENVIO, ROTULO_ORIGEM_ENVIO, ROTULO_TIPO_EMAIL } from '../../utils/fiscalFormat';

export function FiscalEmailsPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [painel, setPainel] = useState<PainelFiscal | null>(null);
  const [config, setConfig] = useState<ConfiguracaoFiscal | null>(null);
  const [envios, setEnvios] = useState<EnvioXml[] | null>(null);
  const [envioAberto, setEnvioAberto] = useState<string | null>(null);
  const [lista, setLista] = useState<EmailFiscalComNota[] | null>(null);
  const [situacao, setSituacao] = useState<SituacaoEmail | ''>('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setLista(await fiscalService.emails(situacao || undefined));
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível carregar os envios.'));
    }
  }, [situacao]);

  /** Indicadores, configuração e histórico da Central. */
  const carregarCentral = useCallback(async () => {
    try {
      const [p, c, h] = await Promise.all([fiscalService.painel(), fiscalService.configuracao(), fiscalService.envios()]);
      setPainel(p);
      setConfig(c);
      setEnvios(h);
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível carregar a Central de envios.'));
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);
  useEffect(() => {
    void carregarCentral();
  }, [carregarCentral]);

  async function reenviarFalhos() {
    setOcupado(true);
    setAviso('');
    try {
      const r = await fiscalService.reenviarFalhos();
      setAviso(r.reenfileirados ? `${r.reenfileirados} e-mail(s) voltaram para a fila.` : 'Nenhum e-mail com falha.');
      await carregar();
      void carregarCentral();
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível reenviar.'));
    } finally {
      setOcupado(false);
    }
  }
  async function reenviar(notaId: string) {
    setOcupado(true);
    setAviso('');
    try {
      await fiscalService.reenviarEmailDaNota(notaId);
      setAviso('Reenvio pedido.');
      await carregar();
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível reenviar.'));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <div className="fis-topo">
        <div>
          <h1>Central de envios de XML</h1>
          <small>Acompanhe o que foi recebido, guardado e enviado por e-mail. Cada nota fiscal é enviada uma única vez.</small>
        </div>
      </div>
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}

      {painel ? (
        <section className="fis-kpis" aria-label="Indicadores de envio de XML">
          <Kpi titulo="NF-e identificadas hoje" valor={painel.recebidasHoje} />
          <Kpi titulo="XML armazenados" valor={painel.xmlArmazenados} apoio="Guardados no sistema (seguros mesmo sem envio)" />
          <Kpi titulo="XML pendentes de envio" valor={painel.xmlPendentes} nivel={painel.xmlPendentes > 0 ? 'amarelo' : 'verde'} />
          <Kpi titulo="XML enviados hoje" valor={painel.xmlEnviadosHoje} />
          <Kpi titulo="Duplicados identificados" valor={painel.xmlDuplicadosHoje} apoio={`${painel.xmlDuplicadosTotal} no total — não foram recadastrados nem reenviados`} />
          <Kpi titulo="Falhas de envio" valor={painel.xmlFalhos} nivel={painel.xmlFalhos > 0 ? 'vermelho' : 'verde'} />
          <Kpi titulo="Último envio" valor={<span style={{ fontSize: 16 }}>{fmtDataHoraRecife(painel.ultimoEnvioEm)}</span>} />
          <Kpi
            titulo="Próximo envio agendado"
            valor={<span style={{ fontSize: 16 }}>{painel.modoEnvioXml === 'LOTE' ? fmtDataHoraRecife(painel.proximoEnvioEm) : 'Imediato'}</span>}
            apoio={`Modo: ${ROTULO_MODO_ENVIO[painel.modoEnvioXml]}${painel.modoEnvioXml === 'LOTE' ? ` às ${painel.horarioEnvioLote}` : ''}`}
          />
        </section>
      ) : null}

      {config ? (
        <EnvioXmlConfig
          key={`${config.modoEnvioXml}|${config.horarioEnvioLote}|${config.emailsDestino.join(',')}`}
          config={config}
          painel={painel}
          ehAdmin={usuario?.perfil === 'ADMIN'}
          aoSalvar={(nova) => {
            setConfig(nova);
            void carregarCentral();
          }}
          aoEnviarAgora={() => {
            void carregarCentral();
            void carregar();
          }}
        />
      ) : null}

      <div className="card fis-tabela-card">
        <h2 style={{ margin: '12px 16px 0' }}>Histórico de envios</h2>
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Data e hora</th>
                <th>Tipo</th>
                <th>Situação</th>
                <th>XML</th>
                <th>Destino</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {envios?.map((h) => (
                <tr key={h.id}>
                  <td>{fmtDataHoraRecife(h.iniciadoEm)}</td>
                  <td>
                    {ROTULO_ORIGEM_ENVIO[h.origem]}
                    {h.partes > 1 ? ` (parte ${h.parte}/${h.partes})` : ''}
                    <br />
                    <small className="fis-dica">Modo {ROTULO_MODO_ENVIO[h.modo]}</small>
                  </td>
                  <td>
                    <Selo nivel={h.situacao === 'ENVIADO' ? 'verde' : 'vermelho'} texto={h.situacao === 'ENVIADO' ? 'Enviado' : 'Falhou'} />
                    {h.erro ? <small className="fis-dica"> {h.erro}</small> : null}
                  </td>
                  <td>
                    {h.quantidade} <small className="fis-dica">({fmtBytes(h.tamanhoBytes)})</small>
                  </td>
                  <td>{h.destinatarios.join(', ')}</td>
                  <td>
                    <button type="button" className="btn-ghost fis-botao-mini" onClick={() => setEnvioAberto(h.id)}>
                      Ver detalhes
                    </button>
                  </td>
                </tr>
              ))}
              {envios && envios.length === 0 ? (
                <tr>
                  <td colSpan={6} className="fis-vazio">
                    Nenhum envio de XML ainda.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      {envioAberto ? <EnvioXmlDetalheModal id={envioAberto} aoFechar={() => setEnvioAberto(null)} /> : null}

      <div className="fis-topo">
        <div>
          <h2>Fila por nota</h2>
          <small>Situação de cada e-mail, nota a nota (XML, avisos de resumo e envio ao Trier).</small>
        </div>
        <div className="fis-acoes">
          <select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoEmail | '')} aria-label="Filtrar por situação">
            <option value="">Todas as situações</option>
            {(Object.keys(ROTULO_EMAIL) as SituacaoEmail[]).map((s) => (
              <option key={s} value={s}>
                {ROTULO_EMAIL[s]}
              </option>
            ))}
          </select>
          <button type="button" className="btn-ghost" disabled={ocupado} onClick={() => void reenviarFalhos()}>
            Reenviar os que falharam
          </button>
        </div>
      </div>
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}

      <div className="card fis-tabela-card">
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Nota</th>
                <th>Tipo</th>
                <th>Situação</th>
                <th>Tentativas</th>
                <th>Enviado em</th>
                <th>Observação</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {lista?.map((e) => (
                <tr key={e.id}>
                  <td>
                    <button type="button" className="est-link" onClick={() => navigate(`/${orgSlug}/gerente/fiscal/notas?nota=${e.notaId}`)}>
                      NF {e.nota.numero ?? '—'}
                    </button>
                    <br />
                    <small className="fis-dica">
                      {e.nota.emitenteNome ?? '—'} · {fmtMoeda(e.nota.valorTotal)}
                    </small>
                  </td>
                  <td>{ROTULO_TIPO_EMAIL[e.tipo]}</td>
                  <td>
                    <Selo nivel={NIVEL_EMAIL[e.situacao]} texto={ROTULO_EMAIL[e.situacao]} />
                  </td>
                  <td>{e.tentativas}</td>
                  <td>{fmtDataHoraRecife(e.enviadoEm)}</td>
                  <td>
                    {e.porLink ? 'Enviado com link (anexos grandes). ' : ''}
                    {e.erro ?? (e.situacao === 'FALHOU' && e.proximaTentativaEm ? `Nova tentativa em ${fmtDataHoraRecife(e.proximaTentativaEm)}` : '')}
                  </td>
                  <td>
                    <button type="button" className="btn-ghost fis-botao-mini" disabled={ocupado} onClick={() => void reenviar(e.notaId)}>
                      Reenviar
                    </button>
                  </td>
                </tr>
              ))}
              {lista && lista.length === 0 ? (
                <tr>
                  <td colSpan={7} className="fis-vazio">
                    Nenhum e-mail na fila ainda.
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
