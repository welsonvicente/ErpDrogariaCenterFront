import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { NotaFiscalDetalhe, TipoManifestacao } from '../../types/fiscal';
import { fmtDataHoraRecife, ROTULO_MANIFESTACAO, ROTULO_TIPO_MANIFESTACAO } from '../../utils/fiscalFormat';
import { Alerta } from './Elementos';

const EXPLICACAO: Record<TipoManifestacao, string> = {
  CIENCIA: 'Informa à SEFAZ que você tem conhecimento da nota. Não confirma a compra, e libera o XML completo na próxima consulta.',
  CONFIRMACAO: 'Confirma que a mercadoria foi recebida e que a operação aconteceu como na nota. É uma decisão final: não dá para mudar depois.',
  DESCONHECIMENTO: 'Declara que você NÃO reconhece esta operação (nota que não é sua, fraude, erro de destinatário). É uma decisão final.',
  NAO_REALIZADA: 'Declara que a operação não se concretizou (mercadoria recusada, devolvida ou não entregue). Exige uma justificativa. É uma decisão final.',
};

/**
 * Manifestação do destinatário de uma nota: ciência e confirmação (gerência) e desconhecimento / operação não realizada
 * (só administrador). Nada é enviado sem a pessoa confirmar o que está fazendo; a assinatura é feita no servidor.
 */
export function PainelManifestacao({ nota, ambiente, aoAtualizar }: { nota: NotaFiscalDetalhe; ambiente?: 1 | 2; aoAtualizar: (n: NotaFiscalDetalhe) => void }) {
  const { usuario } = useAuth();
  const ehAdmin = usuario?.perfil === 'ADMIN';
  const [escolhida, setEscolhida] = useState<TipoManifestacao | null>(null);
  const [justificativa, setJustificativa] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  const final = ['CONFIRMACAO', 'DESCONHECIMENTO', 'NAO_REALIZADA'].includes(nota.manifestacao);
  const podeManifestar = nota.situacao === 'AUTORIZADA' && !final;
  const opcoes: TipoManifestacao[] = [];
  if (podeManifestar && nota.manifestacao === 'SEM_MANIFESTACAO') opcoes.push('CIENCIA');
  if (podeManifestar) opcoes.push('CONFIRMACAO');
  if (podeManifestar && ehAdmin) opcoes.push('DESCONHECIMENTO', 'NAO_REALIZADA');

  const justificativaOk = escolhida !== 'NAO_REALIZADA' || (justificativa.trim().length >= 15 && justificativa.trim().length <= 255);

  async function enviar() {
    if (!escolhida) return;
    setEnviando(true);
    setErro('');
    setAviso('');
    try {
      const r = await fiscalService.manifestar(nota.id, escolhida, escolhida === 'NAO_REALIZADA' ? justificativa.trim() : undefined);
      aoAtualizar(r.nota);
      setAviso(`${ROTULO_TIPO_MANIFESTACAO[escolhida]} registrada na SEFAZ${r.resultado.protocolo ? ` (protocolo ${r.resultado.protocolo})` : ''}.`);
      setEscolhida(null);
      setJustificativa('');
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível enviar a manifestação.'));
      // a SEFAZ pode ter respondido "já registrado": recarrega para refletir o estado real
      void fiscalService.nota(nota.id).then(aoAtualizar).catch(() => undefined);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-label="Manifestação do destinatário">
      <h3>Manifestação do destinatário</h3>
      <p>
        Situação: <b>{ROTULO_MANIFESTACAO[nota.manifestacao]}</b>
      </p>
      {aviso ? <Alerta nivel="verde">{aviso}</Alerta> : null}
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}

      {nota.situacao !== 'AUTORIZADA' ? <p className="fis-dica">Nota {nota.situacao === 'CANCELADA' ? 'cancelada' : 'denegada'}: não há o que manifestar.</p> : null}
      {final ? <p className="fis-dica">Já existe uma decisão final registrada. A SEFAZ não aceita outra manifestação para esta nota.</p> : null}

      {opcoes.length > 0 ? (
        <>
          <div className="fis-linha-acoes">
            {opcoes.map((tipo) => (
              <button key={tipo} type="button" className={tipo === 'CIENCIA' ? 'btn-primary' : 'btn-ghost'} disabled={enviando} onClick={() => { setEscolhida(tipo); setErro(''); setAviso(''); }}>
                {ROTULO_TIPO_MANIFESTACAO[tipo]}
              </button>
            ))}
          </div>
          {!ehAdmin ? <p className="fis-dica">Desconhecimento e “operação não realizada” só podem ser enviados por um administrador.</p> : null}
        </>
      ) : null}

      {escolhida ? (
        <div className="fis-confirma" role="group" aria-label={`Confirmar ${ROTULO_TIPO_MANIFESTACAO[escolhida]}`}>
          <p>
            <b>{ROTULO_TIPO_MANIFESTACAO[escolhida]}.</b> {EXPLICACAO[escolhida]}
          </p>
          {ambiente === 2 ? <p className="fis-dica">Ambiente de HOMOLOGAÇÃO: o evento vai para a SEFAZ de testes e não vale como manifestação real.</p> : null}
          {ambiente === 1 ? <p className="fis-dica">Ambiente de PRODUÇÃO: o evento é registrado de verdade na SEFAZ.</p> : null}
          {escolhida === 'NAO_REALIZADA' ? (
            <label className="field">
              <span>Justificativa (15 a 255 caracteres)</span>
              <textarea rows={2} maxLength={255} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
            </label>
          ) : null}
          <div className="fis-linha-acoes">
            <button type="button" className="btn-primary" disabled={enviando || !justificativaOk} onClick={() => void enviar()}>
              {enviando ? 'Enviando à SEFAZ…' : 'Confirmar e enviar à SEFAZ'}
            </button>
            <button type="button" className="btn-ghost" disabled={enviando} onClick={() => setEscolhida(null)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : null}

      {nota.manifestacoes.length > 0 ? (
        <>
          <h4>Histórico enviado por aqui</h4>
          <ul>
            {nota.manifestacoes.map((m) => (
              <li key={m.id}>
                <b>{ROTULO_TIPO_MANIFESTACAO[m.tipo]}</b> — {m.situacao === 'REGISTRADA' ? 'registrada' : m.situacao === 'REJEITADA' ? 'rejeitada' : 'falha de envio'} ·{' '}
                {fmtDataHoraRecife(m.enviadoEm)} · {m.origem === 'AUTOMATICA' ? 'automática' : `por ${m.usuarioNome ?? '—'}`}
                {m.protocolo ? ` · protocolo ${m.protocolo}` : ''}
                {m.ambiente === 2 ? ' · homologação' : ''}
                {m.situacao !== 'REGISTRADA' && m.motivo ? <small className="fis-dica"> — {m.cstat ? `cStat ${m.cstat}: ` : ''}{m.motivo}</small> : null}
                {m.justificativa ? <small className="fis-dica"> — “{m.justificativa}”</small> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
