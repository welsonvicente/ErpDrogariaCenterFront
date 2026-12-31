import axios from 'axios';
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { api } from './api';

export type MetodoPonto = 'FACIAL' | 'DIGITAL';
export type TipoBatida = 'ENTRADA' | 'SAIDA_INTERVALO' | 'RETORNO_INTERVALO' | 'SAIDA' | 'CANCELAMENTO';
export type ProvaDeVidaServidor = 'PISCAR' | 'VIRAR_ESQUERDA' | 'VIRAR_DIREITA';

export const ROTULO_TIPO: Record<TipoBatida, string> = {
  ENTRADA: 'Entrada',
  SAIDA_INTERVALO: 'Saída para o intervalo',
  RETORNO_INTERVALO: 'Volta do intervalo',
  SAIDA: 'Saída',
  CANCELAMENTO: 'Cancelamento',
};

export interface ConfigPonto {
  exigirFoto: boolean;
  exigirProvaDeVida: boolean;
  exigirLocal: boolean;
  latitude: number | null;
  longitude: number | null;
  raioMetros: number;
  limiteRosto: number;
  intervaloMinimoSegundos: number;
  fusoHorario: string;
}

export interface ColaboradorPonto {
  usuarioId: string;
  nome: string;
  icone: string;
  perfil: string;
  codigo: string | null;
  config: { metodo: MetodoPonto; ativo: boolean; consentimentoEm: string | null; consentimentoPorNome: string | null } | null;
  biometria: { cadastrada: boolean; quantidade: number; atualizadoEm: string | null };
}

export interface Aparelho {
  id: string;
  nome: string;
  ativo: boolean;
  criadoPorNome: string | null;
  ultimoUsoEm: string | null;
  criadoEm: string;
}

export interface BatidaDoDia {
  id: string;
  nsr: number;
  tipo: TipoBatida;
  registradoEm: string;
  hora: string;
  metodo: 'FACIAL' | 'DIGITAL' | 'MANUAL';
  origem: 'TERMINAL' | 'AJUSTE';
  justificativa: string | null;
  criadoPorNome: string | null;
  temFoto: boolean;
  cancelada: boolean;
  canceladaPorNsr: number | null;
}

export interface PessoaHoje {
  usuarioId: string;
  nome: string;
  icone: string;
  metodo: MetodoPonto;
  batidas: BatidaDoDia[];
  ultima: BatidaDoDia | null;
  minutos: number;
  incompleto: boolean;
}

/** O combinado na escala publicada e como o dia saiu em relação a ele. */
export interface HorarioPrevisto {
  tipo: 'TRABALHO' | 'FOLGA' | 'AUSENCIA';
  inicio: string | null;
  fim: string | null;
  intervaloInicio: string | null;
  intervaloFim: string | null;
}

export type SituacaoDoDia = 'NO_HORARIO' | 'DIVERGENTE' | 'FALTA' | 'TRABALHOU_NA_FOLGA' | 'FOLGA' | 'INCOMPLETO' | 'EM_ANDAMENTO' | 'SEM_ESCALA';

export interface ComparacaoDoDia {
  situacao: SituacaoDoDia;
  previstoMinutos: number;
  atrasoMin: number;
  saidaAntecipadaMin: number;
  extraMin: number;
  devendoMin: number;
}

export interface ResumoDaEscala {
  temEscala: boolean;
  atrasoMin: number;
  saidaAntecipadaMin: number;
  extraMin: number;
  devendoMin: number;
  faltas: number;
  diasNaFolga: number;
  minutosNaFolga: number;
}

export interface Espelho {
  usuario: { id: string; nome: string };
  mes: string;
  fusoHorario: string;
  dias: Array<{ dia: string; batidas: BatidaDoDia[]; minutos: number; incompleto: boolean; previsto?: HorarioPrevisto | null; comparacao?: ComparacaoDoDia }>;
  resumoEscala?: ResumoDaEscala;
  totalMinutos: number;
  diasIncompletos: number;
}

export type Ajuste =
  | { acao: 'INCLUIR'; usuarioId: string; registradoEm: string; tipo: Exclude<TipoBatida, 'CANCELAMENTO'>; justificativa: string }
  | { acao: 'CANCELAR'; registroId: string; justificativa: string };

export interface Comprovante {
  nsr: number;
  organizacao: string;
  nome: string;
  tipo: TipoBatida;
  registradoEm: string;
  dia: string;
  hora: string;
  metodo: 'FACIAL' | 'DIGITAL';
}

export interface SituacaoDoAparelho {
  terminal: { id: string; nome: string };
  organizacao: string;
  exigeFoto: boolean;
  exigeLocal: boolean;
  colaboradores: Array<{ usuarioId: string; nome: string; icone: string; metodo: MetodoPonto }>;
}

export interface PedidoDeBatida {
  desafioId: string;
  metodo: MetodoPonto;
  prova: ProvaDeVidaServidor | null;
  expiraEm: string;
  webauthn?: PublicKeyCredentialRequestOptionsJSON;
}

export interface DadosDaBatida {
  desafioId: string;
  descritor?: number[];
  provaFeita?: string;
  webauthn?: AuthenticationResponseJSON;
  foto?: string;
  local?: { latitude: number; longitude: number; precisao?: number };
}

