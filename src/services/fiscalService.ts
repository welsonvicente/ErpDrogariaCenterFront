import type {
  CertificadoStatus,
  ConfiguracaoFiscal,
  ConsultaFiscal,
  DadosConfiguracaoFiscal,
  DadosEnvioXml,
  DiagnosticoFiscal,
  EmailFiscalComNota,
  EnvioXml,
  EnvioXmlDetalhe,
  FiltrosNotas,
  FornecedorFiscal,
  ListaNotasFiscais,
  NotaFiscalDetalhe,
  PainelFiscal,
  ResultadoConsultaFiscal,
  ResultadoEnvioXml,
  ResultadoManifestacao,
  TipoManifestacao,
} from '../types/fiscal';
import { api } from './api';

export { mensagemDeErro } from './estoqueService';

/** Só manda ao servidor o que a pessoa realmente preencheu. */
function limpar(filtros: FiltrosNotas) {
  return Object.fromEntries(Object.entries(filtros).filter(([, v]) => v !== undefined && v !== ''));
}

async function baixar(caminho: string, nome: string) {
  const { data } = await api.get<Blob>(caminho, { responseType: 'blob' });
  const url = window.URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

/** O arquivo do certificado vai em base64 dentro do JSON; nunca é guardado no navegador. */
export function arquivoParaBase64(arquivo: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).replace(/^data:[^,]*,/, ''));
    leitor.onerror = () => reject(new Error('Não consegui ler o arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

export const fiscalService = {
  async painel() {
    return (await api.get<PainelFiscal>('/fiscal/painel')).data;
  },
  async diagnostico() {
    return (await api.get<DiagnosticoFiscal>('/fiscal/diagnostico')).data;
  },

  async configuracao() {
    return (await api.get<ConfiguracaoFiscal>('/fiscal/configuracao')).data;
  },
  async salvarConfiguracao(dados: DadosConfiguracaoFiscal) {
    return (await api.put<ConfiguracaoFiscal>('/fiscal/configuracao', dados)).data;
  },

  /** Modo de envio dos XML, horário do lote e destinatários (só ADMIN). */
  async salvarEnvioXml(dados: DadosEnvioXml) {
    return (await api.put<ConfiguracaoFiscal>('/fiscal/configuracao/envio-xml', dados)).data;
  },

  async certificado() {
    return (await api.get<CertificadoStatus>('/fiscal/certificado')).data;
  },
  async enviarCertificado(arquivoBase64: string, senha: string) {
    return (await api.put<CertificadoStatus>('/fiscal/certificado', { arquivoBase64, senha })).data;
  },
  async removerCertificado() {
    await api.delete('/fiscal/certificado');
  },

  async consultarAgora() {
    return (await api.post<ResultadoConsultaFiscal>('/fiscal/consultas/executar')).data;
  },
  async consultas() {
    return (await api.get<ConsultaFiscal[]>('/fiscal/consultas')).data;
  },

  async notas(filtros: FiltrosNotas) {
    return (await api.get<ListaNotasFiscais>('/fiscal/notas', { params: limpar(filtros) })).data;
  },
  async nota(id: string) {
    return (await api.get<NotaFiscalDetalhe>(`/fiscal/notas/${id}`)).data;
  },
  async atualizarNota(id: string, dados: { lida?: boolean; observacao?: string | null }) {
    return (await api.patch<NotaFiscalDetalhe>(`/fiscal/notas/${id}`, dados)).data;
  },
  /** Envia a manifestação à SEFAZ (assinada no servidor). Demora alguns segundos. */
  async manifestar(id: string, tipo: TipoManifestacao, justificativa?: string) {
    return (await api.post<ResultadoManifestacao>(`/fiscal/notas/${id}/manifestacoes`, { tipo, justificativa }, { timeout: 90_000 })).data;
  },
  async marcarTodasLidas() {
    return (await api.post<{ atualizadas: number }>('/fiscal/notas/marcar-lidas')).data;
  },
  baixarXml(id: string, chave: string) {
    return baixar(`/fiscal/notas/${id}/xml`, `NFe${chave}.xml`);
  },
  baixarDanfe(id: string, chave: string) {
    return baixar(`/fiscal/notas/${id}/danfe`, `DANFE-${chave}.pdf`);
  },
  async fornecedores() {
    return (await api.get<FornecedorFiscal[]>('/fiscal/fornecedores')).data;
  },

  async emails(situacao?: string) {
    return (await api.get<EmailFiscalComNota[]>('/fiscal/emails', { params: situacao ? { situacao } : {} })).data;
  },
  async reenviarEmailDaNota(notaId: string) {
    await api.post(`/fiscal/notas/${notaId}/reenviar-email`);
  },
  async enviarAoTrier(notaId: string) {
    await api.post(`/fiscal/notas/${notaId}/enviar-trier`);
  },
  /** "Enviar XML agora": junta os pendentes em um e-mail (dividido só se passar do limite). Não muda o horário do próximo lote. */
  async enviarXmlAgora() {
    return (await api.post<ResultadoEnvioXml>('/fiscal/envios/enviar-agora', undefined, { timeout: 120_000 })).data;
  },
  async envios() {
    return (await api.get<EnvioXml[]>('/fiscal/envios')).data;
  },
  async envio(id: string) {
    return (await api.get<EnvioXmlDetalhe>(`/fiscal/envios/${id}`)).data;
  },
  async reenviarFalhos() {
    return (await api.post<{ reenfileirados: number }>('/fiscal/emails/reenviar-falhos')).data;
  },
};
