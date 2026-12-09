import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../context/AuthContext';
import { fiscalService } from '../../services/fiscalService';
import type { CertificadoStatus, ConfiguracaoFiscal, EnvioXml, NotaFiscalDetalhe, NotaFiscalResumo, PainelFiscal } from '../../types/fiscal';
import { FiscalCertificadoPage } from './FiscalCertificadoPage';
import { FiscalConfigPage } from './FiscalConfigPage';
import { FiscalEmailsPage } from './FiscalEmailsPage';
import { FiscalManifestacaoPage } from './FiscalManifestacaoPage';
import { FiscalNotasPage } from './FiscalNotasPage';
import { FiscalVisaoGeralPage } from './FiscalVisaoGeralPage';

vi.mock('../../context/AuthContext', () => ({ useAuth: vi.fn() }));

const comoPerfil = (perfil: 'ADMIN' | 'GERENTE') => vi.mocked(useAuth).mockReturnValue({ usuario: { id: 'u1', nome: 'Teste', email: 'a@b.c', perfil } } as unknown as ReturnType<typeof useAuth>);

const certValido: CertificadoStatus = { existe: true, titular: 'DROGARIA TESTE LTDA', cnpj: '45595257000171', validoDe: '2026-01-01T00:00:00Z', validoAte: '2027-06-01T00:00:00Z', situacao: 'VALIDO', diasParaVencer: 180, enviadoPor: 'Welson', enviadoEm: '2026-12-01T12:00:00Z' };

const painel = (extra: Partial<PainelFiscal> = {}): PainelFiscal => ({
  geral: 'amarelo', consulta: 'amarelo', emails: 'amarelo',
  alertas: [{ nivel: 'amarelo', texto: 'A consulta automática está desligada.' }],
  ambiente: 2, consultaAtiva: false, emConsulta: false, ultimaConsultaEm: null, ultimoCstat: null, proximaConsultaEm: null, bloqueadoAte: null,
  ultNsu: '000000000000012', maxNsu: '000000000000020', certificado: certValido,
  recebidasHoje: 3, recebidasSemana: 9, notasMes: 21, valorMes: 12345.6, canceladasMes: 1, semXml: 4, naoLidas: 5, emailsPendentes: 2, emailsEnviados: 17, emailsFalhos: 0,
  modoEnvioXml: 'LOTE', horarioEnvioLote: '06:30', proximoEnvioEm: '2026-12-08T09:30:00Z', ultimoEnvioEm: null, xmlArmazenados: 40, xmlPendentes: 6, xmlEnviadosHoje: 0, xmlFalhos: 0, xmlDuplicadosHoje: 2, xmlDuplicadosTotal: 5, ...extra,
});

const config = (extra: Partial<ConfiguracaoFiscal> = {}): ConfiguracaoFiscal => ({
  cnpj: '45595257000171', ufAutor: 26, ambiente: 2, consultaAtiva: false, intervaloMinutos: 60, emailsDestino: [], enviarEmail: true, emailTrier: null, automaticoAPartirDe: null, avisarResumo: true, anexarDanfe: true, limiteAnexosMb: 15, modoEnvioXml: 'LOTE', horarioEnvioLote: '06:30', ultimoLoteEm: null,
  cienciaAutomatica: false, ultNsu: '000000000000000', maxNsu: '000000000000000', proximaConsultaEm: null, bloqueadoAte: null, ultimaConsultaEm: null, ultimoCstat: null, ultimoMotivo: null, smtpConfigurado: false, ...extra,
});

const nota = (extra: Partial<NotaFiscalResumo> = {}): NotaFiscalResumo => ({
  id: 'n1', chave: '26' + '1'.repeat(42), numero: '1234', serie: '1', emitenteCnpj: '11222333000181', emitenteNome: 'DISTRIBUIDORA FICTICIA LTDA',
  dataEmissao: '2026-12-05T13:30:00Z', dataAutorizacao: null, valorTotal: 1500.5, situacao: 'AUTORIZADA', tipoDocumento: 'COMPLETA', manifestacao: 'SEM_MANIFESTACAO',
  lida: false, temXml: true, canceladaEm: null, criadoEm: '2026-12-05T14:00:00Z', ...extra,
});