// ------------------------------------------------------------------ gestão

export const pontoService = {
  async obterConfig() {
    return (await api.get<ConfigPonto>('/ponto/config')).data;
  },
  async salvarConfig(config: ConfigPonto) {
    return (await api.put<ConfigPonto>('/ponto/config', config)).data;
  },
  async listarColaboradores() {
    return (await api.get<ColaboradorPonto[]>('/ponto/colaboradores')).data;
  },
  async configurarColaborador(usuarioId: string, dados: { metodo: MetodoPonto; ativo: boolean; consentimento?: boolean }) {
    await api.put(`/ponto/colaboradores/${usuarioId}`, dados);
  },
  async cadastrarRosto(usuarioId: string, amostras: number[][]) {
    await api.post(`/ponto/colaboradores/${usuarioId}/rosto`, { amostras });
  },
  async iniciarDigital(usuarioId: string) {
    return (await api.post<{ desafioId: string; opcoes: PublicKeyCredentialCreationOptionsJSON }>(`/ponto/colaboradores/${usuarioId}/digital/iniciar`)).data;
  },
  async confirmarDigital(usuarioId: string, desafioId: string, resposta: RegistrationResponseJSON) {
    await api.post(`/ponto/colaboradores/${usuarioId}/digital/confirmar`, { desafioId, resposta });
  },
  async removerBiometria(usuarioId: string) {
    await api.delete(`/ponto/colaboradores/${usuarioId}/biometria`);
  },
  async listarAparelhos() {
    return (await api.get<Aparelho[]>('/ponto/terminais')).data;
  },
  async criarAparelho(nome: string) {
    return (await api.post<{ terminal: Aparelho; token: string }>('/ponto/terminais', { nome })).data;
  },
  async alterarAparelho(id: string, ativo: boolean) {
    await api.patch(`/ponto/terminais/${id}`, { ativo });
  },
  async hoje() {
    return (await api.get<{ dia: string; pessoas: PessoaHoje[] }>('/ponto/hoje')).data;
  },
  async espelho(usuarioId: string, mes: string) {
    return (await api.get<Espelho>('/ponto/espelho', { params: { usuarioId, mes } })).data;
  },
  async ajustar(ajuste: Ajuste) {
    return (await api.post<{ id: string; nsr: number; dia: string }>('/ponto/ajustes', ajuste)).data;
  },
  /** A foto vem de uma rota protegida: baixa com o token e entrega uma URL local para o <img>. */
  async fotoDaBatida(id: string) {
    const { data } = await api.get<Blob>(`/ponto/registros/${id}/foto`, { responseType: 'blob' });
    return URL.createObjectURL(data);
  },
};

// ---------------------------------------------------------- aparelho da loja

const chaveDoAparelho = (orgSlug: string) => `pharmamind:ponto:aparelho:${orgSlug}`;

export function lerTokenDoAparelho(orgSlug: string): string | null {
  try {
    return localStorage.getItem(chaveDoAparelho(orgSlug));
  } catch {
    return null;
  }
}
export function guardarTokenDoAparelho(orgSlug: string, token: string) {
  localStorage.setItem(chaveDoAparelho(orgSlug), token);
}
export function esquecerAparelho(orgSlug: string) {
  try {
    localStorage.removeItem(chaveDoAparelho(orgSlug));
  } catch {
    /* sem storage: nada a esquecer */
  }
}

/**
 * O aparelho fala com a API pelo token dele (não pelo login de ninguém). Instância própria de propósito: o
 * `api` comum apaga a sessão da pessoa quando recebe 401, e aqui um 401 só quer dizer "aparelho revogado".
 */
function clienteDoAparelho(token: string) {
  return axios.create({ baseURL: api.defaults.baseURL, headers: { 'x-terminal-token': token } });
}

export const aparelhoService = {
  async situacao(token: string) {
    return (await clienteDoAparelho(token).get<SituacaoDoAparelho>('/ponto/terminal/situacao')).data;
  },
  async iniciar(token: string, usuarioId: string) {
    return (await clienteDoAparelho(token).post<PedidoDeBatida>('/ponto/terminal/iniciar', { usuarioId })).data;
  },
  async bater(token: string, dados: DadosDaBatida) {
    return (await clienteDoAparelho(token).post<{ comprovante: Comprovante }>('/ponto/terminal/bater', dados)).data.comprovante;
  },
};

/** Mensagem do servidor (ou uma padrão) para mostrar quando uma chamada falha. */
export function mensagemDeErroPonto(erro: unknown, padrao = 'Não foi possível concluir. Tente de novo.'): string {
  const resposta = (erro as { response?: { data?: { message?: string; issues?: Array<{ message: string }> } } })?.response?.data;
  return resposta?.issues?.[0]?.message ?? resposta?.message ?? (erro instanceof Error && !('response' in erro) ? erro.message : padrao);
}

export const statusDoErro = (erro: unknown): number | undefined => (erro as { response?: { status?: number } })?.response?.status;

/** "540" → "9h00". */
export function formatarMinutos(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${h}h${String(m).padStart(2, '0')}`;
}
