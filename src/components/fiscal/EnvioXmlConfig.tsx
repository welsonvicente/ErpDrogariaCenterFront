import { useState, type FormEvent } from 'react';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { ConfiguracaoFiscal, ModoEnvioXml, PainelFiscal } from '../../types/fiscal';
import { fmtDataHoraRecife } from '../../utils/fiscalFormat';
import { Alerta } from './Elementos';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;
const lerEmails = (texto: string) => texto.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);

interface Props {
  config: ConfiguracaoFiscal;
  painel: PainelFiscal | null;
  ehAdmin: boolean;
  /** Chamado depois de salvar, com a configuração nova. */
  aoSalvar: (config: ConfiguracaoFiscal) => void;
  /** Chamado depois de "Enviar XML agora" (para a tela recarregar números e histórico). */
  aoEnviarAgora: () => void;
}

/**
 * Seção "Configurações de envio de XML": modo (imediato ou em lote), horário do lote, destinatários e o botão
 * "Enviar XML agora" (que vale em qualquer modo e não mexe no horário do próximo lote). Só ADMIN altera; gerente vê e
 * pode mandar agora.
 */
export function EnvioXmlConfig({ config, painel, ehAdmin, aoSalvar, aoEnviarAgora }: Props) {
  const [modo, setModo] = useState<ModoEnvioXml>(config.modoEnvioXml);
  const [horario, setHorario] = useState(config.horarioEnvioLote);
  const [emails, setEmails] = useState(config.emailsDestino.join('\n'));
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const alterado = modo !== config.modoEnvioXml || horario !== config.horarioEnvioLote || lerEmails(emails).join(',') !== config.emailsDestino.join(',');
  const pendentes = painel?.xmlPendentes ?? 0;

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    setAviso('');
    const lista = lerEmails(emails);
    const ruim = lista.find((x) => !EMAIL.test(x));
    if (ruim) return setErro(`E-mail inválido: ${ruim}`);
    if (!HORARIO.test(horario)) return setErro('Informe o horário no formato HH:MM (de 00:00 a 23:59).');
    if (modo === 'IMEDIATO' && config.modoEnvioXml === 'LOTE' && pendentes > 0 && !window.confirm(`Há ${pendentes} XML aguardando o lote. Ao passar para o envio imediato, eles saem agora, um e-mail por nota (e não em um e-mail só). Continuar?`)) return;
    setSalvando(true);
    try {
      const nova = await fiscalService.salvarEnvioXml({ modoEnvioXml: modo, horarioEnvioLote: horario, emailsDestino: lista });
      aoSalvar(nova);
      setAviso('Configurações de envio salvas.');
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível salvar.'));
    } finally {
      setSalvando(false);
    }
  }

  async function enviarAgora() {
    setErro('');
    setAviso('');
    if (alterado && ehAdmin && !window.confirm('Há alterações ainda não salvas. O envio usa as configurações já salvas. Enviar mesmo assim?')) return;
    setEnviando(true);
    try {
      const r = await fiscalService.enviarXmlAgora();
      setAviso(r.mensagem);
      aoEnviarAgora();
    } catch (err) {
      setErro(mensagemDeErro(err, 'Não foi possível enviar agora.'));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="card fis-painel" onSubmit={(e) => void salvar(e)} aria-label="Configurações de envio de XML">
      <h2>Configurações de envio de XML</h2>
      {!config.smtpConfigurado ? <Alerta nivel="amarelo">O servidor ainda não tem o SMTP configurado: os XML ficam pendentes até isso ser feito.</Alerta> : null}
      {!config.enviarEmail ? <Alerta nivel="amarelo">O envio de e-mail da gestão está desligado em Configurações: o lote automático não envia (o botão “Enviar XML agora” continua funcionando).</Alerta> : null}
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}

      <fieldset disabled={!ehAdmin || salvando} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="fis-checks">
          <label>
            <input type="radio" name="modoEnvioXml" checked={modo === 'LOTE'} onChange={() => setModo('LOTE')} />
            <span>
              Envio em lote (recomendado)
              <small>Os XML novos se acumulam e saem em um único e-mail por dia, no horário abaixo (inclusive sábados, domingos e feriados), cada XML anexado separadamente. Sem documento novo, não envia e-mail.</small>
            </span>
          </label>
          <label>
            <input type="radio" name="modoEnvioXml" checked={modo === 'IMEDIATO'} onChange={() => setModo('IMEDIATO')} />
            <span>
              Envio imediato
              <small>Um e-mail por NF-e, assim que o XML completo estiver disponível. Gera mais e-mails.</small>
            </span>
          </label>
        </div>
        <div className="fis-form-grid">
          <label className="field">
            <span>Horário do envio em lote (Recife)</span>
            <input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} disabled={modo !== 'LOTE'} required />
            <small className="fis-dica">Padrão 06:30. Trocar o horário nunca reenvia o que já foi enviado.</small>
          </label>
        </div>
        <label className="field">
          <span>E-mails de destino (um por linha)</span>
          <textarea rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="compras@drogariacenter.com.br" />
        </label>
      </fieldset>

      <p className="fis-dica">
        A consulta à SEFAZ continua a cada {config.intervaloMinutos} minutos, independente do modo de envio. Modo atual: <strong>{config.modoEnvioXml === 'LOTE' ? `em lote às ${config.horarioEnvioLote}` : 'imediato'}</strong>
        {config.modoEnvioXml === 'LOTE' && painel?.proximoEnvioEm ? <> · próximo envio: <strong>{fmtDataHoraRecife(painel.proximoEnvioEm)}</strong></> : null}.
      </p>

      <div className="fis-linha-acoes">
        {ehAdmin ? (
          <button type="submit" className="btn-primary" disabled={salvando || !alterado}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </button>
        ) : null}
        <button type="button" className="btn-ghost" disabled={enviando} onClick={() => void enviarAgora()} title="Junta todos os XML pendentes em um e-mail agora. Não muda o horário do próximo envio automático.">
          {enviando ? 'Enviando…' : `Enviar XML agora${pendentes ? ` (${pendentes} pendente${pendentes === 1 ? '' : 's'})` : ''}`}
        </button>
      </div>
      {!ehAdmin ? <p className="fis-dica">Somente administradores alteram o modo, o horário e os destinatários.</p> : null}
    </form>
  );
}
