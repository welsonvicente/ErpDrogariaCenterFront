import { api } from './api';

export type Setor = 'BALCAO' | 'WHATSAPP' | 'ENTREGAS';
export type ModeloEscala = 'CINCO_DOIS' | 'SEIS_UM' | 'DOZE_TRINTA_SEIS' | 'PERSONALIZADO' | 'ESTAGIO';
export type TipoDia = 'TRABALHO' | 'FOLGA' | 'AUSENCIA';
export type StatusEscala = 'RASCUNHO' | 'APROVADA' | 'PUBLICADA' | 'ARQUIVADA';
export type TipoPeriodo = 'SEMANAL' | 'QUINZENAL' | 'MENSAL' | 'PERSONALIZADO';
export type TipoTroca = 'HORARIO' | 'TURNO' | 'DIA' | 'FOLGA' | 'SUBSTITUICAO' | 'AUSENCIA';
export type StatusTroca = 'AGUARDANDO_COLEGA' | 'AGUARDANDO_APROVACAO' | 'APROVADA' | 'RECUSADA' | 'CANCELADA';
export type StatusColaborador = 'ATIVO' | 'FERIAS' | 'AFASTADO' | 'ATESTADO';
export type Gravidade = 'ERRO' | 'AVISO' | 'INFO';
export type StatusCobertura = 'FECHADO' | 'FALTA' | 'MINIMO' | 'ADEQUADA' | 'REFORCO' | 'EXCESSO';

export const SETORES: Setor[] = ['BALCAO', 'WHATSAPP', 'ENTREGAS'];
export const ROTULO_SETOR: Record<Setor, string> = { BALCAO: 'Atendimento presencial', WHATSAPP: 'WhatsApp', ENTREGAS: 'Entregas' };
export const ROTULO_SETOR_CURTO: Record<Setor, string> = { BALCAO: 'Balcão', WHATSAPP: 'WhatsApp', ENTREGAS: 'Entregas' };
export const ROTULO_MODELO: Record<ModeloEscala, string> = { CINCO_DOIS: '5x2 (5 dias, 2 folgas)', SEIS_UM: '6x1 (6 dias, 1 folga)', DOZE_TRINTA_SEIS: '12x36', PERSONALIZADO: 'Personalizada', ESTAGIO: 'Estágio (até 6h/dia e 30h/semana)' };
export const MODELOS_ESCOLHA: ModeloEscala[] = ['CINCO_DOIS', 'SEIS_UM', 'DOZE_TRINTA_SEIS'];
export const ROTULO_STATUS_COLABORADOR: Record<StatusColaborador, string> = { ATIVO: 'Ativo', FERIAS: 'De férias', AFASTADO: 'Afastado', ATESTADO: 'Com atestado' };
export const ROTULO_STATUS: Record<StatusEscala, string> = { RASCUNHO: 'Rascunho', APROVADA: 'Aprovada', PUBLICADA: 'Publicada', ARQUIVADA: 'Arquivada' };
export const ROTULO_TROCA: Record<TipoTroca, string> = { HORARIO: 'Troca de horário', TURNO: 'Troca de turno', DIA: 'Troca de dia', FOLGA: 'Pedido de folga', SUBSTITUICAO: 'Substituição', AUSENCIA: 'Ausência' };
export const ROTULO_STATUS_TROCA: Record<StatusTroca, string> = { AGUARDANDO_COLEGA: 'Aguardando o colega', AGUARDANDO_APROVACAO: 'Aguardando aprovação', APROVADA: 'Aprovada', RECUSADA: 'Recusada', CANCELADA: 'Cancelada' };
export type TipoAusencia = 'FERIAS' | 'ATESTADO' | 'AFASTAMENTO' | 'OUTRO';
export const ROTULO_AUSENCIA: Record<TipoAusencia, string> = { FERIAS: 'Férias', ATESTADO: 'Atestado', AFASTAMENTO: 'Afastamento', OUTRO: 'Outra ausência' };
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export interface Faixa {
  inicio: string;
  fim: string;
}
export type MinimosPorSetor = Record<Setor, Record<string, number>>;
export interface Reforco {
  setor: Setor;
  deHora: number;
  ateHora: number;
  extra: number;
  dias: number[];
}
export interface RegrasTrabalhistas {
  descansoMinimoHoras: number;
  jornadaMaximaDiariaMin: number;
  jornadaMaximaSemanalMin: number;
  jornadaParaIntervaloLongoMin: number;
  intervaloLongoMin: number;
  intervaloCurtoMin: number;
  maxDiasConsecutivos: number;
  toleranciaCargaMin: number;
}
export const VINCULOS = ['CLT', 'ESTAGIO', 'APRENDIZ', 'TEMPORARIO', 'OUTRO'] as const;
export type Vinculo = (typeof VINCULOS)[number];
export const ROTULO_VINCULO: Record<Vinculo, string> = { CLT: 'CLT', ESTAGIO: 'Estágio', APRENDIZ: 'Aprendiz', TEMPORARIO: 'Temporário', OUTRO: 'Outro' };

