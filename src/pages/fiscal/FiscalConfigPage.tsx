import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Alerta } from '../../components/fiscal/Elementos';
import { useAuth } from '../../context/AuthContext';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { ConfiguracaoFiscal, DadosConfiguracaoFiscal } from '../../types/fiscal';
import { fmtCnpj, fmtDataHoraRecife } from '../../utils/fiscalFormat';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Separa por vírgula, ponto e vírgula ou quebra de linha. */
const lerEmails = (texto: string) => texto.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);

export function FiscalConfigPage() {
  const { usuario } = useAuth();
  const ehAdmin = usuario?.perfil === 'ADMIN';
  const [config, setConfig] = useState<ConfiguracaoFiscal | null>(null);
  const [form, setForm] = useState<DadosConfiguracaoFiscal | null>(null);
  const [emails, setEmails] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);

  const aplicar = useCallback((c: ConfiguracaoFiscal) => {
    setConfig(c);
    setForm({
      cnpj: c.cnpj,
      ufAutor: c.ufAutor,
      ambiente: c.ambiente,
      consultaAtiva: c.consultaAtiva,
      intervaloMinutos: c.intervaloMinutos,
      emailsDestino: c.emailsDestino,
      enviarEmail: c.enviarEmail,
      emailTrier: c.emailTrier,
      automaticoAPartirDe: c.automaticoAPartirDe,
      avisarResumo: c.avisarResumo,
      anexarDanfe: c.anexarDanfe,
      limiteAnexosMb: c.limiteAnexosMb,
      cienciaAutomatica: c.cienciaAutomatica,
    });
    setEmails(c.emailsDestino.join('\n'));
  }, []);

  useEffect(() => {
    fiscalService
      .configuracao()
      .then(aplicar)
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar a configuração.')));
  }, [aplicar]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const lista = lerEmails(emails);
    const ruim = lista.find((x) => !EMAIL.test(x));
    if (ruim) {
      setErro(`E-mail inválido: ${ruim}`);
      return;
    }
    if ((form.cienciaAutomatica || form.emailTrier) && !form.automaticoAPartirDe) {
      setErro('Informe a partir de qual data de emissão as rotinas automáticas valem (campo "Só notas emitidas a partir de"). Sem isso a primeira consulta trataria até 90 dias de notas antigas.');
      return;
    }
    if (form.ambiente === 1 && config?.ambiente !== 1 && !window.confirm('Passar para o ambiente de PRODUÇÃO? As consultas passam a usar a SEFAZ real. Faça isso só depois de validar o funcionamento com a gerência.')) return;
    setSalvando(true);
    setErro('');
    setAviso('');
    try {
      aplicar(await fiscalService.salvarConfiguracao({ ...form, emailsDestino: lista }));
      setAviso('Configuração salva.');
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível salvar.'));
    } finally {
      setSalvando(false);
    }
  }

  if (!form || !config) return erro ? <p className="error-text" role="alert">{erro}</p> : <p className="fis-carregando">Carregando…</p>;
  const set = <K extends keyof DadosConfiguracaoFiscal>(k: K, v: DadosConfiguracaoFiscal[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const travado = config.ultNsu !== '000000000000000';

  return (
    <>
      <div className="fis-topo">
        <h1>Configurações do Monitor Fiscal</h1>
      </div>
      {!ehAdmin ? <Alerta nivel="amarelo">Somente administradores podem alterar estas configurações. Você está vendo em modo leitura.</Alerta> : null}
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}
      {!config.smtpConfigurado ? <Alerta nivel="amarelo">O servidor ainda não tem o SMTP do e-mail da empresa configurado: os e-mails ficam na fila até isso ser feito (variáveis SMTP_* do servidor).</Alerta> : null}

      <form className="card fis-painel" onSubmit={(e) => void salvar(e)}>
        <fieldset disabled={!ehAdmin || salvando} style={{ border: 0, padding: 0, margin: 0 }}>
          <h2>Consulta à SEFAZ</h2>
          <div className="fis-form-grid">
            <label className="field">
              <span>CNPJ consultado</span>
              <input value={fmtCnpj(form.cnpj)} onChange={(e) => set('cnpj', e.target.value.replace(/\D/g, '').slice(0, 14))} inputMode="numeric" disabled={travado} />
            </label>
            <label className="field">
              <span>Ambiente</span>
              <select value={form.ambiente} onChange={(e) => set('ambiente', Number(e.target.value) as 1 | 2)} disabled={travado}>
                <option value={2}>Homologação (testes)</option>
                <option value={1}>Produção</option>
              </select>
            </label>
            <label className="field">
              <span>Intervalo entre consultas (minutos)</span>
              <input type="number" min={60} max={1440} value={form.intervaloMinutos} onChange={(e) => set('intervaloMinutos', Number(e.target.value))} />
              <small className="fis-dica">Mínimo de 60: é o que a SEFAZ exige quando não há notas novas.</small>
            </label>
          </div>
          {travado ? <p className="fis-dica">CNPJ e ambiente ficam travados depois da primeira consulta, para o controle de NSU nunca se misturar.</p> : null}
          <div className="fis-checks">
            <label>
              <input type="checkbox" checked={form.consultaAtiva} onChange={(e) => set('consultaAtiva', e.target.checked)} />
              <span>
                Consulta automática ligada
                <small>Nasce desligada. Só liga com certificado válido. Consulta a cada intervalo, respeitando as esperas da SEFAZ.</small>
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset disabled={!ehAdmin || salvando} style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
          <h2>E-mails</h2>
          <label className="field">
            <span>Destinatários (um por linha)</span>
            <textarea rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="compras@drogariacenter.com.br" />
          </label>
          <label className="field">
            <span>E-mail do Trier (caixa que o Trier lê para importar a NF-e)</span>
            <input type="email" value={form.emailTrier ?? ''} onChange={(e) => set('emailTrier', e.target.value.trim() === '' ? null : e.target.value)} placeholder="xml@drogariacenter.com.br" />
            <small className="fis-dica">
              Cada nota que chega com o XML completo vai para esse endereço em um e-mail só com o XML anexado (sem DANFE e sem aviso), no formato que o Trier busca. Vazio = não envia.
              Funciona mesmo com os e-mails da gestão desligados. Notas que chegam só em resumo seguem depois, quando a ciência liberar o XML.
            </small>
          </label>
          <div className="fis-checks">
            <label>
              <input type="checkbox" checked={form.enviarEmail} onChange={(e) => set('enviarEmail', e.target.checked)} />
              <span>Enviar e-mail quando chegar uma nota nova</span>
            </label>
            <label>
              <input type="checkbox" checked={form.anexarDanfe} onChange={(e) => set('anexarDanfe', e.target.checked)} />
              <span>
                Anexar o DANFE simplificado junto com o XML
                <small>O DANFE do sistema é um documento de conferência; o documento fiscal é o XML.</small>
              </span>
            </label>
            <label>
              <input type="checkbox" checked={form.avisarResumo} onChange={(e) => set('avisarResumo', e.target.checked)} />
              <span>
                Avisar também as notas que só chegaram em resumo
                <small>Sem anexo; o XML completo só vem depois da ciência da operação.</small>
              </span>
            </label>
          </div>
          <label className="field">
            <span>Tamanho máximo dos anexos (MB)</span>
            <input type="number" min={1} max={25} value={form.limiteAnexosMb} onChange={(e) => set('limiteAnexosMb', Number(e.target.value))} />
            <small className="fis-dica">Acima disso o e-mail leva um link privado (é preciso estar logado) em vez dos arquivos.</small>
          </label>
        </fieldset>

        <fieldset disabled={!ehAdmin} style={{ border: 0, padding: 0, margin: '12px 0 0' }}>
          <h2>Manifestação automática</h2>
          <label className="field">
            <span>Rotinas automáticas: só notas emitidas a partir de</span>
            <input type="date" value={form.automaticoAPartirDe ?? ''} onChange={(e) => set('automaticoAPartirDe', e.target.value === '' ? null : e.target.value)} />
            <small className="fis-dica">
              Vale para a ciência automática e para o envio automático ao Trier. A primeira consulta em produção traz até ~90 dias de notas; com esta data, só as emitidas a partir dela são tratadas sozinhas.
              As anteriores continuam na lista, e você pode dar ciência ou enviar ao Trier uma a uma. Obrigatória para ligar qualquer uma das duas rotinas (sugestão: a data de hoje).
            </small>
          </label>
          <div className="fis-checks">
            <label>
              <input type="checkbox" checked={!!form.cienciaAutomatica} onChange={(e) => set('cienciaAutomatica', e.target.checked)} />
              <span>
                Dar ciência da operação automaticamente
                <small>
                  Depois de cada consulta, o sistema envia à SEFAZ a ciência das notas que chegaram só em resumo, para que o XML completo seja liberado na consulta seguinte.
                  É só a ciência: confirmação, desconhecimento e “operação não realizada” são sempre decididos por uma pessoa.
                </small>
              </span>
            </label>
          </div>
        </fieldset>

        {ehAdmin ? (
          <div className="fis-linha-acoes">
            <button type="submit" className="btn-primary" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar configurações'}
            </button>
          </div>
        ) : null}
      </form>

      <div className="card fis-painel">
        <h2>Estado da leitura</h2>
        <dl className="fis-dl">
          <dt>Último NSU lido</dt>
          <dd className="fis-mono">{config.ultNsu}</dd>
          <dt>Maior NSU da SEFAZ</dt>
          <dd className="fis-mono">{config.maxNsu}</dd>
          <dt>Última consulta</dt>
          <dd>{fmtDataHoraRecife(config.ultimaConsultaEm)}</dd>
          <dt>Próxima consulta permitida</dt>
          <dd>{fmtDataHoraRecife(config.proximaConsultaEm)}</dd>
          <dt>Bloqueio da SEFAZ até</dt>
          <dd>{fmtDataHoraRecife(config.bloqueadoAte)}</dd>
        </dl>
      </div>
    </>
  );
}