function na(rota: string, elemento: ReactElement, caminho = '*') {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes>
        <Route path={caminho} element={elemento} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Monitor Fiscal — telas', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    comoPerfil('ADMIN');
  });

  it('visão geral: mostra os indicadores, alertas, ambiente e o NSU; "Consultar agora" mostra o resultado', async () => {
    vi.spyOn(fiscalService, 'painel').mockResolvedValue(painel());
    const consultar = vi.spyOn(fiscalService, 'consultarAgora').mockResolvedValue({
      consultaId: 'c1', sucesso: true, cstat: 138, motivo: 'ok', chamadas: 1, documentos: 3, notasNovas: 2, eventos: 1, cancelamentos: 0, ultNsu: '000000000000015', maxNsu: '000000000000020', proximaConsultaEm: null, erro: null,
    });
    na('/org/gerente/fiscal', <FiscalVisaoGeralPage />);

    expect(await screen.findByText('Homologação')).toBeInTheDocument();
    expect(screen.getByText('A consulta automática está desligada.')).toBeInTheDocument();
    expect(screen.getByText('12 / 20')).toBeInTheDocument();
    expect(screen.getByText('Só em resumo (sem XML)')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Consultar agora' }));
    expect(consultar).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/2 nota\(s\) nova\(s\)/)).toBeInTheDocument();
  });

  it('visão geral: mostra o erro quando a SEFAZ está em espera (409 do servidor)', async () => {
    vi.spyOn(fiscalService, 'painel').mockResolvedValue(painel());
    vi.spyOn(fiscalService, 'consultarAgora').mockRejectedValue({ response: { data: { message: 'Para não sobrecarregar a SEFAZ, a próxima consulta só pode ser feita após 07/12 15:00.' } } });
    na('/org/gerente/fiscal', <FiscalVisaoGeralPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Consultar agora' }));
    expect(await screen.findByText(/Para não sobrecarregar a SEFAZ/)).toBeInTheDocument();
  });

  it('notas: lista, aplica filtros enviados ao servidor e abre o detalhe com download', async () => {
    const notas = vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [nota()] });
    const detalhe: NotaFiscalDetalhe = { ...nota(), lida: true, observacao: null, protocolo: '126000000000001', nsu: '000000000000003', tamanhoXml: 100, eventos: [], emails: [], manifestacoes: [], itens: [{ codigo: 'P1', descricao: 'DIPIRONA 500MG', ncm: '30049099', cfop: '5102', unidade: 'CX', quantidade: 10, valorUnitario: 12, valorTotal: 120 }] };
    vi.spyOn(fiscalService, 'nota').mockResolvedValue(detalhe);
    vi.spyOn(fiscalService, 'atualizarNota').mockResolvedValue(detalhe);
    const baixar = vi.spyOn(fiscalService, 'baixarXml').mockResolvedValue();
    na('/org/gerente/fiscal/notas?situacao=CANCELADA', <FiscalNotasPage />);

    // a URL já filtra (cartões do painel e links de e-mail abrem a lista filtrada)
    await waitFor(() => expect(notas).toHaveBeenCalledWith(expect.objectContaining({ situacao: 'CANCELADA' })));
    expect(await screen.findByText('DISTRIBUIDORA FICTICIA LTDA')).toBeInTheDocument();
    expect(screen.getByText('R$ 1.500,50')).toBeInTheDocument();

    await userEvent.type(screen.getByPlaceholderText(/Fornecedor, CNPJ/), 'dipirona');
    await userEvent.click(screen.getByRole('button', { name: 'Filtrar' }));
    await waitFor(() => expect(notas).toHaveBeenLastCalledWith(expect.objectContaining({ busca: 'dipirona', pagina: 1 })));

    await userEvent.click(screen.getByText('DISTRIBUIDORA FICTICIA LTDA'));
    const painelDetalhe = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
    expect(await within(painelDetalhe).findByText('DIPIRONA 500MG')).toBeInTheDocument();
    await userEvent.click(within(painelDetalhe).getByRole('button', { name: 'Baixar XML' }));
    expect(baixar).toHaveBeenCalledWith('n1', nota().chave);
  });

  it('notas: nota só em resumo não permite baixar XML/DANFE', async () => {
    vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [nota({ temXml: false, tipoDocumento: 'RESUMO' })] });
    vi.spyOn(fiscalService, 'nota').mockResolvedValue({ ...nota({ temXml: false, tipoDocumento: 'RESUMO', lida: true }), observacao: null, protocolo: null, nsu: '1', tamanhoXml: 0, eventos: [], emails: [], manifestacoes: [], itens: [] });
    na('/org/gerente/fiscal/notas?nota=n1', <FiscalNotasPage />);
    const dialogo = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
    expect(await within(dialogo).findByText(/Só o resumo/)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Baixar XML' })).toBeDisabled();
    expect(within(dialogo).getByRole('button', { name: /Baixar DANFE/ })).toBeDisabled();
  });

  describe('manifestação do destinatário', () => {
    const resumo = () => nota({ temXml: false, tipoDocumento: 'RESUMO', lida: true });
    const detalheResumo = (extra: Partial<NotaFiscalDetalhe> = {}): NotaFiscalDetalhe => ({ ...resumo(), observacao: null, protocolo: null, nsu: '1', tamanhoXml: 0, eventos: [], emails: [], manifestacoes: [], itens: [], ...extra });

    it('gerente dá ciência na nota (com confirmação) e não vê desconhecimento nem "não realizada"', async () => {
      comoPerfil('GERENTE');
      vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [resumo()] });
      vi.spyOn(fiscalService, 'nota').mockResolvedValue(detalheResumo());
      vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config({ ambiente: 2 }));
      const manifestar = vi.spyOn(fiscalService, 'manifestar').mockResolvedValue({
        resultado: { notaId: 'n1', tipo: 'CIENCIA', situacao: 'REGISTRADA', cstat: 135, motivo: 'ok', protocolo: '891260000000001' },
        nota: detalheResumo({ manifestacao: 'CIENCIA' }),
      });
      na('/org/gerente/fiscal/notas?nota=n1', <FiscalNotasPage />);
      const dialogo = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
      expect(await within(dialogo).findByRole('button', { name: 'Ciência da operação' })).toBeInTheDocument();
      expect(within(dialogo).getByRole('button', { name: 'Confirmação da operação' })).toBeInTheDocument();
      expect(within(dialogo).queryByRole('button', { name: 'Desconhecimento da operação' })).not.toBeInTheDocument();
      expect(within(dialogo).queryByRole('button', { name: 'Operação não realizada' })).not.toBeInTheDocument();

      await userEvent.click(within(dialogo).getByRole('button', { name: 'Ciência da operação' }));
      expect(manifestar).not.toHaveBeenCalled(); // primeiro pede confirmação
      expect(within(dialogo).getByText(/HOMOLOGAÇÃO/)).toBeInTheDocument();
      await userEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar e enviar à SEFAZ' }));
      await waitFor(() => expect(manifestar).toHaveBeenCalledWith('n1', 'CIENCIA', undefined));
      expect(await within(dialogo).findByText(/registrada na SEFAZ \(protocolo 891260000000001\)/)).toBeInTheDocument();
    });

    it('administrador vê as quatro opções; "operação não realizada" só habilita com justificativa de 15+ caracteres', async () => {
      comoPerfil('ADMIN');
      vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [resumo()] });
      vi.spyOn(fiscalService, 'nota').mockResolvedValue(detalheResumo({ manifestacao: 'CIENCIA' }));
      vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config({ ambiente: 1 }));
      const manifestar = vi.spyOn(fiscalService, 'manifestar').mockResolvedValue({
        resultado: { notaId: 'n1', tipo: 'NAO_REALIZADA', situacao: 'REGISTRADA', cstat: 135, motivo: 'ok', protocolo: null },
        nota: detalheResumo({ manifestacao: 'NAO_REALIZADA' }),
      });
      na('/org/gerente/fiscal/notas?nota=n1', <FiscalNotasPage />);
      const dialogo = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
      expect(await within(dialogo).findByRole('button', { name: 'Desconhecimento da operação' })).toBeInTheDocument();
      expect(within(dialogo).queryByRole('button', { name: 'Ciência da operação' })).not.toBeInTheDocument(); // já deu ciência

      await userEvent.click(within(dialogo).getByRole('button', { name: 'Operação não realizada' }));
      expect(within(dialogo).getByText(/registrado de verdade/)).toBeInTheDocument();
      const enviar = within(dialogo).getByRole('button', { name: 'Confirmar e enviar à SEFAZ' });
      expect(enviar).toBeDisabled();
      await userEvent.type(within(dialogo).getByLabelText(/Justificativa/), 'Mercadoria não foi entregue');
      expect(enviar).toBeEnabled();
      await userEvent.click(enviar);
      await waitFor(() => expect(manifestar).toHaveBeenCalledWith('n1', 'NAO_REALIZADA', 'Mercadoria não foi entregue'));
    });

    it('nota com decisão final não oferece nenhuma manifestação', async () => {
      comoPerfil('ADMIN');
      vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [resumo()] });
      vi.spyOn(fiscalService, 'nota').mockResolvedValue(detalheResumo({ manifestacao: 'CONFIRMACAO' }));
      vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config());
      na('/org/gerente/fiscal/notas?nota=n1', <FiscalNotasPage />);
      const dialogo = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
      expect(await within(dialogo).findByText(/decisão final registrada/)).toBeInTheDocument();
      expect(within(dialogo).queryByRole('button', { name: 'Confirmação da operação' })).not.toBeInTheDocument();
    });

    it('página: lista as notas aguardando ciência e dá ciência a uma delas', async () => {
      comoPerfil('GERENTE');
      const notas = vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 50, notas: [resumo()] });
      vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config({ cienciaAutomatica: false }));
      const manifestar = vi.spyOn(fiscalService, 'manifestar').mockResolvedValue({
        resultado: { notaId: 'n1', tipo: 'CIENCIA', situacao: 'REGISTRADA', cstat: 135, motivo: 'ok', protocolo: '1' },
        nota: detalheResumo({ manifestacao: 'CIENCIA' }),
      });
      na('/org/gerente/fiscal/manifestacao', <FiscalManifestacaoPage />);
      expect(await screen.findByText('DISTRIBUIDORA FICTICIA LTDA')).toBeInTheDocument();
      expect(notas).toHaveBeenCalledWith(expect.objectContaining({ manifestacao: 'SEM_MANIFESTACAO', tipoDocumento: 'RESUMO' }));
      await userEvent.click(screen.getByRole('button', { name: 'Dar ciência' }));
      await waitFor(() => expect(manifestar).toHaveBeenCalledWith('n1', 'CIENCIA'));
      expect(await screen.findByText(/ciência registrada na SEFAZ/)).toBeInTheDocument();
    });
  });

  it('certificado: administrador envia (senha limpa depois); o arquivo nunca é mostrado', async () => {
    vi.spyOn(fiscalService, 'certificado').mockResolvedValue({ existe: false });
    const enviar = vi.spyOn(fiscalService, 'enviarCertificado').mockResolvedValue(certValido);
    na('/org/gerente/fiscal/certificado', <FiscalCertificadoPage />);

    expect(await screen.findByText(/Nenhum certificado cadastrado/)).toBeInTheDocument();
    const arquivo = new File(['conteudo-do-pfx'], 'cert.pfx', { type: 'application/x-pkcs12' });
    await userEvent.upload(screen.getByLabelText(/Arquivo \.pfx/), arquivo);
    await userEvent.type(screen.getByLabelText('Senha do certificado'), 'minha-senha');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar certificado' }));

    await waitFor(() => expect(enviar).toHaveBeenCalledWith(expect.any(String), 'minha-senha'));
    expect(await screen.findByText('DROGARIA TESTE LTDA')).toBeInTheDocument();
    expect(screen.getByLabelText('Senha do certificado')).toHaveValue('');
    expect(screen.queryByText('minha-senha')).not.toBeInTheDocument();
  });

  it('certificado: gerente só vê o estado, sem formulário de envio', async () => {
    comoPerfil('GERENTE');
    vi.spyOn(fiscalService, 'certificado').mockResolvedValue(certValido);
    na('/org/gerente/fiscal/certificado', <FiscalCertificadoPage />);
    expect(await screen.findByText('DROGARIA TESTE LTDA')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Guardar certificado' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remover certificado' })).not.toBeInTheDocument();
    expect(screen.getByText(/Somente administradores/)).toBeInTheDocument();
  });

  it('configurações: valida e-mails, pede confirmação para produção e envia o que foi editado', async () => {
    const config: ConfiguracaoFiscal = {
      cnpj: '45595257000171', ufAutor: 26, ambiente: 2, consultaAtiva: false, intervaloMinutos: 60, emailsDestino: [], enviarEmail: true, emailTrier: null, automaticoAPartirDe: null, avisarResumo: true, anexarDanfe: true, limiteAnexosMb: 15, modoEnvioXml: 'LOTE', horarioEnvioLote: '06:30', ultimoLoteEm: null,
      cienciaAutomatica: false, ultNsu: '000000000000000', maxNsu: '000000000000000', proximaConsultaEm: null, bloqueadoAte: null, ultimaConsultaEm: null, ultimoCstat: null, ultimoMotivo: null, smtpConfigurado: false,
    };
    vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config);
    const salvar = vi.spyOn(fiscalService, 'salvarConfiguracao').mockResolvedValue({ ...config, emailsDestino: ['compras@x.com.br'] });
    na('/org/gerente/fiscal/configuracoes', <FiscalConfigPage />);

    const caixa = await screen.findByPlaceholderText('compras@drogariacenter.com.br');
    await userEvent.type(caixa, 'isto-nao-e-email');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    expect(await screen.findByText(/E-mail inválido: isto-nao-e-email/)).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();

    await userEvent.clear(caixa);
    await userEvent.type(caixa, 'compras@x.com.br, Fiscal@X.com.br');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.objectContaining({ ambiente: 2, consultaAtiva: false, emailsDestino: ['compras@x.com.br', 'fiscal@x.com.br'], intervaloMinutos: 60 })));
    expect(await screen.findByText('Configuração salva.')).toBeInTheDocument();
  });

  it('configurações: administrador cadastra o e-mail do Trier e ele vai no que é salvo (vazio vira nulo)', async () => {
    comoPerfil('ADMIN');
    vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config());
    const salvar = vi.spyOn(fiscalService, 'salvarConfiguracao').mockResolvedValue(config({ emailTrier: 'xml@drogariacenter.com.br' }));
    na('/org/gerente/fiscal/configuracoes', <FiscalConfigPage />);
    const campo = await screen.findByPlaceholderText('xml@drogariacenter.com.br');
    expect(campo).toHaveValue('');
    await userEvent.type(campo, 'xml@drogariacenter.com.br');
    await userEvent.type(screen.getByLabelText(/Rotinas automáticas: só notas emitidas a partir de/), '2026-12-08');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.objectContaining({ emailTrier: 'xml@drogariacenter.com.br', automaticoAPartirDe: '2026-12-08' })));
    await userEvent.clear(campo);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() => expect(salvar).toHaveBeenLastCalledWith(expect.objectContaining({ emailTrier: null })));
  });

  it('configurações: sem a data inicial não dá para ligar ciência automática nem o envio ao Trier', async () => {
    comoPerfil('ADMIN');
    vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config());
    const salvar = vi.spyOn(fiscalService, 'salvarConfiguracao').mockResolvedValue(config({ cienciaAutomatica: true, automaticoAPartirDe: '2026-12-08' }));
    na('/org/gerente/fiscal/configuracoes', <FiscalConfigPage />);
    await userEvent.click(await screen.findByLabelText(/Dar ciência da operação automaticamente/));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    expect(await screen.findByText(/Informe a partir de qual data de emissão/)).toBeInTheDocument();
    expect(salvar).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText(/Rotinas automáticas: só notas emitidas a partir de/), '2026-12-08');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configurações' }));
    await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.objectContaining({ cienciaAutomatica: true, automaticoAPartirDe: '2026-12-08' })));
  });

  it('nota completa: com o e-mail do Trier configurado aparece "Enviar XML ao Trier" e o pedido vai para o servidor', async () => {
    comoPerfil('GERENTE');
    const completa = nota({ temXml: true, tipoDocumento: 'COMPLETA', lida: true });
    vi.spyOn(fiscalService, 'notas').mockResolvedValue({ total: 1, pagina: 1, porPagina: 25, notas: [completa] });
    vi.spyOn(fiscalService, 'nota').mockResolvedValue({ ...completa, observacao: null, protocolo: null, nsu: '1', tamanhoXml: 10, eventos: [], emails: [], manifestacoes: [], itens: [] });
    vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config({ emailTrier: 'xml@drogariacenter.com.br' }));
    const enviar = vi.spyOn(fiscalService, 'enviarAoTrier').mockResolvedValue();
    na('/org/gerente/fiscal/notas?nota=n1', <FiscalNotasPage />);
    const dialogo = await screen.findByRole('dialog', { name: 'Detalhe da nota fiscal' });
    await userEvent.click(await within(dialogo).findByRole('button', { name: 'Enviar XML ao Trier' }));
    await waitFor(() => expect(enviar).toHaveBeenCalledWith('n1'));
    expect(await within(dialogo).findByText(/XML enviado para a caixa do Trier/)).toBeInTheDocument();
  });

  it('configurações: gerente vê tudo travado, sem botão de salvar', async () => {
    comoPerfil('GERENTE');
    vi.spyOn(fiscalService, 'configuracao').mockResolvedValue({
      cnpj: '45595257000171', ufAutor: 26, ambiente: 2, consultaAtiva: false, intervaloMinutos: 60, emailsDestino: [], enviarEmail: true, emailTrier: null, automaticoAPartirDe: null, avisarResumo: true, anexarDanfe: true, limiteAnexosMb: 15, modoEnvioXml: 'LOTE', horarioEnvioLote: '06:30', ultimoLoteEm: null,
      cienciaAutomatica: false, ultNsu: '000000000000007', maxNsu: '000000000000007', proximaConsultaEm: null, bloqueadoAte: null, ultimaConsultaEm: null, ultimoCstat: 137, ultimoMotivo: null, smtpConfigurado: true,
    });
    na('/org/gerente/fiscal/configuracoes', <FiscalConfigPage />);
    expect(await screen.findByText(/modo leitura/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar configurações' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Intervalo entre consultas/)).toBeDisabled();
    // depois da primeira consulta, CNPJ e ambiente ficam travados para o NSU nunca se misturar
    expect(screen.getByLabelText('Ambiente')).toBeDisabled();
  });

  describe('Central de envios de XML', () => {
    const envio = (extra: Partial<EnvioXml> = {}): EnvioXml => ({
      id: 'e1', execucaoId: 'x1', origem: 'AGENDADO', modo: 'LOTE', parte: 1, partes: 1, situacao: 'ENVIADO', assunto: 'Drogaria Center | XML de NF-e | 08/12/2026 | 2 documentos', quantidade: 2, tamanhoBytes: 20480,
      destinatarios: ['compras@x.com.br'], erro: null, iniciadoEm: '2026-12-08T09:30:00Z', concluidoEm: '2026-12-08T09:30:05Z', totalItens: 2, ...extra,
    });
    function preparar(perfil: 'ADMIN' | 'GERENTE', cfg: Partial<ConfiguracaoFiscal> = {}, hist: EnvioXml[] = [envio()]) {
      comoPerfil(perfil);
      vi.spyOn(fiscalService, 'painel').mockResolvedValue(painel());
      vi.spyOn(fiscalService, 'configuracao').mockResolvedValue(config({ emailsDestino: ['compras@x.com.br'], smtpConfigurado: true, ...cfg }));
      vi.spyOn(fiscalService, 'envios').mockResolvedValue(hist);
      vi.spyOn(fiscalService, 'emails').mockResolvedValue([]);
    }

    it('mostra os indicadores, o modo atual, o próximo envio e o histórico', async () => {
      preparar('GERENTE');
      na('/org/gerente/fiscal/envios', <FiscalEmailsPage />);
      expect(await screen.findByRole('heading', { name: 'Central de envios de XML' })).toBeInTheDocument();
      const indicadores = await screen.findByRole('region', { name: 'Indicadores de envio de XML' });
      expect(within(indicadores).getByText('XML armazenados').parentElement).toHaveTextContent('40');
      expect(within(indicadores).getByText('XML pendentes de envio').parentElement).toHaveTextContent('6');
      expect(within(indicadores).getByText('Duplicados identificados').parentElement).toHaveTextContent('2');
      expect(within(indicadores).getByText(/Modo: Em lote às 06:30/)).toBeInTheDocument();
      expect(await screen.findByText(/Lote agendado/)).toBeInTheDocument();
    });

    it('gerente vê as configurações travadas mas pode mandar o XML agora', async () => {
      preparar('GERENTE');
      const enviar = vi.spyOn(fiscalService, 'enviarXmlAgora').mockResolvedValue({ origem: 'MANUAL', execucaoId: 'x', emails: 1, xmlEnviados: 6, avisos: 0, falhas: 0, motivo: null, mensagem: '6 XML enviados em 1 e-mail.' });
      na('/org/gerente/fiscal/envios', <FiscalEmailsPage />);
      const form = await screen.findByRole('form', { name: 'Configurações de envio de XML' });
      expect(within(form).queryByRole('button', { name: 'Salvar' })).not.toBeInTheDocument();
      expect(within(form).getByLabelText(/Horário do envio em lote/)).toBeDisabled();
      await userEvent.click(within(form).getByRole('button', { name: /Enviar XML agora/ }));
      await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
      expect(await screen.findByText('6 XML enviados em 1 e-mail.')).toBeInTheDocument();
    });

    it('admin altera o horário do lote e salva', async () => {
      preparar('ADMIN');
      const salvar = vi.spyOn(fiscalService, 'salvarEnvioXml').mockResolvedValue(config({ horarioEnvioLote: '07:15', emailsDestino: ['compras@x.com.br'], smtpConfigurado: true }));
      na('/org/gerente/fiscal/envios', <FiscalEmailsPage />);
      const form = await screen.findByRole('form', { name: 'Configurações de envio de XML' });
      const hora = within(form).getByLabelText(/Horário do envio em lote/);
      expect(hora).toHaveValue('06:30');
      expect(within(form).getByRole('button', { name: 'Salvar' })).toBeDisabled(); // nada mudou
      await userEvent.clear(hora);
      await userEvent.type(hora, '07:15');
      await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(salvar).toHaveBeenCalledWith({ modoEnvioXml: 'LOTE', horarioEnvioLote: '07:15', emailsDestino: ['compras@x.com.br'] }));
      expect(await screen.findByText('Configurações de envio salvas.')).toBeInTheDocument();
    });

    it('trocar para IMEDIATO com XML aguardando o lote pede confirmação (e cancelar não salva)', async () => {
      preparar('ADMIN');
      const salvar = vi.spyOn(fiscalService, 'salvarEnvioXml').mockResolvedValue(config({ modoEnvioXml: 'IMEDIATO' }));
      const confirma = vi.spyOn(window, 'confirm').mockReturnValue(false);
      na('/org/gerente/fiscal/envios', <FiscalEmailsPage />);
      const form = await screen.findByRole('form', { name: 'Configurações de envio de XML' });
      await userEvent.click(within(form).getByRole('radio', { name: /Envio imediato/ }));
      await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }));
      expect(confirma).toHaveBeenCalledWith(expect.stringMatching(/6 XML aguardando o lote/));
      expect(salvar).not.toHaveBeenCalled();
      confirma.mockReturnValue(true);
      await userEvent.click(within(form).getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(salvar).toHaveBeenCalledWith(expect.objectContaining({ modoEnvioXml: 'IMEDIATO' })));
    });

    it('abre o detalhe de um envio com as chaves e a situação atual de cada nota', async () => {
      preparar('GERENTE');
      vi.spyOn(fiscalService, 'envio').mockResolvedValue({
        ...(({ totalItens: _omitido, ...resto }) => resto)(envio()), partesDaExecucao: [{ id: 'e1', parte: 1, situacao: 'ENVIADO' }],
        itens: [{ emailId: 'm1', notaId: 'n1', chave: '26' + '1'.repeat(42), numero: '1234', emitenteNome: 'DISTRIBUIDORA FICTICIA LTDA', valorTotal: 100, tipo: 'XML', resultado: 'ANEXADO', situacaoAtual: 'ENVIADO', tentativas: 1, enviadoEm: '2026-12-08T09:30:05Z', erroAtual: null }],
      });
      na('/org/gerente/fiscal/envios', <FiscalEmailsPage />);
      await userEvent.click(await screen.findByRole('button', { name: 'Ver detalhes' }));
      const dialogo = await screen.findByRole('dialog', { name: 'Detalhe do envio de XML' });
      expect(await within(dialogo).findByText(/NF 1234/)).toBeInTheDocument();
      expect(within(dialogo).getByText('XML anexado')).toBeInTheDocument();
      expect(within(dialogo).getAllByText('Enviado', { selector: 'span.fis-selo' })).toHaveLength(2); // o e-mail e a nota
    });
  });
});