/** Horário em que a pessoa não pode trabalhar (dias vazios = todos os dias). */
export interface Indisponibilidade {
  dias: number[];
  inicio: string;
  fim: string;
  motivo?: string | null;
}

export type StatusVeredito = 'APROVADA' | 'APROVADA_COM_ALERTAS' | 'NAO_APROVADA';
export interface Veredito {
  status: StatusVeredito;
  rotulo: string;
  explicacao: string;
  criticos: number;
  alertas: number;
  motivos: Array<{ tipo: string; gravidade: 'ERRO' | 'AVISO'; quantidade: number; titulo: string; exemplo: string }>;
}

export interface ConfigEscala {
  funcionamento: { semana: Faixa[]; domingo: Faixa[] };
  minimos: { semana: MinimosPorSetor; domingo: MinimosPorSetor };
  reforcos: Reforco[];
  regras: RegrasTrabalhistas;
  excessoAcima: number;
  trocas?: { exigirAceiteColega: boolean };
  modeloPadrao?: ModeloEscala;
  cargaCincoDoisMin?: number;
  garantirCobertura?: boolean;
  /** Quantos dias para trás o rodízio de domingos e feriados olha (padrão 90). */
  rodizioJanelaDias?: number;
  /** Dias em que a loja não abre (feriado, obra…). Mudam pelo botão do calendário, não pela tela de Regras. */
  diasFechados?: Array<{ data: string; motivo: string | null }>;
}

export interface PerfilEscala {
  cargo: string;
  setorPrincipal: Setor;
  setoresExtras: Setor[];
  modelo: ModeloEscala;
  cargaSemanalMin: number;
  diasTrabalhoSemana: number | null;
  horarioHabitual: Faixa | null;
  horarioFixo: boolean;
  intervaloMin: number | null;
  diasFolga: number[];
  podeSubstituirEntrega: boolean;
  substitutoAtivo: boolean;
  substitutoImediato?: boolean;
  /** No domingo e no feriado pode fazer qualquer horário (não segue o horário fixo desses dias). */
  horarioLivreDomingo?: boolean;
  /** Antes desta data (AAAA-MM-DD) a pessoa não entra na escala. */
  dataAdmissao?: string | null;
  vinculo?: Vinculo | null;
  /** false = nunca escalar aos domingos. */
  trabalhaDomingo?: boolean;
  /** false = nunca escalar em feriados. */
  trabalhaFeriado?: boolean;
  indisponibilidades?: Indisponibilidade[];
  /** Hora fixa de início do intervalo nos dias comuns (HH:MM). */
  intervaloInicioFixo?: string | null;
  ativo: boolean;
  observacoes: string | null;
  status: StatusColaborador;
  recado: string | null;
  recadoEm?: string | null;
}
export interface ColaboradorEscala {
  usuarioId: string;
  nome: string;
  icone: string;
  perfilAcesso: string;
  codigo: string | null;
  escala: PerfilEscala | null;
}

export interface ModeloTurno {
  id: string;
  nome: string;
  inicio: string;
  fim: string;
  intervaloMin: number;
  dias: number[];
  ativo: boolean;
}

