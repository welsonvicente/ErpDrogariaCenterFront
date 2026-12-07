import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alerta, Selo } from '../../components/fiscal/Elementos';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { EmailFiscalComNota, SituacaoEmail } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtDataHoraRecife, NIVEL_EMAIL, ROTULO_EMAIL } from '../../utils/fiscalFormat';

export function FiscalEmailsPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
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

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function reenviarFalhos() {
    setOcupado(true);
    setAviso('');
    try {
      const r = await fiscalService.reenviarFalhos();
      setAviso(r.reenfileirados ? `${r.reenfileirados} e-mail(s) voltaram para a fila.` : 'Nenhum e-mail com falha.');
      await carregar();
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
          <h1>Envios por e-mail</h1>
          <small>Fila de e-mails das notas recebidas (XML + DANFE). Cada nota entra uma vez na fila.</small>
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
      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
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
                  <td>{e.tipo === 'XML' ? 'XML + DANFE' : 'Aviso (resumo)'}</td>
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
