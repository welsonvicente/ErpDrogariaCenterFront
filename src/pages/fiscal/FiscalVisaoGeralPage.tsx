import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alerta, Kpi, Selo } from '../../components/fiscal/Elementos';
import { fiscalService, mensagemDeErro } from '../../services/fiscalService';
import type { PainelFiscal, ResultadoConsultaFiscal } from '../../types/fiscal';
import { fmtMoeda } from '../../utils/estoqueFormat';
import { fmtDataHoraRecife, rotuloCstat } from '../../utils/fiscalFormat';

export function FiscalVisaoGeralPage() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const navigate = useNavigate();
  const [painel, setPainel] = useState<PainelFiscal | null>(null);
  const [erro, setErro] = useState('');
  const [erroConsulta, setErroConsulta] = useState('');
  const [consultando, setConsultando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoConsultaFiscal | null>(null);

  const carregar = useCallback(async () => {
    try {
      setPainel(await fiscalService.painel());
      setErro('');
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível carregar o painel do Monitor Fiscal.'));
    }
  }, []);

  useEffect(() => {
    void carregar();
    const relogio = setInterval(() => void carregar(), 60_000);
    return () => clearInterval(relogio);
  }, [carregar]);

  async function consultarAgora() {
    setConsultando(true);
    setResultado(null);
    setErroConsulta('');
    try {
      setResultado(await fiscalService.consultarAgora());
    } catch (e) {
      setErroConsulta(mensagemDeErro(e, 'Não foi possível consultar a SEFAZ agora.'));
    } finally {
      setConsultando(false);
      void carregar();
    }
  }

  const irPara = (caminho: string) => navigate(`/${orgSlug}/gerente/fiscal/${caminho}`);

  if (!painel) return erro ? <p className="error-text" role="alert">{erro}</p> : <p className="fis-carregando">Carregando o Monitor Fiscal…</p>;
  const cert = painel.certificado;
  const bloqueado = !!painel.bloqueadoAte && new Date(painel.bloqueadoAte) > new Date();

  return (
    <>
      <div className="fis-topo">
        <div>
          <h1>Monitor Fiscal</h1>
          <small>Notas fiscais de entrada recebidas da SEFAZ · Drogaria Center</small>
        </div>
        <div className="fis-acoes">
          <Selo nivel={painel.geral} />
          <Selo nivel={painel.ambiente === 1 ? 'verde' : 'amarelo'} texto={painel.ambiente === 1 ? 'Produção' : 'Homologação'} />
          <button type="button" className="btn-primary" onClick={() => void consultarAgora()} disabled={consultando || painel.emConsulta}>
            {consultando || painel.emConsulta ? 'Consultando…' : 'Consultar agora'}
          </button>
        </div>
      </div>

      {erro ? <Alerta nivel="vermelho">{erro}</Alerta> : null}
      {erroConsulta ? <Alerta nivel="vermelho">{erroConsulta}</Alerta> : null}
      {resultado ? (
        <Alerta nivel={resultado.sucesso ? 'verde' : 'vermelho'}>
          {resultado.sucesso
            ? `Consulta concluída (${rotuloCstat(resultado.cstat, resultado.motivo)}): ${resultado.notasNovas} nota(s) nova(s), ${resultado.eventos} evento(s), ${resultado.cancelamentos} cancelamento(s).`
            : (resultado.erro ?? 'A consulta não foi concluída.')}
        </Alerta>
      ) : null}
      {painel.alertas.map((a) => (
        <Alerta key={a.texto} nivel={a.nivel}>
          {a.texto}
        </Alerta>
      ))}

      <section className="fis-kpis" aria-label="Indicadores">
        <Kpi titulo="Recebidas hoje" valor={painel.recebidasHoje} apoio={`${painel.recebidasSemana} nos últimos 7 dias`} aoClicar={() => irPara('notas')} />
        <Kpi titulo="Notas no mês" valor={painel.notasMes} apoio={`Valor: ${fmtMoeda(painel.valorMes)}`} aoClicar={() => irPara('notas')} />
        <Kpi titulo="Não lidas" valor={painel.naoLidas} nivel={painel.naoLidas > 0 ? 'amarelo' : 'verde'} aoClicar={() => irPara('notas?lida=false')} />
        <Kpi titulo="Só em resumo (sem XML)" valor={painel.semXml} nivel={painel.semXml > 0 ? 'amarelo' : 'verde'} apoio="O XML completo depende da ciência da operação" aoClicar={() => irPara('notas?tipoDocumento=RESUMO')} />
        <Kpi titulo="Canceladas no mês" valor={painel.canceladasMes} nivel={painel.canceladasMes > 0 ? 'vermelho' : 'verde'} aoClicar={() => irPara('notas?situacao=CANCELADA')} />
        <Kpi
          titulo="E-mails"
          valor={painel.emailsEnviados}
          nivel={painel.emails}
          apoio={`${painel.emailsPendentes} na fila · ${painel.emailsFalhos} com falha`}
          aoClicar={() => irPara('emails')}
        />
      </section>

      <div className="fis-kpis">
        <Kpi
          titulo="Certificado digital"
          valor={cert.existe ? (cert.situacao === 'VENCIDO' ? 'Vencido' : cert.situacao === 'AINDA_NAO_VALIDO' ? 'Ainda não vale' : `${cert.diasParaVencer} dias`) : 'Não cadastrado'}
          nivel={!cert.existe || cert.situacao === 'VENCIDO' || cert.situacao === 'AINDA_NAO_VALIDO' ? 'vermelho' : cert.situacao === 'VENCE_EM_BREVE' ? 'amarelo' : 'verde'}
          apoio={cert.existe ? `Vence em ${fmtDataHoraRecife(cert.validoAte).slice(0, 10)}` : 'Envie o A1 em "Certificado digital"'}
          aoClicar={() => irPara('certificado')}
        />
        <Kpi
          titulo="Consulta à SEFAZ"
          valor={painel.consultaAtiva ? 'Ligada' : 'Desligada'}
          nivel={painel.consulta}
          apoio={bloqueado ? `Bloqueada até ${fmtDataHoraRecife(painel.bloqueadoAte)}` : `Próxima: ${painel.proximaConsultaEm ? fmtDataHoraRecife(painel.proximaConsultaEm) : painel.consultaAtiva ? 'a qualquer momento' : '—'}`}
          aoClicar={() => irPara('configuracoes')}
        />
        <Kpi titulo="Última consulta" valor={fmtDataHoraRecife(painel.ultimaConsultaEm)} apoio={rotuloCstat(painel.ultimoCstat)} aoClicar={() => irPara('logs')} />
        <Kpi titulo="NSU (último / máximo)" valor={`${Number(painel.ultNsu)} / ${Number(painel.maxNsu)}`} apoio="Controle de leitura da SEFAZ — nunca é reiniciado" />
      </div>

      <p className="fis-dica">
        Este módulo apenas consulta e guarda os documentos fiscais. Ele não altera estoque, preços nem financeiro.
      </p>
    </>
  );
}
