import { useEffect, useState } from 'react';
import { Alerta, Selo } from '../../components/fiscal/Elementos';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { DiagnosticoFiscal } from '../../types/fiscal';
import { fmtDataHoraRecife, rotuloCstat } from '../../utils/fiscalFormat';

/** Histórico de consultas + estado das peças. Nunca mostra certificado, senha, chave de cifra nem credenciais de e-mail. */
export function FiscalLogsPage() {
  const [d, setD] = useState<DiagnosticoFiscal | null>(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    fiscalService
      .diagnostico()
      .then(setD)
      .catch((e) => setErro(mensagemDeErro(e, 'Não foi possível carregar o diagnóstico.')));
  }, []);

  if (!d) return erro ? <p className="error-text" role="alert">{erro}</p> : <p className="fis-carregando">Carregando…</p>;
  const cert = d.certificado;

  return (
    <>
      <div className="fis-topo">
        <h1>Logs e diagnóstico</h1>
      </div>
      {!d.chaveFiscalPropria ? (
        <Alerta nivel="amarelo">O servidor ainda usa a chave de cifra padrão (derivada do JWT_SECRET). Em produção, defina FISCAL_CHAVE própria e guarde-a: sem ela, trocar o JWT_SECRET deixaria o certificado ilegível.</Alerta>
      ) : null}

      <div className="card fis-painel">
        <h2>Estado das peças</h2>
        <dl className="fis-dl">
          <dt>Ambiente</dt>
          <dd>{d.ambiente}</dd>
          <dt>Consulta automática</dt>
          <dd>
            <Selo nivel={d.consultaAtiva ? 'verde' : 'amarelo'} texto={d.consultaAtiva ? 'Ligada' : 'Desligada'} />
          </dd>
          <dt>Certificado</dt>
          <dd>
            {cert.existe ? <Selo nivel={cert.situacao === 'VALIDO' ? 'verde' : cert.situacao === 'VENCE_EM_BREVE' ? 'amarelo' : 'vermelho'} texto={`${cert.situacao === 'VALIDO' ? 'Válido' : cert.situacao === 'VENCE_EM_BREVE' ? 'Vence em breve' : 'Inválido'} — até ${fmtDataHoraRecife(cert.validoAte)}`} /> : <Selo nivel="vermelho" texto="Não cadastrado" />}
          </dd>
          <dt>E-mail (SMTP)</dt>
          <dd>
            <Selo nivel={d.smtp.configurado ? 'verde' : 'amarelo'} texto={d.smtp.configurado ? 'Configurado' : 'Não configurado'} />
          </dd>
          <dt>Último código da SEFAZ</dt>
          <dd>{rotuloCstat(d.ultimoCstat, d.ultimoMotivo)}</dd>
          <dt>NSU (último / máximo)</dt>
          <dd className="fis-mono">
            {d.ultNsu} / {d.maxNsu}
          </dd>
          <dt>Próxima consulta permitida</dt>
          <dd>{fmtDataHoraRecife(d.proximaConsultaEm)}</dd>
          <dt>Bloqueio da SEFAZ até</dt>
          <dd>{fmtDataHoraRecife(d.bloqueadoAte)}</dd>
          <dt>Fuso horário</dt>
          <dd>{d.fusoHorario}</dd>
          <dt>Endereço usado nos links</dt>
          <dd>{d.appUrl}</dd>
        </dl>
      </div>

      <div className="card fis-tabela-card">
        <h2 style={{ padding: '14px 18px 0', margin: 0, fontSize: 16 }}>Últimas consultas à SEFAZ</h2>
        <div className="fis-rolagem">
          <table className="data-table fis-tabela">
            <thead>
              <tr>
                <th>Início</th>
                <th>Origem</th>
                <th>Ambiente</th>
                <th>Resposta da SEFAZ</th>
                <th className="fis-direita">Chamadas</th>
                <th className="fis-direita">Documentos</th>
                <th className="fis-direita">Novas</th>
                <th>NSU</th>
                <th>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {d.consultasRecentes.map((c) => (
                <tr key={c.id}>
                  <td>{fmtDataHoraRecife(c.iniciadaEm)}</td>
                  <td>{c.origem === 'AGENDADA' ? 'Agendada' : 'Manual'}</td>
                  <td>{c.ambiente === 1 ? 'Produção' : 'Homologação'}</td>
                  <td>{rotuloCstat(c.cstat, c.motivo)}</td>
                  <td className="fis-direita">{c.chamadas}</td>
                  <td className="fis-direita">{c.documentos}</td>
                  <td className="fis-direita">{c.notasNovas}</td>
                  <td className="fis-mono">
                    {Number(c.nsuInicial)} → {Number(c.nsuFinal)}
                  </td>
                  <td>{c.sucesso ? <Selo nivel="verde" texto="OK" /> : <span title={c.erro ?? ''}><Selo nivel="vermelho" texto={c.erro ? c.erro.slice(0, 70) : 'Falhou'} /></span>}</td>
                </tr>
              ))}
              {d.consultasRecentes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="fis-vazio">
                    Nenhuma consulta ainda.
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