export interface Escala {
  id: string;
  nome: string;
  tipo: TipoPeriodo;
  dataInicio: string;
  dataFim: string;
  status: StatusEscala;
  versao: number;
  simulacao: boolean;
  modeloForcado?: ModeloEscala | null;
  criadoPorNome: string | null;
  aprovadaPorNome: string | null;
  publicadaEm: string | null;
  publicadaPorNome: string | null;
  publicadaComConflitos: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export interface Turno {
  usuarioId: string;
  data: string;
  tipo: TipoDia;
  inicio: string | null;
  fim: string | null;
  intervaloInicio: string | null;
  intervaloFim: string | null;
  setor: Setor | null;
  funcao: string | null;
  cobrindoUsuarioId: string | null;
  reforco: boolean;
  modeloNome: string | null;
  origem: 'AUTO' | 'MANUAL' | 'TROCA';
  observacao: string | null;
}

export interface Conflito {
  tipo: string;
  gravidade: Gravidade;
  mensagem: string;
  data?: string;
  usuarioId?: string;
  setor?: Setor;
  deHora?: number;
  ateHora?: number;
  /** Números por trás da mensagem (horas da semana, carga esperada, pessoas que faltam e exigidas). */
  minutos?: number;
  referenciaMin?: number;
  falta?: number;
  exigido?: number;
}

export type VeredictoCapacidade = 'FOLGADA' | 'JUSTA' | 'INSUFICIENTE';

export interface CapacidadeSetor {
  setor: Setor;
  demandaMin: number;
  capacidadeMin: number;
  pessoas: number;
  picoSimultaneo: number;
  diasNecessarios: number;
  diasDisponiveis: number;
  veredicto: VeredictoCapacidade;
  mensagem: string;
}

/** "A equipe dá conta?": o que a loja exige × o que a equipe entrega num período. */
export interface CapacidadeEquipe {
  inicio: string;
  fim: string;
  dias: number;
  pessoas: number;
  demandaMin: number;
  capacidadeMin: number;
  faltaMin: number;
  pessoasQueFaltam: number;
  veredicto: VeredictoCapacidade;
  resumo: string;
  setores: CapacidadeSetor[];
  observacoes: string[];
}

export interface CoberturaHora {
  hora: number;
  presentes: number;
  minimo: number;
  desejado: number;
  status: StatusCobertura;
}
export interface CoberturaDia {
  data: string;
  porSetor: Record<Setor, CoberturaHora[]>;
}

export interface ResumoColaborador {
  usuarioId: string;
  nome: string;
  icone: string;
  cargo: string;
  setorPrincipal: Setor;
  /** Todas as funções (setores) que a pessoa exerce, a principal primeiro. */
  funcoes?: Setor[];
  /** Substituto imediato de Entregas: assume quando um entregador folga e nunca folga junto com eles. */
  substitutoImediato?: boolean;
  /** Modelo (5x2, 6x1…) e carga semanal contratada: base das horas escaladas × disponíveis. */
  modelo?: ModeloEscala;
  cargaSemanalMin?: number;
  ativo: boolean;
}

export interface Ausencia {
  id: string;
  usuarioId: string;
  nome: string;
  tipo: TipoAusencia;
  dataInicio: string;
  dataFim: string;
  observacao: string | null;
  criadoPorNome: string | null;
}

export interface ResultadoAusencia {
  /** Escalas em aberto que foram refeitas sozinhas. */
  reorganizadas: Array<{ id: string; nome: string }>;
  /** Escalas já publicadas que a mudança atinge e que não foram mexidas. */
  publicadasAfetadas: Array<{ id: string; nome: string }>;
  /** Publicadas em que só o dia de loja fechada foi ajustado (quem trabalhava passou para folga e foi avisado). */
  publicadasAjustadas?: Array<{ id: string; nome: string; pessoas: number }>;
}

export interface DetalheEscala {
  escala: Escala;
  turnos: Turno[];
  colaboradores: ResumoColaborador[];
  conflitos: Conflito[];
  resumoConflitos: { erros: number; avisos: number; infos: number };
  veredito: Veredito;
  cobertura: CoberturaDia[];
  config: ConfigEscala;
}

export interface Historico {
  id: string;
  versao: number;
  acao: string;
  usuarioAlvoNome: string | null;
  data: string | null;
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
  motivo: string | null;
  autorNome: string;
  criadoEm: string;
}

export interface Versao {
  id: string;
  versao: number;
  motivo: string | null;
  autorNome: string;
  criadoEm: string;
  turnos: number;
  conflitos: number;
}

export interface Troca {
  id: string;
  tipo: TipoTroca;
  status: StatusTroca;
  solicitanteId: string;
  solicitanteNome: string;
  destinatarioId: string | null;
  destinatarioNome: string | null;
  dataOrigem: string;
  dataDestino: string | null;
  inicioDesejado: string | null;
  fimDesejado: string | null;
  motivo: string | null;
  respostaColega: 'ACEITOU' | 'RECUSOU' | null;
  decididoPorNome: string | null;
  decisaoMotivo: string | null;
  conflitos: Conflito[] | null;
  criadoEm: string;
}

export interface Notificacao {
  id: string;
  tipo: string;
  titulo: string;
  mensagem: string | null;
  lida: boolean;
  criadoEm: string;
}

export interface MinhaEscala {
  status?: StatusColaborador;
  recado?: { texto: string; em: string | null } | null;
  turnos: Turno[];
  proximoTrabalho: Turno | null;
  proximaFolga: Turno | null;
  colegas: {
    pessoas: Array<{ usuarioId: string; nome: string; icone: string }>;
    turnos: Array<{ usuarioId: string; data: string; tipo: TipoDia; inicio: string | null; fim: string | null; setor: Setor | null }>;
  };
}

export interface MetricasSetor {
  setor?: Setor;
  setorNome?: string;
  horasEmFalta: number;
  horasSemNinguem: number;
  pessoaHorasFaltando: number;
  horasNoMinimo: number;
  horasDeReforco: number;
  horasComExcesso: number;
}

export interface Indicadores {
  escala: Pick<Escala, 'id' | 'nome' | 'simulacao' | 'status' | 'dataInicio' | 'dataFim'>;
  pessoas: number;
  horasTrabalhadas: number;
  conflitos: { erros: number; avisos: number; infos: number };
  horasEmFalta: number;
  horasSemNinguem: number;
  pessoaHorasFaltando: number;
  horasNoMinimo: number;
  horasDeReforco: number;
  horasComExcesso: number;
  porSetor: Record<Setor, MetricasSetor>;
}

export interface Relatorio {
  periodo: { inicio: string; fim: string; dias: number };
  escalas: Array<{ id: string; nome: string; dataInicio: string; dataFim: string; versao: number }>;
  totais: { colaboradores: number; horasTrabalhadas: number; folgas: number; diasComFalta: number; horasDeReforcoAtendido: number; trocas: number; alteracoes: number };
  colaboradores: Array<{
    usuarioId: string;
    nome: string;
    cargo: string;
    horasTrabalhadas: number;
    horasAcimaDaCarga: number;
    diasTrabalhados: number;
    folgas: number;
    ausencias: number;
    domingosTrabalhados: number;
    feriadosTrabalhados: number;
    /** Domingos e feriados trabalhados na janela do rodízio, ANTES do período. */
    especiaisNoHistorico: number;
    domingosDeFolga: number;
    comoSubstituto: number;
    comoReforco: number;
  }>;
  cobertura: { porSetor: Array<MetricasSetor & { setor: Setor; setorNome: string }>; diasComFalta: Array<{ data: string; setor: Setor; setorNome: string; faixas: string[]; horasEmFalta: number }> };
  distribuicao: { porModelo: Array<{ nome: string; total: number }>; porPeriodoDoDia: Array<{ nome: string; total: number }>; porSetor: Array<{ nome: string; total: number }> };
  substitutos: Array<{ data: string; usuarioId: string; nome: string; funcao: string | null; setor: Setor | null; inicio: string | null; fim: string | null; cobrindoNome: string | null }>;
  trocas: { porStatus: Array<{ nome: string; total: number }>; porTipo: Array<{ nome: string; total: number }>; itens: Array<{ id: string; tipo: TipoTroca; status: StatusTroca; dataOrigem: string; solicitanteNome: string; destinatarioNome: string | null; decididoPorNome: string | null }> };
  alteracoes: Array<{ acao: string; data: string | null; usuarioAlvoNome: string | null; autorNome: string; motivo: string | null; criadoEm: string }>;
}

export interface GerarEscalaEntrada {
  nome?: string;
  tipo: TipoPeriodo;
  dataInicio: string;
  dataFim: string;
  simulacao?: boolean;
  modelo?: ModeloEscala;
  usuarioIds?: string[];
}

export interface TurnoEntrada {
  usuarioId: string;
  data: string;
  tipo: TipoDia;
  inicio?: string | null;
  fim?: string | null;
  intervaloInicio?: string | null;
  intervaloFim?: string | null;
  setor?: Setor | null;
  funcao?: string | null;
  cobrindoUsuarioId?: string | null;
  observacao?: string | null;
  motivo?: string;
}

export interface TrocaEntrada {
  tipo: TipoTroca;
  destinatarioId?: string | null;
  dataOrigem: string;
  dataDestino?: string | null;
  inicioDesejado?: string | null;
  fimDesejado?: string | null;
  motivo: string;
}

/** A API devolve a mensagem em `message` (regras) ou em `issues` (validação). Os conflitos de publicação vêm em `details`. */
export function mensagemDeErroEscala(erro: unknown, padrao = 'Não foi possível concluir. Tente de novo.'): string {
  const r = (erro as { response?: { data?: { message?: string; issues?: Array<{ message: string }> } } })?.response?.data;
  return r?.issues?.[0]?.message ?? r?.message ?? (erro instanceof Error && !('response' in erro) ? erro.message : padrao);
}

export function conflitosDoErro(erro: unknown): { codigo: string; conflitos: Conflito[]; resumo?: { erros: number } } | null {
  const d = (erro as { response?: { status?: number; data?: { details?: { codigo?: string; conflitos?: Conflito[]; resumo?: { erros: number } } } } })?.response;
  if (d?.status === 409 && d.data?.details?.codigo && d.data.details.conflitos) return { codigo: d.data.details.codigo, conflitos: d.data.details.conflitos, resumo: d.data.details.resumo };
  return null;
}

function baixar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const nomeDoArquivo = (cabecalho: string | undefined, padrao: string) => /filename="?([^";]+)"?/.exec(cabecalho ?? '')?.[1] ?? padrao;

