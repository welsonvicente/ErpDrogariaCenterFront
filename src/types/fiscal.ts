/** Monitor Fiscal — formatos devolvidos por /api/fiscal (ver backend/src/services/Fiscal*Service.ts). */

export type Nivel = 'verde' | 'amarelo' | 'vermelho';
export type SituacaoNota = 'AUTORIZADA' | 'CANCELADA' | 'DENEGADA';
export type TipoDocumentoNota = 'RESUMO' | 'COMPLETA';
export type SituacaoManifestacao = 'SEM_MANIFESTACAO' | 'CIENCIA' | 'CONFIRMACAO' | 'DESCONHECIMENTO' | 'NAO_REALIZADA';
export type SituacaoEmail = 'PENDENTE' | 'PROCESSANDO' | 'ENVIADO' | 'FALHOU' | 'REENVIO_SOLICITADO' | 'DISPENSADO';
export type ModoEnvioXml = 'IMEDIATO' | 'LOTE';
export type OrigemEnvio = 'AGENDADO' | 'RETENTATIVA' | 'MANUAL' | 'IMEDIATO';
export type SituacaoCertificado = 'VALIDO' | 'VENCE_EM_BREVE' | 'VENCIDO' | 'AINDA_NAO_VALIDO';

export type CertificadoStatus =
  | { existe: false }
  | {
      existe: true;
      titular: string;
      cnpj: string | null;
      validoDe: string;
      validoAte: string;
      situacao: SituacaoCertificado;
      diasParaVencer: number;
      enviadoPor: string | null;
      enviadoEm: string;
    };

export interface PainelFiscal {
  geral: Nivel;
  consulta: Nivel;
  emails: Nivel;
  alertas: Array<{ nivel: Nivel; texto: string }>;
  ambiente: 1 | 2;
  consultaAtiva: boolean;
  emConsulta: boolean;
  ultimaConsultaEm: string | null;
  ultimoCstat: number | null;
  proximaConsultaEm: string | null;
  bloqueadoAte: string | null;
  ultNsu: string;
  maxNsu: string;
  certificado: CertificadoStatus;
  recebidasHoje: number;
  recebidasSemana: number;
  notasMes: number;
  valorMes: number;
  canceladasMes: number;
  semXml: number;
  naoLidas: number;
  emailsPendentes: number;
  emailsEnviados: number;
  emailsFalhos: number;
  // Central de envios de XML
  modoEnvioXml: ModoEnvioXml;
  horarioEnvioLote: string;
  /** Só no modo LOTE. */
  proximoEnvioEm: string | null;
  ultimoEnvioEm: string | null;
  xmlArmazenados: number;
  xmlPendentes: number;
  xmlEnviadosHoje: number;
  xmlFalhos: number;
  xmlDuplicadosHoje: number;
  xmlDuplicadosTotal: number;
}

export interface ConfiguracaoFiscal {
  cnpj: string;
  ufAutor: number;
  ambiente: 1 | 2;
  consultaAtiva: boolean;
  intervaloMinutos: number;
  emailsDestino: string[];
  enviarEmail: boolean;
  emailTrier: string | null;
  /** AAAA-MM-DD: as rotinas automáticas (ciência automática e envio ao Trier) só tratam notas emitidas a partir deste dia. */
  automaticoAPartirDe: string | null;
  avisarResumo: boolean;
  anexarDanfe: boolean;
  limiteAnexosMb: number;
  modoEnvioXml: ModoEnvioXml;
  /** HH:MM, horário de Recife. */
  horarioEnvioLote: string;
  ultimoLoteEm: string | null;
  cienciaAutomatica: boolean;
  ultNsu: string;
  maxNsu: string;
  proximaConsultaEm: string | null;
  bloqueadoAte: string | null;
  ultimaConsultaEm: string | null;
  ultimoCstat: number | null;
  ultimoMotivo: string | null;
  smtpConfigurado: boolean;
}

export type DadosConfiguracaoFiscal = Pick<
  ConfiguracaoFiscal,
  'cnpj' | 'ufAutor' | 'ambiente' | 'consultaAtiva' | 'intervaloMinutos' | 'emailsDestino' | 'enviarEmail' | 'emailTrier' | 'automaticoAPartirDe' | 'avisarResumo' | 'anexarDanfe' | 'limiteAnexosMb' | 'cienciaAutomatica'
>;

export type TipoManifestacao = 'CIENCIA' | 'CONFIRMACAO' | 'DESCONHECIMENTO' | 'NAO_REALIZADA';

export interface ManifestacaoRegistro {
  id: string;
  tipo: TipoManifestacao;
  tipoEvento: string;
  origem: 'MANUAL' | 'AUTOMATICA';
  situacao: 'REGISTRADA' | 'REJEITADA' | 'FALHOU';
  cstat: number | null;
  motivo: string | null;
  protocolo: string | null;
  justificativa: string | null;
  ambiente: number;
  usuarioNome: string | null;
  enviadoEm: string;
}

export interface ResultadoManifestacao {
  resultado: { notaId: string; tipo: TipoManifestacao; situacao: 'REGISTRADA' | 'REJEITADA' | 'FALHOU'; cstat: number | null; motivo: string | null; protocolo: string | null };
  nota: NotaFiscalDetalhe;
}

export interface NotaFiscalResumo {
  id: string;
  chave: string;
  numero: string | null;
  serie: string | null;
  emitenteCnpj: string | null;
  emitenteNome: string | null;
  dataEmissao: string | null;
  dataAutorizacao: string | null;
  valorTotal: number | null;
  situacao: SituacaoNota;
  tipoDocumento: TipoDocumentoNota;
  manifestacao: SituacaoManifestacao;
  lida: boolean;
  temXml: boolean;
  canceladaEm: string | null;
  criadoEm: string;
}

export interface ItemNotaFiscal {
  codigo: string;
  descricao: string;
  ncm: string | null;
  cfop: string | null;
  unidade: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
}

export interface EmailFiscal {
  id: string;
  notaId: string;
  tipo: 'XML' | 'AVISO' | 'TRIER';
  situacao: SituacaoEmail;
  destinatarios: string[];
  tentativas: number;
  proximaTentativaEm: string | null;
  enviadoEm: string | null;
  porLink: boolean;
  erro: string | null;
  loteId: string | null;
  criadoEm: string;
}

export interface EmailFiscalComNota extends EmailFiscal {
  nota: { id: string; numero: string | null; emitenteNome: string | null; valorTotal: number | null; chave: string };
}

export interface NotaFiscalDetalhe extends NotaFiscalResumo {
  observacao: string | null;
  protocolo: string | null;
  nsu: string;
  itens: ItemNotaFiscal[];
  eventos: Array<{ id: string; tipoEvento: string; sequencia: number; descricao: string; protocolo: string | null; dataEvento: string | null; criadoEm: string }>;
  emails: EmailFiscal[];
  manifestacoes: ManifestacaoRegistro[];
  tamanhoXml: number;
}

export interface ListaNotasFiscais {
  total: number;
  pagina: number;
  porPagina: number;
  notas: NotaFiscalResumo[];
}

export interface FiltrosNotas {
  busca?: string;
  situacao?: SituacaoNota | '';
  tipoDocumento?: TipoDocumentoNota | '';
  manifestacao?: SituacaoManifestacao | '';
  emitente?: string;
  de?: string;
  ate?: string;
  lida?: 'true' | 'false' | '';
  pagina?: number;
  porPagina?: number;
}

export interface FornecedorFiscal {
  cnpj: string;
  nome: string;
  quantidade: number;
  valorTotal: number;
  ultimaEmissao: string | null;
}

export interface ConsultaFiscal {
  id: string;
  origem: 'AGENDADA' | 'MANUAL';
  ambiente: number;
  iniciadaEm: string;
  terminouEm: string | null;
  nsuInicial: string;
  nsuFinal: string;
  maxNsu: string | null;
  chamadas: number;
  cstat: number | null;
  motivo: string | null;
  documentos: number;
  notasNovas: number;
  eventos: number;
  cancelamentos: number;
  sucesso: boolean;
  erro: string | null;
}

export interface ResultadoConsultaFiscal {
  consultaId: string;
  sucesso: boolean;
  cstat: number | null;
  motivo: string | null;
  chamadas: number;
  documentos: number;
  notasNovas: number;
  eventos: number;
  cancelamentos: number;
  ultNsu: string;
  maxNsu: string;
  proximaConsultaEm: string | null;
  erro: string | null;
}

export interface DadosEnvioXml {
  modoEnvioXml: ModoEnvioXml;
  horarioEnvioLote: string;
  emailsDestino?: string[];
}

export interface ResultadoEnvioXml {
  origem: 'AGENDADO' | 'RETENTATIVA' | 'MANUAL';
  execucaoId: string | null;
  emails: number;
  xmlEnviados: number;
  avisos: number;
  falhas: number;
  motivo: 'SEM_DOCUMENTOS' | 'SEM_DESTINATARIO' | 'AGUARDANDO_SMTP' | 'DESLIGADO' | 'JA_EXECUTADO' | 'EM_EXECUCAO' | null;
  mensagem: string;
}

/** Um e-mail de XML enviado (ou que falhou) — linha do histórico. */
export interface EnvioXml {
  id: string;
  execucaoId: string;
  origem: OrigemEnvio;
  modo: ModoEnvioXml;
  parte: number;
  partes: number;
  situacao: 'ENVIADO' | 'FALHOU';
  assunto: string;
  quantidade: number;
  tamanhoBytes: number;
  destinatarios: string[];
  erro: string | null;
  iniciadoEm: string;
  concluidoEm: string | null;
  totalItens: number;
}

export interface ItemEnvioXml {
  emailId: string;
  notaId: string;
  chave: string;
  numero: string | null;
  emitenteNome: string | null;
  valorTotal: number | null;
  tipo: 'XML' | 'AVISO' | 'TRIER';
  resultado: 'ANEXADO' | 'LINK' | 'RESUMO';
  /** Como o documento está AGORA (pode ter mudado depois do envio). */
  situacaoAtual: SituacaoEmail | null;
  tentativas: number | null;
  enviadoEm: string | null;
  erroAtual: string | null;
}

export interface EnvioXmlDetalhe extends Omit<EnvioXml, 'totalItens'> {
  itens: ItemEnvioXml[];
  partesDaExecucao: Array<{ id: string; parte: number; situacao: 'ENVIADO' | 'FALHOU' }>;
}

export interface DiagnosticoFiscal {
  ambiente: 'produção' | 'homologação';
  consultaAtiva: boolean;
  certificado: CertificadoStatus;
  smtp: { configurado: boolean; servidor: string | null };
  appUrl: string;
  fusoHorario: string;
  ultNsu: string;
  maxNsu: string;
  ultimoCstat: number | null;
  ultimoMotivo: string | null;
  bloqueadoAte: string | null;
  proximaConsultaEm: string | null;
  consultasRecentes: ConsultaFiscal[];
  chaveFiscalPropria: boolean;
}