export const escalaService = {
  // regras e cadastro
  async obterConfig() {
    return (await api.get<ConfigEscala>('/escalas/config')).data;
  },
  async salvarConfig(config: ConfigEscala) {
    return (await api.put<ConfigEscala>('/escalas/config', config)).data;
  },
  async colaboradores() {
    return (await api.get<ColaboradorEscala[]>('/escalas/colaboradores')).data;
  },
  async salvarColaborador(usuarioId: string, perfil: PerfilEscala) {
    await api.put(`/escalas/colaboradores/${usuarioId}`, perfil);
  },
  async modelos() {
    return (await api.get<ModeloTurno[]>('/escalas/modelos')).data;
  },
  async criarModelo(m: Omit<ModeloTurno, 'id'>) {
    return (await api.post<ModeloTurno>('/escalas/modelos', m)).data;
  },
  async atualizarModelo(id: string, m: Omit<ModeloTurno, 'id'>) {
    return (await api.put<ModeloTurno>(`/escalas/modelos/${id}`, m)).data;
  },
  async removerModelo(id: string) {
    await api.delete(`/escalas/modelos/${id}`);
  },

  // escalas
  async listar(filtros: { simulacao?: boolean; status?: StatusEscala } = {}) {
    const params: Record<string, string> = {};
    if (filtros.simulacao !== undefined) params.simulacao = String(filtros.simulacao);
    if (filtros.status) params.status = filtros.status;
    return (await api.get<Escala[]>('/escalas', { params })).data;
  },
  async capacidade(inicio: string, fim: string, modelo?: ModeloEscala) {
    return (await api.get<CapacidadeEquipe>('/escalas/capacidade', { params: { inicio, fim, ...(modelo ? { modelo } : {}) } })).data;
  },
  /** Escala pronta de planilha: entra como rascunho. */
  importar: (corpo: { nome: string; dataInicio: string; dataFim: string; turnos: object[]; novosColaboradores: object[] }) => api.post<DetalheEscala>('/escalas/importar', corpo).then((r) => r.data),
  async gerar(entrada: GerarEscalaEntrada) {
    return (await api.post<DetalheEscala>('/escalas/gerar', entrada)).data;
  },
  async detalhe(id: string) {
    return (await api.get<DetalheEscala>(`/escalas/${id}`)).data;
  },
  async regerar(id: string, preservarManuais: boolean) {
    return (await api.post<DetalheEscala>(`/escalas/${id}/regerar`, { preservarManuais })).data;
  },
  async listarAusencias(usuarioId?: string) {
    return (await api.get<Ausencia[]>('/escalas/ausencias', { params: usuarioId ? { usuarioId } : {} })).data;
  },
  async registrarAusencia(entrada: { usuarioId: string; tipo: TipoAusencia; dataInicio: string; dataFim: string; observacao?: string | null }) {
    return (await api.post<ResultadoAusencia & { ausencia: Ausencia }>('/escalas/ausencias', entrada)).data;
  },
  async fecharDia(data: string, motivo?: string) {
    return (await api.post<ResultadoAusencia>('/escalas/dias-fechados', { data, motivo: motivo?.trim() || null })).data;
  },
  async reabrirDia(data: string) {
    return (await api.delete<ResultadoAusencia>(`/escalas/dias-fechados/${data}`)).data;
  },
  async removerAusencia(id: string) {
    return (await api.delete<ResultadoAusencia>(`/escalas/ausencias/${id}`)).data;
  },
  async removerFuncao(id: string, entrada: { usuarioId: string; data: string; setor: Setor; escopo: 'DIA' | 'SEMPRE'; motivo?: string }) {
    return (await api.post<{ detalhe: DetalheEscala; avisos: string[] }>(`/escalas/${id}/remover-funcao`, entrada)).data;
  },
  async salvarTurno(id: string, turno: TurnoEntrada) {
    return (await api.put<DetalheEscala>(`/escalas/${id}/turnos`, turno)).data;
  },
  async aprovar(id: string) {
    return (await api.post<DetalheEscala>(`/escalas/${id}/aprovar`)).data;
  },
  async publicar(id: string, confirmarConflitos: boolean, motivo?: string) {
    return (await api.post<DetalheEscala>(`/escalas/${id}/publicar`, { confirmarConflitos, motivo })).data;
  },
  async arquivar(id: string) {
    return (await api.post<DetalheEscala>(`/escalas/${id}/arquivar`)).data;
  },
  async duplicar(id: string, entrada: { nome?: string; dataInicio: string; dataFim?: string; simulacao?: boolean }) {
    return (await api.post<DetalheEscala>(`/escalas/${id}/duplicar`, entrada)).data;
  },
  async renomear(id: string, nome: string) {
    return (await api.patch<Escala>(`/escalas/${id}`, { nome })).data;
  },
  async excluir(id: string) {
    await api.delete(`/escalas/${id}`);
  },
  async historico(id: string) {
    return (await api.get<Historico[]>(`/escalas/${id}/historico`)).data;
  },
  async versoes(id: string) {
    return (await api.get<Versao[]>(`/escalas/${id}/versoes`)).data;
  },
  async indicadores(id: string) {
    return (await api.get<Indicadores>(`/escalas/${id}/indicadores`)).data;
  },
  async comparar(id: string, com: string) {
    return (await api.get<{ a: Indicadores; b: Indicadores }>(`/escalas/${id}/comparar`, { params: { com } })).data;
  },
  async exportar(id: string, formato: 'pdf' | 'xlsx') {
    const r = await api.get<Blob>(`/escalas/${id}/exportar`, { params: { formato }, responseType: 'blob' });
    baixar(r.data, nomeDoArquivo(r.headers['content-disposition'], `escala.${formato}`));
  },

  // trocas (gestão)
  async trocas(status?: StatusTroca) {
    return (await api.get<Troca[]>('/escalas/trocas', { params: status ? { status } : {} })).data;
  },
  async decidirTroca(id: string, entrada: { aprovar: boolean; motivo?: string; confirmarConflitos?: boolean }) {
    return (await api.post<Troca>(`/escalas/trocas/${id}/decidir`, entrada)).data;
  },

  // relatórios
  async relatorio(filtros: { inicio: string; fim: string; setor?: Setor; usuarioId?: string }) {
    return (await api.get<Relatorio>('/escalas/relatorio', { params: filtros })).data;
  },
  async exportarRelatorio(filtros: { inicio: string; fim: string; setor?: Setor; usuarioId?: string }, formato: 'pdf' | 'xlsx') {
    const r = await api.get<Blob>('/escalas/relatorio/exportar', { params: { ...filtros, formato }, responseType: 'blob' });
    baixar(r.data, nomeDoArquivo(r.headers['content-disposition'], `relatorio-escalas.${formato}`));
  },

  // área do colaborador
  async minha(inicio: string, fim: string) {
    return (await api.get<MinhaEscala>('/escalas/minha', { params: { inicio, fim } })).data;
  },
  async minhasTrocas() {
    return (await api.get<Troca[]>('/escalas/minhas-trocas')).data;
  },
  async solicitar(entrada: TrocaEntrada) {
    return (await api.post<Troca>('/escalas/trocas', entrada)).data;
  },
  async responderTroca(id: string, aceitar: boolean) {
    return (await api.post<Troca>(`/escalas/trocas/${id}/responder`, { aceitar })).data;
  },
  async cancelarTroca(id: string) {
    return (await api.post<Troca>(`/escalas/trocas/${id}/cancelar`)).data;
  },
  async notificacoes() {
    return (await api.get<{ naoLidas: number; itens: Notificacao[] }>('/escalas/notificacoes')).data;
  },
  async marcarLidas(id?: string) {
    await api.post('/escalas/notificacoes/lidas', id ? { id } : {});
  },
};
